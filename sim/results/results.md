# P2 simulation results

**Simulated with illustrative assumptions (`sim/assumptions.json`), not measured data.**
10,000 borrowers × 12 loan rounds × 20 runs. Tier limits 2, 4, 7, 10 MEC, fee 2%, boost 25% of a fixed deposit, flat limit 10 MEC. Every policy keeps the ME ID lock (a defaulter can't borrow again until they repay).

## Base case (mean, with 5th–95th percentile across runs)

| Policy | Net loss rate | Lender margin (fees − net loss) / lent | Total lent (MEC) | Lent to reliable borrowers (MEC) | Lost to fraud (MEC) |
|---|---|---|---|---|---|
| Flat limit | 2.49% (2.40%–2.60%) | -0.58% | 598,898 | 478,053 | 10,096 |
| Tiers | 2.07% (1.99%–2.16%) | -0.14% | 492,715 | 400,273 | 6,076 |
| Tiers + boost | 1.94% (1.87%–2.03%) | -0.01% | 541,010 | 444,315 | 6,191 |

## Sensitivity: share of fraudsters who default on their first loan

| Impatient share | Flat | Tiers | Tiers + boost |
|---|---|---|---|
| 0% | 2.53% | 2.86% | 2.68% |
| 25% | 2.53% | 2.47% | 2.31% |
| 50% | 2.53% | 2.08% | 1.96% |
| 75% | 2.53% | 1.68% | 1.58% |
| 100% | 2.53% | 1.26% | 1.20% |

## Sensitivity: flat limit (tier policies unchanged)

| Flat limit (MEC) | Flat | Tiers | Tiers + boost |
|---|---|---|---|
| 2 | 2.07% | 2.08% | 1.96% |
| 4 | 2.14% | 2.08% | 1.96% |
| 7 | 2.31% | 2.08% | 1.96% |
| 10 | 2.53% | 2.08% | 1.96% |
