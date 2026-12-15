#!/usr/bin/env node
// C12: user-like test runs. The team's four test wallets behave the way real users would on the public testnet, one
// "visit" per run: each run reads what every wallet has open on chain and picks a plausible next thing to do, so a
// loan opened in one run is repaid (or not) hours later in another. Every result is checked against what the rules say
// should happen; anything else is a BREAK, written to the record and to deployments/runs/test-log.md.
//
//   node scripts/deploy/test-users.mjs [--network testnet] [--seed N] [--plan]
//
//   --plan  read the chain and print what this visit would do, send nothing
//   --seed  repeat a visit's random choices
//
// Wallets (.env, never committed; addresses in config/test-wallets.json). The deploy wallet takes no part.
//   A  RUN_BORROWER_MNEMONIC_<NET>  KYC 2 borrower, main pool across visits, quick loans on the judge pool
//   B  RUN_KYC1_MNEMONIC_<NET>      KYC 1: lends and withdraws, sometimes tries to borrow, marks overdue test loans
//   C  RUN_PLAIN_MNEMONIC_<NET>     no ME ID: lends and withdraws, sometimes tries to borrow, A's "other wallet"
//   D  RUN_AGENT_MNEMONIC_<NET>     A's bot (agent line): borrows on A's ME ID, repays, A tops up its fees
//
// Each of A's loans gets a habit from its loan id: about 7 in 10 are repaid on time, 2 in 10 late (after the due date,
// inside the grace period) and 1 in 10 is forgotten until it is marked defaulted, then repaid (the way back).
// Test wallets run by a script: never real users (QUESTIONS.md Q14).
import { existsSync, appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { CosmWasmClient, SigningCosmWasmClient } from "@cosmjs/cosmwasm-stargate";
import { DirectSecp256k1HdWallet } from "@cosmjs/proto-signing";
import { GasPrice, calculateFee } from "@cosmjs/stargate";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const DENOM = "umec";
const UMEC = 100_000_000n;
const HOUR = 3600;
const CODES = [
  "NoMeId", "DidInactive", "KycTooLow", "OpenLoanOrDefault", "ExceedsLimit", "DurationTooShort", "DurationTooLong",
  "InsufficientLiquidity", "NoOpenLoan", "InsufficientRepayment", "NotDue", "InsufficientShares", "PartnerLocked",
  "Paused", "Unauthorized", "InvalidFunds", "InvalidConfig", "NoAgentLine", "TooManyAgentLines",
].sort((a, b) => b.length - a.length);

// ---- arguments, env, random
const argv = process.argv.slice(2);
const val = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const network = val("--network") ?? "testnet";
const NET = network.toUpperCase();
const PLAN = argv.includes("--plan");
const seed = Number(val("--seed") ?? Math.floor(Math.random() * 2 ** 31));
let st = seed >>> 0;
const rnd = () => { st = (st + 0x6d2b79f5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const chance = (p) => rnd() < p;
const between = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const pick = (weighted) => { const tot = weighted.reduce((s, [w]) => s + w, 0); let r = rnd() * tot; for (const [w, v] of weighted) { if ((r -= w) < 0) return v; } return weighted.at(-1)[1]; };
const big = (x) => BigInt(x ?? 0);
const mecs = (u) => { const v = big(u); const f = (v % UMEC).toString().padStart(8, "0").replace(/0+$/, ""); return `${v / UMEC}${f ? "." + f : ""} MEC`; };
const cents = (u) => (big(u) / 1_000_000n) * 1_000_000n; // round down to 0.01 MEC, like a person typing an amount
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The habit of a loan, fixed by its id so every visit agrees: "on time", "late" or "forgets".
const habit = (loanId) => { const h = (Number(loanId) * 2654435761) % 10; return h === 0 ? "forgets" : h <= 2 ? "late" : "on time"; };

function envValue(key) {
  if (process.env[key]) return process.env[key];
  const p = join(ROOT, ".env");
  if (!existsSync(p)) return null;
  const l = readFileSync(p, "utf8").split("\n").find((x) => x.startsWith(`${key}=`));
  return l ? l.slice(key.length + 1).trim().replace(/^(['"])(.*)\1$/, "$2") || null : null;
}
function errorCode(text) {
  for (const c of CODES) if (text.includes(`${c}:`) || text.includes(`${c} `) || text.endsWith(c)) return c;
  return null;
}

// ---- record
const record = { kind: "credwyn-test-users-visit", network, seed, started_at: new Date().toISOString(), plan_only: PLAN,
  note: "User-like test run (scripts/deploy/test-users.mjs) with the team's test wallets: not real users.",
  wallets: {}, actions: [], breaks: [] };
const log = (s) => console.log(s);
function act(title) { const a = { title, steps: [] }; record.actions.push(a); log(`\n== ${title}`); return a; }
let cur = null;
function note(text) { cur.steps.push({ note: text }); log(`   · ${text}`); }
function verdict(step, ok, detail) {
  step.as_expected = ok;
  if (!ok) record.breaks.push({ action: cur.title, step: step.step, expect: step.expect, result: step.result, detail: detail ?? null, tx: step.tx ?? null });
  log(`   ${ok ? "✓" : "✗ BREAK"} ${step.step}${detail ? ` (${detail})` : ""}`);
}
function checkThat(name, expect, result, ok) {
  const s = { step: name, expect: String(expect), result: String(result) };
  cur.steps.push(s);
  verdict(s, ok ?? String(expect) === String(result), `expected ${expect}, got ${result}`);
  return s;
}

async function main() {
  const net = JSON.parse(readFileSync(join(HERE, "networks.json"), "utf8"))[network];
  const dep = JSON.parse(readFileSync(join(ROOT, "deployments", `${network}.json`), "utf8"));
  const gasPrice = GasPrice.fromString(net.gas_price);
  const reader = await CosmWasmClient.connect(net.rpc);
  const q = (c, m) => reader.queryContractSmart(c, m);
  const chainTime = async (h) => Math.floor(new Date((await reader.getBlock(h)).header.time).getTime() / 1000);

  const W = {};
  for (const [k, key, role] of [["A", "BORROWER", "borrower (KYC 2)"], ["B", "KYC1", "KYC 1 lender / keeper"],
    ["C", "PLAIN", "no ME ID lender, A's other wallet"], ["D", "AGENT", "A's agent (bot)"]]) {
    const mn = envValue(`RUN_${key}_MNEMONIC_${NET}`);
    if (!mn) throw new Error(`RUN_${key}_MNEMONIC_${NET} is not set in .env`);
    const w = await DirectSecp256k1HdWallet.fromMnemonic(mn, { prefix: "me" });
    const [acc] = await w.getAccounts();
    W[k] = { name: k, role, address: acc.address, client: PLAN ? null : await SigningCosmWasmClient.connectWithSigner(net.rpc, w, { gasPrice }) };
    W[k].balance = big((await reader.getBalance(acc.address, DENOM)).amount);
    record.wallets[k] = { address: acc.address, role, balance_before: W[k].balance.toString() };
  }
  const POOLS = {
    main: { name: "main", pool: dep.pool.address, passport: dep.passport.address, partner: dep.partner_demo.address },
    judge: { name: "judge", pool: dep.judge_pool.address, passport: (dep.judge_passport ?? dep.passport).address, partner: (dep.judge_partner_demo ?? dep.partner_demo).address },
  };
  for (const P of Object.values(POOLS)) P.cfg = await q(P.pool, { config: {} });

  // A transaction, with the outcome the rules predict. Expected refusals use a fixed fee (simulation would throw).
  async function tx(w, name, P, msg, { funds = [], expect = "ok", contract } = {}) {
    const step = { step: name, wallet: w.name, pool: P.name, msg, funds, expect };
    cur.steps.push(step);
    if (PLAN) { step.result = "planned"; log(`   → ${w.name}: ${name} (expect ${expect})`); return step; }
    const m = { typeUrl: "/cosmwasm.wasm.v1.MsgExecuteContract",
      value: { sender: w.address, contract: contract ?? P.pool, msg: new TextEncoder().encode(JSON.stringify(msg)), funds } };
    let res;
    try {
      res = await w.client.signAndBroadcast(w.address, [m], expect === "ok" ? 1.4 : calculateFee(600000, gasPrice), "Credwyn test run (C12)");
    } catch (e) {
      step.result = errorCode(String(e)) ?? "error";
      step.error = String(e.message ?? e).slice(0, 400);
      verdict(step, step.result === expect, step.result === expect ? step.result : `${step.result}: ${step.error.slice(0, 160)}`);
      return step;
    }
    step.tx = res.transactionHash; step.height = res.height;
    if (res.code === 0) {
      step.result = "ok";
      step.events = res.events.filter((e) => e.type === "wasm").map((e) => Object.fromEntries(e.attributes.map((a) => [a.key, a.value])));
    } else {
      step.result = errorCode(res.rawLog ?? "") ?? `code ${res.code}`;
      step.error = (res.rawLog ?? "").slice(0, 400);
    }
    verdict(step, step.result === expect, `${step.result}, tx ${step.tx.slice(0, 10)}…`);
    return step;
  }
  const ev = (step, action) => step.events?.find((e) => e.action === action);

  // What a borrow should do, in the contract's order of checks.
  function predictBorrow(P, lim, amount, duration) {
    const c = P.cfg;
    if (c.paused) return "Paused";
    if (duration < c.min_duration_seconds) return "DurationTooShort";
    if (duration > c.max_duration_seconds) return "DurationTooLong";
    if (!lim.eligible) return lim.reason ?? "not eligible";
    if (big(amount) === 0n || big(amount) > big(lim.base_limit) + big(lim.boost)) return "ExceedsLimit";
    if (big(amount) > big(lim.total_limit)) return "InsufficientLiquidity";
    return "ok";
  }

  // After a repay: check the event against the rules, using the block's own time.
  async function checkRepay(P, step, loan, tierBefore) {
    if (step.result !== "ok") return;
    const e = ev(step, "repay") ?? {};
    const t = await chainTime(step.height);
    const wasOpen = loan.status === "open";
    const onTime = wasOpen && t <= loan.due_at;
    const tierLimit = big(P.cfg.tier_limits[Math.min(loan.tier, P.cfg.tier_limits.length - 1)]);
    const credit = onTime && big(loan.amount) * 2n >= tierLimit && t - loan.opened_at >= P.cfg.min_duration_seconds;
    const top = P.cfg.tier_limits.length - 1;
    const tier = !wasOpen ? 0 : credit ? Math.max(tierBefore, Math.min(loan.tier + 1, top)) : tierBefore;
    checkThat("repay: on_time", onTime, e.on_time);
    if (wasOpen) checkThat("repay: tier_credit", credit, e.tier_credit);
    checkThat("repay: cleared_default", !wasOpen, e.cleared_default ?? "false");
    const pp = await q(P.passport, { passport_by_address: { address: W.A.address } });
    checkThat("Passport tier after the repay", tier, pp.tier);
    checkThat("Passport has no open loan or default", "false/false", `${pp.has_open_loan}/${pp.open_default}`);
  }

  async function repayAs(w, P, loan, why, { agent = false, under = false } = {}) {
    const owed = big(loan.amount) + big(loan.fee);
    const before = await q(P.passport, { passport_by_address: { address: W.A.address } });
    if (under) {
      await tx(w, `${why}: sends 0.01 MEC too little`, P, agent ? { agent_repay: { owner: W.A.address } } : { repay: {} },
        { funds: [{ denom: DENOM, amount: (owed - 1_000_000n).toString() }], expect: "InsufficientRepayment" });
    }
    const s = await tx(w, `${why}: repays ${mecs(owed)}`, P, agent ? { agent_repay: { owner: W.A.address } } : { repay: {} },
      { funds: [{ denom: DENOM, amount: owed.toString() }] });
    if (!PLAN) await checkRepay(P, s, loan, before.tier);
  }

  async function markDefault(P, loan) {
    const keeper = W.B.balance > 2_000_000n ? W.B : W.C;
    const s = await tx(keeper, `${keeper.name} (a keeper) marks A's overdue loan defaulted`, P, { mark_default: { did: loan.did } });
    if (PLAN || s.result !== "ok") return;
    const pp = await q(P.passport, { passport_by_address: { address: W.A.address } });
    checkThat("Passport shows the open default", true, pp.open_default);
    const un = await q(P.partner, { is_unlocked: { address: W.A.address } });
    checkThat("partner app now refuses A", false, un.eligible);
  }

  // ---- A on a pool: one visit's worth of what a borrower does
  async function borrowerVisit(P, { quick = false } = {}) {
    cur = act(`A visits the ${P.name} pool`);
    const c = P.cfg;
    const pp = await q(P.passport, { passport_by_address: { address: W.A.address } });
    const lim0 = await q(P.pool, { limit: { address: W.A.address } });
    const loan = lim0.did ? await q(P.pool, { loan: { did: lim0.did } }) : null;
    const now = await chainTime();
    note(`tier ${pp.tier}, limit ${mecs(lim0.total_limit)}${lim0.reason ? ` (${lim0.reason})` : ""}` +
      (loan && loan.status !== "repaid" ? `; loan #${loan.loan_id} ${loan.status}${loan.agent ? " (agent)" : ""}, habit "${habit(loan.loan_id)}"` : ""));

    if (loan?.status === "defaulted") {
      if (chance(0.4)) await tx(W.C, "A tries again from another wallet (C, no ME ID)", P,
        { borrow: { amount: cents(big(c.tier_limits[0]) / 2n).toString(), duration_seconds: c.min_duration_seconds * 2 } }, { expect: "NoMeId" });
      if (chance(0.3)) await tx(W.A, "A tries to borrow while in default", P,
        { borrow: { amount: cents(big(c.tier_limits[0]) / 2n).toString(), duration_seconds: c.min_duration_seconds * 2 } }, { expect: "OpenLoanOrDefault" });
      if (quick || chance(0.7)) await repayAs(loan.agent ? W.D : W.A, P, loan, "A takes the way back", { agent: !!loan.agent });
      else note("A leaves the default for now");
      return;
    }
    if (loan?.status === "open") {
      const h = habit(loan.loan_id);
      const payer = loan.agent ? W.D : W.A;
      const isAgent = !!loan.agent;
      if (now < loan.opened_at + c.min_duration_seconds) { note("A checks the loan; too early to repay for a tier step, waits"); return; }
      if (now <= loan.due_at) {
        const dueSoon = loan.due_at - now < 12 * HOUR;
        if (h === "on time" && (dueSoon || chance(0.5))) await repayAs(payer, P, loan, `${isAgent ? "D" : "A"} repays before the due date`, { agent: isAgent, under: chance(0.08) });
        else {
          note(`waits (${Math.round((loan.due_at - now) / HOUR)} h to the due date)`);
          if (chance(0.15)) await tx(W.B, "a keeper tries to mark the loan before it is overdue", P, { mark_default: { did: loan.did } }, { expect: "NotDue" });
        }
        return;
      }
      if (now <= loan.default_at) {
        if (h !== "forgets") await repayAs(payer, P, loan, `${isAgent ? "D" : "A"} repays late (inside the grace period)`, { agent: isAgent });
        else {
          note(`forgets: overdue, ${Math.round((loan.default_at - now) / 60)} min of grace left`);
          if (chance(0.3)) await tx(W.B, "a keeper tries to mark it during the grace period", P, { mark_default: { did: loan.did } }, { expect: "NotDue" });
        }
        return;
      }
      await markDefault(P, loan);
      return;
    }

    // No loan open: A decides what to do today.
    const choice = quick ? pick([[70, "borrow"], [15, "small"], [10, "too much"], [5, "too short"]])
      : pick([[45, "borrow"], [12, "small"], [8, "too much"], [5, "too short"], [20, "agent"], [10, "partner"]]);
    const half = (big(c.tier_limits[Math.min(pp.tier, c.tier_limits.length - 1)]) + 1n) / 2n;
    const dur = quick ? between(c.min_duration_seconds, Math.min(c.max_duration_seconds, 300)) : between(4, 48) * HOUR;
    const lim = await q(P.pool, { limit: { address: W.A.address, duration_seconds: dur } });
    if (choice === "partner") {
      const un = await q(P.partner, { is_unlocked: { address: W.A.address } });
      if (un.unlocked) note("A opens the partner app: already unlocked");
      else await tx(W.A, "A tries the partner app", P, { unlock: {} }, { contract: P.partner, expect: un.eligible ? "ok" : "PartnerLocked" });
      return;
    }
    if (choice === "agent") return agentVisit(P, lim, pp, dur);
    let amount;
    if (choice === "too much") amount = big(lim.base_limit) + big(lim.boost) + 1_000_000n * BigInt(between(1, 50));
    else if (choice === "small") amount = 1_000_000n * BigInt(between(5, Math.max(5, Number(half / 1_000_000n) - 1)));
    else {
      const top = big(lim.total_limit);
      amount = top >= half ? cents(half + big(Math.floor(rnd() * Number(top - half)))) : cents(top);
      if (amount < half && top >= half) amount = half;
    }
    const d = choice === "too short" ? c.min_duration_seconds - between(1, Math.min(59, c.min_duration_seconds - 1)) : dur;
    const expect = predictBorrow(P, lim, amount, d);
    const label = { borrow: "A borrows", small: "A borrows a little (below half the limit: no tier step)",
      "too much": "A asks for more than the limit", "too short": "A picks too short a duration" }[choice];
    const s = await tx(W.A, `${label}: ${mecs(amount)} for ${d >= HOUR ? `${(d / HOUR).toFixed(0)} h` : `${d} s`}`, P,
      { borrow: { amount: amount.toString(), duration_seconds: d } }, { expect });
    if (PLAN || s.result !== "ok") return;
    const l = await q(P.pool, { loan: { did: lim.did } });
    checkThat("loan amount", amount, l.amount);
    checkThat("loan fee (fee_bps)", amount * big(c.fee_bps) / 10000n, l.fee);
    checkThat("due date = opened + duration", l.opened_at + d, l.due_at);
    checkThat("default_at = due + grace", l.due_at + c.grace_seconds, l.default_at);
    note(`this loan's habit: "${habit(l.loan_id)}"`);
    if (chance(0.25)) await tx(W.A, "A tries a second loan", P, { borrow: { amount: "1000000", duration_seconds: d } }, { expect: "OpenLoanOrDefault" });
    if (quick) await quickFinish(P, l);
  }

  // Judge pool: loans last minutes, so A finishes within the visit, the way a judge would try it.
  async function quickFinish(P, l) {
    const h = habit(l.loan_id);
    if (h === "forgets") {
      note("forgets this one: waiting past the grace period");
      await waitUntil(l.default_at + 2);
      const fresh = await q(P.pool, { loan: { did: l.did } });
      await markDefault(P, fresh);
      const after = await q(P.pool, { loan: { did: l.did } });
      return repayAs(W.A, P, after, "A takes the way back");
    }
    const target = h === "late" ? l.due_at + between(2, Math.max(2, P.cfg.grace_seconds - 20)) : l.opened_at + P.cfg.min_duration_seconds + between(1, Math.max(1, l.due_at - l.opened_at - P.cfg.min_duration_seconds - 10));
    await waitUntil(target);
    return repayAs(W.A, P, l, h === "late" ? "A repays late (inside the grace period)" : "A repays before the due date");
  }
  async function waitUntil(t) {
    for (;;) { const now = await chainTime(); if (now >= t) return; log(`   … ${t - now}s`); await sleep(Math.min(30, t - now) * 1000 + 1500); }
  }

  // A gives its bot D a line, tops it up for the fee, and D borrows on A's ME ID.
  async function agentVisit(P, lim, pp, dur) {
    const c = P.cfg;
    const lines = await q(P.pool, { agent_lines: { owner: W.A.address, agent: W.D.address } });
    const line = lines.lines?.[0];
    const cap = cents(big(c.tier_limits[Math.min(pp.tier, c.tier_limits.length - 1)]) / 2n);
    if (!line) {
      if (chance(0.3)) await tx(W.D, "D tries to borrow before A gives it a line", P,
        { agent_borrow: { owner: W.A.address, amount: cap.toString(), duration_seconds: dur } }, { expect: "NoAgentLine" });
      await tx(W.A, `A gives its bot D a line, cap ${mecs(cap)}`, P, { delegate: { agent: W.D.address, cap: cap.toString() } });
    } else if (chance(0.2)) {
      await tx(W.A, "A revokes D's line (done with the bot for now)", P, { revoke: { agent: W.D.address } });
      return;
    }
    if (PLAN) { note("D would borrow up to the line's available amount"); return; }
    const now = (await q(P.pool, { agent_lines: { owner: W.A.address, agent: W.D.address } })).lines?.[0];
    const avail = big(now?.available);
    const limitByRule = [big(now?.line?.cap), big(lim.base_limit) / 2n, big(lim.total_limit)].reduce((a, b) => (b < a ? b : a));
    checkThat("line available = min(cap, half the base limit, liquidity)", limitByRule, avail);
    if (avail === 0n) { note(`nothing available (${now?.reason ?? "?"})`); return; }
    const amount = cents(avail / 2n + big(Math.floor(rnd() * Number(avail / 2n))));
    if (chance(0.15)) await tx(W.D, "D asks for more than the line allows", P,
      { agent_borrow: { owner: W.A.address, amount: (avail + 1_000_000n).toString(), duration_seconds: dur } }, { expect: "ExceedsLimit" });
    const need = amount * big(c.fee_bps) / 10000n + 3_000_000n;
    const have = big((await reader.getBalance(W.D.address, DENOM)).amount);
    if (have < need) {
      const r = await W.A.client.sendTokens(W.A.address, W.D.address, [{ denom: DENOM, amount: (need - have).toString() }], 1.4, "Credwyn test: top up my bot");
      note(`A tops up D with ${mecs(need - have)} for the fee and gas (tx ${r.transactionHash.slice(0, 10)}…)`);
    }
    const s = await tx(W.D, `D borrows ${mecs(amount)} for ${(dur / HOUR).toFixed(0)} h on A's ME ID`, P,
      { agent_borrow: { owner: W.A.address, amount: amount.toString(), duration_seconds: dur } });
    if (s.result !== "ok") return;
    checkThat("borrow event names D as the agent", W.D.address, ev(s, "borrow")?.agent);
    const l = await q(P.pool, { loan: { did: lim.did } });
    checkThat("the loan is on A's ME ID, marked as D's", `${lim.did}/${W.D.address}`, `${l.did}/${l.agent}`);
    note(`this loan's habit: "${habit(l.loan_id)}"`);
    if (chance(0.3)) await tx(W.A, "A tries its own loan while D's is open", P,
      { borrow: { amount: "1000000", duration_seconds: dur } }, { expect: "OpenLoanOrDefault" });
  }

  // ---- B and C: lenders, sometimes confused borrowers
  async function lenderVisit(w, P) {
    cur = act(`${w.name} visits the ${P.name} pool`);
    const pos = await q(P.pool, { lender: { address: w.address } });
    const pool = await q(P.pool, { pool: {} });
    note(`holds ${pos.shares} shares worth ${mecs(pos.value)}; wallet ${mecs(w.balance)}`);
    const canDeposit = w.balance > 15_000_000n;
    const choice = pick([[canDeposit ? 40 : 0, "deposit"], [big(pos.shares) > 0n ? 30 : 0, "withdraw"], [20, "borrow"], [10, "look"]]);
    if (choice === "look") { note("only looks at the pool"); return; }
    if (choice === "borrow") {
      const lim = await q(P.pool, { limit: { address: w.address } });
      const expect = w.name === "B" ? "KycTooLow" : "NoMeId";
      checkThat("limit query explains the refusal", expect, lim.reason);
      await tx(w, `${w.name} tries to borrow anyway`, P, { borrow: { amount: "50000000", duration_seconds: P.cfg.min_duration_seconds * 2 } }, { expect });
      return;
    }
    if (choice === "deposit") {
      const amount = 1_000_000n * BigInt(between(1, Math.min(10, Number((w.balance - 10_000_000n) / 1_000_000n))));
      const s = await tx(w, `${w.name} lends ${mecs(amount)}`, P, { deposit: {} }, { funds: [{ denom: DENOM, amount: amount.toString() }] });
      if (PLAN || s.result !== "ok") return;
      const want = amount * big(pool.total_shares) / big(pool.total_value);
      const got = big(ev(s, "deposit")?.shares);
      checkThat("shares minted = amount × shares / pool value (±1)", want, got, got >= want - 1n && got <= want + 1n);
      return;
    }
    const sh = big(pos.shares) * BigInt(between(20, 100)) / 100n || 1n;
    const want = sh * big(pool.total_value) / big(pool.total_shares);
    const expect = want > big(pool.liquidity) ? "InsufficientLiquidity" : "ok";
    const s = await tx(w, `${w.name} withdraws ${sh} shares (≈ ${mecs(want)})`, P, { withdraw: { shares: sh.toString() } }, { expect });
    if (PLAN || s.result !== "ok") return;
    const got = big(ev(s, "withdraw")?.amount);
    checkThat("paid out = shares × pool value / shares (±1)", want, got, got >= want - 1n && got <= want + 1n);
  }

  // ---- pool sanity, before and after
  async function sanity(label) {
    cur = act(`pool check (${label})`);
    for (const P of Object.values(POOLS)) {
      const p = await q(P.pool, { pool: {} });
      const bank = big((await reader.getBalance(P.pool, DENOM)).amount);
      checkThat(`${P.name}: value = liquidity + outstanding`, big(p.liquidity) + big(p.outstanding), p.total_value);
      checkThat(`${P.name}: liquidity = the contract's balance`, bank, p.liquidity);
      for (const k of ["A", "B", "C"]) {
        const pos = await q(P.pool, { lender: { address: W[k].address } });
        if (big(pos.shares) === 0n) continue;
        const v = big(pos.shares) * big(p.total_value) / big(p.total_shares);
        checkThat(`${P.name}: ${k}'s lender value = shares × price`, v, pos.value);
      }
    }
  }

  // ---- the visit
  await sanity("before");
  await borrowerVisit(POOLS.main);
  const side = pick([[30, "judge"], [25, "B"], [25, "C"], [20, "none"]]);
  if (side === "judge") {
    const jl = await q(POOLS.judge.pool, { limit: { address: W.A.address } });
    const open = jl.did ? await q(POOLS.judge.pool, { loan: { did: jl.did } }) : null;
    await borrowerVisit(POOLS.judge, { quick: !open || open.status === "repaid" });
  } else if (side !== "none") await lenderVisit(W[side], chance(0.7) ? POOLS.main : POOLS.judge);
  if (!PLAN) await sanity("after");

  record.finished_at = new Date().toISOString();
  for (const k of Object.keys(W)) record.wallets[k].balance_after = (await reader.getBalance(W[k].address, DENOM)).amount;
  const steps = record.actions.flatMap((a) => a.steps);
  record.txs = steps.filter((s) => s.tx).length;
  record.as_expected = record.breaks.length === 0;
  log(`\n${record.breaks.length ? `${record.breaks.length} BREAK(S)` : "no breaks"}, ${record.txs} txs, seed ${seed}`);
  if (PLAN) return 0;

  const outDir = join(ROOT, "deployments", "runs");
  mkdirSync(outDir, { recursive: true });
  const stamp = record.started_at.replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const base = join(outDir, `${network}-users-${stamp}`);
  writeFileSync(`${base}.json`, JSON.stringify(record, null, 2) + "\n");
  writeFileSync(`${base}.md`, markdown(record));
  const LOG = join(outDir, "test-log.md");
  const did = record.actions.filter((a) => !a.title.startsWith("pool check")).map((a) => {
    const t = a.steps.filter((s) => s.tx).map((s) => s.step.split(":")[0]);
    return t.length ? t.join("; ") : (a.steps.find((s) => s.note)?.note ?? "").split(";")[0];
  }).filter(Boolean).join(" / ");
  const line = `| ${record.started_at.slice(0, 16).replace("T", " ")} UTC | user-like visit (seed ${seed}) | ${record.as_expected ? "✓ no breaks" : `✗ ${record.breaks.length} BREAK: ${record.breaks.map((b) => b.step).join("; ")}`} | ${record.txs} | ${did.replace(/\|/g, "/")} | [record](${base.split("/").pop()}.md) |`;
  if (!existsSync(LOG)) writeFileSync(LOG, "# Test runs (testnet)\n\nTeam test wallets, run by scripts: not real users.\n\n| When | Run | Result | Txs | What happened | Record |\n|---|---|---|---|---|---|\n");
  appendFileSync(LOG, line + "\n");
  log(`wrote ${base}.json and .md\nlogged: ${line}`);
  return record.as_expected ? 0 : 1;
}

function markdown(r) {
  const L = [`# Credwyn user-like test visit: ${r.network}`, "",
    `Started ${r.started_at}, finished ${r.finished_at}. Seed ${r.seed}. ${r.as_expected ? "No breaks." : `**${r.breaks.length} break(s).**`}`,
    "", `> ${r.note}`, "", "| Wallet | Address | Role |", "|---|---|---|",
    ...Object.entries(r.wallets).map(([k, v]) => `| ${k} | \`${v.address}\` | ${v.role} |`)];
  if (r.breaks.length) {
    L.push("", "## Breaks", "", "| Where | Step | Expected | Got | Tx |", "|---|---|---|---|---|");
    for (const b of r.breaks) L.push(`| ${b.action} | ${b.step} | ${b.expect} | ${b.result} | ${b.tx ? `\`${b.tx}\`` : ""} |`);
  }
  for (const a of r.actions) {
    L.push("", `## ${a.title}`, "", "| Step | Expected | Result | Tx |", "|---|---|---|---|");
    for (const s of a.steps) {
      if (s.note) { L.push(`| _${s.note}_ | | | |`); continue; }
      L.push(`| ${s.wallet ? `${s.wallet}: ` : ""}${s.step} | ${s.expect} | ${s.as_expected === false ? "✗" : "✓"} ${s.result ?? ""} | ${s.tx ? `\`${s.tx}\`` : ""} |`);
    }
  }
  return L.join("\n") + "\n";
}

main().then((code) => process.exit(code)).catch((e) => { console.error(`run failed: ${e.stack ?? e}`); process.exit(2); });
