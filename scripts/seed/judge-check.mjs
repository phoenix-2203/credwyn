#!/usr/bin/env node
// One command that re-checks Credwyn's claims against ME Hub testnet. Read-only, no wallet, no npm install.
//
//   node scripts/seed/judge-check.mjs            (from the repo root; Node 18 or newer)
//
// It checks:
//   1. Code: each contract's wasm, downloaded from the chain and hashed here, matches the sha256 published in
//      docs/contracts.md (Deployments) and the
//      chain's own data_hash, and every deployed contract runs the code id in deployments/testnet.json.
//   2. Run record: every transaction in deployments/runs/testnet-judge-*.md is on chain, was sent by the wallet the record
//      names, went to the right contract, and succeeded or failed exactly as the record expects.
//   3. Passports and pools today: the story passports the README links, and each pool's books add up.
// Exit code 0 if everything holds, 1 otherwise.

import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dep = JSON.parse(readFileSync(join(ROOT, "deployments/testnet.json"), "utf8"));
const REST = process.env.ME_REST ?? dep.rest;

const green = s => (process.stdout.isTTY ? `\x1b[32m${s}\x1b[0m` : s);
const red = s => (process.stdout.isTTY ? `\x1b[31m${s}\x1b[0m` : s);
const dim = s => (process.stdout.isTTY ? `\x1b[2m${s}\x1b[0m` : s);
let passed = 0, failed = 0;
const ok = (what, detail = "") => { passed++; console.log(`  ${green("✓")} ${what}${detail ? dim(`  ${detail}`) : ""}`); };
const bad = (what, detail = "") => { failed++; console.log(`  ${red("✗")} ${what}${detail ? `  ${detail}` : ""}`); };
const check = (cond, what, detail) => (cond ? ok(what, detail) : bad(what, detail));

async function get(path, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(REST + path);
      if (r.ok) return await r.json();
      if (r.status === 404 || i >= tries) throw new Error(`HTTP ${r.status} for ${path}`);
    } catch (e) {
      if (i >= tries) throw e;
    }
    await new Promise(res => setTimeout(res, 800 * i));
  }
}
const query = (addr, msg) => get(`/cosmwasm/wasm/v1/contract/${addr}/smart/${Buffer.from(JSON.stringify(msg)).toString("base64")}`).then(r => r.data);
const mec = umec => `${(Number(umec) / 1e8).toLocaleString("en", { maximumFractionDigits: 4 })} MEC`;
const short = s => `${s.slice(0, 10)}…${s.slice(-6)}`;

// ---------- 1. code ----------
async function checkCode() {
  console.log("\n1. The code on chain is the code in this repo");
  // The published checksums: the Deployments table in docs/contracts.md (CHAIN keeps it current; artifacts/ is
  // git-ignored, so a fresh clone has no checksums.txt). Row: | name | `sha256` | testnet code | devnet code |
  const doc = readFileSync(join(ROOT, "docs/contracts.md"), "utf8");
  const table = doc.slice(doc.indexOf("## Deployments"));
  const published = {};
  for (const m of table.matchAll(/^\|\s*([^|]+?)\s*\|\s*`([0-9a-f]{64})`\s*\|\s*\**(\d+)\**\s*\|/gm)) {
    published[Number(m[3])] = { name: m[1].replace(/\*\*/g, ""), hash: m[2] };
  }
  const codeIds = [...new Set(["passport", "pool", "partner_demo"].map(k => dep[k].code_id))];
  for (const id of codeIds) {
    const r = await get(`/cosmwasm/wasm/v1/code/${id}`);
    const want = published[id];
    const ours = createHash("sha256").update(Buffer.from(r.data, "base64")).digest("hex");
    check(!!want && ours === want.hash && ours === r.code_info.data_hash.toLowerCase(),
      `code ${id} (${want?.name ?? "not in docs/contracts.md"}): the bytes on chain hash to the published sha256`, ours.slice(0, 16) + "…");
  }
  for (const k of ["passport", "pool", "partner_demo", "judge_passport", "judge_pool", "judge_partner_demo"]) {
    const info = (await get(`/cosmwasm/wasm/v1/contract/${dep[k].address}`)).contract_info;
    check(Number(info.code_id) === dep[k].code_id, `${k.replace(/_/g, " ")} ${short(dep[k].address)} runs code ${dep[k].code_id}`);
  }
}

