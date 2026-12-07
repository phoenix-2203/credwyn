#!/usr/bin/env bash
# Check the dev chain over HTTPS from any machine.
# Usage: bash devnet/check.sh [domain]   (default: DEVNET_DOMAIN from devnet/devnet.env)
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
DOMAIN="${1:-}"
if [ -z "$DOMAIN" ] && [ -f "$HERE/devnet.env" ]; then
  DOMAIN=$(sed -n 's/^DEVNET_DOMAIN=//p' "$HERE/devnet.env")
fi
: "${DOMAIN:?usage: bash devnet/check.sh <domain>}"

fail=0
status=$(curl -fsS "https://rpc.credwyn.$DOMAIN/status") || { echo "FAIL  RPC   https://rpc.credwyn.$DOMAIN/status"; fail=1; }
if [ -n "${status:-}" ]; then
  chain=$(echo "$status" | sed -n 's/.*"network":"\([^"]*\)".*/\1/p')
  height=$(echo "$status" | sed -n 's/.*"latest_block_height":"\([0-9]*\)".*/\1/p')
  echo "OK    RPC   https://rpc.credwyn.$DOMAIN  chain=$chain height=$height"
fi

if curl -fsS "https://api.credwyn.$DOMAIN/cosmos/base/tendermint/v1beta1/node_info" >/dev/null; then
  echo "OK    REST  https://api.credwyn.$DOMAIN"
else
  echo "FAIL  REST  https://api.credwyn.$DOMAIN"; fail=1
fi

cors=$(curl -fsS -o /dev/null -D - -H "Origin: https://example.com" "https://rpc.credwyn.$DOMAIN/status" | grep -i '^access-control-allow-origin' || true)
if [ -n "$cors" ]; then echo "OK    CORS  ${cors%$'\r'}"; else echo "FAIL  CORS  no Access-Control-Allow-Origin on RPC"; fail=1; fi

exit $fail
