# app/ — Credwyn web app (P5)

Mobile-first Next.js app with three screens. It runs on the **mock client** (`client/src/mock.ts`) until the
contracts are deployed (P7).

| Screen | What you can do |
|---|---|
| **Passport** | See the ME ID's tier, limit, counts (loans / on time / late / defaults), the tier ladder, a stamp for every loan, and unlock the partner app (one record, every ME app). |
| **Borrow** | See your limit, pick an amount and a time to repay, optionally use a savings deposit as a boost, borrow; then repay, and after the grace period anyone can mark a loan as defaulted. |
| **Lend** | See the pool (value, available, lent out, fees, written off), deposit and withdraw. |
| **Home** (`/`) | What Credwyn is, how the limit grows, why a new wallet doesn't help a defaulter. The tier amounts there are written in; update them if `config/` changes (issue #5). |
| **Judge** (`/judge`) | Six guided steps (good record, savings boost, second wallet refused, missed deadline, the way back, partner app). Each picks the wallet, sets the clock and opens the screen. Plus every demo passport, readable without connecting. |

## Run it

```bash
cd client && npm install && cd ../app
npm install
npm run dev        # http://localhost:3000
npm run build      # what CI runs
```

## The demo

- **Choose a wallet** (top right) to switch between demo wallets. Each shows one situation: Ada (good history,
  tier 2, has savings), Ada's second wallet (same ME ID, refused while Ada has a loan), Bayo (new, tier 0),
  Efe (unpaid default), Dami (KYC too low), Chidi (no ME ID), Funmi (lender).
- **Demo clock** (bottom right) moves chain time forward 1 hour, 1 day or 7 days, so a loan can become late
  and then defaultable. **Reset the demo** puts everything back.
- Demo state is kept in this browser (localStorage), so a refresh doesn't lose it.

A full run that shows every rule: Ada borrows 5 MEC, switch to Ada's second wallet (refused, but it can see
and repay the loan), switch back, move the clock 14 days + 1 day, mark the loan as defaulted, repay it, then
open Passport: "Default cleared" stamp, tier back to 0, partner app locked.

## How it's built

- `src/lib/session.tsx`: one `CredwynClient` for the app, the connected wallet, and a version number that bumps on
  every change so screens re-read (`useRead`).
- `src/lib/messages.ts`: every v1 error code mapped to one plain sentence about what to do.
- Design: the credit record is a passport. Teal cover, navy ink, cool paper; repayments are ink stamps (teal on
  time, amber late, red default). Bricolage Grotesque for headings, Atkinson Hyperlegible for body text.

## Next

- P6 on chain: judge mode lists the seeded testnet ME IDs (P8) with explorer links.
- P7: `RealClient` (CosmJS + generated clients + the wallet spike's signer), Keplr connect,
  `NEXT_PUBLIC_CREDWYN_CLIENT=real`, reading `deployments/<network>.json`.
