#!/usr/bin/env node
// C12: the daily team check. Plays the Credwyn rules on the public testnet's judge set (minutes-long loans) with ONE
// team ME ID, records every transaction, and adds a line to deployments/runs/daily-log.md.
//
//   node scripts/deploy/daily-check.mjs [--network testnet] [--dry-run]
//
// What it plays, in order (all from run-records.mjs, about 10 minutes):
//   lender   the deploy wallet deposits 0.1 MEC
//   climb    borrow ≥ half the tier limit, second loan refused (OpenLoanOrDefault), repay after the hold → tier + 1
//   default  borrow, mark_default refused before default_at (NotDue), marked after the grace, same ME ID refused,
//            a new wallet refused (NoMeId), repay the default → tier back to 0
//   agent    refused without a line, delegate, over the cap refused, agent borrows and repays → tier + 1, revoke,
//            refused after the revoke
// The default story resets the tier, so the cycle repeats every day.
//
// This is the TEAM's automated check, not tester activity: its ME ID is a team member's and must be in the app's
// TEAM_DIDS so the real-user counter never counts it. One verified ME ID per real person (QUESTIONS.md Q14).
//
// Needs in the repo's .env (never committed): DEPLOYER_MNEMONIC_TESTNET (lender, pays gas for throwaway wallets) and
// RUN_BORROWER_MNEMONIC_TESTNET (the team member's own wallet with a testnet ME ID at KYC level 2, holding ~0.5 MEC
// for fees). Exits 1 if any step did not do what its story expects.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const LOG = join(ROOT, "deployments", "runs", "daily-log.md");

const args = process.argv.slice(2);
const network = args.includes("--network") ? args[args.indexOf("--network") + 1] : "testnet";
const NET = network.toUpperCase();

function envHas(key) {
  if (process.env[key]) return true;
  const p = join(ROOT, ".env");
  return existsSync(p) && readFileSync(p, "utf8").split("\n").some((l) => l.startsWith(`${key}=`) && l.length > key.length + 1);
}
const missing = [`DEPLOYER_MNEMONIC_${NET}`, `RUN_BORROWER_MNEMONIC_${NET}`].filter((k) => !envHas(k));
if (missing.length) {
  console.error(`daily check: ${missing.join(", ")} not set in .env (see the header of this file)`);
  process.exit(2);
}

const runArgs = [join(HERE, "run-records.mjs"), "--network", network, "--set", "judge", "--same-me-id",
  "--only", "lender,climb,default,agent", "--lend", "0.1", "--loan", "1",
  "--note", "Daily team check (automated, scripts/deploy/daily-check.mjs): the team's own ME ID, not a tester."];
if (args.includes("--dry-run")) {
  console.log(`would run: node ${runArgs.map((a) => (a.includes(" ") ? JSON.stringify(a) : a)).join(" ")}`);
  process.exit(0);
}

const started = new Date();
const r = spawnSync(process.execPath, runArgs, { cwd: HERE, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
process.stdout.write(r.stdout ?? "");
const m = (r.stdout ?? "").match(/wrote (\S+)\.json and \.md/);
let line;
if (m) {
  const rec = JSON.parse(readFileSync(`${m[1]}.json`, "utf8"));
  const steps = rec.stories.flatMap((s) => s.steps);
  const txs = steps.filter((s) => s.tx).length;
  const bad = steps.filter((s) => s.as_expected === false).map((s) => s.step);
  const tierNote = rec.stories.flatMap((s) => s.steps).filter((s) => /tier went up/.test(s.step ?? "")).map((s) => `${s.result}`).join(", ");
  line = `| ${started.toISOString().slice(0, 16).replace("T", " ")} UTC | ${rec.as_expected ? "✓ all as expected" : `✗ ${bad.length} not as expected: ${bad.join("; ")}`} | ${txs} | tiers ${tierNote || "-"} | [record](${relative(dirname(LOG), m[1])}.md) |`;
} else {
  line = `| ${started.toISOString().slice(0, 16).replace("T", " ")} UTC | ✗ did not finish (exit ${r.status}) | - | - | - |`;
}
if (!existsSync(LOG)) {
  writeFileSync(LOG, "# Daily team check (testnet judge set)\n\nAutomated by `scripts/deploy/daily-check.mjs` with the team's own ME ID. " +
    "Not tester activity.\n\n| When | Result | Txs | Tier steps | Record |\n|---|---|---|---|---|\n");
}
appendFileSync(LOG, line + "\n");
console.log(`\nlogged: ${line}`);
process.exit(r.status === 0 ? 0 : 1);
