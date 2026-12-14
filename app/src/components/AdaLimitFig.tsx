"use client";
// Fig. 1: Ada's limit, loan by loan, drawn from her passport's loans on ME Hub (the labelled demo history in the
// demo build). The line draws itself when the figure loads.
import { DEMO_IDENTITIES, formatMec } from "@credwyn/client";
import { useRead, useSession } from "@/lib/session";
import { ON_CHAIN } from "@/lib/stories";
import { ledger } from "@/lib/ledger";
import { LimitLine } from "@/components/Ledger";

export function AdaLimitFig() {
  const { mode, real } = useSession();
  const network = real?.deployment.network;
  const ada = mode === "real" ? (network ? ON_CHAIN[network]?.find(p => p.name === "Ada")?.address : undefined)
    : DEMO_IDENTITIES.find(d => d.key === "ada")?.address;
  const [d] = useRead(async s => {
    if (!ada) return null;
    const me = await s.client.meId(ada);
    if (!me) return null;
    const [loans, config, pp] = await Promise.all([s.client.loans(me.did, 20), s.client.poolConfig(), s.client.passport(me.did)]);
    return { entries: ledger(loans, config).filter(e => e.limitAfter !== null), config, pp };
  }, [ada]);
  if (!d) return <div className="ed-fig" aria-busy="true"><p className="ed-fig-t">Fig. 1 · Ada&apos;s limit, loan by loan</p><div className="skeleton" style={{ height: 150 }} /></div>;
  const top = d.config.tier_limits.length - 1;
  const next = d.pp.tier < top ? BigInt(d.config.tier_limits[d.pp.tier + 1]) : null;
  return (
    <figure className="ed-fig">
      <p className="ed-fig-t">Fig. 1 · Ada&apos;s limit, loan by loan · {mode === "real" ? `ME Hub ${network}` : "demo"}</p>
      <LimitLine start={BigInt(d.config.tier_limits[0])} points={d.entries.map(e => e.limitAfter!)} tiers={d.config.tier_limits} next={next}
        label={`Ada's limit after each of her ${d.entries.length} loans, ending at ${formatMec(d.config.tier_limits[d.pp.tier], 0)} MEC`} />
      <figcaption>Each on-time repayment is a step up; the dashed step is the next one. Read from the passport and pool contracts.</figcaption>
    </figure>
  );
}
