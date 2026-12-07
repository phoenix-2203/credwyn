# client/ — how the app talks to Credwyn

- `src/types.ts`: contract types, hand-written from `INTERFACE.md` **v0 (draft)**. After interface v1 (C2),
  these get replaced by types generated from `schema/`.
- `src/client.ts`: `CredwynClient`, the one interface the app uses, plus `CredwynError` with the stable error
  names from `INTERFACE.md`.
- `src/mock.ts`: `MockClient`, an in-memory stand-in for the three contracts and the ME Hub queries they use,
  with demo wallets (good history, second wallet with the same ME ID, open default, no ME ID, low KYC, lender) and
  `advanceTime()` to make loans due, late or defaultable. It follows the rules in `INTERFACE.md` and
  `config/credwyn.default.json`. It's a demo and test double; the contracts are the source of truth.
- `src/units.ts`: MEC/umec formatting and parsing (1 MEC = 10^8 umec), all in BigInt.

The real client (next part of P4, after C2) implements the same `CredwynClient` with CosmJS, using the
signer and account parser proven in `spikes/wallet/`. The app picks one with `NEXT_PUBLIC_CREDWYN_CLIENT=mock|real`.

```bash
npm install
npm test          # 9 tests: limits, boost, one loan per ME ID, tier moves, default + clear, lender shares, partner unlock
npm run typecheck
```

Where the mock had to guess (please confirm in interface v1):
- `pool.reserve`: the mock reports idle liquidity (deposits not lent out).
- `limit` with a `fixed_deposit_id` counts the boost if the deposit is still locked now; `borrow` then
  requires it to stay locked past the loan's due date (`DepositUnlocksTooEarly` otherwise).
- Repaying a defaulted loan clears the default and resets the tier to 0 (`record_default_cleared`).
- `PoolConfig.paused` is included in `config {}`.
