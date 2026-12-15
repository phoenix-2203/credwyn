#!/usr/bin/env node
// C9: run records. Plays the Credwyn stories on a real chain and records every transaction
// (hash, height, result, the contract's events) and the state before and after, as evidence for the submission.
//
//   node scripts/deploy/run-records.mjs --network <local|devnet|testnet> [--set judge|main] [--fresh-actors]
//        [--lend <MEC>] [--loan <MEC>] [--fd <MEC>] [--fd-term <days>] [--only lender,climb,boost,default,kyc,noid,agent]
//        [--depositor lender|kyc1|plain] [--same-me-id] [--test-wallets] [--note <text>]
//
// Stories (QUESTIONS.md Q03, Q06, Q07, Q09, Q10, P12):
//   lender   a lender deposits into the pool
//   kyc      a KYC level 1 ME ID is refused (KycTooLow)
//   noid     a wallet with no ME ID is refused (NoMeId): RUN_PLAIN_MNEMONIC_<NETWORK>, else a generated wallet
//   climb    tier 0 → partner locked → borrow → second loan refused (OpenLoanOrDefault) → repay on time → tier 1
//            → the partner app unlocks (a second app reading the same record)
//   boost    "for contracts" fixed deposit → limit shows the boost → boosted loan → repay (deposit_kept)
//   default  borrow → miss the due date and grace → anyone marks the default → the same ME ID is refused
//            (OpenLoanOrDefault) → a new wallet is refused (NoMeId) → repaying the default is the way back (tier 0)
//   agent    (v1.4.0, QUESTIONS.md Q12) an agent wallet without a line is refused (NoAgentLine) → the borrower
//            delegates → over the cap is refused (ExceedsLimit) → agent borrows on the borrower's ME ID → the
//            borrower's own loan is refused (OpenLoanOrDefault) → agent repays on time → revoke → refused (NoAgentLine)
//
// Use the judge set (default): its loans last minutes, so the whole run takes about ten minutes.
//
// Actors. With --fresh-actors the script makes throwaway wallets, funds them from the lender and gives them ME IDs
// through the chain's KYC issuer: `MED_EXEC` (default `docker exec medev`) runs `med` with the `global_dao` key,
// so this only works on a chain we control (local, devnet). Their mnemonics stay in memory, never on disk.
// Without it, the actors come from the repo's .env (never committed):
//   RUN_BORROWER_MNEMONIC_<NETWORK>   KYC 2 ME ID, no open loan in the set (climb, boost)
//   RUN_DEFAULTER_MNEMONIC_<NETWORK>  KYC 2 ME ID, no open loan in the set (default)
//   RUN_KYC1_MNEMONIC_<NETWORK>       KYC 1 ME ID (kyc), optional
//   RUN_PLAIN_MNEMONIC_<NETWORK>      a wallet with no ME ID (noid), optional
// --depositor kyc1|plain makes that wallet the one that deposits in the lender story (any wallet may lend: no ME ID
// needed). The deployer still pays gas for generated wallets and marks defaults.
// The lender is the deployer (DEPLOYER_MNEMONIC_<NETWORK> or DEPLOYER_MNEMONIC). The "new wallet" is generated.
// --test-wallets (C12) keeps the deployer out of the run: the borrower pays the gas it hands out, the KYC 1 wallet (or
// the plain one) marks defaults, the plain wallet is the "new wallet" a defaulter tries, and the agent is a fixed wallet
// RUN_AGENT_MNEMONIC_<NETWORK> that its owner tops up. Nothing is generated, nothing swept.
//
// Output: deployments/runs/<network>-<UTC time>.json and .md. Exits 1 if any step didn't do what the story expects.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { CosmWasmClient, SigningCosmWasmClient } from "@cosmjs/cosmwasm-stargate";
import { DirectSecp256k1HdWallet, Registry } from "@cosmjs/proto-signing";
import { GasPrice, calculateFee, defaultRegistryTypes } from "@cosmjs/stargate";
import { wasmTypes } from "@cosmjs/cosmwasm-stargate";
import { BinaryWriter } from "cosmjs-types/binary.js";
import { Coin } from "cosmjs-types/cosmos/base/v1beta1/coin.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..", "..");
const PREFIX = "me";
const DENOM = "umec";
const UMEC = 100_000_000n;
const STORIES = ["lender", "kyc", "noid", "climb", "boost", "default", "agent"];
// Error codes from INTERFACE.md, longest first so `DurationTooLong` wins over a shorter prefix.
const CODES = [
  "NoMeId", "DidInactive", "KycTooLow", "OpenLoanOrDefault", "ExceedsLimit", "DurationTooShort", "DurationTooLong",
  "DepositNotOwned", "DepositUnlocksTooEarly", "BoostLocked", "InsufficientLiquidity", "NoOpenLoan",
  "InsufficientRepayment", "NotDue", "InsufficientShares", "PartnerLocked", "Paused", "Unauthorized", "InvalidFunds",
  "InvalidConfig", "NoAgentLine", "TooManyAgentLines",
].sort((a, b) => b.length - a.length);
const KNOWN_GLOBAL_DAO = "me139mq752delxv78jvtmwxhasyrycufsvr0mue6u";

