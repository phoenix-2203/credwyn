use cosmwasm_schema::cw_serde;
use cosmwasm_std::{Addr, Empty, Uint128};
use credwyn_types::pool::{AgentLine, Loan};
use credwyn_types::KycLevel;
use cw_storage_plus::{Item, Map};

#[cw_serde]
pub struct Config {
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

/// Running totals. Liquidity is not stored: it is the contract's bank balance.
#[cw_serde]
#[derive(Default)]
pub struct Totals {
    pub total_shares: Uint128,
    /// Principal of open loans.
    pub outstanding: Uint128,
    /// Principal of defaulted loans not yet repaid.
    pub defaulted_principal: Uint128,
    pub fees_earned: Uint128,
    pub open_loans: u32,
    pub open_defaults: u32,
    pub loans_made: u64,
}

pub const CONFIG: Item<Config> = Item::new("config");
pub const TOTALS: Item<Totals> = Item::new("totals");
/// lender -> shares
pub const SHARES: Map<&Addr, Uint128> = Map::new("shares");
/// loan_id -> loan
pub const LOANS: Map<u64, Loan> = Map::new("loans");
/// ME ID -> its open or defaulted loan (removed when repaid)
pub const CURRENT_LOAN: Map<&str, u64> = Map::new("current_loan");
/// ME ID -> its most recent loan
pub const LAST_LOAN: Map<&str, u64> = Map::new("last_loan");
/// (ME ID, loan_id) index for the history query
pub const LOANS_BY_DID: Map<(&str, u64), Empty> = Map::new("loans_by_did");
/// v1.4.0 agent lines: (owner ME ID, agent) -> line
pub const LINES: Map<(&str, &Addr), AgentLine> = Map::new("agent_lines");
/// v1.4.0 index: (agent, owner ME ID), for the `agent_lines { agent }` query
pub const LINES_BY_AGENT: Map<(&Addr, &str), Empty> = Map::new("agent_lines_by_agent");
