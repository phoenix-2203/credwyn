# P2 simulation results

**Simulated with illustrative assumptions (`sim/assumptions.json`), not measured data.**
10,000 borrowers × 12 loan rounds × 20 runs. Tier limits 2, 4, 7, 10 MEC, fee 2%, boost 25% of a fixed deposit, flat limit 10 MEC. Every policy keeps the ME ID lock (a defaulter can't borrow again until they repay).

## Base case (mean, with 5th–95th percentile across runs)

| Policy | Net loss rate | Lender margin (fees − net loss) / lent | Total lent (MEC) | Lent to reliable borrowers (MEC) | Lost to fraud (MEC) |
|---|---|---|---|---|---|
| Flat limit | 2.49% (2.40%–2.60%) | -0.58% | 598,898 | 478,053 | 10,096 |
| Tiers | 2.07% (1.99%–2.16%) | -0.14% | 492,715 | 400,273 | 6,076 |
| Tiers + boost | 1.98% (1.90%–2.07%) | -0.05% | 525,146 | 430,210 | 6,139 |

## Sensitivity: share of fraudsters who default on their first loan

| Impatient share | Flat | Tiers | Tiers + boost |
|---|---|---|---|
| 0% | 2.53% | 2.86% | 2.74% |
| 25% | 2.53% | 2.47% | 2.36% |
| 50% | 2.53% | 2.08% | 1.99% |
| 75% | 2.53% | 1.68% | 1.61% |
| 100% | 2.53% | 1.26% | 1.21% |

## Sensitivity: flat limit (tier policies unchanged)

| Flat limit (MEC) | Flat | Tiers | Tiers + boost |
|---|---|---|---|
| 2 | 2.07% | 2.08% | 1.99% |
| 4 | 2.14% | 2.08% | 1.99% |
| 7 | 2.31% | 2.08% | 1.99% |
| 10 | 2.53% | 2.08% | 1.99% |

## Sensitivity: fraudsters who game the savings boost (P03)

ME Hub lets a fixed deposit be withdrawn early, so a deposit costs a fraudster only the interest given up. These fraudsters open one just big enough to max out the boost before they strike, and take it back after. The boost is never collateral, so every extra MEC it lends them is lost.

| Fraudsters who game it | Flat | Tiers | Tiers + boost (v1.2.0: from tier 1, half cap) | Extra loss from the boost | Old rule (from tier 0, cap = tier limit) |
|---|---|---|---|---|---|
| 0% | 2.53% | 2.08% | 1.99% | -0.09% | 1.96% |
| 25% | 2.53% | 2.08% | 2.11% | 0.03% | 2.23% |
| 50% | 2.53% | 2.08% | 2.22% | 0.14% | 2.49% |
| 100% | 2.53% | 2.08% | 2.46% | 0.37% | 3.03% |
