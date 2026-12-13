// RealClient: CredwynClient against deployed contracts (P7).
// Reads deployments/<network>.json (written by CHAIN's deploy script). Queries go to the contracts and to ME Hub's
// REST API; transactions are signed by any CosmJS OfflineSigner (Keplr, or a local test wallet).
import { CosmWasmClient, SigningCosmWasmClient, type SigningCosmWasmClientOptions } from "@cosmjs/cosmwasm-stargate";
import type { OfflineSigner } from "@cosmjs/proto-signing";
import { accountFromAny, GasPrice, type Account } from "@cosmjs/stargate";
import { connectComet, type CometClient } from "@cosmjs/tendermint-rpc";
import { BaseAccount } from "cosmjs-types/cosmos/auth/v1beta1/auth";
import { BinaryReader } from "cosmjs-types/binary";
import type { Any } from "cosmjs-types/google/protobuf/any";
import { RestChain, type TxEvent } from "./rest";
import { CredwynError, type BorrowArgs, type CredwynClient, type LimitArgs, type MeIdInfo, type TxResult } from "./client";
import {
  errorCodeFrom, type Did, type FixedDeposit, type LenderResponse, type LimitResponse, type Loan, type LoansResponse,
  type PassportResponse, type PoolConfig, type PoolResponse, type Uint128, type UnlockStatusResponse,
} from "./types";

export interface ContractRef { code_id: number; address: string }
export interface Deployment {
  network: string;
  chain_id: string;
  rpc: string;
  rest: string;
  explorer: string | null;
  interface_version: string;
  passport: ContractRef;
  pool: ContractRef;
  partner_demo: ContractRef;
  judge_pool?: ContractRef | null;
  judge_passport?: ContractRef | null;
  judge_partner_demo?: ContractRef | null;
}

export interface RealClientOptions {
  /** Use the judge pool (and judge Passport / partner demo if deployed) instead of the main ones. */
  judge?: boolean;
  /** Gas price in umec. The chain wants at least 10 000 umec per tx (QUESTIONS.md P07). */
  gasPriceUmec?: number;
  /** "auto" (default): RPC, and REST if the RPC refuses CosmJS (the public testnet does, QUESTIONS.md P11). */
  transport?: "auto" | "rpc" | "rest";
}

const MIN_FEE_UMEC = 10_000;
const ETH_ACCOUNT = "/ethermint.types.v1.EthAccount";

/** CosmJS can't parse Ethermint's EthAccount (genesis and eth_secp256k1 accounts); unwrap its base_account. */
export function meAccountParser(any: Any): Account {
  if (any.typeUrl === ETH_ACCOUNT) {
    const r = new BinaryReader(any.value);
    let base: BaseAccount | undefined;
    while (r.pos < r.len) {
      const tag = r.uint32();
      if (tag >>> 3 === 1) base = BaseAccount.decode(r.bytes());
      else r.skipType(tag & 7);
    }
    if (!base) throw new Error("EthAccount without base_account");
    return { address: base.address, pubkey: null, accountNumber: Number(base.accountNumber), sequence: Number(base.sequence) };
  }
  return accountFromAny(any);
}

/** SigningCosmWasmClient that understands ME Hub accounts. */
class MeSigningClient extends SigningCosmWasmClient {
  static async withSigner(comet: CometClient, signer: OfflineSigner, options: SigningCosmWasmClientOptions) {
    return new MeSigningClient(comet, signer, options);
  }
  override async getAccount(address: string): Promise<Account | null> {
    try {
      const any = await this.forceGetQueryClient().auth.account(address);
      return any ? meAccountParser(any) : null;
    } catch (e) {
      if (/rpc error: code = NotFound/i.test(String(e))) return null;
      throw e;
    }
  }
}

/** Turn a chain/contract error into a CredwynError when it carries one of the stable codes. */
function rethrow(e: unknown): never {
  const msg = e instanceof Error ? e.message : String(e);
  const code = errorCodeFrom(msg);
  if (code) throw new CredwynError(code, msg.slice(msg.indexOf(`${code}:`) + code.length + 1).trim() || undefined);
  throw e instanceof Error ? e : new Error(msg);
}

