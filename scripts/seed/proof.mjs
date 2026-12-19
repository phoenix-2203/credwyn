#!/usr/bin/env node
// Writes PROOF.md: who has used Credwyn's testnet pools, read from ME Hub. Read-only, no wallet, no npm install.
//
//   node scripts/seed/proof.mjs            (from the repo root; Node 18 or newer)
//   node scripts/seed/proof.mjs --check    (print only; don't write PROOF.md)
//
// Every successful action on the main pool and the judge pool is read from the chain and labelled:
//   Team         the team's ME IDs and wallets, the deploy wallets and the keeper (app/src/lib/stories.ts)
//   Test wallet  CHAIN's scripted test wallets (config/test-wallets.json)
//   Tester       anyone else
// For each tester wallet it also lists where its MEC came from before its first pool action, so a reader can see
// whether the team funded it.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const NET = JSON.parse(readFileSync(join(ROOT, "deployments/testnet.json"), "utf8"));
const REST = "https://beta-hub-1317.explorer-testnet.me";
const EXPLORER = `${REST}/cosmos/tx/v1beta1/txs/`; // the chain's own REST answer for each transaction
const FAUCET = "me179xwehdna9e3j0g70hphydk0ve08gfuz30kq53"; // pays 2 MEC per request; hundreds of recipients
const KEEPER = "me1h80l3enqt4h4fjzw6hfn6dlm250nsnwlvwpa04"; // app/deploy/keeper.sh

const pools = { "main pool": pick(NET, "pool"), "judge pool": pick(NET, "judge_pool") };
function pick(o, key) {
  for (const [k, v] of Object.entries(o)) {
    if (k === key && typeof v === "string") return v;
    if (k === key && v && typeof v === "object" && v.address) return v.address;
    if (v && typeof v === "object") { const r = pick(v, key); if (r) return r; }
  }
  return null;
}

// Labels come from the same file the Activity page uses.
const stories = readFileSync(join(ROOT, "app/src/lib/stories.ts"), "utf8");
const listOf = (name) => {
  const start = stories.indexOf(`export const ${name}`);
  if (start < 0) return [];
  const body = stories.slice(start, stories.indexOf("};", start));
  return [...body.matchAll(/"(me1[0-9a-z]+|\d{13})"/g)].map((m) => m[1]);
};
const TEAM = new Set([...listOf("TEAM_DIDS"), ...listOf("TEAM_ADDRESSES"), KEEPER]);
const TEST = new Set([...listOf("TEST_DIDS"), ...listOf("TEST_ADDRESSES")]);

const get = async (path) => {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(REST + path);
    if (r.ok) return r.json();
    await new Promise((s) => setTimeout(s, 1500));
  }
  throw new Error(`REST ${path} failed`);
};
async function search(cond) {
  const out = [];
  for (let page = 1; ; page++) {
    const r = await get(`/cosmos/tx/v1beta1/txs?events=${encodeURIComponent(cond)}&pagination.limit=100&page=${page}&order_by=ORDER_BY_ASC`);
    const t = r.tx_responses || [];
    out.push(...t);
    if (t.length < 100) break;
  }
  return out;
}

const rows = [];
for (const [pool, addr] of Object.entries(pools)) {
  if (!addr) throw new Error(`no ${pool} address in deployments/testnet.json`);
  for (const t of await search(`wasm._contract_address='${addr}'`)) {
    if (t.code) continue;
    for (const ev of t.events.filter((e) => e.type === "wasm")) {
      const a = Object.fromEntries(ev.attributes.map((x) => [x.key, x.value]));
      if (a._contract_address !== addr || !a.action) continue;
      const sender = t.tx.body.messages[0].sender;
      rows.push({ pool, hash: t.txhash, height: Number(t.height), time: t.timestamp, action: a.action, sender,
        did: a.did || "", agent: a.agent || "", onTime: a.on_time, cleared: a.cleared_default === "true", amount: a.amount || a.paid || "" });
    }
  }
}

// A row belongs to the person it is about: the borrower's ME ID for loans and defaults (a default is about the
// defaulter, whoever marked it), the wallet for lending.
const label = (r) => {
  const ids = (r.did ? [r.did, r.agent] : [r.sender, r.agent]).filter(Boolean);
  if (ids.some((x) => TEST.has(x))) return "Test wallet";
  if (ids.some((x) => TEAM.has(x))) return "Team";
  return "Tester";
};
const ACTIONS = [
  ["borrow", "Borrows", (r) => r.action === "borrow"],
  ["ontime", "Repaid on time", (r) => r.action === "repay" && r.onTime === "true" && !r.cleared],
  ["late", "Repaid late", (r) => r.action === "repay" && r.onTime === "false" && !r.cleared],
  ["cleared", "Defaults repaid", (r) => r.action === "repay" && r.cleared],
  ["default", "Marked defaulted", (r) => r.action === "mark_default"],
  ["deposit", "Lender deposits", (r) => r.action === "deposit"],
  ["withdraw", "Lender withdrawals", (r) => r.action === "withdraw"],
  ["agent", "Agent lines opened", (r) => r.action === "delegate"],
];
const GROUPS = ["Team", "Test wallet", "Tester"];
const count = (g, f) => rows.filter((r) => label(r) === g && f(r)).length;
const ids = (g) => new Set(rows.filter((r) => label(r) === g && r.did).map((r) => r.did));
const wallets = (g) => new Set(rows.filter((r) => label(r) === g && r.action !== "mark_default").map((r) => r.sender));
const marker = (a) => (a === KEEPER ? "the keeper" : TEAM.has(a) ? "a team wallet" : TEST.has(a) ? "a test wallet" : "another tester");

