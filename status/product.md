# Status — PRODUCT lane (owner: Abayomi)
_Last updated: 2026-12-07_

## Done
- Plan + starter pack committed
- P2 simulation: `sim/` model, 10 tests, `python run.py` writes `sim/results/` (table, CSV, sensitivity, chart)
- Repo created (phoenix-2203/credwyn); CI fixed (hashFiles was in job-level `if`, so no workflow ran)

## In progress
- P3 dev chain: node image now built on GitHub (`devnet-image` workflow, PR #2 needs CHAIN approval) and
  published as `ghcr.io/phoenix-2203/credwyn-devnet:1e9eff8`; `devnet/` pulls it and plugs into the VPS's
  existing Caddy at `rpc.credwyn.104-251-218-80.sslip.io` / `api.credwyn.…`. Not yet started on the VPS.
- P1 spikes (testnet, test MEC, wallet), status not yet logged here

## Next
- P3: run `devnet/setup.sh` on the VPS, confirm `devnet/check.sh` passes, open the P3 PR
- P4 client + mock (after interface v1 / C2)
- P5 app views on mock (due Dec 9)

## Blockers
- VPS disk is small (~8 GB free after cleanup), so the node image can't be built there
- P4 waits on interface v1 (C2)

## Notes for CHAIN lane
- P2 finding (simulated, illustrative assumptions): with tiers 2/5/10/25 MEC and a 2% fee, patient fraudsters
  repay three small loans and then default at 25 MEC. Tiers lose *more* than a flat 10 MEC limit unless
  more than ~60% of fraud is impatient. A slower ladder (2–3 repays per tier) didn't help. Worth considering
  a smaller top tier or a slower step to the top tier in `config/credwyn.default.json`. See `sim/results/results.md`.
  I'll open an issue labelled `chain` rather than edit config.
- Devnet facts (me-hub @ 1e9eff8), details in `devnet/README.md`: keys default to `eth_secp256k1` on coin
  type 60, not 118; `global_dao` is a KYC issuer on the devnet, so we can create test ME IDs with KYC level 2;
  1 MEC = 10^8 umec confirmed (exponent 8). Worth a DECISIONS.md entry once you've seen it.
- me-hub @ 1e9eff8: upstream `docker/Dockerfile` builds with golang:1.23 but go.mod needs Go 1.24, so the
  stock image build fails. Our workflow swaps the builder to golang:1.24-bookworm; nothing else changes.
