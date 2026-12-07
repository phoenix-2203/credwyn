// The one interface the app talks to. MockClient implements it now; the real client
// (generated from schema/ after interface v1, plus CosmJS signing) will implement the same thing.
import type {
  Did, FixedDeposit, KycLevel, LenderResponse, LimitResponse, Loan, PassportResponse,
  PoolConfig, PoolErrorName, PoolResponse, Uint128, UnlockResponse,
} from "./types";

export interface MeIdInfo {
  did: Did;
  address: string;
  status: "DID_STATUS_ACTIVE" | "DID_STATUS_INACTIVE";
  kycLevel: KycLevel;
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

export interface CredwynClient {
  readonly kind: "mock" | "real";

  // chain time in seconds (the mock can move it forward)
  now(): Promise<number>;

  // ME Hub (not Credwyn contracts)
  meId(address: string): Promise<MeIdInfo | null>;
  balance(address: string): Promise<Uint128>;
  fixedDeposits(address: string): Promise<FixedDeposit[]>;

  // credwyn-passport
  passport(did: Did): Promise<PassportResponse | null>;
  passportByAddress(address: string): Promise<PassportResponse | null>;

  // credwyn-pool queries
  poolConfig(): Promise<PoolConfig>;
  pool(): Promise<PoolResponse>;
  loan(did: Did): Promise<Loan | null>;
  limit(address: string, fixedDepositId?: number | null): Promise<LimitResponse>;
  lender(address: string): Promise<LenderResponse>;

  // credwyn-pool executes (sender = the connected wallet)
  borrow(sender: string, args: BorrowArgs): Promise<TxResult>;
  repay(sender: string): Promise<TxResult>;
  deposit(sender: string, amount: Uint128): Promise<TxResult>;
  withdraw(sender: string, shares: Uint128): Promise<TxResult>;
  markDefault(sender: string, did: Did): Promise<TxResult>;

  // credwyn-partner-demo
  isUnlocked(address: string): Promise<UnlockResponse>;
  unlock(sender: string): Promise<TxResult>;
}

/** A contract error with one of the stable names from INTERFACE.md. */
export class CredwynError extends Error {
  constructor(public readonly code: PoolErrorName, public readonly did?: Did, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "CredwynError";
  }
}

export function isCredwynError(e: unknown): e is CredwynError {
  return e instanceof Error && e.name === "CredwynError" && "code" in e;
}
