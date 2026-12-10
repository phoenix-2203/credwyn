use cosmwasm_std::testing::{mock_env, mock_info, MockApi, MockStorage};
use cosmwasm_std::{from_json, Addr, Env, OwnedDeps, Uint128};
use credwyn_types::passport::{
    ConfigResponse, ExecuteMsg, InstantiateMsg, PassportResponse, QueryMsg, WritersResponse,
};
use credwyn_types::CredwynError;
use me_query::testing::{mock_deps_with_dids, mock_did, MeMockQuerier};

use crate::contract::{execute, instantiate, query};

type Deps = OwnedDeps<MockStorage, MockApi, MeMockQuerier>;

const ADMIN: &str = "admin";
const POOL: &str = "pool";
const JUDGE_POOL: &str = "judgepool";
const ALICE_ADDR: &str = "me1alice";
const ALICE: &str = "0000000000100";

fn setup() -> Deps {
    let mut deps = mock_deps_with_dids(&[mock_did(ALICE_ADDR, ALICE, 2)]);
    instantiate(
        deps.as_mut(),
        mock_env(),
        mock_info("deployer", &[]),
        InstantiateMsg {
            admin: ADMIN.into(),
        },
    )
    .unwrap();
    exec(
        &mut deps,
        ADMIN,
        ExecuteMsg::AddWriter { addr: POOL.into() },
    )
    .unwrap();
    deps
}

fn exec(
    deps: &mut Deps,
    sender: &str,
    msg: ExecuteMsg,
) -> Result<cosmwasm_std::Response, CredwynError> {
    execute(deps.as_mut(), mock_env(), mock_info(sender, &[]), msg)
}

fn exec_at(
    deps: &mut Deps,
    env: Env,
    sender: &str,
    msg: ExecuteMsg,
) -> Result<cosmwasm_std::Response, CredwynError> {
    execute(deps.as_mut(), env, mock_info(sender, &[]), msg)
}

fn passport(deps: &Deps, did: &str) -> PassportResponse {
    from_json(
        query(
            deps.as_ref(),
            mock_env(),
            QueryMsg::Passport { did: did.into() },
        )
        .unwrap(),
    )
    .unwrap()
}

fn open(did: &str, loan_id: u64) -> ExecuteMsg {
    ExecuteMsg::RecordLoanOpened {
        did: did.into(),
        loan_id,
        amount: Uint128::new(200_000_000),
    }
}

fn repaid(did: &str, loan_id: u64, on_time: bool, new_tier: u8) -> ExecuteMsg {
    ExecuteMsg::RecordRepaid {
        did: did.into(),
        loan_id,
        on_time,
        new_tier,
    }
}

fn attr<'a>(res: &'a cosmwasm_std::Response, key: &str) -> &'a str {
    &res.attributes.iter().find(|a| a.key == key).unwrap().value
}

#[test]
fn unknown_me_id_reads_as_zeros() {
    let deps = setup();
    let p = passport(&deps, "999");
    assert_eq!(
        p,
        PassportResponse {
            did: "999".into(),
            ..Default::default()
        }
    );
}

#[test]
fn admin_manages_writers() {
    let mut deps = setup();
    let w: WritersResponse =
        from_json(query(deps.as_ref(), mock_env(), QueryMsg::Writers {}).unwrap()).unwrap();
    assert_eq!(w.writers, vec![Addr::unchecked(POOL)]);

    let err = exec(
        &mut deps,
        "mallory",
        ExecuteMsg::AddWriter {
            addr: "mallory".into(),
        },
    )
    .unwrap_err();
    assert_eq!(err, CredwynError::Unauthorized);

    exec(
        &mut deps,
        ADMIN,
        ExecuteMsg::RemoveWriter { addr: POOL.into() },
    )
    .unwrap();
    let err = exec(&mut deps, POOL, open(ALICE, 1)).unwrap_err();
    assert_eq!(err, CredwynError::Unauthorized);
}

