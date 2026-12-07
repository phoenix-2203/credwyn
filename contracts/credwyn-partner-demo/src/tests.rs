use std::collections::HashMap;

use anyhow::Result as AnyResult;
use cosmwasm_std::{coins, Addr, Api, Binary, BlockInfo, Empty, Querier, Storage, Uint128};
use credwyn_types::partner_demo::{
    ConfigResponse, ExecuteMsg, InstantiateMsg, QueryMsg, UnlockStatusResponse,
};
use credwyn_types::passport::{ExecuteMsg as PassportExecute, InstantiateMsg as PassportInit};
use credwyn_types::CredwynError;
use cw_multi_test::{App, AppBuilder, ContractWrapper, Executor, Stargate};
use me_query::testing::{answer_did_query, mock_did};
use me_query::{DidInfo, DID_QUERY_PATH};

const ADMIN: &str = "admin";
/// Stands in for a Credwyn pool: a Passport writer.
const WRITER: &str = "writer";
const ALICE: &str = "me1alice";
const ALICE_DID: &str = "0000000000100";
const NO_ME_ID: &str = "me1nobody";

struct DidStargate(HashMap<String, DidInfo>);

impl Stargate for DidStargate {
    fn query(
        &self,
        _api: &dyn Api,
        _storage: &dyn Storage,
        _querier: &dyn Querier,
        _block: &BlockInfo,
        path: String,
        data: Binary,
    ) -> AnyResult<Binary> {
        anyhow::ensure!(path == DID_QUERY_PATH, "unexpected stargate query {path}");
        answer_did_query(&self.0, &data).map_err(anyhow::Error::msg)
    }
}

type TestApp = App<
    cw_multi_test::BankKeeper,
    cosmwasm_std::testing::MockApi,
    cosmwasm_std::testing::MockStorage,
    cw_multi_test::FailingModule<Empty, Empty, Empty>,
    cw_multi_test::WasmKeeper<Empty, Empty>,
    cw_multi_test::StakeKeeper,
    cw_multi_test::DistributionKeeper,
    cw_multi_test::IbcFailingModule,
    cw_multi_test::GovFailingModule,
    DidStargate,
>;

struct Suite {
    app: TestApp,
    passport: Addr,
    partner: Addr,
}

impl Suite {
    fn new() -> Self {
        let dids = HashMap::from([(ALICE.to_string(), mock_did(ALICE, ALICE_DID, 2))]);
        let mut app =
            AppBuilder::new()
                .with_stargate(DidStargate(dids))
                .build(|router, _, storage| {
                    router
                        .bank
                        .init_balance(storage, &Addr::unchecked(ALICE), coins(10, "umec"))
                        .unwrap();
                });
        let passport_code = app.store_code(Box::new(ContractWrapper::new(
            credwyn_passport::contract::execute,
            credwyn_passport::contract::instantiate,
            credwyn_passport::contract::query,
        )));
        let partner_code = app.store_code(Box::new(ContractWrapper::new(
            crate::contract::execute,
            crate::contract::instantiate,
            crate::contract::query,
        )));
        let admin = Addr::unchecked(ADMIN);
        let passport = app
            .instantiate_contract(
                passport_code,
                admin.clone(),
                &PassportInit {
                    admin: ADMIN.into(),
                },
                &[],
                "passport",
                None,
            )
            .unwrap();
        app.execute_contract(
            admin.clone(),
            passport.clone(),
            &PassportExecute::AddWriter {
                addr: WRITER.into(),
            },
            &[],
        )
        .unwrap();
        let partner = app
            .instantiate_contract(
                partner_code,
                admin,
                &InstantiateMsg {
                    passport: passport.to_string(),
                },
                &[],
                "partner",
                None,
            )
            .unwrap();
        Suite {
            app,
            passport,
            partner,
        }
    }

    fn record(&mut self, msg: PassportExecute) {
        self.app
            .execute_contract(Addr::unchecked(WRITER), self.passport.clone(), &msg, &[])
            .unwrap();
    }

    /// One loan opened and repaid on time: tier 0 -> 1.
    fn climb_to_tier_1(&mut self) {
        self.record(PassportExecute::RecordLoanOpened {
            did: ALICE_DID.into(),
            loan_id: 1,
            amount: Uint128::new(1),
        });
        self.record(PassportExecute::RecordRepaid {
            did: ALICE_DID.into(),
            loan_id: 1,
            on_time: true,
            new_tier: 1,
        });
    }

