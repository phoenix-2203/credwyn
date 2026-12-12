// What lending has actually earned, from the pool's own numbers. Shares started at 1 umec each, and every fee stays in
// the pool, so value per share minus 1 is what each MEC lent from the start has earned (less any write-offs).
import { mec } from "@/lib/format";

type Pool = { total_value: string; total_shares: string; fees_earned: string; defaulted_principal: string };

export function valuePerShare(p: Pool): number | null {
  const shares = BigInt(p.total_shares);
  if (shares === 0n) return null;
  return Number((BigInt(p.total_value) * 1_000_000n) / shares) / 1_000_000;
}

export function LenderYield({ pool, dark = false }: { pool: Pool; dark?: boolean }) {
  const v = valuePerShare(pool);
  if (v === null) return null;
  const pct = (v - 1) * 100;
  return (
    <div className={`yield${dark ? " yield-dark" : ""}`}>
      <p className="yield-head">
        1 MEC lent when the pool opened is worth <b>{v.toFixed(4)} MEC</b> now
        <span className="yield-pct">{pct >= 0 ? "+" : "−"}{Math.abs(pct).toFixed(2)}%</span>
      </p>
      <p className="yield-note">
        Fees paid in {mec(pool.fees_earned, 2)}, written off {mec(pool.defaulted_principal, 2)}. No rate is promised: this is
        what the pool has earned so far, read from its contract.
      </p>
    </div>
  );
}
