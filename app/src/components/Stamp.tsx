import type { Loan } from "@credwyn/client";
import { day, mec } from "@/lib/format";

/** One loan as an ink stamp on the passport page. Tilt is derived from the loan id, so it never jumps. */
/** depositKept: for a repaid loan that used a savings boost, whether the deposit was still there at repayment
 *  (QUESTIONS.md Q07); undefined when there was no boost or the chain couldn't say. */
export function Stamp({ loan, fresh = false, depositKept }: { loan: Loan; fresh?: boolean; depositKept?: boolean }) {
  const kind = loan.status === "open" ? "open"
    : loan.status === "defaulted" ? "default"
    : loan.cleared_at ? "cleared"
    : loan.on_time ? "ontime" : "late";
  const title = { open: "In progress", default: "Defaulted", cleared: "Default cleared", ontime: "On time", late: "Late" }[kind];
  const tilt = ((loan.loan_id * 37) % 13) - 6;
  const when = loan.closed_at ?? loan.due_at;
  return (
    <li className={`stamp stamp-${kind}${fresh ? " fresh" : ""}`} style={{ ["--tilt" as string]: `${tilt}deg` }}>
      <span className="stamp-title">{title}</span>
      <span className="stamp-amount">{mec(loan.amount, 2)}</span>
      <span className="stamp-date">{kind === "open" ? `due ${day(when)}` : day(when)}</span>
      {depositKept === false && <span className="stamp-note">Savings deposit withdrawn early</span>}
      {depositKept === true && <span className="stamp-note kept">Savings deposit kept</span>}
    </li>
  );
}
