// P1 spike 3: can CosmJS sign for ME Hub accounts? Runs against the Credwyn devnet.
//   cp env.example .env   # add the public devnet mnemonic
//   npm install && npm run spike
import { readFileSync } from "node:fs";
import { StargateClient, SigningStargateClient, defaultRegistryTypes } from "@cosmjs/stargate";
import { Registry, DirectSecp256k1HdWallet } from "@cosmjs/proto-signing";
import { generateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english";
import { ethKeyFromMnemonic, accountParser, signAndBroadcastEth } from "./ethsigner.mjs";

const env = Object.fromEntries(readFileSync(".env", "utf8").split("\n").filter(l => l && !l.startsWith("#"))
  .map(l => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
const { DEVNET_RPC: RPC, DEVNET_REST: REST, GLOBAL_DAO_MNEMONIC } = env;
if (!GLOBAL_DAO_MNEMONIC) throw new Error("Set GLOBAL_DAO_MNEMONIC in .env");

const MEC = 100_000_000n;
const send = (from, to, mec) => ({ typeUrl: "/cosmos.bank.v1beta1.MsgSend",
  value: { fromAddress: from, toAddress: to, amount: [{ denom: "umec", amount: String(BigInt(mec) * MEC) }] } });
const fee = (gasPrice, gas = 200000) => ({ amount: [{ denom: "umec", amount: String(gas * gasPrice) }], gas: String(gas) });
const registry = new Registry(defaultRegistryTypes);
let failures = 0;
const report = (label, r) => {
  if (r.code !== 0) failures++;
  console.log(`${r.code === 0 ? "PASS" : "FAIL"}  ${label}  gasUsed=${r.gasUsed} tx=${r.transactionHash}${r.code ? "  log=" + r.rawLog : ""}`);
};
const accountType = async a => {
  const j = await (await fetch(`${REST}/cosmos/auth/v1beta1/accounts/${a}`)).json();
  return `${j.account?.["@type"]} / pubkey ${j.account?.pub_key?.["@type"] ?? j.account?.base_account?.pub_key?.["@type"]}`;
};

const client = await StargateClient.connect(RPC, { accountParser });
console.log("chain", await client.getChainId(), "height", await client.getHeight());

// A. eth_secp256k1 account that already has a pubkey on chain (devnet global_dao, an EthAccount)
const dao = ethKeyFromMnemonic(GLOBAL_DAO_MNEMONIC);
const eth = ethKeyFromMnemonic(generateMnemonic(wordlist));
const plainWallet = await DirectSecp256k1HdWallet.fromMnemonic(generateMnemonic(wordlist), { prefix: "me" });
const [plain] = await plainWallet.getAccounts();
report("A  eth_secp256k1 (global_dao, existing EthAccount) funds two fresh wallets",
  await signAndBroadcastEth(client, registry, dao, [send(dao.address, eth.address, 10), send(dao.address, plain.address, 10)]));

// B. fresh eth_secp256k1 account, first tx (pubkey set by this tx)
report("B  fresh eth_secp256k1 account, first tx",
  await signAndBroadcastEth(client, registry, eth, [send(eth.address, dao.address, 1)]));

// C. plain secp256k1 (coin type 118) with the stock SigningStargateClient
const sc = await SigningStargateClient.connectWithSigner(RPC, plainWallet, { accountParser });
report("C  plain secp256k1 (coin 118), stock SigningStargateClient",
  await sc.signAndBroadcast(plain.address, [send(plain.address, dao.address, 1)], fee(10)));

console.log("   eth account:  ", await accountType(eth.address));
console.log("   plain account:", await accountType(plain.address));

// D. lowest gas price we tried (node minimum-gas-prices is 0.02umec; feemarket base_fee 7 is not enforced on Cosmos txs)
report("D  eth_secp256k1 tx at 1 umec/gas",
  await signAndBroadcastEth(client, registry, dao, [send(dao.address, plain.address, 1)], { gasPrice: 1 }));

// E. ME ID lookup the app will use (REST): found, and not found
const found = await (await fetch(`${REST}/metaearth/did/did?address=${dao.address}`)).json();
console.log("E  ME ID for global_dao:", JSON.stringify(found.info));
const missing = await fetch(`${REST}/metaearth/did/did?address=${plain.address}`);
console.log("E  ME ID for a wallet without one: HTTP", missing.status, (await missing.text()).slice(0, 120));

process.exit(failures ? 1 : 0);
