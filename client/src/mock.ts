// In-memory stand-in for the Credwyn contracts + the ME Hub queries they use.
// Behaviour follows INTERFACE.md v0 and config/credwyn.default.json:
//   - one open loan per ME ID (a second wallet with the same ME ID is refused)
//   - on-time repay = +1 tier, late repay = same tier, default = locked until repaid, then tier 0
//   - limit = tier limit + boost_bps of a fixed deposit that stays locked past the due date
// It is a demo and test double, not a reference implementation: the contracts are the source of truth.
import { CredwynError, type BorrowArgs, type CredwynClient, type MeIdInfo, type TxResult } from "./client";
import type {
  Did, FixedDeposit, KycLevel, LenderResponse, LimitResponse, Loan, PassportResponse,
  PoolConfig, PoolResponse, Uint128, UnlockResponse,
} from "./types";
import { UMEC_PER_MEC, bps } from "./units";

const KYC_ORDER: KycLevel[] = ["KYC_LEVEL_NONE", "KYC_LEVEL_ONE", "KYC_LEVEL_TWO", "KYC_LEVEL_THREE", "KYC_LEVEL_FOUR"];
const DAY = 86_400;
const mec = (n: number) => (BigInt(Math.round(n * 1e4)) * UMEC_PER_MEC / 10_000n).toString();

