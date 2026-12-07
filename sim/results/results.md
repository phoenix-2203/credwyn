# P2 simulation results

**Simulated with illustrative assumptions (`sim/assumptions.json`), not measured data.**
10,000 borrowers × 12 loan rounds × 20 runs. Tier limits 2, 5, 10, 25 MEC, fee 2%, boost 25% of a fixed deposit, flat limit 10 MEC. Every policy keeps the ME ID lock (a defaulter can't borrow again until they repay).

## Base case (mean, with 5th–95th percentile across runs)

| Policy | Net loss rate | Lender margin (fees − net loss) / lent | Total lent (MEC) | Lent to reliable borrowers (MEC) | Lost to fraud (MEC) |
|---|---|---|---|---|---|
| Flat limit | 2.49% (2.40%–2.60%) | -0.58% | 598,898 | 478,053 | 10,096 |
| Tiers | 2.90% (2.77%–3.03%) | -0.99% | 663,831 | 537,845 | 13,682 |
| Tiers + boost | 2.79% (2.68%–2.93%) | -0.88% | 699,708 | 569,387 | 13,874 |

## Sensitivity: share of fraudsters who default on their first loan

| Impatient share | Flat | Tiers | Tiers + boost |
|---|---|---|---|
| 0% | 2.53% | 4.58% | 4.39% |
| 25% | 2.53% | 3.75% | 3.60% |
| 50% | 2.53% | 2.92% | 2.82% |
| 75% | 2.53% | 2.06% | 2.00% |
| 100% | 2.53% | 1.16% | 1.14% |

## Sensitivity: flat limit (tier policies unchanged)

| Flat limit (MEC) | Flat | Tiers | Tiers + boost |
|---|---|---|---|
| 2 | 2.07% | 2.92% | 2.82% |
| 5 | 2.19% | 2.92% | 2.82% |
| 10 | 2.53% | 2.92% | 2.82% |
| 25 | 3.86% | 2.92% | 2.82% |
