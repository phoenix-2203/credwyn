#!/usr/bin/env bash
# Start the Credwyn dev chain on the VPS, behind the VPS's existing Caddy.
# Usage (as root, from the repo checkout on the VPS):
#   cp devnet/devnet.env.example devnet/devnet.env   # then edit it
#   bash devnet/setup.sh
# What it changes outside the repo:
#   - pulls the node image, builds devnet/image on top of it, and starts one container (credwyn-devnet-chain-1)
#   - writes /etc/caddy/credwyn-devnet.caddy and adds one `import` line to /etc/caddy/Caddyfile
#     (backup first; validated before reload; restored if validation fails)
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="$HERE/devnet.env"
CADDY_DIR=/etc/caddy
CADDY_MAIN="$CADDY_DIR/Caddyfile"
CADDY_SITE="$CADDY_DIR/credwyn-devnet.caddy"

[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE. Copy devnet.env.example to devnet.env and edit it."; exit 1; }
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
: "${DEVNET_DOMAIN:?set DEVNET_DOMAIN in devnet.env}"
: "${DEVNET_IMAGE:?set DEVNET_IMAGE in devnet.env}"
: "${CHAIN_ID:?set CHAIN_ID in devnet.env}"

command -v docker >/dev/null || { echo "Docker is not installed."; exit 1; }
command -v caddy >/dev/null || { echo "Caddy is not installed (expected the systemd caddy.service)."; exit 1; }

# 1. Pull and start the node
echo "==> Pulling $DEVNET_IMAGE"
docker pull "$DEVNET_IMAGE"
echo "==> Building the devnet layer and starting the dev chain"
docker compose --env-file "$ENV_FILE" -f "$HERE/docker-compose.yml" up -d --build

echo "==> Waiting for the first blocks (first start initialises genesis and runs the bootstrap, ~2 min)"
h=""
for _ in $(seq 1 90); do
  # curl fails while the node is still starting; don't let set -e/pipefail end the script
  h=$(curl -s http://127.0.0.1:36657/status 2>/dev/null | sed -n 's/.*"latest_block_height":"\([0-9]*\)".*/\1/p' || true)
  if [ -n "$h" ] && [ "$h" -gt 1 ]; then echo "    height $h"; break; fi
  h=""
  sleep 5
done
[ -n "$h" ] || { echo "Node not answering on 127.0.0.1:36657. See: docker compose -f devnet/docker-compose.yml --env-file devnet/devnet.env logs chain"; exit 1; }

# 2. Add the devnet sites to the existing Caddy
echo "==> Adding rpc.credwyn.$DEVNET_DOMAIN and api.credwyn.$DEVNET_DOMAIN to Caddy"
sed "s/{\$DEVNET_DOMAIN}/$DEVNET_DOMAIN/g" "$HERE/credwyn-devnet.caddy" > "$CADDY_SITE"
IMPORT_LINE="import $CADDY_SITE"
if ! grep -qxF "$IMPORT_LINE" "$CADDY_MAIN"; then
  backup="$CADDY_MAIN.bak-credwyn-$(date +%Y%m%d%H%M%S)"
  cp "$CADDY_MAIN" "$backup"
  printf '\n%s\n' "$IMPORT_LINE" >> "$CADDY_MAIN"
  echo "    added import line (backup: $backup)"
else
  backup=""
fi
if ! caddy validate --config "$CADDY_MAIN" --adapter caddyfile >/dev/null 2>&1; then
  echo "Caddy config did not validate:"
  caddy validate --config "$CADDY_MAIN" --adapter caddyfile 2>&1 | tail -5 || true
  if [ -n "$backup" ]; then cp "$backup" "$CADDY_MAIN"; echo "Restored $CADDY_MAIN from $backup."; fi
  exit 1
fi
systemctl reload caddy

echo
echo "Done. Certificates can take a minute. Then check from any machine with: bash devnet/check.sh"
echo "  RPC:  https://rpc.credwyn.$DEVNET_DOMAIN"
echo "  REST: https://api.credwyn.$DEVNET_DOMAIN"