// ---------- 2. run record ----------
function parseRecord(path) {
  const md = readFileSync(path, "utf8");
  const actors = {};
  for (const m of md.matchAll(/^\| (borrower|defaulter|kyc1|lender|new wallet) \| `(me1[a-z0-9]+)` \|/gm)) actors[m[1]] = m[2];
  const steps = [];
  for (const line of md.split("\n")) {
    const cells = line.split("|").map(c => c.trim());
    const tx = cells[5]?.match(/^`([0-9A-F]{64})`$/)?.[1];
    if (tx) steps.push({ step: cells[1], actor: cells[2], expected: cells[3], tx });
  }
  return { actors, steps };
}

// The run records the README cites, each with the number of transactions it must hold. (The newest file is not
// always the full story: CHAIN also commits short focused runs.)
const RECORDS = [["testnet-judge-20261210T215011Z.md", 16], ["testnet-judge-20261214T234614Z.md", 8]];

async function checkRunRecord() {
  for (const [file, min] of RECORDS) await checkOneRecord(file, min);
}

async function checkOneRecord(file, min) {
  const dir = join(ROOT, "deployments/runs");
  console.log(`\n2. Every transaction in the run record (deployments/runs/${file})`);
  const { actors, steps } = parseRecord(join(dir, file));
  const judge = new Set([dep.judge_pool.address, dep.judge_passport.address, dep.judge_partner_demo.address]);
  for (const s of steps) {
    let t;
    try { t = (await get(`/cosmos/tx/v1beta1/txs/${s.tx}`)).tx_response; }
    catch (e) { bad(`${s.step}: transaction ${short(s.tx)} not found`, e.message); continue; }
    const msg = t.tx.body.messages[0];
    const sender = msg.sender ?? msg.from_address ?? msg.account ?? msg.creator;
    const wantSender = actors[s.actor];
    const senderOk = !wantSender || sender === wantSender;
    const contractOk = !msg.contract || judge.has(msg.contract);
    const outcomeOk = s.expected === "ok" ? t.code === 0 : t.code !== 0 && t.raw_log.includes(s.expected);
    const outcome = t.code === 0 ? "succeeded" : `refused: ${s.expected}`;
    check(outcomeOk && senderOk && contractOk, `${s.step} (${s.actor})`,
      `${outcome}, block ${t.height}, ${short(s.tx)}` +
      (senderOk ? "" : `; sender ${sender}, expected ${wantSender}`) + (contractOk ? "" : `; contract ${msg.contract} is not the judge set`));
  }
  check(steps.length >= min, `the record has ${steps.length} transactions (at least ${min})`);
}

// ---------- 3. passports and pools today ----------
async function checkToday() {
  console.log("\n3. Passports and pools, read now");
  const pp = addr => query(dep.passport.address, { passport_by_address: { address: addr } });
  const ada = await pp("me1cjfcrwtm9t0clersckwkd7xsqqjak5tfxs5mev");
  check(ada.tier >= 2 && ada.repaid_on_time >= 2 && ada.defaults === 0, "Ada's passport: tier 2 from on-time repayments, no defaults",
    `ME ID ${ada.did}: tier ${ada.tier}, ${ada.repaid_on_time} on time, ${ada.defaults} defaults`);
  const efe = await pp("me14xtpv308e9nlvke839xyc8tsjyghcjhy3zd5tm");
  check(efe.defaults >= 1 && !efe.open_default, "Efe's passport: the default stays on record after she repaid it",
    `ME ID ${efe.did}: ${efe.defaults} default, open default ${efe.open_default}`);
  for (const k of ["pool", "judge_pool"]) {
    const p = await query(dep[k].address, { pool: {} });
    const adds = BigInt(p.total_value) === BigInt(p.liquidity) + BigInt(p.outstanding);
    const v = Number(p.total_value) / Number(p.total_shares || 1);
    check(adds, `${k.replace("_", " ")}: value = cash + money lent out`,
      `${mec(p.total_value)} = ${mec(p.liquidity)} + ${mec(p.outstanding)}; ${p.loans_made} loans, ${mec(p.fees_earned)} fees; 1 MEC lent at the start is now ${v.toFixed(4)} MEC`);
  }
}

console.log(`Credwyn judge check against ${dep.chain_id} (${REST})`);
try {
  await checkCode();
  await checkRunRecord();
  await checkToday();
} catch (e) {
  bad("could not reach ME Hub testnet", e.message);
}
console.log(`\n${failed === 0 ? green(`All ${passed} checks passed.`) : red(`${failed} of ${passed + failed} checks failed.`)}`);
process.exit(failed === 0 ? 0 : 1);
