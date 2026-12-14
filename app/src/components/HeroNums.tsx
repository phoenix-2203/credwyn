"use client";
// Three live figures under the hero, read from the pool contract (or the demo pool, which says so above).
import { formatMec } from "@credwyn/client";
import { useRead } from "@/lib/session";
import { valuePerShare } from "@/components/LenderYield";
import { CountUp } from "@/components/Motion";

export function HeroNums() {
  const [pool] = useRead(s => s.client.pool());
  const v = pool ? valuePerShare(pool) : null;
  const pct = v === null ? null : (v - 1) * 100;
  return (
    <dl className="hx-nums" aria-busy={!pool}>
      <div><dt>MEC in the pool</dt><dd><CountUp value={pool ? Number(formatMec(pool.total_value, 2).replace(/,/g, "")) : null} format={n => n.toFixed(2)} /></dd></div>
      <div><dt>earned per MEC lent</dt><dd className="hx-up"><CountUp value={pct} format={n => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(2)}%`} /></dd></div>
      <div><dt>loans made</dt><dd><CountUp value={pool ? pool.loans_made : null} format={n => String(Math.round(n))} /></dd></div>
    </dl>
  );
}
