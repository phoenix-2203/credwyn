#!/usr/bin/env node
// Keeper (QUESTIONS.md Q06): marks overdue Credwyn loans as defaulted. Anyone may do this once a loan's grace
// period has ended (due_at + grace_seconds); until someone does, the loan stays "open" and a late repayment
// would count as late instead of a default.
//
//   node scripts/seed/keeper.mjs --network devnet [--judge] [--dry-run] [--delay-minutes N] [--address]
//
// --delay-minutes N  wait N minutes past the end of the grace period before marking (gives people time to mark it by
//                    hand, as in the tester guide's keeper role). Default 0.
// --address          print the keeper wallet's address (to fund it on the faucet) and exit.
// --init-wallet      if .env has no KEEPER_MNEMONIC, make a new wallet and append it there (the words are never
//                    printed), then print its address.
//
// Finds every ME ID that borrowed from the pool (wasm borrow events), checks each one's current loan, and sends
// mark_default for the overdue ones. Signs with KEEPER_MNEMONIC from the repo's .env (any funded plain-secp256k1
// wallet; each mark costs a small fee). On the VPS, run it every 10 minutes from cron, for example:
//   */10 * * * * cd ~/credwyn && node scripts/seed/keeper.mjs --network devnet >> ~/keeper.log 2>&1
// or install it as a systemd timer with app/deploy/keeper.sh.
import { appendFileSync, chmodSync, existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CosmWasmClient, SigningCosmWasmClient } from "@cosmjs/cosmwasm-stargate";
import { DirectSecp256k1HdWallet } from "@cosmjs/proto-signing";
import { GasPrice } from "@cosmjs/stargate";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const network = argv[argv.indexOf("--network") + 1] && argv.includes("--network") ? argv[argv.indexOf("--network") + 1] : "devnet";
const judge = argv.includes("--judge");
const dryRun = argv.includes("--dry-run");
const delayIdx = argv.indexOf("--delay-minutes");
const delaySeconds = delayIdx >= 0 ? Math.max(0, Number(argv[delayIdx + 1]) || 0) * 60 : 0;
const showAddress = argv.includes("--address");
const initWallet = argv.includes("--init-wallet");

function loadEnv(path) {
  if (!existsSync(path)) return {};
  return Object.fromEntries(readFileSync(path, "utf8").split("\n")
    .map(l => l.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)).filter(Boolean)
    .map(m => [m[1], m[2].replace(/^(['"])(.*)\1$/, "$2")]));
}

/** ME IDs that ever borrowed from `pool`, from its wasm borrow events. */
export async function borrowerDids(client, pool) {
  const txs = await client.searchTx(`wasm._contract_address='${pool}' AND wasm.action='borrow'`);
  const dids = new Set();
  for (const tx of txs) for (const ev of tx.events) {
    if (!ev.type.startsWith("wasm")) continue;
    const get = k => ev.attributes.find(a => a.key === k)?.value;
    if (get("_contract_address") === pool && get("action") === "borrow" && get("did")) dids.add(get("did"));
  }
  return [...dids];
}

async function keeperWallet() {
  const env = { ...loadEnv(resolve(ROOT, ".env")), ...process.env };
  const mnemonic = env.KEEPER_MNEMONIC || env.DEPLOYER_MNEMONIC;
  if (!mnemonic) throw new Error("Set KEEPER_MNEMONIC (a funded plain-secp256k1 test wallet) in .env");
  const wallet = await DirectSecp256k1HdWallet.fromMnemonic(mnemonic, { prefix: "me" });
  const [{ address }] = await wallet.getAccounts();
  return { wallet, address };
}

async function main() {
  if (initWallet) {
    const envPath = resolve(ROOT, ".env");
    if (!loadEnv(envPath).KEEPER_MNEMONIC) {
      const w = await DirectSecp256k1HdWallet.generate(24, { prefix: "me" });
      const prefix = existsSync(envPath) && !readFileSync(envPath, "utf8").endsWith("\n") ? "\n" : "";
      appendFileSync(envPath, `${prefix}# Credwyn keeper wallet (test wallet; made by keeper.mjs --init-wallet)\nKEEPER_MNEMONIC="${w.mnemonic}"\n`);
      chmodSync(envPath, 0o600);
    }
    console.log((await keeperWallet()).address);
    return;
  }
  if (showAddress) { console.log((await keeperWallet()).address); return; }
  const dep = JSON.parse(readFileSync(resolve(ROOT, `deployments/${network}.json`), "utf8"));
  const pool = judge ? dep.judge_pool?.address : dep.pool.address;
  if (!pool) throw new Error(`no ${judge ? "judge pool" : "pool"} in deployments/${network}.json`);
  const ro = await CosmWasmClient.connect(dep.rpc);
  const now = Math.floor(Date.parse((await ro.getBlock()).header.time) / 1000);

  const overdue = [];
  for (const did of await borrowerDids(ro, pool)) {
    const loan = await ro.queryContractSmart(pool, { loan: { did } });
    if (loan && loan.status === "open" && now > Number(loan.default_at) + delaySeconds) overdue.push(loan);
  }
  const stamp = new Date(now * 1000).toISOString();
  if (!overdue.length) { console.log(`${stamp} ${network}${judge ? " judge" : ""}: no overdue loans`); return; }
  if (dryRun) {
    for (const l of overdue) console.log(`${stamp} would mark ME ID ${l.did} loan ${l.loan_id} (${Number(l.amount) / 1e8} MEC)`);
    return;
  }

  const { wallet, address } = await keeperWallet();
  const signer = await SigningCosmWasmClient.connectWithSigner(dep.rpc, wallet, { gasPrice: GasPrice.fromString("0.1umec") });
  for (const l of overdue) {
    try {
      const r = await signer.execute(address, pool, { mark_default: { did: l.did } }, "auto");
      console.log(`${stamp} marked ME ID ${l.did} loan ${l.loan_id} defaulted (${Number(l.amount) / 1e8} MEC) tx ${r.transactionHash}`);
    } catch (e) {
      // someone else may have marked it, or the borrower repaid in between
      console.log(`${stamp} skipped ME ID ${l.did}: ${String(e.message ?? e).slice(0, 160)}`);
    }
  }
}

main().catch(e => { console.error(e.message ?? e); process.exit(1); });
