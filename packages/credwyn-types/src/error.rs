//! Errors the contracts return. The app matches on the code: the text before the first `:`.
//! On chain the message arrives wrapped, e.g.
//! `failed to execute message; message index: 0: KycTooLow: KYC level 1 is below 2: execute wasm contract failed`,
//! so match `/\b([A-Z][A-Za-z]+):/` against the known codes below.
use cosmwasm_std::{StdError, Uint128};
use thiserror::Error;

use crate::common::Did;

#[derive(Error, Debug, PartialEq)]
pub enum CredwynError {
    #[error("{0}")]
    Std(#[from] StdError),

    #[error("Unauthorized: sender may not do this")]
    Unauthorized,
    #[error("Paused: the pool is paused")]
    Paused,
    #[error("InvalidConfig: {reason}")]
    InvalidConfig { reason: String },
    #[error("InvalidFunds: {reason}")]
    InvalidFunds { reason: String },

    // ME ID checks
    #[error("NoMeId: {address} has no ME ID")]
    NoMeId { address: String },
    #[error("DidInactive: ME ID {did} is not active")]
    DidInactive { did: Did },
    #[error("KycTooLow: KYC level {level} is below {required}")]
    KycTooLow { level: u8, required: u8 },

    // Borrowing
    #[error("OpenLoanOrDefault: ME ID {did} has an open loan or an unpaid default")]
    OpenLoanOrDefault { did: Did },
    #[error("ExceedsLimit: requested {requested}, limit {limit}")]
    ExceedsLimit { requested: Uint128, limit: Uint128 },
    #[error("DurationTooShort: minimum is {min} seconds")]
    DurationTooShort { min: u64 },
    #[error("DurationTooLong: maximum is {max} seconds")]
    DurationTooLong { max: u64 },
    #[error("DepositNotOwned: fixed deposit {id} is not the borrower's")]
    DepositNotOwned { id: u64 },
    #[error("DepositUnlocksTooEarly: fixed deposit {id} ends at {end_time}, before the due date {due_at}")]
    DepositUnlocksTooEarly { id: u64, end_time: u64, due_at: u64 },
    /// v1.2.0 (Q10): the savings boost needs one on-time repayment first.
    #[error("BoostLocked: the savings boost starts at tier {min_tier}")]
    BoostLocked { min_tier: u8 },
    #[error("InsufficientLiquidity: only {available} umec is available")]
    InsufficientLiquidity { available: Uint128 },

    // Repaying and defaults
    #[error("NoOpenLoan: ME ID {did} has nothing to repay")]
    NoOpenLoan { did: Did },
    #[error("InsufficientRepayment: {required} umec due, {sent} sent")]
    InsufficientRepayment { required: Uint128, sent: Uint128 },
    #[error("NotDue: the loan can be marked defaulted after {default_at}")]
    NotDue { default_at: u64 },

    // Lending
    #[error("InsufficientShares: you hold {held} shares")]
    InsufficientShares { held: Uint128 },

    // Agent lines (v1.4.0)
    #[error("NoAgentLine: {agent} has no agent line from ME ID {did}")]
    NoAgentLine { did: Did, agent: String },
    #[error("TooManyAgentLines: an ME ID can have at most {max} agent lines")]
    TooManyAgentLines { max: u32 },

    // Partner demo
    #[error("PartnerLocked: needs tier {min_tier}+ and no open default")]
    PartnerLocked { min_tier: u8 },
}

impl CredwynError {
    /// Stable code for the app and for `reason` fields in query responses.
    pub fn code(&self) -> &'static str {
        use CredwynError::*;
        match self {
            Std(_) => "Std",
            Unauthorized => "Unauthorized",
            Paused => "Paused",
            InvalidConfig { .. } => "InvalidConfig",
            InvalidFunds { .. } => "InvalidFunds",
            NoMeId { .. } => "NoMeId",
            DidInactive { .. } => "DidInactive",
            KycTooLow { .. } => "KycTooLow",
            OpenLoanOrDefault { .. } => "OpenLoanOrDefault",
            ExceedsLimit { .. } => "ExceedsLimit",
            DurationTooShort { .. } => "DurationTooShort",
            DurationTooLong { .. } => "DurationTooLong",
            DepositNotOwned { .. } => "DepositNotOwned",
            DepositUnlocksTooEarly { .. } => "DepositUnlocksTooEarly",
            BoostLocked { .. } => "BoostLocked",
            InsufficientLiquidity { .. } => "InsufficientLiquidity",
            NoOpenLoan { .. } => "NoOpenLoan",
            InsufficientRepayment { .. } => "InsufficientRepayment",
            NotDue { .. } => "NotDue",
            InsufficientShares { .. } => "InsufficientShares",
            PartnerLocked { .. } => "PartnerLocked",
            NoAgentLine { .. } => "NoAgentLine",
            TooManyAgentLines { .. } => "TooManyAgentLines",
        }
    }
}

/// Every code the app should map to a message (everything except `Std`).
pub const ERROR_CODES: &[&str] = &[
    "Unauthorized",
    "Paused",
    "InvalidConfig",
    "InvalidFunds",
    "NoMeId",
    "DidInactive",
    "KycTooLow",
    "OpenLoanOrDefault",
    "ExceedsLimit",
    "DurationTooShort",
    "DurationTooLong",
    "DepositNotOwned",
    "DepositUnlocksTooEarly",
    "InsufficientLiquidity",
    "NoOpenLoan",
    "InsufficientRepayment",
    "NotDue",
    "InsufficientShares",
    "PartnerLocked",
    "BoostLocked",
    "NoAgentLine",
    "TooManyAgentLines",
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn message_starts_with_code() {
        let errs = vec![
            CredwynError::Unauthorized,
            CredwynError::NoMeId {
                address: "me1x".into(),
            },
            CredwynError::KycTooLow {
                level: 1,
                required: 2,
            },
            CredwynError::ExceedsLimit {
                requested: 5u128.into(),
                limit: 2u128.into(),
            },
            CredwynError::PartnerLocked { min_tier: 1 },
            CredwynError::BoostLocked { min_tier: 1 },
            CredwynError::NoAgentLine {
                did: "1".into(),
                agent: "me1agent".into(),
            },
            CredwynError::TooManyAgentLines { max: 5 },
        ];
        for e in errs {
            let msg = e.to_string();
            assert!(msg.starts_with(&format!("{}: ", e.code())), "{msg}");
            assert!(ERROR_CODES.contains(&e.code()));
        }
    }
}