// MsgDoFixedDepositForSctPrompt (me-hub d5d0e10, proto/metaearth/wstaking/tx.proto): the only fixed deposit that
// contracts can read on the public testnet (QUESTIONS.md P10). CosmJS has no type for it, so encode it by hand.
const SCT_DEPOSIT = "/metaearth.wstaking.MsgDoFixedDepositForSctPrompt";
const SctDepositType = {
  encode(m, w = BinaryWriter.create()) {
    if (m.account) w.uint32(10).string(m.account);
    if (m.principal) Coin.encode(m.principal, w.uint32(18).fork()).ldelim();
    if (m.term) w.uint32(24).int64(m.term);
    return w;
  },
  decode() { throw new Error("decode not needed"); },
  fromPartial: (m) => ({ account: m.account ?? "", principal: m.principal, term: BigInt(m.term ?? 0) }),
};

function usage(code, msg) {
  if (msg) console.error(`error: ${msg}`);
  console.error("usage: node scripts/deploy/run-records.mjs --network <name> [--set judge|main] [--fresh-actors] " +
    "[--lend MEC] [--loan MEC] [--fd MEC] [--fd-term days] [--only story,…]");
  process.exit(code);
}

function parseArgs(argv) {
  const a = { network: null, set: "judge", fresh: false, lend: "5", loan: "1", fd: "4", fdTerm: 1, only: STORIES, note: null, sameMeId: false, depositor: "lender", testWallets: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const next = () => { if (i + 1 >= argv.length) usage(1, `${k} needs a value`); return argv[++i]; };
    if (k === "--network") a.network = next();
    else if (k === "--set") a.set = next();
    else if (k === "--fresh-actors") a.fresh = true;
    else if (k === "--lend") a.lend = next();
    else if (k === "--loan") a.loan = next();
    else if (k === "--fd") a.fd = next();
    else if (k === "--fd-term") a.fdTerm = Number(next());
    else if (k === "--only") a.only = next().split(",").map((s) => s.trim()).filter(Boolean);
    else if (k === "--note") a.note = next();
    else if (k === "--same-me-id") a.sameMeId = true;
    else if (k === "--depositor") a.depositor = next();
    else if (k === "--test-wallets") a.testWallets = true;
    else if (k === "-h" || k === "--help") usage(0);
    else usage(1, `unknown argument: ${k}`);
  }
  if (!a.network) usage(1, "--network is required");
  if (!["judge", "main"].includes(a.set)) usage(1, "--set must be judge or main");
  for (const s of a.only) if (!STORIES.includes(s)) usage(1, `unknown story: ${s} (known: ${STORIES.join(", ")})`);
  if (a.testWallets && a.fresh) usage(1, "--test-wallets and --fresh-actors don't mix");
  if (!["lender", "kyc1", "plain"].includes(a.depositor)) usage(1, "--depositor must be lender, kyc1 or plain");
  if (!Number.isInteger(a.fdTerm) || a.fdTerm < 1) usage(1, "--fd-term must be a whole number of days");
  return a;
}

// "1.5" MEC → umec string, without floating point.
function mec(s) {
  const m = /^(\d+)(?:\.(\d{1,8}))?$/.exec(String(s));
  if (!m) throw new Error(`not an MEC amount: ${s}`);
  return (BigInt(m[1]) * UMEC + BigInt((m[2] ?? "").padEnd(8, "0") || "0")).toString();
}
const fmt = (umec) => {
  const v = BigInt(umec);
  const frac = (v % UMEC).toString().padStart(8, "0").replace(/0+$/, "");
  return `${v / UMEC}${frac ? "." + frac : ""} MEC`;
};

function loadEnv(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}

