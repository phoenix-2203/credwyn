//! `credwyn-partner-demo`: a tiny "second app" that reads the Passport to unlock something.
//! It proves the record is reusable: one credit history, every ME app.
use cosmwasm_schema::{cw_serde, QueryResponses};
use cosmwasm_std::Addr;

use crate::common::{Did, Tier};

/// Tier needed to unlock.
pub const MIN_TIER: Tier = 1;

#[cw_serde]
pub struct InstantiateMsg {
    pub passport: String,
}

#[cw_serde]
pub enum ExecuteMsg {
    /// Unlocks for the caller's ME ID if its Passport has `tier >= 1` and no open default.
    /// Otherwise fails with `PartnerLocked`.
    Unlock {},
}

#[cw_serde]
#[derive(QueryResponses)]
pub enum QueryMsg {
    #[returns(UnlockStatusResponse)]
    IsUnlocked { address: String },
    #[returns(ConfigResponse)]
    Config {},
}

#[cw_serde]
pub struct UnlockStatusResponse {
    /// `None` if the address has no ME ID.
    pub did: Option<Did>,
    /// Already unlocked by a successful `unlock {}`.
    pub unlocked: bool,
    /// Would `unlock {}` succeed right now.
    pub eligible: bool,
    pub tier: Tier,
    /// Error code from `CredwynError::code()` when not eligible, e.g. `"NoMeId"`, `"PartnerLocked"`.
    pub reason: Option<String>,
}

#[cw_serde]
pub struct ConfigResponse {
    pub passport: Addr,
    pub min_tier: Tier,
}
