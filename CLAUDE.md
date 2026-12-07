# Credwyn — rules for every Claude session

Credwyn: small MEC loans that grow with each on-time repayment. Credit history is keyed to the borrower's
**ME ID (DID)**, not their wallet, so a defaulter can't reset it with a new wallet, and any ME app can read it.
Event: MetaEarth Hackathon 2026: HARBOR, track "On-chain finance and trading".
**Submission deadline: Mon 21 Dec 2026, 15:59 UTC.** Plan target: complete version on 19 Dec.

## Start of every session (do this before writing code)
1. `git fetch --all && git pull` on main.
2. Read: this file, `INTERFACE.md`, `DECISIONS.md`, `status/chain.md`, `status/product.md`.
3. `git log --oneline -30`; `gh pr list` and `gh issue list` if available.
4. Summarise the state in ≤5 lines, name the next package for the current lane, propose a plan, wait for go-ahead.

## Lanes and ownership (never edit the other lane's folders)
| Lane | Owner | Folders |
|---|---|---|
| CHAIN | teammate | `contracts/`, `schema/` (generated), `config/`, `deployments/`, `scripts/deploy/`, `docs/contracts.md`, `status/chain.md` |
| PRODUCT | Abayomi | `app/`, `client/`, `sim/`, `scripts/seed/`, `devnet/`, `docs/submission/`, `status/product.md` |
| BOTH (PR + both approve) | — | `packages/credwyn-types/`, `INTERFACE.md`, `DECISIONS.md`, `CLAUDE.md`, `.github/` |

Need something from the other lane? Open a GitHub issue labelled `chain` or `product`. Don't edit their files.

## Hard rules
- Branch per package (`chain/C4-pool-core`, `product/P5-borrow-view`); merge to `main` by PR only; CI must be green.
- Interface is frozen at the version in `INTERFACE.md`. Changes: PR labelled `interface`, bump version,
  regenerate `schema/`, other person approves. Add fields/messages; don't rename or remove.
- Only CHAIN writes `deployments/` and `schema/`. The app reads `deployments/<network>.json`.
- Small commits, pushed one by one. Message starts with the package ID: `C4: add per-DID open-loan lock`.
- No secrets in git: mnemonics/keys only in local `.env` (ignored). Test wallets only.
- Never write internal scores or unsourced statistics into submission text.

## End of every session
Update your lane's status file: Done / In progress / Next / Blockers / Notes for the other lane. Commit it (`STATUS: …`).
Log any decision or spike result in `DECISIONS.md` (newest first, date + author).

## Tech facts (verified against openmetaearth/me-hub @ 1e9eff8, 17 Nov 2026)
- Chain: Cosmos SDK 0.47, wasmd v0.43.0, wasmvm v1.4.1 → use **cosmwasm-std 1.5** with feature `stargate`. Not 2.x.
- Stargate queries allowed for contracts: `/metaearth.did.Query/Did` (req `QueryDid{address}` → `DidInfo{did,address,pubkey,status,regionId,kycLevel,sub_account}`),
  `/metaearth.wstaking.Query/FixedDeposit` (req `{address,id}` → `FixedDeposit{id,account,principal,interest,start_time,end_time}`),
  `/metaearth.wstaking.Query/Region`.
- Requests are protobuf bytes; responses expected as JSON (enums as strings e.g. `KYC_LEVEL_TWO`, u64 as strings) — confirm in spike C1.
- `regionId` is unused on chain → never use region.
- JS SDK `meta-earth-js-sdk` was unpublished from npm (Feb 2026) → use CosmJS. Prefix `me`, coin type 118, denom `umec`, 1 MEC = 10^8 umec.
- Testnet chain ID `mechain_400-1`. Faucet: https://www.mec.me/en-US/faucet (2 MEC/address/day; can issue testnet ME ID).
