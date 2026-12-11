# How Credwyn uses ME Network (draft)

_For the submission's "use of ME" section. Every point here is something the code does today; keep it that way._

| ME feature | What Credwyn does with it | Where |
|---|---|---|
| **ME ID (DID)** | The pool asks ME Hub which ME ID owns the borrowing wallet (`/metaearth.did.Query/Did`) and keys every loan, tier and default to that ME ID. A new wallet without its own ME ID can't borrow, so a defaulter can't start over. | `credwyn-pool`, `credwyn-passport` |
| **ME ID KYC level** | Borrowing needs `KYC_LEVEL_TWO`. Lower levels are refused with `KycTooLow`. | `credwyn-pool` |
| **One address per ME ID** | ME Hub maps one main address to each ME ID, so "one open loan per ME ID" means one per verified person across the pools on a Passport. | `credwyn-pool` |
| **Fixed deposits (x/wstaking)** | From tier 1, a deposit that stays locked past the due date raises the borrower's limit by a quarter of the deposit, up to half the tier limit. The pool reads it on chain (`FixedDepositForSctPrompt` on the testnet), checks it again at repayment and records whether it was kept, which the app's Passport page shows. | `credwyn-pool`, app Passport |
| **MEC** | Loans, fees and lender deposits are all in MEC (`umec`). | all |
| **CosmWasm on ME Hub** | All logic is on chain; the app only reads contracts and sends transactions. | `contracts/` |
| **A credit record other ME apps can use** | `credwyn-passport` is public and holds counts only. The partner demo contract reads it on chain and gives a Trusted member badge at tier 1 or higher with no unpaid default. Any ME app can do the same with one query. | `credwyn-partner-demo` |

## What we learned about ME Hub

Notes for other builders, all checked on ME's public testnet (me-hub v2.0.20) or our own devnet:

- Contracts can read ME ID through the stargate query `/metaearth.did.Query/Did`. Answers come back as proto-JSON
  with the original field names (`kycLevel`, `sub_account`), enums as strings, u64 as strings. An address with no
  ME ID is an error (did code 111), not an empty answer.
- On the public testnet, contracts can only see fixed deposits opened with `MsgDoFixedDepositForSctPrompt`, and the
  only fixed-deposit term configured there is 1 day.
- The faucet's face-scan ME ID is KYC level 1; "Advanced Verification" gives level 2.
- Sub-accounts aren't resolved by `Query/Did`, so each ME ID borrows from its main address.
- Plain `secp256k1` keys (coin type 118) work alongside the default `eth_secp256k1`, which lets stock CosmJS and Keplr
  sign. Contracts built with Rust 1.82+ are rejected by wasmvm 1.4.1; Rust 1.81 works.
- For a while on 10 December the testnet RPC refused JSON-RPC POST; the REST API kept working, so our client
  falls back to REST automatically.
