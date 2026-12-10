#!/usr/bin/env bash
# Build the Credwyn app as static files and serve it from the VPS's existing Caddy. Two sites:
#   https://app.credwyn.<domain>   real mode on the network below (needs deployments/<network>.json)
#   https://demo.credwyn.<domain>  mock mode: simulated pool in the browser, guided judge steps, no wallet needed
# Usage (as root, from the repo checkout on the VPS):
#   bash app/deploy/setup.sh            # network defaults to devnet
#   NETWORK=testnet bash app/deploy/setup.sh
# Re-run after every `git pull` to publish the new version.
# What it changes outside the repo:
#   - writes the built files to /var/www/credwyn-app and /var/www/credwyn-demo
#   - writes /etc/caddy/credwyn-app.caddy and adds one `import` line to /etc/caddy/Caddyfile
#     (backup first; validated before reload; restored if validation fails)
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
APP="$(cd "$HERE/.." && pwd)"
ROOT="$(cd "$APP/.." && pwd)"
NETWORK="${NETWORK:-devnet}"
CADDY_MAIN=/etc/caddy/Caddyfile
CADDY_SITE=/etc/caddy/credwyn-app.caddy
WWW_APP=/var/www/credwyn-app
WWW_DEMO=/var/www/credwyn-demo

# the domain is the same one the devnet uses
if [ -z "${DOMAIN:-}" ] && [ -f "$ROOT/devnet/devnet.env" ]; then
  DOMAIN="$(sed -n 's/^DEVNET_DOMAIN=//p' "$ROOT/devnet/devnet.env" | tr -d '"'"'" | head -1)"
fi
: "${DOMAIN:?set DOMAIN (e.g. 104-251-218-80.sslip.io) or create devnet/devnet.env}"
APP_URL="https://app.credwyn.$DOMAIN"
DEMO_URL="https://demo.credwyn.$DOMAIN"

[ -f "$ROOT/deployments/$NETWORK.json" ] || { echo "Missing deployments/$NETWORK.json (CHAIN commits it; or copy it in by hand)."; exit 1; }
command -v node >/dev/null || { echo "Node.js is not installed."; exit 1; }
command -v caddy >/dev/null || { echo "Caddy is not installed (expected the systemd caddy.service)."; exit 1; }

echo "==> Installing app packages"
(cd "$APP" && npm ci --no-audit --no-fund)

build() { # $1 = mode, $2 = target dir
  echo "==> Building $1 mode"
  rm -rf "$APP/out"
  local log="/tmp/credwyn-app-build-$1.log"
  if ! (cd "$APP" && CREDWYN_EXPORT=1 NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_CREDWYN_CLIENT="$1" NEXT_PUBLIC_CREDWYN_NETWORK="$NETWORK" \
    NEXT_PUBLIC_CREDWYN_DEMO_URL="$DEMO_URL" NEXT_PUBLIC_CREDWYN_LIVE_URL="$APP_URL" \
    npx next build >"$log" 2>&1); then
    echo "Build failed ($1 mode). Last lines of $log:"; tail -25 "$log"
    echo "The sites still serve the previous version."; exit 1
  fi
  rm -rf "$2.new" && mkdir -p "$(dirname "$2")" && cp -r "$APP/out" "$2.new"
  rm -rf "$2.old" && { [ -d "$2" ] && mv "$2" "$2.old" || true; } && mv "$2.new" "$2" && rm -rf "$2.old"
  echo "    $2 ($(du -sh "$2" | cut -f1))"
}
build real "$WWW_APP"
build mock "$WWW_DEMO"
rm -rf "$APP/out"

echo "==> Adding app.credwyn.$DOMAIN and demo.credwyn.$DOMAIN to Caddy"
sed -e "s/{\$DOMAIN}/$DOMAIN/g" -e "s#{\$WWW_APP}#$WWW_APP#g" -e "s#{\$WWW_DEMO}#$WWW_DEMO#g" \
  "$HERE/credwyn-app.caddy" > "$CADDY_SITE"
IMPORT_LINE="import $CADDY_SITE"
backup=""
if ! grep -qxF "$IMPORT_LINE" "$CADDY_MAIN"; then
  backup="$CADDY_MAIN.bak-credwyn-app-$(date +%Y%m%d%H%M%S)"
  cp "$CADDY_MAIN" "$backup"
  printf '\n%s\n' "$IMPORT_LINE" >> "$CADDY_MAIN"
  echo "    added import line (backup: $backup)"
fi
if ! caddy validate --config "$CADDY_MAIN" --adapter caddyfile >/dev/null 2>&1; then
  echo "Caddy config did not validate:"
  caddy validate --config "$CADDY_MAIN" --adapter caddyfile 2>&1 | tail -5 || true
  if [ -n "$backup" ]; then cp "$backup" "$CADDY_MAIN"; echo "Restored $CADDY_MAIN from $backup."; fi
  exit 1
fi
systemctl reload caddy

echo
echo "Done. Certificates can take a minute on the first run."
echo "  Live ($NETWORK): $APP_URL"
echo "  Demo (mock):     $DEMO_URL"
