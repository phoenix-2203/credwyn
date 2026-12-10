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

## Sensitivity: fraudsters who game the savings boost (P03)

ME Hub lets a fixed deposit be withdrawn early, so a deposit costs a fraudster only the interest given up. These fraudsters open one just big enough to max out the boost before they strike, and take it back after. The boost is never collateral, so every extra MEC it lends them is lost.

| Fraudsters who game it | Flat | Tiers | Tiers + boost | Extra loss from the boost | Boost capped at half the tier limit |
|---|---|---|---|---|---|
| 0% | 2.53% | 2.08% | 1.96% | -0.12% | 1.99% |
| 25% | 2.53% | 2.08% | 2.23% | 0.15% | 2.12% |
| 50% | 2.53% | 2.08% | 2.49% | 0.41% | 2.26% |
| 100% | 2.53% | 2.08% | 3.03% | 0.95% | 2.53% |
