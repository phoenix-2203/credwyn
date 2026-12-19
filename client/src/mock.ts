// In-memory stand-in for the Credwyn contracts + the ME Hub queries they use.
// Follows INTERFACE.md v1.0.0 and config/credwyn.default.json:
//   - one open loan per ME ID; an unpaid default also blocks borrowing. Each ME ID has one address: ME's
//     Query/Did doesn't resolve sub-accounts, so a second wallet has no ME ID (spike C1-2, QUESTIONS.md Q03)
//   - on time (repaid at or before due_at) = tier + 1 (capped); late = same tier
//   - after default_at = due_at + grace, anyone can mark_default; repaying later clears it and resets tier to 0
//   - boost = deposit principal x boost_bps, capped at the base limit (v1.1), for a deposit the borrower owns
//     that ends after due_at
//   - pool value = liquidity + outstanding; defaults are written off; fees stay in the pool
// It's a demo and test double, not a reference implementation: the contracts are the source of truth.
import { CredwynError, type ActivityEvent, type BorrowArgs, type CredwynClient, type LimitArgs, type MeIdInfo, type TxResult } from "./client";
import {
  kycLevelFromName, type Did, type FixedDeposit, type KycLevelName, type LenderResponse, type LimitResponse,
  type Loan, type PassportResponse, type PoolConfig, type PoolResponse, type Uint128, type UnlockStatusResponse,
  type AgentLine, type AgentLineInfo,
} from "./types";
import { UMEC_PER_MEC, bps } from "./units";
import cfgFile from "../../config/credwyn.default.json";

const DAY = 86_400;
const mec = (n: number) => (BigInt(Math.round(n * 1e4)) * UMEC_PER_MEC / 10_000n).toString();
const PARTNER_MIN_TIER = 1;
/** Shares the pool locks forever at its first deposit (credwyn-pool LOCKED_SHARES, C8). */
const LOCKED_SHARES = 1_000n;
/** Savings boost rules from interface v1.2.0 (credwyn_types::pool, QUESTIONS.md Q10). */
const BOOST_MIN_TIER = 1;
const BOOST_CAP_BPS = 5_000;
/** A tier step needs a loan of at least half its tier limit, held min_duration_seconds (v1.3.0, QUESTIONS.md P15). */
export const TIER_CREDIT_MIN_BPS = 5_000;

/** Pool settings from config/credwyn.default.json (CHAIN's file, the same one the deploy script reads). */
export const DEFAULT_MOCK_CONFIG: PoolConfig = {
  admin: "me1mockadmin",
  passport: "me1mockpassport",
  denom: cfgFile.denom,
  min_kyc_level: kycLevelFromName(cfgFile.min_kyc_level),
  tier_limits: cfgFile.tier_limits_umec,
  fee_bps: cfgFile.fee_bps,
  grace_seconds: cfgFile.grace_seconds,
  min_duration_seconds: cfgFile.min_duration_seconds,
  max_duration_seconds: cfgFile.max_duration_seconds,
  boost_bps: cfgFile.boost_bps,
  paused: false,
};

/** A demo wallet the app can switch to. Mock-only. */
export interface DemoIdentity {
  key: string;
  name: string;
  address: string;
  /** One line on what this wallet demonstrates. */
  shows: string;
}

export const DEMO_IDENTITIES: DemoIdentity[] = [
  { key: "ada", name: "Ada", address: "me1ada0demo0000000000000000000000000ada", shows: "Good history, tier 2, with savings that can raise her limit" },
  { key: "bayo", name: "Bayo", address: "me1bayo0demo00000000000000000000000bayo", shows: "New borrower at tier 0" },
  { key: "efe", name: "Efe", address: "me1efe0demo00000000000000000000000000efe", shows: "Unpaid default, so borrowing is locked until she repays" },
  { key: "efe2", name: "Efe's new wallet", address: "me1efe0demo0000000000000000000000000new", shows: "Efe tries a fresh wallet to get round her default. It has no ME ID, so it's refused" },
  { key: "dami", name: "Dami", address: "me1dami0demo00000000000000000000000dami", shows: "Has an ME ID, but KYC level 1 is too low" },
  { key: "funmi", name: "Funmi", address: "me1funmi0demo0000000000000000000000funmi", shows: "Lender with 500 MEC in the pool" },
  { key: "bot", name: "Ada's agent", address: "me1bot0demo000000000000000000000000agent", shows: "A bot's wallet, no ME ID of its own: it can borrow only through a line Ada gives it" },
];