const rfc3339ToSeconds = (t: string) => Math.floor(Date.parse(t) / 1000);

export class RealClient implements CredwynClient {
  readonly kind = "real" as const;
  readonly deployment: Deployment;
  private readonly poolAddr: string;
  private readonly passportAddr: string;
  private readonly partner: string;
  private readonly gasPrice: GasPrice;
  private query!: CosmWasmClient;
  private signing: MeSigningClient | null = null;
  /** Set when talking to the chain over REST instead of RPC. */
  private restChain: RestChain | null = null;
  private signerAddresses: string[] = [];

  private constructor(dep: Deployment, opts: RealClientOptions) {
    this.deployment = dep;
    const judge = !!opts.judge && !!dep.judge_pool;
    this.poolAddr = judge ? dep.judge_pool!.address : dep.pool.address;
    this.passportAddr = judge && dep.judge_passport ? dep.judge_passport.address : dep.passport.address;
    this.partner = judge && dep.judge_partner_demo ? dep.judge_partner_demo.address : dep.partner_demo.address;
    this.gasPrice = GasPrice.fromString(`${opts.gasPriceUmec ?? 0.1}umec`);
  }

  static async connect(dep: Deployment, opts: RealClientOptions = {}): Promise<RealClient> {
    const c = new RealClient(dep, opts);
    const t = opts.transport ?? "auto";
    if (t !== "rest") {
      try {
        c.query = await CosmWasmClient.connect(dep.rpc);
        return c;
      } catch (e) {
        if (t === "rpc") throw e;
      }
    }
    c.restChain = new RestChain(dep.rest, dep.chain_id);
    return c;
  }

  /** Attach a wallet. Until then, reads work and transactions throw. */
  /** "rpc" or "rest": how this client reaches the chain. */
  get transport(): "rpc" | "rest" { return this.restChain ? "rest" : "rpc"; }

  async connectSigner(signer: OfflineSigner): Promise<string[]> {
    if (this.restChain) {
      this.signerAddresses = await this.restChain.connectSigner(signer);
      return this.signerAddresses;
    }
    const comet = await connectComet(this.deployment.rpc);
    this.signing = await MeSigningClient.withSigner(comet, signer, { gasPrice: this.gasPrice });
    this.signerAddresses = (await signer.getAccounts()).map(a => a.address);
    return this.signerAddresses;
  }

  disconnectSigner() { this.signing?.disconnect(); this.signing = null; this.restChain?.disconnectSigner(); this.signerAddresses = []; }

  explorerTx(hash: string): string | null {
    return this.deployment.explorer ? `${this.deployment.explorer.replace(/\/$/, "")}/tx/${hash}` : null;
  }

