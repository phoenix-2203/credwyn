"use client";
// The figures under the hero, in ruled columns. The return is live, read from the pool contract (or the demo pool).
import { useRead } from "@/lib/session";
import { valuePerShare } from "@/components/LenderYield";
import { CountUp } from "@/components/Motion";

export function HeroNums({ tiers }: { tiers: string[] }) {
  const [pool] = useRead(s => s.client.pool());
  const v = pool ? valuePerShare(pool) : null;
  const pct = v === null ? null : (v - 1) * 100;
  return (
    <dl className="ed-stats">
      <div><dt>MEC limit, one on-time repayment at a time</dt><dd>{tiers[0]}<span className="ed-arrow">→</span>{tiers[tiers.length - 1]}</dd></div>
      <div><dt>what 1 MEC lent has earned, read from the pool</dt><dd className="ed-t"><CountUp value={pct} format={n => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(2)}%`} /></dd></div>
      <div><dt>collateral a borrower puts up</dt><dd>0</dd></div>
      <div><dt>query for any ME app to read a passport</dt><dd>1</dd></div>
    </dl>
  );
}
