//! credwyn-partner-demo (interface v1, INTERFACE.md): a "second app" with no lending of its own.
//! It unlocks something for anyone whose Credwyn Passport shows tier >= 1 and no unpaid default,
//! proving that the credit record is reusable by any ME app.
#[cfg(not(feature = "library"))]
use cosmwasm_std::entry_point;
use cosmwasm_std::{
    to_json_binary, Addr, Binary, Deps, DepsMut, Empty, Env, MessageInfo, Response, StdResult,
};
use credwyn_types::partner_demo::{
    ConfigResponse, ExecuteMsg, InstantiateMsg, QueryMsg, UnlockStatusResponse, MIN_TIER,
};
use credwyn_types::passport::{PassportResponse, QueryMsg as PassportQuery};
use credwyn_types::CredwynError;
use cw_storage_plus::{Item, Map};

pub const CONTRACT_NAME: &str = "crates.io:credwyn-partner-demo";
pub const CONTRACT_VERSION: &str = env!("CARGO_PKG_VERSION");

const PASSPORT: Item<Addr> = Item::new("passport");
/// ME ID -> block time of the unlock
const UNLOCKED: Map<&str, u64> = Map::new("unlocked");

type ContractResult<T> = Result<T, CredwynError>;

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn instantiate(
    deps: DepsMut,
    _env: Env,
    _info: MessageInfo,
    msg: InstantiateMsg,
) -> ContractResult<Response> {
    cw2::set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    let passport = deps.api.addr_validate(&msg.passport)?;
    PASSPORT.save(deps.storage, &passport)?;
    Ok(Response::new()
        .add_attribute("action", "instantiate")
        .add_attribute("passport", passport))
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn execute(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    msg: ExecuteMsg,
) -> ContractResult<Response> {
    match msg {
        ExecuteMsg::Unlock {} => {
            if !info.funds.is_empty() {
                return Err(CredwynError::InvalidFunds {
                    reason: "unlock takes no funds".into(),
                });
            }
            let (did, passport) = read_passport(deps.as_ref(), info.sender.as_str())?;
            if !qualifies(&passport) {
                return Err(CredwynError::PartnerLocked { min_tier: MIN_TIER });
            }
            UNLOCKED.save(deps.storage, &did, &env.block.time.seconds())?;
            Ok(Response::new()
                .add_attribute("action", "unlock")
                .add_attribute("did", did)
                .add_attribute("address", info.sender)
                .add_attribute("tier", passport.tier.to_string()))
        }
    }
}

fn qualifies(p: &PassportResponse) -> bool {
    p.tier >= MIN_TIER && !p.open_default
}

/// The caller's ME ID and its Passport, read live from the chain and the Passport contract.
fn read_passport(deps: Deps, address: &str) -> ContractResult<(String, PassportResponse)> {
    let did = me_query::query_did(&deps.querier, address)?
        .ok_or_else(|| CredwynError::NoMeId {
            address: address.to_string(),
        })?
        .did;
    let passport: PassportResponse = deps.querier.query_wasm_smart(
        PASSPORT.load(deps.storage)?,
        &PassportQuery::Passport { did: did.clone() },
    )?;
    Ok((did, passport))
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn query(deps: Deps, _env: Env, msg: QueryMsg) -> ContractResult<Binary> {
    Ok(match msg {
        QueryMsg::IsUnlocked { address } => {
            deps.api.addr_validate(&address)?;
            let resp = match read_passport(deps, &address) {
                Ok((did, p)) => {
                    let eligible = qualifies(&p);
                    UnlockStatusResponse {
                        unlocked: UNLOCKED.has(deps.storage, &did),
                        did: Some(did),
                        eligible,
                        tier: p.tier,
                        reason: (!eligible).then(|| {
                            CredwynError::PartnerLocked { min_tier: MIN_TIER }
                                .code()
                                .to_string()
                        }),
                    }
                }
                Err(e @ CredwynError::NoMeId { .. }) => UnlockStatusResponse {
                    did: None,
                    unlocked: false,
                    eligible: false,
                    tier: 0,
                    reason: Some(e.code().to_string()),
                },
                Err(e) => return Err(e),
            };
            to_json_binary(&resp)?
        }
        QueryMsg::Config {} => to_json_binary(&ConfigResponse {
            passport: PASSPORT.load(deps.storage)?,
            min_tier: MIN_TIER,
        })?,
    })
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn migrate(deps: DepsMut, _env: Env, _msg: Empty) -> StdResult<Response> {
    cw2::set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    Ok(Response::new().add_attribute("action", "migrate"))
}
