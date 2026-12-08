# client/ — how the app talks to Credwyn

Built against **interface v1.0.0** (PR #8, not merged yet). Regenerate when `schema/` changes.

- `src/generated/`: types and query/execute clients generated from `schema/*.json` by `node codegen.mjs`
  (`@cosmwasm/ts-codegen`). Never edit by hand.
- `src/types.ts`: re-exports the generated types under app-friendly names, plus the v1 error codes and
  `errorCodeFrom()`, which finds the first known code in a wrapped chain error.
- `src/client.ts`: `CredwynClient`, the one interface the app uses, plus `CredwynError`.
- `src/mock.ts`: `MockClient`, an in-memory stand-in for the three contracts and the ME Hub queries they use,
  with demo wallets (good history, a second wallet with the same ME ID, an open default, no ME ID, low KYC, a
  lender) and `advanceTime()` to make loans due, late or defaultable. It follows `INTERFACE.md` v1 and
  `config/credwyn.default.json`. It's a demo and test double; the contracts are the source of truth.
- `src/units.ts`: MEC/umec formatting and parsing (1 MEC = 10^8 umec), all in BigInt.

Next (P4 second half, after contracts are deployed): `RealClient` implements `CredwynClient` with the generated
clients plus the signer and account parser proven in `spikes/wallet/`. The app picks one with
`NEXT_PUBLIC_CREDWYN_CLIENT=mock|real`.

```bash
npm install
npm test           # 12 tests: limits, boost, one loan per ME ID, tier moves, default + clear, history, lenders, partner
npm run typecheck
node codegen.mjs   # regenerate src/generated/ from ../schema (or SCHEMA_DIR=…)
```

Mock-only choices (the contracts don't need to match these):
- Demo ME IDs, balances, fixed deposits and seeded loan history.
- Pool settings come from `config/credwyn.default.json` (the main pool, not the judge pool).
- `fixedDeposits(address)` lists a wallet's deposits; on chain the app will look deposits up by id.
