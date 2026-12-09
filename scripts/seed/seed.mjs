#!/usr/bin/env node
// P8 seed tools. Devnet only for now: the devnet's global_dao is a KYC issuer and holds plenty of MEC.
// (On the public testnet, ME IDs come from the faucet's "Testnet ME ID" tab and MEC from the faucet.)
//
//   node scripts/seed/seed.mjs wallet [--name ada] [--mec 50] [--deposit 40] [--term 30]
//       New plain-secp256k1 test wallet: funded from global_dao, given a KYC-level-2 ME ID, optionally a
//       fixed deposit opened with MsgDoFixedDepositForSctPrompt (the kind contracts can read, P10).
//       Appends NAME_ADDRESS / NAME_MNEMONIC to .env.seed in the repo root (git-ignored).
//
//   node scripts/seed/seed.mjs story
//       The demo story (lib/story.mjs): creates the people that don't exist yet, then moves each one a step
//       towards their goal. Run it again later to finish the parts that need time (late repayment, default).
//
// Reads GLOBAL_DAO_MNEMONIC from the repo's .env (the public devnet mnemonic from me-hub docker/QUICKSTART.md).
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DirectSecp256k1HdWallet, Registry } from "@cosmjs/proto-signing";
import { SigningStargateClient, StargateClient, defaultRegistryTypes } from "@cosmjs/stargate";
import { ethKeyFromMnemonic, accountParser, signAndBroadcastEth } from "./lib/ethsigner.mjs";
import { ME_TYPES, pubkeyJson } from "./lib/me-msgs.mjs";
import { STORY, advance, borrowerClient } from "./lib/story.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const MEC = 100_000_000n;
const umec = mec => (BigInt(Math.round(Number(mec) * 1e4)) * MEC / 10_000n).toString();
const registry = new Registry([...defaultRegistryTypes, ...ME_TYPES]);

