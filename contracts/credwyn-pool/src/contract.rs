//! credwyn-pool (interface v1, INTERFACE.md): core lending (C4). Savings boost lands in C5.
//!
//! Money rules:
//! - Pool value = liquidity (the contract's umec balance) + outstanding principal. Defaulted principal
//!   is written off; it comes back into liquidity if the defaulter repays.
//! - Rounding always favours the pool: shares minted and umec paid out round down.
//! - State is updated before any message is sent (no re-entrancy window), and the Passport write is
//!   a sub-message of the same transaction, so a refused Passport write undoes the whole borrow.
#[cfg(not(feature = "library"))]
use cosmwasm_std::entry_point;
use cosmwasm_std::{
    to_json_binary, BankMsg, Binary, Coin, CosmosMsg, Deps, DepsMut, Empty, Env, MessageInfo,
    Order, Response, StdResult, Uint128, WasmMsg,
};
use credwyn_types::passport::{
    ExecuteMsg as PassportExecute, PassportResponse, QueryMsg as PassportQuery,
};
use credwyn_types::pool::{
    AgentLine, AgentLineInfo, AgentLinesResponse, ConfigResponse, ExecuteMsg, InstantiateMsg,
    LenderResponse, LimitResponse, Loan, LoanStatus, LoansResponse, PoolResponse, QueryMsg,
    AGENT_CAP_BPS, BOOST_CAP_BPS, BOOST_MIN_TIER, MAX_AGENT_LINES, TIER_CREDIT_MIN_BPS,
};
use credwyn_types::{CredwynError, Did, KycLevel, Tier, BPS_DENOMINATOR, DENOM};
use cw_storage_plus::Bound;
use me_query::DidInfo;

use crate::state::{
    Config, Totals, CONFIG, CURRENT_LOAN, LAST_LOAN, LINES, LINES_BY_AGENT, LOANS, LOANS_BY_DID,
    SHARES, TOTALS,
};

pub const CONTRACT_NAME: &str = "crates.io:credwyn-pool";
pub const CONTRACT_VERSION: &str = env!("CARGO_PKG_VERSION");

const DEFAULT_LOANS_LIMIT: u32 = 10;
/// Shares locked forever at the first deposit (owned by no one). Without them, a first depositor of 1 umec
/// who then sends MEC straight to the pool can make the next lender's shares round down to their own gain
/// (the "share inflation" attack). 1 000 umec = 0.00001 MEC.
pub const LOCKED_SHARES: Uint128 = Uint128::new(1_000);
/// Upper bound for durations and grace (10 years), so `now + duration + grace` can never overflow.
const MAX_SECONDS: u64 = 10 * 365 * 86_400;
const MAX_LOANS_LIMIT: u32 = 30;

type ContractResult<T> = Result<T, CredwynError>;

// ---------------------------------------------------------------------------------------------
// Instantiate and config
// ---------------------------------------------------------------------------------------------

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn instantiate(
    deps: DepsMut,
    _env: Env,
    _info: MessageInfo,
    msg: InstantiateMsg,
) -> ContractResult<Response> {
    cw2::set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    let config = Config {
        admin: deps.api.addr_validate(&msg.admin)?,
        passport: deps.api.addr_validate(&msg.passport)?,
        denom: msg.denom,
        min_kyc_level: msg.min_kyc_level,
        tier_limits: msg.tier_limits,
        fee_bps: msg.fee_bps,
        grace_seconds: msg.grace_seconds,
        min_duration_seconds: msg.min_duration_seconds,
        max_duration_seconds: msg.max_duration_seconds,
        boost_bps: msg.boost_bps,
        paused: false,
    };
    validate_config(&config)?;
    CONFIG.save(deps.storage, &config)?;
    TOTALS.save(deps.storage, &Totals::default())?;
    Ok(Response::new()
        .add_attribute("action", "instantiate")
        .add_attribute("passport", config.passport))
}

fn invalid(reason: &str) -> CredwynError {
    CredwynError::InvalidConfig {
        reason: reason.to_string(),
    }
}

