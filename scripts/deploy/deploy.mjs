#!/usr/bin/env node
// C7: one command to put Credwyn on a network.
//
//   node scripts/deploy/deploy.mjs --network devnet [--build] [--no-judge] [--force]
//
// Uploads the three contracts from artifacts/ (run build.sh first, or pass --build), instantiates the
// Passport, the pool and the partner demo, plus a separate judge set (judge Passport, judge pool with
// judge-mode durations, judge partner demo: QUESTIONS.md Q09), makes each pool its own Passport's only
// writer, checks the result, and writes deployments/<network>.json for the app.
// Pool settings come from config/credwyn.default.json; endpoints from scripts/deploy/networks.json.
// The deployer key comes from DEPLOYER_MNEMONIC in the repo's .env (never committed).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { SigningCosmWasmClient } from "@cosmjs/cosmwasm-stargate";
import { DirectSecp256k1HdWallet } from "@cosmjs/proto-signing";
import { GasPrice } from "@cosmjs/stargate";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const PREFIX = "me";
const KYC_LEVELS = ["KYC_LEVEL_NONE", "KYC_LEVEL_ONE", "KYC_LEVEL_TWO", "KYC_LEVEL_THREE", "KYC_LEVEL_FOUR"];
const WASM = {
  passport: "credwyn_passport.wasm",
  pool: "credwyn_pool.wasm",
  partner_demo: "credwyn_partner_demo.wasm",
};

function parseArgs(argv) {
  const args = { network: null, build: false, judge: true, force: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--network") args.network = argv[++i];
    else if (a === "--build") args.build = true;
    else if (a === "--no-judge") args.judge = false;
    else if (a === "--force") args.force = true;
    else if (a === "-h" || a === "--help") usage(0);
    else usage(1, `unknown argument: ${a}`);
  }
  if (!args.network) usage(1, "--network is required");
  return args;
}

function usage(code, msg) {
  if (msg) console.error(msg);
  console.error("usage: node scripts/deploy/deploy.mjs --network <local|devnet|testnet> [--build] [--no-judge] [--force]");
  process.exit(code);
}

// Minimal .env reader: KEY=value lines, optional quotes. No dependency, no echoing of values.
function loadEnv(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function interfaceVersion() {
  const src = readFileSync(join(ROOT, "packages/credwyn-types/src/lib.rs"), "utf8");
  const m = src.match(/pub const INTERFACE_VERSION: &str = "([^"]+)";/);
  if (!m) throw new Error("INTERFACE_VERSION not found in packages/credwyn-types/src/lib.rs");
  return m[1];
}

function kycLevel(name) {
  const n = KYC_LEVELS.indexOf(name);
  if (n < 0) throw new Error(`config min_kyc_level ${name} is not one of ${KYC_LEVELS.join(", ")}`);
  return n;
}

