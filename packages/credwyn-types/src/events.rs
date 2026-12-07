//! Event attributes the contracts emit (`wasm` events). The app and the seed script read history
//! from these; keep them in step with INTERFACE.md.
//!
//! Every Credwyn event has `action` plus the attributes listed for it. Amounts are umec strings.
//!
//! credwyn-passport
//! - `record_loan_opened`: `did`, `loan_id`, `amount`, `writer`
//! - `record_repaid`: `did`, `loan_id`, `on_time`, `new_tier`, `writer`
//! - `record_default`: `did`, `loan_id`, `writer`
//! - `record_default_cleared`: `did`, `loan_id`, `writer`
//! - `add_writer` / `remove_writer`: `addr`
//!
//! credwyn-pool
//! - `deposit`: `lender`, `amount`, `shares`
//! - `withdraw`: `lender`, `shares`, `amount`
//! - `borrow`: `did`, `borrower`, `loan_id`, `amount`, `fee`, `boost`, `tier`, `due_at`
//! - `repay`: `did`, `payer`, `loan_id`, `paid`, `on_time`, `new_tier`, `cleared_default`
//! - `mark_default`: `did`, `loan_id`, `caller`
//!
//! credwyn-partner-demo
//! - `unlock`: `did`, `address`, `tier`

pub const ACTION: &str = "action";
