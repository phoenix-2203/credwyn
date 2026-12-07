#!/bin/sh
# Entrypoint for the Credwyn devnet: me-hub's own init, a one-time bootstrap (issue #10), then the node.
set -eu
HOME_DIR="$HOME/.mechain"
GENESIS="$HOME_DIR/config/genesis.json"
DONE="$HOME_DIR/credwyn-bootstrap.done"

if [ ! -f "$GENESIS" ]; then
  /scripts/setup_local_docker.sh
  # the experience validator never signs, so never jail validators for downtime on this devnet
  tmp=$(mktemp)
  jq '.app_state.slashing.params.min_signed_per_window = "0.000000000000000000"' "$GENESIS" > "$tmp" && mv "$tmp" "$GENESIS"
fi

# This node is the only one running, but the validator set has two members (see bootstrap.sh). CometBFT
# would then start in block-sync mode and wait forever for a peer, so go straight to consensus.
sed -i 's/^block_sync = true/block_sync = false/' "$HOME_DIR/config/config.toml"

if [ ! -f "$DONE" ]; then
  med start --home "$HOME_DIR" &
  node=$!
  until med status 2>/dev/null | grep -q '"latest_block_height":"[2-9]\|"latest_block_height":"[1-9][0-9]'; do sleep 2; done
  /credwyn/bootstrap.sh
  touch "$DONE"
  kill "$node"
  wait "$node" || true
fi

exec med start --home "$HOME_DIR"