// Tester funding: every transfer into the wallet before its first pool action.
const testerWallets = [...wallets("Tester")];
const funding = [];
for (const w of testerWallets) {
  const first = rows.filter((r) => r.sender === w && r.action !== "mark_default").sort((a, b) => a.height - b.height)[0];
  const incoming = await search(`transfer.recipient='${w}'`);
  const before = [];
  for (const t of incoming) {
    if (Number(t.height) >= first.height) continue;
    for (const ev of t.events.filter((e) => e.type === "transfer")) {
      const a = Object.fromEntries(ev.attributes.map((x) => [x.key, x.value]));
      if (a.recipient !== w) continue;
      before.push({ from: a.sender, amount: a.amount, hash: t.txhash, time: t.timestamp });
    }
  }
  const did = rows.find((r) => r.sender === w && r.did)?.did || "";
  funding.push({ wallet: w, did, first, before, actions: rows.filter((r) => r.sender === w && r.action !== "mark_default").length });
}

const mec = (s) => (s ? `${(Number(String(s).replace(/umec$/, "")) / 1e8).toLocaleString("en-US", { maximumFractionDigits: 4 })} MEC` : "");
const who = (a) => (a === FAUCET ? "the public faucet" : TEAM.has(a) ? `**a team wallet** (${a})` : `\`${a}\``);
const short = (s) => `${s.slice(0, 9)}…${s.slice(-4)}`;
const blur = (did) => (did ? `…${did.slice(-4)}` : "none");
const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");

let md = `# Who has used Credwyn

_Generated by \`node scripts/seed/proof.mjs\` from ME Hub testnet (\`mechain_400-1\`) at ${now}. Re-run it to check every
number here; it is read-only and needs no wallet._

Every successful action on the [main pool](${REST}/cosmwasm/wasm/v1/contract/${pools["main pool"]}) and the
judge pool, labelled by who did it:

- **Team:** the team's ME IDs and wallets, the deploy wallets and the keeper. Includes the story passports (Ada, Bayo,
  Chika, Efe) and the run records.
- **Test wallet:** CHAIN's scripted test wallets.
- **Tester:** everyone else. These are people from a community ph0enix is part of, who were asked to try Credwyn on
  the testnet. They are not counted as outside users who came on their own.

Labels come from \`app/src/lib/stories.ts\`, the same lists the Activity page uses.

## Totals

| | ${GROUPS.join(" | ")} |
|---|${GROUPS.map(() => "---:").join("|")}|
| ME IDs that borrowed | ${GROUPS.map((g) => ids(g).size).join(" | ")} |
| Wallets | ${GROUPS.map((g) => wallets(g).size).join(" | ")} |
${ACTIONS.map(([, name, f]) => `| ${name} | ${GROUPS.map((g) => count(g, f)).join(" | ")} |`).join("\n")}

## Where testers' MEC came from

Each tester wallet, with every transfer it received before its first pool action. ME IDs are cut to their last four
digits.

| Wallet | ME ID | First pool action | Funded before it by | Pool actions |
|---|---|---|---|---:|
${funding.map((f) => `| \`${short(f.wallet)}\` | ${blur(f.did)} | [${f.first.action}, ${f.first.time.slice(0, 16).replace("T", " ")} UTC](${EXPLORER}${f.first.hash}) | ${f.before.length ? f.before.map((b) => `${mec(b.amount)} from ${who(b.from)} ([tx](${EXPLORER}${b.hash}))`).join("; ") : "nothing"} | ${f.actions} |`).join("\n")}

${funding.every((f) => f.before.every((b) => b.from === FAUCET)) ? "No tester wallet was funded by the team: every transfer before their first pool action came from the public faucet (2 MEC per request). After that, MEC they received came from their own loans." : "Some tester wallets received MEC from a wallet other than the faucet before their first action; see the table."}

## Every tester action

| Time (UTC) | Pool | ME ID | Action | Transaction |
|---|---|---|---|---|
${rows.filter((r) => label(r) === "Tester").sort((a, b) => a.height - b.height).map((r) => {
  const name = r.action === "mark_default" ? `Marked defaulted by ${marker(r.sender)}` : ACTIONS.find(([, , f]) => f(r))?.[1] || r.action;
  const whom = r.did ? blur(r.did) : `wallet \`${short(r.sender)}\``;
  return `| ${r.time.slice(0, 16).replace("T", " ")} | ${r.pool} | ${whom} | ${name}${r.amount && r.action !== "mark_default" ? `, ${mec(r.amount)}` : ""} | [${r.hash.slice(0, 10)}…](${EXPLORER}${r.hash}) |`;
}).join("\n")}
`;

if (process.argv.includes("--check")) process.stdout.write(md);
else { writeFileSync(join(ROOT, "PROOF.md"), md); console.log(`PROOF.md written: ${rows.length} pool actions, ${testerWallets.length} tester wallets.`); }
