#!/usr/bin/env node
// The demo story on ME's public testnet (P8, for the C9 run records). We can't issue KYC there, so each demo wallet
// gets its MEC and its ME ID from the testnet faucet by hand, and this script does the rest.
//
//   node scripts/seed/testnet.mjs prepare    make the demo wallets (once); prints what to claim for each
//   node scripts/seed/testnet.mjs status     balance, ME ID and KYC level of each wallet, and what's still missing
//   node scripts/seed/testnet.mjs deposit    Ada: open a small "for contracts" fixed deposit (1 day) for the boost;
//                                            run it again on the day of the story
//   node scripts/seed/testnet.mjs story      move the story one step (run again later: on-time loans are held an
//                                            hour, late and default need time too)
//
// Wallets (plain secp256k1 test wallets) are kept in .env.testnet-seed, which git ignores. Amounts are small:
// the faucet gives 2 MEC per address per day. Needs deployments/testnet.json (CHAIN's testnet deploy).
// Faucet: https://www.mec.me/en-US/faucet
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DirectSecp256k1HdWallet, Registry } from "@cosmjs/proto-signing";
import { SigningStargateClient, defaultRegistryTypes } from "@cosmjs/stargate";
import { advance } from "./lib/story.mjs";
import { restClient } from "./lib/rest-client.mjs";
import { ME_TYPES } from "./lib/me-msgs.mjs";
import { TxRaw } from "cosmjs-types/cosmos/tx/v1beta1/tx.js";

const registry = new Registry([...defaultRegistryTypes, ...ME_TYPES]);

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const FILE = resolve(ROOT, ".env.testnet-seed");
const FAUCET = "https://www.mec.me/en-US/faucet";

// Same people as the devnet story, sized for the faucet. Dami (KYC level 1) is left out: on the testnet we can't
// choose a KYC level. `need` is the MEC each wallet should hold before the story runs.
export const TESTNET_STORY = [
  { name: "FUNMI", role: "lender", lend: 2, need: 2.1, meId: null }, // lending needs no ME ID; 3 of her 5 MEC fund the judge pool (C9)
  { name: "ADA", role: "on time", onTime: 2, maxBorrow: 2, need: 2.5, meId: true },
  { name: "BAYO", role: "new", need: 0.2, meId: true },
  { name: "CHIKA", role: "late", late: 1, need: 0.3, meId: true },
  { name: "EFE", role: "default", default: 1, need: 0.2, meId: true },
  { name: "EFE2", role: "new wallet, no ME ID", need: 0.1, meId: false },
];

