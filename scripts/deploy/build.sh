#!/usr/bin/env bash
# Builds the three Credwyn contracts for the ME chain into artifacts/, with checksums.
# Rust 1.81 on purpose: the chain's wasmvm 1.4.1 rejects wasm from Rust 1.82+ (QUESTIONS.md P00).
set -euo pipefail
cd "$(dirname "$0")/../.."

TOOLCHAIN="${RUST_TOOLCHAIN:-1.81.0}"
CONTRACTS=(credwyn-passport credwyn-pool credwyn-partner-demo)

if ! rustup run "$TOOLCHAIN" rustc --version >/dev/null 2>&1; then
  echo "Rust $TOOLCHAIN is missing: rustup toolchain install $TOOLCHAIN --target wasm32-unknown-unknown" >&2
  exit 1
fi

mkdir -p artifacts
for c in "${CONTRACTS[@]}"; do
  echo "building $c"
  # One crate per build so features don't merge across contracts.
  RUSTFLAGS='-C link-arg=-s' cargo "+$TOOLCHAIN" build -q --release --locked \
    --target wasm32-unknown-unknown -p "$c"
  cp "target/wasm32-unknown-unknown/release/${c//-/_}.wasm" "artifacts/${c//-/_}.wasm"
done

(cd artifacts && sha256sum credwyn_*.wasm > checksums.txt && cat checksums.txt)
ls -l artifacts/credwyn_*.wasm | awk '{print $5, $9}'
