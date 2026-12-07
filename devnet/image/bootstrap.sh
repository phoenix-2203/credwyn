#!/bin/sh
# One-time chain setup the devnet needs on top of me-hub's genesis (issue #10). Safe to run again.
#  1. An EXPERIENCE_REGION validator: ME Hub's KYC approval pays a reward through it
#     (x/wstaking kyc_reward.go). Without it, `med tx kyc approve` fails with "experience region not exist".
#     Its node never runs; it holds 1% of the voting power, so the real validator keeps making blocks.
#  2. Fixed-deposit terms for me_earth (1, 7, 30, 90 days at 5%), so test ME IDs can open deposits
#     for the savings boost. Terms are in days (x/wstaking TermToDuration).
# Both are signed by global_dao, the only account allowed to do them.
set -eu
KR="--keyring-backend=test"
CHAIN="--chain-id=${CHAIN_ID:-mechain_2404-1}"
FEES="--gas=1000000 --fees=1000000umec"

send() { # send a tx, wait for it, fail loudly on a non-zero code
  out=$(med tx "$@" "$KR" "$CHAIN" $FEES -y -o json)
  hash=$(echo "$out" | sed -n 's/.*"txhash":"\([A-F0-9]*\)".*/\1/p')
  [ -n "$hash" ] || { echo "broadcast failed: $out"; exit 1; }
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    sleep 2
    res=$(med q tx "$hash" -o json 2>/dev/null) && break
  done
  code=$(echo "$res" | sed -n 's/.*"code":\([0-9]*\).*/\1/p' | head -1)
  [ "$code" = "0" ] || { echo "tx failed (code $code): $(echo "$res" | grep -o '"raw_log":"[^"]\{0,300\}')"; exit 1; }
}

if med q staking regions -o json | grep -q '"regionId":"experience_region"'; then
  echo "experience_region exists"
else
  echo "creating experience_region validator"
  med keys show exp_region "$KR" >/dev/null 2>&1 || med keys add exp_region "$KR" >/dev/null 2>&1
  exp_addr=$(med keys show exp_region -a "$KR")
  tmp_home=$(mktemp -d)
  med init exp-region "$CHAIN" --home "$tmp_home" >/dev/null 2>&1
  pubkey=$(med tendermint show-validator --home "$tmp_home")
  rm -rf "$tmp_home"
  send staking create-experience-node --from global_dao --validator-address "$exp_addr" --pubkey "$pubkey" \
    --amount 100000000000000umec --region-id experience_region --moniker exp-region \
    --commission-rate 0.1 --commission-max-rate 0.2 --commission-max-change-rate 0.01
fi

cfgs=$(med q staking show-fixed-deposit-cfg me_earth -o json)
for term in 1 7 30 90; do
  if echo "$cfgs" | grep -q "\"term\":\"$term\""; then
    echo "deposit term $term days exists"
  else
    echo "adding deposit term $term days"
    send staking new-fixed-deposit-cfg me_earth "$term" 0.05 --from global_dao
  fi
done
echo "bootstrap done"
