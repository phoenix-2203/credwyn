#!/usr/bin/env bash
# Build and start the Credwyn dev chain on a Linux VPS (tested target: Ubuntu 22.04/24.04, x86_64).
# Usage (from the repo checkout on the VPS):
#   cp devnet/devnet.env.example devnet/devnet.env   # then edit it
#   bash devnet/setup.sh
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="$HERE/devnet.env"
SRC="${ME_HUB_SRC:-$HOME/me-hub}"

[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE. Copy devnet.env.example to devnet.env and edit it."; exit 1; }
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
: "${DEVNET_DOMAIN:?set DEVNET_DOMAIN in devnet.env}"
: "${ME_HUB_COMMIT:?set ME_HUB_COMMIT in devnet.env}"

if [ "$(uname -m)" != "x86_64" ]; then
  echo "Warning: this VPS is $(uname -m). me-hub's Dockerfile targets x86_64; the build may fail."
fi
mem_kb=$(awk '/MemTotal/ {print $2}' /proc/meminfo)
swap_kb=$(awk '/SwapTotal/ {print $2}' /proc/meminfo)
if [ $((mem_kb + swap_kb)) -lt 4000000 ]; then
  echo "Warning: less than 4 GB RAM+swap. Building med may run out of memory; add swap first (see devnet/README.md)."
fi

# 1. Docker
if ! command -v docker >/dev/null 2>&1; then
  echo "==> Installing Docker"
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
fi
DOCKER="docker"
docker info >/dev/null 2>&1 || DOCKER="sudo docker"

# 2. me-hub source at the pinned commit
if [ ! -d "$SRC/.git" ]; then
  echo "==> Cloning me-hub into $SRC"
  git clone https://github.com/openmetaearth/me-hub "$SRC"
fi
git -C "$SRC" fetch --quiet origin
git -C "$SRC" checkout --quiet "$ME_HUB_COMMIT"
echo "==> me-hub at $(git -C "$SRC" log -1 --format='%h %s')"

# 3. Build the node image (vendor deps in a Go container, so the VPS needs no Go install)
IMAGE="me-hub/private-net:$ME_HUB_COMMIT"
if $DOCKER image inspect "$IMAGE" >/dev/null 2>&1; then
  echo "==> Image $IMAGE already built"
else
  echo "==> Vendoring Go modules"
  $DOCKER run --rm -v "$SRC":/src -w /src golang:1.24 go mod vendor
  echo "==> Building $IMAGE (takes 5-15 minutes)"
  $DOCKER build -t "$IMAGE" -f "$SRC/docker/Dockerfile" "$SRC"
  $DOCKER run --rm -v "$SRC":/src -w /src golang:1.24 rm -rf vendor
fi

# 4. Firewall: SSH, HTTP (certificate challenge), HTTPS
if command -v ufw >/dev/null 2>&1; then
  sudo ufw allow OpenSSH >/dev/null; sudo ufw allow 80/tcp >/dev/null
  sudo ufw allow 443/tcp >/dev/null; sudo ufw allow 443/udp >/dev/null
fi

# 5. Start chain + Caddy
echo "==> Starting the dev chain"
$DOCKER compose --env-file "$ENV_FILE" -f "$HERE/docker-compose.yml" up -d

echo "==> Waiting for the first blocks"
for _ in $(seq 1 60); do
  h=$(curl -s http://127.0.0.1:36657/status | sed -n 's/.*"latest_block_height":"\([0-9]*\)".*/\1/p')
  if [ -n "${h:-}" ] && [ "$h" -gt 1 ]; then echo "    height $h"; break; fi
  sleep 5
done

echo
echo "Done. Check from any machine with:  bash devnet/check.sh"
echo "  RPC:  https://rpc.$DEVNET_DOMAIN"
echo "  REST: https://api.$DEVNET_DOMAIN"
