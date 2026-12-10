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
  refused, because the new wallet has no ME ID of its own. One person has one open loan at a time in each pool.
- **Only verified people borrow.** Borrowing needs ME ID KYC level 2. A wallet with no ME ID, or a lower level, is
  turned away with a plain reason.
- **Savings boost.** From tier 1, a borrower who holds an ME Hub fixed deposit that stays locked past the due date
  gets a higher limit, by up to half the tier limit. ME Hub lets people withdraw deposits early, so we treat the boost
  as a sign of commitment, not as security: it starts only after one on-time repayment, it is capped, and the deposit
  is checked again at repayment. The passport shows whether it was kept.
- **Lenders earn the fee.** Lenders put MEC into a shared pool and get pool shares. Borrowers pay a 2% fee, which goes
  to the pool. Anyone can mark a loan as defaulted once its grace period ends; a small keeper script does this
  automatically.
- **Passport any ME app can read.** The Credwyn Passport is a public contract with counts only (loans, on time, late,
  defaults, tier), no amounts and no personal data. To show this working, a second app (a community demo) reads the
  passport on chain and gives tier 1+ members a Trusted member badge.

## Try it (experience mode)

- **Guided demo, no wallet needed:** https://demo.credwyn.104-251-218-80.sslip.io/judge/ walks through the whole loop
  with ready-made ME IDs and a clock you can move forward, on a simulated pool in the browser. Every rule it shows is
  the contracts' rule.
- **Live on ME's public testnet (`mechain_400-1`):** https://app.credwyn.104-251-218-80.sslip.io runs the same app
  against the Credwyn contracts on ME Hub. Anyone can open a real passport there without a wallet, for example
  Ada's passport
  (https://app.credwyn.104-251-218-80.sslip.io/passport/?address=me1cjfcrwtm9t0clersckwkd7xsqqjak5tfxs5mev) or, in the
  judge set used for the run records below, the borrower's
  (https://app.credwyn.104-251-218-80.sslip.io/passport/?address=me1ule9a4as636cme7exz4y76m9c927gdxsvt75fc&set=judge). To borrow, connect Keplr or a test wallet whose ME ID is at KYC level 2.
- **Run records:** every story below was played on the public testnet on 10 December 2026, against the judge set
  (loans of 1 to 10 minutes), and every step did what the rules say. Each line links to the transaction.

| Story | What happened on chain | Transaction |
|---|---|---|
| Lender | 3 MEC deposited into the pool | [B40A7CCF…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/B40A7CCF1DF052C5A412D9D96D32E4A6063B01137836D6F32AAE9A9DC595CCB5) |
| KYC | A KYC level 1 ME ID is refused (`KycTooLow`) | [7671FF6D…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/7671FF6D42A521628E0C66FBB94EDF284254E31F73850118C8CBFE114A936600) |
| Climb | The partner app refuses tier 0 (`PartnerLocked`) | [A24C0C13…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/A24C0C13590EE1F4E8D4927BCEFD07FEB7CD5E01D0C16F8C196ACCD9B66D185A) |
| Climb | Borrow 1 MEC | [9A8D2384…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/9A8D2384E44901D9D0C3F513022F183AE4C8F8499D384F6DCB4D1D647A2A006B) |
| Climb | A second loan for the same ME ID is refused (`OpenLoanOrDefault`) | [42A42D41…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/42A42D41202264AC36D19D3CC08BDC0752915D10C3046824F50FC1D54F33EF1D) |
| Climb | Repaid on time: tier 0 → 1 | [3B80B404…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/3B80B4047EC6A01AB747621114BE2243E62EBE217F37CB3C08CCBD1187FDF6AB) |
| Climb | The partner app reads the passport and lets the member in | [92456406…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/92456406B059D016BE7916E344118906395358E2EED0404286936AF67E33BEBC) |
| Boost | Boosted loan after a fixed deposit | [C9DD4D0A…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/C9DD4D0A066E9555D1213C25971D6DF51CEC16ED2259D7441012D26D1E5E34B4) |
| Boost | Repaid; the event records the deposit was kept | [AB027FC8…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/AB027FC8C85DA90613A83A33058D548FDE4572715B2DF81B6D130BDFFDB2A392) |
| Default | Marking a default before the grace period ends is refused (`NotDue`) | [F1E6A6DE…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/F1E6A6DE4E6113B1DF5DE828B2324991513DE714E43286EB8BD7F5A5674F34C8) |
| Default | Anyone marks the missed loan defaulted | [6FDFCC36…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/6FDFCC3616C9EB8F3A0EFA8E4459BEC8E727AAC9DBD7C3FE5D3493701CBA74B5) |
| Default | The same ME ID is refused (`OpenLoanOrDefault`) | [42354086…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/42354086FC9DD62C9A3E91A581ECA2F4679B13B7D66071F18A9FC8DA463E212A) |
| Default | A brand-new wallet is refused (`NoMeId`) | [38B09208…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/38B09208BCF98994B584914B5326C5B4CED3188A7CC2E81672997C19B7724E9F) |
| Default | Repaying the default is the way back (tier 0) | [D8CD8988…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/D8CD898807B7BF67F3E059A2F69247053960D0DAD907293CAF7605AA8B848F20) |

Full record with every step and the state before and after: `deployments/runs/` in the repo [path once committed].

## Built with

- CosmWasm contracts in Rust (cosmwasm-std 1.5) on ME Hub: `credwyn-passport`, `credwyn-pool`,
  `credwyn-partner-demo`.
- The contracts read ME ID and fixed deposits directly from ME Hub with on-chain queries (no oracle, no off-chain
  list of users).
- Next.js web app with CosmJS; Keplr or a browser test wallet.
- Testnet contracts (`mechain_400-1`, interface v1.2.0): Passport `me1z53w2gvlw82x2fqzxqstc4e8x8zdqkhrz8rv597zajpryj783cxq4rfekf`,
  pool `me1ee0lrwuxm8cvm4nk7v4tam3kaqru5sfh9vgl59fhnachv6zt6htsxck0dl`, partner demo
  `me1pkzzlx3qwsawcmszp08ep3x9pfgtt99wv2ryxvltcxnyak93e7jsjcq56k`; judge set: Passport
  `me1njeekrlc6dcavuvq63y37lv8lgnphpt3jlzt8sz7lvmpwecudyuqz646md`, pool
  `me178y9634dnhlplues7vp69ftauzzfw4jfu74xxnx48gjy8q94gudqe7pq7x`, partner demo
  `me1da49s7asexwuesmnu0pcprw0vpzdt4985wafxkczrylxdthkyv3quqml3l`.

## Team

- Abayomi ([GitHub phoenix-2203]): product, app, demo network, simulation.
- [investorquab]: contracts, chain integration, deployment.

## Links

- Repo: https://github.com/phoenix-2203/credwyn
- Live app (ME public testnet): https://app.credwyn.104-251-218-80.sslip.io
- Guided demo: https://demo.credwyn.104-251-218-80.sslip.io
- Video: [VIDEO URL]