  // ---------- helpers ----------
  private async rest<T>(path: string): Promise<{ status: number; body: T }> {
    const res = await fetch(`${this.deployment.rest.replace(/\/$/, "")}${path}`);
    return { status: res.status, body: (await res.json()) as T };
  }
  private async smart<T>(contract: string, msg: unknown): Promise<T> {
    try {
      return this.restChain ? await this.restChain.smart<T>(contract, msg) : (await this.query.queryContractSmart(contract, msg)) as T;
    } catch (e) { rethrow(e); }
  }
  private async exec(sender: string, contract: string, msg: unknown, funds: { denom: string; amount: string }[] = []): Promise<TxResult> {
    if (!this.signing && !this.restChain) throw new Error("Connect a wallet first.");
    if (!this.signerAddresses.includes(sender)) throw new Error("That wallet isn't the one connected.");
    if (this.restChain) {
      try {
        const m = [{ typeUrl: "/cosmwasm.wasm.v1.MsgExecuteContract", value: { sender, contract, msg: new TextEncoder().encode(JSON.stringify(msg)), funds } }];
        const gas = Math.ceil((await this.restChain.simulate(sender, m)) * 1.4);
        const amount = Math.max(MIN_FEE_UMEC, Math.ceil(gas * this.gasPrice.amount.toFloatApproximation()));
        const r = await this.restChain.signAndBroadcast(sender, m, { amount: [{ denom: "umec", amount: String(amount) }], gas: String(gas) });
        return { txHash: r.transactionHash, height: r.height };
      } catch (e) { rethrow(e); }
    }
    if (!this.signing) throw new Error("Connect a wallet first.");
    try {
      const gas = Math.ceil((await this.signing.simulate(sender, [{
        typeUrl: "/cosmwasm.wasm.v1.MsgExecuteContract",
        value: { sender, contract, msg: new TextEncoder().encode(JSON.stringify(msg)), funds },
      }], "")) * 1.4);
      const amount = Math.max(MIN_FEE_UMEC, Math.ceil(gas * this.gasPrice.amount.toFloatApproximation()));
      const r = await this.signing.execute(sender, contract, msg, { amount: [{ denom: "umec", amount: String(amount) }], gas: String(gas) }, "", funds);
      return { txHash: r.transactionHash, height: r.height };
    } catch (e) { rethrow(e); }
  }

  // ---------- ME Hub ----------
  async now(): Promise<number> {
    if (this.restChain) return this.restChain.now();
    const b = await this.query.getBlock();
    return rfc3339ToSeconds(b.header.time);
  }

  async meId(address: string): Promise<MeIdInfo | null> {
    const r = await this.rest<{ info?: MeIdInfo; code?: number; message?: string }>(`/metaearth/did/did?address=${address}`);
    if (r.body.info) return r.body.info;
    // "not found" is HTTP 500 with did code 111 on ME Hub (wallet spike)
    if (/code 111|not found/i.test(r.body.message ?? "")) return null;
    throw new Error(`ME ID lookup failed: ${r.body.message ?? r.status}`);
  }

  async balance(address: string): Promise<Uint128> {
    if (this.restChain) return this.restChain.balance(address);
    return (await this.query.getBalance(address, "umec")).amount;
  }

  async fixedDeposits(address: string): Promise<FixedDeposit[]> {
    type Raw = { id: string; account: string; principal: { amount: string }; interest?: { amount: string }; start_time: string; end_time: string };
    const r = await this.rest<{ FixedDeposit?: Raw[] }>(`/metaearth/wstaking/fixed_deposit_by_acct/${address}/ALL_STATE`);
    return (r.body.FixedDeposit ?? []).map(d => ({
      id: Number(d.id), account: d.account, principal: d.principal.amount, interest: d.interest?.amount ?? "0",
      start_time: rfc3339ToSeconds(d.start_time), end_time: rfc3339ToSeconds(d.end_time),
    }));
  }

  // ---------- passport ----------
  passport(did: Did) { return this.smart<PassportResponse>(this.passportAddr, { passport: { did } }); }
  passportByAddress(address: string) { return this.smart<PassportResponse>(this.passportAddr, { passport_by_address: { address } }); }

  // ---------- pool queries ----------
  poolConfig() { return this.smart<PoolConfig>(this.poolAddr, { config: {} }); }
  pool() { return this.smart<PoolResponse>(this.poolAddr, { pool: {} }); }
  async loan(did: Did) { return this.smart<Loan | null>(this.poolAddr, { loan: { did } }); }
  async loans(did: Did, limit = 10) { return (await this.smart<LoansResponse>(this.poolAddr, { loans: { did, limit } })).loans; }
  limit(address: string, args: LimitArgs = {}) {
    return this.smart<LimitResponse>(this.poolAddr, { limit: { address, fixed_deposit_id: args.fixed_deposit_id ?? null, duration_seconds: args.duration_seconds ?? null } });
  }
  lender(address: string) { return this.smart<LenderResponse>(this.poolAddr, { lender: { address } }); }

