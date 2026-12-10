//! credwyn-passport (interface v1, INTERFACE.md).
//!
//! Writers are trusted contracts, but the Passport still checks that each record makes sense
//! (e.g. no "repaid" without an open loan), so a bug in one writer can't corrupt the history.
#[cfg(not(feature = "library"))]
use cosmwasm_std::entry_point;
use cosmwasm_std::{
    to_json_binary, Addr, Binary, Deps, DepsMut, Empty, Env, MessageInfo, Order, Response,
    StdResult, Storage, Uint128,
};
use credwyn_types::passport::{
    ConfigResponse, ExecuteMsg, InstantiateMsg, PassportResponse, QueryMsg, WritersResponse,
};
use credwyn_types::{CredwynError, Did, Tier};

use crate::state::{ADMIN, PASSPORTS, WRITERS};

pub const CONTRACT_NAME: &str = "crates.io:credwyn-passport";
pub const CONTRACT_VERSION: &str = env!("CARGO_PKG_VERSION");

type ContractResult<T> = Result<T, CredwynError>;

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn instantiate(
    deps: DepsMut,
    _env: Env,
    _info: MessageInfo,
    msg: InstantiateMsg,
) -> ContractResult<Response> {
    cw2::set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    let admin = deps.api.addr_validate(&msg.admin)?;
    ADMIN.save(deps.storage, &admin)?;
    Ok(Response::new()
        .add_attribute("action", "instantiate")
        .add_attribute("admin", admin))
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn execute(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    msg: ExecuteMsg,
) -> ContractResult<Response> {
    match msg {
        ExecuteMsg::AddWriter { addr } => {
            assert_admin(deps.storage, &info.sender)?;
            let addr = deps.api.addr_validate(&addr)?;
            WRITERS.save(deps.storage, &addr, &Empty {})?;
            Ok(Response::new()
                .add_attribute("action", "add_writer")
                .add_attribute("addr", addr))
        }
        ExecuteMsg::RemoveWriter { addr } => {
            assert_admin(deps.storage, &info.sender)?;
            let addr = deps.api.addr_validate(&addr)?;
            WRITERS.remove(deps.storage, &addr);
            Ok(Response::new()
                .add_attribute("action", "remove_writer")
                .add_attribute("addr", addr))
        }
        ExecuteMsg::UpdateAdmin { admin } => {
            assert_admin(deps.storage, &info.sender)?;
            let admin = deps.api.addr_validate(&admin)?;
            ADMIN.save(deps.storage, &admin)?;
            Ok(Response::new()
                .add_attribute("action", "update_admin")
                .add_attribute("admin", admin))
        }
        ExecuteMsg::RecordLoanOpened {
            did,
            loan_id,
            amount,
        } => record_loan_opened(deps, env, info, did, loan_id, amount),
        ExecuteMsg::RecordRepaid {
            did,
            loan_id,
            on_time,
            new_tier,
        } => record_repaid(deps, env, info, did, loan_id, on_time, new_tier),
        ExecuteMsg::RecordDefault { did, loan_id } => record_default(deps, env, info, did, loan_id),
        ExecuteMsg::RecordDefaultCleared { did, loan_id } => {
            record_default_cleared(deps, env, info, did, loan_id)
        }
    }
}

fn assert_admin(storage: &dyn Storage, sender: &Addr) -> ContractResult<()> {
    if ADMIN.load(storage)? != *sender {
        return Err(CredwynError::Unauthorized);
    }
    Ok(())
}

fn assert_writer(storage: &dyn Storage, sender: &Addr) -> ContractResult<()> {
    if !WRITERS.has(storage, sender) {
        return Err(CredwynError::Unauthorized);
    }
    Ok(())
}

fn load_or_new(storage: &dyn Storage, did: &str) -> ContractResult<PassportResponse> {
    if did.is_empty() {
        return Err(CredwynError::InvalidConfig {
            reason: "empty ME ID".into(),
        });
    }
    Ok(PASSPORTS
        .may_load(storage, did)?
        .unwrap_or_else(|| PassportResponse {
            did: did.to_string(),
            ..Default::default()
        }))
}

fn write_response(action: &str, did: &str, loan_id: u64, writer: &Addr) -> Response {
    Response::new()
        .add_attribute("action", action)
        .add_attribute("did", did)
        .add_attribute("loan_id", loan_id.to_string())
        .add_attribute("writer", writer)
}

fn record_loan_opened(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    did: Did,
    loan_id: u64,
    amount: Uint128,
) -> ContractResult<Response> {
    assert_writer(deps.storage, &info.sender)?;
    let mut p = load_or_new(deps.storage, &did)?;
    // One open loan per ME ID across every writer (every pool).
    if p.has_open_loan || p.open_default {
        return Err(CredwynError::OpenLoanOrDefault { did });
    }
    p.loans_taken += 1;
    p.has_open_loan = true;
    p.updated_at = env.block.time.seconds();
    PASSPORTS.save(deps.storage, &did, &p)?;
    Ok(
        write_response("record_loan_opened", &did, loan_id, &info.sender)
            .add_attribute("amount", amount),
    )
}

fn record_repaid(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    did: Did,
    loan_id: u64,
    on_time: bool,
    new_tier: Tier,
) -> ContractResult<Response> {
    assert_writer(deps.storage, &info.sender)?;
    let mut p = load_or_new(deps.storage, &did)?;
    if !p.has_open_loan {
        return Err(CredwynError::NoOpenLoan { did });
    }
    // A repay moves the tier by one step at most, and never down (security pass 2026-12-10): a writer bug,
    // or a pool with fewer tiers, can't jump an ME ID to the top or demote it.
    let allowed = if on_time {
        new_tier == p.tier || Some(new_tier) == p.tier.checked_add(1)
    } else {
        new_tier == p.tier
    };
    if !allowed {
        return Err(CredwynError::InvalidConfig {
            reason: format!(
                "new_tier {new_tier} must be {} (or one more for an on-time repay)",
                p.tier
            ),
        });
    }
    if on_time {
        p.repaid_on_time += 1;
    } else {
        p.repaid_late += 1;
    }
    p.tier = new_tier;
    p.has_open_loan = false;
    p.updated_at = env.block.time.seconds();
    PASSPORTS.save(deps.storage, &did, &p)?;
    Ok(write_response("record_repaid", &did, loan_id, &info.sender)
        .add_attribute("on_time", on_time.to_string())
        .add_attribute("new_tier", new_tier.to_string()))
}

fn record_default(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    did: Did,
    loan_id: u64,
) -> ContractResult<Response> {
    assert_writer(deps.storage, &info.sender)?;
    let mut p = load_or_new(deps.storage, &did)?;
    if !p.has_open_loan {
        return Err(CredwynError::NoOpenLoan { did });
    }
    p.defaults += 1;
    p.open_default = true;
    p.has_open_loan = false;
    p.updated_at = env.block.time.seconds();
    PASSPORTS.save(deps.storage, &did, &p)?;
    Ok(write_response(
        "record_default",
        &did,
        loan_id,
        &info.sender,
    ))
}

fn record_default_cleared(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    did: Did,
    loan_id: u64,
) -> ContractResult<Response> {
    assert_writer(deps.storage, &info.sender)?;
    let mut p = load_or_new(deps.storage, &did)?;
    if !p.open_default {
        return Err(CredwynError::NoOpenLoan { did });
    }
    p.open_default = false;
    p.tier = 0;
    p.updated_at = env.block.time.seconds();
    PASSPORTS.save(deps.storage, &did, &p)?;
    Ok(write_response(
        "record_default_cleared",
        &did,
        loan_id,
        &info.sender,
    ))
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn query(deps: Deps, _env: Env, msg: QueryMsg) -> Result<Binary, CredwynError> {
    Ok(match msg {
        QueryMsg::Passport { did } => to_json_binary(&passport(deps, &did)?)?,
        QueryMsg::PassportByAddress { address } => {
            deps.api.addr_validate(&address)?;
            let info = me_query::query_did(&deps.querier, &address)?
                .ok_or(CredwynError::NoMeId { address })?;
            to_json_binary(&passport(deps, &info.did)?)?
        }
        QueryMsg::Writers {} => {
            let writers = WRITERS
                .keys(deps.storage, None, None, Order::Ascending)
                .collect::<StdResult<Vec<_>>>()?;
            to_json_binary(&WritersResponse { writers })?
        }
        QueryMsg::Config {} => to_json_binary(&ConfigResponse {
            admin: ADMIN.load(deps.storage)?,
        })?,
    })
}

fn passport(deps: Deps, did: &str) -> StdResult<PassportResponse> {
    Ok(PASSPORTS
        .may_load(deps.storage, did)?
        .unwrap_or_else(|| PassportResponse {
            did: did.to_string(),
            ..Default::default()
        }))
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn migrate(deps: DepsMut, _env: Env, _msg: Empty) -> ContractResult<Response> {
    cw2::set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    Ok(Response::new().add_attribute("action", "migrate"))
}
