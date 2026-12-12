"use client";
// The landing hero's passport. On the public testnet it is Ada's real passport, read from the chain as the page loads;
// in the demo build (or before the read lands) it is the labelled example with the same numbers.
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRead, useSession } from "@/lib/session";
import { ON_CHAIN } from "@/lib/stories";

export function HeroPassport({ tiers }: { tiers: string[] }) {
  const { mode, real } = useSession();
  const network = real?.deployment.network;
  const ada = mode === "real" && network ? ON_CHAIN[network]?.find(p => p.name === "Ada") : undefined;
  const [pp] = useRead(s => (ada ? s.client.passportByAddress(ada.address) : Promise.resolve(undefined)), [ada?.address]);
  const live = !!(ada && pp);
  const tier = live ? pp!.tier : 2;
  const top = tiers.length - 1;
  // The one orchestrated moment on the page: the tier counts up as the card arrives (skipped with reduced motion).
  const [shown, setShown] = useState(tier);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || tier === 0) { setShown(tier); return; }
    let n = 0; setShown(0);
    const id = window.setInterval(() => { n += 1; setShown(n); if (n >= tier) window.clearInterval(id); }, 260);
    return () => window.clearInterval(id);
  }, [tier]);
  const next = Math.min(tier + 1, top);
  return (
    <div className="lhero-book on-indigo" aria-label={`${live ? "Live passport" : "Example passport"}: Ada, tier ${tier}`}>
      <div className="pp-meta">
        <span>{live ? <><span className="live-dot" aria-hidden="true" />Live on ME Hub {network}: Ada</> : "Example: Ada"}</span>
        <span className="mono">ME ID {live ? pp!.did : "1000000000101"}</span>
      </div>
      <div className="lhero-tier">
        <span className="lhero-label">Tier</span>
        <span className="lhero-num" aria-hidden="true">{shown}</span>
        <span className="lhero-line">
          <b>{tiers[tier]} MEC</b> today.{tier < top ? ` ${tiers[next]} MEC after one more on-time repayment.` : " The top tier."}
          {live && <> {pp!.repaid_on_time} on time, {pp!.repaid_late} late, {pp!.defaults} defaults.</>}
        </span>
      </div>
      <ol className="ladder" aria-label="Tiers">
        {tiers.map((t, i) => <li key={t} className={i === tier ? "current" : i < tier ? "reached" : ""} style={{ "--i": i } as React.CSSProperties}>{t} MEC</li>)}
      </ol>
      {live && <Link className="hero-open" href={`/passport/?address=${ada!.address}`}>Open Ada&apos;s passport on chain</Link>}
    </div>
  );
}