function loadEnv(path) {
  if (!existsSync(path)) return {};
  return Object.fromEntries(readFileSync(path, "utf8").split("\n")
    .map(l => l.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)).filter(Boolean)
    .map(m => [m[1], m[2].replace(/^(['"])(.*)\1$/, "$2")]));
}
function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) out[argv[i].slice(2)] = argv[i + 1]?.startsWith("--") || argv[i + 1] === undefined ? true : argv[++i];
    else out._.push(argv[i]);
  }
  return out;
}
const check = (label, r) => {
  if (r.code !== 0) throw new Error(`${label} failed (code ${r.code}): ${r.rawLog}`);
  console.log(`  ✓ ${label}  tx ${r.transactionHash.slice(0, 10)}…`);
  return r;
};

async function main() {
  const a = args(process.argv.slice(2));
  const network = a.network ?? "devnet";
  const dep = JSON.parse(readFileSync(resolve(ROOT, `deployments/${network}.json`), "utf8"));
  if (network !== "devnet" && network !== "local") throw new Error("KYC seeding works only where we control a KYC issuer (devnet/local).");
  const env = { ...loadEnv(resolve(ROOT, ".env")), ...process.env };
  if (!env.GLOBAL_DAO_MNEMONIC) throw new Error("Set GLOBAL_DAO_MNEMONIC in .env (public devnet mnemonic, me-hub docker/QUICKSTART.md).");

  const client = await StargateClient.connect(dep.rpc, { accountParser });
  const dao = ethKeyFromMnemonic(env.GLOBAL_DAO_MNEMONIC);
  const ctx = { dep, client, dao };

  if (a._[0] === "wallet") {
    const name = String(a.name ?? `test${Date.now() % 100000}`).toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    await createWallet(ctx, name, { mec: a.mec ?? 50, kyc: "KYC_LEVEL_TWO", deposit: a.deposit, term: a.term });
  } else if (a._[0] === "story") {
    const seeded = loadEnv(resolve(ROOT, ".env.seed"));
    for (const person of STORY) {
      if (!seeded[`${person.name}_MNEMONIC`]) Object.assign(seeded, await createWallet(ctx, person.name, person));
      const w = await borrowerClient(dep.rpc, seeded[`${person.name}_MNEMONIC`]);
      const did = seeded[`${person.name}_MEID`] || null;
      const depositId = seeded[`${person.name}_DEPOSIT_ID`];
      const line = await advance({ ...person, depositId: depositId !== undefined && depositId !== "" ? Number(depositId) : null },
        w, dep.pool.address, dep.passport.address, did);
      console.log(`${person.name.padEnd(6)} ${person.role.padEnd(22)} ${line}`);
    }
  } else {
    console.error("usage: node scripts/seed/seed.mjs wallet [--name ada] [--mec 50] [--deposit 40] [--term 30]\n       node scripts/seed/seed.mjs story");
    process.exit(1);
  }
}

/** Funded plain-secp256k1 test wallet, optionally with an ME ID (MsgApprove from global_dao) and a deposit. */
async function createWallet({ dep, client, dao }, name, opts) {
  const wallet = await DirectSecp256k1HdWallet.generate(24, { prefix: "me" });
  const [acct] = await wallet.getAccounts();
  const did = opts.kyc ? "9" + String(Date.now()).slice(-9) + String(Math.floor(Math.random() * 1000)).padStart(3, "0") : "";
  console.log(`${name}: ${acct.address}${did ? `  ME ID ${did}` : "  (no ME ID)"}`);

  check(`fund ${opts.mec} MEC`, await signAndBroadcastEth(client, registry, dao, [{
    typeUrl: "/cosmos.bank.v1beta1.MsgSend",
    value: { fromAddress: dao.address, toAddress: acct.address, amount: [{ denom: "umec", amount: umec(opts.mec) }] },
  }], { gas: 200000 }));

  if (opts.kyc) {
    check(`${opts.kyc} ME ID`, await signAndBroadcastEth(client, registry, dao, [{
      typeUrl: "/metaearth.kyc.MsgApprove",
      value: { issuer: dao.address, did, regionId: "me_earth", address: acct.address, pubkey: pubkeyJson(acct.pubkey),
        level: opts.kyc, uri: "credwyn-seed", hash: "credwyn-seed", inviter: dao.address },
    }], { gas: 1_000_000 }));
  }

  let depositId = "";
  if (opts.deposit) {
    const sc = await SigningStargateClient.connectWithSigner(dep.rpc, wallet, { registry, accountParser });
    const gas = 400_000;
    check(`fixed deposit ${opts.deposit} MEC for ${opts.term ?? 30} days (SCT prompt)`, await sc.signAndBroadcast(acct.address, [{
      typeUrl: "/metaearth.wstaking.MsgDoFixedDepositForSctPrompt",
      value: { account: acct.address, principal: { denom: "umec", amount: umec(opts.deposit) }, term: Number(opts.term ?? 30) },
    }], { amount: [{ denom: "umec", amount: String(gas / 10) }], gas: String(gas) }));
    const list = await (await fetch(`${dep.rest}/metaearth/wstaking/fixed_deposit_by_acct/${acct.address}/ALL_STATE`)).json();
    depositId = list.FixedDeposit?.at(-1)?.id ?? "";
    console.log(`  deposit id ${depositId}`);
  }

  const out = { [`${name}_ADDRESS`]: acct.address, [`${name}_MEID`]: did, [`${name}_MNEMONIC`]: wallet.mnemonic, [`${name}_DEPOSIT_ID`]: depositId };
  appendFileSync(resolve(ROOT, ".env.seed"), Object.entries(out).map(([k, v]) => `${k}="${v}"`).join("\n") + "\n", { mode: 0o600 });
  console.log(`  saved to .env.seed (git-ignored)`);
  return out;
}

main().catch(e => { console.error(e.message ?? e); process.exit(1); });
