# Test runs (testnet)

The team's test wallets (config/test-wallets.json), run by `scripts/deploy/test-profiles.mjs` (scripted profiles) and
`scripts/deploy/test-users.mjs` (user-like visits; the Tier column holds what happened). Test activity, not real users.

| When | Profile | Result | Txs | Tier | Record |
|---|---|---|---|---|---|
| 2026-12-15 11:23 UTC | kyc1-lender | ✓ all as expected | 2 | - | [record](testnet-judge-20261215T112340Z.md) |
| 2026-12-15 11:23 UTC | no-id-lender | ✓ all as expected | 2 | - | [record](testnet-judge-20261215T112400Z.md) |
| 2026-12-15 11:24 UTC | climber | ✓ all as expected | 5 | 1 | [record](testnet-judge-20261215T112420Z.md) |
| 2026-12-15 11:46 UTC | late-payer | ✓ all as expected | 6 | open_default false, tier 0 | [record](testnet-judge-20261215T114638Z.md) |
| 2026-12-15 11:50 UTC | agent-owner | ✓ all as expected | 8 | 1 | [record](testnet-judge-20261215T115020Z.md) |
| 2026-12-15 11:52 UTC | user-like visit (seed 2) | ✓ no breaks | 4 | D tries to borrow before A gives it a line; A gives its bot D a line, cap 1 MEC; D borrows 0.76 MEC for 18 h on A's ME ID / B tries to borrow anyway | [record](testnet-users-20261215T115215Z.md) |
| 2026-12-15 11:54 UTC | user-like visit (seed 8) | ✓ no breaks | 2 | tier 0, limit 0 MEC (OpenLoanOrDefault) / A borrows; A repays before the due date | [record](testnet-users-20261215T115401Z.md) |
| 2026-12-15 18:46 UTC | user-like visit (seed 1319975224) | ✓ no breaks | 2 | D repays before the due date / B lends 0.05 MEC | [record](testnet-users-20261215T184655Z.md) |
| 2026-12-16 00:25 UTC | user-like visit (seed 735021280) | ✓ no breaks | 3 | A tries the partner app / A borrows; A repays before the due date | [record](testnet-users-20261216T002553Z.md) |
| 2026-12-16 10:16 UTC | user-like visit (seed 1485919024) | ✓ no breaks | 2 | A asks for more than the limit / B withdraws 2892931 shares (≈ 0.02999998 MEC) | [record](testnet-users-20261216T101613Z.md) |
| 2026-12-16 19:32 UTC | user-like visit (seed 1097564470) | ✓ no breaks | 2 | A borrows / B tries to borrow anyway | [record](testnet-users-20261216T193241Z.md) |
