# app/ — Credwyn web app (P5)

Mobile-first Next.js app with three screens. It runs on the **mock client** (`client/src/mock.ts`) until the
contracts are deployed (P7).

| Screen | What you can do |
|---|---|
| **Passport** | See the ME ID's tier, limit, counts (loans / on time / late / defaults), the tier ladder, a stamp for every loan, and claim the Trusted member badge from a community app (one record, every ME app). |
| **Borrow** | See your limit, pick an amount and a time to repay, optionally use a savings deposit as a boost, borrow; then repay, and after the grace period a loan is marked defaulted (by Credwyn's keeper within about 10 minutes, or by anyone). |
| **Lend** | See the pool (value, available, lent out, fees, written off), mark overdue loans as defaulted, deposit and withdraw. |
| **Home** (`/`) | What Credwyn is, how the limit grows, why a new wallet doesn't help a defaulter. The tier amounts there are written in; update them if `config/` changes (issue #5). |
| **Judge** (`/judge`) | Seven guided steps (good record, savings boost, one loan per ME ID, a new wallet doesn't help, missed deadline, the way back, Trusted member badge). Each picks the wallet, sets the clock and opens the screen. Plus every demo passport, readable without connecting. |

## Run it

```bash
cd client && npm install && cd ../app
npm install
npm run dev        # http://localhost:3000
npm run build      # what CI runs
```

## The demo

- **Choose a wallet** (top right) to switch between demo wallets. Each shows one situation: Ada (good history,
  tier 2, has savings), Bayo (new, tier 0), Efe (unpaid default), Efe's new wallet (no ME ID, so refused: a
  defaulter can't start over with a fresh wallet), Dami (KYC too low), Funmi (lender).
- **Demo clock** (bottom right) moves chain time forward 1 hour, 1 day or 7 days, so a loan can become late
  and then defaultable. **Reset the demo** puts everything back.
- Demo state is kept in this browser (localStorage), so a refresh doesn't lose it.

A full run that shows every rule: Ada borrows 5 MEC (a second loan for her ME ID is refused), switch to Efe's new
wallet (no ME ID, refused), switch back to Ada, move the clock 14 days + 1 day, mark the loan as defaulted (from
Borrow, or from the Overdue list in Lend), repay it, then open Passport: "Default cleared" stamp, tier back to 0,
Trusted member badge locked.

## On the real chain (P7)

```bash
# deployments/<network>.json must exist (CHAIN commits it after a deploy)
NEXT_PUBLIC_CREDWYN_CLIENT=real NEXT_PUBLIC_CREDWYN_NETWORK=devnet npm run dev
```

- **Connect** with Keplr (the app suggests the ME Hub chain to it, coin type 118), or a **test wallet**: paste a
  recovery phrase or create one. It's kept in this tab only (sessionStorage) and forgotten when the tab closes.
- To borrow on the devnet, a wallet needs an ME ID: `node scripts/seed/seed.mjs wallet --name ada --deposit 40`
  makes a funded, KYC'd test wallet with a savings deposit, and saves its phrase to `.env.seed` (git-ignored).
- Screens re-read after every transaction and every 15 seconds. The demo clock and demo wallets only exist on the mock.
- Tested on the devnet in Chromium at 390px: deposit as a lender; borrow 3 MEC with a savings deposit as the boost
  (deposit id 0), repay on time, tier 1 → 2, Passport stamps update; "no ME ID" wallets are refused.

## How it's built

- `src/lib/session.tsx`: one `CredwynClient` for the app, the connected wallet, and a version number that bumps on
  every change so screens re-read (`useRead`).
- `src/lib/messages.ts`: every v1 error code mapped to one plain sentence about what to do.
- Design: the credit record is a passport. Teal cover, navy ink, cool paper; repayments are ink stamps (teal on
  time, amber late, red default). Bricolage Grotesque for headings, Atkinson Hyperlegible for body text.

## Next

- P6 on chain: judge mode lists the seeded testnet ME IDs (P8) with explorer links.
- P7 left: judge mode on chain (judge pool + judge Passport after the Q09 deploy change), Q07 "deposit withdrawn"
  mark from repay events, ME-wallet (eth_secp256k1) signing in the browser.
