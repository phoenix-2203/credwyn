# Read a Credwyn Passport from your ME app

Any app on ME Network can check a person's Credwyn record before it trusts them: a marketplace before it lets a
seller sell on credit, a savings circle before it admits a member, a lending app before it lowers collateral. This
page shows how, from a website, a script or a CosmWasm contract. It is free, needs no API key and no permission from
us, and works today on ME Hub testnet.

## What you get

The Passport is a contract on ME Hub. It keeps one record per ME ID, with counts only: no amounts, no personal data.

```json
{
  "did": "2612109848812",
  "loans_taken": 2,
  "repaid_on_time": 2,
  "repaid_late": 0,
  "defaults": 0,
  "open_default": false,
  "has_open_loan": false,
  "tier": 2,
  "updated_at": 1796952345
}
```

That is Ada's record, as the testnet returns it now. An ME ID with no history returns zeros, not an error.

- **`tier`** goes up by one with each qualifying on-time repayment and goes back to 0 when a default is cleared.
- **`open_default`** is true from the moment a loan is marked defaulted until the borrower repays it.
- Only Credwyn's pools can write to the Passport (query `writers {}` to see them). Nobody, the team included, can
  edit a record by hand.

A sensible check for most apps is **`tier >= 1 && !open_default`**: the person has repaid at least one loan on time
and owes nothing overdue. That is exactly what our partner contract checks.

## Addresses

| Network | Passport contract |
|---|---|
| ME Hub testnet (`mechain_400-1`) | `me1jj0scx400pswhpjes589aujlqagxgcztw04srynmhf0f6zplzn2qvvwwya` |

Always read addresses from [`deployments/testnet.json`](deployments/testnet.json) (key `passport.address`). The
`judge_passport` there belongs to the judge-mode pool, where loans last minutes; don't use it for real decisions.

## From a website or script

Two queries:

- `passport_by_address { address }`: give a wallet address; the contract looks up its ME ID on ME Hub. Fails with
  `NoMeId` if the wallet has no ME ID.
- `passport { did }`: give an ME ID directly.

**With curl** (REST, base64-encoded query):

```bash
PASSPORT=me1jj0scx400pswhpjes589aujlqagxgcztw04srynmhf0f6zplzn2qvvwwya
Q=$(printf '{"passport_by_address":{"address":"me1cjfcrwtm9t0clersckwkd7xsqqjak5tfxs5mev"}}' | base64 -w0)
curl -s "https://beta-hub-1317.explorer-testnet.me/cosmwasm/wasm/v1/contract/$PASSPORT/smart/$Q"
```

**With CosmJS** (`npm i @cosmjs/cosmwasm-stargate`):

```ts
import { CosmWasmClient } from "@cosmjs/cosmwasm-stargate";

const PASSPORT = "me1jj0scx400pswhpjes589aujlqagxgcztw04srynmhf0f6zplzn2qvvwwya";
const client = await CosmWasmClient.connect("https://beta-hub-26657.explorer-testnet.me");

export async function canTrust(address: string): Promise<boolean> {
  try {
    const p = await client.queryContractSmart(PASSPORT, { passport_by_address: { address } });
    return p.tier >= 1 && !p.open_default;
  } catch {
    return false; // no ME ID: not a verified person
  }
}
```

The Credwyn client in [`client/`](client/) has the same calls with types (`passport`, `passportByAddress`), and
[`packages/credwyn-types/`](packages/credwyn-types/) has the TypeScript and Rust types generated from the contracts.

## From a CosmWasm contract

Your contract reads the caller's ME ID from ME Hub's DID module, then asks the Passport. This is the whole check in
[`contracts/credwyn-partner-demo/src/contract.rs`](contracts/credwyn-partner-demo/src/contract.rs), trimmed:

```rust
use credwyn_types::passport::{PassportResponse, QueryMsg as PassportQuery};

fn read_passport(deps: Deps, address: &str) -> ContractResult<(String, PassportResponse)> {
    // Stargate query to /metaearth.did.Query/Did on ME Hub (see contracts/me-query)
    let did = me_query::query_did(&deps.querier, address)?
        .ok_or_else(|| CredwynError::NoMeId { address: address.to_string() })?
        .did;
    let passport: PassportResponse = deps.querier.query_wasm_smart(
        PASSPORT.load(deps.storage)?,
        &PassportQuery::Passport { did: did.clone() },
    )?;
    Ok((did, passport))
}

fn qualifies(p: &PassportResponse) -> bool {
    p.tier >= MIN_TIER && !p.open_default
}
```

Build notes for ME Hub: cosmwasm-std 1.5 with the `stargate` feature, and Rust 1.81 (`cargo +1.81.0`), because the
chain's wasmvm rejects wasm from newer compilers. If you only need the Passport and not the ME ID lookup, call
`passport_by_address` and skip `me_query`.

The partner demo is live: its `unlock {}` gives a "Trusted member" badge to callers at tier 1 or more with no open
default, and its `is_unlocked { address }` query explains why someone does or doesn't qualify. Address:
`partner_demo.address` in [`deployments/testnet.json`](deployments/testnet.json).

## Good practice

- **Use the record as one signal.** A high tier means a history of small loans repaid on time on Credwyn, nothing
  more. Today's limits are testnet settings (2 to 10 MEC).
- **Ask for what you need.** Most apps need only `tier` and `open_default`.
- **Tell your users you check it**, and link them to their own Passport at
  `https://app.credwyn.104-251-218-80.sslip.io/passport/?address=<their address>`.

Building something that reads it? Open an issue on this repo and we'll list it here.
