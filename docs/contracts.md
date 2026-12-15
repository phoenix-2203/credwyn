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
- **How much:** the limit for the borrower's Passport tier (2 / 4 / 7 / 10 MEC in `config/credwyn.default.json`, as
  deployed; the unit tests use 2 / 5 / 10 / 25), never more than the pool holds.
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
- **Agent credit lines (v1.4.0):** an ME ID holder (the owner) can let an agent wallet borrow on their ME ID
  (`delegate { agent, cap }`, `revoke { agent }`). The agent's loan is the owner's one open loan, on the owner's
  Passport: an on-time repay climbs the owner's tier, a default locks the owner's ME ID. Per loan the agent gets at most
  `min(cap, half the tier limit, liquidity)`, with no savings boost. See "Agent credit lines" below.

- **Savings boost:** a borrower can name one of their ME fixed deposits that ends after the loan is due. The limit
  rises by 25% of the deposit (by default), from tier 1 up (one on-time repayment first) and never by more than half
  the tier's own limit (Q10).
  **On the public testnet (me-hub v2.0.20) contracts only see deposits opened with
  `MsgDoFixedDepositForSctPrompt` (`med tx wstaking deposit-fixed-for-sct-prompt`)**; ordinary fixed deposits
  answer "not found" (`DepositNotOwned`). The pool queries the testnet's path and falls back to the devnet's. ME lets savers withdraw a fixed
  deposit early, so this is a **signal of commitment, not collateral**: the pool re-checks the deposit at repayment and
  records whether it was kept (`deposit_kept` in the repay event).

Tested with cw-multi-test (pool + Passport together; 40 pool cases as of v1.4.0, incl. the boost, the security pass and 10 for agent lines; 56 contract tests in all) and end to end on a local ME devnet: deposit, borrow,
repay on time (tier 0 → 1, limit 2 → 5 MEC under the earlier 2 / 5 / 10 / 25 limits, lender earned the fee), `NotDue`, default after the grace period, refused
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

## Security pass (2026-12-10, interface v1.3.0)
Attack tests are at the end of `contracts/credwyn-pool/src/tests.rs` and `contracts/credwyn-passport/src/tests.rs`.
Each failed before its fix.

Fixed:
- **Dust loans climbed to the top tier (high).** A 1 umec loan has no fee (2% rounds to 0), and repaying it at once
  counted as on time. Three such loans moved a fresh ME ID from tier 0 to the top tier (25 MEC in the tests) for gas
  alone, and every ME app reading the Passport would see a "trusted" record. Now a tier step needs a loan of at
  least half its tier's limit, held for at least `min_duration_seconds` (`TIER_CREDIT_MIN_BPS`, QUESTIONS.md P15).
  Smaller or shorter loans still count as on time, but the tier stays (`tier_credit: false`).
  Tests: `dust_loans_do_not_climb_tiers`, `a_loan_repaid_at_once_does_not_climb`.
- **A pool with fewer tiers demoted borrowers (medium).** The repay wrote `min(pool tier + 1, pool top)`, so a tier-3
  borrower repaying in a two-tier pool on the same Passport dropped to tier 1. The pool now starts from the Passport's
  tier and never lowers it. Test: `a_pool_with_fewer_tiers_never_demotes`.
- **The Passport accepted any `new_tier` from a writer (medium).** One buggy or hostile writer could set any ME ID to
  any tier. `record_repaid` now accepts only the current tier, or one step up for an on-time repay
  (`repay_moves_the_tier_by_one_step_at_most`).

Known limits (documented, not fixed; QUESTIONS.md P16):
- **Recovery capture.** Defaulted principal is written off. Whoever holds shares when a default is repaid shares the
  recovery, including lenders who joined after the default at the lower price. So a defaulter, or a friend with
  capital, can deposit a large sum, repay the default and withdraw, all in one transaction, and get most of the
  repayment back. That clears the default cheaply and takes the recovery from the earlier lenders. The cost to the
  defaulter is about `debt × pool value / (pool value + their deposit)`. The full fix would give recoveries only to the
  shares that existed at the default.
- **Partner demo `unlocked` is history.** It stays true after a later default; `eligible` is the live answer.
  Partners should read `eligible`.
- **Repay needs the borrower's ME ID.** `repay` looks up the payer's ME ID. If ME unbinds the address from the ME ID,
  the loan can't be repaid from that wallet and will default.

## Agent credit lines (v1.4.0, 2026-12-14)
An owner with an ME ID delegates to an agent wallet (a bot, a script, an AI agent) with a cap; the agent borrows with
`agent_borrow { owner, amount, duration_seconds }` and receives the umec; it repays with `agent_repay { owner }`
(or the owner repays with `repay {}`). `agent_lines { owner?, agent? }` lists lines with what the agent could borrow
now. QUESTIONS.md Q12 has the design choices.

