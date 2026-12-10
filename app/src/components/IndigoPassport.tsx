import type { PoolConfig } from "@credwyn/client";
import { mec } from "@/lib/format";

/** The passport's data page: ME ID, the tier set big, the ladder. */
export function IndigoPassport({ did, kyc, tier, config, locked, next, holder }: {
  did: string; kyc: number; tier: number; config: PoolConfig; locked: boolean; next: string | null; holder?: string;
}) {
  const top = config.tier_limits.length - 1;
  return (
    <section className="pp on-indigo" aria-label="Credit passport">
      <div className="pp-meta"><span>{holder ? `${holder}, ` : ""}KYC level {kyc}</span><span>ME ID</span></div>
      <span className="pp-meid">{did}</span>
      <div className="pp-tier">
        <span className="pp-num" aria-hidden="true">{locked ? 0 : tier}</span>
        <span className="pp-copy">
          <b>Tier {tier}</b>
          {locked
            ? <span className="lim">Locked by an unpaid default</span>
            : <span className="lim">Borrow up to {mec(config.tier_limits[Math.min(tier, top)], 0)}</span>}
          {!locked && <small>{next ? `On time next: ${mec(next, 0)}` : "Top tier"}</small>}
        </span>
      </div>
      {locked && <p className="pp-lock">Repaying it reopens borrowing at tier 0, from any wallet of this ME ID.</p>}
      <ol className="ladder" aria-label="Tiers and limits">
        {config.tier_limits.map((lim, i) => (
          <li key={i} className={i === tier && !locked ? "current" : i < tier ? "reached" : ""} aria-current={i === tier ? "step" : undefined}>
            {mec(lim, 0)}
          </li>
        ))}
      </ol>
    </section>
  );
}
