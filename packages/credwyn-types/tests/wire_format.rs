//! Locks the JSON the app sends and receives. If one of these fails, the interface changed.
use cosmwasm_std::{Addr, Uint128};
use credwyn_types::{partner_demo, passport, pool};
use serde_json::{json, to_value};

#[test]
fn pool_execute_messages() {
    let borrow = pool::ExecuteMsg::Borrow {
        amount: Uint128::new(200_000_000),
        duration_seconds: 600,
        fixed_deposit_id: None,
    };
    assert_eq!(
        to_value(&borrow).unwrap(),
        json!({"borrow": {"amount": "200000000", "duration_seconds": 600, "fixed_deposit_id": null}})
    );
    assert_eq!(
        to_value(pool::ExecuteMsg::Repay {}).unwrap(),
        json!({"repay": {}})
    );
    assert_eq!(
        to_value(pool::ExecuteMsg::MarkDefault { did: "123".into() }).unwrap(),
        json!({"mark_default": {"did": "123"}})
    );
}

#[test]
fn pool_queries_and_loan() {
    let q = pool::QueryMsg::Limit {
        address: "me1abc".into(),
        fixed_deposit_id: Some(7),
        duration_seconds: None,
    };
    assert_eq!(
        to_value(&q).unwrap(),
        json!({"limit": {"address": "me1abc", "fixed_deposit_id": 7, "duration_seconds": null}})
    );
    let loan = pool::Loan {
        loan_id: 1,
        did: "123".into(),
        borrower: Addr::unchecked("me1abc"),
        amount: Uint128::new(100),
        fee: Uint128::new(2),
        boost: Uint128::zero(),
        fixed_deposit_id: None,
        tier: 0,
        opened_at: 10,
        due_at: 610,
        default_at: 730,
        status: pool::LoanStatus::Open,
        on_time: None,
        closed_at: None,
        cleared_at: None,
        agent: None,
    };
    let v = to_value(&loan).unwrap();
    // v1.4.0: `agent` is left out for ordinary loans, and a loan stored before v1.4.0 (no `agent`) still reads.
    assert!(v.get("agent").is_none());
    assert_eq!(
        serde_json::from_value::<pool::Loan>(v.clone()).unwrap(),
        loan
    );
    let agent_loan = pool::Loan {
        agent: Some(Addr::unchecked("me1agent")),
        ..loan.clone()
    };
    assert_eq!(to_value(&agent_loan).unwrap()["agent"], json!("me1agent"));
    assert_eq!(v["status"], json!("open"));
    assert_eq!(v["amount"], json!("100"));
    assert_eq!(v["due_at"], json!(610));
}

#[test]
fn passport_and_partner() {
    assert_eq!(
        to_value(passport::QueryMsg::PassportByAddress {
            address: "me1abc".into()
        })
        .unwrap(),
        json!({"passport_by_address": {"address": "me1abc"}})
    );
    assert_eq!(
        to_value(passport::ExecuteMsg::RecordRepaid {
            did: "1".into(),
            loan_id: 2,
            on_time: true,
            new_tier: 1
        })
        .unwrap(),
        json!({"record_repaid": {"did": "1", "loan_id": 2, "on_time": true, "new_tier": 1}})
    );
    assert_eq!(
        to_value(partner_demo::ExecuteMsg::Unlock {}).unwrap(),
        json!({"unlock": {}})
    );
}
