// The passport's ledger: each loan as an entry, and the limit after each one (the line you climb).
import type { Loan, PoolConfig } from "@credwyn/client";

export type EntryKind = "ontime" | "late" | "default" | "cleared" | "open";

export interface Entry {
  loan: Loan;
  kind: EntryKind;
  label: string;
  /** Limit (umec) once this entry is written; null while the loan is open. */
  limitAfter: bigint | null;
  /** Tilt for the ink stamp, stable per loan. */
  tilt: number;
  /** On-time loans only: whether it earned a tier step (v1.3.0, QUESTIONS.md P15). */
  stepped: boolean | null;
  /** The loan named a savings deposit; `boosted` when it also borrowed above the tier limit (issue #56, P14). */
  deposit: "boosted" | "with" | null;
}

/** A tier step needs a loan of at least half its tier limit (TIER_CREDIT_MIN_BPS, interface v1.3.0)... */
export const TIER_CREDIT_MIN_BPS = 5_000;
export const tierLimitOf = (l: Loan, c: PoolConfig) => BigInt(c.tier_limits[Math.min(l.tier, c.tier_limits.length - 1)]);
export const bigEnoughForStep = (l: Loan, c: PoolConfig) => BigInt(l.amount) * 10_000n >= tierLimitOf(l, c) * BigInt(TIER_CREDIT_MIN_BPS);
/** ...held for at least min_duration_seconds: the earliest repay that can move the tier. */
export const stepFrom = (l: Loan, c: PoolConfig) => l.opened_at + c.min_duration_seconds;

const LABEL: Record<EntryKind, string> = { ontime: "On time", late: "Late", default: "Default", cleared: "Default repaid", open: "Open" };

export function entryKind(l: Loan): EntryKind {
  if (l.status === "open") return "open";
  if (l.status === "defaulted") return "default";
  if (l.cleared_at) return "cleared";
  return l.on_time ? "ontime" : "late";
}

/** Entries oldest first, with the limit after each (the contract's rules: on time +1 tier, late same, default 0
 *  until repaid, then tier 0). */
export function ledger(loans: Loan[], config: PoolConfig): Entry[] {
  const top = config.tier_limits.length - 1;
  const lim = (t: number) => BigInt(config.tier_limits[Math.max(0, Math.min(t, top))]);
  return [...loans].sort((a, b) => a.loan_id - b.loan_id).map(loan => {
    const kind = entryKind(loan);
    const stepped = kind === "ontime"
      ? bigEnoughForStep(loan, config) && (loan.closed_at ?? 0) >= stepFrom(loan, config)
      : null;
    const deposit = loan.fixed_deposit_id == null ? null : BigInt(loan.amount) > tierLimitOf(loan, config) ? "boosted" : "with";
    const limitAfter = kind === "ontime" ? lim(stepped ? loan.tier + 1 : loan.tier)
      : kind === "late" ? lim(loan.tier)
      : kind === "default" ? 0n
      : kind === "cleared" ? lim(0)
      : null;
    return { loan, kind, label: LABEL[kind], limitAfter, tilt: ((loan.loan_id * 37) % 9) - 4, stepped, deposit };
  });
}
