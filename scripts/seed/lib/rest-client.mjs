// A tiny REST stand-in for SigningCosmWasmClient, for networks whose RPC refuses POST (the public testnet,
// QUESTIONS.md P11). Offers just what lib/story.mjs uses: getBlock, queryContractSmart and execute.
import { wasmTypes } from "@cosmjs/cosmwasm-stargate";
import { encodePubkey, makeAuthInfoBytes, makeSignDoc, Registry } from "@cosmjs/proto-signing";
import { defaultRegistryTypes } from "@cosmjs/stargate";
import { encodeSecp256k1Pubkey } from "@cosmjs/amino";
import { TxRaw } from "cosmjs-types/cosmos/tx/v1beta1/tx.js";
import { SignMode } from "cosmjs-types/cosmos/tx/signing/v1beta1/signing.js";

const registry = new Registry([...defaultRegistryTypes, ...wasmTypes]);
const b64 = u8 => Buffer.from(u8).toString("base64");
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function restClient(rest, chainId, wallet) {
  const base = rest.replace(/\/$/, "");
  const get = async path => {
    const r = await fetch(base + path); const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.message ?? `REST ${r.status} ${path}`);
    return j;
  };
  const post = async (path, data) => {
    const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.message ?? `REST ${r.status} ${path}`);
    return j;
  };
  const account = async address => {
    const a = (await get(`/cosmos/auth/v1beta1/accounts/${address}`)).account;
    const b = a.base_account ?? a;
    return { accountNumber: Number(b.account_number), sequence: Number(b.sequence) };
  };
  return {
    async getBlock() { return { header: { time: (await get("/cosmos/base/tendermint/v1beta1/blocks/latest")).block.header.time } }; },
    async queryContractSmart(contract, msg) {
      return (await get(`/cosmwasm/wasm/v1/contract/${contract}/smart/${encodeURIComponent(b64(Buffer.from(JSON.stringify(msg))))}`)).data;
    },
    async execute(sender, contract, msg, _fee, _memo, funds = []) {
      const [acct] = await wallet.getAccounts();
      const messages = [{ typeUrl: "/cosmwasm.wasm.v1.MsgExecuteContract", value: { sender, contract, msg: Buffer.from(JSON.stringify(msg)), funds } }];
      const bodyBytes = registry.encode({ typeUrl: "/cosmos.tx.v1beta1.TxBody", value: { messages, memo: "" } });
      const pubkey = encodePubkey(encodeSecp256k1Pubkey(acct.pubkey));
      const { accountNumber, sequence } = await account(sender);
      const sim = await post("/cosmos/tx/v1beta1/simulate", { tx_bytes: b64(TxRaw.encode(TxRaw.fromPartial({
        bodyBytes, authInfoBytes: makeAuthInfoBytes([{ pubkey, sequence }], [], 0, undefined, undefined, SignMode.SIGN_MODE_UNSPECIFIED), signatures: [new Uint8Array()] })).finish()) });
      const gas = Math.ceil(Number(sim.gas_info.gas_used) * 1.4);
      const fee = [{ denom: "umec", amount: String(Math.max(10_000, Math.ceil(gas * 0.1))) }];
      const authInfoBytes = makeAuthInfoBytes([{ pubkey, sequence }], fee, gas, undefined, undefined);
      const { signed, signature } = await wallet.signDirect(sender, makeSignDoc(bodyBytes, authInfoBytes, chainId, accountNumber));
      const raw = TxRaw.fromPartial({ bodyBytes: signed.bodyBytes, authInfoBytes: signed.authInfoBytes, signatures: [Buffer.from(signature.signature, "base64")] });
      const res = (await post("/cosmos/tx/v1beta1/txs", { tx_bytes: b64(TxRaw.encode(raw).finish()), mode: "BROADCAST_MODE_SYNC" })).tx_response;
      if (res.code !== 0) throw new Error(res.raw_log);
      for (let i = 0; i < 40; i++) {
        await sleep(1500);
        const r = await fetch(`${base}/cosmos/tx/v1beta1/txs/${res.txhash}`);
        if (!r.ok) continue;
        const t = (await r.json()).tx_response;
        if (!t) continue;
        if (t.code !== 0) throw new Error(t.raw_log);
        return { transactionHash: res.txhash, height: Number(t.height) };
      }
      throw new Error(`tx ${res.txhash} not in a block after 60 s`);
    },
  };
}