Security notes:
- **The owner carries the risk, by design.** An agent loan is the owner's loan: if the agent doesn't repay, the
  owner's ME ID defaults and is locked in every Credwyn pool until someone repays it. Delegate only to an agent you
  control, with a cap you can afford to repay yourself.
- **Bounded exposure.** Per loan, an agent gets at most half the owner's tier limit (`AGENT_CAP_BPS`), whatever cap
  the owner set, and no savings boost. There is still one open loan per ME ID, so all agents together can hold at most
  one loan, and an agent loan blocks the owner's own borrowing until it is repaid. At most 5 lines per ME ID
  (`TooManyAgentLines`), so no one can bloat storage through one ME ID.
- **Every borrow re-checks the owner.** KYC level, active ME ID, no open loan or default on the pool's Passport: the
  same checks as a normal borrow. A line from an owner who later drops below the KYC level can't be used
  (`KycTooLow`). Delegating needs an active ME ID; it doesn't need the KYC level.
- **Only the right wallet.** Borrowing needs the line from that ME ID to that agent (`NoAgentLine`): a stranger,
  another agent, or a revoked agent is refused. `agent_repay` works only for the agent that borrowed
  (`Unauthorized`), and never for the owner's own loan. A revoked agent can still repay the loan it opened.
- **No tier farming beyond the normal rules.** An agent loan earns a tier step only under the P15 rules (at least half
  the tier limit, held at least `min_duration_seconds`, repaid on time). The agent cap is exactly half the tier limit,
  so an agent loan at its cap counts, and nothing smaller does.
- **Pause** blocks `agent_borrow` like `borrow`; repay and revoke keep working.
- **Known limit:** a line is keyed by ME ID, and the agent names the owner by wallet address. If ME moves the ME ID to
  another address, the line stays, and the agent must name the new address.

Tests: 10 cases in `contracts/credwyn-pool/src/tests.rs` (from `agent_borrows_on_the_owners_me_id_and_the_owner_climbs`
to `loans_stored_before_v1_4_still_load`), and the `agent` run-record story on a migrated local devnet
(all 10 steps as expected).

## Upgrades: who can change the code
Each contract was instantiated with the deploy wallet as its **wasm admin**, so that wallet can migrate the contract to
new code (this is how v1.4.0 shipped: same addresses, same state, same loans). This is a trust assumption the
pool's own `admin` rules don't cover: the wasm admin could, in principle, migrate to code that moves the pool's money.
For the hackathon the wasm admin is the team's test deploy wallet (`me1wqk6…kt6` on the testnet; ph0enix's key on
the devnet). Before real money, the wasm admin should go to a multisig or a DAO, or be cleared
(`med tx wasm clear-contract-admin`) once the code is final.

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

Upgrading in place (v1.4.0 onwards): `node scripts/deploy/migrate.mjs --network <name> [--dry-run]` uploads
`artifacts/credwyn_pool.wasm` once and migrates the main and judge pools (`--contracts` to pick). It checks first that
the deployer is each pool's wasm admin, then that config and totals are unchanged and every stored loan still loads,
and writes the new code id and interface version into `deployments/<network>.json`.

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
- **agent** (v1.4.0): an agent without a line gets `NoAgentLine`. The borrower (as owner) delegates, and over the cap
  gets `ExceedsLimit`. The agent borrows on the owner's ME ID (the event names the agent), and the owner's own loan
  gets `OpenLoanOrDefault`. The agent repays on time, the owner's tier goes up, the owner revokes, and the agent gets
  `NoAgentLine`.

Refusals are sent with a fixed gas limit, so they land on chain as failed transactions with a hash. The script uses
the judge set by default (`--set main` for the main pool), so a full run takes about ten minutes. It writes
`deployments/runs/<network>-<set>-<time>.json` and `.md` and exits 1 if any step didn't do what its story expects.
`--only` picks stories; `--lend`, `--loan`, `--fd` (MEC) and `--fd-term` (days) set the amounts.

Actors: `--fresh-actors` makes throwaway wallets, funds them from the deployer and gives them ME IDs through the chain's
own KYC issuer (`MED_EXEC`, default `docker exec medev`), so it only works on a chain we run. On the public testnet,
the actors are real testnet ME IDs whose mnemonics go in `.env` (`RUN_BORROWER_MNEMONIC_TESTNET`,
`RUN_DEFAULTER_MNEMONIC_TESTNET`, `RUN_KYC1_MNEMONIC_TESTNET`, `RUN_PLAIN_MNEMONIC_TESTNET`, `RUN_AGENT_MNEMONIC_TESTNET`; QUESTIONS.md P13). Records from a local devnet are
git-ignored; devnet and testnet records are committed.

## Test runs with the team's test wallets (C12)
Four test wallets (`config/test-wallets.json`; keys only in `.env`): **A** KYC 2 borrower, **B** KYC 1, **C** no ME ID,
**D** A's agent (bot). The deploy wallet takes no part: the test wallets pay their own gas, A tops up D, B marks
overdue loans.

