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
import { Registry, type EncodeObject } from "@cosmjs/proto-signing";
import { defaultRegistryTypes } from "@cosmjs/stargate";
import { wasmTypes } from "@cosmjs/cosmwasm-stargate";
import { RestChain, type TxEvent } from "./rest";
import { FIXED_DEPOSIT_FOR_CONTRACTS, ME_TYPES } from "./me-msgs";
import { CredwynError, type ActivityEvent, type ActivityKind, type BorrowArgs, type CredwynClient, type LimitArgs, type MeIdInfo, type TxResult } from "./client";
import {
  errorCodeFrom, type Did, type FixedDeposit, type LenderResponse, type LimitResponse, type Loan, type LoansResponse,
  type AgentLineInfo, type AgentLinesResponse, type PassportResponse, type PoolConfig, type PoolResponse, type Uint128, type UnlockStatusResponse,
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
  private activityRest: RestChain | null = null;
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
    for (const [url, t] of ME_TYPES) c.restChain.registry.register(url, t);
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
    this.signing = await MeSigningClient.withSigner(comet, signer, {
      gasPrice: this.gasPrice, registry: new Registry([...defaultRegistryTypes, ...wasmTypes, ...ME_TYPES]),
    });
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

  async head(): Promise<{ height: number; time: number }> {
    if (this.restChain) return this.restChain.head();
    const b = await this.query.getBlock();
    return { height: b.header.height, time: rfc3339ToSeconds(b.header.time) };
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
    const list = (r.body.FixedDeposit ?? []).map(d => ({
      id: Number(d.id), account: d.account, principal: d.principal.amount, interest: d.interest?.amount ?? "0",
      start_time: rfc3339ToSeconds(d.start_time), end_time: rfc3339ToSeconds(d.end_time),
    }));
    return Promise.all(list.map(async d => {
      const readable = await this.contractsCanRead(address, d.id);
      return readable === undefined ? d : { ...d, readable };
    }));
  }

  /** Whether contracts can read this deposit, asked the way the pool asks (QUESTIONS.md P10). undefined on chains
   *  without the newer query (the devnet's me-hub), where the pool reads every deposit. */
  private async contractsCanRead(address: string, id: number): Promise<boolean | undefined> {
    try {
      const r = await this.rest<{ FixedDeposit?: { account: string }; code?: number; message?: string }>(
        `/metaearth/wstaking/fixed_deposit_for_sct_prompt/${id}?address=${address}`);
      if (r.body.FixedDeposit) return r.body.FixedDeposit.account === address;
      if (r.body.code === 12 || r.status === 501 || r.status === 404) return undefined; // not implemented here
      return false;
    } catch {
      return undefined;
    }
  }

  async fixedDepositTerms(): Promise<number[]> {
    type Cfg = { term: string; status: string };
    const r = await this.rest<{ RegionFixedDepositCfgs?: { RegionFixedDepositCfg?: Cfg[] }[] }>(`/metaearth/wstaking/fixed_deposit_cfg`);
    // terms are set per region, and the chain picks the sender's; offer the ones every region that has any offers
    const regions = (r.body.RegionFixedDepositCfgs ?? [])
      .map(x => (x.RegionFixedDepositCfg ?? []).filter(c => c.status === "FIXED_DEPOSIT_CFG_ACTIVE").map(c => Number(c.term)))
      .filter(t => t.length > 0);
    if (!regions.length) return [];
    return regions[0].filter(t => regions.every(ts => ts.includes(t))).sort((a, b) => a - b);
  }

  async openFixedDeposit(sender: string, principal: Uint128, termDays: number): Promise<TxResult> {
    return this.send(sender, [{
      typeUrl: FIXED_DEPOSIT_FOR_CONTRACTS,
      value: { account: sender, principal: { denom: "umec", amount: principal }, term: termDays },
    }]);
  }

  /** Simulate, sign in the wallet and broadcast any messages (for ME Hub messages; contract calls go through exec). */
  private async send(sender: string, messages: EncodeObject[]): Promise<TxResult> {
    if (!this.signing && !this.restChain) throw new Error("Connect a wallet first.");
    if (!this.signerAddresses.includes(sender)) throw new Error("That wallet isn't the one connected.");
    try {
      const sim = this.restChain ? await this.restChain.simulate(sender, messages) : await this.signing!.simulate(sender, messages, "");
      const gas = Math.ceil(sim * 1.4);
      const fee = { amount: [{ denom: "umec", amount: String(Math.max(MIN_FEE_UMEC, Math.ceil(gas * this.gasPrice.amount.toFloatApproximation()))) }], gas: String(gas) };
      const r = this.restChain ? await this.restChain.signAndBroadcast(sender, messages, fee) : await this.signing!.signAndBroadcast(sender, messages, fee, "");
      if ("code" in r && typeof r.code === "number" && r.code !== 0) throw new Error((r as { rawLog?: string }).rawLog ?? `code ${r.code}`);
      return { txHash: r.transactionHash, height: r.height };
    } catch (e) { rethrow(e); }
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

  async activity(): Promise<ActivityEvent[]> {
    let txs: { hash: string; height: number; time: number; events: { type: string; attributes: { key: string; value: string }[] }[] }[];
    // REST returns each tx's block time in one paged search (about 2 s for the testnet pool). Over RPC every tx needs
    // its own block lookup, so even an RPC client reads activity over REST and falls back to RPC only if REST fails.
    const conds: [string, string][] = [["wasm._contract_address", this.poolAddr]];
    try {
      txs = await (this.restChain ?? (this.activityRest ??= new RestChain(this.deployment.rest, this.deployment.chain_id))).searchTxs(conds);
    } catch (e) {
      if (this.restChain) throw e;
      const found = await this.query.searchTx(`wasm._contract_address='${this.poolAddr}'`);
      const times = new Map<number, number>();
      const heights = [...new Set(found.map(t => t.height))];
      for (let i = 0; i < heights.length; i += 8) {
        await Promise.all(heights.slice(i, i + 8).map(async h => {
          const b = await this.query.getBlock(h);
          times.set(h, Math.floor(Date.parse(b.header.time) / 1000));
        }));
      }
      txs = found.map(t => ({ hash: t.hash, height: t.height, time: times.get(t.height) ?? 0,
        events: t.events.map(e => ({ type: e.type, attributes: e.attributes.map(a => ({ key: a.key, value: a.value })) })) }));
    }
    return parseActivity(txs, this.poolAddr);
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

  // ---------- agent credit lines (v1.4.0) ----------
  async agentLines(by: { owner?: string; agent?: string }): Promise<AgentLineInfo[]> {
    const r = await this.smart<AgentLinesResponse>(this.poolAddr, { agent_lines: { owner: by.owner ?? null, agent: by.agent ?? null } });
    return r.lines;
  }
  delegate(sender: string, agent: string, cap: Uint128) { return this.exec(sender, this.poolAddr, { delegate: { agent, cap } }); }
  revoke(sender: string, agent: string) { return this.exec(sender, this.poolAddr, { revoke: { agent } }); }
  agentBorrow(sender: string, owner: string, amount: Uint128, durationSeconds: number) {
    return this.exec(sender, this.poolAddr, { agent_borrow: { owner, amount, duration_seconds: durationSeconds } });
  }
  async agentRepay(sender: string, owner: string) {
    const id = await this.meId(owner);
    if (!id) throw new CredwynError("NoMeId");
    const loan = await this.loan(id.did);
    if (!loan || (loan.status !== "open" && loan.status !== "defaulted")) throw new CredwynError("NoOpenLoan");
    if (loan.agent !== sender) throw new CredwynError("Unauthorized", "only the agent that borrowed can use agent_repay");
    const due = (BigInt(loan.amount) + BigInt(loan.fee)).toString();
    return this.exec(sender, this.poolAddr, { agent_repay: { owner } }, [{ denom: "umec", amount: due }]);
  }

  // ---------- partner demo ----------
  isUnlocked(address: string) { return this.smart<UnlockStatusResponse>(this.partner, { is_unlocked: { address } }); }
  unlock(sender: string) { return this.exec(sender, this.partner, { unlock: {} }); }
}

const KINDS: Record<string, ActivityKind> = {
  borrow: "borrow", repay: "repay", mark_default: "default", deposit: "deposit", withdraw: "withdraw",
  delegate: "delegate", revoke: "revoke",
};

/** Pool actions from tx events, newest first. Exported for tests. */
export function parseActivity(
  txs: { hash: string; height: number; time: number; events: { type: string; attributes: { key: string; value: string }[] }[] }[],
  pool: string,
): ActivityEvent[] {
  const out: ActivityEvent[] = [];
  const seen = new Set<string>();
  for (const tx of txs) {
    if (seen.has(tx.hash)) continue;
    seen.add(tx.hash);
    for (const ev of tx.events) {
      if (ev.type !== "wasm") continue;
      const a = new Map(ev.attributes.map(x => [x.key, x.value]));
      if (a.get("_contract_address") !== pool) continue;
      const kind = KINDS[a.get("action") ?? ""];
      if (!kind) continue;
      const num = (k: string) => (a.has(k) ? Number(a.get(k)) : undefined);
      const bool = (k: string) => (a.has(k) ? a.get(k) === "true" : undefined);
      const actor = a.get("borrower") ?? a.get("payer") ?? a.get("lender") ?? a.get("owner") ?? a.get("caller") ?? "";
      out.push({
        kind, time: tx.time, height: tx.height, hash: tx.hash, actor,
        did: a.get("did"), amount: a.get("amount") ?? a.get("paid"), loanId: num("loan_id"), tier: num("tier"),
        dueAt: num("due_at"), onTime: bool("on_time"), clearedDefault: bool("cleared_default"), newTier: num("new_tier"),
        agent: a.get("agent"), cap: a.get("cap"),
      });
    }
  }
  return out.sort((x, y) => y.time - x.time || y.height - x.height);
}
