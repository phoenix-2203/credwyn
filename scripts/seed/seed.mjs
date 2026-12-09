#!/usr/bin/env node
// P8 seed tools. Devnet only for now: the devnet's global_dao is a KYC issuer and holds plenty of MEC.
// (On the public testnet, ME IDs come from the faucet's "Testnet ME ID" tab and MEC from the faucet.)
//
//   node scripts/seed/seed.mjs wallet [--name ada] [--mec 50] [--deposit 40] [--term 30]
//       New plain-secp256k1 test wallet: funded from global_dao, given a KYC-level-2 ME ID, optionally a
//       fixed deposit opened with MsgDoFixedDepositForSctPrompt (the kind contracts can read, P10).
//       Appends NAME_ADDRESS / NAME_MNEMONIC to .env.seed in the repo root (git-ignored).
//
// Reads GLOBAL_DAO_MNEMONIC from the repo's .env (the public devnet mnemonic from me-hub docker/QUICKSTART.md).
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DirectSecp256k1HdWallet, Registry } from "@cosmjs/proto-signing";
import { SigningStargateClient, StargateClient, defaultRegistryTypes } from "@cosmjs/stargate";
import { ethKeyFromMnemonic, accountParser, signAndBroadcastEth } from "./lib/ethsigner.mjs";
import { ME_TYPES, pubkeyJson } from "./lib/me-msgs.mjs";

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

  if (a._[0] !== "wallet") {
    console.error("usage: node scripts/seed/seed.mjs wallet [--name ada] [--mec 50] [--deposit 40] [--term 30]");
    process.exit(1);
  }

  const name = String(a.name ?? `test${Date.now() % 100000}`).toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  const client = await StargateClient.connect(dep.rpc, { accountParser });
  const dao = ethKeyFromMnemonic(env.GLOBAL_DAO_MNEMONIC);

  const wallet = await DirectSecp256k1HdWallet.generate(24, { prefix: "me" });
  const [acct] = await wallet.getAccounts();
  const did = "9" + String(Date.now()).slice(-9) + String(Math.floor(Math.random() * 1000)).padStart(3, "0");
  console.log(`${name}: ${acct.address}  ME ID ${did}`);

  check(`fund ${a.mec ?? 50} MEC`, await signAndBroadcastEth(client, registry, dao, [{
    typeUrl: "/cosmos.bank.v1beta1.MsgSend",
    value: { fromAddress: dao.address, toAddress: acct.address, amount: [{ denom: "umec", amount: umec(a.mec ?? 50) }] },
  }], { gas: 200000 }));

  check("KYC level 2 ME ID", await signAndBroadcastEth(client, registry, dao, [{
    typeUrl: "/metaearth.kyc.MsgApprove",
    value: { issuer: dao.address, did, regionId: "me_earth", address: acct.address, pubkey: pubkeyJson(acct.pubkey),
      level: "KYC_LEVEL_TWO", uri: "credwyn-seed", hash: "credwyn-seed", inviter: dao.address },
  }], { gas: 1_000_000 }));

  if (a.deposit) {
    const sc = await SigningStargateClient.connectWithSigner(dep.rpc, wallet, { registry, accountParser });
    const gas = 400_000;
    check(`fixed deposit ${a.deposit} MEC for ${a.term ?? 30} days (SCT prompt)`, await sc.signAndBroadcast(acct.address, [{
      typeUrl: "/metaearth.wstaking.MsgDoFixedDepositForSctPrompt",
      value: { account: acct.address, principal: { denom: "umec", amount: umec(a.deposit) }, term: Number(a.term ?? 30) },
    }], { amount: [{ denom: "umec", amount: String(gas / 10) }], gas: String(gas) }));
  }

  appendFileSync(resolve(ROOT, ".env.seed"), `${name}_ADDRESS=${acct.address}\n${name}_MEID=${did}\n${name}_MNEMONIC="${wallet.mnemonic}"\n`, { mode: 0o600 });
  console.log(`  saved to .env.seed (git-ignored)`);
}

main().catch(e => { console.error(e.message ?? e); process.exit(1); });
