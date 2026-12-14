//! `credwyn-pool`: lenders deposit umec for shares; ME ID holders borrow within their tier limit.
//!
//! Rules (fixed in v1):
//! - One open loan per ME ID, across every wallet of that ME ID. An unpaid default blocks borrowing.
//! - `fee = amount * fee_bps / 10_000`, fixed at borrow time. Repay is in full: send at least
//!   `amount + fee`; any excess is refunded.
//! - On time = repaid at or before `due_at` → tier + 1 (capped at the top tier). Late = same tier.
//! - After `default_at` (= `due_at + grace_seconds`) anyone may `mark_default`. Repaying a defaulted
//!   loan later is the way back: the default clears and the tier resets to 0.
//! - Savings boost: `boost = principal * boost_bps / 10_000` of a fixed deposit the borrower owns,
//!   counted only if the deposit ends after the loan's `due_at`.
//! - Pool value = `liquidity + outstanding`. Defaulted principal is written off (lenders take the loss)
//!   and comes back into `liquidity` if the defaulter repays.
use cosmwasm_schema::{cw_serde, QueryResponses};
use cosmwasm_std::{Addr, Uint128};

use crate::common::{Did, KycLevel, Tier};

/// v1.2.0 (QUESTIONS.md Q10): the savings boost starts at this tier (one on-time repayment first).
pub const BOOST_MIN_TIER: Tier = 1;
/// v1.2.0 (Q10): the boost is capped at this share of the borrower's base (tier) limit, in basis points.
pub const BOOST_CAP_BPS: u16 = 5_000;
/// An on-time repayment earns a tier step only if the loan was at least this share of its tier's limit (bps) and was
/// held for at least the pool's `min_duration_seconds` (v1.3.0, QUESTIONS.md P15): dust loans can't climb tiers.
pub const TIER_CREDIT_MIN_BPS: u16 = 5_000;
/// v1.4.0 (agent credit lines, QUESTIONS.md Q12): an agent may borrow at most this share of the owner's base (tier)
/// limit, in basis points, whatever cap the owner set. At exactly this share a loan still earns tier credit.
pub const AGENT_CAP_BPS: u16 = 5_000;
/// v1.4.0: the most agent lines one ME ID can have at a time.
pub const MAX_AGENT_LINES: u32 = 5;

#[cw_serde]
pub struct InstantiateMsg {
    /// Can pause/unpause and update config. No per-loan powers.
    pub admin: String,
    /// The `credwyn-passport` this pool writes to. The pool must be added there as a writer.
    pub passport: String,
    /// Must be `"umec"`.
    pub denom: String,
    pub min_kyc_level: KycLevel,
    /// Base limit per tier, in umec, lowest tier first. Non-empty and non-decreasing.
    pub tier_limits: Vec<Uint128>,
    pub fee_bps: u16,
    pub grace_seconds: u64,
    pub min_duration_seconds: u64,
    pub max_duration_seconds: u64,
    /// 0 disables the savings boost.
    pub boost_bps: u16,
}

#[cw_serde]
pub enum ExecuteMsg {
    /// Send umec; mints pool shares to the sender.
    Deposit {},
    /// Burn shares; sends their current value in umec. Fails with `InsufficientLiquidity` if that
    /// much is lent out right now.
    Withdraw { shares: Uint128 },
    /// Borrow for the caller's ME ID. `fixed_deposit_id` is an ME fixed deposit owned by the caller,
    /// used for the savings boost.
    Borrow {
        amount: Uint128,
        duration_seconds: u64,
        fixed_deposit_id: Option<u64>,
    },
    /// Send umec; repays the caller's ME ID's open or defaulted loan in full.
    Repay {},
    /// Anyone, once `block time > default_at`.
    MarkDefault { did: Did },
    /// v1.4.0. The caller's ME ID lets `agent` borrow on it, up to `cap` umec per loan (further capped at
    /// `AGENT_CAP_BPS` of the ME ID's base limit). Calling it again for the same agent changes the cap.
    /// The ME ID stays responsible: an agent loan is the ME ID's one open loan, and its default is the ME ID's default.
    Delegate { agent: String, cap: Uint128 },
    /// v1.4.0. Ends the caller's ME ID's line for `agent`. An agent loan already open stays open and can still be repaid.
    Revoke { agent: String },
    /// v1.4.0. Borrow for `owner`'s ME ID as its agent; the umec go to the caller (the agent). No savings boost.
    AgentBorrow {
        owner: String,
        amount: Uint128,
        duration_seconds: u64,
    },
    /// v1.4.0. Send umec; the agent that borrowed repays `owner`'s ME ID's loan in full. Works after a revoke.
    /// The owner can also repay an agent loan with `repay {}`.
    AgentRepay { owner: String },
    /// Admin only. Blocks borrow, agent_borrow and deposit; repay, withdraw and mark_default still work.
    Pause {},
    /// Admin only.
    Unpause {},
    /// Admin only. Omitted fields stay as they are. Existing loans keep their terms.
    UpdateConfig {
        admin: Option<String>,
        min_kyc_level: Option<KycLevel>,
        tier_limits: Option<Vec<Uint128>>,
        fee_bps: Option<u16>,
        grace_seconds: Option<u64>,
        min_duration_seconds: Option<u64>,
        max_duration_seconds: Option<u64>,
        boost_bps: Option<u16>,
    },
}

