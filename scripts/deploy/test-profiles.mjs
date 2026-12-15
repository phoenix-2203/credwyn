#!/usr/bin/env node
// C12: automated test profiles. Three test wallets play the roles from the tester guide on the public testnet's
// judge set (minutes-long loans). Each run picks one profile, records every transaction with run-records.mjs and adds
// a line to deployments/runs/test-log.md.
//
//   node scripts/deploy/test-profiles.mjs [--profile <name>|--random] [--network testnet] [--dry-run] [--list]
//
// Profiles (wallets in .env, never committed; addresses and ME IDs in config/test-wallets.json). The deploy wallet takes
// no part (--test-wallets): A tops up its agent D, B marks defaults, C is the "new wallet" a defaulter tries.
//   climber      wallet A (KYC 2)    borrow ≥ half the limit, second loan refused, repay on time → tier + 1
//   late-payer   wallet A (KYC 2)    borrow, miss due + grace, marked defaulted, refused, repays → tier back to 0
//   agent-owner  wallet A (KYC 2)    delegates to its agent wallet D, the agent borrows and repays → tier + 1, revoke
//   kyc1-lender  wallet B (KYC 1)    refused (KycTooLow), then lends 0.05 MEC: lending needs no ME ID
//   no-id-lender wallet C (no ME ID) refused (NoMeId), then lends 0.05 MEC
// For the user-like random runs see test-users.mjs. --random here picks one profile, but A plays late-payer once it is at the top tier, so its tier keeps cycling.
//
// These are the team's TEST wallets, run by a script: never real users. Their ME IDs are listed in
// config/test-wallets.json so the app can keep them out of the real-user count (QUESTIONS.md Q14).
// Exits 1 if any step did not do what its story expects.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const LOG = join(ROOT, "deployments", "runs", "test-log.md");

const PROFILES = {
  climber: { wallet: "A", key: "BORROWER", args: ["--only", "climb", "--loan", "1"],
    role: "a borrower repays on time and climbs a tier" },
  "late-payer": { wallet: "A", key: "BORROWER", needs: ["KYC1", "PLAIN"], args: ["--only", "default", "--same-me-id", "--loan", "0.5"],
    role: "a borrower misses the due date, is marked defaulted, then repays the default" },
  "agent-owner": { wallet: "A", key: "BORROWER", needs: ["AGENT"], args: ["--only", "agent"],
    role: "a borrower gives a bot a capped credit line; the bot borrows and repays" },
  "kyc1-lender": { wallet: "B", key: "KYC1", args: ["--only", "kyc,lender", "--depositor", "kyc1", "--lend", "0.05", "--loan", "0.5"],
    role: "a KYC 1 ME ID is refused a loan, then lends to the pool" },
  "no-id-lender": { wallet: "C", key: "PLAIN", args: ["--only", "noid,lender", "--depositor", "plain", "--lend", "0.05", "--loan", "0.5"],
    role: "a wallet with no ME ID is refused a loan, then lends to the pool" },
};

const args = process.argv.slice(2);
const val = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const network = val("--network") ?? "testnet";
const NET = network.toUpperCase();

if (args.includes("--list")) {
  for (const [n, p] of Object.entries(PROFILES)) console.log(`${n.padEnd(13)} wallet ${p.wallet}  ${p.role}`);
  process.exit(0);
}

function envValue(key) {
  if (process.env[key]) return process.env[key];
  const p = join(ROOT, ".env");
  if (!existsSync(p)) return null;
  const l = readFileSync(p, "utf8").split("\n").find((x) => x.startsWith(`${key}=`));
  return l ? l.slice(key.length + 1).trim() || null : null;
}