fn validate_config(c: &Config) -> ContractResult<()> {
    if c.denom != DENOM {
        return Err(invalid("denom must be umec"));
    }
    if c.min_kyc_level > 4 {
        return Err(invalid("min_kyc_level must be 0-4"));
    }
    if c.tier_limits.is_empty() || c.tier_limits.len() > u8::MAX as usize {
        return Err(invalid("tier_limits must have 1-255 entries"));
    }
    if c.tier_limits.windows(2).any(|w| w[1] < w[0]) {
        return Err(invalid("tier_limits must not decrease"));
    }
    if c.tier_limits[0].is_zero() {
        return Err(invalid("tier 0 limit must be above 0"));
    }
    if u128::from(c.fee_bps) > BPS_DENOMINATOR || u128::from(c.boost_bps) > BPS_DENOMINATOR {
        return Err(invalid("fee_bps and boost_bps must be at most 10000"));
    }
    if c.max_duration_seconds > MAX_SECONDS || c.grace_seconds > MAX_SECONDS {
        return Err(invalid(
            "max_duration_seconds and grace_seconds must be at most 10 years",
        ));
    }
    if c.min_duration_seconds == 0 || c.min_duration_seconds > c.max_duration_seconds {
        return Err(invalid(
            "need 0 < min_duration_seconds <= max_duration_seconds",
        ));
    }
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// Execute
// ---------------------------------------------------------------------------------------------

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn execute(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    msg: ExecuteMsg,
) -> ContractResult<Response> {
    match msg {
        ExecuteMsg::Deposit {} => deposit(deps, env, info),
        ExecuteMsg::Withdraw { shares } => withdraw(deps, env, info, shares),
        ExecuteMsg::Borrow {
            amount,
            duration_seconds,
            fixed_deposit_id,
        } => borrow(deps, env, info, amount, duration_seconds, fixed_deposit_id),
        ExecuteMsg::Repay {} => repay(deps, env, info),
        ExecuteMsg::Delegate { agent, cap } => delegate(deps, env, info, agent, cap),
        ExecuteMsg::Revoke { agent } => revoke(deps, info, agent),
        ExecuteMsg::AgentBorrow {
            owner,
            amount,
            duration_seconds,
        } => agent_borrow(deps, env, info, owner, amount, duration_seconds),
        ExecuteMsg::AgentRepay { owner } => agent_repay(deps, env, info, owner),
        ExecuteMsg::MarkDefault { did } => mark_default(deps, env, info, did),
        ExecuteMsg::Pause {} => set_paused(deps, info, true),
        ExecuteMsg::Unpause {} => set_paused(deps, info, false),
        ExecuteMsg::UpdateConfig {
            admin,
            min_kyc_level,
            tier_limits,
            fee_bps,
            grace_seconds,
            min_duration_seconds,
            max_duration_seconds,
            boost_bps,
        } => {
            let mut c = CONFIG.load(deps.storage)?;
            if info.sender != c.admin {
                return Err(CredwynError::Unauthorized);
            }
            if let Some(a) = admin {
                c.admin = deps.api.addr_validate(&a)?;
            }
            if let Some(v) = min_kyc_level {
                c.min_kyc_level = v;
            }
            if let Some(v) = tier_limits {
                c.tier_limits = v;
            }
            if let Some(v) = fee_bps {
                c.fee_bps = v;
            }
            if let Some(v) = grace_seconds {
                c.grace_seconds = v;
            }
            if let Some(v) = min_duration_seconds {
                c.min_duration_seconds = v;
            }
            if let Some(v) = max_duration_seconds {
                c.max_duration_seconds = v;
            }
            if let Some(v) = boost_bps {
                c.boost_bps = v;
            }
            validate_config(&c)?;
            CONFIG.save(deps.storage, &c)?;
            Ok(Response::new().add_attribute("action", "update_config"))
        }
    }
}

fn set_paused(deps: DepsMut, info: MessageInfo, paused: bool) -> ContractResult<Response> {
    let mut c = CONFIG.load(deps.storage)?;
    if info.sender != c.admin {
        return Err(CredwynError::Unauthorized);
    }
    c.paused = paused;
    CONFIG.save(deps.storage, &c)?;
    Ok(Response::new().add_attribute("action", if paused { "pause" } else { "unpause" }))
}

/// Exactly one coin of the pool's denom, above zero.
fn single_payment(info: &MessageInfo, denom: &str) -> ContractResult<Uint128> {
    match info.funds.as_slice() {
        [Coin { denom: d, amount }] if d == denom && !amount.is_zero() => Ok(*amount),
        [] => Err(CredwynError::InvalidFunds {
            reason: format!("send {denom}"),
        }),
        _ => Err(CredwynError::InvalidFunds {
            reason: format!("send only {denom}"),
        }),
    }
}

fn no_funds(info: &MessageInfo) -> ContractResult<()> {
    if !info.funds.is_empty() {
        return Err(CredwynError::InvalidFunds {
            reason: "this message takes no funds".into(),
        });
    }
    Ok(())
}

fn balance(deps: Deps, env: &Env, denom: &str) -> StdResult<Uint128> {
    Ok(deps
        .querier
        .query_balance(&env.contract.address, denom)?
        .amount)
}

fn deposit(deps: DepsMut, env: Env, info: MessageInfo) -> ContractResult<Response> {
    let c = CONFIG.load(deps.storage)?;
    if c.paused {
        return Err(CredwynError::Paused);
    }
    let amount = single_payment(&info, &c.denom)?;
    let mut t = TOTALS.load(deps.storage)?;
    // The bank has already moved the deposit in, so take it out to value the pool before it.
    let liquidity_before = balance(deps.as_ref(), &env, &c.denom)?
        .checked_sub(amount)
        .map_err(cosmwasm_std::StdError::from)?;
    let value_before = liquidity_before + t.outstanding;
    // Q05: shares exist but every umec behind them has defaulted. Minting 1:1 here would make the new lender
    // share any later recovery with the old lenders, so refuse until a defaulter repays.
    if !t.total_shares.is_zero() && value_before.is_zero() {
        return Err(CredwynError::InvalidFunds {
            reason: "pool has no value (all lent funds defaulted); deposits reopen when a default is repaid".into(),
        });
    }
    let first = t.total_shares.is_zero();
    let minted = if first {
        amount
    } else {
        amount.multiply_ratio(t.total_shares, value_before)
    };
    // The first deposit leaves LOCKED_SHARES in the pool for good; the lender gets the rest.
    let shares = if first {
        minted.saturating_sub(LOCKED_SHARES)
    } else {
        minted
    };
    if shares.is_zero() {
        return Err(CredwynError::InvalidFunds {
            reason: "deposit too small".into(),
        });
    }
    t.total_shares += minted;
    TOTALS.save(deps.storage, &t)?;
    SHARES.update(deps.storage, &info.sender, |s| -> StdResult<_> {
        Ok(s.unwrap_or_default() + shares)
    })?;
    Ok(Response::new()
        .add_attribute("action", "deposit")
        .add_attribute("lender", info.sender)
        .add_attribute("amount", amount)
        .add_attribute("shares", shares))
}

fn withdraw(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    shares: Uint128,
) -> ContractResult<Response> {
    no_funds(&info)?;
    let c = CONFIG.load(deps.storage)?;
    let held = SHARES
        .may_load(deps.storage, &info.sender)?
        .unwrap_or_default();
    if shares.is_zero() || shares > held {
        return Err(CredwynError::InsufficientShares { held });
    }
    let mut t = TOTALS.load(deps.storage)?;
    let liquidity = balance(deps.as_ref(), &env, &c.denom)?;
    let amount = shares.multiply_ratio(liquidity + t.outstanding, t.total_shares);
    if amount > liquidity {
        return Err(CredwynError::InsufficientLiquidity {
            available: liquidity,
        });
    }
    t.total_shares -= shares;
    TOTALS.save(deps.storage, &t)?;
    let left = held - shares;
    if left.is_zero() {
        SHARES.remove(deps.storage, &info.sender);
    } else {
        SHARES.save(deps.storage, &info.sender, &left)?;
    }
    let mut res = Response::new()
        .add_attribute("action", "withdraw")
        .add_attribute("lender", info.sender.as_str())
        .add_attribute("shares", shares)
        .add_attribute("amount", amount);
    if !amount.is_zero() {
        res = res.add_message(BankMsg::Send {
            to_address: info.sender.into(),
            amount: vec![Coin {
                denom: c.denom,
                amount,
            }],
        });
    }
    Ok(res)
}

/// The caller's ME ID, checked for status and KYC.
fn eligible_did(deps: Deps, c: &Config, address: &str) -> ContractResult<DidInfo> {
    let did = me_query::query_did(&deps.querier, address)?.ok_or_else(|| CredwynError::NoMeId {
        address: address.to_string(),
    })?;
    if !did.is_active() {
        return Err(CredwynError::DidInactive { did: did.did });
    }
    let level = did.kyc_level_number();
    if level < c.min_kyc_level {
        return Err(CredwynError::KycTooLow {
            level,
            required: c.min_kyc_level,
        });
    }
    Ok(did)
}

fn query_passport(deps: Deps, c: &Config, did: &str) -> StdResult<PassportResponse> {
    deps.querier.query_wasm_smart(
        &c.passport,
        &PassportQuery::Passport {
            did: did.to_string(),
        },
    )
}

/// The tier this pool lends at: the Passport tier, capped at this pool's top tier.
fn pool_tier(c: &Config, passport_tier: Tier) -> Tier {
    passport_tier.min((c.tier_limits.len() - 1) as Tier)
}

fn top_tier(c: &Config) -> Tier {
    (c.tier_limits.len() - 1) as Tier
}

/// Everything `borrow` checks before moving money, shared with the `limit` query.
struct Eligibility {
    did: DidInfo,
    tier: Tier,
    base_limit: Uint128,
    boost: Uint128,
}

fn check_eligibility(deps: Deps, c: &Config, address: &str) -> ContractResult<Eligibility> {
    let did = eligible_did(deps, c, address)?;
    let passport = query_passport(deps, c, &did.did)?;
    if passport.has_open_loan || passport.open_default || CURRENT_LOAN.has(deps.storage, &did.did) {
        return Err(CredwynError::OpenLoanOrDefault { did: did.did });
    }
    let tier = pool_tier(c, passport.tier);
    Ok(Eligibility {
        base_limit: c.tier_limits[tier as usize],
        boost: Uint128::zero(),
        did,
        tier,
    })
}

/// Savings boost (C5). A signal of commitment, **not collateral**: ME lets a depositor withdraw a
/// fixed deposit early (QUESTIONS.md Q01), so it costs a fraudster little (Q10). So the boost needs
/// tier [`BOOST_MIN_TIER`] (one on-time repayment) and is capped at [`BOOST_CAP_BPS`] of the base limit.
/// The deposit must be the borrower's, in umec, and end after the loan's due date.
fn savings_boost(
    deps: Deps,
    c: &Config,
    address: &str,
    fixed_deposit_id: u64,
    due_at: u64,
    tier: Tier,
    base_limit: Uint128,
) -> ContractResult<Uint128> {
    if c.boost_bps == 0 {
        return Ok(Uint128::zero());
    }
    if tier < BOOST_MIN_TIER {
        return Err(CredwynError::BoostLocked {
            min_tier: BOOST_MIN_TIER,
        });
    }
    let not_owned = || CredwynError::DepositNotOwned {
        id: fixed_deposit_id,
    };
    // ME looks deposits up by id only, so ownership is checked here (spike C1-4).
    let fd = me_query::query_fixed_deposit(&deps.querier, address, fixed_deposit_id)?
        .ok_or_else(not_owned)?;
    if fd.account != address || fd.principal.denom != c.denom {
        return Err(not_owned());
    }
    let end_time = fd.end_seconds()?;
    if end_time <= due_at {
        return Err(CredwynError::DepositUnlocksTooEarly {
            id: fixed_deposit_id,
            end_time,
            due_at,
        });
    }
    let boost = fd
        .principal
        .amount
        .multiply_ratio(u128::from(c.boost_bps), BPS_DENOMINATOR);
    let cap = base_limit.multiply_ratio(u128::from(BOOST_CAP_BPS), BPS_DENOMINATOR);
    Ok(boost.min(cap))
}

/// Whether the borrower still holds the boost deposit (checked at repay; reported, not enforced).
fn deposit_kept(deps: Deps, borrower: &str, fixed_deposit_id: u64) -> StdResult<bool> {
    Ok(
        me_query::query_fixed_deposit(&deps.querier, borrower, fixed_deposit_id)?
            .is_some_and(|fd| fd.account == borrower),
    )
}

fn check_duration(c: &Config, duration_seconds: u64) -> ContractResult<()> {
    if duration_seconds < c.min_duration_seconds {
        return Err(CredwynError::DurationTooShort {
            min: c.min_duration_seconds,
        });
    }
    if duration_seconds > c.max_duration_seconds {
        return Err(CredwynError::DurationTooLong {
            max: c.max_duration_seconds,
        });
    }
    Ok(())
}

fn passport_msg(c: &Config, msg: &PassportExecute) -> StdResult<CosmosMsg> {
    Ok(WasmMsg::Execute {
        contract_addr: c.passport.to_string(),
        msg: to_json_binary(msg)?,
        funds: vec![],
    }
    .into())
}

fn borrow(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    amount: Uint128,
    duration_seconds: u64,
    fixed_deposit_id: Option<u64>,
) -> ContractResult<Response> {
    no_funds(&info)?;
    let c = CONFIG.load(deps.storage)?;
    if c.paused {
        return Err(CredwynError::Paused);
    }
    check_duration(&c, duration_seconds)?;
    let mut e = check_eligibility(deps.as_ref(), &c, info.sender.as_str())?;
    if let Some(id) = fixed_deposit_id {
        let due_at = env.block.time.seconds() + duration_seconds;
        e.boost = savings_boost(
            deps.as_ref(),
            &c,
            info.sender.as_str(),
            id,
            due_at,
            e.tier,
            e.base_limit,
        )?;
    }
    let limit = e.base_limit + e.boost;
    if amount.is_zero() || amount > limit {
        return Err(CredwynError::ExceedsLimit {
            requested: amount,
            limit,
        });
    }
    open_loan(
        deps,
        &env,
        &c,
        e,
        &info.sender,
        None,
        amount,
        duration_seconds,
        fixed_deposit_id,
    )
}

/// Opens a loan once the caller's checks have passed: liquidity, state, Passport write, payout to `to`.
/// `agent` is set for agent loans (then `to` is the agent).
#[allow(clippy::too_many_arguments)]
fn open_loan(
    deps: DepsMut,
    env: &Env,
    c: &Config,
    e: Eligibility,
    to: &cosmwasm_std::Addr,
    agent: Option<(cosmwasm_std::Addr, String)>,
    amount: Uint128,
    duration_seconds: u64,
    fixed_deposit_id: Option<u64>,
) -> ContractResult<Response> {
    let liquidity = balance(deps.as_ref(), env, &c.denom)?;
    if amount > liquidity {
        return Err(CredwynError::InsufficientLiquidity {
            available: liquidity,
        });
    }

    let mut t = TOTALS.load(deps.storage)?;
    let loan_id = t.loans_made + 1;
    let now = env.block.time.seconds();
    let due_at = now + duration_seconds;
    let did = e.did.did;
    let loan = Loan {
        loan_id,
        did: did.clone(),
        borrower: to.clone(),
        amount,
        fee: amount.multiply_ratio(u128::from(c.fee_bps), BPS_DENOMINATOR),
        boost: e.boost,
        fixed_deposit_id: if e.boost.is_zero() {
            None
        } else {
            fixed_deposit_id
        },
        tier: e.tier,
        opened_at: now,
        due_at,
        default_at: due_at + c.grace_seconds,
        status: LoanStatus::Open,
        on_time: None,
        closed_at: None,
        cleared_at: None,
        agent: agent.as_ref().map(|(a, _)| a.clone()),
    };
    LOANS.save(deps.storage, loan_id, &loan)?;
    CURRENT_LOAN.save(deps.storage, &did, &loan_id)?;
    LAST_LOAN.save(deps.storage, &did, &loan_id)?;
    LOANS_BY_DID.save(deps.storage, (&did, loan_id), &Empty {})?;
    t.loans_made = loan_id;
    t.open_loans += 1;
    t.outstanding += amount;
    TOTALS.save(deps.storage, &t)?;

    let mut res = Response::new()
        .add_message(passport_msg(
            c,
            &PassportExecute::RecordLoanOpened {
                did: did.clone(),
                loan_id,
                amount,
            },
        )?)
        .add_message(BankMsg::Send {
            to_address: to.to_string(),
            amount: vec![Coin {
                denom: c.denom.clone(),
                amount,
            }],
        })
        .add_attribute("action", "borrow")
        .add_attribute("did", did)
        .add_attribute("borrower", to.as_str())
        .add_attribute("loan_id", loan_id.to_string())
        .add_attribute("amount", amount)
        .add_attribute("fee", loan.fee)
        .add_attribute("boost", loan.boost)
        .add_attribute("tier", loan.tier.to_string())
        .add_attribute("due_at", due_at.to_string());
    if let Some((agent, owner)) = agent {
        res = res
            .add_attribute("agent", agent)
            .add_attribute("owner", owner);
    }
    Ok(res)
}

/// The ME ID of `address`, or `NoMeId`.
fn did_of(deps: Deps, address: &str) -> ContractResult<Did> {
    Ok(me_query::query_did(&deps.querier, address)?
        .ok_or_else(|| CredwynError::NoMeId {
            address: address.to_string(),
        })?
        .did)
}

fn repay(deps: DepsMut, env: Env, info: MessageInfo) -> ContractResult<Response> {
    // Repaying works for any wallet of the ME ID; on ME each ME ID has one main address. It also repays an
    // agent's loan on the ME ID (v1.4.0): the owner can always close it.
    let did = did_of(deps.as_ref(), info.sender.as_str())?;
    let loan_id = CURRENT_LOAN
        .may_load(deps.storage, &did)?
        .ok_or_else(|| CredwynError::NoOpenLoan { did: did.clone() })?;
    let loan = LOANS.load(deps.storage, loan_id)?;
    settle(deps, env, info, did, loan)
}

/// v1.4.0: the agent that borrowed repays the owner's ME ID's loan. Works after a revoke, so a revoked agent
/// can still close what it opened.
fn agent_repay(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    owner: String,
) -> ContractResult<Response> {
    let did = did_of(deps.as_ref(), &owner)?;
    let loan_id = CURRENT_LOAN
        .may_load(deps.storage, &did)?
        .ok_or_else(|| CredwynError::NoOpenLoan { did: did.clone() })?;
    let loan = LOANS.load(deps.storage, loan_id)?;
    if loan.agent.as_ref() != Some(&info.sender) {
        return Err(CredwynError::Unauthorized);
    }
    settle(deps, env, info, did, loan)
}

/// Repays `loan` (the ME ID's current loan) in full with the umec sent; the caller has been checked.
fn settle(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    did: Did,
    mut loan: Loan,
) -> ContractResult<Response> {
    let c = CONFIG.load(deps.storage)?;
    let loan_id = loan.loan_id;
    let paid = single_payment(&info, &c.denom)?;
    let due = loan.amount + loan.fee;
    if paid < due {
        return Err(CredwynError::InsufficientRepayment {
            required: due,
            sent: paid,
        });
    }
    let refund = paid - due;
    let now = env.block.time.seconds();
    let mut t = TOTALS.load(deps.storage)?;
    t.fees_earned += loan.fee;

    let (record, on_time, new_tier, cleared_default, tier_credit) = match loan.status {
        LoanStatus::Open => {
            let on_time = now <= loan.due_at;
            // A tier step needs a real loan (QUESTIONS.md P15): at least half its tier's limit, held for at least
            // min_duration_seconds. Otherwise 1 umec loans (no fee) repaid at once climb to the top tier.
            let tier_limit = c.tier_limits[(loan.tier as usize).min(c.tier_limits.len() - 1)];
            let big_enough = loan.amount.full_mul(BPS_DENOMINATOR)
                >= tier_limit.full_mul(u128::from(TIER_CREDIT_MIN_BPS));
            let held = now.saturating_sub(loan.opened_at) >= c.min_duration_seconds;
            let tier_credit = on_time && big_enough && held;
            // Start from the Passport's tier, not this pool's capped tier: a pool with fewer tiers (or another
            // writer's history) must never lower it. The Passport only accepts the same tier or one step up.
            let current = query_passport(deps.as_ref(), &c, &did)?.tier;
            let new_tier = if tier_credit {
                current.max((loan.tier + 1).min(top_tier(&c)))
            } else {
                current
            };
            loan.status = LoanStatus::Repaid;
            loan.on_time = Some(on_time);
            loan.closed_at = Some(now);
            t.outstanding -= loan.amount;
            t.open_loans -= 1;
            let record = PassportExecute::RecordRepaid {
                did: did.clone(),
                loan_id,
                on_time,
                new_tier,
            };
            (record, on_time, new_tier, false, tier_credit)
        }
        LoanStatus::Defaulted => {
            // The way back: the default clears and the tier resets to 0.
            loan.status = LoanStatus::Repaid;
            loan.on_time = Some(false);
            loan.cleared_at = Some(now);
            t.defaulted_principal -= loan.amount;
            t.open_defaults -= 1;
            (
                PassportExecute::RecordDefaultCleared {
                    did: did.clone(),
                    loan_id,
                },
                false,
                0,
                true,
                false,
            )
        }
        LoanStatus::Repaid => return Err(CredwynError::NoOpenLoan { did }),
    };
    LOANS.save(deps.storage, loan_id, &loan)?;
    CURRENT_LOAN.remove(deps.storage, &did);
    TOTALS.save(deps.storage, &t)?;

    let mut res = Response::new()
        .add_message(passport_msg(&c, &record)?)
        .add_attribute("action", "repay")
        .add_attribute("did", did)
        .add_attribute("payer", info.sender.as_str())
        .add_attribute("loan_id", loan_id.to_string())
        .add_attribute("paid", due)
        .add_attribute("on_time", on_time.to_string())
        .add_attribute("new_tier", new_tier.to_string())
        .add_attribute("cleared_default", cleared_default.to_string())
        .add_attribute("tier_credit", tier_credit.to_string());
    if let Some(agent) = &loan.agent {
        res = res.add_attribute("agent", agent.as_str());
    }
    // Savings boost re-check (QUESTIONS.md Q01): visible in the history, not enforced. It must never block a
    // repayment, so if the chain can't answer, the attribute is left out.
    if let Some(id) = loan.fixed_deposit_id {
        if let Ok(kept) = deposit_kept(deps.as_ref(), loan.borrower.as_str(), id) {
            res = res.add_attribute("deposit_kept", kept.to_string());
        }
    }
    if !refund.is_zero() {
        res = res.add_message(BankMsg::Send {
            to_address: info.sender.into(),
            amount: vec![Coin {
                denom: c.denom,
                amount: refund,
            }],
        });
    }
    Ok(res)
}

// ---------------------------------------------------------------------------------------------
// Agent credit lines (v1.4.0, QUESTIONS.md Q12)
// ---------------------------------------------------------------------------------------------

/// What an agent may borrow on this line in one loan, before liquidity: the owner's cap, and never more than
/// `AGENT_CAP_BPS` of the ME ID's base limit (so an agent can't use the whole limit, and gets no boost).
fn agent_limit(line: &AgentLine, base_limit: Uint128) -> Uint128 {
    line.cap
        .min(base_limit.multiply_ratio(u128::from(AGENT_CAP_BPS), BPS_DENOMINATOR))
}

fn delegate(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    agent: String,
    cap: Uint128,
) -> ContractResult<Response> {
    no_funds(&info)?;
    let agent = deps.api.addr_validate(&agent)?;
    if agent == info.sender {
        return Err(invalid("agent must be another wallet"));
    }
    if cap.is_zero() {
        return Err(invalid("cap must be above 0"));
    }
    // Only an active ME ID can delegate (KYC is checked at each agent borrow, like a normal borrow).
    let did = eligible_owner(deps.as_ref(), info.sender.as_str())?;
    let line = match LINES.may_load(deps.storage, (&did, &agent))? {
        // Re-delegating changes the cap; `owner` becomes the wallet that sent it.
        Some(old) => AgentLine {
            owner: info.sender.clone(),
            cap,
            ..old
        },
        None => {
            let count = LINES
                .prefix(&did)
                .keys(deps.storage, None, None, Order::Ascending)
                .count();
            if count >= MAX_AGENT_LINES as usize {
                return Err(CredwynError::TooManyAgentLines {
                    max: MAX_AGENT_LINES,
                });
            }
            AgentLine {
                owner: info.sender.clone(),
                did: did.clone(),
                agent: agent.clone(),
                cap,
                created_at: env.block.time.seconds(),
            }
        }
    };
    LINES.save(deps.storage, (&did, &agent), &line)?;
    LINES_BY_AGENT.save(deps.storage, (&agent, &did), &Empty {})?;
    Ok(Response::new()
        .add_attribute("action", "delegate")
        .add_attribute("did", did)
        .add_attribute("owner", info.sender)
        .add_attribute("agent", agent)
        .add_attribute("cap", cap))
}

/// The caller's ME ID, which must be active. Used by `delegate` / `revoke`.
fn eligible_owner(deps: Deps, address: &str) -> ContractResult<Did> {
    let info =
        me_query::query_did(&deps.querier, address)?.ok_or_else(|| CredwynError::NoMeId {
            address: address.to_string(),
        })?;
    if !info.is_active() {
        return Err(CredwynError::DidInactive { did: info.did });
    }
    Ok(info.did)
}

fn revoke(deps: DepsMut, info: MessageInfo, agent: String) -> ContractResult<Response> {
    no_funds(&info)?;
    let agent = deps.api.addr_validate(&agent)?;
    // Any wallet of the ME ID may revoke, even if the ME ID is no longer active.
    let did = did_of(deps.as_ref(), info.sender.as_str())?;
    if !LINES.has(deps.storage, (&did, &agent)) {
        return Err(CredwynError::NoAgentLine {
            did,
            agent: agent.into(),
        });
    }
    LINES.remove(deps.storage, (&did, &agent));
    LINES_BY_AGENT.remove(deps.storage, (&agent, &did));
    Ok(Response::new()
        .add_attribute("action", "revoke")
        .add_attribute("did", did)
        .add_attribute("owner", info.sender)
        .add_attribute("agent", agent))
}

fn agent_borrow(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    owner: String,
    amount: Uint128,
    duration_seconds: u64,
) -> ContractResult<Response> {
    no_funds(&info)?;
    let c = CONFIG.load(deps.storage)?;
    if c.paused {
        return Err(CredwynError::Paused);
    }
    check_duration(&c, duration_seconds)?;
    let did = did_of(deps.as_ref(), &owner)?;
    let line = LINES
        .may_load(deps.storage, (&did, &info.sender))?
        .ok_or_else(|| CredwynError::NoAgentLine {
            did: did.clone(),
            agent: info.sender.to_string(),
        })?;
    // The owner's ME ID must pass every borrow check: active, KYC, no open loan or default on this Passport.
    let e = check_eligibility(deps.as_ref(), &c, &owner)?;
    let limit = agent_limit(&line, e.base_limit);
    if amount.is_zero() || amount > limit {
        return Err(CredwynError::ExceedsLimit {
            requested: amount,
            limit,
        });
    }
    let agent = info.sender.clone();
    open_loan(
        deps,
        &env,
        &c,
        e,
        &agent,
        Some((agent.clone(), line.owner.to_string())),
        amount,
        duration_seconds,
        None,
    )
}

fn agent_line_info(
    deps: Deps,
    env: &Env,
    c: &Config,
    line: AgentLine,
) -> ContractResult<AgentLineInfo> {
    let mut info = AgentLineInfo {
        eligible: false,
        reason: None,
        available: Uint128::zero(),
        line,
    };
    if c.paused {
        info.reason = Some(CredwynError::Paused.code().to_string());
        return Ok(info);
    }
    match check_eligibility(deps, c, info.line.owner.as_str()) {
        // The line is keyed by ME ID; if the owner wallet no longer maps to it, the agent can't borrow on it.
        Ok(e) if e.did.did == info.line.did => {
            let liquidity = balance(deps, env, &c.denom)?;
            info.eligible = true;
            info.available = agent_limit(&info.line, e.base_limit).min(liquidity);
        }
        Ok(_) => info.reason = Some("NoAgentLine".to_string()),
        Err(err) => info.reason = Some(err.code().to_string()),
    }
    Ok(info)
}

fn agent_lines(
    deps: Deps,
    env: &Env,
    owner: Option<String>,
    agent: Option<String>,
) -> ContractResult<AgentLinesResponse> {
    let c = CONFIG.load(deps.storage)?;
    let agent = agent.map(|a| deps.api.addr_validate(&a)).transpose()?;
    let lines: Vec<AgentLine> = match (owner, agent) {
        (Some(owner), agent) => {
            let Some(did) = me_query::query_did(&deps.querier, &owner)?.map(|d| d.did) else {
                return Ok(AgentLinesResponse { lines: vec![] });
            };
            match agent {
                Some(agent) => LINES
                    .may_load(deps.storage, (&did, &agent))?
                    .into_iter()
                    .collect(),
                None => LINES
                    .prefix(&did)
                    .range(deps.storage, None, None, Order::Ascending)
                    .map(|r| r.map(|(_, l)| l))
                    .collect::<StdResult<_>>()?,
            }
        }
        (None, Some(agent)) => LINES_BY_AGENT
            .prefix(&agent)
            .keys(deps.storage, None, None, Order::Ascending)
            .map(|did| LINES.load(deps.storage, (&did?, &agent)))
            .collect::<StdResult<_>>()?,
        (None, None) => return Err(invalid("give owner, agent or both")),
    };
    let lines = lines
        .into_iter()
        .map(|l| agent_line_info(deps, env, &c, l))
        .collect::<ContractResult<_>>()?;
    Ok(AgentLinesResponse { lines })
}

fn mark_default(deps: DepsMut, env: Env, info: MessageInfo, did: Did) -> ContractResult<Response> {
    no_funds(&info)?;
    let c = CONFIG.load(deps.storage)?;
    let loan_id = CURRENT_LOAN
        .may_load(deps.storage, &did)?
        .ok_or_else(|| CredwynError::NoOpenLoan { did: did.clone() })?;
    let mut loan = LOANS.load(deps.storage, loan_id)?;
    if loan.status != LoanStatus::Open {
        return Err(CredwynError::NoOpenLoan { did });
    }
    let now = env.block.time.seconds();
    if now <= loan.default_at {
        return Err(CredwynError::NotDue {
            default_at: loan.default_at,
        });
    }
    loan.status = LoanStatus::Defaulted;
    loan.closed_at = Some(now);
    LOANS.save(deps.storage, loan_id, &loan)?;
    let mut t = TOTALS.load(deps.storage)?;
    t.outstanding -= loan.amount;
    t.defaulted_principal += loan.amount;
    t.open_loans -= 1;
    t.open_defaults += 1;
    TOTALS.save(deps.storage, &t)?;
    Ok(Response::new()
        .add_message(passport_msg(
            &c,
            &PassportExecute::RecordDefault {
                did: did.clone(),
                loan_id,
            },
        )?)
        .add_attribute("action", "mark_default")
        .add_attribute("did", did)
        .add_attribute("loan_id", loan_id.to_string())
        .add_attribute("caller", info.sender))
}

// ---------------------------------------------------------------------------------------------
// Query
// ---------------------------------------------------------------------------------------------

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn query(deps: Deps, env: Env, msg: QueryMsg) -> ContractResult<Binary> {
    Ok(match msg {
        QueryMsg::Config {} => {
            let c = CONFIG.load(deps.storage)?;
            to_json_binary(&ConfigResponse {
                admin: c.admin,
                passport: c.passport,
                denom: c.denom,
                min_kyc_level: c.min_kyc_level,
                tier_limits: c.tier_limits,
                fee_bps: c.fee_bps,
                grace_seconds: c.grace_seconds,
                min_duration_seconds: c.min_duration_seconds,
                max_duration_seconds: c.max_duration_seconds,
                boost_bps: c.boost_bps,
                paused: c.paused,
            })?
        }
        QueryMsg::Pool {} => {
            let c = CONFIG.load(deps.storage)?;
            let t = TOTALS.load(deps.storage)?;
            let liquidity = balance(deps, &env, &c.denom)?;
            to_json_binary(&PoolResponse {
                liquidity,
                outstanding: t.outstanding,
                total_value: liquidity + t.outstanding,
                total_shares: t.total_shares,
                defaulted_principal: t.defaulted_principal,
                fees_earned: t.fees_earned,
                open_loans: t.open_loans,
                open_defaults: t.open_defaults,
                loans_made: t.loans_made,
            })?
        }
        QueryMsg::Loan { did } => {
            let id = match CURRENT_LOAN.may_load(deps.storage, &did)? {
                Some(id) => Some(id),
                None => LAST_LOAN.may_load(deps.storage, &did)?,
            };
            let loan = id.map(|id| LOANS.load(deps.storage, id)).transpose()?;
            to_json_binary(&loan)?
        }
        QueryMsg::Loans {
            did,
            start_after,
            limit,
        } => {
            let limit = limit.unwrap_or(DEFAULT_LOANS_LIMIT).min(MAX_LOANS_LIMIT) as usize;
            let max = start_after.map(Bound::exclusive);
            let loans = LOANS_BY_DID
                .prefix(&did)
                .keys(deps.storage, None, max, Order::Descending)
                .take(limit)
                .map(|id| LOANS.load(deps.storage, id?))
                .collect::<StdResult<Vec<_>>>()?;
            to_json_binary(&LoansResponse { loans })?
        }
        QueryMsg::Limit {
            address,
            fixed_deposit_id,
            duration_seconds,
        } => to_json_binary(&limit(
            deps,
            &env,
            &address,
            fixed_deposit_id,
            duration_seconds,
        )?)?,
        QueryMsg::AgentLines { owner, agent } => {
            to_json_binary(&agent_lines(deps, &env, owner, agent)?)?
        }
        QueryMsg::Lender { address } => {
            let c = CONFIG.load(deps.storage)?;
            let t = TOTALS.load(deps.storage)?;
            let addr = deps.api.addr_validate(&address)?;
            let shares = SHARES.may_load(deps.storage, &addr)?.unwrap_or_default();
            let value = if t.total_shares.is_zero() {
                Uint128::zero()
            } else {
                let liquidity = balance(deps, &env, &c.denom)?;
                shares.multiply_ratio(liquidity + t.outstanding, t.total_shares)
            };
            to_json_binary(&LenderResponse { shares, value })?
        }
    })
}

/// Same checks as `borrow`, reported instead of failing.
fn limit(
    deps: Deps,
    env: &Env,
    address: &str,
    fixed_deposit_id: Option<u64>,
    duration_seconds: Option<u64>,
) -> ContractResult<LimitResponse> {
    let c = CONFIG.load(deps.storage)?;
    let did = me_query::query_did(&deps.querier, address)?;
    let kyc_level: KycLevel = did.as_ref().map(|d| d.kyc_level_number()).unwrap_or(0);
    let mut resp = LimitResponse {
        did: did.map(|d| d.did),
        eligible: false,
        reason: None,
        kyc_level,
        tier: 0,
        base_limit: Uint128::zero(),
        boost: Uint128::zero(),
        boost_reason: None,
        total_limit: Uint128::zero(),
    };
    if let Some(d) = &resp.did {
        resp.tier = pool_tier(&c, query_passport(deps, &c, d)?.tier);
        resp.base_limit = c.tier_limits[resp.tier as usize];
    }
    if c.paused {
        resp.reason = Some(CredwynError::Paused.code().to_string());
        return Ok(resp);
    }
    match check_eligibility(deps, &c, address) {
        Ok(e) => {
            if let Some(id) = fixed_deposit_id {
                let duration = duration_seconds.unwrap_or(c.max_duration_seconds);
                let due_at = env.block.time.seconds() + duration;
                match savings_boost(deps, &c, address, id, due_at, e.tier, e.base_limit) {
                    Ok(boost) => resp.boost = boost,
                    Err(err) => resp.boost_reason = Some(err.code().to_string()),
                }
            }
            let liquidity = balance(deps, env, &c.denom)?;
            resp.eligible = true;
            resp.tier = e.tier;
            resp.base_limit = e.base_limit;
            resp.total_limit = (e.base_limit + resp.boost).min(liquidity);
        }
        Err(e) => resp.reason = Some(e.code().to_string()),
    }
    Ok(resp)
}

#[cfg_attr(not(feature = "library"), entry_point)]
pub fn migrate(deps: DepsMut, _env: Env, _msg: Empty) -> ContractResult<Response> {
    cw2::set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    Ok(Response::new().add_attribute("action", "migrate"))
}