export interface MockState {
  clockOffset: number;
  height: number;
  nextLoanId: number;
  config: PoolConfig;
  meIds: Record<string, MeIdInfo>; // by address (one address per ME ID, as on ME Hub)
  balances: Record<string, string>; // umec by address
  deposits: FixedDeposit[];
  passports: Record<Did, PassportResponse>;
  loans: Record<Did, Loan[]>; // newest last
  pool: { liquidity: string; outstanding: string; totalShares: string; defaultedPrincipal: string; feesEarned: string; loansMade: number };
  shares: Record<string, string>; // lender shares by address
  unlocked: Record<Did, boolean>;
  depositKept: Record<number, boolean>; // by loan id, set at repayment for boosted loans
  agentLines?: AgentLine[]; // v1.4.0; optional so older saved demos still load
  lenderLog?: { kind: "deposit" | "withdraw"; time: number; actor: string; amount: string }[]; // umec, so Lend's earnings are right; optional for older saved demos
}

export interface MockOptions {
  /** Simulated network delay per call, ms. Default 250. */
  latencyMs?: number;
  /** Starting chain time (seconds). Default: wall clock. */
  startTime?: number;
  /** Previously saved state (from snapshot()). */
  state?: MockState;
}

function seedState(now: number): MockState {
  const a = Object.fromEntries(DEMO_IDENTITIES.map(d => [d.key, d.address]));
  const me = (did: string, address: string, kycLevel: KycLevelName, sub_account = ""): MeIdInfo =>
    ({ did, address, status: "DID_STATUS_ACTIVE", kycLevel, sub_account });
  const passport = (did: Did, p: Partial<PassportResponse> = {}): PassportResponse => ({
    did, loans_taken: 0, repaid_on_time: 0, repaid_late: 0, defaults: 0,
    open_default: false, has_open_loan: false, tier: 0, updated_at: now, ...p,
  });
  const past = (id: number, did: Did, borrower: string, amount: number, tier: number, openedDaysAgo: number, days: number, lateDays: number | null): Loan => {
    const opened = now - openedDaysAgo * DAY;
    const due = opened + days * DAY;
    const closed = lateDays === null ? null : due + lateDays * DAY;
    const markedAt = due + 2 * DAY; // a default is marked a day after the one-day grace ends
    return {
      loan_id: id, did, borrower, amount: mec(amount), fee: bps(mec(amount), DEFAULT_MOCK_CONFIG.fee_bps).toString(), boost: "0",
      fixed_deposit_id: null, tier, opened_at: opened, due_at: due, default_at: due + DAY,
      status: closed === null ? "defaulted" : "repaid", on_time: closed === null ? null : lateDays! <= 0,
      closed_at: closed ?? markedAt, cleared_at: null,
    };
  };
  const ada = "1000000000101", efe = "1000000000103";
  return {
    clockOffset: 0,
    height: 1200,
    nextLoanId: 8,
    config: structuredClone(DEFAULT_MOCK_CONFIG),
    meIds: {
      [a.ada]: me(ada, a.ada, "KYC_LEVEL_TWO"),
      [a.bayo]: me("1000000000102", a.bayo, "KYC_LEVEL_TWO"),
      [a.efe]: me(efe, a.efe, "KYC_LEVEL_THREE"),
      [a.dami]: me("1000000000104", a.dami, "KYC_LEVEL_ONE"),
      [a.funmi]: me("1000000000105", a.funmi, "KYC_LEVEL_TWO"),
    },
    balances: {
      [a.ada]: mec(40), [a.bot]: mec(1), [a.bayo]: mec(5), [a.efe]: mec(20), [a.efe2]: mec(10),
      [a.dami]: mec(10), [a.funmi]: mec(250),
    },
    deposits: [
      { id: 11, account: a.ada, principal: mec(40), interest: mec(1.2), start_time: now - 20 * DAY, end_time: now + 70 * DAY },
      { id: 12, account: a.ada, principal: mec(8), interest: mec(0.1), start_time: now - 25 * DAY, end_time: now + 5 * DAY },
    ],
    passports: {
      [ada]: passport(ada, { loans_taken: 3, repaid_on_time: 2, repaid_late: 1, tier: 2, updated_at: now - 6 * DAY }),
      [efe]: passport(efe, { loans_taken: 2, repaid_on_time: 1, defaults: 1, open_default: true, tier: 1, updated_at: now - 9 * DAY }),
    },
    loans: {
      [ada]: [past(1, ada, a.ada, 2, 0, 80, 14, -2), past(3, ada, a.ada, 4, 1, 50, 14, 0), past(5, ada, a.ada, 7, 2, 25, 14, 3)],
      [efe]: [past(2, efe, a.efe, 2, 0, 60, 14, -1), past(7, efe, a.efe, 4, 1, 30, 14, null)],
    },
    // A busier history than the loans shown: 240 loans, 9.6 MEC of fees and Efe's 4 MEC write-off, so the value per
    // share (500 / 494.4) is what those numbers give.
    pool: { liquidity: mec(500), outstanding: "0", totalShares: mec(494.4), defaultedPrincipal: mec(4), feesEarned: mec(9.6), loansMade: 240 },
    shares: { [a.funmi]: mec(494.4) },
    unlocked: {},
    depositKept: {},
  };
}