// Wallet A's tier on the judge set decides what --random may pick: at the top tier, climbing earns nothing.
async function walletATier() {
  const mn = envValue(`RUN_BORROWER_MNEMONIC_${NET}`);
  if (!mn) return null;
  const { DirectSecp256k1HdWallet } = await import("@cosmjs/proto-signing");
  const { CosmWasmClient } = await import("@cosmjs/cosmwasm-stargate");
  const [acc] = await (await DirectSecp256k1HdWallet.fromMnemonic(mn, { prefix: "me" })).getAccounts();
  const net = JSON.parse(readFileSync(join(HERE, "networks.json"), "utf8"))[network];
  const dep = JSON.parse(readFileSync(join(ROOT, "deployments", `${network}.json`), "utf8"));
  const c = await CosmWasmClient.connect(net.rpc);
  const cfg = await c.queryContractSmart(dep.judge_pool.address, { config: {} });
  const pp = await c.queryContractSmart((dep.judge_passport ?? dep.passport).address, { passport_by_address: { address: acc.address } });
  return { tier: pp?.tier ?? 0, top: cfg.tier_limits.length - 1, busy: !!(pp?.has_open_loan || pp?.open_default) };
}

let name = val("--profile");
if (name && !PROFILES[name]) { console.error(`unknown profile ${name} (--list shows them)`); process.exit(2); }
if (!name) {
  const a = await walletATier().catch(() => null);
  let pool = Object.keys(PROFILES).filter((n) => envValue(`RUN_${PROFILES[n].key}_MNEMONIC_${NET}`));
  if (a?.busy) pool = pool.filter((n) => PROFILES[n].wallet !== "A");
  else if (a && a.tier >= a.top) pool = pool.filter((n) => n !== "climber" && n !== "agent-owner");
  if (!pool.length) { console.error("no profile can run: set the RUN_*_MNEMONIC_" + NET + " keys in .env"); process.exit(2); }
  name = pool[Math.floor(Math.random() * pool.length)];
  console.log(`picked ${name}${a ? ` (wallet A at tier ${a.tier} of ${a.top}${a.busy ? ", loan open" : ""})` : ""}`);
}
const P = PROFILES[name];
const missing = [P.key, ...(P.needs ?? [])].map((k) => `RUN_${k}_MNEMONIC_${NET}`).filter((k) => !envValue(k));
if (missing.length) { console.error(`${name}: ${missing.join(", ")} not set in .env`); process.exit(2); }

const runArgs = [join(HERE, "run-records.mjs"), "--network", network, "--set", "judge", "--test-wallets", ...P.args,
  "--note", `Automated test profile "${name}" (scripts/deploy/test-profiles.mjs): ${P.role}. Team test wallet ${P.wallet}, not a real user.`];
if (args.includes("--dry-run")) {
  console.log(`would run: node ${runArgs.map((a) => (a.includes(" ") ? JSON.stringify(a) : a)).join(" ")}`);
  process.exit(0);
}

const started = new Date();
const r = spawnSync(process.execPath, runArgs, { cwd: HERE, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
process.stdout.write(r.stdout ?? "");
const m = (r.stdout ?? "").match(/wrote (\S+)\.json and \.md/);
const when = started.toISOString().slice(0, 16).replace("T", " ");
let line;
if (m) {
  const rec = JSON.parse(readFileSync(`${m[1]}.json`, "utf8"));
  const steps = rec.stories.flatMap((s) => s.steps);
  const txs = steps.filter((s) => s.tx).length;
  const bad = steps.filter((s) => s.as_expected === false).map((s) => s.step);
  const tiers = steps.filter((s) => /tier went up|tier back/.test(s.step ?? "") && s.result !== undefined).map((s) => s.result).join(", ");
  line = `| ${when} UTC | ${name} | ${rec.as_expected ? "✓ all as expected" : `✗ ${bad.length} not as expected: ${bad.join("; ")}`} | ${txs} | ${tiers || "-"} | [record](${relative(dirname(LOG), m[1])}.md) |`;
} else {
  line = `| ${when} UTC | ${name} | ✗ did not finish (exit ${r.status}) | - | - | - |`;
}
if (!existsSync(LOG)) {
  writeFileSync(LOG, "# Test runs (testnet)\n\nThe team's test wallets (config/test-wallets.json), run by scripts. " +
    "Test activity, not real users.\n\n" +
    "| When | Profile | Result | Txs | Tier | Record |\n|---|---|---|---|---|---|\n");
}
appendFileSync(LOG, line + "\n");
console.log(`\nlogged: ${line}`);
process.exit(r.status === 0 ? 0 : 1);
