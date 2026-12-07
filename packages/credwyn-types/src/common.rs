/// An ME ID number as returned by `/metaearth.did.Query/Did` (`DidInfo.did`).
pub type Did = String;

/// Credit tier. 0 is the entry tier; the pool's `tier_limits[tier]` is the base limit.
pub type Tier = u8;

/// ME KYC level as a number: 0 = `KYC_LEVEL_NONE` … 4 = `KYC_LEVEL_FOUR`.
/// The contracts translate the chain's enum strings; the interface only uses the number.
pub type KycLevel = u8;

/// The only denom Credwyn handles. 1 MEC = 10^8 umec.
pub const DENOM: &str = "umec";

/// Fees and boost rates are in basis points: 10_000 = 100%.
pub const BPS_DENOMINATOR: u128 = 10_000;