#[test]
fn update_admin_hands_over_power() {
    let mut deps = setup();
    exec(
        &mut deps,
        ADMIN,
        ExecuteMsg::UpdateAdmin {
            admin: "newadmin".into(),
        },
    )
    .unwrap();
    let c: ConfigResponse =
        from_json(query(deps.as_ref(), mock_env(), QueryMsg::Config {}).unwrap()).unwrap();
    assert_eq!(c.admin, Addr::unchecked("newadmin"));
    let err = exec(
        &mut deps,
        ADMIN,
        ExecuteMsg::AddWriter { addr: "x1x".into() },
    )
    .unwrap_err();
    assert_eq!(err, CredwynError::Unauthorized);
}

#[test]
fn only_writers_record() {
    let mut deps = setup();
    let err = exec(&mut deps, ALICE_ADDR, open(ALICE, 1)).unwrap_err();
    assert_eq!(err, CredwynError::Unauthorized);
    let err = exec(&mut deps, ADMIN, open(ALICE, 1)).unwrap_err();
    assert_eq!(err, CredwynError::Unauthorized, "admin is not a writer");
}

#[test]
fn on_time_repayment_climbs_a_tier() {
    let mut deps = setup();
    let mut env = mock_env();
    let res = exec_at(&mut deps, env.clone(), POOL, open(ALICE, 1)).unwrap();
    assert_eq!(attr(&res, "action"), "record_loan_opened");
    assert_eq!(attr(&res, "amount"), "200000000");
    assert_eq!(attr(&res, "writer"), POOL);

    let p = passport(&deps, ALICE);
    assert_eq!(
        (p.loans_taken, p.has_open_loan, p.updated_at),
        (1, true, env.block.time.seconds())
    );

    env.block.time = env.block.time.plus_seconds(600);
    let res = exec_at(&mut deps, env.clone(), POOL, repaid(ALICE, 1, true, 1)).unwrap();
    assert_eq!(attr(&res, "on_time"), "true");
    assert_eq!(attr(&res, "new_tier"), "1");

    let p = passport(&deps, ALICE);
    assert_eq!(p.repaid_on_time, 1);
    assert_eq!(p.repaid_late, 0);
    assert_eq!(p.tier, 1);
    assert!(!p.has_open_loan);
    assert_eq!(p.updated_at, env.block.time.seconds());
}

#[test]
fn late_repayment_is_counted_separately() {
    let mut deps = setup();
    exec(&mut deps, POOL, open(ALICE, 1)).unwrap();
    exec(&mut deps, POOL, repaid(ALICE, 1, false, 0)).unwrap();
    let p = passport(&deps, ALICE);
    assert_eq!((p.repaid_on_time, p.repaid_late, p.tier), (0, 1, 0));
}

#[test]
fn one_open_loan_per_me_id_across_writers() {
    let mut deps = setup();
    exec(
        &mut deps,
        ADMIN,
        ExecuteMsg::AddWriter {
            addr: JUDGE_POOL.into(),
        },
    )
    .unwrap();
    exec(&mut deps, POOL, open(ALICE, 1)).unwrap();
    let err = exec(&mut deps, JUDGE_POOL, open(ALICE, 7)).unwrap_err();
    assert_eq!(err, CredwynError::OpenLoanOrDefault { did: ALICE.into() });
    assert_eq!(err.code(), "OpenLoanOrDefault");
}

#[test]
fn default_blocks_until_cleared_then_tier_resets() {
    let mut deps = setup();
    // Climb to tier 2 first.
    for id in 1..=2 {
        exec(&mut deps, POOL, open(ALICE, id)).unwrap();
        exec(&mut deps, POOL, repaid(ALICE, id, true, id as u8)).unwrap();
    }
    exec(&mut deps, POOL, open(ALICE, 3)).unwrap();
    let res = exec(
        &mut deps,
        POOL,
        ExecuteMsg::RecordDefault {
            did: ALICE.into(),
            loan_id: 3,
        },
    )
    .unwrap();
    assert_eq!(attr(&res, "action"), "record_default");

    let p = passport(&deps, ALICE);
    assert_eq!(
        (p.defaults, p.open_default, p.has_open_loan, p.tier),
        (1, true, false, 2)
    );

    // Locked: no new loan while the default is open.
    let err = exec(&mut deps, POOL, open(ALICE, 4)).unwrap_err();
    assert_eq!(err, CredwynError::OpenLoanOrDefault { did: ALICE.into() });

    // The way back: repaying the defaulted loan clears it and resets the tier.
    exec(
        &mut deps,
        POOL,
        ExecuteMsg::RecordDefaultCleared {
            did: ALICE.into(),
            loan_id: 3,
        },
    )
    .unwrap();
    let p = passport(&deps, ALICE);
    assert_eq!(
        (p.defaults, p.open_default, p.tier),
        (1, false, 0),
        "the default stays in the count"
    );
    exec(&mut deps, POOL, open(ALICE, 4)).unwrap();
}

