#!/usr/bin/env bash
# Run the Credwyn keeper on this server: every 10 minutes it marks main-pool loans that are past their grace period
# as defaulted (scripts/seed/keeper.mjs). The contract lets anyone do this; the keeper makes sure someone always does.
# Usage (as root, from the repo checkout on the VPS):
#   NETWORK=testnet bash app/deploy/keeper.sh              # install or update the timer
#   NETWORK=testnet DELAY_MINUTES=180 bash app/deploy/keeper.sh   # wait 3 hours after the grace before marking
#   bash app/deploy/keeper.sh status | logs | stop
# Needs KEEPER_MNEMONIC (a plain-secp256k1 test wallet with a little MEC for fees) in the repo's .env. The first run
# without it prints how to make one. The judge pool is left alone: judges mark defaults by hand there.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
NETWORK="${NETWORK:-testnet}"
DELAY_MINUTES="${DELAY_MINUTES:-0}"
UNIT=credwyn-keeper

case "${1:-install}" in
  status) systemctl list-timers "$UNIT.timer" --no-pager; systemctl status "$UNIT.service" --no-pager || true; exit 0 ;;
  logs) journalctl -u "$UNIT.service" -n 50 --no-pager; exit 0 ;;
  stop) systemctl disable --now "$UNIT.timer"; echo "Keeper stopped."; exit 0 ;;
  install) ;;
  *) echo "Usage: bash app/deploy/keeper.sh [install|status|logs|stop]"; exit 1 ;;
esac

command -v node >/dev/null || { echo "Node.js is not installed."; exit 1; }
[ -f "$ROOT/deployments/$NETWORK.json" ] || { echo "Missing deployments/$NETWORK.json."; exit 1; }

echo "==> Installing script packages"
(cd "$ROOT/scripts/seed" && npm ci --no-audit --no-fund >/dev/null)

if ! grep -q '^KEEPER_MNEMONIC=' "$ROOT/.env" 2>/dev/null; then
  cat <<MSG
No KEEPER_MNEMONIC in $ROOT/.env yet. To make one:
  1. Open the app, Connect, Create a test wallet. Write down its 24 words and copy its address.
  2. Claim MEC for that address on https://www.mec.me/en-US/faucet (it needs no ME ID).
  3. Add this line to $ROOT/.env (the file is git-ignored; never commit it):
       KEEPER_MNEMONIC="the twenty four words"
  4. Run this script again.
MSG
  exit 1
fi
chmod 600 "$ROOT/.env"

ADDRESS="$(cd "$ROOT" && node scripts/seed/keeper.mjs --address)"
echo "==> Keeper wallet: $ADDRESS"
echo "==> Checking the pool (dry run)"
(cd "$ROOT" && node scripts/seed/keeper.mjs --network "$NETWORK" --delay-minutes "$DELAY_MINUTES" --dry-run)

cat > "/etc/systemd/system/$UNIT.service" <<UNITFILE
[Unit]
Description=Credwyn keeper: mark overdue loans as defaulted ($NETWORK)
After=network-online.target

[Service]
Type=oneshot
WorkingDirectory=$ROOT
ExecStart=$(command -v node) scripts/seed/keeper.mjs --network $NETWORK --delay-minutes $DELAY_MINUTES
TimeoutStartSec=300
UNITFILE

cat > "/etc/systemd/system/$UNIT.timer" <<UNITFILE
[Unit]
Description=Run the Credwyn keeper every 10 minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=10min
Persistent=true

[Install]
WantedBy=timers.target
UNITFILE

systemctl daemon-reload
systemctl enable --now "$UNIT.timer"
echo "==> Keeper runs every 10 minutes on $NETWORK and marks loans ${DELAY_MINUTES} minutes after their grace period ends."
echo "    Logs: bash app/deploy/keeper.sh logs    Stop: bash app/deploy/keeper.sh stop"
