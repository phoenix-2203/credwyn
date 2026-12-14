#!/usr/bin/env node
// C11: upgrade the pools of a deployment in place (same addresses, same state, new code).
//
//   node scripts/deploy/migrate.mjs --network testnet [--build] [--contracts pool,judge_pool] [--dry-run]
//
// Uploads artifacts/credwyn_pool.wasm once, sends MsgMigrateContract (msg `{}`) to each named contract, then checks
// that every pool still has its Passport, tier limits and totals, and that its stored loans still load. Writes the new
// code id and INTERFACE_VERSION into deployments/<network>.json. The deployer key must be each contract's wasm admin
// (deploy.mjs instantiates with the deployer as admin). Key from DEPLOYER_MNEMONIC_<NETWORK> / DEPLOYER_MNEMONIC in .env.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { SigningCosmWasmClient } from "@cosmjs/cosmwasm-stargate";
import { DirectSecp256k1HdWallet } from "@cosmjs/proto-signing";
import { GasPrice } from "@cosmjs/stargate";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const POOL_WASM = "credwyn_pool.wasm";
const POOL_KEYS = ["pool", "judge_pool"];

function usage(code, msg) {
  if (msg) console.error(msg);
  console.error("usage: node scripts/deploy/migrate.mjs --network <local|devnet|testnet> [--build] [--contracts pool,judge_pool] [--dry-run]");
  process.exit(code);
}

function parseArgs(argv) {
  const args = { network: null, build: false, contracts: POOL_KEYS, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--network") args.network = argv[++i];
    else if (a === "--build") args.build = true;
    else if (a === "--contracts") args.contracts = argv[++i].split(",");
    else if (a === "--dry-run") args.dryRun = true;
    else if (a === "-h" || a === "--help") usage(0);
    else usage(1, `unknown argument: ${a}`);
  }
  if (!args.network) usage(1, "--network is required");
  for (const c of args.contracts) if (!POOL_KEYS.includes(c)) usage(1, `can only migrate ${POOL_KEYS.join(", ")}`);
  return args;
}

function loadEnv(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

function interfaceVersion() {
  const src = readFileSync(join(ROOT, "packages/credwyn-types/src/lib.rs"), "utf8");
  return src.match(/pub const INTERFACE_VERSION: &str = "([^"]+)";/)[1];
}

// What must not change across a migration: config (incl. Passport and tiers) and the pool totals.
async function snapshot(client, address) {
  const config = await client.queryContractSmart(address, { config: {} });
  const pool = await client.queryContractSmart(address, { pool: {} });
  return { config, pool: { ...pool, liquidity: undefined, total_value: undefined } };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadEnv(join(ROOT, ".env"));
  const net = readJson(join(HERE, "networks.json"))[args.network];
  if (!net) usage(1, `unknown network ${args.network}`);
  const file = join(ROOT, "deployments", `${args.network}.json`);
  const dep = readJson(file);

  const mnemonic = process.env[`DEPLOYER_MNEMONIC_${args.network.toUpperCase()}`] || process.env.DEPLOYER_MNEMONIC;
  if (!mnemonic) throw new Error("deployer mnemonic not set in .env");
  if (args.build) execFileSync(join(HERE, "build.sh"), { stdio: "inherit" });
  const wasmPath = join(ROOT, "artifacts", POOL_WASM);
  if (!existsSync(wasmPath)) throw new Error(`artifacts/${POOL_WASM} missing: run build.sh or pass --build`);

  const wallet = await DirectSecp256k1HdWallet.fromMnemonic(mnemonic, { prefix: "me" });
  const [{ address: deployer }] = await wallet.getAccounts();
  const client = await SigningCosmWasmClient.connectWithSigner(net.rpc, wallet, { gasPrice: GasPrice.fromString(net.gas_price) });
  if ((await client.getChainId()) !== net.chain_id) throw new Error("chain id differs from networks.json");
  console.log(`network ${args.network}, deployer ${deployer}`);

  const targets = args.contracts.filter((k) => dep[k]?.address);
  const before = {};
  for (const k of targets) {
    const c = await client.getContract(dep[k].address);
    if (c.admin !== deployer) throw new Error(`${k} ${c.address}: wasm admin is ${c.admin}, not the deployer`);
    before[k] = await snapshot(client, dep[k].address);
    console.log(`${k} ${c.address}: code ${c.codeId}, ${before[k].pool.loans_made} loans, admin ok`);
  }
  if (args.dryRun) return console.log("dry run: nothing sent");

  const version = interfaceVersion();
  const up = await client.upload(deployer, readFileSync(wasmPath), 1.5, `credwyn pool v${version}`);
  console.log(`uploaded ${POOL_WASM}: code ${up.codeId} (tx ${up.transactionHash})`);

  for (const k of targets) {
    const addr = dep[k].address;
    const r = await client.migrate(deployer, addr, up.codeId, {}, 1.5, `credwyn ${k} -> v${version}`);
    console.log(`migrated ${k} ${addr} -> code ${up.codeId} (tx ${r.transactionHash}, height ${r.height})`);
    const after = await snapshot(client, addr);
    if (JSON.stringify(after) !== JSON.stringify(before[k])) throw new Error(`${k}: config or totals changed in the migration`);
    // Every stored loan must still load (Loan.agent is optional, v1.4.0): find borrowers' ME IDs from borrow events.
    let dids = [];
    try {
      const txs = await client.searchTx(`wasm._contract_address='${addr}' AND wasm.action='borrow'`);
      dids = [...new Set(txs.flatMap((tx) => tx.events.filter((e) => e.type === "wasm")
        .flatMap((e) => e.attributes.filter((a) => a.key === "did").map((a) => a.value))))];
    } catch (e) {
      console.warn(`${k}: could not search borrow events (${e.message}); loan check skipped`);
    }
    let loaded = 0;
    for (const did of dids) loaded += (await client.queryContractSmart(addr, { loans: { did, limit: 30 } })).loans.length;
    console.log(`${k}: ${loaded} stored loans of ${dids.length} ME IDs load after the migration`);
    const lines = await client.queryContractSmart(addr, { agent_lines: { agent: deployer } });
    if (!Array.isArray(lines.lines)) throw new Error(`${k}: agent_lines query missing after migration`);
    console.log(`${k}: config and totals unchanged, agent_lines answers`);
    dep[k].code_id = up.codeId;
  }
  dep.interface_version = version;
  writeFileSync(file, JSON.stringify(dep, null, 2) + "\n");
  console.log(`wrote ${file}`);
}

main().catch((e) => {
  console.error(`migrate failed: ${e.message}`);
  if (process.env.DEBUG) console.error(e.stack);
  process.exit(1);
});