#[test]
fn records_must_make_sense() {
    let mut deps = setup();
    let no_loan = CredwynError::NoOpenLoan { did: ALICE.into() };
    assert_eq!(
        exec(&mut deps, POOL, repaid(ALICE, 1, true, 1)).unwrap_err(),
        no_loan
    );
    assert_eq!(
        exec(
            &mut deps,
            POOL,
            ExecuteMsg::RecordDefault {
                did: ALICE.into(),
                loan_id: 1
            }
        )
        .unwrap_err(),
        no_loan
    );
    assert_eq!(
        exec(
            &mut deps,
            POOL,
            ExecuteMsg::RecordDefaultCleared {
                did: ALICE.into(),
                loan_id: 1
            }
        )
        .unwrap_err(),
        no_loan
    );
    let err = exec(&mut deps, POOL, open("", 1)).unwrap_err();
    assert_eq!(err.code(), "InvalidConfig");
}

#[test]
fn passport_by_address_resolves_the_me_id() {
    let mut deps = setup();
    exec(&mut deps, POOL, open(ALICE, 1)).unwrap();
    let p: PassportResponse = from_json(
        query(
            deps.as_ref(),
            mock_env(),
            QueryMsg::PassportByAddress {
                address: ALICE_ADDR.into(),
            },
        )
        .unwrap(),
    )
    .unwrap();
    assert_eq!(p.did, ALICE);
    assert_eq!(p.loans_taken, 1);

    // A wallet with no ME ID (e.g. a second wallet or a sub-account) gets NoMeId.
    let err = query(
        deps.as_ref(),
        mock_env(),
        QueryMsg::PassportByAddress {
            address: "me1second".into(),
        },
    )
    .unwrap_err();
    assert_eq!(
        err,
        CredwynError::NoMeId {
            address: "me1second".into()
        }
    );
}

// Security pass (2026-12-10): a writer can move a tier by one step at most. Without this, a buggy or hostile
// writer could jump an ME ID to the top tier, or a pool with fewer tiers could demote a borrower on repay.
#[test]
fn repay_moves_the_tier_by_one_step_at_most() {
    let mut deps = setup();
    exec(&mut deps, POOL, open(ALICE, 1)).unwrap();
    let err = exec(&mut deps, POOL, repaid(ALICE, 1, true, 5)).unwrap_err();
    assert_eq!(err.code(), "InvalidConfig", "no jump from tier 0 to 5");
    let err = exec(&mut deps, POOL, repaid(ALICE, 1, false, 1)).unwrap_err();
    assert_eq!(
        err.code(),
        "InvalidConfig",
        "a late repay can't raise the tier"
    );
    // Climb to tier 2, then a repay may not lower it.
    exec(&mut deps, POOL, repaid(ALICE, 1, true, 1)).unwrap();
    exec(&mut deps, POOL, open(ALICE, 2)).unwrap();
    exec(&mut deps, POOL, repaid(ALICE, 2, true, 2)).unwrap();
    exec(&mut deps, POOL, open(ALICE, 3)).unwrap();
    let err = exec(&mut deps, POOL, repaid(ALICE, 3, true, 1)).unwrap_err();
    assert_eq!(err.code(), "InvalidConfig", "a repay can't lower the tier");
    // Staying at the same tier is fine (e.g. a loan too small to count, or the top tier).
    exec(&mut deps, POOL, repaid(ALICE, 3, true, 2)).unwrap();
    assert_eq!(passport(&deps, ALICE).tier, 2);
}
