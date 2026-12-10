"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { isCredwynError, kycLevelFromName } from "@credwyn/client";
import { useRead, useSession } from "@/lib/session";
import { mec } from "@/lib/format";
import { explain, messageFor } from "@/lib/messages";
import { ledger } from "@/lib/ledger";
import { LedgerPage } from "@/components/Ledger";
import { ConnectPrompt, Notice, useTx } from "@/components/common";
import { IndigoPassport } from "@/components/IndigoPassport";

export default function PassportPage() {
  const { address, client } = useSession();
  const [data, error, loading] = useRead(async s => {
    if (!s.address) return null;
    const meId = await s.client.meId(s.address);
    if (!meId) return { meId: null } as const;
    const [passport, loans, config, partner, kept] = await Promise.all([
      s.client.passport(meId.did), s.client.loans(meId.did, 30), s.client.poolConfig(), s.client.isUnlocked(s.address),
      // history only: if the event search fails, the stamps still show
      s.client.depositKept(meId.did).catch(() => ({} as Record<number, boolean>)),
    ]);
    return { meId, passport, loans, config, partner, kept };
  });
  const { run, pending, toast } = useTx();

  // stamps that appeared since the last render land with the stamp animation; the first paint doesn't animate
  const seen = useRef<Set<string> | null>(null);
  const fresh = new Set<string>();
  if (data && "loans" in data && data.loans && seen.current) {
    for (const l of data.loans) {
      const e = ledger([l], data.config)[0];
      const key = `${l.loan_id}:${e.kind}`;
      if (!seen.current.has(key)) fresh.add(key);
    }
  }
  useEffect(() => {
    if (data && "loans" in data && data.loans) {
      seen.current = new Set(ledger(data.loans, data.config).map(e => `${e.loan.loan_id}:${e.kind}`));
    }
  }, [data]);

  const head = (
    <div className="screen-head">
      <h1>Passport</h1>
      <p className="lede">Your credit record, kept on your ME ID. Any ME app can read it; only repayments change it.</p>
    </div>
  );

  if (!address) return <main className="screen">{head}<ConnectPrompt what="open its passport" /></main>;
  if (loading && !data) {
    return (
      <main className="screen wide" aria-busy="true">{head}
        <div className="passport-grid"><div className="skeleton" style={{ height: 300 }} /><div className="skeleton" style={{ height: 300 }} /></div>
      </main>
    );
  }
  if (error && !isCredwynError(error)) {
    return <main className="screen">{head}<Notice tone="bad" title="Couldn't read the passport">{explain(error)} It refreshes by itself; you can also reload the page.</Notice></main>;
  }
  if (!data || !data.meId) {
    return (
      <main className="screen">{head}
        <Notice tone="warn" title="This wallet has no ME ID">
          Credwyn keeps your record on your ME ID, so it follows you to every wallet and every ME app.
          Get an ME ID in the ME Pass app, then come back with this wallet.
        </Notice>
      </main>
    );
  }

  const { meId, passport: p, loans, config, partner, kept } = data;
  const entries = ledger(loans, config);
  const top = config.tier_limits.length - 1;
  const next = p.tier < top ? config.tier_limits[p.tier + 1] : null;

  return (
    <main className="screen wide">
      {head}
      <div className="passport-grid">
        <div style={{ display: "grid", gap: 16 }}>
          <IndigoPassport did={meId.did} kyc={kycLevelFromName(meId.kycLevel)} tier={p.tier} config={config}
            locked={p.open_default} next={next} />
          <ul className="counts panel" aria-label="Loan record">
            <li><b>{p.loans_taken}</b><span>loans</span></li>
            <li className="c-ontime"><b>{p.repaid_on_time}</b><span>on time</span></li>
            <li className="c-late"><b>{p.repaid_late}</b><span>late</span></li>
            <li className="c-default"><b>{p.defaults}</b><span>defaults</span></li>
          </ul>
          <section className="panel" aria-labelledby="partner-title">
            <h2 id="partner-title">Trusted member badge</h2>
            <p className="muted">
              A community app reads this passport and gives tier 1+ members a Trusted member badge. It sees your counts
              and tier, never amounts.
            </p>
            {partner.unlocked
              ? <Notice tone="good" title="Trusted member">The community app checked your passport and gave this ME ID the badge.</Notice>
              : partner.eligible
                ? <button className="btn" disabled={pending} onClick={() => run(() => client.unlock(address), "Badge claimed.")}>Claim the Trusted member badge</button>
                : <Notice tone="warn" title="Not yet">{messageFor(partner.reason)}</Notice>}
          </section>
        </div>
        <div style={{ display: "grid", gap: 16 }}>
          <LedgerPage entries={entries} tiers={config.tier_limits} kept={kept} fresh={fresh} title="Ledger"
            extra={p.open_default || p.has_open_loan
              ? <Link className="btn secondary" href="/borrow">{p.open_default ? "Repay the default" : "Repay your open loan"}</Link>
              : <Link className="btn palm" href="/borrow">Borrow up to {mec(config.tier_limits[Math.min(p.tier, top)], 0)}</Link>} />

        </div>
      </div>
      {toast}
    </main>
  );
}
