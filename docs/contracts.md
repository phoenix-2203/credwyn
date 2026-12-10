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
  If every umec lent has defaulted, the shares are worth nothing and new deposits are refused (`InvalidFunds`) until a
  defaulter repays, so a new lender never shares the old lenders' recovery (Q05).
  The first deposit locks 1 000 shares (0.00001 MEC) in the pool for good, so nobody can inflate the share price
  with a tiny first deposit and a direct transfer and skim the next lender's deposit.
- **Admin:** can pause new deposits and loans and change settings for new loans. No power over any single loan;
  repay, withdraw and `mark_default` keep working while paused.

- **Savings boost:** a borrower can name one of their ME fixed deposits that ends after the loan is due. The limit
  rises by 25% of the deposit (by default), from tier 1 up (one on-time repayment first) and never by more than half
  the tier's own limit (Q10).
  **On the public testnet (me-hub v2.0.20) contracts only see deposits opened with
  `MsgDoFixedDepositForSctPrompt` (`med tx wstaking deposit-fixed-for-sct-prompt`)**; ordinary fixed deposits
  answer "not found" (`DepositNotOwned`). The pool queries the testnet's path and falls back to the devnet's. ME lets savers withdraw a fixed
  deposit early, so this is a **signal of commitment, not collateral**: the pool re-checks the deposit at repayment and
  records whether it was kept (`deposit_kept` in the repay event).

Tested with 23 cw-multi-test cases (pool + Passport together, incl. 6 for the boost) and end to end on a local ME devnet: deposit, borrow,
repay on time (tier 0 → 1, limit 2 → 5 MEC, lender earned the fee), `NotDue`, default after the grace period, refused
re-borrow, and the way back (default cleared, tier reset, principal and fee recovered). On the devnet the boost was
only tested for a missing deposit (`DepositNotOwned`), because the devnet can't create fixed deposits yet (QUESTIONS P04).

## credwyn-partner-demo
A tiny "second app" with no lending of its own. It answers the judges' question "isn't this just a lending pool?":
any ME app can read the same Passport and act on it.

- `unlock {}` succeeds if the caller's ME ID has **tier 1 or higher and no unpaid default** in the Passport, otherwise
  `PartnerLocked` (or `NoMeId`). It reads the record live, so a default locks it again until the borrower climbs back.
- `is_unlocked { address }` shows whether it was unlocked before, whether it would unlock now, the tier and the reason.
- It has no admin, holds no money and writes nothing to the Passport.

Tested with 5 cw-multi-test cases and on a local devnet: refused at tier 0 and with no ME ID, then after one on-time
loan from the pool, the separate partner contract saw tier 1 and unlocked.

## Security review (C8, 2026-12-08)
Fixed:
- Share inflation: 1 000 shares locked at the first deposit (test `share_inflation_does_not_pay`).
- A failing fixed-deposit check can't block a repayment; `deposit_kept` is left out instead.
- Durations and grace capped at 10 years, so due dates can't overflow.
- Deposits refused while the pool is worth nothing (Q05).

Checked, no change:
- State is saved before any message is sent; the Passport write runs in the same transaction, so a refused write
  undoes the borrow or repay.
- Rounding: shares minted and umec paid out round down (the pool keeps the dust).
- Funds: every message checks it gets exactly one umec coin, or none.
- Admin: can pause and change settings for new loans only; repay, withdraw and `mark_default` work while paused.

Trust assumptions (documented, not fixed):
- The **Passport admin** can remove a pool as a writer. Then that pool's borrow, repay and `mark_default` fail until
  it's added back, because each writes to the Passport in the same transaction.
- Tiers grow with the **number** of on-time repays, not time or size. A patient fraudster can climb to the top tier
  and then default. Tier limits were set with that in mind (Q02); the judge pool's minutes-long loans make the climb
  faster, so judge mode has its own Passport and partner demo (QUESTIONS.md Q09 = B).
  The one-open-loan lock is per Passport, so a loan in the main pool doesn't block one in the judge pool (or the
  reverse), and judge-mode defaults never touch the real Passport (QUESTIONS.md P12).
- A fixed deposit can be withdrawn early, so the boost is a signal, not collateral (Q01). Because it costs a fraudster
  little, it starts at tier 1 and is capped at half the tier limit (Q10).

## Building and deploying (C7)
Contracts build with Rust 1.81 (the chain's wasmvm 1.4 rejects newer output). One command builds all three into
`artifacts/` with checksums (CI runs it too):

```bash
scripts/deploy/build.sh
```

Deploying needs a funded **plain secp256k1** test wallet (coin type 118, prefix `me`) in the repo's `.env`
(`DEPLOYER_MNEMONIC`, see `scripts/deploy/env.example`). Each transaction needs at least 10 000 umec in fees; the
whole deploy costs well under 1 MEC.

```bash
cd scripts/deploy && npm ci && cd ../..
node scripts/deploy/deploy.mjs --network devnet --build
```

It uploads the three contracts, instantiates the Passport, the pool and the partner demo, plus a judge set (judge
Passport, judge pool, judge partner demo: Q09), makes each pool its own Passport's only writer, checks the result with queries, and writes `deployments/<network>.json` (schema:
`schema/deployment.json`). Settings come from `config/credwyn.default.json` (`min_kyc_level` is turned into its
number); the judge pool uses the `judge_mode` durations. Endpoints are in `scripts/deploy/networks.json`.
It refuses to replace an existing `deployments/<network>.json` without `--force`. `--no-judge` skips the judge pool;
`CREDWYN_ADMIN` in `.env` sets a different admin. `deployments/local.json` (your own devnet) is git-ignored.

## Run records (C9)
`node scripts/deploy/run-records.mjs --network <name>` plays the demo stories on a real chain and records every
transaction as evidence: hash, height, result, the contract's events, and the state before and after each story.
Stories:
- **lender:** a lender deposits.
- **kyc:** a KYC level 1 ME ID gets `KycTooLow`.
- **climb:** at tier 0 the partner app gives `PartnerLocked`. The borrower takes a loan, a second loan for the same ME ID
  gets `OpenLoanOrDefault`, the on-time repay moves the borrower to tier 1, and the partner app unlocks.
- **boost:** a "for contracts" fixed deposit makes the limit show a boost; the boosted loan is repaid with
  `deposit_kept: true`.
- **default:** a loan misses its due date and grace and is marked defaulted (an early `mark_default` gets `NotDue`).
  The same ME ID gets `OpenLoanOrDefault`, a new wallet gets `NoMeId`, and repaying the default brings the tier back to 0.

Refusals are sent with a fixed gas limit, so they land on chain as failed transactions with a hash. The script uses
the judge set by default (`--set main` for the main pool), so a full run takes about ten minutes. It writes
`deployments/runs/<network>-<set>-<time>.json` and `.md` and exits 1 if any step didn't do what its story expects.
`--only` picks stories; `--lend`, `--loan`, `--fd` (MEC) and `--fd-term` (days) set the amounts.

Actors: `--fresh-actors` makes throwaway wallets, funds them from the deployer and gives them ME IDs through the chain's
own KYC issuer (`MED_EXEC`, default `docker exec medev`), so it only works on a chain we run. On the public testnet,
the actors are real testnet ME IDs whose mnemonics go in `.env` (`RUN_BORROWER_MNEMONIC_TESTNET`,
`RUN_DEFAULTER_MNEMONIC_TESTNET`, `RUN_KYC1_MNEMONIC_TESTNET`; QUESTIONS.md P13). Records from a local devnet are
git-ignored; devnet and testnet records are committed.