function errorCode(text) {
  for (const c of CODES) if (text.includes(`${c}:`) || text.includes(`${c} `) || text.endsWith(c)) return c;
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const args = parseArgs(process.argv.slice(2));
  loadEnv(join(ROOT, ".env"));
  const NET = args.network.toUpperCase();
  const networks = JSON.parse(readFileSync(join(HERE, "networks.json"), "utf8"));
  const net = networks[args.network];
  if (!net) usage(1, `unknown network ${args.network}`);
  const depPath = join(ROOT, "deployments", `${args.network}.json`);
  if (!existsSync(depPath)) throw new Error(`${depPath} not found: deploy first`);
  const dep = JSON.parse(readFileSync(depPath, "utf8"));
  const judge = args.set === "judge";
  const C = {
    pool: (judge ? dep.judge_pool : dep.pool)?.address,
    passport: (judge ? dep.judge_passport ?? dep.passport : dep.passport)?.address,
    partner: (judge ? dep.judge_partner_demo ?? dep.partner_demo : dep.partner_demo)?.address,
  };
  if (!C.pool || !C.passport || !C.partner) throw new Error(`deployments/${args.network}.json has no ${args.set} set`);

  const registry = new Registry([...defaultRegistryTypes, ...wasmTypes]);
  registry.register(SCT_DEPOSIT, SctDepositType);
  const gasPrice = GasPrice.fromString(net.gas_price);

  async function actor(role, mnemonic) {
    const wallet = await DirectSecp256k1HdWallet.fromMnemonic(mnemonic, { prefix: PREFIX });
    const [acc] = await wallet.getAccounts();
    const client = await SigningCosmWasmClient.connectWithSigner(net.rpc, wallet, { gasPrice, registry });
    return { role, address: acc.address, pubkey: acc.pubkey, client };
  }
  async function freshActor(role) {
    const w = await DirectSecp256k1HdWallet.generate(24, { prefix: PREFIX });
    return actor(role, w.mnemonic);
  }

  const lenderMn = process.env[`DEPLOYER_MNEMONIC_${NET}`] || process.env.DEPLOYER_MNEMONIC;
  const needLender = !args.testWallets || (args.only.includes("lender") && args.depositor === "lender");
  if (needLender && !lenderMn) throw new Error(`DEPLOYER_MNEMONIC_${NET} / DEPLOYER_MNEMONIC is not set`);
  const lender = needLender ? await actor("lender", lenderMn) : null;
  const reader = await CosmWasmClient.connect(net.rpc);
  const q = (contract, msg) => reader.queryContractSmart(contract, msg);

  const record = {
    kind: "credwyn-run-record",
    network: args.network,
    chain_id: net.chain_id,
    explorer: net.explorer,
    set: args.set,
    interface_version: dep.interface_version,
    note: args.note,
    contracts: C,
    started_at: new Date().toISOString(),
    actors: {},
    stories: [],
  };
  let failures = 0;
  let story = null;

  function begin(name, title) {
    story = { story: name, title, steps: [] };
    record.stories.push(story);
    console.log(`\n== ${name}: ${title}`);
  }
  function note(text) {
    story.steps.push({ note: text });
    console.log(`   · ${text}`);
  }
  function check(step, ok, detail) {
    step.as_expected = ok;
    if (!ok) failures++;
    console.log(`   ${ok ? "✓" : "✗"} ${step.step}${detail ? ` (${detail})` : ""}`);
  }
  async function snapshot(label, queries) {
    const out = {};
    for (const [k, [contract, msg]] of Object.entries(queries)) {
      try { out[k] = await q(contract, msg); } catch (e) { out[k] = { error: errorCode(String(e)) ?? String(e.message ?? e) }; }
    }
    story.steps.push({ snapshot: label, ...out });
    return out;
  }
  function wasmEvents(events) {
    return (events ?? []).filter((e) => e.type === "wasm").map((e) =>
      Object.fromEntries(e.attributes.filter((a) => a.key !== "_contract_address").map((a) => [a.key, a.value])));
  }

  // Sends one execute. expect = "ok" or an error code. Refusals are sent with a fixed gas limit so they land on
  // chain as failed transactions with a hash (simulation would stop them before broadcast).
  async function exec(who, stepName, contract, msg, { funds = [], expect = "ok", gas = 600000 } = {}) {
    const step = { step: stepName, actor: who.role, address: who.address, contract, msg, funds, expect };
    story.steps.push(step);
    const m = {
      typeUrl: "/cosmwasm.wasm.v1.MsgExecuteContract",
      value: { sender: who.address, contract, msg: new TextEncoder().encode(JSON.stringify(msg)), funds },
    };
    let res;
    try {
      const fee = expect === "ok" ? "auto" : calculateFee(gas, gasPrice);
      res = await who.client.signAndBroadcast(who.address, [m], fee === "auto" ? 1.4 : fee, "Credwyn run record (C9)");
    } catch (e) {
      // Refused before it reached a block (e.g. simulation): no hash, keep the reason.
      step.result = errorCode(String(e)) ?? "error";
      step.error = String(e.message ?? e).slice(0, 400);
      check(step, step.result === expect, step.result);
      return step;
    }
    step.tx = res.transactionHash;
    step.height = res.height;
    step.gas_used = String(res.gasUsed);
    if (res.code === 0) {
      step.result = "ok";
      step.events = wasmEvents(res.events);
    } else {
      step.result = errorCode(res.rawLog ?? "") ?? `code ${res.code}`;
      step.error = (res.rawLog ?? "").slice(0, 400);
    }
    check(step, step.result === expect, `${step.result}, tx ${step.tx.slice(0, 10)}…`);
    return step;
  }

  async function chainTime() {
    const b = await reader.getBlock();
    return Math.floor(new Date(b.header.time).getTime() / 1000);
  }
  async function waitUntil(t, why) {
    let now = await chainTime();
    if (now >= t) return;
    console.log(`   … waiting ${t - now}s for ${why}`);
    while (now < t) { await sleep(Math.min(10, t - now + 1) * 1000); now = await chainTime(); }
  }

  async function send(from, to, amount, why) {
    const r = await from.client.sendTokens(from.address, to.address, [{ denom: DENOM, amount }], 1.4, why);
    return r.transactionHash;
  }

  // Sends a throwaway wallet's leftover umec back to the lender, keeping the minimum fee (QUESTIONS.md P07).
  async function sweep(from) {
    const MIN_FEE = 10000n;
    const left = BigInt((await from.client.getBalance(from.address, DENOM)).amount);
    if (left <= MIN_FEE) return;
    const fee = { amount: [{ denom: DENOM, amount: MIN_FEE.toString() }], gas: "100000" };
    try {
      const r = await from.client.sendTokens(from.address, (funder ?? lender).address, [{ denom: DENOM, amount: (left - MIN_FEE).toString() }], fee, "Credwyn: leftover back");
      story.steps.push({ note: `${from.role}: ${fmt((left - MIN_FEE).toString())} sent back to the wallet that funded it (tx ${r.transactionHash})` });
    } catch (e) {
      story.steps.push({ note: `${from.role}: leftover not swept (${String(e.message ?? e).slice(0, 120)})` });
    }
  }

  // ME ID through the chain's KYC issuer (local / devnet only).
  let didSeq = 0;
  function approveKyc(who, level) {
    const exe = (process.env.MED_EXEC || "docker exec medev").split(/\s+/).filter(Boolean);
    const did = String((Math.floor(Date.now() / 1000) % 1e9) * 100 + (didSeq++ % 100)).padStart(13, "0");
    const pubkey = JSON.stringify({ "@type": "/cosmos.crypto.secp256k1.PubKey", key: Buffer.from(who.pubkey).toString("base64") });
    const issuer = process.env.KYC_ISSUER_ADDRESS || KNOWN_GLOBAL_DAO;
    const out = execFileSync(exe[0], [...exe.slice(1), "med", "tx", "kyc", "approve", did, "me_earth", who.address, pubkey,
      String(level), "uri", "hash", issuer, "--from", "global_dao", "--keyring-backend", "test", "--gas", "1000000",
      "--fees", "1000000umec", "-y", "-o", "json"], { encoding: "utf8" });
    const r = JSON.parse(out);
    if (r.code !== 0) throw new Error(`kyc approve failed for ${who.role}: ${r.raw_log}`);
    return { did, tx: r.txhash };
  }
  async function waitForDid(who) {
    for (let i = 0; i < 30; i++) {
      const l = await q(C.pool, { limit: { address: who.address } }).catch(() => null);
      if (l && l.did) return l;
      await sleep(1000);
    }
    throw new Error(`no ME ID for ${who.role} after 30 s`);
  }

  // ---- actors
  const want = new Set(args.only);
  const A = {};
  if (args.fresh) {
    if (args.network === "testnet") throw new Error("--fresh-actors needs our own KYC issuer: local or devnet only");
    const plan = [
      ["borrower", 2, want.has("climb") || want.has("boost") || want.has("agent"), BigInt(mec(args.fd)) + 2n * UMEC],
      ["defaulter", 2, want.has("default") && !args.sameMeId, UMEC],
      ["kyc1", 1, want.has("kyc"), UMEC / 5n],
    ];
    for (const [role, level, needed, funds] of plan) {
      if (!needed) continue;
      A[role] = await freshActor(role);
      const fund = await send(lender, A[role], funds.toString(), `Credwyn C9: fund ${role}`);
      const kyc = approveKyc(A[role], level);
      record.actors[role] = { address: A[role].address, funded: funds.toString(), fund_tx: fund, did: kyc.did,
        kyc_level: level, kyc_tx: kyc.tx, source: "fresh (throwaway wallet, ME ID issued by the local KYC issuer)" };
    }
    for (const role of Object.keys(A)) await waitForDid(A[role]);
  } else {
    for (const [role, key] of [["borrower", "BORROWER"], ["defaulter", "DEFAULTER"], ["kyc1", "KYC1"], ["plain", "PLAIN"], ["agent", "AGENT"]]) {
      const mn = process.env[`RUN_${key}_MNEMONIC_${NET}`];
      if (mn) { A[role] = await actor(role, mn); record.actors[role] = { address: A[role].address, source: ".env" }; }
    }
  }
  // --same-me-id: one ME ID plays borrower and defaulter (the daily check). The default story ends with the way back,
  // which resets the tier to 0, so the run can repeat every day.
  if (args.sameMeId && A.borrower && !A.defaulter) {
    A.defaulter = A.borrower;
    record.actors.defaulter = { ...record.actors.borrower, note: "same ME ID as the borrower (--same-me-id)" };
  }
  if (lender) record.actors.lender = { address: lender.address, source: "deployer" };
  // Who hands out gas and who marks defaults: the deployer, or with --test-wallets the test wallets themselves.
  const funder = args.testWallets ? A.borrower : lender;
  const keeper = args.testWallets ? (A.kyc1 ?? A.plain) : lender;
  if (args.testWallets) {
    if (want.has("default") && !keeper) throw new Error("--test-wallets: the default story needs RUN_KYC1_ or RUN_PLAIN_MNEMONIC_" + NET + " as the keeper");
    if (want.has("agent") && !A.agent) throw new Error("--test-wallets: the agent story needs RUN_AGENT_MNEMONIC_" + NET);
  }
  const lim = (who, extra = {}) => [C.pool, { limit: { address: who.address, ...extra } }];
  const pp = (who) => [C.passport, { passport_by_address: { address: who.address } }];
  const partner = (who) => [C.partner, { is_unlocked: { address: who.address } }];
  const cfg = await q(C.pool, { config: {} });
  record.pool_config = cfg;

  // ---- lender
  if (want.has("lender")) {
    begin("lender", "A lender funds the pool");
    const dep = args.depositor === "lender" ? lender : A[args.depositor];
    if (!dep) throw new Error(`--depositor ${args.depositor}: RUN_${args.depositor.toUpperCase()}_MNEMONIC_${NET} is not set`);
    if (dep !== lender) note(`the ${args.depositor} wallet lends: depositing needs no ME ID`);
    await snapshot("before", { pool: [C.pool, { pool: {} }], lender: [C.pool, { lender: { address: dep.address } }] });
    if (BigInt(mec(args.lend)) > 0n) {
      await exec(dep, "deposit", C.pool, { deposit: {} }, { funds: [{ denom: DENOM, amount: mec(args.lend) }] });
    } else note("--lend 0: no deposit");
    await snapshot("after", { pool: [C.pool, { pool: {} }], lender: [C.pool, { lender: { address: dep.address } }] });
  }

  // ---- kyc
  if (want.has("kyc")) {
    begin("kyc", "An ME ID below the pool's KYC level is refused");
    if (!A.kyc1) note("skipped: no KYC 1 actor (RUN_KYC1_MNEMONIC_<NETWORK> or --fresh-actors)");
    else {
      await snapshot("limit", { limit: lim(A.kyc1) });
      await exec(A.kyc1, "borrow at KYC 1", C.pool, { borrow: { amount: mec(args.loan), duration_seconds: cfg.min_duration_seconds } },
        { expect: "KycTooLow" });
    }
  }

  // ---- noid
  if (want.has("noid")) {
    begin("noid", "A wallet without an ME ID is refused");
    let w = A.plain;
    if (!w) {
      w = await freshActor("new wallet");
      record.actors["new wallet"] = { address: w.address, source: "generated, no ME ID" };
      await send(funder, w, (UMEC / 50n).toString(), "Credwyn: gas for the new wallet");
    }
    await snapshot("limit", { limit: lim(w) });
    await exec(w, "borrow without an ME ID", C.pool, { borrow: { amount: mec(args.loan), duration_seconds: cfg.min_duration_seconds } },
      { expect: "NoMeId" });
    if (!A.plain) await sweep(w);
  }

  // ---- climb
  if (want.has("climb")) {
    begin("climb", "On-time repayment raises the tier; a second app reads the same record");
    const b = A.borrower;
    if (!b) note("skipped: no borrower (RUN_BORROWER_MNEMONIC_<NETWORK> or --fresh-actors)");
    else {
      const s0 = await snapshot("before", { limit: lim(b), passport: pp(b), partner: partner(b) });
      const tier0 = s0.passport?.tier ?? 0;
      if (s0.passport?.has_open_loan || s0.passport?.open_default) throw new Error("borrower already has an open loan or default in this set");
      if (tier0 === 0) await exec(b, "partner unlock at tier 0", C.partner, { unlock: {} }, { expect: "PartnerLocked" });
      // At least half the tier limit, or the repay earns no tier step (TIER_CREDIT_MIN_BPS, P15).
      const half = (BigInt(cfg.tier_limits[Math.min(tier0, cfg.tier_limits.length - 1)]) + 1n) / 2n;
      const amount = BigInt(mec(args.loan)) >= half ? mec(args.loan) : half.toString();
      if (amount !== mec(args.loan)) note(`loan raised to ${fmt(amount)}: half the tier limit, so the repay counts for a tier step`);
      const dur = Math.max(cfg.min_duration_seconds, judge ? 120 : 86400);
      const br = await exec(b, `borrow ${fmt(amount)} for ${dur}s`, C.pool, { borrow: { amount, duration_seconds: dur } });
      await exec(b, "second loan, same ME ID", C.pool, { borrow: { amount, duration_seconds: dur } }, { expect: "OpenLoanOrDefault" });
      const loan = await q(C.pool, { loan: { did: s0.limit.did } });
      const owed = (BigInt(loan.amount) + BigInt(loan.fee)).toString();
      // A tier step needs the loan held for min_duration_seconds (interface v1.3.0, QUESTIONS.md P15).
      await waitUntil(loan.opened_at + cfg.min_duration_seconds, "the minimum holding time");
      const rp = await exec(b, `repay ${fmt(owed)} before due`, C.pool, { repay: {} }, { funds: [{ denom: DENOM, amount: owed }] });
      const credit = rp.events?.find((e) => e.action === "repay")?.tier_credit;
      if (credit !== undefined) story.steps.push({ note: `repay event: tier_credit ${credit}` });
      const s1 = await snapshot("after", { limit: lim(b), passport: pp(b), partner: partner(b) });
      const tierStep = { step: "tier went up by one", expect: tier0 + 1, result: s1.passport?.tier };
      story.steps.push(tierStep);
      check(tierStep, s1.passport?.tier === Math.min(tier0 + 1, cfg.tier_limits.length - 1), `tier ${tier0} → ${s1.passport?.tier}`);
      if (br.result === "ok") await exec(b, "partner unlock after the climb", C.partner, { unlock: {} });
    }
  }

  // ---- boost
  if (want.has("boost")) {
    begin("boost", "A savings deposit raises the limit (tier 1 and up, capped at half the base limit)");
    const b = A.borrower;
    if (!b) note("skipped: no borrower");
    else {
      const s0 = await snapshot("before", { limit: lim(b), passport: pp(b) });
      if ((s0.passport?.tier ?? 0) < 1) note("borrower is at tier 0: the boost is locked (BoostLocked); run climb first");
      const principal = mec(args.fd);
      const step = { step: `fixed deposit ${fmt(principal)} for ${args.fdTerm} day(s), "for contracts"`, actor: b.role,
        address: b.address, msg_type: SCT_DEPOSIT, expect: "ok" };
      story.steps.push(step);
      const r = await b.client.signAndBroadcast(b.address, [{ typeUrl: SCT_DEPOSIT, value: { account: b.address,
        principal: { denom: DENOM, amount: principal }, term: args.fdTerm } }], 1.4, "Credwyn run record (C9)");
      step.tx = r.transactionHash; step.height = r.height; step.result = r.code === 0 ? "ok" : `code ${r.code}`;
      let fdId = null;
      for (const e of r.events ?? []) for (const a of e.attributes) {
        if (fdId === null && /^(id|fixed_deposit_id|deposit_id)$/i.test(a.key) && /^\d+$/.test(a.value)) fdId = Number(a.value);
      }
      step.fixed_deposit_id = fdId;
      if (r.code !== 0) step.error = r.rawLog?.slice(0, 400);
      check(step, r.code === 0 && fdId !== null, `${step.result}, id ${fdId}`);
      if (fdId !== null) {
        const dur = Math.max(cfg.min_duration_seconds, judge ? 120 : 86400);
        const s1 = await snapshot("limit with the deposit", { limit: lim(b, { fixed_deposit_id: fdId, duration_seconds: dur }) });
        const l = s1.limit;
        const boostStep = { step: "limit shows a boost", expect: "boost > 0", result: `${fmt(l.boost ?? 0)} (base ${fmt(l.base_limit)})`,
          boost_umec: l.boost ?? "0", boost_reason: l.boost_reason ?? null };
        story.steps.push(boostStep);
        check(boostStep, BigInt(l.boost ?? 0) > 0n, `base ${fmt(l.base_limit)} + boost ${fmt(l.boost ?? 0)} = ${fmt(l.total_limit)}`);
        if (BigInt(l.boost ?? 0) > 0n) {
          const amount = l.total_limit;
          if (BigInt(amount) <= BigInt(l.base_limit)) note("pool liquidity caps the loan at the base limit; the boost shows in the limit only");
          await exec(b, `${BigInt(amount) > BigInt(l.base_limit) ? "boosted loan" : "loan with the deposit"} ${fmt(amount)}`, C.pool, { borrow: { amount, duration_seconds: dur, fixed_deposit_id: fdId } });
          const loan = await q(C.pool, { loan: { did: l.did } });
          const owed = (BigInt(loan.amount) + BigInt(loan.fee)).toString();
          await waitUntil(loan.opened_at + cfg.min_duration_seconds, "the minimum holding time");
          const rep = await exec(b, `repay ${fmt(owed)} before due`, C.pool, { repay: {} }, { funds: [{ denom: DENOM, amount: owed }] });
          const kept = rep.events?.find((e) => e.action === "repay")?.deposit_kept ?? null;
          const keptStep = { step: "repay event reports the deposit was kept", expect: "true", result: kept };
          story.steps.push(keptStep);
          check(keptStep, kept === "true", `deposit_kept ${kept}`);
          await snapshot("after", { limit: lim(b), passport: pp(b) });
        }
      }
    }
  }

  // ---- default
  if (want.has("default")) {
    begin("default", "A missed loan is marked defaulted; a new wallet doesn't escape it; repaying is the way back");
    const d = A.defaulter;
    if (!d) note("skipped: no defaulter (RUN_DEFAULTER_MNEMONIC_<NETWORK> or --fresh-actors)");
    else {
      const s0 = await snapshot("before", { limit: lim(d), passport: pp(d), partner: partner(d) });
      if (s0.passport?.has_open_loan || s0.passport?.open_default) throw new Error("defaulter already has an open loan or default in this set");
      const amount = mec(args.loan);
      const dur = cfg.min_duration_seconds;
      await exec(d, `borrow ${fmt(amount)} for ${dur}s`, C.pool, { borrow: { amount, duration_seconds: dur } });
      const loan = await q(C.pool, { loan: { did: s0.limit.did } });
      await exec(keeper, "mark_default before default_at", C.pool, { mark_default: { did: loan.did } }, { expect: "NotDue" });
      await waitUntil(loan.default_at + 1, `default_at (due + ${cfg.grace_seconds}s grace)`);
      // Anyone may call it (QUESTIONS.md Q06): here the lender does, or the keeper test wallet.
      await exec(keeper, "mark_default after default_at (anyone)", C.pool, { mark_default: { did: loan.did } });
      await snapshot("after the default", { passport: pp(d), partner: partner(d), loan: [C.pool, { loan: { did: loan.did } }] });
      await exec(d, "same ME ID borrows again", C.pool, { borrow: { amount, duration_seconds: dur } }, { expect: "OpenLoanOrDefault" });
      // A new wallet has no ME ID; a new ME ID needs a new KYC (QUESTIONS.md Q03).
      const useC = args.testWallets && A.plain;
      const fresh = useC ? A.plain : await freshActor("new wallet");
      if (useC) note("the defaulter's other wallet (test wallet C, no ME ID) tries to borrow");
      else {
        record.actors["new wallet"] = { address: fresh.address, source: "generated, no ME ID" };
        await send(funder, fresh, (UMEC / 50n).toString(), "Credwyn C9: gas for the new wallet");
      }
      await exec(fresh, "new wallet borrows", C.pool, { borrow: { amount, duration_seconds: dur } }, { expect: "NoMeId" });
      if (!useC) await sweep(fresh);
      const owed = (BigInt(loan.amount) + BigInt(loan.fee)).toString();
      await exec(d, `repay the defaulted loan (${fmt(owed)})`, C.pool, { repay: {} }, { funds: [{ denom: DENOM, amount: owed }] });
      const s2 = await snapshot("after the way back", { passport: pp(d), limit: lim(d) });
      const back = { step: "default cleared, tier back to 0", expect: "open_default false, tier 0",
        result: `open_default ${s2.passport?.open_default}, tier ${s2.passport?.tier}` };
      story.steps.push(back);
      check(back, s2.passport?.open_default === false && s2.passport?.tier === 0, back.result);
    }
  }

  // ---- agent (v1.4.0)
  if (want.has("agent")) {
    begin("agent", "An agent borrows on its owner's ME ID: the owner's credit, the owner's one open loan");
    const o = A.borrower;
    if (!o) note("skipped: no borrower to act as the owner (RUN_BORROWER_MNEMONIC_<NETWORK> or --fresh-actors)");
    else {
      const fixedAgent = args.testWallets && A.agent;
      const agent = fixedAgent ? A.agent : await freshActor("agent");
      if (!fixedAgent) record.actors.agent = { address: agent.address, source: "generated, no ME ID (the owner's agent)" };
      else record.actors.agent = { address: agent.address, source: ".env, test wallet D: the owner's agent, no ME ID" };
      const lines = (who) => [C.pool, { agent_lines: { owner: who.address } }];
      const s0 = await snapshot("before", { limit: lim(o), passport: pp(o), lines: lines(o) });
      if (s0.passport?.has_open_loan || s0.passport?.open_default) throw new Error("owner already has an open loan or default in this set");
      const tier = Math.min(s0.passport?.tier ?? 0, cfg.tier_limits.length - 1);
      const cap = (BigInt(cfg.tier_limits[tier]) / 2n).toString(); // AGENT_CAP_BPS: half the tier limit
      // the agent pays the 2% fee on top of what it borrowed, plus gas
      const agentFunds = BigInt(cap) * BigInt(cfg.fee_bps) / 10000n + UMEC / 50n;
      // The owner tops the agent up (like a real owner funding their bot); a fixed agent only gets what it lacks.
      const have = BigInt((await reader.getBalance(agent.address, DENOM)).amount);
      if (have < agentFunds) await send(funder, agent, (agentFunds - have).toString(), "Credwyn C11: fee and gas for the agent");
      else note(`the agent already holds ${fmt(have)}: no top-up`);
      // A fixed agent may still hold a line from an earlier run: revoke it first so the story starts clean.
      if (fixedAgent && (await q(C.pool, { agent_lines: { owner: o.address, agent: agent.address } })).lines?.length) {
        await exec(o, "revoke the line left from an earlier run", C.pool, { revoke: { agent: agent.address } });
      }
      const dur = Math.max(cfg.min_duration_seconds, judge ? 120 : 86400);
      const ab = (amount) => ({ agent_borrow: { owner: o.address, amount, duration_seconds: dur } });
      await exec(agent, "agent borrows without a line", C.pool, ab(cap), { expect: "NoAgentLine" });
      await exec(o, `owner delegates to the agent, cap ${fmt(cap)}`, C.pool, { delegate: { agent: agent.address, cap } });
      const s1 = await snapshot("line", { lines: lines(o) });
      const available = s1.lines?.lines?.[0]?.available ?? "0";
      await exec(agent, `agent borrows ${fmt((BigInt(cap) + 1n).toString())}, over the cap`, C.pool, ab((BigInt(cap) + 1n).toString()), { expect: "ExceedsLimit" });
      const br = await exec(agent, `agent borrows ${fmt(available)} for ${dur}s on the owner's ME ID`, C.pool, ab(available));
      const agentAttr = br.events?.find((e) => e.action === "borrow")?.agent;
      const attrStep = { step: "borrow event names the agent", expect: agent.address, result: agentAttr ?? null };
      story.steps.push(attrStep);
      check(attrStep, agentAttr === agent.address, `agent ${agentAttr}`);
      await exec(o, "owner borrows while the agent loan is open", C.pool, { borrow: { amount: available, duration_seconds: dur } },
        { expect: "OpenLoanOrDefault" });
      const loan = await q(C.pool, { loan: { did: s0.limit.did } });
      await snapshot("agent loan open", { loan: [C.pool, { loan: { did: s0.limit.did } }], passport: pp(o) });
      const owed = (BigInt(loan.amount) + BigInt(loan.fee)).toString();
      await waitUntil(loan.opened_at + cfg.min_duration_seconds, "the minimum holding time");
      const rp = await exec(agent, `agent repays ${fmt(owed)} before due`, C.pool, { agent_repay: { owner: o.address } },
        { funds: [{ denom: DENOM, amount: owed }] });
      const credit = rp.events?.find((e) => e.action === "repay")?.tier_credit;
      if (credit !== undefined) story.steps.push({ note: `repay event: tier_credit ${credit}` });
      const s2 = await snapshot("after the repay", { passport: pp(o), lines: lines(o) });
      const tierStep = { step: "the owner's tier went up by one", expect: tier + 1, result: s2.passport?.tier };
      story.steps.push(tierStep);
      check(tierStep, s2.passport?.tier === Math.min(tier + 1, cfg.tier_limits.length - 1), `tier ${tier} → ${s2.passport?.tier}`);
      await exec(o, "owner revokes the agent", C.pool, { revoke: { agent: agent.address } });
      await exec(agent, "agent borrows after the revoke", C.pool, ab(available), { expect: "NoAgentLine" });
      if (!fixedAgent) await sweep(agent);
      await snapshot("after", { lines: lines(o), limit: lim(o) });
    }
  }

  record.pool_after = await q(C.pool, { pool: {} });
  record.finished_at = new Date().toISOString();
  record.as_expected = failures === 0;

  const outDir = join(ROOT, "deployments", "runs");
  mkdirSync(outDir, { recursive: true });
  const stamp = record.started_at.replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const base = join(outDir, `${args.network}-${args.set}-${stamp}`);
  writeFileSync(`${base}.json`, JSON.stringify(record, null, 2) + "\n");
  writeFileSync(`${base}.md`, markdown(record));
  console.log(`\n${failures === 0 ? "all steps as expected" : `${failures} step(s) NOT as expected`}`);
  console.log(`wrote ${base}.json and .md`);
  process.exit(failures === 0 ? 0 : 1);
}

