// The one interface the app talks to. MockClient implements it now; RealClient (CosmJS + the generated
// clients in src/generated/) will implement the same thing once contracts are deployed (P7).
import type {
  AgentLineInfo, Did, ErrorCode, FixedDeposit, KycLevelName, LenderResponse, LimitResponse, Loan, PassportResponse,
  PoolConfig, PoolResponse, Uint128, UnlockStatusResponse,
} from "./types";

/** One pool action, read from the pool's on-chain events (P53). */
export type ActivityKind = "borrow" | "repay" | "default" | "deposit" | "withdraw" | "delegate" | "revoke";
export interface ActivityEvent {
  kind: ActivityKind;
  /** Block time, seconds. */
  time: number;
  height: number;
  hash: string | null;
  /** The wallet that sent the transaction (borrower, payer, lender, owner or the caller that marked a default). */
  actor: string;
  did?: Did;
  /** umec: borrowed, repaid (principal + fee), deposited or withdrawn. */
  amount?: string;
  loanId?: number;
  tier?: number;
  dueAt?: number;
  onTime?: boolean;
  clearedDefault?: boolean;
  newTier?: number;
  /** Agent wallet, for agent loans and lines. */
  agent?: string;
  cap?: string;
}

export interface MeIdInfo {
  did: Did;
  address: string;
  status: "DID_STATUS_ACTIVE" | "DID_STATUS_INACTIVE";
  kycLevel: KycLevelName;
  sub_account: string;
}

export interface TxResult {
  txHash: string;
  height: number;
}

export interface BorrowArgs {
  amount: Uint128;
  duration_seconds: number;
  fixed_deposit_id?: number | null;
}

export interface LimitArgs {
  fixed_deposit_id?: number | null;
  /** Defaults to the pool's max_duration_seconds. */
  duration_seconds?: number | null;
}

export interface CredwynClient {
  readonly kind: "mock" | "real";

  /** Chain time in seconds (the mock can move it forward). */
  now(): Promise<number>;
  /** The chain's latest block: height and time (seconds). */
  head(): Promise<{ height: number; time: number }>;

  // ME Hub (not Credwyn contracts)
  meId(address: string): Promise<MeIdInfo | null>;
  balance(address: string): Promise<Uint128>;
  fixedDeposits(address: string): Promise<FixedDeposit[]>;
  /** Fixed-deposit terms ME Hub offers now, in days, shortest first. */
  fixedDepositTerms(): Promise<number[]>;

  // credwyn-passport
  passport(did: Did): Promise<PassportResponse>;
  passportByAddress(address: string): Promise<PassportResponse>;

  // credwyn-pool queries
  poolConfig(): Promise<PoolConfig>;
  pool(): Promise<PoolResponse>;
  /** Current loan (open or defaulted), else the latest repaid one. */
  loan(did: Did): Promise<Loan | null>;
  /** Newest first. */
  loans(did: Did, limit?: number): Promise<Loan[]>;
  limit(address: string, args?: LimitArgs): Promise<LimitResponse>;
  /** Open loans past their grace period, which anyone can mark as defaulted (QUESTIONS.md Q06).
   *  Not a contract query: the real client builds it from borrow/repay/default events. */
  overdueLoans(): Promise<Loan[]>;
  /** Every ME ID that has ever borrowed from this pool, with the first wallet it borrowed from. Not a contract query:
   *  the real client builds it from borrow events. */
  borrowers(): Promise<{ did: Did; address: string }[]>;
  /** Every borrow, repay, default, deposit, withdraw, delegate and revoke on this pool, newest first. Not a contract
   *  query: built from the pool's events. */
  activity(): Promise<ActivityEvent[]>;
  lender(address: string): Promise<LenderResponse>;
  /** For repaid loans that used a savings boost: loan id -> whether the fixed deposit was still there at repayment
   *  (QUESTIONS.md Q07). Loans the chain couldn't answer for are left out. Built from `repay` events, not a query. */
  depositKept(did: Did): Promise<Record<number, boolean>>;

  // credwyn-pool executes (sender = the connected wallet)
  borrow(sender: string, args: BorrowArgs): Promise<TxResult>;
  /** Sends amount + fee for the ME ID's open or defaulted loan. */
  repay(sender: string): Promise<TxResult>;
  deposit(sender: string, amount: Uint128): Promise<TxResult>;
  withdraw(sender: string, shares: Uint128): Promise<TxResult>;
  markDefault(sender: string, did: Did): Promise<TxResult>;

  // ---------- agent credit lines (v1.4.0) ----------
  /** Lines from an owner (any wallet of its ME ID), to an agent, or the one line between them. */
  agentLines(by: { owner?: string; agent?: string }): Promise<AgentLineInfo[]>;
  /** Owner: give `agent` a line of up to `cap` umec per loan (or change its cap). */
  delegate(sender: string, agent: string, cap: Uint128): Promise<TxResult>;
  /** Owner (any wallet of the ME ID): stop new loans by `agent`. An open agent loan stays repayable. */
  revoke(sender: string, agent: string): Promise<TxResult>;
  /** Agent: borrow on the owner's ME ID; the MEC goes to the agent. */
  agentBorrow(sender: string, owner: string, amount: Uint128, durationSeconds: number): Promise<TxResult>;
  /** Agent: repay the owner's agent loan in full (amount + fee). */
  agentRepay(sender: string, owner: string): Promise<TxResult>;

  // ME Hub (x/wstaking): a fixed deposit the pool can read, for the savings boost. The MEC stays the sender's, locked
  // by ME Hub for `termDays`; Credwyn never holds it.
  openFixedDeposit(sender: string, principal: Uint128, termDays: number): Promise<TxResult>;

  // credwyn-partner-demo
  isUnlocked(address: string): Promise<UnlockStatusResponse>;
  unlock(sender: string): Promise<TxResult>;
}

/** A contract error carrying one of the stable codes from INTERFACE.md. */
export class CredwynError extends Error {
  constructor(public readonly code: ErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "CredwynError";
  }
}

export function isCredwynError(e: unknown): e is CredwynError {
  return e instanceof Error && e.name === "CredwynError" && "code" in e;
}
