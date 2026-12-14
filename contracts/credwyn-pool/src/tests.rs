//! Pool + Passport together in cw-multi-test, with the chain's ME ID query mocked the way the
//! chain answers it (spike C1).
use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;

use crate::contract::LOCKED_SHARES;
use anyhow::Result as AnyResult;
use cosmwasm_std::{coin, coins, Addr, Api, Binary, BlockInfo, Empty, Querier, Storage, Uint128};
use credwyn_types::passport::{
    ExecuteMsg as PassportExecute, InstantiateMsg as PassportInit, PassportResponse,
    QueryMsg as PassportQuery,
};
use credwyn_types::pool::{
    AgentLinesResponse, ExecuteMsg, InstantiateMsg, LenderResponse, LimitResponse, Loan,
    LoanStatus, LoansResponse, PoolResponse, QueryMsg,
};
use credwyn_types::CredwynError;
use cw_multi_test::{App, AppBuilder, ContractWrapper, Executor, Stargate};
use me_query::testing::{
    answer_did_query, answer_fixed_deposit_query, mock_did, mock_fixed_deposit,
};
use me_query::{DidInfo, FixedDeposit, DID_QUERY_PATH, FIXED_DEPOSIT_FOR_CONTRACTS_QUERY_PATH};

const MEC: u128 = 100_000_000;
const DAY: u64 = 86_400;
const ADMIN: &str = "admin";
const LENDER: &str = "me1lender";
const ALICE: &str = "me1alice";
const ALICE_DID: &str = "0000000000100";
const BOB: &str = "me1bob";
const BOB_DID: &str = "0000000000101";
const CAROL_KYC1: &str = "me1carol";
const NO_ME_ID: &str = "me1secondwallet";

type Dids = Rc<RefCell<HashMap<String, DidInfo>>>;
type Deposits = Rc<RefCell<HashMap<u64, FixedDeposit>>>;

/// Answers `Query/Did` and the testnet's fixed-deposit query from shared tables, so tests can change them
/// mid-test. The old fixed-deposit path is refused, as on the testnet.
struct DidStargate(Dids, Deposits);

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
        match path.as_str() {
            DID_QUERY_PATH => answer_did_query(&self.0.borrow(), &data).map_err(anyhow::Error::msg),
            FIXED_DEPOSIT_FOR_CONTRACTS_QUERY_PATH => {
                answer_fixed_deposit_query(&self.1.borrow(), &data).map_err(anyhow::Error::msg)
            }
            _ if path.starts_with("/metaearth.") => {
                anyhow::bail!("'{path}' path is not allowed from the contract")
            }
            _ => anyhow::bail!("unexpected stargate query {path}"),
        }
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
    dids: Dids,
    deposits: Deposits,
    passport: Addr,
    pool: Addr,
    pool_code: u64,
}

fn pool_init(passport: &Addr) -> InstantiateMsg {
    InstantiateMsg {
        admin: ADMIN.into(),
        passport: passport.to_string(),
        denom: "umec".into(),
        min_kyc_level: 2,
        tier_limits: vec![
            Uint128::new(2 * MEC),
            Uint128::new(5 * MEC),
            Uint128::new(10 * MEC),
            Uint128::new(25 * MEC),
        ],
        fee_bps: 200,
        grace_seconds: DAY,
        min_duration_seconds: 60,
        max_duration_seconds: 30 * DAY,
        boost_bps: 2500,
    }
}

