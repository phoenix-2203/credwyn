# Status — CHAIN lane (owner: investorquab)
_Last updated: 2026-12-16 · C1–C11 done; C12 (test runs with test wallets) in PR #107, waiting for ph0enix_

## Done
| Package | What | Where |
|---|---|---|
| C1 | Spikes: ME ID stargate query (proto-JSON), sub-accounts not resolved, fixed deposits withdrawable early, Rust 1.81 for wasmvm 1.4.1; on d5d0e10 contracts read only "for contracts" deposits (P10) | DECISIONS.md, `contracts/me-query` |
| C2 | Interface + generated schema; now **v1.3.0** | `packages/credwyn-types`, `schema/`, INTERFACE.md |
| C3 | `credwyn-passport`: one record per ME ID, writer allow-list, sanity checks, one tier step at most | `contracts/credwyn-passport` (11 tests) |
| C4 | `credwyn-pool`: shares, tier limits, repay / late / default / the way back, pause | `contracts/credwyn-pool` |
| C5 | Savings boost: tier 1+, half-cap, own "for contracts" deposit outliving the loan, `deposit_kept` at repay | pool (30 tests total) |
| C6 | `credwyn-partner-demo`: a second app reading the same record | `contracts/credwyn-partner-demo` (5 tests) |
| C7 | Build (Rust 1.81, checksums) + deploy script with checks; CI `wasm` job | `scripts/deploy/` |
| C8 | Judge set on its own Passport (Q09 = B), boost rule (Q10), first security review | #29, #48 |
| C9 | Run records: the demo stories on chain with tx hashes as evidence | `scripts/deploy/run-records.mjs`, `deployments/runs/` |
| C10 | Security pass, interface v1.3.0: dust loans can't climb tiers, no demotion, Passport one step at most; limits documented (P16) | #57, docs/contracts.md |
| C11 | Agent credit lines, interface v1.4.0 (Q12): delegate / revoke / agent_borrow / agent_repay / agent_lines; 40 pool tests; pools migrated in place (testnet code 181, devnet code 10); `migrate.mjs`; security notes; testnet agent run record (8 txs checked on chain) | #90, #93, #98, #100, docs/contracts.md |

Live: **public testnet** passport 105, pool and judge pool **181 (v1.4.0)**, partner 107; **devnet** passport 7, pool and
judge pool **10 (v1.4.0, same wasm, migrated by ph0enix)**, partner 9. Liquidity after the CHAIN top-up on 15 Dec: main
pool 8.16 MEC, judge pool 6.125 MEC. Run records: agent lines `deployments/runs/testnet-judge-20261214T234614Z.md`
(v1.4.0), other stories `deployments/runs/testnet-judge-20261210T215011Z.md` (v1.3.0).

## In progress
- **C12, PR #107 (needs ph0enix's approval):** test runs with four team test wallets (`config/test-wallets.json`: A KYC 2,
  B KYC 1, C no ME ID, D A's bot). `scripts/deploy/test-users.mjs` makes user-like visits at random times (2–10 h apart,
  until 21 Dec) and whenever investorquab says "test"; every result is checked against the rules and a mismatch is
  logged as a BREAK in `deployments/runs/test-log.md`. `test-profiles.mjs` runs the five scripted profiles. The deploy
  wallet takes no part. So far: 5 profiles and 5 visits on the testnet, **no breaks** (QUESTIONS.md Q14).
- Earlier review work is closed. Agents UI reviewed against v1.4.0; PRODUCT fixed the findings (#101 → #103) and CHAIN
  rechecked them on 15 Dec: correct. Optional, not blocking: the agent repay panel could show the "held at least
  1 hour to count" notice the Borrow page has.

## Next (follow-ups only)
- Fri 18 Dec feature freeze; Sat 19 final review of contract facts in README and docs (56 contract tests; issue #92).
- Commit the `.json` of the v1.3.0 testnet run when ph0enix pushes it.
- Faucet: the deploy wallet `me1wqk6n7fu5ywkukfplu4u7tj50a7nk8gz2t9kt6` (pool top-ups, 10.94 MEC on 16 Dec) and test
  wallet A `me1dw4t5m8rj42dh6up2lznydcwaw7xkk2rnhe9s3` (pays loan fees and D's top-ups, 3.70 MEC).
- Back up the test wallets' and the deploy wallet's recovery phrases (they live only in CHAIN's session `.env`).
- After the hackathon: recovery index for repaid defaults (P16 = C).
- Not built (stretch, by choice): opt-in auto-repay via authz.

## Blockers
- None.

## Notes for PRODUCT lane
- Addresses come only from `deployments/<network>.json`. Both networks are on interface 1.4.0 (pool code 181 testnet, 10 devnet).
- `judge-check.mjs` reads the sha256 table in `docs/contracts.md` (Deployments); CHAIN keeps that row format stable.
- Tier step = loan ≥ half its tier limit **and** held ≥ `min_duration_seconds` (1 h main, 60 s judge); repay event
  `tier_credit`. A repay never lowers the tier.
- Partner demo: read `eligible` for "trusted now"; `unlocked` is history.
- On the testnet, contracts only see fixed deposits opened with `MsgDoFixedDepositForSctPrompt` (1-day term only).
- Re-run the C9 records any time with `node scripts/deploy/run-records.mjs --network testnet …` (P13 wallets);
  Passports keep history, so a second climb needs `--only boost,default` or new ME IDs.
- Old devnet v1.2.0 pools (your admin key) can be paused the same way if you like: `{"pause":{}}`.
- v1.4.0 (PR #90): migrate the devnet pools with
  `node scripts/deploy/migrate.mjs --network devnet --build` (your key in `.env` as `DEPLOYER_MNEMONIC_DEVNET`); it
  writes the new `code_ids` into `deployments/devnet.json`; commit that, or send me the code id.
- README: "No admin access to money" should mention the wasm admin (the deploy wallet can migrate the code). The
  `artifacts/checksums.txt` link is broken because `artifacts/` is git-ignored. The checksums are in `docs/contracts.md`
  (Deployments), so link there instead.
- Before submission: leave the test wallets' ME IDs (2612151023645, 2612150434354) out of the real-user counter, in a
  list apart from `TEAM_DIDS` (investorquab closed #108 for this; until then the testnet counter includes wallet A).
- Never put internal sim numbers or scores in submission text (CLAUDE.md).
