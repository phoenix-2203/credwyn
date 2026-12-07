# Status — PRODUCT lane (owner: Abayomi)
_Last updated: 2026-12-08 (night)_

## Done
- Plan + starter pack committed
- P2 simulation: `sim/` model, 10 tests, `python run.py` writes `sim/results/` (table, CSV, sensitivity, chart)
- Repo created (phoenix-2203/credwyn); CI fixed (hashFiles was in job-level `if`, so no workflow ran)
- P3 devnet live: https://rpc.credwyn.104-251-218-80.sslip.io (merged, PR #3)
- P1 spike 3 (wallet signing): CosmJS signs for both plain secp256k1 and eth_secp256k1 accounts on the
  devnet; results in `client/spikes/wallet/README.md`
- P4 (mock half, merged PR #11): `client/` built from interface v1 schema (PR #8's branch) with ts-codegen;
  `CredwynClient`, `MockClient` following INTERFACE.md v1, 11 tests
- P5 (PR open): `app/` Next.js app on the mock: Passport, Borrow, Lend, wallet switcher, demo clock

## In progress
- P1 spike 0 (public testnet status) not checked yet; Meta Earth Wallet extension API unknown
- Issue #10 (devnet can't approve KYC: no experience_region in genesis), my lane

## Next
- Fix issue #10 in the devnet image so KYC'd test ME IDs and fixed deposits work (unblocks P8)
- P6 landing page + judge mode (due Dec 11)
- P7 real client once contracts are deployed (C7)

## Blockers
- Interface v1 (PR #8) waits for my approval; client/ is already generated from it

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
