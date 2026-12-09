# Credwyn: project description (draft)

_Draft for the HARBOR submission form, track "On-chain finance and trading". Brackets mark things to fill in
before we submit. No figures here may come from our simulation or from anywhere we can't cite._

## One line

Small MEC loans that grow with every on-time repayment, with the credit record kept on your ME ID, so it follows
you to every wallet and every ME app.

## The problem

Someone with no credit history can't get credit, and on most chains a bad history is easy to escape: make a new
wallet and start over. That makes lenders treat every borrower as a stranger, so loans stay expensive or don't
happen at all.

## What Credwyn does

- **Borrow small, then more.** Everyone starts at tier 0 (2 MEC). Each on-time repayment moves you up a tier:
  2, 4, 7, then 10 MEC. A late repayment keeps your tier. A default locks borrowing until you repay it, then you
  start again at tier 0.
- **The record belongs to your ME ID, not your wallet.** The contracts ask ME Hub which ME ID owns the wallet that is
  borrowing. Loans, tiers and defaults are recorded against that ME ID. A defaulter who moves to a new wallet is
  refused, because the new wallet has no ME ID of its own. One person has one open loan at a time.
- **Only verified people borrow.** Borrowing needs ME ID KYC level 2. A wallet with no ME ID, or a lower level, is
  turned away with a plain reason.
- **Savings boost.** A borrower who holds an ME Hub fixed deposit that stays locked past the due date gets a higher
  limit. ME Hub lets people withdraw deposits early, so we treat the boost as a sign of commitment, not as security:
  it is capped, and the deposit is checked again at repayment. The passport shows whether it was kept.
- **Lenders earn the fee.** Lenders put MEC into a shared pool and get pool shares. Borrowers pay a 2% fee, which goes
  to the pool. Anyone can mark a loan as defaulted once its grace period ends; a small keeper script does this
  automatically.
- **Passport any ME app can read.** The Credwyn Passport is a public contract with counts only (loans, on time, late,
  defaults, tier), no amounts and no personal data. To show this working, a second app (a community demo) reads the
  passport on chain and gives tier 1+ members a Trusted member badge.

## Try it (experience mode)

- **Guided demo, no wallet needed:** https://demo.credwyn.104-251-218-80.sslip.io/judge/ walks through the whole loop with ready-made ME IDs and a clock you
  can move forward, on a simulated pool in the browser.
- **Live app:** https://app.credwyn.104-251-218-80.sslip.io runs the same app against the Credwyn contracts on ME Hub [devnet now; switch to testnet
  before submitting]. Judge mode on chain uses a separate judge pool with very short loans (1 to 10 minutes), so you
  can see a tier change and a default without waiting days.

1. Connect a test wallet with an ME ID.
2. Borrow at tier 0.
3. Repay on time and watch the passport move to tier 1.
4. Claim the Trusted member badge in the partner app.
5. Borrow again and let it run late; mark it as defaulted; see the new wallet trick fail.

[Confirm the final steps once judge mode is deployed on testnet.]

## Built with

- CosmWasm contracts in Rust (cosmwasm-std 1.5) on ME Hub: `credwyn-passport`, `credwyn-pool`,
  `credwyn-partner-demo`.
- The contracts read ME ID and fixed deposits directly from ME Hub with on-chain queries (no oracle, no off-chain
  list of users).
- Next.js web app with CosmJS; Keplr or a browser test wallet.
- Run records: [testnet contract addresses and example transactions, from deployments/testnet.json].

## Team

- Abayomi ([GitHub phoenix-2203]): product, app, demo network, simulation.
- [investorquab]: contracts, chain integration, deployment.

## Links

- Repo: https://github.com/phoenix-2203/credwyn
- Live app: https://app.credwyn.104-251-218-80.sslip.io
- Guided demo: https://demo.credwyn.104-251-218-80.sslip.io
- Video: [VIDEO URL]
