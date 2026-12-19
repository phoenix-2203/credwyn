// "Add to calendar" for an open loan: one .ics file the phone or computer opens in its own calendar app, so the
// reminder works without any server. Two events: when the loan can first be repaid and still move the tier (if it can
// move it), and the due date, each with an alert.
import type { Loan, PoolConfig } from "@credwyn/client";
import { formatMec } from "@credwyn/client";
import { bigEnoughForStep, stepFrom } from "@/lib/ledger";

const stamp = (s: number) => new Date(s * 1000).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (t: string) => t.replace(/[\\;,]/g, m => `\\${m}`).replace(/\n/g, "\\n");

function event(uid: string, start: number, minutes: number, title: string, body: string, alarmMinutes: number, url: string) {
  return [
    "BEGIN:VEVENT",
    `UID:${uid}@credwyn`,
    `DTSTAMP:${stamp(Math.floor(Date.now() / 1000))}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(start + minutes * 60)}`,
    `SUMMARY:${esc(title)}`,
    `DESCRIPTION:${esc(body)}`,
    `URL:${url}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(title)}`, `TRIGGER:-PT${alarmMinutes}M`, "END:VALARM",
    "END:VEVENT",
  ];
}

export function loanCalendar(loan: Loan, config: PoolConfig, site: string): string {
  const owed = `${formatMec(BigInt(loan.amount) + BigInt(loan.fee))} MEC`;
  const borrowUrl = `${site.replace(/\/$/, "")}/borrow/`;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Credwyn//Loan reminders//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  const from = stepFrom(loan, config);
  if (bigEnoughForStep(loan, config) && from < loan.due_at) {
    lines.push(...event(`loan-${loan.loan_id}-step`, from, 15, "Credwyn: repay now to move up a tier",
      `Your loan has been held long enough. Repay ${owed} before the due date and your Passport moves up a tier.\n${borrowUrl}`, 0, borrowUrl));
  }
  lines.push(...event(`loan-${loan.loan_id}-due`, loan.due_at - 30 * 60, 30, `Credwyn: repay ${owed} before it's due`,
    `Repay ${owed} by the due date to keep an on-time stamp on your Passport. After the grace period the loan is marked defaulted (Credwyn's keeper does it within minutes), which locks your ME ID.\n${borrowUrl}`,
    60, borrowUrl));
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

/** Download the loan's reminders as credwyn-loan-<id>.ics. */
export function downloadLoanCalendar(loan: Loan, config: PoolConfig) {
  const blob = new Blob([loanCalendar(loan, config, window.location.origin)], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `credwyn-loan-${loan.loan_id}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
