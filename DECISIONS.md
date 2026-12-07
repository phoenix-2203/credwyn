# Decisions (newest first)

- 2026-11-30 · Abayomi · Product name is **Credwyn** (Ladder dropped: registered trademarks in finance). Contract names `credwyn-*`.
- 2026-11-30 · Abayomi · Build: core + savings boost, partner-demo contract, judge mode + seeded history, simulation, community test users.
  Stretch: opt-in auto-repay via authz (needs reward-claim grant + capped SendAuthorization), MECircle as Passport writer.
  Dropped: MultiSend payouts, per-app pseudonyms, region scoring, Human Panel, admin per-loan overrides.
- 2026-11-30 · Abayomi · Contracts in CosmWasm (Rust) because only CosmWasm can query ME ID on chain. cosmwasm-std 1.5 (chain runs wasmvm 1.4.1).
- 2026-11-30 · Abayomi · Use CosmJS, not meta-earth-js-sdk (unpublished from npm 12 Feb 2026).

## Open spikes
- C1: DID query from a contract — exact JSON response shape? (CHAIN)
- C1: Does `Query/Did` resolve an EVM sub-account address? (CHAIN, spike 2)
- C1: Fixed-deposit query from a contract (CHAIN, spike 4)
- C10: authz from a contract (CHAIN, spike 5, stretch)
- P1: Testnet status + bulk test MEC (PRODUCT, spike 0)
- P1: ME browser extension signing vs Keplr fallback (PRODUCT, spike 3)
