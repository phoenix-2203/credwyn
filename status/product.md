# Status — PRODUCT lane (owner: Abayomi)
_Last updated: 2026-12-09_

## Done
- Plan + starter pack committed
- P2 simulation: `sim/` model, 10 tests, `python run.py` writes `sim/results/` (table, CSV, sensitivity, chart)
- Repo created (phoenix-2203/credwyn); CI fixed (hashFiles was in job-level `if`, so no workflow ran)
- P3 devnet live: https://rpc.credwyn.104-251-218-80.sslip.io (merged, PR #3)
- P1 spike 3 (wallet signing): CosmJS signs for both plain secp256k1 and eth_secp256k1 accounts on the
  devnet; results in `client/spikes/wallet/README.md`
- P4 (mock half, merged PR #11): `client/` built from interface v1 schema (PR #8's branch) with ts-codegen;
  `CredwynClient`, `MockClient` following INTERFACE.md v1, 11 tests
- P5 (merged): `app/` Next.js app on the mock: Passport, Borrow, Lend, wallet switcher, demo clock
- P6 (mock part): landing page and `/judge` guided steps + public passport table
- Mock caps the boost at the base limit, matching C5 / interface v1.1 (PR #18)

- Partner stack (#8 → #19, interface v1.1 + all contracts + deploy scripts) approved and merged
- Mock, landing page and sim follow the merged config (tiers 2/4/7/10, 1-hour minimum loan, capped boost)
- Issue #21 fixed (sim test reads the config)
- QUESTIONS.md answered (Abayomi): Q03 both stories, Q06 button + keeper, Q07 passport mark, Q08 Trusted member badge
- Q03/Q06/Q08 done in the app on the mock: Efe's new wallet (no ME ID) refused, overdue list in Lend, badge wording

- Devnet reset onto me-hub d5d0e10 (matches the testnet); KYC + both deposit kinds tested
- Devnet deploy done from this session (P08); `deployments/devnet.json` handed to CHAIN to commit (#28)
- P7: `RealClient` + app real mode (Keplr / test wallet), tested in the browser on the devnet
- P8 started: `scripts/seed/seed.mjs wallet` (funded, KYC'd test borrower with an SCT-prompt deposit)
- P05 answered on chain: fixed deposit id 0 works as a boost; nanosecond timestamps parse

- P8 (PR #35): `seed.mjs story` seeds 7 demo people on devnet (Ada tier 2, Funmi lender, Bayo new, Chika and Efe
  borrowed for late/default, Efe2 no ME ID, Dami KYC 1); one step per run
- Q06 keeper (PR #35): `scripts/seed/keeper.mjs`, tested on devnet
- Q07 (PR #36): passport stamps show whether the savings deposit was kept, real + mock
- P10 drafts (PR #37): description, how Credwyn uses ME, video script

## In progress
- P1 spike 0 (public testnet status) not checked yet; Meta Earth Wallet extension API unknown
- Issue #10 fix (PR open): devnet bootstraps an experience region + deposit terms; tested on a fresh chain
  (KYC approve, fixed deposit, restarts). Live once the VPS devnet is reset (`devnet/README.md`).

## Next
- Story: run `node scripts/seed/seed.mjs story` after 18:14 UTC Dec 9 (Chika repays late) and Dec 10 (Efe defaults)
- Keeper cron on the VPS (needs KEEPER_MNEMONIC in the VPS `.env`)
- P3 sensitivity (early deposit withdrawal) and P07 fee floor in the real client
- Reset the VPS devnet to pick up the #10 fix (tell CHAIN first: addresses change)
- P6 on chain: explorer links + seeded testnet ME IDs in judge mode (after P8)
- P7: judge mode on chain (after CHAIN's Q09 deploy change: judge_passport + judge_partner_demo)
- P8: seed the demo story (several ME IDs, on-time/late/default history) on devnet, then testnet
- P9 real users + quotes; P10: fill placeholders, record video, testnet run records

## Blockers
- Testnet MEC: faucet 2 MEC/address/day; asked the organisers for more (pending)

## Notes for CHAIN lane
- P2 finding (simulated, illustrative assumptions): with tiers 2/5/10/25 MEC and a 2% fee, patient fraudsters
  repay three small loans and then default at 25 MEC. Tiers lose *more* than a flat 10 MEC limit unless
  more than ~60% of fraud is impatient. A slower ladder (2–3 repays per tier) didn't help. Worth considering
  a smaller top tier or a slower step to the top tier in `config/credwyn.default.json`. See `sim/results/results.md`.
  Raised as issue #5 (label `chain`).
- Devnet facts (me-hub @ 1e9eff8), details in `devnet/README.md`: keys default to `eth_secp256k1` on coin
  type 60, not 118; `global_dao` is a KYC issuer on the devnet, so we can create test ME IDs with KYC level 2;
  1 MEC = 10^8 umec confirmed (exponent 8). Worth a DECISIONS.md entry once you've seen it.
- me-hub @ 1e9eff8: upstream `docker/Dockerfile` builds with golang:1.23 but go.mod needs Go 1.24, so the
  stock image build fails. Our workflow swaps the builder to golang:1.24-bookworm; nothing else changes.
- Wallet spike: ME ID lookup "not found" comes back as HTTP 500 with did code 111. ME's own SDK binds the
  ETH-derived address as an ME ID *sub-account* of the Cosmos-derived one, so please check in C1 whether
  `/metaearth.did.Query/Did` resolves a sub-account address to the same ME ID.
- Issue #10: fixed in `devnet/image/` (experience region via `create-experience-node` signed by global_dao,
  fixed-deposit terms 1/7/30/90 days for me_earth). Once the VPS devnet is reset, `kyc approve` and
  `deposit-fixed` work there. The reset wipes devnet state, so redeploy afterwards.
