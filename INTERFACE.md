# Credwyn interface — v0 (DRAFT, freeze as v1 by 2 Dec 2026)

Source of truth once frozen: `packages/credwyn-types` (Rust) → `schema/` (JSON) → `client/` (generated TS).
This file is the human-readable summary. CHAIN drafts; both approve the `interface-v1` PR.
Field names below are proposals until spike C1 confirms the DID response shape.

## Shared types
- `Did` = string (the ME ID number). Amounts are `Uint128` in `umec`. Times are seconds (u64).
- `Tier` = u8. Tier limits come from `config/credwyn.default.json` at instantiate.

## credwyn-passport
Instantiate `{ admin }`
Execute
- `add_writer { addr }`, `remove_writer { addr }` — admin only
- `record_loan_opened { did, loan_id, amount }` — writers only
- `record_repaid { did, loan_id, on_time: bool, new_tier }` — writers only
- `record_default { did, loan_id }` — writers only
- `record_default_cleared { did, loan_id }` — writers only
Query
- `passport { did }` → `PassportResponse { did, loans_taken, repaid_on_time, repaid_late, defaults, open_default: bool, has_open_loan: bool, tier, updated_at }`
- `passport_by_address { address }` → same (contract resolves the DID itself)
- `writers {}` → `{ writers: [addr] }`
Stores counts only — no amounts history, no personal data.

## credwyn-pool
Instantiate `{ admin, passport, denom: "umec", min_kyc_level, tier_limits: [Uint128], fee_bps, grace_seconds, max_duration_seconds, boost_bps }`
Execute
- `deposit {}` (send umec) → mints pool shares
- `withdraw { shares }`
- `borrow { amount, duration_seconds, fixed_deposit_id: Option<u64> }`
- `repay {}` (send umec; repays the caller's DID's open loan)
- `mark_default { did }` — anyone, after due + grace
- `pause {}`, `unpause {}`, `update_config { … }` — admin only (no per-loan overrides)
Query
- `config {}`
- `pool {}` → `{ total_deposits, total_borrowed, total_shares, reserve, open_loans, defaults }`
- `loan { did }` → `Option<Loan { loan_id, did, borrower, amount, fee, due_at, status }>`
- `limit { address, fixed_deposit_id: Option<u64> }` → `{ did, eligible, reason, tier, base_limit, boost, total_limit }`
- `lender { address }` → `{ shares, value }`
Errors (stable names — the app maps them to messages)
`NoMeId`, `DidInactive`, `KycTooLow`, `OpenLoanOrDefault { did }`, `ExceedsLimit`, `DepositUnlocksTooEarly`, `DepositNotOwned`, `DurationTooLong`, `NotDue`, `Paused`, `Unauthorized`

## credwyn-partner-demo
Instantiate `{ passport }`
Execute `unlock {}` — succeeds if caller's DID has tier ≥ 1 and no open default
Query `is_unlocked { address }` → `{ unlocked: bool, reason }`

## deployments/<network>.json (CHAIN writes, PRODUCT reads)
`{ "chain_id", "rpc", "rest", "passport": {"code_id","address"}, "pool": {...}, "partner_demo": {...}, "interface_version" }`

## Changelog
- v0 (2026-11-30): draft from the build-split plan.