**User-like visits** (`node scripts/deploy/test-users.mjs`, the random scheduled runs). Each run is one "visit": it reads
what every wallet has open on chain and does a plausible next thing, so loans span visits like a real person's.
- A on the main pool: with no loan, borrows (sometimes a little, sometimes too much, too short a duration, through its
  bot D, or opens the partner app); with a loan open, repays according to the loan's habit (about 7 in 10 on time, 2 in
  10 late inside the grace period, 1 in 10 forgotten until B marks it defaulted, then repaid); while in default, tries
  again from C or itself (refused), then takes the way back.
- Sometimes a side visit: a quick judge-pool loan finished within the run, or B / C lending, withdrawing, or trying to
  borrow.
- Every result is predicted from the rules first (borrow check order, fee, due and default times, `on_time`,
  `tier_credit`, the Passport tier, shares minted and paid out, line `available`) plus pool checks before and after
  (value = liquidity + outstanding; liquidity = the contract's balance; lender value = shares × price). Anything else is
  a **BREAK** in the record and in `deployments/runs/test-log.md`. `--plan` shows a visit without sending; `--seed N`
  repeats one.

**Scripted profiles** (`node scripts/deploy/test-profiles.mjs --profile <name>`, `--list`): fixed stories on the judge
set for a quick full check: climber, late-payer, agent-owner (A, with D), kyc1-lender (B), no-id-lender (C).
`run-records.mjs` gained the `noid` story, `--depositor kyc1|plain` and `--test-wallets` (no deployer).

These are **test wallets run by scripts, not real users**: every record says so, and their ME IDs are left out of the
real-user count before submission (QUESTIONS.md Q14). The runs call the contracts directly, so they don't test the app.

## Deployments (interface 1.4.0)
Source of truth: `deployments/<network>.json` (schema `schema/deployment.json`).

| Code | sha256 (`scripts/deploy/build.sh`, Rust 1.81) | Testnet code | Devnet code |
|---|---|---|---|
| credwyn-passport (v1.3.0 build, unchanged) | `3c3883745c458f46c0ac11d089e67920403cb98e259778d9e46830ec710f617c` | 105 | 7 |
| credwyn-pool **v1.4.0** (agent lines) | `0f2bb9e94efa2044d88875043ca553716ec8e9f8b46c35f244f84a0c4600d176` | **181** | 10 |
| credwyn-pool v1.3.0 (before the migrations) | `7b4e1934b99f67245ad00b4d5ebf42613f98004e4bfcb70af8062f64569d81b3` | 106 | 8 |
| credwyn-partner-demo (v1.3.0 build, unchanged) | `ef2e1034851f2fa13295dfb886b331be4366b2e2d095413fbca05d4d0b55558d` | 107 | 9 |

The testnet main and judge pools were **migrated in place** to code 181 on 2026-12-15 (txs `402AD20F…ED451` and
`48C384A5…78098`, heights 5851397–5851398), from the deploy wallet (their wasm admin). Addresses, config, totals and
all 8 stored loans are unchanged (checked by `migrate.mjs`). The Passports and partner demos were not touched.
The devnet pools were migrated the same way to code 10 (same wasm) by ph0enix, heights 89561–89562 (#98).
The judge check (`scripts/seed/judge-check.mjs`) reads the sha256 column of this table: keep one row per code,
in the form `| name | \`sha256\` | testnet code | devnet code |`.

Public testnet (`mechain_400-1`, me-hub v2.0.20):

| Contract | Address |
|---|---|
| Passport | `me1jj0scx400pswhpjes589aujlqagxgcztw04srynmhf0f6zplzn2qvvwwya` |
| Pool | `me1nv975p8ecxkg283clkkrtks72ur0s0rawy7geq65vlllqkx6sjzskjwdmn` |
| Partner demo | `me1t5agy2p7x9zkt8jnx7pmg2n9qe8d5c08t4nw2t250krx22ly2wjsulpmuh` |
| Judge Passport | `me1hfsw8l3zksycfnsh0kkngkt5crxtda80dn3yjgk6ez3cctff465qakraa7` |
| Judge pool (60–600 s loans, 120 s grace) | `me1j5sdk4s6vvz3f8jmnn7jzzrfmlndm4ydh5qtqrwhqyq7wk0jemtq4pzu6v` |
| Judge partner demo | `me17gu7l4md9h9jfche703vx6tarfj9am6r0v86xtlajeqs4jsm02qq8szw7t` |

Evidence: agent lines (v1.4.0) in `deployments/runs/testnet-judge-20261214T234614Z.md` (10 steps, all 8 txs checked on
chain by CHAIN); the other stories (v1.3.0) in `deployments/runs/testnet-judge-20261210T215011Z.md`. Every story played on the testnet, with each
transaction hash checked on chain. The v1.2.0 testnet contracts (codes 101–103) are retired and their pools paused;
their 2026-12-10 run record stays for history.