// Pool instantiate message from the shared config. `durations` overrides min/max/grace for judge mode.
function poolMsg(cfg, admin, passport, durations = {}) {
  return {
    admin,
    passport,
    denom: cfg.denom,
    min_kyc_level: kycLevel(cfg.min_kyc_level),
    tier_limits: cfg.tier_limits_umec,
    fee_bps: cfg.fee_bps,
    grace_seconds: durations.grace_seconds ?? cfg.grace_seconds,
    min_duration_seconds: durations.min_duration_seconds ?? cfg.min_duration_seconds,
    max_duration_seconds: durations.max_duration_seconds ?? cfg.max_duration_seconds,
    boost_bps: cfg.boost_bps,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadEnv(join(ROOT, ".env"));

  const networks = readJson(join(HERE, "networks.json"));
  const net = networks[args.network];
  if (!net || args.network.startsWith("_")) usage(1, `unknown network ${args.network}; see scripts/deploy/networks.json`);
  if (net.rpc.startsWith("TODO")) throw new Error(`networks.json has no RPC for ${args.network} yet`);

  const out = join(ROOT, "deployments", `${args.network}.json`);
  if (existsSync(out) && !args.force) {
    throw new Error(`${out} exists; pass --force to deploy a fresh set and replace it`);
  }

  // A per-network key (e.g. DEPLOYER_MNEMONIC_TESTNET) wins over the shared DEPLOYER_MNEMONIC.
  const perNetwork = `DEPLOYER_MNEMONIC_${args.network.toUpperCase()}`;
  const mnemonic = process.env[perNetwork] || process.env.DEPLOYER_MNEMONIC;
  if (!mnemonic) {
    throw new Error(`${perNetwork} / DEPLOYER_MNEMONIC is not set (put it in the repo's .env; see scripts/deploy/env.example)`);
  }

  if (args.build) execFileSync(join(HERE, "build.sh"), { stdio: "inherit" });
  for (const f of Object.values(WASM)) {
    if (!existsSync(join(ROOT, "artifacts", f))) throw new Error(`artifacts/${f} missing: run scripts/deploy/build.sh or pass --build`);
  }

  const cfg = readJson(join(ROOT, "config", "credwyn.default.json"));
  const version = interfaceVersion();

  const wallet = await DirectSecp256k1HdWallet.fromMnemonic(mnemonic, { prefix: PREFIX });
  const [{ address: deployer }] = await wallet.getAccounts();
  const client = await SigningCosmWasmClient.connectWithSigner(net.rpc, wallet, {
    gasPrice: GasPrice.fromString(net.gas_price),
  });
  const chainId = await client.getChainId();
  if (chainId !== net.chain_id) throw new Error(`RPC reports chain ${chainId}, networks.json expects ${net.chain_id}`);
  const balance = await client.getBalance(deployer, cfg.denom);
  console.log(`network ${args.network} (${chainId}), deployer ${deployer}, balance ${balance.amount} ${cfg.denom}`);
  const admin = process.env.CREDWYN_ADMIN || deployer;

  const fee = 1.5; // gas multiplier on simulated gas
  const codes = {};
  for (const [name, file] of Object.entries(WASM)) {
    const wasm = readFileSync(join(ROOT, "artifacts", file));
    const r = await client.upload(deployer, wasm, fee, `credwyn ${name} v${version}`);
    codes[name] = r.codeId;
    console.log(`uploaded ${file}: code ${r.codeId} (tx ${r.transactionHash})`);
  }

  const inst = async (codeId, msg, label) => {
    const r = await client.instantiate(deployer, codeId, msg, label, fee, { admin });
    console.log(`instantiated ${label}: ${r.contractAddress}`);
    return { code_id: codeId, address: r.contractAddress };
  };

  // Instantiate with the deployer as Passport admin so it can add the writers, then hand over if needed.
  const passport = await inst(codes.passport, { admin: deployer }, "credwyn-passport");
  const pool = await inst(codes.pool, poolMsg(cfg, admin, passport.address), "credwyn-pool");
  const partner = await inst(codes.partner_demo, { passport: passport.address }, "credwyn-partner-demo");

  // Judge mode (QUESTIONS.md Q09 = B): its own Passport, so tiers earned with minutes-long loans never count
  // in the main pool, plus a partner demo reading it for the badge.
  let judge = null;
  if (args.judge && net.judge_pool) {
    const jPassport = await inst(codes.passport, { admin: deployer }, "credwyn-judge-passport");
    const jPool = await inst(codes.pool, poolMsg(cfg, admin, jPassport.address, cfg.judge_mode), "credwyn-judge-pool");
    const jPartner = await inst(codes.partner_demo, { passport: jPassport.address }, "credwyn-judge-partner-demo");
    judge = { passport: jPassport, pool: jPool, partner: jPartner };
  }

  // [passport, its pool, its partner demo] for the main set and the judge set.
  const sets = [[passport, pool, partner]];
  if (judge) sets.push([judge.passport, judge.pool, judge.partner]);

  for (const [pp, pl] of sets) {
    await client.execute(deployer, pp.address, { add_writer: { addr: pl.address } }, fee);
    console.log(`added writer ${pl.address} to ${pp.address}`);
    if (admin !== deployer) {
      await client.execute(deployer, pp.address, { update_admin: { admin } }, fee);
      console.log(`passport ${pp.address} admin -> ${admin}`);
    }
  }

  // Check what we deployed before writing the file the app reads.
  for (const [pp, pl, pa] of sets) {
    const writers = (await client.queryContractSmart(pp.address, { writers: {} })).writers;
    if (JSON.stringify(writers) !== JSON.stringify([pl.address])) {
      throw new Error(`Passport ${pp.address} writers are ${writers}, expected only ${pl.address}`);
    }
    const poolCfg = await client.queryContractSmart(pl.address, { config: {} });
    if (poolCfg.passport !== pp.address) throw new Error(`pool ${pl.address} points at the wrong Passport`);
    if (JSON.stringify(poolCfg.tier_limits) !== JSON.stringify(cfg.tier_limits_umec)) {
      throw new Error(`pool tier_limits ${poolCfg.tier_limits} differ from config`);
    }
    const partnerCfg = await client.queryContractSmart(pa.address, { config: {} });
    if (partnerCfg.passport !== pp.address) throw new Error(`partner demo ${pa.address} points at the wrong Passport`);
  }

  const deployment = {
    network: args.network,
    chain_id: chainId,
    rpc: net.rpc,
    rest: net.rest,
    explorer: net.explorer ?? null,
    interface_version: version,
    passport,
    pool,
    partner_demo: partner,
    judge_pool: judge?.pool ?? null,
    ...(judge ? { judge_passport: judge.passport, judge_partner_demo: judge.partner } : {}),
    deployed_at: Math.floor(Date.now() / 1000),
  };
  writeFileSync(out, JSON.stringify(deployment, null, 2) + "\n");
  console.log(`wrote ${out}`);
}

main().catch((e) => {
  console.error(`deploy failed: ${e.message}`);
  process.exit(1);
});
