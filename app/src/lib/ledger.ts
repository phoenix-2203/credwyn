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
}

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
    const limitAfter = kind === "ontime" ? lim(loan.tier + 1)
      : kind === "late" ? lim(loan.tier)
      : kind === "default" ? 0n
      : kind === "cleared" ? lim(0)
      : null;
    return { loan, kind, label: LABEL[kind], limitAfter, tilt: ((loan.loan_id * 37) % 9) - 4 };
  });
}
