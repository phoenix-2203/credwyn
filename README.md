<p><img src="docs/submission/brand/logo-light.png" alt="Credwyn" width="360"></p>

**Small MEC loans that grow with each on-time repayment, with the credit record kept on your ME ID.**
A defaulter can't start fresh with a new wallet, a good record follows the person, and any ME app can read it.

MetaEarth Hackathon 2026: HARBOR, track **On-chain finance and trading**.

## Try it

| | |
|---|---|
| **Guided demo** (no wallet, about 5 minutes) | https://demo.credwyn.104-251-218-80.sslip.io/judge/ |
| **Live on ME's public testnet** (`mechain_400-1`) | https://app.credwyn.104-251-218-80.sslip.io |
| **A real passport, read from the chain** (no wallet) | [Ada, tier 2](https://app.credwyn.104-251-218-80.sslip.io/passport/?address=me1cjfcrwtm9t0clersckwkd7xsqqjak5tfxs5mev) |
| **Run record** (every rule played on the testnet, each transaction linked) | [`deployments/runs/testnet-judge-20261210T215011Z.md`](deployments/runs/testnet-judge-20261210T215011Z.md) |

The guided demo has ready-made ME IDs and a clock you can move forward, so a loan goes from borrowed to repaid, late
or defaulted in minutes. The live site runs the same app against the deployed contracts; to borrow there you need a
wallet whose ME ID is at KYC level 2.

## Proof it works on ME Network

- **Deployed on the public testnet**, interface v1.3.0 (after our security pass). Addresses are in
  [`deployments/testnet.json`](deployments/testnet.json).
- **A full run record**, with 16 transactions checked on chain. It covers a lender depositing, a climb from tier 0
  to tier 1, a refused second loan, a savings-boosted loan, a default marked by anyone, the same ME ID refused, a
  brand-new wallet refused (`NoMeId`), and repaying the default as the way back.
- **Another contract reads the passport:** the partner demo lets a member in at tier 1 or higher with no unpaid
  default. It is in the run record too, so "any ME app can read it" is shown, not claimed.
- **Tests:** 30 for the pool contract, 11 for the passport and 5 for the partner demo (`cargo test --workspace`),
  plus client and simulation tests. CI builds the contracts with the chain's Rust version on every PR.

## What makes Credwyn different

- **A passport, not a score.** No hidden number. Four public tiers (2, 4, 7, 10 MEC), fixed rules, and counts anyone
  can read.
- **Resistant to fake wallets by design.** The record is keyed to the ME ID, not the wallet. One ME ID holds one open
  loan, a default blocks every wallet of that ME ID, and a fresh wallet with no ME ID is refused.
- **Climbing takes real loans.** A tier moves only for a loan of at least half the tier limit, held for the pool's
  minimum time, so tiny loans repaid at once don't count. The savings boost is capped at half the tier limit and
  starts at tier 1.
- **Credit you can carry.** The passport lives on ME Hub, keyed by ME ID. Any ME app, or an agent acting for one,
  can check a borrower's passport before extending credit; the partner demo already does.
- **Both sides of the market.** Lenders fund the pool and earn every fee; borrowers post no collateral.

## How it uses ME

| ME feature | What Credwyn does with it |
|---|---|
| ME ID | Every borrow asks ME Hub who owns the wallet (`/metaearth.did.Query/Did`); the record is kept on that ME ID |
| KYC level | Only ME IDs at KYC level 2 (Advanced Verification) can borrow |
| Fixed deposits | From tier 1, an ME fixed deposit that stays locked past the due date raises the limit by a quarter of it |
| MEC | Loans, repayments, the 2% fee and lenders' shares are all MEC |

## What's in the repo

| Folder | What it is |
|---|---|
| `contracts/` | CosmWasm contracts: `credwyn-passport`, `credwyn-pool`, `credwyn-partner-demo` ([docs](docs/contracts.md)) |
| `packages/credwyn-types/` | Shared message types; the interface is in [`INTERFACE.md`](INTERFACE.md) |
| `app/` | The web app (Next.js): landing, Borrow, Lend, Passport, Judge ([run it](app/README.md)) |
| `client/` | TypeScript client: a real client for ME Hub (CosmJS) and a mock with the same rules |
| `sim/` | A simulation of how the tier rules protect lenders ([details](sim/README.md)) |
| `scripts/` | Deploy, run records, and the demo stories |
| `deployments/` | Deployed addresses per network, and the run records |
| `docs/submission/` | Submission description, video script and brand kit |

## Run it yourself

```bash
# Contracts: test and build (Rust 1.81, as the chain's wasmvm 1.4 requires)
cargo test --workspace
scripts/deploy/build.sh

# The app in demo mode (no chain needed)
cd app && npm ci && npm run dev

# The app against the public testnet
cd app && NEXT_PUBLIC_CREDWYN_CLIENT=real NEXT_PUBLIC_CREDWYN_NETWORK=testnet npm run dev
```

Deploying your own copy: see [Building and deploying](docs/contracts.md#building-and-deploying-c7).

## Team

[Team name and members: fill in before submitting.]
