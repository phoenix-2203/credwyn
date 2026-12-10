# Decisions (newest first)

- 2026-12-10 · Abayomi · **Spike P03 (sim): the savings boost is free to game.** Withdrawable deposits cost a fraudster
  only forgone interest, so they can max the boost before a strike. Simulated (illustrative): tiers + boost beats tiers
  alone only while almost no fraudster games it. Led to Q10 (boost from tier 1, half cap). Internal numbers.
- 2026-12-10 · investorquab · **Savings boost from tier 1, capped at half the base limit (QUESTIONS.md Q10).** A withdrawable
  deposit costs a fraudster little, so a fresh ME ID can't use the boost (`BoostLocked`) and it adds at most half the tier
  limit. Interface v1.2.0 (additive).
- 2026-12-10 · investorquab · **Judge set on its own Passport (Q09 = B, chosen by Abayomi 2026-12-09).** The deploy script
  instantiates judge Passport + judge pool + judge partner demo; `deployments/<network>.json` lists `judge_passport` and
  `judge_partner_demo` (v1.2.0). Each pool is the only writer of its Passport.
- 2026-12-08 · investorquab · **Public testnet runs me-hub v2.0.20, not 1e9eff8 (QUESTIONS.md P10).** Checked live:
  `mechain_400-1`, RPC `https://beta-hub-26657.explorer-testnet.me`, REST `https://beta-hub-1317.explorer-testnet.me`,
  wasmd 0.43.0, wasmvm 1.4.1, anyone may upload code, node min gas price 0.02umec. Contracts there can only query
  fixed deposits opened with `MsgDoFixedDepositForSctPrompt`; the pool tries that path, then the old one.
- 2026-12-08 · investorquab · **C8 security pass:** first deposit locks 1 000 shares (share inflation); repay can't be
  blocked by the boost re-check; durations capped at 10 years. Trust assumptions listed in `docs/contracts.md`.
- 2026-12-08 · investorquab · **No deposits into a pool worth nothing (QUESTIONS.md Q05).** If shares exist and every umec lent
  has defaulted, `deposit` fails with `InvalidFunds` until a defaulter repays. Same error code, so no interface version bump.
- 2026-12-08 · investorquab · **Devnet: reset now; Abayomi deploys there (QUESTIONS.md P08).** CHAIN commits the
  `deployments/devnet.json` he sends.