    fn unlock(&mut self, who: &str) -> Result<cw_multi_test::AppResponse, String> {
        self.app
            .execute_contract(
                Addr::unchecked(who),
                self.partner.clone(),
                &ExecuteMsg::Unlock {},
                &[],
            )
            .map_err(|e| code_of(&e))
    }

    fn status(&self, who: &str) -> UnlockStatusResponse {
        self.app
            .wrap()
            .query_wasm_smart(
                &self.partner,
                &QueryMsg::IsUnlocked {
                    address: who.into(),
                },
            )
            .unwrap()
    }
}

fn code_of(e: &anyhow::Error) -> String {
    e.chain()
        .find_map(|c| {
            c.downcast_ref::<CredwynError>()
                .map(|ce| ce.code().to_string())
        })
        .unwrap_or_else(|| e.root_cause().to_string())
}

#[test]
fn new_borrower_is_refused() {
    let mut s = Suite::new();
    assert_eq!(s.unlock(ALICE).unwrap_err(), "PartnerLocked");
    let st = s.status(ALICE);
    assert_eq!(st.did.as_deref(), Some(ALICE_DID));
    assert_eq!((st.unlocked, st.eligible, st.tier), (false, false, 0));
    assert_eq!(st.reason.as_deref(), Some("PartnerLocked"));
}

#[test]
fn no_me_id_is_refused() {
    let mut s = Suite::new();
    assert_eq!(s.unlock(NO_ME_ID).unwrap_err(), "NoMeId");
    let st = s.status(NO_ME_ID);
    assert_eq!(
        (st.did, st.eligible, st.reason.as_deref()),
        (None, false, Some("NoMeId"))
    );
}

#[test]
fn tier_one_unlocks() {
    let mut s = Suite::new();
    s.climb_to_tier_1();
    assert!(s.status(ALICE).eligible);
    let res = s.unlock(ALICE).unwrap();
    let attrs: Vec<(String, String)> = res
        .events
        .iter()
        .filter(|e| e.ty == "wasm")
        .flat_map(|e| {
            e.attributes
                .iter()
                .map(|a| (a.key.clone(), a.value.clone()))
        })
        .collect();
    for (k, v) in [
        ("action", "unlock"),
        ("did", ALICE_DID),
        ("address", ALICE),
        ("tier", "1"),
    ] {
        assert!(
            attrs.contains(&(k.to_string(), v.to_string())),
            "missing {k}={v}"
        );
    }
    let st = s.status(ALICE);
    assert_eq!((st.unlocked, st.eligible, st.reason), (true, true, None));
}

#[test]
fn an_unpaid_default_locks_it_again() {
    let mut s = Suite::new();
    s.climb_to_tier_1();
    s.unlock(ALICE).unwrap();
    s.record(PassportExecute::RecordLoanOpened {
        did: ALICE_DID.into(),
        loan_id: 2,
        amount: Uint128::new(1),
    });
    s.record(PassportExecute::RecordDefault {
        did: ALICE_DID.into(),
        loan_id: 2,
    });

    assert_eq!(
        s.unlock(ALICE).unwrap_err(),
        "PartnerLocked",
        "tier 1 but an open default"
    );
    let st = s.status(ALICE);
    assert_eq!(
        (st.unlocked, st.eligible, st.tier),
        (true, false, 1),
        "past unlock stays on record"
    );

    // Repaying the default resets the tier to 0, so it stays locked until the next on-time repay.
    s.record(PassportExecute::RecordDefaultCleared {
        did: ALICE_DID.into(),
        loan_id: 2,
    });
    assert_eq!(s.unlock(ALICE).unwrap_err(), "PartnerLocked");
}

#[test]
fn unlock_takes_no_funds_and_config_reads_back() {
    let mut s = Suite::new();
    s.climb_to_tier_1();
    let err = s
        .app
        .execute_contract(
            Addr::unchecked(ALICE),
            s.partner.clone(),
            &ExecuteMsg::Unlock {},
            &coins(1, "umec"),
        )
        .unwrap_err();
    assert_eq!(code_of(&err), "InvalidFunds");
    let c: ConfigResponse = s
        .app
        .wrap()
        .query_wasm_smart(&s.partner, &QueryMsg::Config {})
        .unwrap();
    assert_eq!((c.passport, c.min_tier), (s.passport.clone(), 1));
}
