#!/usr/bin/env bash
# Regenerates schema/ from packages/credwyn-types. CI runs this and fails if schema/ changes,
# so commit the result whenever the types change.
set -euo pipefail
cd "$(dirname "$0")/../.."
rm -f schema/*.json
cargo run -q -p credwyn-types --bin schema