- 2026-12-08 · investorquab · **Tier limits 2 / 4 / 7 / 10 MEC (QUESTIONS.md Q02, issue #5).** Lowered the top tier from 25 MEC.
  On the P2 simulation it was the only tested set whose simulated loss stayed below the 2% fee. Simulated, internal only.
- 2026-12-08 · investorquab · **Judge mode = a second pool on the same Passport (QUESTIONS.md Q04).** Same pool code with
  judge-mode durations (60 s – 600 s, 120 s grace), listed as `judge_pool` in `deployments/<network>.json`.
- 2026-12-07 · investorquab · **Savings boost stays, as a signal (QUESTIONS.md Q01).** Fixed deposits can be withdrawn early, so the
  boost is not collateral. C5 caps the boost at the borrower's base limit and re-checks the deposit at repay; submission text
  calls it a signal of commitment, never security.
- 2026-12-07 · investorquab · **Questions and problems go in `QUESTIONS.md`**, answered or not, so the team can review them and
  add answers. Decisions that come out of them are also logged here.

- 2026-12-07 · investorquab · **Spike C1-4 (fixed deposits): the savings boost is a signal, not collateral.** In me-hub @ 1e9eff8
  (`x/wstaking/keeper/msg_server_fixed_deposit.go`) a depositor can withdraw a fixed deposit **before** `end_time`: the
  principal comes back and only the interest is forfeited. So a borrower can take a boosted loan and then empty the deposit.
  Also: `Query/FixedDeposit` looks a deposit up by `id` only and ignores `address`, so the pool must check
  `account == borrower` itself (`DepositNotOwned`). Not-found is `codespace: staking, code: 1115`. Opening a deposit needs a
  KYC record. **Open question for both lanes** (affects C5 and the sim's "deposit stays locked" assumption): keep a small,
  capped boost and say plainly it's a signal, or drop it. Proposal: keep it, cap the boost at the borrower's base limit,
  and re-check the deposit at repay so a withdrawn deposit is visible in the Passport events.
- 2026-12-07 · investorquab · **Spike C1-2 (sub-accounts): `Query/Did` does not resolve sub-accounts.** `GetDID` reads only the
  address→DID map; sub-accounts live in a separate map (`GetSubAccountDidMap`) that `Query/Did` never reads. A sub-account
  address gets the same error as an address with no ME ID. Each ME ID has one main address, so "one loan per person"
  equals "one loan per ME ID main address". A second wallet without its own ME ID is refused with `NoMeId`; getting a
  second ME ID needs a second KYC. Couldn't bind a sub-account on the devnet (needs a KYC credential), so this is from
  source plus the not-found case on chain.
- 2026-12-07 · investorquab · **Spike C1-1 (ME ID query from a contract): works; response is JSON.** Tested on a local devnet
  (image `credwyn-devnet:1e9eff8`) with `contracts/spike-me-query`. The request is protobuf (`QueryDid{address}` = field 1
  string). The response is proto-JSON with the **original proto field names** and defaults included:
  `{"info":{"did":"0000000000001","address":"me1…","pubkey":"{…}","status":"DID_STATUS_ACTIVE","regionId":"","kycLevel":"KYC_LEVEL_TWO","sub_account":""}}`.
  Note the mixed case (`kycLevel`, `regionId` vs `sub_account`) and enums as strings. No ME ID → query error
  `codespace: did, code: 111`, which the contracts map to `NoMeId`. By the same encoding, `FixedDeposit` should come back as
  `{"FixedDeposit":{"id":"1","account":…,"principal":{"denom","amount"},…,"start_time":"<RFC3339>","end_time":"<RFC3339>",…}}`
  (u64 as strings, timestamps as RFC3339 strings): not yet seen on chain, see the next entry.
- 2026-12-07 · investorquab · **Contracts build with Rust 1.81.** wasmvm 1.4.1 rejects wasm from Rust 1.82+ (reference-types /
  bulk-memory). A 1.81 build stored and ran fine on the devnet. The workspace sets `rust-version = "1.81"`; refresh the lock
  with `CARGO_RESOLVER_INCOMPATIBLE_RUST_VERSIONS=fallback cargo update` so dependencies stay 1.81-compatible.
- 2026-12-07 · investorquab · **Devnet can't issue KYC yet (affects P3/P8).** `kyc approve` fails with
  `set reward failed: experience region not exist`: the KYC reward needs an `experience_region` region and validator, which
  the image's genesis doesn't create (me-hub's `scripts/setup_experience_region_node.sh` adds one via a second gentx).
  Without it we can't create KYC'd test ME IDs, open fixed deposits or bind sub-accounts. Genesis already has two KYC-level-2
  ME IDs (`0000000000001` = `global_dao`, `0000000000002`). `did create-did` (no KYC) still works for `KycTooLow` tests.

- 2026-11-30 · Abayomi · Product name is **Credwyn** (Ladder dropped: registered trademarks in finance). Contract names `credwyn-*`.
- 2026-11-30 · Abayomi · Build: core + savings boost, partner-demo contract, judge mode + seeded history, simulation, community test users.
  Stretch: opt-in auto-repay via authz (needs reward-claim grant + capped SendAuthorization), MECircle as Passport writer.
  Dropped: MultiSend payouts, per-app pseudonyms, region scoring, Human Panel, admin per-loan overrides.
- 2026-11-30 · Abayomi · Contracts in CosmWasm (Rust) because only CosmWasm can query ME ID on chain. cosmwasm-std 1.5 (chain runs wasmvm 1.4.1).
- 2026-11-30 · Abayomi · Use CosmJS, not meta-earth-js-sdk (unpublished from npm 12 Feb 2026).

## Open spikes
- C1: Fixed-deposit response seen on chain (CHAIN, needs a devnet that can issue KYC)
- C10: authz from a contract (CHAIN, spike 5, stretch)
- P1: Testnet status + bulk test MEC (PRODUCT, spike 0)
- P1: ME browser extension signing vs Keplr fallback (PRODUCT, spike 3)
