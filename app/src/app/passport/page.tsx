"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { isCredwynError, kycLevelFromName } from "@credwyn/client";
import { useRead, useSession } from "@/lib/session";
import { mec } from "@/lib/format";
import { messageFor } from "@/lib/messages";
import { Stamp } from "@/components/Stamp";
import { ConnectPrompt, Notice, useTx } from "@/components/common";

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

  // mark stamps that appeared since the last render, so only a new one animates
  const seen = useRef<Set<string>>(new Set());
  const firstPaint = useRef(true);
  useEffect(() => {
    if (data && "loans" in data && data.loans) {
      data.loans.forEach(l => seen.current.add(`${l.loan_id}:${l.status}`));
      firstPaint.current = false;
    }
  }, [data]);

  if (!address) return <main className="screen"><h1>Passport</h1><ConnectPrompt what="see its credit passport" /></main>;
  if (loading && !data) return <main className="screen" aria-busy="true"><h1>Passport</h1></main>;
  if (error && !(isCredwynError(error))) return <main className="screen"><h1>Passport</h1><Notice tone="bad">{String(error)}</Notice></main>;
  if (!data || !data.meId) {
    return (
      <main className="screen">
        <h1>Passport</h1>
        <Notice tone="warn" title="This wallet has no ME ID">
          Credwyn keeps your credit record on your ME ID, so it follows you to every wallet and every ME app.
          Get an ME ID in the ME Pass app, then come back.
        </Notice>
      </main>
    );
  }

  const { meId, passport: p, loans, config, partner, kept } = data;
  const top = config.tier_limits.length - 1;
  const limitNow = config.tier_limits[p.tier];
  const next = p.tier < top ? config.tier_limits[p.tier + 1] : null;

  return (
    <main className="screen">
      <div>
        <h1>Passport</h1>
        <p className="lede">Your credit record, kept on your ME ID. Any ME app can read it; only repayments change it.</p>
      </div>

      <section className="passport" aria-label="Credit passport">
        <div className="passport-cover">
          <span className="kicker">ME ID</span>
          <span className="meid">{meId.did}</span>
          <span className="kicker">KYC level {kycLevelFromName(meId.kycLevel)}</span>
        </div>
        <div className="passport-body">
          <div className="tier-line">
            <div className="tier-seal" aria-hidden="true"><div><small>Tier</small><b>{p.tier}</b></div></div>
            <div className="tier-copy">
              <span className="big">Tier {p.tier}: up to {mec(limitNow, 2)}</span>
              {p.open_default
                ? <span>Locked by an unpaid default. Repaying it reopens borrowing at tier 0.</span>
                : next
                  ? <span>Repay your next loan on time to reach tier {p.tier + 1} ({mec(next, 2)}).</span>
                  : <span>You're at the top tier.</span>}
            </div>
          </div>

          <ul className="counts" aria-label="Loan record">
            <li><b>{p.loans_taken}</b><span>loans</span></li>
            <li className="c-ontime"><b>{p.repaid_on_time}</b><span>on time</span></li>
            <li className="c-late"><b>{p.repaid_late}</b><span>late</span></li>
            <li className="c-default"><b>{p.defaults}</b><span>defaults</span></li>
          </ul>

          <ol className="ladder" aria-label="Tiers and limits">
            {config.tier_limits.map((lim, i) => (
              <li key={i} className={i === p.tier ? "current" : i < p.tier ? "reached" : ""} aria-current={i === p.tier ? "step" : undefined}>
                <b>Tier {i}</b><span>{mec(lim, 0)}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="stamps-title" style={{ display: "grid", gap: 8 }}>
        <h2 id="stamps-title">Repayment stamps</h2>
        {loans.length === 0
          ? <p className="stamps-empty">No loans yet. Your first on-time repayment earns your first stamp. <Link href="/borrow">Borrow</Link></p>
          : (
            <ul className="stamps">
              {loans.map(l => {
                const key = `${l.loan_id}:${l.status}`;
                const fresh = !firstPaint.current && !seen.current.has(key);
                return <Stamp key={key} loan={l} fresh={fresh} depositKept={kept[l.loan_id]} />;
              })}
            </ul>
          )}
      </section>

      <section className="panel" aria-labelledby="partner-title">
        <h2 id="partner-title">Trusted member badge</h2>
        <p className="lede">
          A community app reads this passport and gives tier 1+ members a Trusted member badge. It sees only your counts
          and tier, never amounts.
        </p>
        {partner.unlocked
          ? <Notice tone="good" title="Trusted member">The community app checked your passport and gave this ME ID the badge.</Notice>
          : partner.eligible
            ? <button className="btn" disabled={pending} onClick={() => run(() => client.unlock(address), "Badge claimed.")}>Claim the Trusted member badge</button>
            : <Notice tone="warn" title="Not yet">{messageFor(partner.reason)}</Notice>}
      </section>
      {toast}
    </main>
  );
}

