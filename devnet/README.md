# devnet/ — shared Credwyn dev chain (P3)

A single-node ME Hub chain on Abayomi's VPS, with HTTPS in front, so both lanes can deploy and test
without the public testnet. It's built from MetaEarth's own private-network image
(`openmetaearth/me-hub`, `docker/`), pinned to commit **1e9eff8** (wasmd v0.43.0, wasmvm v1.4.1, Cosmos SDK 0.47).

## Endpoints

| | URL |
|---|---|
| RPC (CosmJS) | `https://rpc.<DEVNET_DOMAIN>` — _fill in once live_ |
| REST / LCD | `https://api.<DEVNET_DOMAIN>` — _fill in once live_ |
| Chain ID | `mechain_2404-1` (public testnet is `mechain_400-1`) |
| Denom | `umec`; 1 MEC = 10^8 umec (genesis denom metadata, exponent 8) |

Only RPC and REST are public. gRPC, JSON-RPC and P2P stay inside the VPS.

## Facts that matter for both lanes (checked in me-hub @ 1e9eff8)

- **Keys are Ethermint-style.** `med` creates `eth_secp256k1` keys on coin type **60** by default
  (`cmd/med/cmd/root.go` → `hd.EthSecp256k1Option()`, `ethcmd.SetBip44CoinType`). Plain `secp256k1`
  keys are also accepted (the sequencer account uses `--key-type secp256k1`). Stock CosmJS signs only
  plain `secp256k1`, so either use plain-secp256k1 test wallets or a signer that supports
  `ethsecp256k1`. This is part of spike P1 (wallet signing). CLAUDE.md's "coin type 118" is only true
  for plain-secp256k1 keys.
- **We can issue ME IDs and KYC ourselves.** Genesis makes `global_dao` (`me139mq752delxv78jvtmwxhasyrycufsvr0mue6u`)
  KYC issuer `0000000000001` at `KYC_LEVEL_TWO`. It can create DIDs (`x/did` `MsgCreateDid`) and approve
  KYC levels (`x/kyc` `MsgApprove`) for test wallets. This is what P8 seeding and the pool's KYC tests need.
- **Pre-funded accounts:** `global_dao`, `pools`, `user` (1e24 umec each) and `sequencer`. The
  `global_dao` mnemonic is the public one in me-hub's `docker/QUICKSTART.md`. We don't copy it here:
  keep it in your local `.env` only, per CLAUDE.md.
- **CORS is open.** The node sets `cors_allowed_origins = ["*"]`, so the browser app can call RPC directly.

Anyone who knows that public mnemonic can spend the devnet's tokens. They're worthless and the chain
can be reset in a minute, but don't treat devnet state as precious.

## Set up (on the VPS)

Needs Ubuntu 22.04/24.04 on x86_64, 4 GB+ RAM (or swap), 15 GB disk, and ports 80/443 open.

```bash
git clone https://github.com/phoenix-2203/credwyn.git && cd credwyn
cp devnet/devnet.env.example devnet/devnet.env
nano devnet/devnet.env        # set DEVNET_DOMAIN and ACME_EMAIL
bash devnet/setup.sh          # installs Docker if needed, builds the node image, starts everything
```

No domain? Use `DEVNET_DOMAIN=<ip-with-dashes>.sslip.io` (for example `203-0-113-5.sslip.io`).
`rpc.` and `api.` subdomains of it resolve to the VPS automatically.

Low on memory? Add swap before building:
```bash
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
```

## Check it (from anywhere)

```bash
bash devnet/check.sh <DEVNET_DOMAIN>
```
Expects three OK lines: RPC (with chain ID and height), REST, and CORS.

## Day to day (on the VPS, from the repo root)

```bash
C="docker compose --env-file devnet/devnet.env -f devnet/docker-compose.yml"
$C ps                         # status
$C logs -f chain              # node logs
$C restart                    # restart
$C exec chain med status      # CLI inside the node
$C down -v && $C up -d        # RESET: wipes chain state, fresh genesis
```

A reset changes every contract address, so CHAIN must redeploy and rewrite `deployments/devnet.json`.
Tell the other lane before you reset.