impl Suite {
    fn new() -> Self {
        let dids: Dids = Rc::new(RefCell::new(HashMap::new()));
        let deposits: Deposits = Rc::new(RefCell::new(HashMap::new()));
        for d in [
            mock_did(ALICE, ALICE_DID, 2),
            mock_did(BOB, BOB_DID, 3),
            mock_did(CAROL_KYC1, "0000000000102", 1),
        ] {
            dids.borrow_mut().insert(d.address.clone(), d);
        }
        let mut app = AppBuilder::new()
            .with_stargate(DidStargate(dids.clone(), deposits.clone()))
            .build(|router, _, storage| {
                for (who, amount) in [
                    (LENDER, 1_000 * MEC),
                    (ALICE, 10 * MEC),
                    (BOB, 10 * MEC),
                    (NO_ME_ID, 10 * MEC),
                ] {
                    router
                        .bank
                        .init_balance(storage, &Addr::unchecked(who), coins(amount, "umec"))
                        .unwrap();
                }
                // A second token, to test that the pool refuses it.
                router
                    .bank
                    .init_balance(
                        storage,
                        &Addr::unchecked(ALICE),
                        vec![coin(10 * MEC, "umec"), coin(MEC, "uatom")],
                    )
                    .unwrap();
            });
        let passport_code = app.store_code(Box::new(ContractWrapper::new(
            credwyn_passport::contract::execute,
            credwyn_passport::contract::instantiate,
            credwyn_passport::contract::query,
        )));
        let pool_code = app.store_code(Box::new(ContractWrapper::new(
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
        let pool = app
            .instantiate_contract(
                pool_code,
                admin.clone(),
                &pool_init(&passport),
                &[],
                "pool",
                None,
            )
            .unwrap();
        app.execute_contract(
            admin,
            passport.clone(),
            &PassportExecute::AddWriter {
                addr: pool.to_string(),
            },
            &[],
        )
        .unwrap();
        Suite {
            app,
            dids,
            deposits,
            passport,
            pool,
            pool_code,
        }
    }

    fn funded() -> Self {
        let mut s = Self::new();
        s.deposit(LENDER, 100 * MEC).unwrap();
        s
    }

    fn exec(
        &mut self,
        who: &str,
        msg: &ExecuteMsg,
        funds: &[cosmwasm_std::Coin],
    ) -> Result<cw_multi_test::AppResponse, String> {
        let pool = self.pool.clone();
        self.app
            .execute_contract(Addr::unchecked(who), pool, msg, funds)
            .map_err(|e| code_of(&e))
    }

    fn deposit(&mut self, who: &str, amount: u128) -> Result<cw_multi_test::AppResponse, String> {
        self.exec(who, &ExecuteMsg::Deposit {}, &coins(amount, "umec"))
    }

    fn borrow(
        &mut self,
        who: &str,
        amount: u128,
        duration: u64,
    ) -> Result<cw_multi_test::AppResponse, String> {
        self.exec(
            who,
            &ExecuteMsg::Borrow {
                amount: Uint128::new(amount),
                duration_seconds: duration,
                fixed_deposit_id: None,
            },
            &[],
        )
    }

    fn repay(&mut self, who: &str, amount: u128) -> Result<cw_multi_test::AppResponse, String> {
        self.exec(who, &ExecuteMsg::Repay {}, &coins(amount, "umec"))
    }

    fn wait(&mut self, seconds: u64) {
        self.app.update_block(|b| {
            b.time = b.time.plus_seconds(seconds);
            b.height += seconds / 5;
        });
    }

    fn q<T: serde::de::DeserializeOwned>(&self, msg: &QueryMsg) -> T {
        self.app.wrap().query_wasm_smart(&self.pool, msg).unwrap()
    }

    fn pool_state(&self) -> PoolResponse {
        self.q(&QueryMsg::Pool {})
    }

    fn loan(&self, did: &str) -> Option<Loan> {
        self.q(&QueryMsg::Loan { did: did.into() })
    }

    fn limit(&self, who: &str) -> LimitResponse {
        self.q(&QueryMsg::Limit {
            address: who.into(),
            fixed_deposit_id: None,
            duration_seconds: None,
        })
    }

    fn lender(&self, who: &str) -> LenderResponse {
        self.q(&QueryMsg::Lender {
            address: who.into(),
        })
    }

    fn passport(&self, did: &str) -> PassportResponse {
        self.app
            .wrap()
            .query_wasm_smart(&self.passport, &PassportQuery::Passport { did: did.into() })
            .unwrap()
    }

    fn balance(&self, who: &str) -> u128 {
        self.app
            .wrap()
            .query_balance(who, "umec")
            .unwrap()
            .amount
            .u128()
    }
}

/// The CredwynError code anywhere in the error chain, else the root message.
fn code_of(e: &anyhow::Error) -> String {
    for cause in e.chain() {
        if let Some(ce) = cause.downcast_ref::<CredwynError>() {
            return ce.code().to_string();
        }
    }
    e.root_cause().to_string()
}

fn fee(amount: u128) -> u128 {
    amount * 200 / 10_000
}

fn wasm_attr(res: &cw_multi_test::AppResponse, action: &str, key: &str) -> String {
    res.events
        .iter()
        .filter(|e| {
            e.ty == "wasm"
                && e.attributes
                    .iter()
                    .any(|a| a.key == "action" && a.value == action)
        })
        .flat_map(|e| e.attributes.iter())
        .find(|a| a.key == key)
        .map(|a| a.value.clone())
        .unwrap_or_default()
}

// ---------------------------------------------------------------------------------------------
// Lending
// ---------------------------------------------------------------------------------------------

#[test]
fn deposit_and_withdraw_at_share_value() {
    let mut s = Suite::new();
    let res = s.deposit(LENDER, 100 * MEC).unwrap();
    // The first deposit locks LOCKED_SHARES (1 000 umec) in the pool for good.
    let first = 100 * MEC - LOCKED_SHARES.u128();
    assert_eq!(wasm_attr(&res, "deposit", "shares"), first.to_string());
    assert_eq!(
        s.lender(LENDER),
        LenderResponse {
            shares: Uint128::new(first),
            value: Uint128::new(first)
        }
    );

    s.exec(
        LENDER,
        &ExecuteMsg::Withdraw {
            shares: Uint128::new(40 * MEC),
        },
        &[],
    )
    .unwrap();
    assert_eq!(s.balance(LENDER), 940 * MEC);
    assert_eq!(s.pool_state().total_shares, Uint128::new(60 * MEC));
    assert_eq!(s.lender(LENDER).shares, Uint128::new(first - 40 * MEC));

    let err = s
        .exec(
            LENDER,
            &ExecuteMsg::Withdraw {
                shares: Uint128::new(61 * MEC),
            },
            &[],
        )
        .unwrap_err();
    assert_eq!(err, "InsufficientShares");
    assert_eq!(
        s.deposit(LENDER, 0).unwrap_err(),
        "Cannot transfer empty coins amount"
    );
    let err = s.exec(LENDER, &ExecuteMsg::Deposit {}, &[]).unwrap_err();
    assert_eq!(err, "InvalidFunds");
}

#[test]
fn fees_raise_share_value_for_lenders() {
    let mut s = Suite::funded();
    s.borrow(ALICE, 2 * MEC, DAY).unwrap();
    s.repay(ALICE, 2 * MEC + fee(2 * MEC)).unwrap();
    let p = s.pool_state();
    assert_eq!(p.fees_earned, Uint128::new(fee(2 * MEC)));
    // The lender owns all shares but the locked 1 000, so gets that share of the pool's value.
    let lender = s.lender(LENDER);
    assert_eq!(
        lender.value,
        lender
            .shares
            .multiply_ratio(100 * MEC + fee(2 * MEC), p.total_shares)
    );
    assert!(lender.value > Uint128::new(100 * MEC + fee(2 * MEC) - 2 * LOCKED_SHARES.u128()));

    // A later depositor buys in at the higher share price.
    s.deposit(BOB, 5 * MEC).unwrap();
    let bob = s.lender(BOB);
    assert!(bob.shares < Uint128::new(5 * MEC));
    assert!(
        bob.value <= Uint128::new(5 * MEC),
        "rounding favours the pool"
    );
}

#[test]
fn share_inflation_does_not_pay() {
    // Attacker deposits the smallest amount, then sends MEC straight to the pool to inflate the share price.
    let mut s = Suite::new();
    assert_eq!(
        s.deposit(BOB, LOCKED_SHARES.u128()).unwrap_err(),
        "InvalidFunds",
        "the first deposit must be above the locked shares"
    );
    s.deposit(BOB, LOCKED_SHARES.u128() + 1).unwrap();
    let pool = s.pool.clone();
    s.app
        .send_tokens(Addr::unchecked(BOB), pool, &coins(5 * MEC, "umec"))
        .unwrap();
    // The victim's deposit is either refused (rounds to 0 shares) or keeps almost all its value; the attacker
    // can't take a meaningful part of it because most of the donation now belongs to the locked shares.
    let bob_before = s.lender(BOB).value;
    if s.deposit(LENDER, 15 * MEC).is_ok() {
        let gain = s.lender(BOB).value.u128().saturating_sub(bob_before.u128());
        assert!(gain < MEC / 100, "attacker gained {gain} umec");
    }
    assert!(
        bob_before.u128() < MEC / 100,
        "the donation went mostly to the locked shares"
    );
}

#[test]
fn durations_are_bounded() {
    let mut s = Suite::new();
    let mut bad = pool_init(&s.passport);
    bad.max_duration_seconds = u64::MAX;
    let err = s
        .app
        .instantiate_contract(s.pool_code, Addr::unchecked(ADMIN), &bad, &[], "bad", None)
        .unwrap_err();
    assert_eq!(code_of(&err), "InvalidConfig");
}

#[test]
fn cannot_withdraw_what_is_lent_out() {
    let mut s = Suite::new();
    s.deposit(LENDER, 2 * MEC).unwrap();
    s.borrow(ALICE, 2 * MEC, DAY).unwrap();
    let shares = s.lender(LENDER).shares;
    let err = s
        .exec(LENDER, &ExecuteMsg::Withdraw { shares }, &[])
        .unwrap_err();
    assert_eq!(err, "InsufficientLiquidity");
}

// ---------------------------------------------------------------------------------------------
// Borrowing
// ---------------------------------------------------------------------------------------------

#[test]
fn borrow_happy_path() {
    let mut s = Suite::funded();
    let before = s.balance(ALICE);
    let res = s.borrow(ALICE, 2 * MEC, DAY).unwrap();
    assert_eq!(s.balance(ALICE), before + 2 * MEC);
    assert_eq!(wasm_attr(&res, "borrow", "did"), ALICE_DID);
    assert_eq!(wasm_attr(&res, "borrow", "fee"), fee(2 * MEC).to_string());
    assert_eq!(
        wasm_attr(&res, "record_loan_opened", "loan_id"),
        "1",
        "passport written in the same tx"
    );

    let loan = s.loan(ALICE_DID).unwrap();
    assert_eq!(loan.status, LoanStatus::Open);
    assert_eq!(loan.borrower, Addr::unchecked(ALICE));
    assert_eq!(loan.due_at, loan.opened_at + DAY);
    assert_eq!(loan.default_at, loan.due_at + DAY);
    assert!(s.passport(ALICE_DID).has_open_loan);

    let p = s.pool_state();
    assert_eq!(
        (p.outstanding, p.open_loans, p.loans_made),
        (Uint128::new(2 * MEC), 1, 1)
    );
    assert_eq!(
        p.total_value,
        Uint128::new(100 * MEC),
        "lending doesn't change pool value"
    );
}

#[test]
fn borrow_checks() {
    let mut s = Suite::funded();
    assert_eq!(
        s.borrow(ALICE, 2 * MEC + 1, DAY).unwrap_err(),
        "ExceedsLimit"
    );
    assert_eq!(s.borrow(ALICE, 0, DAY).unwrap_err(), "ExceedsLimit");
    assert_eq!(s.borrow(ALICE, MEC, 59).unwrap_err(), "DurationTooShort");
    assert_eq!(
        s.borrow(ALICE, MEC, 30 * DAY + 1).unwrap_err(),
        "DurationTooLong"
    );
    assert_eq!(s.borrow(NO_ME_ID, MEC, DAY).unwrap_err(), "NoMeId");
    assert_eq!(s.borrow(CAROL_KYC1, MEC, DAY).unwrap_err(), "KycTooLow");

    s.dids.borrow_mut().get_mut(ALICE).unwrap().status = "DID_STATUS_INACTIVE".into();
    assert_eq!(s.borrow(ALICE, MEC, DAY).unwrap_err(), "DidInactive");
    s.dids.borrow_mut().get_mut(ALICE).unwrap().status = "DID_STATUS_ACTIVE".into();

    let msg = ExecuteMsg::Borrow {
        amount: Uint128::new(MEC),
        duration_seconds: DAY,
        fixed_deposit_id: None,
    };
    assert_eq!(
        s.exec(ALICE, &msg, &coins(1, "umec")).unwrap_err(),
        "InvalidFunds"
    );
}

#[test]
fn borrow_is_capped_by_liquidity() {
    let mut s = Suite::new();
    s.deposit(LENDER, MEC).unwrap();
    assert_eq!(s.limit(ALICE).total_limit, Uint128::new(MEC));
    assert_eq!(
        s.borrow(ALICE, 2 * MEC, DAY).unwrap_err(),
        "InsufficientLiquidity"
    );
}

#[test]
fn one_open_loan_per_me_id() {
    let mut s = Suite::funded();
    s.borrow(ALICE, MEC, DAY).unwrap();
    assert_eq!(s.borrow(ALICE, MEC, DAY).unwrap_err(), "OpenLoanOrDefault");

    // A new wallet gets nothing: no ME ID, no loan (QUESTIONS.md Q03).
    assert_eq!(s.borrow(NO_ME_ID, MEC, DAY).unwrap_err(), "NoMeId");

    // The lock follows the ME ID, not the wallet: if the ME ID moves to another address,
    // that address is still refused.
    let mut moved = mock_did(NO_ME_ID, ALICE_DID, 2);
    moved.address = NO_ME_ID.into();
    s.dids.borrow_mut().insert(NO_ME_ID.into(), moved);
    assert_eq!(
        s.borrow(NO_ME_ID, MEC, DAY).unwrap_err(),
        "OpenLoanOrDefault"
    );
}

#[test]
fn passport_is_shared_across_pools() {
    let mut s = Suite::funded();
    let admin = Addr::unchecked(ADMIN);
    let pool_b = s
        .app
        .instantiate_contract(
            s.pool_code,
            admin.clone(),
            &pool_init(&s.passport),
            &[],
            "pool-b",
            None,
        )
        .unwrap();
    s.app
        .execute_contract(
            admin,
            s.passport.clone(),
            &PassportExecute::AddWriter {
                addr: pool_b.to_string(),
            },
            &[],
        )
        .unwrap();
    s.app
        .execute_contract(
            Addr::unchecked(LENDER),
            pool_b.clone(),
            &ExecuteMsg::Deposit {},
            &coins(10 * MEC, "umec"),
        )
        .unwrap();
    s.borrow(ALICE, MEC, DAY).unwrap();
    let err = s
        .app
        .execute_contract(
            Addr::unchecked(ALICE),
            pool_b,
            &ExecuteMsg::Borrow {
                amount: Uint128::new(MEC),
                duration_seconds: DAY,
                fixed_deposit_id: None,
            },
            &[],
        )
        .unwrap_err();
    assert_eq!(code_of(&err), "OpenLoanOrDefault");
}

// ---------------------------------------------------------------------------------------------
// Repaying, tiers, defaults
// ---------------------------------------------------------------------------------------------

#[test]
fn on_time_repayments_climb_to_the_top_tier_and_stop() {
    let mut s = Suite::funded();
    let limits = [2, 5, 10, 25, 25];
    for (i, limit) in limits.iter().enumerate() {
        let amount = limit * MEC;
        assert_eq!(s.limit(ALICE).base_limit, Uint128::new(amount), "round {i}");
        s.app
            .send_tokens(
                Addr::unchecked(LENDER),
                Addr::unchecked(ALICE),
                &coins(fee(amount), "umec"),
            )
            .unwrap();
        s.borrow(ALICE, amount, DAY).unwrap();
        s.wait(DAY / 2);
        let res = s.repay(ALICE, amount + fee(amount)).unwrap();
        assert_eq!(wasm_attr(&res, "repay", "on_time"), "true");
    }
    let p = s.passport(ALICE_DID);
    assert_eq!(
        (p.tier, p.repaid_on_time, p.loans_taken),
        (3, 5, 5),
        "capped at the top tier"
    );
}

#[test]
fn late_repayment_keeps_the_tier() {
    let mut s = Suite::funded();
    s.borrow(ALICE, MEC, DAY).unwrap();
    s.wait(DAY + 1);
    let res = s.repay(ALICE, MEC + fee(MEC)).unwrap();
    assert_eq!(wasm_attr(&res, "repay", "on_time"), "false");
    let p = s.passport(ALICE_DID);
    assert_eq!((p.tier, p.repaid_late), (0, 1));
    assert_eq!(s.loan(ALICE_DID).unwrap().on_time, Some(false));
}

#[test]
fn repay_needs_the_full_amount_and_refunds_extra() {
    let mut s = Suite::funded();
    s.borrow(ALICE, 2 * MEC, DAY).unwrap();
    assert_eq!(
        s.repay(ALICE, 2 * MEC).unwrap_err(),
        "InsufficientRepayment"
    );
    // Wrong token while the loan is open.
    let err = s
        .exec(ALICE, &ExecuteMsg::Repay {}, &[coin(MEC, "uatom")])
        .unwrap_err();
    assert_eq!(err, "InvalidFunds");
    let before = s.balance(ALICE);
    s.repay(ALICE, 3 * MEC).unwrap();
    assert_eq!(s.balance(ALICE), before - 2 * MEC - fee(2 * MEC));
    assert_eq!(s.repay(ALICE, MEC).unwrap_err(), "NoOpenLoan");
    assert_eq!(s.repay(NO_ME_ID, MEC).unwrap_err(), "NoMeId");
}

#[test]
fn no_deposits_while_the_pool_is_worth_nothing() {
    // Q05: everything lent has defaulted, so the old lenders' shares are worth 0.
    let mut s = Suite::new();
    s.deposit(LENDER, 2 * MEC).unwrap();
    s.borrow(ALICE, 2 * MEC, DAY).unwrap();
    s.wait(2 * DAY + 1);
    s.exec(
        BOB,
        &ExecuteMsg::MarkDefault {
            did: ALICE_DID.into(),
        },
        &[],
    )
    .unwrap();
    assert!(s.pool_state().total_value.is_zero());
    assert_eq!(s.deposit(BOB, MEC).unwrap_err(), "InvalidFunds");

    // The defaulter repays: the pool has value again and deposits reopen at the share price.
    s.repay(ALICE, 2 * MEC + fee(2 * MEC)).unwrap();
    s.deposit(BOB, MEC).unwrap();
    assert!(
        s.lender(BOB).shares < Uint128::new(MEC),
        "fees raised the share price"
    );
}

#[test]
fn default_locks_then_the_way_back_resets_the_tier() {
    let mut s = Suite::funded();
    // Reach tier 1 first.
    s.borrow(ALICE, 2 * MEC, DAY).unwrap();
    s.wait(60);
    s.repay(ALICE, 2 * MEC + fee(2 * MEC)).unwrap();
    s.borrow(ALICE, 5 * MEC, DAY).unwrap();

    let mark = ExecuteMsg::MarkDefault {
        did: ALICE_DID.into(),
    };
    s.wait(2 * DAY);
    assert_eq!(
        s.exec(BOB, &mark, &[]).unwrap_err(),
        "NotDue",
        "due + grace is exactly 2 days"
    );
    s.wait(1);
    let value_before = s.pool_state().total_value;
    let res = s.exec(BOB, &mark, &[]).unwrap();
    assert_eq!(wasm_attr(&res, "mark_default", "caller"), BOB);
    assert_eq!(s.exec(BOB, &mark, &[]).unwrap_err(), "NoOpenLoan");

    let p = s.pool_state();
    assert_eq!((p.open_defaults, p.open_loans), (1, 0));
    assert_eq!(p.defaulted_principal, Uint128::new(5 * MEC));
    assert_eq!(
        p.total_value,
        value_before - Uint128::new(5 * MEC),
        "lenders take the loss"
    );
    let passport = s.passport(ALICE_DID);
    assert!(passport.open_default);
    assert_eq!(s.loan(ALICE_DID).unwrap().status, LoanStatus::Defaulted);
    assert_eq!(s.borrow(ALICE, MEC, DAY).unwrap_err(), "OpenLoanOrDefault");
    assert_eq!(s.limit(ALICE).reason.as_deref(), Some("OpenLoanOrDefault"));

    // The way back.
    let res = s.repay(ALICE, 5 * MEC + fee(5 * MEC)).unwrap();
    assert_eq!(wasm_attr(&res, "repay", "cleared_default"), "true");
    let passport = s.passport(ALICE_DID);
    assert_eq!(
        (passport.open_default, passport.tier, passport.defaults),
        (false, 0, 1)
    );
    let loan = s.loan(ALICE_DID).unwrap();
    assert!(loan.cleared_at.is_some());
    let p = s.pool_state();
    assert_eq!(
        (p.open_defaults, p.defaulted_principal),
        (0, Uint128::zero())
    );
    assert_eq!(
        p.total_value,
        value_before + Uint128::new(fee(5 * MEC)),
        "recovered with the fee"
    );
    s.borrow(ALICE, 2 * MEC, DAY).unwrap();
}

// ---------------------------------------------------------------------------------------------
// Queries and admin
// ---------------------------------------------------------------------------------------------

#[test]
fn limit_query_reports_reasons() {
    let mut s = Suite::funded();
    let l = s.limit(ALICE);
    assert!(l.eligible);
    assert_eq!(
        (l.did.as_deref(), l.kyc_level, l.tier),
        (Some(ALICE_DID), 2, 0)
    );
    assert_eq!(l.total_limit, Uint128::new(2 * MEC));

    let l = s.limit(NO_ME_ID);
    assert_eq!(
        (l.eligible, l.did, l.reason.as_deref()),
        (false, None, Some("NoMeId"))
    );
    assert_eq!(s.limit(CAROL_KYC1).reason.as_deref(), Some("KycTooLow"));

    s.borrow(ALICE, MEC, DAY).unwrap();
    let l = s.limit(ALICE);
    assert_eq!(
        (l.eligible, l.reason.as_deref(), l.total_limit),
        (false, Some("OpenLoanOrDefault"), Uint128::zero())
    );
}

#[test]
fn loan_history_newest_first() {
    let mut s = Suite::funded();
    for _ in 0..3 {
        s.borrow(ALICE, MEC, DAY).unwrap();
        s.repay(ALICE, MEC + fee(MEC)).unwrap();
    }
    s.borrow(BOB, MEC, DAY).unwrap();
    let all: LoansResponse = s.q(&QueryMsg::Loans {
        did: ALICE_DID.into(),
        start_after: None,
        limit: None,
    });
    assert_eq!(
        all.loans.iter().map(|l| l.loan_id).collect::<Vec<_>>(),
        vec![3, 2, 1]
    );
    let page: LoansResponse = s.q(&QueryMsg::Loans {
        did: ALICE_DID.into(),
        start_after: Some(3),
        limit: Some(1),
    });
    assert_eq!(page.loans[0].loan_id, 2);
    assert_eq!(
        s.loan(ALICE_DID).unwrap().loan_id,
        3,
        "latest repaid loan when none is open"
    );
    assert_eq!(s.loan(BOB_DID).unwrap().status, LoanStatus::Open);
    assert_eq!(s.loan("0000000009999"), None);
}

#[test]
fn pause_blocks_new_risk_only() {
    let mut s = Suite::funded();
    s.borrow(ALICE, MEC, DAY).unwrap();
    assert_eq!(
        s.exec(ALICE, &ExecuteMsg::Pause {}, &[]).unwrap_err(),
        "Unauthorized"
    );
    s.exec(ADMIN, &ExecuteMsg::Pause {}, &[]).unwrap();
    assert_eq!(s.borrow(BOB, MEC, DAY).unwrap_err(), "Paused");
    assert_eq!(s.deposit(LENDER, MEC).unwrap_err(), "Paused");
    assert_eq!(s.limit(BOB).reason.as_deref(), Some("Paused"));
    s.repay(ALICE, MEC + fee(MEC)).unwrap();
    s.exec(
        LENDER,
        &ExecuteMsg::Withdraw {
            shares: Uint128::new(MEC),
        },
        &[],
    )
    .unwrap();
    s.exec(ADMIN, &ExecuteMsg::Unpause {}, &[]).unwrap();
    s.borrow(BOB, MEC, DAY).unwrap();
}

#[test]
fn config_is_validated() {
    let mut s = Suite::funded();
    let update = |tier_limits: Option<Vec<Uint128>>, fee_bps: Option<u16>, min: Option<u64>| {
        ExecuteMsg::UpdateConfig {
            admin: None,
            min_kyc_level: None,
            tier_limits,
            fee_bps,
            grace_seconds: None,
            min_duration_seconds: min,
            max_duration_seconds: None,
            boost_bps: None,
        }
    };
    let down = Some(vec![Uint128::new(5), Uint128::new(2)]);
    assert_eq!(
        s.exec(ADMIN, &update(down, None, None), &[]).unwrap_err(),
        "InvalidConfig"
    );
    assert_eq!(
        s.exec(ADMIN, &update(Some(vec![]), None, None), &[])
            .unwrap_err(),
        "InvalidConfig"
    );
    assert_eq!(
        s.exec(ADMIN, &update(None, Some(10_001), None), &[])
            .unwrap_err(),
        "InvalidConfig"
    );
    assert_eq!(
        s.exec(ADMIN, &update(None, None, Some(0)), &[])
            .unwrap_err(),
        "InvalidConfig"
    );
    assert_eq!(
        s.exec(ALICE, &update(None, Some(100), None), &[])
            .unwrap_err(),
        "Unauthorized"
    );
    s.exec(ADMIN, &update(None, Some(100), None), &[]).unwrap();

    let mut bad = pool_init(&s.passport);
    bad.denom = "uatom".into();
    let err = s
        .app
        .instantiate_contract(s.pool_code, Addr::unchecked(ADMIN), &bad, &[], "bad", None)
        .unwrap_err();
    assert_eq!(code_of(&err), "InvalidConfig");
}

// ---------------------------------------------------------------------------------------------
// Savings boost (C5)
// ---------------------------------------------------------------------------------------------

impl Suite {
    fn now(&self) -> u64 {
        self.app.block_info().time.seconds()
    }

    fn add_deposit(&mut self, id: u64, owner: &str, principal: u128, ends_in: u64) {
        let end = self.now() + ends_in;
        self.deposits
            .borrow_mut()
            .insert(id, mock_fixed_deposit(owner, principal, end));
    }

    fn borrow_boosted(
        &mut self,
        who: &str,
        amount: u128,
        duration: u64,
        id: u64,
    ) -> Result<cw_multi_test::AppResponse, String> {
        self.exec(
            who,
            &ExecuteMsg::Borrow {
                amount: Uint128::new(amount),
                duration_seconds: duration,
                fixed_deposit_id: Some(id),
            },
            &[],
        )
    }

    fn limit_with(&self, who: &str, id: u64, duration: Option<u64>) -> LimitResponse {
        self.q(&QueryMsg::Limit {
            address: who.into(),
            fixed_deposit_id: Some(id),
            duration_seconds: duration,
        })
    }
}

impl Suite {
    /// Funded pool with ALICE at tier 1 (one unboosted loan repaid on time): the boost starts there (Q10).
    /// Tier 1 base limit is 5 MEC, so the boost cap is 2.5 MEC.
    fn alice_at_tier_1() -> Self {
        let mut s = Self::funded();
        s.borrow(ALICE, 2 * MEC, DAY).unwrap();
        s.wait(60); // held for min_duration_seconds, so the repay earns a tier step (P15)
        s.repay(ALICE, 2 * MEC + fee(2 * MEC)).unwrap();
        assert_eq!(s.passport(ALICE_DID).tier, 1);
        s
    }
}

#[test]
fn boost_is_locked_at_tier_0() {
    // Q10: a fresh ME ID can't use a (withdrawable) deposit to borrow more on its first loan.
    let mut s = Suite::funded();
    s.add_deposit(7, ALICE, 4 * MEC, 60 * DAY);
    assert_eq!(
        s.borrow_boosted(ALICE, MEC, DAY, 7).unwrap_err(),
        "BoostLocked"
    );
    let l = s.limit_with(ALICE, 7, Some(DAY));
    assert!(l.eligible);
    assert_eq!(
        (l.boost, l.boost_reason.as_deref(), l.total_limit),
        (Uint128::zero(), Some("BoostLocked"), Uint128::new(2 * MEC))
    );
}

#[test]
fn boost_raises_the_limit_by_a_share_of_the_deposit() {
    let mut s = Suite::alice_at_tier_1();
    s.add_deposit(7, ALICE, 4 * MEC, 60 * DAY);
    let l = s.limit_with(ALICE, 7, Some(DAY));
    assert_eq!(
        (l.base_limit, l.boost, l.total_limit),
        (
            Uint128::new(5 * MEC),
            Uint128::new(MEC),
            Uint128::new(6 * MEC)
        )
    );
    assert_eq!(l.boost_reason, None);

    assert_eq!(
        s.borrow_boosted(ALICE, 6 * MEC + 1, DAY, 7).unwrap_err(),
        "ExceedsLimit"
    );
    let res = s.borrow_boosted(ALICE, 6 * MEC, DAY, 7).unwrap();
    assert_eq!(wasm_attr(&res, "borrow", "boost"), MEC.to_string());
    let loan = s.loan(ALICE_DID).unwrap();
    assert_eq!(
        (loan.boost, loan.fixed_deposit_id),
        (Uint128::new(MEC), Some(7))
    );
}

#[test]
fn boost_works_with_fixed_deposit_id_zero() {
    // P05: the chain's first fixed deposit has id 0; it must not be read as "no deposit".
    let mut s = Suite::alice_at_tier_1();
    s.add_deposit(0, ALICE, 4 * MEC, 60 * DAY);
    assert_eq!(s.limit_with(ALICE, 0, Some(DAY)).boost, Uint128::new(MEC));
    s.borrow_boosted(ALICE, 6 * MEC, DAY, 0).unwrap();
    let loan = s.loan(ALICE_DID).unwrap();
    assert_eq!(
        (loan.boost, loan.fixed_deposit_id),
        (Uint128::new(MEC), Some(0))
    );
}

#[test]
fn boost_is_capped_at_half_the_base_limit() {
    let mut s = Suite::alice_at_tier_1();
    s.add_deposit(7, ALICE, 1_000 * MEC, 60 * DAY);
    let l = s.limit_with(ALICE, 7, Some(DAY));
    assert_eq!(
        (l.boost, l.total_limit),
        (Uint128::new(5 * MEC / 2), Uint128::new(15 * MEC / 2)),
        "Q10: boost <= half the base limit"
    );
}

#[test]
fn boost_needs_the_borrowers_own_deposit() {
    let mut s = Suite::alice_at_tier_1();
    s.add_deposit(8, BOB, 4 * MEC, 60 * DAY);
    // ME answers by id whatever address is asked (spike C1-4), so the pool must check the owner.
    assert_eq!(
        s.borrow_boosted(ALICE, MEC, DAY, 8).unwrap_err(),
        "DepositNotOwned"
    );
    assert_eq!(
        s.borrow_boosted(ALICE, MEC, DAY, 99).unwrap_err(),
        "DepositNotOwned"
    );
    let l = s.limit_with(ALICE, 8, Some(DAY));
    assert!(
        l.eligible,
        "a bad deposit doesn't make the borrower ineligible"
    );
    assert_eq!(
        (l.boost, l.boost_reason.as_deref()),
        (Uint128::zero(), Some("DepositNotOwned"))
    );
    assert_eq!(l.total_limit, Uint128::new(5 * MEC));

    let mut other_denom = mock_fixed_deposit(ALICE, 4 * MEC, s.now() + 60 * DAY);
    other_denom.principal.denom = "uatom".into();
    s.deposits.borrow_mut().insert(9, other_denom);
    assert_eq!(
        s.borrow_boosted(ALICE, MEC, DAY, 9).unwrap_err(),
        "DepositNotOwned"
    );
}

#[test]
fn boost_deposit_must_outlast_the_loan() {
    let mut s = Suite::alice_at_tier_1();
    s.add_deposit(7, ALICE, 4 * MEC, 10 * DAY);
    assert_eq!(
        s.borrow_boosted(ALICE, MEC, 10 * DAY, 7).unwrap_err(),
        "DepositUnlocksTooEarly"
    );
    // `limit` judges by the duration asked, defaulting to the longest loan (30 days).
    assert_eq!(
        s.limit_with(ALICE, 7, None).boost_reason.as_deref(),
        Some("DepositUnlocksTooEarly")
    );
    assert_eq!(
        s.limit_with(ALICE, 7, Some(9 * DAY)).boost,
        Uint128::new(MEC)
    );
    s.borrow_boosted(ALICE, 6 * MEC, 9 * DAY, 7).unwrap();
}

#[test]
fn repay_reports_whether_the_deposit_was_kept() {
    let mut s = Suite::alice_at_tier_1();
    s.add_deposit(7, ALICE, 4 * MEC, 60 * DAY);
    s.borrow_boosted(ALICE, 6 * MEC, DAY, 7).unwrap();
    s.wait(60);
    let res = s.repay(ALICE, 6 * MEC + fee(6 * MEC)).unwrap();
    assert_eq!(wasm_attr(&res, "repay", "deposit_kept"), "true");

    // Withdrawn early (ME allows it): the repay still works and still climbs, but the history shows it.
    s.borrow_boosted(ALICE, 11 * MEC, DAY, 7).unwrap();
    s.deposits.borrow_mut().remove(&7);
    s.wait(60);
    let res = s.repay(ALICE, 11 * MEC + fee(11 * MEC)).unwrap();
    assert_eq!(wasm_attr(&res, "repay", "deposit_kept"), "false");
    assert_eq!(s.passport(ALICE_DID).tier, 3);

    // Unboosted loans don't carry the attribute.
    s.borrow(ALICE, MEC, DAY).unwrap();
    let res = s.repay(ALICE, MEC + fee(MEC)).unwrap();
    assert_eq!(wasm_attr(&res, "repay", "deposit_kept"), "");
}

#[test]
fn boost_off_when_boost_bps_is_zero() {
    let mut s = Suite::funded();
    s.add_deposit(7, ALICE, 4 * MEC, 60 * DAY);
    let off = ExecuteMsg::UpdateConfig {
        admin: None,
        min_kyc_level: None,
        tier_limits: None,
        fee_bps: None,
        grace_seconds: None,
        min_duration_seconds: None,
        max_duration_seconds: None,
        boost_bps: Some(0),
    };
    s.exec(ADMIN, &off, &[]).unwrap();
    assert_eq!(s.limit_with(ALICE, 7, Some(DAY)).boost, Uint128::zero());
    assert_eq!(
        s.borrow_boosted(ALICE, 2 * MEC + 1, DAY, 7).unwrap_err(),
        "ExceedsLimit"
    );
}

// ---------------------------------------------------------------------------------------------
// Security pass (2026-12-10, QUESTIONS.md P15)
// ---------------------------------------------------------------------------------------------

/// Attack: climb to the top tier with dust loans repaid at once (1 umec has no fee), then borrow the top limit.
/// A repayment only earns a tier step if the loan was at least half the tier's limit and was held for at least
/// `min_duration_seconds`.
#[test]
fn dust_loans_do_not_climb_tiers() {
    let mut s = Suite::funded();
    for _ in 0..3 {
        s.borrow(ALICE, 1, 60).unwrap();
        let res = s.repay(ALICE, 1).unwrap();
        assert_eq!(wasm_attr(&res, "repay", "on_time"), "true");
        assert_eq!(wasm_attr(&res, "repay", "tier_credit"), "false");
        assert_eq!(wasm_attr(&res, "repay", "new_tier"), "0");
    }
    assert_eq!(s.passport(ALICE_DID).tier, 0);
    assert_eq!(
        s.passport(ALICE_DID).repaid_on_time,
        3,
        "still counted as on time"
    );
    assert_eq!(s.limit(ALICE).total_limit.u128(), 2 * MEC);
}

#[test]
fn a_loan_repaid_at_once_does_not_climb() {
    let mut s = Suite::funded();
    // Half the tier-0 limit, but repaid before min_duration_seconds (60 s) has passed.
    s.borrow(ALICE, MEC, 600).unwrap();
    s.wait(59);
    let res = s.repay(ALICE, MEC + fee(MEC)).unwrap();
    assert_eq!(wasm_attr(&res, "repay", "tier_credit"), "false");
    assert_eq!(s.passport(ALICE_DID).tier, 0);
    // Held for min_duration_seconds and at least half the limit: counts.
    s.borrow(ALICE, MEC, 600).unwrap();
    s.wait(60);
    let res = s.repay(ALICE, MEC + fee(MEC)).unwrap();
    assert_eq!(wasm_attr(&res, "repay", "tier_credit"), "true");
    assert_eq!(s.passport(ALICE_DID).tier, 1);
}

/// Two pools on one Passport: the second has only two tiers. A borrower at tier 3 lends there at its top tier
/// (1); repaying on time must not drop their Passport tier to 2.
#[test]
fn a_pool_with_fewer_tiers_never_demotes() {
    let mut s = Suite::funded();
    for limit in [2 * MEC, 5 * MEC, 10 * MEC] {
        s.borrow(ALICE, limit, 60).unwrap();
        s.wait(60);
        s.repay(ALICE, limit + fee(limit)).unwrap();
    }
    assert_eq!(s.passport(ALICE_DID).tier, 3);

    let mut init = pool_init(&s.passport);
    init.tier_limits = vec![Uint128::new(MEC), Uint128::new(2 * MEC)];
    let small = s
        .app
        .instantiate_contract(
            s.pool_code,
            Addr::unchecked(ADMIN),
            &init,
            &[],
            "small",
            None,
        )
        .unwrap();
    s.app
        .execute_contract(
            Addr::unchecked(ADMIN),
            s.passport.clone(),
            &PassportExecute::AddWriter {
                addr: small.to_string(),
            },
            &[],
        )
        .unwrap();
    s.app
        .execute_contract(
            Addr::unchecked(LENDER),
            small.clone(),
            &ExecuteMsg::Deposit {},
            &coins(10 * MEC, "umec"),
        )
        .unwrap();
    let borrow = ExecuteMsg::Borrow {
        amount: Uint128::new(2 * MEC),
        duration_seconds: 600,
        fixed_deposit_id: None,
    };
    s.app
        .execute_contract(Addr::unchecked(ALICE), small.clone(), &borrow, &[])
        .unwrap();
    s.wait(60);
    s.app
        .execute_contract(
            Addr::unchecked(ALICE),
            small.clone(),
            &ExecuteMsg::Repay {},
            &coins(2 * MEC + fee(2 * MEC), "umec"),
        )
        .unwrap();
    assert_eq!(
        s.passport(ALICE_DID).tier,
        3,
        "the small pool's top tier is 1, but the Passport keeps tier 3"
    );
}

// ---------------------------------------------------------------------------------------------
// Agent credit lines (v1.4.0, QUESTIONS.md Q12)
// ---------------------------------------------------------------------------------------------

const AGENT: &str = "me1agent";
const AGENT2: &str = "me1agenttwo";

impl Suite {
    /// Funded pool; AGENT and AGENT2 hold 5 MEC each for fees (sent by the lender).
    fn with_agents() -> Self {
        let mut s = Self::funded();
        for a in [AGENT, AGENT2] {
            s.app
                .send_tokens(
                    Addr::unchecked(LENDER),
                    Addr::unchecked(a),
                    &coins(5 * MEC, "umec"),
                )
                .unwrap();
        }
        s
    }

    fn delegate(
        &mut self,
        owner: &str,
        agent: &str,
        cap: u128,
    ) -> Result<cw_multi_test::AppResponse, String> {
        self.exec(
            owner,
            &ExecuteMsg::Delegate {
                agent: agent.into(),
                cap: Uint128::new(cap),
            },
            &[],
        )
    }

    fn revoke(&mut self, owner: &str, agent: &str) -> Result<cw_multi_test::AppResponse, String> {
        self.exec(
            owner,
            &ExecuteMsg::Revoke {
                agent: agent.into(),
            },
            &[],
        )
    }

    fn agent_borrow(
        &mut self,
        agent: &str,
        owner: &str,
        amount: u128,
        duration: u64,
    ) -> Result<cw_multi_test::AppResponse, String> {
        self.exec(
            agent,
            &ExecuteMsg::AgentBorrow {
                owner: owner.into(),
                amount: Uint128::new(amount),
                duration_seconds: duration,
            },
            &[],
        )
    }

    fn agent_repay(
        &mut self,
        agent: &str,
        owner: &str,
        amount: u128,
    ) -> Result<cw_multi_test::AppResponse, String> {
        self.exec(
            agent,
            &ExecuteMsg::AgentRepay {
                owner: owner.into(),
            },
            &coins(amount, "umec"),
        )
    }

    fn lines(&self, owner: Option<&str>, agent: Option<&str>) -> AgentLinesResponse {
        self.q(&QueryMsg::AgentLines {
            owner: owner.map(Into::into),
            agent: agent.map(Into::into),
        })
    }
}

#[test]
fn agent_borrows_on_the_owners_me_id_and_the_owner_climbs() {
    let mut s = Suite::with_agents();
    let res = s.delegate(ALICE, AGENT, MEC).unwrap();
    assert_eq!(wasm_attr(&res, "delegate", "did"), ALICE_DID);
    assert_eq!(wasm_attr(&res, "delegate", "cap"), MEC.to_string());
    let line = &s.lines(Some(ALICE), None).lines[0];
    assert!(line.eligible);
    // Tier 0 base limit 2 MEC; an agent gets at most half of it (AGENT_CAP_BPS) and the owner's cap is 1 MEC.
    assert_eq!(line.available, Uint128::new(MEC));

    let before = s.balance(AGENT);
    let res = s.agent_borrow(AGENT, ALICE, MEC, DAY).unwrap();
    assert_eq!(s.balance(AGENT), before + MEC, "the agent gets the umec");
    assert_eq!(wasm_attr(&res, "borrow", "did"), ALICE_DID);
    assert_eq!(wasm_attr(&res, "borrow", "agent"), AGENT);
    assert_eq!(wasm_attr(&res, "borrow", "owner"), ALICE);
    let loan = s.loan(ALICE_DID).unwrap();
    assert_eq!(loan.agent, Some(Addr::unchecked(AGENT)));
    assert_eq!(loan.borrower, Addr::unchecked(AGENT));
    assert!(
        s.passport(ALICE_DID).has_open_loan,
        "the agent loan is the ME ID's open loan"
    );

    // One open loan per ME ID: neither the owner nor another agent can borrow now.
    assert_eq!(s.borrow(ALICE, MEC, DAY).unwrap_err(), "OpenLoanOrDefault");
    s.delegate(ALICE, AGENT2, MEC).unwrap();
    assert_eq!(
        s.agent_borrow(AGENT2, ALICE, MEC, DAY).unwrap_err(),
        "OpenLoanOrDefault"
    );
    assert_eq!(
        s.lines(Some(ALICE), Some(AGENT2)).lines[0]
            .reason
            .as_deref(),
        Some("OpenLoanOrDefault")
    );

    // An on-time repay of a loan at the agent cap (half the tier limit) earns the owner a tier step.
    s.wait(60);
    let res = s.agent_repay(AGENT, ALICE, MEC + fee(MEC)).unwrap();
    assert_eq!(wasm_attr(&res, "repay", "agent"), AGENT);
    assert_eq!(wasm_attr(&res, "repay", "tier_credit"), "true");
    assert_eq!(s.passport(ALICE_DID).tier, 1);
    // Tier 1 base limit 5 MEC: half is 2.5 MEC, but the owner's cap of 1 MEC still binds.
    assert_eq!(
        s.lines(Some(ALICE), Some(AGENT)).lines[0].available,
        Uint128::new(MEC)
    );
    s.borrow(ALICE, 5 * MEC, DAY).unwrap();
}

#[test]
fn agent_borrow_is_capped_by_the_line_and_by_half_the_limit() {
    let mut s = Suite::with_agents();
    s.delegate(ALICE, AGENT, 10 * MEC).unwrap();
    assert_eq!(
        s.lines(None, Some(AGENT)).lines[0].available,
        Uint128::new(MEC)
    );
    assert_eq!(
        s.agent_borrow(AGENT, ALICE, MEC + 1, DAY).unwrap_err(),
        "ExceedsLimit"
    );
    assert_eq!(
        s.agent_borrow(AGENT, ALICE, 0, DAY).unwrap_err(),
        "ExceedsLimit"
    );
    assert_eq!(
        s.agent_borrow(AGENT, ALICE, MEC, 59).unwrap_err(),
        "DurationTooShort"
    );

    // Delegating again changes the cap (it doesn't add a second line).
    s.delegate(ALICE, AGENT, MEC / 2).unwrap();
    assert_eq!(s.lines(Some(ALICE), None).lines.len(), 1);
    assert_eq!(
        s.agent_borrow(AGENT, ALICE, MEC / 2 + 1, DAY).unwrap_err(),
        "ExceedsLimit"
    );
    s.agent_borrow(AGENT, ALICE, MEC / 2, DAY).unwrap();
}

#[test]
fn agent_lines_refuse_strangers_and_bad_setups() {
    let mut s = Suite::with_agents();
    // No line, or a line for another agent.
    assert_eq!(
        s.agent_borrow(AGENT, ALICE, MEC, DAY).unwrap_err(),
        "NoAgentLine"
    );
    s.delegate(ALICE, AGENT2, MEC).unwrap();
    assert_eq!(
        s.agent_borrow(AGENT, ALICE, MEC, DAY).unwrap_err(),
        "NoAgentLine"
    );
    // A line from Alice is not a line from Bob.
    assert_eq!(
        s.agent_borrow(AGENT2, BOB, MEC, DAY).unwrap_err(),
        "NoAgentLine"
    );
    // Only an ME ID can delegate; not to itself; cap above 0; no funds.
    assert_eq!(s.delegate(NO_ME_ID, AGENT, MEC).unwrap_err(), "NoMeId");
    assert_eq!(s.delegate(ALICE, ALICE, MEC).unwrap_err(), "InvalidConfig");
    assert_eq!(s.delegate(ALICE, AGENT, 0).unwrap_err(), "InvalidConfig");
    let msg = ExecuteMsg::Delegate {
        agent: AGENT.into(),
        cap: Uint128::new(MEC),
    };
    assert_eq!(
        s.exec(ALICE, &msg, &coins(1, "umec")).unwrap_err(),
        "InvalidFunds"
    );
    assert_eq!(s.revoke(ALICE, AGENT).unwrap_err(), "NoAgentLine");
    assert_eq!(
        s.agent_borrow(AGENT2, NO_ME_ID, MEC, DAY).unwrap_err(),
        "NoMeId"
    );

    // The owner's ME ID must pass the normal borrow checks: KYC level 1 can delegate but its agent can't borrow.
    s.delegate(CAROL_KYC1, AGENT, MEC).unwrap();
    assert_eq!(
        s.agent_borrow(AGENT, CAROL_KYC1, MEC, DAY).unwrap_err(),
        "KycTooLow"
    );
    assert_eq!(
        s.lines(Some(CAROL_KYC1), Some(AGENT)).lines[0]
            .reason
            .as_deref(),
        Some("KycTooLow")
    );
    s.dids.borrow_mut().get_mut(ALICE).unwrap().status = "DID_STATUS_INACTIVE".into();
    assert_eq!(
        s.agent_borrow(AGENT2, ALICE, MEC, DAY).unwrap_err(),
        "DidInactive"
    );
    assert_eq!(s.delegate(ALICE, AGENT, MEC).unwrap_err(), "DidInactive");
}

#[test]
fn at_most_five_agent_lines_per_me_id() {
    let mut s = Suite::with_agents();
    for i in 0..5 {
        s.delegate(ALICE, &format!("me1bot{i}"), MEC).unwrap();
    }
    assert_eq!(
        s.delegate(ALICE, AGENT, MEC).unwrap_err(),
        "TooManyAgentLines"
    );
    s.delegate(ALICE, "me1bot0", 2 * MEC).unwrap(); // changing a cap still works
    s.revoke(ALICE, "me1bot0").unwrap();
    s.delegate(ALICE, AGENT, MEC).unwrap();
    assert_eq!(s.lines(Some(ALICE), None).lines.len(), 5);
}

#[test]
fn revoke_stops_new_loans_but_the_open_one_can_still_be_repaid() {
    let mut s = Suite::with_agents();
    s.delegate(ALICE, AGENT, MEC).unwrap();
    s.agent_borrow(AGENT, ALICE, MEC, DAY).unwrap();
    let res = s.revoke(ALICE, AGENT).unwrap();
    assert_eq!(wasm_attr(&res, "revoke", "agent"), AGENT);
    assert!(s.lines(None, Some(AGENT)).lines.is_empty());
    // Only the agent that borrowed can use agent_repay.
    assert_eq!(
        s.agent_repay(AGENT2, ALICE, MEC + fee(MEC)).unwrap_err(),
        "Unauthorized"
    );
    s.agent_repay(AGENT, ALICE, MEC + fee(MEC)).unwrap();
    assert_eq!(
        s.agent_borrow(AGENT, ALICE, MEC, DAY).unwrap_err(),
        "NoAgentLine"
    );
    // agent_repay never repays the owner's own loan.
    s.borrow(ALICE, MEC, DAY).unwrap();
    assert_eq!(
        s.agent_repay(AGENT, ALICE, MEC + fee(MEC)).unwrap_err(),
        "Unauthorized"
    );
}

#[test]
fn the_owner_can_repay_an_agent_loan() {
    let mut s = Suite::with_agents();
    s.delegate(ALICE, AGENT, MEC).unwrap();
    s.agent_borrow(AGENT, ALICE, MEC, DAY).unwrap();
    let before = s.balance(ALICE);
    let res = s.repay(ALICE, MEC + fee(MEC) + 7).unwrap();
    assert_eq!(wasm_attr(&res, "repay", "agent"), AGENT);
    assert_eq!(
        s.balance(ALICE),
        before - MEC - fee(MEC),
        "the extra goes back to the payer"
    );
    assert_eq!(s.loan(ALICE_DID).unwrap().status, LoanStatus::Repaid);
}

#[test]
fn an_agent_default_locks_the_owners_me_id() {
    let mut s = Suite::with_agents();
    s.delegate(ALICE, AGENT, MEC).unwrap();
    s.agent_borrow(AGENT, ALICE, MEC, DAY).unwrap();
    s.wait(2 * DAY + 1);
    s.exec(
        BOB,
        &ExecuteMsg::MarkDefault {
            did: ALICE_DID.into(),
        },
        &[],
    )
    .unwrap();
    assert!(s.passport(ALICE_DID).open_default);
    assert_eq!(s.borrow(ALICE, MEC, DAY).unwrap_err(), "OpenLoanOrDefault");
    assert_eq!(
        s.agent_borrow(AGENT, ALICE, MEC, DAY).unwrap_err(),
        "OpenLoanOrDefault"
    );
    // A new wallet with the same ME ID is still locked out.
    s.dids
        .borrow_mut()
        .insert(NO_ME_ID.into(), mock_did(NO_ME_ID, ALICE_DID, 2));
    assert_eq!(
        s.borrow(NO_ME_ID, MEC, DAY).unwrap_err(),
        "OpenLoanOrDefault"
    );
    // The way back works for the owner too, and resets the tier.
    let res = s.repay(ALICE, MEC + fee(MEC)).unwrap();
    assert_eq!(wasm_attr(&res, "repay", "cleared_default"), "true");
    assert_eq!(s.passport(ALICE_DID).tier, 0);
}

#[test]
fn pause_blocks_agent_borrow_but_not_repay_or_revoke() {
    let mut s = Suite::with_agents();
    s.delegate(ALICE, AGENT, MEC).unwrap();
    s.agent_borrow(AGENT, ALICE, MEC / 2, DAY).unwrap();
    s.exec(ADMIN, &ExecuteMsg::Pause {}, &[]).unwrap();
    s.agent_repay(AGENT, ALICE, MEC / 2 + fee(MEC / 2)).unwrap();
    assert_eq!(
        s.agent_borrow(AGENT, ALICE, MEC, DAY).unwrap_err(),
        "Paused"
    );
    assert_eq!(
        s.lines(Some(ALICE), None).lines[0].reason.as_deref(),
        Some("Paused")
    );
    s.revoke(ALICE, AGENT).unwrap();
}

#[test]
fn agent_lines_query_by_owner_agent_or_both() {
    let mut s = Suite::with_agents();
    s.delegate(ALICE, AGENT, MEC).unwrap();
    s.delegate(BOB, AGENT, 2 * MEC).unwrap();
    s.delegate(ALICE, AGENT2, MEC).unwrap();
    assert_eq!(s.lines(Some(ALICE), None).lines.len(), 2);
    let by_agent = s.lines(None, Some(AGENT)).lines;
    assert_eq!(by_agent.len(), 2);
    assert!(by_agent
        .iter()
        .any(|l| l.line.did == BOB_DID && l.line.cap == Uint128::new(2 * MEC)));
    assert_eq!(s.lines(Some(BOB), Some(AGENT2)).lines.len(), 0);
    assert_eq!(s.lines(Some(NO_ME_ID), None).lines.len(), 0);
    let err = s
        .app
        .wrap()
        .query_wasm_smart::<AgentLinesResponse>(
            &s.pool,
            &QueryMsg::AgentLines {
                owner: None,
                agent: None,
            },
        )
        .unwrap_err();
    assert!(err.to_string().contains("InvalidConfig"), "{err}");
}

#[test]
fn loans_stored_before_v1_4_still_load() {
    // A migration in place keeps the stored loans: ones written by v1.3.0 have no `agent` field.
    use cosmwasm_std::Storage as _;
    let mut storage = cosmwasm_std::testing::MockStorage::new();
    let old = br#"{"loan_id":1,"did":"0000000000100","borrower":"me1alice","amount":"100","fee":"2","boost":"0","fixed_deposit_id":null,"tier":0,"opened_at":10,"due_at":610,"default_at":730,"status":"open","on_time":null,"closed_at":null,"cleared_at":null}"#;
    storage.set(&crate::state::LOANS.key(1), old);
    let loan = crate::state::LOANS.load(&storage, 1).unwrap();
    assert_eq!((loan.loan_id, loan.agent), (1, None));
}
