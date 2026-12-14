# Status — CHAIN lane (owner: investorquab)
_Last updated: 2026-12-15 · C1–C11 done; **agent credit lines live on the testnet (v1.4.0)**; follow-ups below_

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
| C11 | Agent credit lines, interface v1.4.0 (Q12): delegate / revoke / agent_borrow / agent_repay / agent_lines; 40 pool tests; testnet pools migrated in place to code 181; `migrate.mjs`; security notes | #90, #93, docs/contracts.md |

Live: **public testnet** passport 105, pool and judge pool **181 (v1.4.0, migrated in place 2026-12-15)**, partner 107
(`deployments/testnet.json`). Liquidity after the CHAIN top-up on 15 Dec: main pool 8.16 MEC, judge pool 6.125 MEC.
**Devnet** codes 7–9, still v1.3.0, until ph0enix migrates it (`deployments/devnet.json`). Testnet run record v1.3.0:
`deployments/runs/testnet-judge-20261210T215011Z.md`. Agent story passed on a migrated local devnet.

## In progress
- Testnet agent run record: needs a KYC-2 testnet ME ID wallet (P13, ph0enix's) as `RUN_BORROWER_MNEMONIC_TESTNET`:
  `node scripts/deploy/run-records.mjs --network testnet --only agent`.
- Devnet migration to v1.4.0 (ph0enix's key): `node scripts/deploy/migrate.mjs --network devnet --build`.

## Next (follow-ups only)
- Thu 17 Dec: review the app against v1.4.0 (Agents UI, agent loans in the ledger, `NoAgentLine` / `TooManyAgentLines`
  messages, judge check on code 181).
- Fri 18 Dec feature freeze; Sat 19 final review of contract facts in README and docs (56 contract tests; issue #92).
- Commit the `.json` of the v1.3.0 testnet run when ph0enix pushes it.
- Keep the testnet deploy wallet `me1wqk6n7fu5ywkukfplu4u7tj50a7nk8gz2t9kt6` topped up from the faucet for demo top-ups.
- After the hackathon: recovery index for repaid defaults (P16 = C).
- Not built (stretch, by choice): opt-in auto-repay via authz.

## Blockers
- None.

## Notes for PRODUCT lane
- Addresses come only from `deployments/<network>.json`. Testnet is on interface 1.4.0 (pool code 181); devnet on 1.3.0 until migrated.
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
- Never put internal sim numbers or scores in submission text (CLAUDE.md).
