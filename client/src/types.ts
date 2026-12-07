// Credwyn contract types, hand-written from INTERFACE.md v0 (DRAFT).
// When interface v1 is frozen, these are replaced by types generated from schema/ (P4, after C2).
// Field names follow the contracts' JSON (snake_case). Amounts are umec strings (Uint128); times are seconds.

export type Did = string;
export type Uint128 = string;
export type Tier = number;

export type KycLevel =
  | "KYC_LEVEL_NONE" | "KYC_LEVEL_ONE" | "KYC_LEVEL_TWO" | "KYC_LEVEL_THREE" | "KYC_LEVEL_FOUR";

// credwyn-passport
export interface PassportResponse {
  did: Did;
  loans_taken: number;
  repaid_on_time: number;
  repaid_late: number;
  defaults: number;
  open_default: boolean;
  has_open_loan: boolean;
  tier: Tier;
  updated_at: number;
}

// credwyn-pool
export interface PoolConfig {
  admin: string;
  passport: string;
  denom: string;
  min_kyc_level: KycLevel;
  tier_limits: Uint128[];
  fee_bps: number;
  grace_seconds: number;
  max_duration_seconds: number;
  boost_bps: number;
  paused: boolean;
}

export interface PoolResponse {
  total_deposits: Uint128;
  total_borrowed: Uint128;
  total_shares: Uint128;
  reserve: Uint128;
  open_loans: number;
  defaults: number;
}

export type LoanStatus = "open" | "repaid" | "defaulted";

export interface Loan {
  loan_id: number;
  did: Did;
  borrower: string;
  amount: Uint128;
  fee: Uint128;
  due_at: number;
  status: LoanStatus;
}

export interface LimitResponse {
  did: Did | null;
  eligible: boolean;
  reason: string | null; // an error name from PoolErrorName when not eligible
  tier: Tier;
  base_limit: Uint128;
  boost: Uint128;
  total_limit: Uint128;
}

export interface LenderResponse {
  shares: Uint128;
  value: Uint128;
}

// ME Hub fixed deposit (x/wstaking), as the contracts read it
export interface FixedDeposit {
  id: number;
  account: string;
  principal: Uint128;
  interest: Uint128;
  start_time: number;
  end_time: number;
}

// credwyn-partner-demo
export interface UnlockResponse {
  unlocked: boolean;
  reason: string | null;
}

// Stable error names from INTERFACE.md; the app maps them to messages.
export const POOL_ERRORS = [
  "NoMeId", "DidInactive", "KycTooLow", "OpenLoanOrDefault", "ExceedsLimit",
  "DepositUnlocksTooEarly", "DepositNotOwned", "DurationTooLong", "NotDue", "Paused", "Unauthorized",
] as const;
export type PoolErrorName = (typeof POOL_ERRORS)[number];
