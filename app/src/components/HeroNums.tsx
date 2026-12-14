"use client";
// Three live figures under the hero, read from the pool contract (or the demo pool, which says so above).
import { formatMec } from "@credwyn/client";
import { useRead } from "@/lib/session";
import { valuePerShare } from "@/components/LenderYield";

export function HeroNums() {
  const [pool] = useRead(s => s.client.pool());
  const v = pool ? valuePerShare(pool) : null;
  const pct = v === null ? null : (v - 1) * 100;
  return (
    <dl className="hx-nums" aria-busy={!pool}>
      <div><dt>MEC in the pool</dt><dd>{pool ? formatMec(pool.total_value, 2) : "…"}</dd></div>
      <div><dt>earned per MEC lent</dt><dd className="hx-up">{pct === null ? "…" : `${pct >= 0 ? "+" : "−"}${Math.abs(pct).toFixed(2)}%`}</dd></div>
      <div><dt>loans made</dt><dd>{pool ? pool.loans_made : "…"}</dd></div>
    </dl>
  );
}
