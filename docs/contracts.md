# How the Credwyn contracts work

CHAIN-owned. This text goes into the submission README at the end. Interface details: `INTERFACE.md`.

## credwyn-passport
One public credit record per **ME ID**, not per wallet. A record holds counts only: loans taken, repaid on time,
repaid late, defaults, whether a default is still unpaid, whether a loan is open, the tier and when it last
changed. No amounts history, no personal data.

- **Anyone can read it.** `passport { did }` or `passport_by_address { address }`; the second asks the chain which
  ME ID the address belongs to (`/metaearth.did.Query/Did`), so a wallet with no ME ID gets `NoMeId`.
- **Only approved contracts can write it.** The admin adds Credwyn pools (and later partner apps) as writers. The
  admin can't edit records, only choose writers.
- **The record checks itself.** A writer can't open a second loan for an ME ID that has an open loan or an unpaid
  default (`OpenLoanOrDefault`), even from a different pool, and can't mark a loan repaid or defaulted unless one
  is open (`NoOpenLoan`). So one buggy writer can't corrupt a history.
- **Defaults stay in the history.** Repaying a defaulted loan clears the lock and resets the tier to 0, but the
  `defaults` count never goes down.

Tested on a local ME devnet (me-hub @ 1e9eff8): record, repay, `passport_by_address` with a real ME ID lookup,
`NoMeId` for a wallet without one, and `OpenLoanOrDefault` for a second open loan.

## credwyn-pool
Lenders deposit MEC and get pool shares; people with an ME ID borrow within their tier's limit.

- **Who can borrow:** an address with an active ME ID at or above the pool's KYC level (`NoMeId`, `DidInactive`,
  `KycTooLow`). The pool asks the chain itself; the app can't fake it.
- **How much:** the limit for the borrower's Passport tier (default 2 / 5 / 10 / 25 MEC), never more than the pool holds.
- **One loan at a time per ME ID**, checked in the pool and again in the Passport, so even a second pool can't lend to
  someone who already has a loan or an unpaid default (`OpenLoanOrDefault`).
- **Fee:** 2% by default, fixed when the loan opens. Repay in full; extra is refunded.
- **Tiers:** repaid on time → next tier (up to the top). Late → same tier.
- **Default:** after the due date plus a grace period, anyone can mark the loan defaulted. The ME ID is locked out of
  every Credwyn pool until it repays; repaying clears the lock, resets the tier to 0, and the default stays on record.
- **Lenders:** shares are worth (money in the pool + money lent out) / shares. Fees raise the value; defaults lower it
  until repaid. Rounding always favours the pool. Withdrawals can wait until loans are repaid (`InsufficientLiquidity`).
- **Admin:** can pause new deposits and loans and change settings for new loans. No power over any single loan;
  repay, withdraw and `mark_default` keep working while paused.

Tested with 16 cw-multi-test cases (pool + Passport together) and end to end on a local ME devnet: deposit, borrow,
repay on time (tier 0 → 1, limit 2 → 5 MEC, lender earned the fee), `NotDue`, default after the grace period, refused
re-borrow, and the way back (default cleared, tier reset, principal and fee recovered).

## Building
Contracts build with Rust 1.81 (the chain's wasmvm 1.4 rejects newer output):
`RUSTFLAGS='-C link-arg=-s' cargo +1.81.0 build --release --target wasm32-unknown-unknown -p credwyn-passport`.
