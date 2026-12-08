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

## What it shows (base assumptions, tiers 2/4/7/10 MEC)

Simulated with illustrative assumptions; internal only, never quoted as data.

- Tiers lose less than a flat 10 MEC limit (net loss about 2.1% vs 2.5% of the amount lent), and tiers + a
  capped savings boost slightly less again (about 1.9%).
- The flat limit lends more in total. Tiers start small, so the first rounds lend less; the boost wins much of
  that back for borrowers with savings.
- Tiers lose less once at least about a quarter of fraudsters default on their first loan. If every fraudster
  is patient, they still lose slightly more than a flat limit, because three small loans unlock the top tier.
- At a 2% fee and 10% fraud, lenders roughly break even under the tier policies.

History: with the first tier proposal (2/5/10/25 MEC), tiers lost *more* than a flat limit unless more than ~60%
of fraud was impatient (issue #5). That led to the 2/4/7/10 config (QUESTIONS.md Q02).
