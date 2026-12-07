# Wallet spike (P1, spike 3): can CosmJS sign for ME Hub accounts?

Run on 8 Dec 2026 against the Credwyn devnet (`mechain_2404-1`, me-hub @ 1e9eff8). All checks passed.

```bash
cp env.example .env     # add the public devnet mnemonic from me-hub docker/QUICKSTART.md
npm install && npm run spike
```

## Results

| # | Check | Result |
|---|---|---|
| A | `eth_secp256k1` account with an existing on-chain pubkey (`EthAccount`) signs and broadcasts | PASS, ~157k gas |
| B | Fresh `eth_secp256k1` account, first tx (pubkey set by that tx) | PASS, ~137k gas |
| C | Plain `secp256k1` (coin type 118) with the **stock** `SigningStargateClient` | PASS, ~116k gas |
| D | Gas price 1 umec/gas accepted | PASS (node `minimum-gas-prices` = 0.02umec) |
| E | ME ID lookup over REST: `GET /metaearth/did/did?address=…` | Found: `{did,address,pubkey,status,regionId,kycLevel,sub_account}`. Not found: HTTP 500, `codespace did code 111: DID not found` |

## What this means for the app

- **Two account kinds exist on ME Hub, and both work from the browser:**
  - *Plain secp256k1* (coin type 118): stock CosmJS, no changes.
  - *eth_secp256k1* (coin type 60, Ethermint): needs `ethsigner.mjs`. Address = `bech32("me", keccak256(uncompressedPubkey[1:])[-20:])`;
    the signer hashes SignDoc bytes with **keccak256** (not sha256), and AuthInfo carries the pubkey as
    `/ethermint.crypto.v1.ethsecp256k1.PubKey`. The stock client can't do this because it always encodes a
    `/cosmos.crypto.secp256k1.PubKey`.
- **Always pass a custom `accountParser`.** Accounts can be `/ethermint.types.v1.EthAccount` (genesis accounts),
  which stock CosmJS can't parse. New accounts are plain `BaseAccount`.
- **Pass an explicit fee.** CosmJS treats a bare number as an *auto-gas multiplier*, not a gas limit
  (`signAndBroadcast(…, 200000)` produced a 37-billion gas limit and was rejected). Budget about 200k gas at
  1–10 umec/gas, which is 0.002–0.02 MEC per tx.
- **"No ME ID" is an HTTP 500 with did code 111**, not a 404. The client should map it to "no ME ID" (the
  pool's `NoMeId` error) rather than treating it as a network failure.
- **Which one does ME Pass use?** MetaEarth's own JS SDK (GitHub `openmetaearth/meta-earth-js-sdk`) treats the
  *Cosmos-derived* (plain secp256k1) account as the default and binds the *ETH-derived* address to it as an
  ME ID **sub-account** (`DidInfo.sub_account`). So real users' main ME addresses are probably plain secp256k1,
  and the stock client covers them. Supporting eth keys too costs us one small file.

## Still open

- **Meta Earth Wallet browser extension API.** The extension exists on the Chrome Web Store (id
  `ifedpjnndppciiodbhmaohidoocmiomp`), but we haven't found docs for the object it injects into pages
  (Keplr-style `getOfflineSigner`/`signDirect`, or something else). Check by installing it and listing
  `window` properties on any page. Until then, the app connects through **Keplr** (custom chain via
  `experimentalSuggestChain`, coin type 118) and a dev-only local key wallet for the devnet.
- **Contracts and sub-accounts (CHAIN, C1 spike 2):** if a user signs with their ETH-derived sub-account,
  does `/metaearth.did.Query/Did` resolve it to their ME ID, or only the main address?