export const DEFAULT_MOCK_CONFIG: PoolConfig = {
  admin: "me1mockadmin",
  passport: "me1mockpassport",
  denom: "umec",
  min_kyc_level: "KYC_LEVEL_TWO",
  tier_limits: [mec(2), mec(5), mec(10), mec(25)],
  fee_bps: 200,
  grace_seconds: DAY,
  max_duration_seconds: 30 * DAY,
  boost_bps: 2500,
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

interface PassportRecord extends PassportResponse {}

interface MockState {
  clockOffset: number;
  height: number;
  nextLoanId: number;
  config: PoolConfig;
  meIds: Record<string, MeIdInfo>; // by address
  balances: Record<string, string>; // umec by address
  deposits: FixedDeposit[];
  passports: Record<Did, PassportRecord>;
  loans: Record<Did, Loan>; // latest loan per ME ID
  pool: { cash: string; borrowed: string; totalShares: string; openLoans: number; defaults: number };
  shares: Record<string, string>; // lender shares by address
  unlocked: Record<string, boolean>;
}

export interface MockOptions {
  /** Simulated network delay per call, ms. Default 250. */
  latencyMs?: number;
  /** Starting chain time (seconds). Default: wall clock. */
  startTime?: number;
  /** Previously saved state (from snapshot()). */
  state?: MockState;
}

export const DEMO_IDENTITIES: DemoIdentity[] = [
  { key: "ada", name: "Ada", address: "me1ada0demo0000000000000000000000000ada", shows: "Good history, tier 2, has savings that can boost her limit" },
  { key: "ada2", name: "Ada (second wallet)", address: "me1ada0demo0000000000000000000000000two", shows: "Same ME ID as Ada: refused while Ada has a loan open" },
  { key: "bayo", name: "Bayo", address: "me1bayo0demo00000000000000000000000bayo", shows: "New borrower, tier 0" },
  { key: "efe", name: "Efe", address: "me1efe0demo00000000000000000000000000efe", shows: "Has an unpaid default, so borrowing is locked" },
  { key: "dami", name: "Dami", address: "me1dami0demo00000000000000000000000dami", shows: "ME ID without enough KYC" },
  { key: "chidi", name: "Chidi", address: "me1chidi0demo0000000000000000000000chidi", shows: "No ME ID" },
  { key: "funmi", name: "Funmi", address: "me1funmi0demo0000000000000000000000funmi", shows: "Lender with 500 MEC in the pool" },
];

function seedState(now: number): MockState {
  const a = Object.fromEntries(DEMO_IDENTITIES.map(d => [d.key, d.address]));
  const me = (did: string, address: string, kycLevel: KycLevel, sub_account = ""): MeIdInfo =>
    ({ did, address, status: "DID_STATUS_ACTIVE", kycLevel, sub_account });
  const passport = (did: Did, p: Partial<PassportRecord>): PassportRecord => ({
    did, loans_taken: 0, repaid_on_time: 0, repaid_late: 0, defaults: 0,
    open_default: false, has_open_loan: false, tier: 0, updated_at: now, ...p,
  });
  return {
    clockOffset: 0,
    height: 1200,
    nextLoanId: 8,
    config: structuredClone(DEFAULT_MOCK_CONFIG),
    meIds: {
      [a.ada]: me("1000000000101", a.ada, "KYC_LEVEL_TWO", a.ada2),
      [a.ada2]: me("1000000000101", a.ada, "KYC_LEVEL_TWO", a.ada2),
      [a.bayo]: me("1000000000102", a.bayo, "KYC_LEVEL_TWO"),
      [a.efe]: me("1000000000103", a.efe, "KYC_LEVEL_THREE"),
      [a.dami]: me("1000000000104", a.dami, "KYC_LEVEL_ONE"),
      [a.funmi]: me("1000000000105", a.funmi, "KYC_LEVEL_TWO"),
    },
    balances: {
      [a.ada]: mec(40), [a.ada2]: mec(3), [a.bayo]: mec(5), [a.efe]: mec(20),
      [a.dami]: mec(10), [a.chidi]: mec(10), [a.funmi]: mec(250),
    },
    deposits: [
      { id: 11, account: a.ada, principal: mec(40), interest: mec(1.2), start_time: now - 20 * DAY, end_time: now + 70 * DAY },
      { id: 12, account: a.ada, principal: mec(8), interest: mec(0.1), start_time: now - 25 * DAY, end_time: now + 5 * DAY },
    ],
    passports: {
      "1000000000101": passport("1000000000101", { loans_taken: 3, repaid_on_time: 2, repaid_late: 1, tier: 2, updated_at: now - 6 * DAY }),
      "1000000000102": passport("1000000000102", {}),
      "1000000000103": passport("1000000000103", { loans_taken: 2, repaid_on_time: 1, defaults: 1, open_default: true, tier: 1, updated_at: now - 9 * DAY }),
    },
    loans: {
      "1000000000103": { loan_id: 7, did: "1000000000103", borrower: a.efe, amount: mec(5), fee: mec(0.1), due_at: now - 12 * DAY, status: "defaulted" },
    },
    pool: { cash: mec(500), borrowed: "0", totalShares: mec(500), openLoans: 0, defaults: 1 },
    shares: { [a.funmi]: mec(500) },
    unlocked: {},
  };
}

const big = (s: string) => BigInt(s);
const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join("").toUpperCase();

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
  /** Move chain time forward (e.g. to make a loan due, late, or defaultable). */
  advanceTime(seconds: number) { this.s.clockOffset += seconds; this.s.height += Math.ceil(seconds / 5); this.emit(); }
  reset() { this.s = seedState(this.base); this.emit(); }
  snapshot(): MockState { return structuredClone(this.s); }
  /** Called after every state change (for persisting or re-rendering). */
  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  // ---------- helpers ----------
  private emit() { this.listeners.forEach(fn => fn()); }
  private async wait() { if (this.latencyMs > 0) await new Promise(r => setTimeout(r, this.latencyMs)); }
  private t() { return this.base + this.s.clockOffset; }
  private tx(): TxResult { this.s.height += 1; this.emit(); return { txHash: hex(64), height: this.s.height }; }
  private assets() { return big(this.s.pool.cash) + big(this.s.pool.borrowed); }
  private bal(addr: string) { return big(this.s.balances[addr] ?? "0"); }
  private setBal(addr: string, v: bigint) { this.s.balances[addr] = v.toString(); }

  private passportFor(did: Did): PassportRecord {
    return (this.s.passports[did] ??= {
      did, loans_taken: 0, repaid_on_time: 0, repaid_late: 0, defaults: 0,
      open_default: false, has_open_loan: false, tier: 0, updated_at: this.t(),
    });
  }

  /** ME ID checks shared by limit() and borrow(). Throws CredwynError. */
  private requireBorrower(address: string): MeIdInfo {
    const id = this.s.meIds[address];
    if (!id) throw new CredwynError("NoMeId");
    if (id.status !== "DID_STATUS_ACTIVE") throw new CredwynError("DidInactive", id.did);
    if (KYC_ORDER.indexOf(id.kycLevel) < KYC_ORDER.indexOf(this.s.config.min_kyc_level)) throw new CredwynError("KycTooLow", id.did);
    const p = this.s.passports[id.did];
    if (p && (p.has_open_loan || p.open_default)) throw new CredwynError("OpenLoanOrDefault", id.did);
    if (this.s.config.paused) throw new CredwynError("Paused");
    return id;
  }

  private boostFor(address: string, fixedDepositId: number | null | undefined, dueAt: number | null): bigint {
    if (fixedDepositId == null) return 0n;
    const d = this.s.deposits.find(x => x.id === fixedDepositId);
    if (!d || d.account !== address) throw new CredwynError("DepositNotOwned");
    const mustOutlast = dueAt ?? this.t();
    if (d.end_time <= mustOutlast) throw new CredwynError("DepositUnlocksTooEarly");
    return bps(d.principal, this.s.config.boost_bps);
  }

  // ---------- ME Hub ----------
  async now() { await this.wait(); return this.t(); }
  async meId(address: string) { await this.wait(); return this.s.meIds[address] ? structuredClone(this.s.meIds[address]) : null; }
  async balance(address: string) { await this.wait(); return this.bal(address).toString(); }
  async fixedDeposits(address: string) { await this.wait(); return structuredClone(this.s.deposits.filter(d => d.account === address)); }

  // ---------- passport ----------
  async passport(did: Did): Promise<PassportResponse | null> {
    await this.wait();
    return this.s.passports[did] ? structuredClone(this.s.passports[did]) : null;
  }
  async passportByAddress(address: string) {
    const id = this.s.meIds[address];
    if (!id) { await this.wait(); throw new CredwynError("NoMeId"); }
    return this.passport(id.did);
  }

  // ---------- pool queries ----------
  async poolConfig() { await this.wait(); return structuredClone(this.s.config); }
  async pool(): Promise<PoolResponse> {
    await this.wait();
    const p = this.s.pool;
    return {
      total_deposits: this.assets().toString(),
      total_borrowed: p.borrowed,
      total_shares: p.totalShares,
      reserve: p.cash, // v0 doesn't define "reserve"; the mock reports idle liquidity. Confirm in interface v1.
      open_loans: p.openLoans,
      defaults: p.defaults,
    };
  }
  async loan(did: Did) { await this.wait(); return this.s.loans[did] ? structuredClone(this.s.loans[did]) : null; }

  async limit(address: string, fixedDepositId?: number | null): Promise<LimitResponse> {
    await this.wait();
    const id = this.s.meIds[address] ?? null;
    const tier = id ? (this.s.passports[id.did]?.tier ?? 0) : 0;
    const base = big(this.s.config.tier_limits[tier] ?? "0");
    const out = (eligible: boolean, reason: string | null, boost = 0n): LimitResponse => ({
      did: id?.did ?? null, eligible, reason, tier,
      base_limit: base.toString(), boost: boost.toString(), total_limit: (eligible ? base + boost : 0n).toString(),
    });
    try {
      this.requireBorrower(address);
      return out(true, null, this.boostFor(address, fixedDepositId, null));
    } catch (e) {
      if (e instanceof CredwynError) return out(false, e.code);
      throw e;
    }
  }

  async lender(address: string): Promise<LenderResponse> {
    await this.wait();
    const shares = big(this.s.shares[address] ?? "0");
    const total = big(this.s.pool.totalShares);
    return { shares: shares.toString(), value: (total === 0n ? 0n : shares * this.assets() / total).toString() };
  }

  // ---------- pool executes ----------
  async borrow(sender: string, args: BorrowArgs): Promise<TxResult> {
    await this.wait();
    const id = this.requireBorrower(sender);
    const c = this.s.config;
    if (args.duration_seconds <= 0 || args.duration_seconds > c.max_duration_seconds) throw new CredwynError("DurationTooLong", id.did);
    const amount = big(args.amount);
    if (amount <= 0n) throw new CredwynError("ExceedsLimit", id.did, "amount must be positive");
    const dueAt = this.t() + args.duration_seconds;
    const p = this.passportFor(id.did);
    const limit = big(c.tier_limits[p.tier] ?? "0") + this.boostFor(sender, args.fixed_deposit_id, dueAt);
    if (amount > limit) throw new CredwynError("ExceedsLimit", id.did);
    if (amount > big(this.s.pool.cash)) throw new CredwynError("ExceedsLimit", id.did, "not enough liquidity in the pool");

    const loan: Loan = {
      loan_id: this.s.nextLoanId++, did: id.did, borrower: sender,
      amount: amount.toString(), fee: bps(amount, c.fee_bps).toString(), due_at: dueAt, status: "open",
    };
    this.s.loans[id.did] = loan;
    this.s.pool.cash = (big(this.s.pool.cash) - amount).toString();
    this.s.pool.borrowed = (big(this.s.pool.borrowed) + amount).toString();
    this.s.pool.openLoans += 1;
    this.setBal(sender, this.bal(sender) + amount);
    Object.assign(p, { loans_taken: p.loans_taken + 1, has_open_loan: true, updated_at: this.t() });
    return this.tx();
  }

  async repay(sender: string): Promise<TxResult> {
    await this.wait();
    const id = this.s.meIds[sender];
    if (!id) throw new CredwynError("NoMeId");
    const loan = this.s.loans[id.did];
    if (!loan || loan.status === "repaid") throw new CredwynError("Unauthorized", id.did, "no loan to repay");
    const owed = big(loan.amount) + big(loan.fee);
    if (this.bal(sender) < owed) throw new CredwynError("Unauthorized", id.did, "balance is less than amount + fee");
    this.setBal(sender, this.bal(sender) - owed);
    const p = this.passportFor(id.did);
    const c = this.s.config;
    if (loan.status === "open") {
      const onTime = this.t() <= loan.due_at;
      this.s.pool.borrowed = (big(this.s.pool.borrowed) - big(loan.amount)).toString();
      this.s.pool.openLoans -= 1;
      Object.assign(p, onTime
        ? { repaid_on_time: p.repaid_on_time + 1, tier: Math.min(p.tier + 1, c.tier_limits.length - 1) }
        : { repaid_late: p.repaid_late + 1 });
    } else {
      // defaulted loan paid back: default cleared, back to tier 0 (the loss was already written off)
      Object.assign(p, { open_default: false, tier: 0 });
    }
    this.s.pool.cash = (big(this.s.pool.cash) + owed).toString();
    loan.status = "repaid";
    Object.assign(p, { has_open_loan: false, updated_at: this.t() });
    return this.tx();
  }

  async deposit(sender: string, amount: Uint128): Promise<TxResult> {
    await this.wait();
    if (this.s.config.paused) throw new CredwynError("Paused");
    const a = big(amount);
    if (a <= 0n || this.bal(sender) < a) throw new CredwynError("Unauthorized", undefined, "not enough MEC in this wallet");
    const total = big(this.s.pool.totalShares);
    const assets = this.assets();
    const minted = total === 0n || assets === 0n ? a : a * total / assets;
    this.setBal(sender, this.bal(sender) - a);
    this.s.pool.cash = (big(this.s.pool.cash) + a).toString();
    this.s.pool.totalShares = (total + minted).toString();
    this.s.shares[sender] = (big(this.s.shares[sender] ?? "0") + minted).toString();
    return this.tx();
  }

  async withdraw(sender: string, shares: Uint128): Promise<TxResult> {
    await this.wait();
    const sh = big(shares);
    const mine = big(this.s.shares[sender] ?? "0");
    if (sh <= 0n || sh > mine) throw new CredwynError("Unauthorized", undefined, "you don't have that many shares");
    const total = big(this.s.pool.totalShares);
    const value = sh * this.assets() / total;
    if (value > big(this.s.pool.cash)) throw new CredwynError("Unauthorized", undefined, "that much is lent out right now; try a smaller amount");
    this.s.shares[sender] = (mine - sh).toString();
    this.s.pool.totalShares = (total - sh).toString();
    this.s.pool.cash = (big(this.s.pool.cash) - value).toString();
    this.setBal(sender, this.bal(sender) + value);
    return this.tx();
  }

  async markDefault(_sender: string, did: Did): Promise<TxResult> {
    await this.wait();
    const loan = this.s.loans[did];
    if (!loan || loan.status !== "open") throw new CredwynError("NotDue", did, "no open loan");
    if (this.t() <= loan.due_at + this.s.config.grace_seconds) throw new CredwynError("NotDue", did);
    loan.status = "defaulted";
    this.s.pool.borrowed = (big(this.s.pool.borrowed) - big(loan.amount)).toString(); // written off
    this.s.pool.openLoans -= 1;
    this.s.pool.defaults += 1;
    const p = this.passportFor(did);
    Object.assign(p, { defaults: p.defaults + 1, open_default: true, has_open_loan: false, updated_at: this.t() });
    return this.tx();
  }

  // ---------- partner demo ----------
  async isUnlocked(address: string): Promise<UnlockResponse> {
    await this.wait();
    const id = this.s.meIds[address];
    if (!id) return { unlocked: false, reason: "NoMeId" };
    if (this.s.unlocked[id.did]) return { unlocked: true, reason: null };
    const p = this.s.passports[id.did];
    if (!p || p.tier < 1) return { unlocked: false, reason: "TierTooLow" };
    if (p.open_default) return { unlocked: false, reason: "OpenDefault" };
    return { unlocked: false, reason: null };
  }

  async unlock(sender: string): Promise<TxResult> {
    await this.wait();
    const id = this.s.meIds[sender];
    if (!id) throw new CredwynError("NoMeId");
    const p = this.s.passports[id.did];
    if (!p || p.tier < 1 || p.open_default) throw new CredwynError("Unauthorized", id.did, "needs tier 1 and no open default");
    this.s.unlocked[id.did] = true;
    return this.tx();
  }
}

export type { MockState };
