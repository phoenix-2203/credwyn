// Error codes (INTERFACE.md v1) -> what the person should know and do. Plain language, no apologies.
import { errorCodeFrom, isCredwynError, type ErrorCode } from "@credwyn/client";

export const MESSAGES: Record<ErrorCode, string> = {
  NoMeId: "This wallet has no ME ID, so it can't borrow. Credit is tied to ME IDs, and a new ME ID needs its own KYC in ME Pass.",
  DidInactive: "Your ME ID isn't active. Reactivate it in ME Pass to borrow.",
  KycTooLow: "Your ME ID needs KYC level 2 to borrow. Raise it in ME Pass.",
  BoostLocked: "The savings boost starts at tier 1. Repay one loan on time first.",
  NoAgentLine: "This wallet has no agent line from that ME ID, or the owner revoked it.",
  TooManyAgentLines: "An ME ID can have 5 agent lines. Revoke one to add another.",
  OpenLoanOrDefault: "Your ME ID already has a loan open or an unpaid default. Repay it first, from any of your wallets.",
  ExceedsLimit: "That's more than your limit. Lower the amount.",
  DurationTooShort: "That loan is too short. Choose a longer time to repay.",
  DurationTooLong: "That loan is too long. Choose a shorter time to repay.",
  DepositNotOwned: "That savings deposit isn't in this wallet.",
  DepositUnlocksTooEarly: "That savings deposit unlocks before the loan is due, so it can't raise your limit. Choose a shorter loan or another deposit.",
  InsufficientLiquidity: "The pool doesn't have that much available right now. Try a smaller amount.",
  NoOpenLoan: "There's no loan to repay.",
  InsufficientRepayment: "This wallet doesn't hold enough MEC to repay the loan and fee.",
  NotDue: "This loan can't be marked as defaulted yet. The grace period hasn't ended.",
  InsufficientShares: "You don't have that much in the pool.",
  PartnerLocked: "The Trusted member badge needs tier 1 or above and no open default.",
  Paused: "The pool is paused. Borrowing and deposits are off for now; repaying still works.",
  Unauthorized: "This wallet isn't allowed to do that.",
  InvalidFunds: "Enter an amount you hold in this wallet.",
  InvalidConfig: "The pool settings are invalid.",
};

export function messageFor(code: string | null | undefined): string {
  if (!code) return "";
  const c = errorCodeFrom(code.includes(":") ? code : `${code}:`);
  return c ? MESSAGES[c] : code;
}

/** Errors from the chain or the wallet rather than from Credwyn. */
const CHAIN_ERRORS: [RegExp, string][] = [
  [/insufficient funds|insufficient fee|smaller than/i, "This wallet doesn't have enough MEC for this, including the small network fee. Add MEC and try again."],
  [/account .* (does not exist|not found)|does not exist on chain/i, "This wallet has never held MEC, so the chain doesn't know it yet. Send it some MEC first."],
  [/request rejected|rejected by (the )?user|user denied/i, "You cancelled it in your wallet. Nothing was sent."],
  [/failed to fetch|network ?error|timed? ?out|ECONNREFUSED|socket hang up/i, "Couldn't reach the ME network. Check your connection and try again."],
];

/** Turn anything thrown by the client into one sentence for the screen. */
export function explain(e: unknown): string {
  if (isCredwynError(e)) return MESSAGES[e.code];
  const msg = e instanceof Error ? e.message : String(e);
  const code = errorCodeFrom(msg);
  if (code) return MESSAGES[code];
  for (const [pattern, text] of CHAIN_ERRORS) if (pattern.test(msg)) return text;
  return msg;
}