function loadEnv(path) {
  if (!existsSync(path)) return {};
  return Object.fromEntries(readFileSync(path, "utf8").split("\n")
    .map(l => l.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)).filter(Boolean)
    .map(m => [m[1], m[2].replace(/^(['"])(.*)\1$/, "$2")]));
}
const deployment = () => {
  const p = resolve(ROOT, "deployments/testnet.json");
  if (!existsSync(p)) throw new Error("No deployments/testnet.json yet: the contracts aren't on the testnet (CHAIN's testnet deploy).");
  return JSON.parse(readFileSync(p, "utf8"));
};
const REST = () => (existsSync(resolve(ROOT, "deployments/testnet.json")) ? deployment().rest
  : JSON.parse(readFileSync(resolve(ROOT, "scripts/deploy/networks.json"), "utf8")).testnet.rest).replace(/\/$/, "");

async function meId(address) {
  const r = await fetch(`${REST()}/metaearth/did/did?address=${address}`);
  const body = await r.json().catch(() => ({}));
  return body.info ?? null;
}
async function balance(address) {
  const r = await fetch(`${REST()}/cosmos/bank/v1beta1/balances/${address}/by_denom?denom=umec`);
  const body = await r.json().catch(() => ({}));
  return Number(body.balance?.amount ?? 0) / 1e8;
}

async function prepare() {
  const have = loadEnv(FILE);
  const lines = [];
  for (const p of TESTNET_STORY) {
    if (have[`${p.name}_MNEMONIC`]) continue;
    const w = await DirectSecp256k1HdWallet.generate(24, { prefix: "me" });
    const [a] = await w.getAccounts();
    lines.push(`${p.name}_ADDRESS="${a.address}"`, `${p.name}_MNEMONIC="${w.mnemonic}"`);
    have[`${p.name}_ADDRESS`] = a.address;
  }
  if (lines.length) appendFileSync(FILE, lines.join("\n") + "\n", { mode: 0o600 });
  console.log(`Wallets in .env.testnet-seed (git-ignored). On ${FAUCET}, for each address:\n`);
  for (const p of TESTNET_STORY) {
    const what = [`claim MEC (needs ${p.need} MEC)`, p.meId === null ? "no ME ID needed" : p.meId ? "get a testnet ME ID, KYC level 2 (one real person each)" : "no ME ID: this wallet must stay without one"];
    console.log(`${p.name.padEnd(6)} ${have[`${p.name}_ADDRESS`]}\n       ${what.join("; ")}`);
  }
  console.log("\nThen run: node scripts/seed/testnet.mjs status");
}

async function status() {
  const have = loadEnv(FILE);
  let ready = true;
  for (const p of TESTNET_STORY) {
    const addr = have[`${p.name}_ADDRESS`];
    if (!addr) { console.log(`${p.name.padEnd(6)} no wallet yet: run prepare`); ready = false; continue; }
    const [bal, id] = await Promise.all([balance(addr), meId(addr)]);
    const todo = [];
    if (bal < p.need) todo.push(`needs ${(p.need - bal).toFixed(2)} more MEC`);
    if (p.meId && !id) todo.push("needs an ME ID");
    if (p.meId && id && id.kycLevel !== "KYC_LEVEL_TWO") todo.push(`KYC is ${id.kycLevel}, needs KYC_LEVEL_TWO`);
    if (p.meId === false && id) todo.push("has an ME ID but must not (pick another wallet for this role)");
    if (todo.length) ready = false;
    console.log(`${p.name.padEnd(6)} ${bal.toFixed(2).padStart(6)} MEC  ${id ? `ME ID ${id.did} ${id.kycLevel}` : "no ME ID"}  ${todo.length ? "→ " + todo.join(", ") : "ready"}`);
  }
  console.log(ready ? "\nAll ready. Next: node scripts/seed/testnet.mjs story" : "\nNot ready yet.");
}

async function deposit() {
  const have = loadEnv(FILE);
  const m = have.ADA_MNEMONIC;
  if (!m) throw new Error("Run prepare first.");
  const w = await DirectSecp256k1HdWallet.fromMnemonic(m, { prefix: "me" });
  const [a] = await w.getAccounts();
  const amount = Number(process.argv[3] ?? 1);
  const gas = 400_000;
  // "for contracts" kind: the only deposits contracts can see on the testnet (QUESTIONS.md P10). The testnet offers
  // one term, 1 day (fixed_deposit_cfg, region me_earth), which still outlasts the story's 1-hour loans.
  // Signed here and sent over REST: the testnet RPC refuses POST (QUESTIONS.md P11).
  const sc = await SigningStargateClient.offline(w, { registry });
  const acc = (await (await fetch(`${REST()}/cosmos/auth/v1beta1/accounts/${a.address}`)).json()).account;
  const baseAcc = acc.base_account ?? acc;
  const signed = await sc.sign(a.address, [{
    typeUrl: "/metaearth.wstaking.MsgDoFixedDepositForSctPrompt",
    value: { account: a.address, principal: { denom: "umec", amount: String(Math.round(amount * 1e8)) }, term: 1 },
  }], { amount: [{ denom: "umec", amount: String(gas / 10) }], gas: String(gas) }, "",
    { accountNumber: Number(baseAcc.account_number), sequence: Number(baseAcc.sequence), chainId: "mechain_400-1" });
  const res = await (await fetch(`${REST()}/cosmos/tx/v1beta1/txs`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ tx_bytes: Buffer.from(TxRaw.encode(signed).finish()).toString("base64"), mode: "BROADCAST_MODE_SYNC" }) })).json();
  const r = { code: res.tx_response?.code, rawLog: res.tx_response?.raw_log, transactionHash: res.tx_response?.txhash };
  if (r.code !== 0) throw new Error(`deposit failed (code ${r.code}): ${r.rawLog}`);
  await new Promise(ok => setTimeout(ok, 8000));
  const list = await (await fetch(`${REST()}/metaearth/wstaking/fixed_deposit_by_acct/${a.address}/ALL_STATE`)).json();
  const id = list.FixedDeposit?.at(-1)?.id ?? "";
  if (id === "") throw new Error(`deposit sent (tx ${r.transactionHash}) but not listed yet; run status in a minute`);
  appendFileSync(FILE, `ADA_DEPOSIT_ID="${id}"\n`, { mode: 0o600 });
  console.log(`Ada: ${amount} MEC fixed deposit for 1 day, id ${id}, tx ${r.transactionHash}`);
}

async function story() {
  const dep = deployment();
  const have = loadEnv(FILE);
  for (const p of TESTNET_STORY) {
    const m = have[`${p.name}_MNEMONIC`];
    if (!m) { console.log(`${p.name.padEnd(6)} no wallet: run prepare`); continue; }
    // the testnet RPC refuses POST (QUESTIONS.md P11), so the story runs over REST
    const wallet = await DirectSecp256k1HdWallet.fromMnemonic(m, { prefix: "me" });
    const [{ address }] = await wallet.getAccounts();
    const w = { client: restClient(dep.rest, dep.chain_id, wallet), address };
    const id = p.meId ? await meId(w.address) : null;
    const depositId = p.name === "ADA" && have.ADA_DEPOSIT_ID !== undefined && have.ADA_DEPOSIT_ID !== "" ? Number(have.ADA_DEPOSIT_ID) : null;
    try {
      const line = await advance({ ...p, depositId }, w, dep.pool.address, dep.passport.address, id?.did ?? null);
      console.log(`${p.name.padEnd(6)} ${p.role.padEnd(22)} ${line}`);
    } catch (e) {
      console.log(`${p.name.padEnd(6)} ${p.role.padEnd(22)} failed: ${String(e.message ?? e).slice(0, 200)}`);
    }
  }
  if (dep.explorer) console.log(`\nTransactions: ${dep.explorer} (search each address)`);
}

const cmd = process.argv[2];
const run = { prepare, status, deposit, story }[cmd];
if (!run) {
  console.error("usage: node scripts/seed/testnet.mjs prepare | status | deposit [mec] | story");
  process.exit(1);
}
run().catch(e => { console.error(e.message ?? e); process.exit(1); });
