# P2 simulation results

**Simulated with illustrative assumptions (`sim/assumptions.json`), not measured data.**
10,000 borrowers × 12 loan rounds × 20 runs. Tier limits 2, 4, 7, 10 MEC, fee 2%, boost 25% of a fixed deposit, flat limit 10 MEC. Every policy keeps the ME ID lock (a defaulter can't borrow again until they repay).

## Base case (mean, with 5th–95th percentile across runs)

| Policy | Net loss rate | Lender margin (fees − net loss) / lent | Total lent (MEC) | Lent to reliable borrowers (MEC) | Lost to fraud (MEC) |
|---|---|---|---|---|---|
| Flat limit | 2.49% (2.40%–2.60%) | -0.58% | 598,898 | 478,053 | 10,096 |
| Tiers | 2.08% (2.00%–2.16%) | -0.15% | 488,880 | 397,199 | 6,076 |
| Tiers + boost | 1.99% (1.91%–2.07%) | -0.06% | 521,449 | 427,264 | 6,139 |

## Sensitivity: share of fraudsters who default on their first loan

| Impatient share | Flat | Tiers | Tiers + boost |
|---|---|---|---|
| 0% | 2.53% | 2.88% | 2.75% |
| 25% | 2.53% | 2.48% | 2.37% |
| 50% | 2.53% | 2.09% | 2.00% |
| 75% | 2.53% | 1.69% | 1.61% |
| 100% | 2.53% | 1.27% | 1.22% |

## Sensitivity: flat limit (tier policies unchanged)

| Flat limit (MEC) | Flat | Tiers | Tiers + boost |
|---|---|---|---|
| 2 | 2.07% | 2.09% | 2.00% |
| 4 | 2.14% | 2.09% | 2.00% |
| 7 | 2.31% | 2.09% | 2.00% |
| 10 | 2.53% | 2.09% | 2.00% |

## Sensitivity: fraudsters who game the savings boost (P03)

ME Hub lets a fixed deposit be withdrawn early, so a deposit costs a fraudster only the interest given up. These fraudsters open one just big enough to max out the boost before they strike, and take it back after. The boost is never collateral, so every extra MEC it lends them is lost.

| Fraudsters who game it | Flat | Tiers | Tiers + boost (v1.2.0: from tier 1, half cap) | Extra loss from the boost | Old rule (from tier 0, cap = tier limit) |
|---|---|---|---|---|---|
| 0% | 2.53% | 2.09% | 2.00% | -0.09% | 1.96% |
| 25% | 2.53% | 2.09% | 2.12% | 0.03% | 2.23% |
| 50% | 2.53% | 2.09% | 2.23% | 0.14% | 2.50% |
| 100% | 2.53% | 2.09% | 2.47% | 0.38% | 3.04% |
