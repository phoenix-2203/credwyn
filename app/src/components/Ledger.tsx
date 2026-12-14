import { formatMec } from "@credwyn/client";
import { day } from "@/lib/format";
import type { Entry, EntryKind } from "@/lib/ledger";

/** One ink stamp. */
export function Stamp({ kind, label, tilt = 0, fresh = false }: { kind: EntryKind; label: string; tilt?: number; fresh?: boolean }) {
  return <span className={`stamp stamp-${kind}${fresh ? " fresh" : ""}`} style={{ ["--tilt" as string]: `${tilt}deg` }}>{label}</span>;
}

/** The limit after each loan, as a step line. `start` is the limit before the first loan; `next` previews one more step. */
export function LimitLine({ start, points, tiers, next, label }: {
  start: bigint; points: bigint[]; tiers: string[]; next?: bigint | null; label: string;
}) {
  const W = 320, H = 92, left = 30, right = 8, top = 8, bottom = 10;
  const max = BigInt(tiers[tiers.length - 1]);
  const y = (v: bigint) => top + (H - top - bottom) * (1 - Number(v) / Number(max || 1n));
  const steps = [start, ...points];
  const n = steps.length + (next != null ? 1 : 0);
  const x = (i: number) => left + (W - left - right) * (n <= 1 ? 0 : i / (n - 1));
  let d = `M${x(0)} ${y(steps[0])}`;
  steps.slice(1).forEach((v, i) => { d += ` H${x(i + 1)} V${y(v)}`; });
  const last = steps.length - 1;
  const nextD = next != null ? `M${x(last)} ${y(steps[last])} H${x(last + 1)} V${y(next)}` : null;
  return (
    <svg className="limit-line" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {tiers.map(t => <text key={t} className="axis" x="0" y={y(BigInt(t)) + 4}>{formatMec(t, 0)}</text>)}
      <path className="ink" d={d} pathLength={1} />
      {nextD && <path className={`next${next === 0n ? " drop" : ""}`} d={nextD} />}
    </svg>
  );
}

/** The ledger page: limit line plus one stamped row per loan, newest first. */
export function LedgerPage({ entries, tiers, kept, fresh, title = "Ledger", next, extra }: {
  entries: Entry[]; tiers: string[]; kept?: Record<number, boolean>; fresh?: Set<string>;
  title?: string; next?: bigint | null; extra?: React.ReactNode;
}) {
  const closed = entries.filter(e => e.limitAfter !== null);
  const points = closed.map(e => e.limitAfter!);
  const label = closed.length
    ? `Limit after each loan: ${points.map(p => formatMec(p, 0)).join(", ")} MEC${next != null ? `, then ${formatMec(next, 0)} MEC` : ""}`
    : "No loans yet";
  return (
    <section className="ledger-page" aria-label={title}>
      <h2>{title}</h2>
      {entries.length > 0 && <LimitLine start={BigInt(tiers[0])} points={points} tiers={tiers} next={next} label={label} />}
      {entries.length === 0
        ? <p className="stamps-empty">No loans yet. Your first on-time repayment is your first stamp.</p>
        : (
          <table className="entries">
            <caption className="sr-only">Loans, newest first</caption>
            <tbody>
              {[...entries].reverse().map(e => {
                const k = kept?.[e.loan.loan_id];
                const key = `${e.loan.loan_id}:${e.kind}`;
                return (
                  <tr key={key}>
                    <td className="date">{day(e.loan.closed_at ?? e.loan.due_at)}</td>
                    <td className="amt">
                      {formatMec(e.loan.amount, 2)} MEC
                      {e.deposit && (
                        <span className={`note${k === false ? " withdrawn" : ""}`}>
                          {e.deposit === "boosted" ? "Boosted by a savings deposit" : "With a savings deposit"}
                          {k === true ? ", kept" : k === false ? ", withdrawn early" : ""}
                        </span>
                      )}
                      {!e.deposit && k === true && <span className="note">Savings deposit kept</span>}
                      {!e.deposit && k === false && <span className="note withdrawn">Savings deposit withdrawn early</span>}
                      {e.loan.agent && <span className="note">Borrowed by agent {e.loan.agent.slice(0, 9)}…{e.loan.agent.slice(-5)}</span>}
                      {e.stepped === false && <span className="note">Too small or too short to move the tier</span>}
                      {e.kind === "open" && <span className="note">Due {day(e.loan.due_at)}</span>}
                    </td>
                    <td className="mark"><Stamp kind={e.kind} label={e.label} tilt={e.tilt} fresh={fresh?.has(key)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      {extra}
    </section>
  );
}
