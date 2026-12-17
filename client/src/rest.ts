// REST transport for RealClient (QUESTIONS.md P11). ME's public testnet RPC answers GET but refuses every JSON-RPC
// POST, and CosmJS's RPC clients only POST. Everything Credwyn needs also exists on the REST (LCD) API, which
// accepts POST: contract queries, balances, blocks, tx search, simulate and broadcast. Signing stays in the wallet.
import { wasmTypes } from "@cosmjs/cosmwasm-stargate";
import { encodePubkey, makeAuthInfoBytes, makeSignDoc, Registry, type OfflineSigner, type EncodeObject } from "@cosmjs/proto-signing";
import { defaultRegistryTypes } from "@cosmjs/stargate";
import { encodeSecp256k1Pubkey } from "@cosmjs/amino";
import { TxRaw } from "cosmjs-types/cosmos/tx/v1beta1/tx";
import { SignMode } from "cosmjs-types/cosmos/tx/signing/v1beta1/signing";
import { isOfflineDirectSigner } from "@cosmjs/proto-signing";

export interface TxEvent { type: string; attributes: { key: string; value: string }[] }

const b64 = (bytes: Uint8Array) => {
  let s = ""; bytes.forEach(b => { s += String.fromCharCode(b); });
  return btoa(s);
};
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export class RestChain {
  readonly registry = new Registry([...defaultRegistryTypes, ...wasmTypes]);
  private signer: OfflineSigner | null = null;

  constructor(private readonly base: string, private readonly chainId: string) {
    this.base = base.replace(/\/$/, "");
  }

  private async get<T>(path: string): Promise<T> {
    const res = await fetch(this.base + path);
    const body = await res.json().catch(() => ({}));
    if (!res.ok || (typeof body.code === "number" && body.code !== 0 && body.message)) throw new Error(body.message ?? `REST ${res.status} on ${path}`);
    return body as T;
  }
  private async post<T>(path: string, data: unknown): Promise<T> {
    const res = await fetch(this.base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.message ?? `REST ${res.status} on ${path}`);
    return body as T;
  }

  async now(): Promise<number> {
    const b = await this.get<{ block: { header: { time: string } } }>("/cosmos/base/tendermint/v1beta1/blocks/latest");
    return Math.floor(Date.parse(b.block.header.time) / 1000);
  }

  async head(): Promise<{ height: number; time: number }> {
    const b = await this.get<{ block: { header: { height: string; time: string } } }>("/cosmos/base/tendermint/v1beta1/blocks/latest");
    return { height: Number(b.block.header.height), time: Math.floor(Date.parse(b.block.header.time) / 1000) };
  }

  async balance(address: string): Promise<string> {
    const b = await this.get<{ balance?: { amount: string } }>(`/cosmos/bank/v1beta1/balances/${address}/by_denom?denom=umec`);
    return b.balance?.amount ?? "0";
  }

  async smart<T>(contract: string, msg: unknown): Promise<T> {
    const q = b64(new TextEncoder().encode(JSON.stringify(msg)));
    return (await this.get<{ data: T }>(`/cosmwasm/wasm/v1/contract/${contract}/smart/${encodeURIComponent(q)}`)).data;
  }

  /** Like searchEvents, with each tx's hash, height and block time. */
  async searchTxs(conds: [string, string][]): Promise<{ hash: string; height: number; time: number; events: TxEvent[] }[]> {
    const q = conds.map(([k, v]) => `events=${encodeURIComponent(`${k}='${v}'`)}`).join("&");
    const out: { hash: string; height: number; time: number; events: TxEvent[] }[] = [];
    const limit = 100;
    type Tx = { txhash: string; height: string; timestamp: string; events?: TxEvent[] };
    for (let page = 1; page <= 50; page++) {
      const r = await this.get<{ tx_responses?: Tx[] }>(`/cosmos/tx/v1beta1/txs?${q}&page=${page}&limit=${limit}`);
      const txs = r.tx_responses ?? [];
      for (const t of txs) out.push({ hash: t.txhash, height: Number(t.height), time: Math.floor(Date.parse(t.timestamp) / 1000), events: t.events ?? [] });
      if (txs.length < limit) break;
    }
    return out;
  }

  /** Events of every tx matching all `key='value'` conditions (SDK 0.47 `events=` search). */
  async searchEvents(conds: [string, string][]): Promise<TxEvent[][]> {
    const q = conds.map(([k, v]) => `events=${encodeURIComponent(`${k}='${v}'`)}`).join("&");
    const out: TxEvent[][] = [];
    const limit = 100;
    for (let page = 1; page <= 50; page++) {
      const r = await this.get<{ tx_responses?: { events?: TxEvent[] }[] }>(`/cosmos/tx/v1beta1/txs?${q}&page=${page}&limit=${limit}`);
      const txs = r.tx_responses ?? [];
      for (const t of txs) out.push(t.events ?? []);
      if (txs.length < limit) break;
    }
    return out;
  }

  async connectSigner(signer: OfflineSigner): Promise<string[]> {
    this.signer = signer;
    return (await signer.getAccounts()).map(a => a.address);
  }
  disconnectSigner() { this.signer = null; }

  private async account(address: string): Promise<{ accountNumber: number; sequence: number }> {
    type Base = { account_number: string; sequence: string };
    const r = await this.get<{ account: Base & { base_account?: Base } }>(`/cosmos/auth/v1beta1/accounts/${address}`);
    const a = r.account.base_account ?? r.account; // EthAccount wraps a base_account
    return { accountNumber: Number(a.account_number), sequence: Number(a.sequence) };
  }

  /** Gas a set of messages uses, simulated with an unsigned tx (as CosmJS's own simulate does). */
  async simulate(sender: string, messages: EncodeObject[]): Promise<number> {
    if (!this.signer) throw new Error("Connect a wallet first.");
    const acct = (await this.signer.getAccounts()).find(a => a.address === sender);
    if (!acct) throw new Error("That wallet isn't the one connected.");
    const { sequence } = await this.account(sender);
    const bodyBytes = this.registry.encode({ typeUrl: "/cosmos.tx.v1beta1.TxBody", value: { messages, memo: "" } });
    const authInfoBytes = makeAuthInfoBytes([{ pubkey: encodePubkey(encodeSecp256k1Pubkey(acct.pubkey)), sequence }], [], 0, undefined, undefined, SignMode.SIGN_MODE_UNSPECIFIED);
    const tx = TxRaw.fromPartial({ bodyBytes, authInfoBytes, signatures: [new Uint8Array()] });
    const r = await this.post<{ gas_info?: { gas_used: string } }>("/cosmos/tx/v1beta1/simulate", { tx_bytes: b64(TxRaw.encode(tx).finish()) });
    return Number(r.gas_info?.gas_used ?? 0);
  }

  /** Sign in the wallet (direct mode), broadcast over REST, wait for the block. */
  async signAndBroadcast(sender: string, messages: EncodeObject[], fee: { amount: { denom: string; amount: string }[]; gas: string }): Promise<{ transactionHash: string; height: number }> {
    const signer = this.signer;
    if (!signer) throw new Error("Connect a wallet first.");
    if (!isOfflineDirectSigner(signer)) throw new Error("This wallet can't sign here; use Keplr or a test wallet.");
    const acct = (await signer.getAccounts()).find(a => a.address === sender);
    if (!acct) throw new Error("That wallet isn't the one connected.");
    const { accountNumber, sequence } = await this.account(sender);
    const bodyBytes = this.registry.encode({ typeUrl: "/cosmos.tx.v1beta1.TxBody", value: { messages, memo: "" } });
    const authInfoBytes = makeAuthInfoBytes([{ pubkey: encodePubkey(encodeSecp256k1Pubkey(acct.pubkey)), sequence }], fee.amount, Number(fee.gas), undefined, undefined);
    const { signed, signature } = await signer.signDirect(sender, makeSignDoc(bodyBytes, authInfoBytes, this.chainId, accountNumber));
    const raw = TxRaw.fromPartial({ bodyBytes: signed.bodyBytes, authInfoBytes: signed.authInfoBytes, signatures: [Uint8Array.from(atob(signature.signature), c => c.charCodeAt(0))] });
    const r = await this.post<{ tx_response: { txhash: string; code: number; raw_log: string } }>("/cosmos/tx/v1beta1/txs", { tx_bytes: b64(TxRaw.encode(raw).finish()), mode: "BROADCAST_MODE_SYNC" });
    if (r.tx_response.code !== 0) throw new Error(r.tx_response.raw_log);
    const hash = r.tx_response.txhash;
    for (let i = 0; i < 40; i++) {
      await sleep(1500);
      const res = await fetch(`${this.base}/cosmos/tx/v1beta1/txs/${hash}`);
      if (!res.ok) continue;
      const t = (await res.json()) as { tx_response?: { code: number; raw_log: string; height: string } };
      if (!t.tx_response) continue;
      if (t.tx_response.code !== 0) throw new Error(t.tx_response.raw_log);
      return { transactionHash: hash, height: Number(t.tx_response.height) };
    }
    throw new Error(`Sent (tx ${hash}), but it wasn't in a block after 60 seconds. Check the explorer before trying again.`);
  }
}
