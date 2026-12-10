//! Credwyn interface v1: the single source of truth shared by the CHAIN and PRODUCT lanes.
//!
//! `schema/` is generated from these types (`scripts/deploy/schema.sh`) and `client/` is generated
//! from `schema/`. Changing anything here is an interface change: PR labelled `interface`, bump
//! [`INTERFACE_VERSION`], regenerate `schema/`, and get the other lane's approval. Add; don't rename.

pub mod common;
pub mod deployment;
pub mod error;
pub mod events;
pub mod partner_demo;
pub mod passport;
pub mod pool;

pub use common::{Did, KycLevel, Tier, BPS_DENOMINATOR, DENOM};
pub use error::CredwynError;

/// Semver of this interface. Also written into `deployments/<network>.json`.
pub const INTERFACE_VERSION: &str = "1.2.0";
