"use client";
// The live line under the landing page's nav: what ME Hub says right now. Every figure is read from the chain (the
// demo build says it's a simulation instead).
import { useEffect, useState } from "react";
import { formatMec } from "@credwyn/client";
import { useRead, useSession } from "@/lib/session";
import { valuePerShare } from "@/components/LenderYield";

export function LiveStrip() {
  const { mode, real } = useSession();
  const [d] = useRead(async s => {
    const [head, pool, overdue] = await Promise.all([
      mode === "real" ? s.client.head() : Promise.resolve(null), s.client.pool(), s.client.overdueLoans().catch(() => []),
    ]);
    return { head, pool, overdue: overdue.length };
  }, [mode]);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => { const id = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000); return () => window.clearInterval(id); }, []);
  const v = d ? valuePerShare(d.pool) : null;
  const pct = v === null ? null : (v - 1) * 100;
  const ago = d?.head ? Math.max(0, now - d.head.time) : null;
  return (
    <div className="ed-strip" aria-label="Live figures from ME Hub">
      <div className="ed-strip-in">
        <span className="ed-live">{mode === "real" ? `Live · ME Hub ${real?.deployment.network ?? ""}` : "Demo · simulated pool"}</span>
        {d?.head && <span>block <b>{d.head.height.toLocaleString("en-US")}</b>{ago !== null && <> · {ago < 60 ? `${ago}s ago` : `${Math.floor(ago / 60)} min ago`}</>}</span>}
        {d && <span>pool <b>{formatMec(d.pool.total_value, 2)} MEC</b></span>}
        {v !== null && <span>1 MEC lent → <b className="ed-up">{v.toFixed(4)}</b> <span className="ed-up">{pct! >= 0 ? "+" : "−"}{Math.abs(pct!).toFixed(2)}%</span></span>}
        {d && <span>loans made <b>{d.pool.loans_made}</b> · overdue now <b>{d.overdue}</b></span>}
        {d && <span>lent out now <b>{formatMec(d.pool.outstanding, 2)} MEC</b></span>}
      </div>
    </div>
  );
}
