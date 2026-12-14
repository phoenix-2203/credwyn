// Credwyn contract types: re-exported from src/generated/ (made by `node codegen.mjs` from schema/*.json,
// interface v1.0.0). Don't hand-edit generated files; regenerate when schema/ changes.
export type {
  Uint128, Addr, ConfigResponse as PoolConfig, PoolResponse, Loan, LoanStatus, NullableLoan, LoansResponse,
  LimitResponse, LenderResponse, InstantiateMsg as PoolInstantiateMsg,
  ExecuteMsg as PoolExecuteMsg, QueryMsg as PoolQueryMsg,
  AgentLine, AgentLineInfo, AgentLinesResponse,
} from "./generated/CredwynPool.types";
export type {
  PassportResponse, ConfigResponse as PassportConfig, WritersResponse,
} from "./generated/CredwynPassport.types";
export type {
  UnlockStatusResponse, ConfigResponse as PartnerConfig,
} from "./generated/CredwynPartnerDemo.types";

export type Did = string;
export type Tier = number;

/** KYC level as the contracts use it: 0 (KYC_LEVEL_NONE) to 4 (KYC_LEVEL_FOUR). */
export type KycLevel = 0 | 1 | 2 | 3 | 4;
export const KYC_LEVEL_NAMES = ["KYC_LEVEL_NONE", "KYC_LEVEL_ONE", "KYC_LEVEL_TWO", "KYC_LEVEL_THREE", "KYC_LEVEL_FOUR"] as const;
export type KycLevelName = (typeof KYC_LEVEL_NAMES)[number];
export const kycLevelFromName = (name: string): KycLevel => Math.max(0, KYC_LEVEL_NAMES.indexOf(name as KycLevelName)) as KycLevel;

/** ME Hub fixed deposit (x/wstaking), as the contracts read it. */
export interface FixedDeposit {
  id: number;
  account: string;
  principal: string;
  interest: string;
  start_time: number;
  end_time: number;
  /** false when the pool can't read this deposit, so it can't boost a loan: on ME's public testnet contracts only see
   *  deposits opened with MsgDoFixedDepositForSctPrompt (QUESTIONS.md P10). Left out where every deposit is readable. */
  readable?: boolean;
}

/** Stable error codes from INTERFACE.md v1. Each contract error message starts with "<Code>: ". */
export const ERROR_CODES = [
  "NoMeId", "DidInactive", "KycTooLow", "OpenLoanOrDefault", "ExceedsLimit",
  "DurationTooShort", "DurationTooLong", "DepositNotOwned", "DepositUnlocksTooEarly",
  "InsufficientLiquidity", "NoOpenLoan", "InsufficientRepayment", "NotDue", "InsufficientShares",
  "PartnerLocked", "Paused", "Unauthorized", "InvalidFunds", "InvalidConfig",
  "BoostLocked", // v1.2.0
  "NoAgentLine", "TooManyAgentLines", // v1.4.0
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/**
 * Find the first known code in a (possibly wrapped) chain error, e.g.
 * "failed to execute message; message index: 0: KycTooLow: KYC level 1 is below 2" -> "KycTooLow".
 */
export function errorCodeFrom(message: string): ErrorCode | null {
  let best: { code: ErrorCode; at: number } | null = null;
  for (const code of ERROR_CODES) {
    const at = message.indexOf(`${code}:`);
    if (at >= 0 && (at === 0 || /[\s:]/.test(message[at - 1])) && (!best || at < best.at)) best = { code, at };
  }
  return best?.code ?? null;
}
