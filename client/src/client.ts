// The one interface the app talks to. MockClient implements it now; RealClient (CosmJS + the generated
// clients in src/generated/) will implement the same thing once contracts are deployed (P7).
import type {
  Did, ErrorCode, FixedDeposit, KycLevelName, LenderResponse, LimitResponse, Loan, PassportResponse,
  PoolConfig, PoolResponse, Uint128, UnlockStatusResponse,
} from "./types";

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
