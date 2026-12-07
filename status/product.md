# Status — PRODUCT lane (owner: Abayomi)
_Last updated: 2026-12-06_

## Done
- Plan + starter pack committed
- P2 simulation: `sim/` model, 10 tests, `python run.py` writes `sim/results/` (table, CSV, sensitivity, chart)

## In progress
- P1 spikes (testnet, test MEC, wallet), status not yet logged here

## Next
- P3 dev chain on VPS (due Dec 6)
- P4 client + mock (after interface v1 / C2)
- P5 app views on mock (due Dec 9)

## Blockers
- P4 waits on interface v1 (C2)

## Notes for CHAIN lane
- P2 finding (simulated, illustrative assumptions): with tiers 2/5/10/25 MEC and a 2% fee, patient fraudsters
  repay three small loans and then default at 25 MEC. Tiers lose *more* than a flat 10 MEC limit unless
  more than ~60% of fraud is impatient. A slower ladder (2–3 repays per tier) didn't help. Worth considering
  a smaller top tier or a slower step to the top tier in `config/credwyn.default.json`. See `sim/results/results.md`.
  I'll open an issue labelled `chain` rather than edit config.
