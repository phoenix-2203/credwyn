# devnet/ — shared Credwyn dev chain (P3)

A single-node ME Hub chain on Abayomi's VPS, served over HTTPS by the VPS's existing Caddy, so both lanes
can deploy and test without the public testnet. It runs MetaEarth's own private-network image
(`openmetaearth/me-hub`, `docker/Dockerfile`) at commit **d5d0e10** (me-hub v2.0.20, the version the public
testnet runs; wasmd v0.43.0, wasmvm v1.4.1, Cosmos SDK 0.47). GitHub Actions builds that image
(`.github/workflows/devnet-image.yml`) and publishes it to `ghcr.io/phoenix-2203/credwyn-devnet:d5d0e10`; the VPS
only pulls it, because the build needs 10+ GB of disk. (An older `:1e9eff8` image also exists.)

## Endpoints

| | URL |
|---|---|
| RPC (CosmJS) | `https://rpc.credwyn.104-251-218-80.sslip.io` |
| REST / LCD | `https://api.credwyn.104-251-218-80.sslip.io` |
| Chain ID | `mechain_2404-1` (public testnet is `mechain_400-1`) |
| me-hub | d5d0e10 (v2.0.20), same as the public testnet |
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
- **KYC approval needs an experience region (issue #10).** ME Hub pays a KYC reward through the
  `EXPERIENCE_REGION` validator (`x/wstaking/keeper/kyc_reward.go`), which me-hub's image doesn't create. On the
  first start, `image/bootstrap.sh` creates one with `med tx staking create-experience-node` (signed by
  `global_dao`) and adds fixed-deposit terms for `me_earth`: 1, 7, 30 and 90 days at 5% (terms are in days).
  The experience validator's node never runs. It has 1% of the voting power, downtime jailing is off, and
  block sync is off (otherwise the node waits forever for a peer before it makes blocks).
- **Approve KYC for a test wallet** (on the VPS):
  ```bash
  C="docker compose --env-file devnet/devnet.env -f devnet/docker-compose.yml"
  $C exec chain med tx kyc approve <new-13-digit-did> me_earth <address> '<pubkey json>' 2 uri hash \
    me139mq752delxv78jvtmwxhasyrycufsvr0mue6u --from global_dao --keyring-backend test --gas 1000000 --fees 1000000umec -y
  ```
  Then the wallet can open a fixed deposit. For the savings boost use the testnet-style message, which contracts can
  read on d5d0e10 (#30): `med tx staking deposit-fixed-for-sct-prompt 2000000000umec 30 --from <key> …`.
  (Plain `deposit-fixed` also works but contracts on the testnet don't see it.) Tested on a fresh d5d0e10 chain:
  KYC approve, both deposit messages, restarts.
- **Pre-funded accounts:** `global_dao`, `pools`, `user` (1e24 umec each) and `sequencer`. The
  `global_dao` mnemonic is the public one in me-hub's `docker/QUICKSTART.md`. We don't copy it here:
  keep it in your local `.env` only, per CLAUDE.md.
- **CORS is open.** The node sets `cors_allowed_origins = ["*"]`, so the browser app can call RPC directly.

Anyone who knows that public mnemonic can spend the devnet's tokens. They're worthless and the chain
can be reset in a minute, but don't treat devnet state as precious.

## Set up (on the VPS)

Needs Docker, the systemd `caddy.service` already serving ports 80/443, about 2 GB free disk, and the image
published by the `devnet-image` workflow (public package on GHCR).

```bash
git clone https://github.com/phoenix-2203/credwyn.git && cd credwyn
cp devnet/devnet.env.example devnet/devnet.env
nano devnet/devnet.env        # set DEVNET_DOMAIN, e.g. 104-251-218-80.sslip.io
bash devnet/setup.sh
```

`setup.sh` pulls the image, starts the node on `127.0.0.1:36657` (RPC) and `127.0.0.1:1318` (REST), writes
`/etc/caddy/credwyn-devnet.caddy` and adds one `import` line to `/etc/caddy/Caddyfile`. It backs up the
Caddyfile first, validates the result and restores the backup if validation fails, so other sites on the
same Caddy are left as they were. The `credwyn.` prefix keeps the names clear of other sites on the VPS.

To rebuild the image for another me-hub commit: Actions → devnet-image → Run workflow, then update
`DEVNET_IMAGE` in `devnet.env`.

## Check it (from anywhere)

```bash
bash devnet/check.sh <DEVNET_DOMAIN>
```
Expects three OK lines: RPC (with chain ID and height), REST, and CORS.

To remove the devnet from Caddy: delete the `import /etc/caddy/credwyn-devnet.caddy` line from
`/etc/caddy/Caddyfile`, then `systemctl reload caddy`.

## Day to day (on the VPS, from the repo root)

```bash
C="docker compose --env-file devnet/devnet.env -f devnet/docker-compose.yml"
$C ps                         # status
$C logs -f chain              # node logs
$C restart                    # restart
$C exec chain med status      # CLI inside the node
$C down -v && $C up -d --build   # RESET: wipes chain state, fresh genesis + bootstrap
```

A reset changes every contract address, so CHAIN must redeploy and rewrite `deployments/devnet.json`.
Tell the other lane before you reset.