/** v1.4.0 (credwyn_types::pool): an agent loan is at most half the owner's base tier limit; 5 lines per ME ID. */
const AGENT_CAP_BPS = 5_000;
const MAX_AGENT_LINES = 5;

/** Fixed-deposit terms (days) the mock's ME Hub offers, as on the devnet (DECISIONS.md 2026-12-08). */
const MOCK_DEPOSIT_TERMS = [1, 7, 30, 90];

const big = (s: string) => BigInt(s);
const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join("").toUpperCase();
const minBig = (a: bigint, b: bigint) => (a < b ? a : b);

export class MockClient implements CredwynClient {
  readonly kind = "mock" as const;
  private s: MockState;
  private readonly latencyMs: number;
  private readonly base: number;
  private listeners = new Set<() => void>();

  constructor(opts: MockOptions = {}) {
    this.base = opts.startTime ?? Math.floor(Date.now() / 1000);
    this.latencyMs = opts.latencyMs ?? 250;
    this.s = opts.state ? structuredClone(opts.state) : seedState(this.base);
  }

  // ---------- mock-only controls ----------
  get identities(): DemoIdentity[] { return DEMO_IDENTITIES; }
  /** Move chain time forward (to make a loan due, late, or defaultable). */
  /** Demo only: give a wallet test MEC (the demo's stand-in for the faucet). */
  airdrop(address: string, amount: Uint128) { this.setBal(address, this.bal(address) + big(amount)); this.emit(); }
  advanceTime(seconds: number) { this.s.clockOffset += seconds; this.s.height += Math.ceil(seconds / 5); this.emit(); }
  /** Demo control: the owner takes a fixed deposit out early (ME Hub allows this; QUESTIONS.md Q07). */
  withdrawFixedDeposit(address: string, id: number) {
    const i = this.s.deposits.findIndex(d => d.id === id && d.account === address);
    if (i < 0) throw new CredwynError("DepositNotOwned");
    const [d] = this.s.deposits.splice(i, 1);
    this.setBal(address, this.bal(address) + big(d.principal));
    this.emit();
  }
  reset() { this.s = seedState(this.base); this.emit(); }
  snapshot(): MockState { return structuredClone(this.s); }
  /** Called after every state change (for persisting or re-rendering). */
  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }

  // ---------- helpers ----------
  private emit() { this.listeners.forEach(fn => fn()); }
  private async wait() { if (this.latencyMs > 0) await new Promise(r => setTimeout(r, this.latencyMs)); }
  private t() { return this.base + this.s.clockOffset; }
  private tx(): TxResult { this.s.height += 1; this.emit(); return { txHash: hex(64), height: this.s.height }; }
  private totalValue() { return big(this.s.pool.liquidity) + big(this.s.pool.outstanding); }
  private bal(addr: string) { return big(this.s.balances[addr] ?? "0"); }
  private setBal(addr: string, v: bigint) { this.s.balances[addr] = v.toString(); }
  private emptyPassport(did: Did): PassportResponse {
    return { did, loans_taken: 0, repaid_on_time: 0, repaid_late: 0, defaults: 0, open_default: false, has_open_loan: false, tier: 0, updated_at: 0 };
  }
  private passportFor(did: Did): PassportResponse { return (this.s.passports[did] ??= { ...this.emptyPassport(did), updated_at: this.t() }); }
  private current(did: Did): Loan | undefined {
    const list = this.s.loans[did] ?? [];
    return list.find(l => l.status === "open" || l.status === "defaulted");
  }

  /** ME ID checks shared by limit() and borrow(). Throws CredwynError. */
  private requireBorrower(address: string): MeIdInfo {
    const id = this.s.meIds[address];
    if (!id) throw new CredwynError("NoMeId", `${address} has no ME ID`);
    if (id.status !== "DID_STATUS_ACTIVE") throw new CredwynError("DidInactive");
    const level = kycLevelFromName(id.kycLevel);
    if (level < this.s.config.min_kyc_level) throw new CredwynError("KycTooLow", `KYC level ${level} is below ${this.s.config.min_kyc_level}`);
    const p = this.s.passports[id.did];
    if (p && (p.has_open_loan || p.open_default)) throw new CredwynError("OpenLoanOrDefault", `ME ID ${id.did}`);
    return id;
  }

  /** The tier this pool lends at: the Passport tier capped at the pool's top tier (as the contract does). */
  private poolTier(passportTier: number) { return Math.min(passportTier, this.s.config.tier_limits.length - 1); }

  /** Boost for a deposit (capped at the base limit, interface v1.1), or a reason code why there's none. */
  private boost(address: string, fixedDepositId: number | null | undefined, dueAt: number, baseLimit: bigint, tier: number): { boost: bigint; reason: string | null } {
    if (fixedDepositId == null || this.s.config.boost_bps === 0) return { boost: 0n, reason: null };
    if (tier < BOOST_MIN_TIER) return { boost: 0n, reason: "BoostLocked" };
    const d = this.s.deposits.find(x => x.id === fixedDepositId);
    if (!d || d.account !== address) return { boost: 0n, reason: "DepositNotOwned" };
    if (d.end_time <= dueAt) return { boost: 0n, reason: "DepositUnlocksTooEarly" };
    return { boost: minBig(bps(d.principal, this.s.config.boost_bps), bps(baseLimit, BOOST_CAP_BPS)), reason: null };
  }

  // ---------- ME Hub ----------
  async now() { await this.wait(); return this.t(); }
  async head() { await this.wait(); return { height: this.s.height, time: this.t() }; }
  async meId(address: string) { await this.wait(); return this.s.meIds[address] ? structuredClone(this.s.meIds[address]) : null; }
  async balance(address: string) { await this.wait(); return this.bal(address).toString(); }
  async fixedDeposits(address: string) { await this.wait(); return structuredClone(this.s.deposits.filter(d => d.account === address)); }
  async fixedDepositTerms() { await this.wait(); return [...MOCK_DEPOSIT_TERMS]; }

  // ---------- passport ----------
  async passport(did: Did): Promise<PassportResponse> {
    await this.wait();
    return structuredClone(this.s.passports[did] ?? this.emptyPassport(did));
  }
  async passportByAddress(address: string) {
    const id = this.s.meIds[address];
    if (!id) { await this.wait(); throw new CredwynError("NoMeId", `${address} has no ME ID`); }
    return this.passport(id.did);
  }

  // ---------- pool queries ----------
  async poolConfig() { await this.wait(); return structuredClone(this.s.config); }
  async pool(): Promise<PoolResponse> {
    await this.wait();
    const p = this.s.pool;
    const openDefaults = Object.values(this.s.loans).flat().filter(l => l.status === "defaulted").length;
    const openLoans = Object.values(this.s.loans).flat().filter(l => l.status === "open").length;
    return {
      liquidity: p.liquidity, outstanding: p.outstanding, total_value: this.totalValue().toString(),
      total_shares: p.totalShares, defaulted_principal: p.defaultedPrincipal, fees_earned: p.feesEarned,
      open_loans: openLoans, open_defaults: openDefaults, loans_made: p.loansMade,
    };
  }
  async loan(did: Did) {
    await this.wait();
    const list = this.s.loans[did] ?? [];
    const l = this.current(did) ?? list[list.length - 1];
    return l ? structuredClone(l) : null;
  }
  async loans(did: Did, limit = 10) {
    await this.wait();
    return structuredClone([...(this.s.loans[did] ?? [])].reverse().slice(0, Math.min(limit, 30)));
  }

  async borrowers(): Promise<{ did: Did; address: string }[]> {
    return Object.entries(this.s.loans).filter(([, l]) => l.length > 0).map(([did, l]) => ({ did, address: l[0].borrower }));
  }

  async activity(): Promise<ActivityEvent[]> {
    await this.wait();
    // The demo keeps no event log, so this is rebuilt from its loans, lines and lenders.
    const out: ActivityEvent[] = [];
    const loans = Object.values(this.s.loans).flat();
    const first = loans.reduce((m, l) => Math.min(m, l.opened_at), this.t());
    for (const l of loans) {
      const base = { hash: null, height: 0, did: l.did, loanId: l.loan_id };
      out.push({ ...base, kind: "borrow", time: l.opened_at, actor: l.borrower, amount: l.amount, tier: l.tier, dueAt: l.due_at, agent: l.agent ?? undefined });
      if (l.status === "defaulted" || l.cleared_at) out.push({ ...base, kind: "default", time: l.default_at, actor: "" });
      const paid = (big(l.amount) + big(l.fee)).toString();
      if (l.cleared_at) out.push({ ...base, kind: "repay", time: l.cleared_at, actor: l.agent ?? l.borrower, amount: paid, onTime: false, clearedDefault: true });
      else if (l.status === "repaid" && l.closed_at) out.push({ ...base, kind: "repay", time: l.closed_at, actor: l.agent ?? l.borrower, amount: paid, onTime: !!l.on_time, clearedDefault: false });
    }
    const logged = new Set((this.s.lenderLog ?? []).map(e => e.actor));
    for (const e of this.s.lenderLog ?? []) out.push({ ...e, height: 0, hash: null });
    // Seeded lenders joined at the start, when one share was worth 1 umec.
    for (const [address, shares] of Object.entries(this.s.shares)) {
      if (!logged.has(address) && big(shares) > 0n) out.push({ kind: "deposit", time: first - 3_600, height: 0, hash: null, actor: address, amount: shares });
    }
    for (const line of this.s.agentLines ?? []) {
      out.push({ kind: "delegate", time: line.created_at, height: 0, hash: null, actor: line.owner, did: line.did, agent: line.agent, cap: line.cap });
    }
    return out.sort((x, y) => y.time - x.time);
  }

  async overdueLoans(): Promise<Loan[]> {
    await this.wait();
    const now = this.t();
    return structuredClone(Object.values(this.s.loans).flat().filter(l => l.status === "open" && now > l.default_at));
  }

  async limit(address: string, args: LimitArgs = {}): Promise<LimitResponse> {
    await this.wait();
    const c = this.s.config;
    const id = this.s.meIds[address] ?? null;
    const tier = id ? this.poolTier(this.s.passports[id.did]?.tier ?? 0) : 0;
    const base = id ? big(c.tier_limits[tier]) : 0n;
    const dueAt = this.t() + (args.duration_seconds ?? c.max_duration_seconds);
    const res = (eligible: boolean, reason: string | null, boost = 0n, boostReason: string | null = null): LimitResponse => ({
      did: id?.did ?? null, eligible, reason, kyc_level: id ? kycLevelFromName(id.kycLevel) : 0, tier,
      base_limit: base.toString(), boost: boost.toString(), boost_reason: boostReason,
      total_limit: (eligible ? minBig(base + boost, big(this.s.pool.liquidity)) : 0n).toString(),
    });
    try {
      if (c.paused) return res(false, "Paused");
      this.requireBorrower(address);
      const b = this.boost(address, args.fixed_deposit_id, dueAt, base, tier);
      return res(true, null, b.boost, b.reason);
    } catch (e) {
      if (e instanceof CredwynError) return res(false, e.code);
      throw e;
    }
  }

  async depositKept(did: Did): Promise<Record<number, boolean>> {
    await this.wait();
    const ids = new Set((this.s.loans[did] ?? []).map(l => l.loan_id));
    return Object.fromEntries(Object.entries(this.s.depositKept).filter(([id]) => ids.has(Number(id)))) as Record<number, boolean>;
  }

  async lender(address: string): Promise<LenderResponse> {
    await this.wait();
    const shares = big(this.s.shares[address] ?? "0");
    const total = big(this.s.pool.totalShares);
    return { shares: shares.toString(), value: (total === 0n ? 0n : shares * this.totalValue() / total).toString() };
  }

  // ---------- pool executes ----------
  async borrow(sender: string, args: BorrowArgs): Promise<TxResult> {
    await this.wait();
    const c = this.s.config;
    if (c.paused) throw new CredwynError("Paused");
    if (args.duration_seconds < c.min_duration_seconds) throw new CredwynError("DurationTooShort");
    if (args.duration_seconds > c.max_duration_seconds) throw new CredwynError("DurationTooLong");
    const id = this.requireBorrower(sender);
    const amount = big(args.amount);
    if (amount <= 0n) throw new CredwynError("ExceedsLimit", "amount must be positive");
    const now = this.t();
    const dueAt = now + args.duration_seconds;
    const p = this.passportFor(id.did);
    const tier = this.poolTier(p.tier);
    const base = big(c.tier_limits[tier]);
    const b = this.boost(sender, args.fixed_deposit_id, dueAt, base, tier);
    if (b.reason) throw new CredwynError(b.reason as "BoostLocked" | "DepositNotOwned" | "DepositUnlocksTooEarly");
    if (amount > base + b.boost) throw new CredwynError("ExceedsLimit");
    if (amount > big(this.s.pool.liquidity)) throw new CredwynError("InsufficientLiquidity");

    const loan: Loan = {
      loan_id: this.s.nextLoanId++, did: id.did, borrower: sender, amount: amount.toString(),
      fee: bps(amount, c.fee_bps).toString(), boost: b.boost.toString(), fixed_deposit_id: b.boost > 0n ? args.fixed_deposit_id ?? null : null,
      tier, opened_at: now, due_at: dueAt, default_at: dueAt + c.grace_seconds, status: "open",
      on_time: null, closed_at: null, cleared_at: null,
    };
    (this.s.loans[id.did] ??= []).push(loan);
    this.s.pool.liquidity = (big(this.s.pool.liquidity) - amount).toString();
    this.s.pool.outstanding = (big(this.s.pool.outstanding) + amount).toString();
    this.s.pool.loansMade += 1;
    this.setBal(sender, this.bal(sender) + amount);
    Object.assign(p, { loans_taken: p.loans_taken + 1, has_open_loan: true, updated_at: now });
    return this.tx();
  }

  async repay(sender: string): Promise<TxResult> {
    await this.wait();
    const id = this.s.meIds[sender];
    if (!id) throw new CredwynError("NoMeId", `${sender} has no ME ID`);
    const loan = this.current(id.did);
    if (!loan) throw new CredwynError("NoOpenLoan");
    return this.settle(loan, sender);
  }

  /** Full repayment of `loan` by `payer` (the contract's repay logic, shared by repay and agent_repay). */
  private settle(loan: Loan, payer: string): TxResult {
    const owed = big(loan.amount) + big(loan.fee);
    if (this.bal(payer) < owed) throw new CredwynError("InsufficientRepayment", "wallet balance is less than amount + fee");
    this.setBal(payer, this.bal(payer) - owed);
    const now = this.t();
    const p = this.passportFor(loan.did);
    if (loan.status === "open") {
      const onTime = now <= loan.due_at;
      this.s.pool.outstanding = (big(this.s.pool.outstanding) - big(loan.amount)).toString();
      // v1.3.0: a tier step needs a real loan (≥ half its tier limit, held ≥ min_duration_seconds); a repay never
      // lowers the Passport tier
      const c = this.s.config;
      const tierLimit = big(c.tier_limits[Math.min(loan.tier, c.tier_limits.length - 1)]);
      const credit = onTime && big(loan.amount) * 10_000n >= tierLimit * BigInt(TIER_CREDIT_MIN_BPS)
        && now - loan.opened_at >= c.min_duration_seconds;
      const top = c.tier_limits.length - 1;
      Object.assign(p, onTime
        ? { repaid_on_time: p.repaid_on_time + 1, tier: credit ? Math.max(p.tier, Math.min(loan.tier + 1, top)) : p.tier }
        : { repaid_late: p.repaid_late + 1 });
      Object.assign(loan, { status: "repaid", on_time: onTime, closed_at: now });
    } else {
      // repaying a defaulted loan: principal returns to liquidity, default cleared, tier back to 0
      this.s.pool.defaultedPrincipal = (big(this.s.pool.defaultedPrincipal) - big(loan.amount)).toString();
      Object.assign(p, { open_default: false, tier: 0 });
      Object.assign(loan, { status: "repaid", on_time: false, cleared_at: now }); // closed_at stays the default date
    }
    if (loan.fixed_deposit_id != null) {
      this.s.depositKept[loan.loan_id] = this.s.deposits.some(d => d.id === loan.fixed_deposit_id && d.account === payer);
    }
    this.s.pool.liquidity = (big(this.s.pool.liquidity) + owed).toString();
    this.s.pool.feesEarned = (big(this.s.pool.feesEarned) + big(loan.fee)).toString();
    Object.assign(p, { has_open_loan: false, updated_at: now });
    return this.tx();
  }

  // ---------- agent credit lines (v1.4.0) ----------
  private get lines(): AgentLine[] { return (this.s.agentLines ??= []); }

  async agentLines(by: { owner?: string; agent?: string }): Promise<AgentLineInfo[]> {
    await this.wait();
    if (!by.owner && !by.agent) throw new CredwynError("InvalidConfig", "give owner, agent or both");
    const ownerDid = by.owner ? this.s.meIds[by.owner]?.did : undefined;
    if (by.owner && !ownerDid) return [];
    return this.lines.filter(l => (!ownerDid || l.did === ownerDid) && (!by.agent || l.agent === by.agent))
      .map(l => structuredClone(this.lineInfo(l)));
  }

  private lineInfo(line: AgentLine): AgentLineInfo {
    const c = this.s.config;
    const owner = Object.values(this.s.meIds).find(m => m.did === line.did);
    try {
      if (c.paused) throw new CredwynError("Paused");
      if (!owner) throw new CredwynError("NoMeId");
      this.requireBorrower(owner.address);
      const tier = this.poolTier(this.s.passports[line.did]?.tier ?? 0);
      const base = big(c.tier_limits[tier]);
      const available = minBig(minBig(big(line.cap), base * BigInt(AGENT_CAP_BPS) / 10_000n), big(this.s.pool.liquidity));
      return { line, eligible: true, reason: null, available: available.toString() };
    } catch (e) {
      if (e instanceof CredwynError) return { line, eligible: false, reason: e.code, available: "0" };
      throw e;
    }
  }

  async delegate(sender: string, agent: string, cap: Uint128): Promise<TxResult> {
    await this.wait();
    const id = this.s.meIds[sender];
    if (!id) throw new CredwynError("NoMeId", `${sender} has no ME ID`);
    if (!agent || agent === sender || big(cap) <= 0n) throw new CredwynError("InvalidConfig", "the agent must be another wallet and the cap above 0");
    const have = this.lines.find(l => l.did === id.did && l.agent === agent);
    if (have) { have.cap = big(cap).toString(); return this.tx(); }
    if (this.lines.filter(l => l.did === id.did).length >= MAX_AGENT_LINES) throw new CredwynError("TooManyAgentLines");
    this.lines.push({ owner: sender, did: id.did, agent, cap: big(cap).toString(), created_at: this.t() });
    return this.tx();
  }

  async revoke(sender: string, agent: string): Promise<TxResult> {
    await this.wait();
    const id = this.s.meIds[sender];
    if (!id) throw new CredwynError("NoMeId", `${sender} has no ME ID`);
    const i = this.lines.findIndex(l => l.did === id.did && l.agent === agent);
    if (i < 0) throw new CredwynError("NoAgentLine");
    this.lines.splice(i, 1);
    return this.tx();
  }

  async agentBorrow(sender: string, owner: string, amount: Uint128, durationSeconds: number): Promise<TxResult> {
    await this.wait();
    const c = this.s.config;
    if (c.paused) throw new CredwynError("Paused");
    const ownerId = this.s.meIds[owner];
    const line = ownerId && this.lines.find(l => l.did === ownerId.did && l.agent === sender);
    if (!line) throw new CredwynError("NoAgentLine");
    if (durationSeconds < c.min_duration_seconds) throw new CredwynError("DurationTooShort");
    if (durationSeconds > c.max_duration_seconds) throw new CredwynError("DurationTooLong");
    const info = this.lineInfo(line);
    if (!info.eligible) throw new CredwynError((info.reason ?? "Unauthorized") as "OpenLoanOrDefault");
    const a = big(amount);
    if (a <= 0n || a > big(info.available)) throw new CredwynError("ExceedsLimit", `an agent loan is at most ${info.available} umec`);
    const now = this.t();
    const p = this.passportFor(line.did);
    const tier = this.poolTier(p.tier);
    const dueAt = now + durationSeconds;
    const loan: Loan = {
      loan_id: this.s.nextLoanId++, did: line.did, borrower: sender, amount: a.toString(), fee: bps(a, c.fee_bps).toString(),
      boost: "0", fixed_deposit_id: null, tier, opened_at: now, due_at: dueAt, default_at: dueAt + c.grace_seconds,
      status: "open", on_time: null, closed_at: null, cleared_at: null, agent: sender,
    };
    (this.s.loans[line.did] ??= []).push(loan);
    this.s.pool.liquidity = (big(this.s.pool.liquidity) - a).toString();
    this.s.pool.outstanding = (big(this.s.pool.outstanding) + a).toString();
    this.s.pool.loansMade += 1;
    this.setBal(sender, this.bal(sender) + a);
    Object.assign(p, { loans_taken: p.loans_taken + 1, has_open_loan: true, updated_at: now });
    return this.tx();
  }

  async agentRepay(sender: string, owner: string): Promise<TxResult> {
    await this.wait();
    const ownerId = this.s.meIds[owner];
    if (!ownerId) throw new CredwynError("NoMeId", `${owner} has no ME ID`);
    const loan = this.current(ownerId.did);
    if (!loan) throw new CredwynError("NoOpenLoan");
    if (loan.agent !== sender) throw new CredwynError("Unauthorized", "only the agent that borrowed can use agent_repay");
    return this.settle(loan, sender);
  }

  async deposit(sender: string, amount: Uint128): Promise<TxResult> {
    await this.wait();
    if (this.s.config.paused) throw new CredwynError("Paused");
    const a = big(amount);
    if (a <= 0n || this.bal(sender) < a) throw new CredwynError("InvalidFunds", "send a positive amount of umec you hold");
    const total = big(this.s.pool.totalShares);
    const value = this.totalValue();
    // Q05: shares exist but everything behind them has defaulted; the contract refuses until a default is repaid
    if (total > 0n && value === 0n) throw new CredwynError("InvalidFunds", "pool has no value (all lent funds defaulted)");
    const first = total === 0n;
    const minted = first ? a : a * total / value;
    const mine = first ? minted - LOCKED_SHARES : minted; // the first deposit leaves LOCKED_SHARES in the pool for good
    if (mine <= 0n) throw new CredwynError("InvalidFunds", "deposit too small");
    this.setBal(sender, this.bal(sender) - a);
    this.s.pool.liquidity = (big(this.s.pool.liquidity) + a).toString();
    this.s.pool.totalShares = (total + minted).toString();
    this.logLender(sender, "deposit", a);
    this.s.shares[sender] = (big(this.s.shares[sender] ?? "0") + mine).toString();
    return this.tx();
  }

  async withdraw(sender: string, shares: Uint128): Promise<TxResult> {
    await this.wait();
    const sh = big(shares);
    const mine = big(this.s.shares[sender] ?? "0");
    if (sh <= 0n || sh > mine) throw new CredwynError("InsufficientShares");
    const total = big(this.s.pool.totalShares);
    const value = sh * this.totalValue() / total;
    if (value > big(this.s.pool.liquidity)) throw new CredwynError("InsufficientLiquidity");
    this.logLender(sender, "withdraw", value);
    this.s.shares[sender] = (mine - sh).toString();
    this.s.pool.totalShares = (total - sh).toString();
    this.s.pool.liquidity = (big(this.s.pool.liquidity) - value).toString();
    this.setBal(sender, this.bal(sender) + value);
    return this.tx();
  }

  /** Logs a lender action in umec. A seeded lender's starting shares are logged first, as a deposit at the start. */
  private logLender(actor: string, kind: "deposit" | "withdraw", amount: bigint) {
    const log = (this.s.lenderLog ??= []);
    const held = big(this.s.shares[actor] ?? "0");
    if (held > 0n && !log.some(e => e.actor === actor)) {
      const first = Object.values(this.s.loans).flat().reduce((m, l) => Math.min(m, l.opened_at), this.t());
      log.push({ kind: "deposit", time: first - 3_600, actor, amount: held.toString() });
    }
    log.push({ kind, time: this.t(), actor, amount: amount.toString() });
  }

  async markDefault(_sender: string, did: Did): Promise<TxResult> {
    await this.wait();
    const loan = this.current(did);
    if (!loan || loan.status !== "open") throw new CredwynError("NoOpenLoan");
    if (this.t() <= loan.default_at) throw new CredwynError("NotDue");
    loan.status = "defaulted";
    loan.closed_at = this.t();
    this.s.pool.outstanding = (big(this.s.pool.outstanding) - big(loan.amount)).toString(); // written off
    this.s.pool.defaultedPrincipal = (big(this.s.pool.defaultedPrincipal) + big(loan.amount)).toString();
    const p = this.passportFor(did);
    Object.assign(p, { defaults: p.defaults + 1, open_default: true, has_open_loan: false, updated_at: this.t() });
    return this.tx();
  }

  // ---------- ME Hub fixed deposit ----------
  async openFixedDeposit(sender: string, principal: Uint128, termDays: number): Promise<TxResult> {
    await this.wait();
    if (!MOCK_DEPOSIT_TERMS.includes(termDays)) throw new Error(`ME Hub offers no ${termDays}-day term.`);
    const amount = big(principal);
    if (amount <= 0n) throw new Error("Enter an amount above zero.");
    if (amount > this.bal(sender)) throw new Error("Not enough MEC in this wallet.");
    this.setBal(sender, this.bal(sender) - amount);
    const id = Math.max(0, ...this.s.deposits.map(d => d.id)) + 1;
    // interest is shown only; at the 5% a year the devnet uses
    const interest = (amount * 500n * BigInt(termDays) / (10_000n * 365n)).toString();
    this.s.deposits.push({ id, account: sender, principal: amount.toString(), interest, start_time: this.t(), end_time: this.t() + termDays * DAY });
    return this.tx();
  }

  // ---------- partner demo ----------
  async isUnlocked(address: string): Promise<UnlockStatusResponse> {
    await this.wait();
    const id = this.s.meIds[address];
    if (!id) return { did: null, unlocked: false, eligible: false, tier: 0, reason: "NoMeId" };
    const p = this.s.passports[id.did] ?? this.emptyPassport(id.did);
    const eligible = p.tier >= PARTNER_MIN_TIER && !p.open_default;
    const reason = eligible ? null : p.open_default ? "PartnerLocked: open default" : `PartnerLocked: tier ${p.tier} is below ${PARTNER_MIN_TIER}`;
    return { did: id.did, unlocked: !!this.s.unlocked[id.did], eligible, tier: p.tier, reason };
  }

  async unlock(sender: string): Promise<TxResult> {
    await this.wait();
    const id = this.s.meIds[sender];
    if (!id) throw new CredwynError("NoMeId", `${sender} has no ME ID`);
    const p = this.s.passports[id.did] ?? this.emptyPassport(id.did);
    if (p.tier < PARTNER_MIN_TIER || p.open_default) throw new CredwynError("PartnerLocked", "needs tier 1 or above and no open default");
    this.s.unlocked[id.did] = true;
    return this.tx();
  }
}
