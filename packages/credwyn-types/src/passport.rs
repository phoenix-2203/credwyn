//! `credwyn-passport`: one public credit record per ME ID. Counts only: no amounts, no personal data.
use cosmwasm_schema::{cw_serde, QueryResponses};
use cosmwasm_std::Addr;
use cosmwasm_std::Uint128;

use crate::common::{Did, Tier};

#[cw_serde]
pub struct InstantiateMsg {
    /// Can add and remove writers, and hand over admin. Nothing else.
    pub admin: String,
}

#[cw_serde]
pub enum ExecuteMsg {
    /// Admin only. Allow a contract (e.g. a `credwyn-pool`) to write records.
    AddWriter { addr: String },
    /// Admin only.
    RemoveWriter { addr: String },
    /// Admin only. Hand admin to another address.
    UpdateAdmin { admin: String },

    /// Writers only. A loan was opened: `loans_taken += 1`, `has_open_loan = true`.
    RecordLoanOpened {
        did: Did,
        loan_id: u64,
        amount: Uint128,
    },
    /// Writers only. An open loan was repaid: bumps `repaid_on_time` or `repaid_late`,
    /// sets `tier = new_tier`, `has_open_loan = false`.
    RecordRepaid {
        did: Did,
        loan_id: u64,
        on_time: bool,
        new_tier: Tier,
    },
    /// Writers only. An open loan defaulted: `defaults += 1`, `open_default = true`,
    /// `has_open_loan = false`.
    RecordDefault { did: Did, loan_id: u64 },
    /// Writers only. A defaulted loan was repaid (the way back): `open_default = false`, `tier = 0`.
    RecordDefaultCleared { did: Did, loan_id: u64 },
}

#[cw_serde]
#[derive(QueryResponses)]
pub enum QueryMsg {
    /// Record for an ME ID. An ME ID with no history returns all zeros, not an error.
    #[returns(PassportResponse)]
    Passport { did: Did },
    /// Record for whichever ME ID `address` belongs to (the contract queries the chain).
    /// Errors with `NoMeId` if the address has none.
    #[returns(PassportResponse)]
    PassportByAddress { address: String },
    #[returns(WritersResponse)]
    Writers {},
    #[returns(ConfigResponse)]
    Config {},
}

#[cw_serde]
#[derive(Default)]
pub struct PassportResponse {
    pub did: Did,
    pub loans_taken: u32,
    pub repaid_on_time: u32,
    pub repaid_late: u32,
    pub defaults: u32,
    /// A default that hasn't been repaid yet. While true, no Credwyn pool lends to this ME ID.
    pub open_default: bool,
    pub has_open_loan: bool,
    pub tier: Tier,
    /// Block time (seconds) of the last write; 0 if never written.
    pub updated_at: u64,
}

#[cw_serde]
pub struct WritersResponse {
    pub writers: Vec<Addr>,
}

#[cw_serde]
pub struct ConfigResponse {
    pub admin: Addr,
}
