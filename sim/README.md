# sim/ — lender-protection simulation (P2)

Compares how much lenders lose under three policies, on the same synthetic borrowers:

| Policy | Limit |
|---|---|
| `flat` | Everyone gets `flat_limit_umec` (default 10 MEC) |
| `tiers` | Starts at tier 0; +1 tier per on-time repay; late = same tier; default = locked until repaid, then tier 0 |
| `tiers_boost` | Tiers + `boost_bps` of a fixed deposit (assumed to stay locked past each due date) |

All three keep Credwyn's ME ID lock: a defaulter can't borrow again until they repay.

## Run

```bash
pip install -r requirements.txt
python -m pytest -q        # tests (CI runs these)
python run.py              # writes results/ (≈2 s)
python run.py --quick      # 3 runs only
```

Outputs in `results/`: `results.md` (tables), `summary.csv` (mean, p5, p95 per metric),
`sensitivity.json`, `loss_rate.png`.

## Inputs

- `../config/credwyn.default.json` — tier limits, fee, boost rate. CHAIN owns it; the sim only reads it.
- `assumptions.json` — borrower mix and behaviour. PRODUCT owns it. **These numbers are
  illustrative, not measured.** Any figure from this sim must be labelled as simulated.

Borrower types: *reliable* (mostly on time), *shaky* (more late repayments and defaults), and *fraud*.
Fraud repays on time while its limit can still grow, then takes the full limit and never repays.
"Impatient" fraud strikes on its first loan.

`repays_per_tier` (in code, default 1 to match the config rule) lets you test a slower ladder.

## What it shows (base assumptions)

- Tiers and the boost lend **more** to reliable borrowers than a 10 MEC flat limit.
- Tiers only **lose less** than a flat limit when most fraud is impatient (crossover ≈ 60%),
  or when compared with a flat limit as large as the top tier (25 MEC).
- Patient fraud is the weak spot: three small on-time loans unlock a 25 MEC default.
  A slower ladder (2–3 repays per tier) didn't fix this in testing; it mainly cut lending to good borrowers.
- At a 2% fee and 10% fraud, lenders' margin is negative under every policy.
