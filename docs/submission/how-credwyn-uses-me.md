# How Credwyn uses ME Network (draft)

_For the submission's "use of ME" section. Every point here is something the code does today; keep it that way._

| ME feature | What Credwyn does with it | Where |
|---|---|---|
| **ME ID (DID)** | The pool asks ME Hub which ME ID owns the borrowing wallet (`/metaearth.did.Query/Did`) and keys every loan, tier and default to that ME ID. A new wallet without its own ME ID can't borrow, so a defaulter can't start over. | `credwyn-pool`, `credwyn-passport` |
| **ME ID KYC level** | Borrowing needs `KYC_LEVEL_TWO`. Lower levels are refused with `KycTooLow`. | `credwyn-pool` |
| **One address per ME ID** | ME Hub maps one main address to each ME ID, so "one open loan per ME ID" means one per verified person. | `credwyn-pool` |
| **Fixed deposits (x/wstaking)** | A deposit that stays locked past the due date raises the borrower's limit (capped). The pool checks the deposit again at repayment and records whether it was kept, which the passport shows. | `credwyn-pool`, app Passport |
| **MEC** | Loans, fees and lender deposits are all in MEC (`umec`). | all |
| **CosmWasm on ME Hub** | All logic is on chain; the app only reads contracts and sends transactions. | `contracts/` |
| **A credit record other ME apps can use** | `credwyn-passport` is public and holds counts only. The partner demo contract reads it on chain and gives a Trusted member badge at tier 1+. Any ME app can do the same with one query. | `credwyn-partner-demo` |

## What we learned about ME Hub

[Short, factual notes for the organisers, e.g. which stargate queries contracts may use, that the public testnet
only exposes `FixedDepositForSctPrompt` to contracts, that sub-accounts aren't resolved by `Query/Did`. Pick the ones
that are useful to other builders; source: DECISIONS.md.]