  /** Events of each tx that matches every `key='value'` condition, over RPC or REST. */
  private async events(conds: [string, string][]): Promise<TxEvent[][]> {
    if (this.restChain) return this.restChain.searchEvents(conds);
    const txs = await this.query.searchTx(conds.map(([k, v]) => `${k}='${v}'`).join(" AND "));
    return txs.map(t => t.events.map(e => ({ type: e.type, attributes: e.attributes.map(a => ({ key: a.key, value: a.value })) })));
  }

  /** Built from borrow events: every ME ID that ever borrowed here, then its current loan. */
  async overdueLoans(): Promise<Loan[]> {
    const txs = await this.events([["wasm._contract_address", this.poolAddr], ["wasm.action", "borrow"]]);
    const dids = new Set<string>();
    for (const tx of txs) for (const ev of tx) {
      if (!ev.type.startsWith("wasm")) continue;
      const addr = ev.attributes.find(a => a.key === "_contract_address")?.value;
      const did = ev.attributes.find(a => a.key === "did")?.value;
      if (addr === this.poolAddr && did) dids.add(did);
    }
    const now = await this.now();
    const loans = await Promise.all([...dids].map(d => this.loan(d)));
    return loans.filter((l): l is Loan => !!l && l.status === "open" && now > l.default_at);
  }

  async borrowers(): Promise<{ did: Did; address: string }[]> {
    const txs = await this.events([["wasm._contract_address", this.poolAddr], ["wasm.action", "borrow"]]);
    const seen = new Map<string, string>();
    for (const tx of txs) for (const ev of tx) {
      if (!ev.type.startsWith("wasm")) continue;
      const get = (k: string) => ev.attributes.find(x => x.key === k)?.value;
      const did = get("did"), who = get("borrower");
      if (get("_contract_address") === this.poolAddr && get("action") === "borrow" && did && who && !seen.has(did)) seen.set(did, who);
    }
    return [...seen].map(([did, address]) => ({ did, address }));
  }

  async depositKept(did: Did): Promise<Record<number, boolean>> {
    const txs = await this.events([["wasm._contract_address", this.poolAddr], ["wasm.action", "repay"], ["wasm.did", did]]);
    const out: Record<number, boolean> = {};
    for (const tx of txs) for (const ev of tx) {
      if (!ev.type.startsWith("wasm")) continue;
      const get = (k: string) => ev.attributes.find(a => a.key === k)?.value;
      if (get("_contract_address") !== this.poolAddr || get("action") !== "repay" || get("did") !== did) continue;
      const kept = get("deposit_kept");
      if (kept === "true" || kept === "false") out[Number(get("loan_id"))] = kept === "true";
    }
    return out;
  }

  // ---------- pool executes ----------
  borrow(sender: string, a: BorrowArgs) {
    return this.exec(sender, this.poolAddr, { borrow: { amount: a.amount, duration_seconds: a.duration_seconds, fixed_deposit_id: a.fixed_deposit_id ?? null } });
  }
  async repay(sender: string) {
    const id = await this.meId(sender);
    if (!id) throw new CredwynError("NoMeId");
    const loan = await this.loan(id.did);
    if (!loan || (loan.status !== "open" && loan.status !== "defaulted")) throw new CredwynError("NoOpenLoan");
    const due = (BigInt(loan.amount) + BigInt(loan.fee)).toString();
    return this.exec(sender, this.poolAddr, { repay: {} }, [{ denom: "umec", amount: due }]);
  }
  deposit(sender: string, amount: Uint128) { return this.exec(sender, this.poolAddr, { deposit: {} }, [{ denom: "umec", amount }]); }
  withdraw(sender: string, shares: Uint128) { return this.exec(sender, this.poolAddr, { withdraw: { shares } }); }
  markDefault(sender: string, did: Did) { return this.exec(sender, this.poolAddr, { mark_default: { did } }); }

  // ---------- partner demo ----------
  isUnlocked(address: string) { return this.smart<UnlockStatusResponse>(this.partner, { is_unlocked: { address } }); }
  unlock(sender: string) { return this.exec(sender, this.partner, { unlock: {} }); }
}
