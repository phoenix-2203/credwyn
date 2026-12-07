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

## Building
Contracts build with Rust 1.81 (the chain's wasmvm 1.4 rejects newer output):
`RUSTFLAGS='-C link-arg=-s' cargo +1.81.0 build --release --target wasm32-unknown-unknown -p credwyn-passport`.