function markdown(r) {
  const L = [];
  L.push(`# Credwyn run record: ${r.network} (${r.chain_id}), ${r.set} set`);
  L.push("");
  L.push(`Generated by \`scripts/deploy/run-records.mjs\` (C9). Started ${r.started_at}, finished ${r.finished_at}.`);
  L.push(`Interface ${r.interface_version}. Every step ${r.as_expected ? "did" : "did **not** all do"} what the story expects.`);
  if (r.note) { L.push(""); L.push(`> ${r.note}`); }
  L.push("");
  L.push(`Contracts: pool \`${r.contracts.pool}\`, Passport \`${r.contracts.passport}\`, partner demo \`${r.contracts.partner}\`.`);
  L.push("");
  L.push("| Actor | Address | ME ID |");
  L.push("|---|---|---|");
  for (const [k, v] of Object.entries(r.actors)) L.push(`| ${k} | \`${v.address}\` | ${v.did ? `\`${v.did}\` (KYC ${v.kyc_level})` : v.source} |`);
  for (const s of r.stories) {
    L.push("");
    L.push(`## ${s.story}: ${s.title}`);
    L.push("");
    L.push("| Step | Actor | Expected | Result | Tx |");
    L.push("|---|---|---|---|---|");
    for (const st of s.steps) {
      if (st.note) { L.push(`| _${st.note}_ | | | | |`); continue; }
      if (st.snapshot) {
        const bits = [];
        if (st.passport && !st.passport.error) bits.push(`tier ${st.passport.tier}, on time ${st.passport.repaid_on_time}, defaults ${st.passport.defaults}${st.passport.open_default ? " (open)" : ""}`);
        if (st.limit && !st.limit.error) bits.push(`limit ${fmtU(st.limit.total_limit)}${st.limit.reason ? ` (${st.limit.reason})` : ""}`);
        if (st.partner && !st.partner.error) bits.push(`partner ${st.partner.unlocked ? "unlocked" : st.partner.eligible ? "eligible (not unlocked yet)" : `locked${st.partner.reason ? ` (${st.partner.reason})` : ""}`}`);
        if (st.pool && !st.pool.error) bits.push(`pool value ${fmtU(st.pool.total_value)}`);
        if (st.lender && !st.lender.error) bits.push(`lender value ${fmtU(st.lender.value)}`);
        L.push(`| _state ${st.snapshot}_ | | | ${bits.join("; ")} | |`);
        continue;
      }
      const ok = st.as_expected ? "✓" : "✗";
      L.push(`| ${st.step} | ${st.actor ?? ""} | ${st.expect} | ${ok} ${st.result ?? ""} | ${st.tx ? `\`${st.tx}\`` : ""} |`);
    }
  }
  L.push("");
  return L.join("\n");
}
function fmtU(u) {
  if (u === undefined || u === null) return "?";
  const v = BigInt(u);
  const frac = (v % 100000000n).toString().padStart(8, "0").replace(/0+$/, "");
  return `${v / 100000000n}${frac ? "." + frac : ""} MEC`;
}

main().catch((e) => {
  console.error(`run failed: ${e.message ?? e}`);
  process.exit(2);
});