#[cw_serde]
#[derive(QueryResponses)]
pub enum QueryMsg {
    #[returns(ConfigResponse)]
    Config {},
    #[returns(PoolResponse)]
    Pool {},
    /// The ME ID's current loan (open or defaulted), else its most recent repaid loan, else null.
    #[returns(Option<Loan>)]
    Loan { did: Did },
    /// An ME ID's loans, newest first. `start_after` is a `loan_id`. `limit` defaults to 10, max 30.
    #[returns(LoansResponse)]
    Loans {
        did: Did,
        start_after: Option<u64>,
        limit: Option<u32>,
    },
    /// What `address` could borrow now. `duration_seconds` (default: `max_duration_seconds`) decides
    /// whether a fixed deposit ends late enough to count for the boost.
    #[returns(LimitResponse)]
    Limit {
        address: String,
        fixed_deposit_id: Option<u64>,
        duration_seconds: Option<u64>,
    },
    #[returns(LenderResponse)]
    Lender { address: String },
    /// v1.4.0. Agent lines of an owner's ME ID (`owner`: any wallet of it), or of an agent (`agent`), or the one line
    /// between them (both). At least one is required. Each line says what the agent could borrow right now.
    #[returns(AgentLinesResponse)]
    AgentLines {
        owner: Option<String>,
        agent: Option<String>,
    },
}

#[cw_serde]
pub struct ConfigResponse {
    pub admin: Addr,
    pub passport: Addr,
    pub denom: String,
    pub min_kyc_level: KycLevel,
    pub tier_limits: Vec<Uint128>,
    pub fee_bps: u16,
    pub grace_seconds: u64,
    pub min_duration_seconds: u64,
    pub max_duration_seconds: u64,
    pub boost_bps: u16,
    pub paused: bool,
}

#[cw_serde]
pub struct PoolResponse {
    /// umec held by the pool: available to lend or withdraw.
    pub liquidity: Uint128,
    /// Principal of open (not defaulted) loans.
    pub outstanding: Uint128,
    /// `liquidity + outstanding`: what all shares together are worth.
    pub total_value: Uint128,
    pub total_shares: Uint128,
    /// Principal of defaulted loans not yet repaid (already written off).
    pub defaulted_principal: Uint128,
    /// Fees received so far (they stay in the pool and raise share value).
    pub fees_earned: Uint128,
    pub open_loans: u32,
    pub open_defaults: u32,
    pub loans_made: u64,
}

#[cw_serde]
pub enum LoanStatus {
    Open,
    Repaid,
    Defaulted,
}

#[cw_serde]
pub struct Loan {
    pub loan_id: u64,
    pub did: Did,
    /// The wallet that borrowed (and received the funds).
    pub borrower: Addr,
    pub amount: Uint128,
    pub fee: Uint128,
    /// Part of the limit that came from the savings boost (0 if none).
    pub boost: Uint128,
    pub fixed_deposit_id: Option<u64>,
    /// The borrower's tier when the loan opened.
    pub tier: Tier,
    pub opened_at: u64,
    pub due_at: u64,
    /// `due_at + grace_seconds`; `mark_default` works after this.
    pub default_at: u64,
    pub status: LoanStatus,
    /// Set when repaid: whether it was at or before `due_at`.
    pub on_time: Option<bool>,
    /// When it was repaid or marked defaulted.
    pub closed_at: Option<u64>,
    /// When a defaulted loan was repaid (the way back).
    pub cleared_at: Option<u64>,
    /// v1.4.0. Set when an agent borrowed on the ME ID's line; then `borrower` is that agent too. Left out of the JSON
    /// for ordinary loans (and absent on loans stored before v1.4.0).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent: Option<Addr>,
}

#[cw_serde]
pub struct LoansResponse {
    pub loans: Vec<Loan>,
}

#[cw_serde]
pub struct LimitResponse {
    /// `None` if the address has no ME ID.
    pub did: Option<Did>,
    pub eligible: bool,
    /// Error code from `CredwynError::code()` when not eligible, e.g. `"KycTooLow"`.
    pub reason: Option<String>,
    pub kyc_level: KycLevel,
    pub tier: Tier,
    pub base_limit: Uint128,
    pub boost: Uint128,
    /// Error code when a `fixed_deposit_id` was given but gives no boost, e.g. `"DepositUnlocksTooEarly"`.
    pub boost_reason: Option<String>,
    /// `base_limit + boost`, further capped by the pool's liquidity. 0 when not eligible.
    pub total_limit: Uint128,
}

#[cw_serde]
pub struct LenderResponse {
    pub shares: Uint128,
    /// Current umec value of those shares.
    pub value: Uint128,
}

/// v1.4.0. One delegation: `owner`'s ME ID lets `agent` borrow on it.
#[cw_serde]
pub struct AgentLine {
    /// The ME ID's wallet that delegated.
    pub owner: Addr,
    pub did: Did,
    pub agent: Addr,
    /// The most the agent may borrow in one loan, as set by the owner (the effective limit can be lower).
    pub cap: Uint128,
    pub created_at: u64,
}

#[cw_serde]
pub struct AgentLineInfo {
    pub line: AgentLine,
    /// Whether `agent_borrow` would pass the ME ID checks now (no open loan or default, KYC, not paused).
    pub eligible: bool,
    /// Error code when not eligible, e.g. `"OpenLoanOrDefault"`.
    pub reason: Option<String>,
    /// `min(cap, base_limit × AGENT_CAP_BPS / 10 000, liquidity)`; 0 when not eligible.
    pub available: Uint128,
}

#[cw_serde]
pub struct AgentLinesResponse {
    pub lines: Vec<AgentLineInfo>,
}
