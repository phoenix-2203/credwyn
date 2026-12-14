"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RealClient, isCredwynError, kycLevelFromName, type CredwynClient } from "@credwyn/client";
import { useRead, useSession } from "@/lib/session";
import { mec } from "@/lib/format";
import { explain, messageFor } from "@/lib/messages";
import { ledger } from "@/lib/ledger";
import { LedgerPage } from "@/components/Ledger";
import { ConnectPrompt, Notice, useTx } from "@/components/common";
import { PageBooklet } from "@/components/PassportBook";
import { AgentsPanel } from "@/components/Agents";
import { ON_CHAIN } from "@/lib/stories";
import { formatMec } from "@credwyn/client";

const looksLikeAddress = (a: string) => /^me1[02-9ac-hj-np-z]{38,90}$/.test(a);

export default function PassportPage() {
  const { address, client, real, identity } = useSession();
  // ?address=me1… opens anyone's passport read-only, no wallet needed ("any ME app can read it");
  // &set=judge reads the judge pool's own Passport (QUESTIONS.md Q09) on the live chain
  const [viewing, setViewing] = useState<string | null>(null);
  const [judge, setJudge] = useState<CredwynClient | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const a = q.get("address")?.trim().toLowerCase();
    if (a && looksLikeAddress(a)) setViewing(a);
    if (q.get("set") === "judge" && real?.deployment.judge_pool) {
      RealClient.connect(real.deployment, { judge: true }).then(setJudge, () => setJudge(null));
    }
  }, [real]);
  const target = viewing ?? address;
  const readOnly = !!viewing && viewing !== address;
  const [data, error, loading] = useRead(async s => {
    if (!target) return null;
    const c = judge ?? s.client;
    const meId = await c.meId(target);
    if (!meId) return { meId: null } as const;
    const [passport, loans, config, partner, kept] = await Promise.all([
      c.passport(meId.did), c.loans(meId.did, 30), c.poolConfig(), c.isUnlocked(target),
      // history only: if the event search fails, the stamps still show
      c.depositKept(meId.did).catch(() => ({} as Record<number, boolean>)),
    ]);
    return { meId, passport, loans, config, partner, kept };
  }, [target, judge]);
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

  const open = (a: string | null) => {
    setViewing(a);
    const url = new URL(window.location.href);
    if (a) url.searchParams.set("address", a); else url.searchParams.delete("address");
    window.history.replaceState(null, "", url);
  };

  const head = (
    <div className="screen-head">
      <h1>Passport</h1>
      {readOnly
        ? (
          <p className="lede">
            Viewing <span className="mono-id">{viewing!.slice(0, 10)}…{viewing!.slice(-6)}</span>{judge ? " in the judge pool" : ""}, read straight from the chain.
            No wallet needed: any ME app can read a passport.{" "}
            {address ? <button className="btn quiet" onClick={() => open(null)}>Back to mine</button> : null}
          </p>
        )
        : <p className="lede">Your credit record, kept on your ME ID. Any ME app can read it; only repayments change it.</p>}
    </div>
  );

  if (!target) {
    return (
      <main className="screen">{head}
        <ConnectPrompt what="open its passport" />
        <Lookup onOpen={open} />
      </main>
    );
  }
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
        {readOnly
          ? <Notice tone="warn" title="No ME ID">That address has no ME ID, so it has no Credwyn passport.</Notice>
          : (
            <Notice tone="warn" title="This wallet has no ME ID">
              Credwyn keeps your record on your ME ID, so it follows you to every wallet and every ME app.
              Get an ME ID in the ME Pass app, then come back with this wallet.
            </Notice>
          )}
        <Lookup onOpen={open} />
      </main>
    );
  }

  const { meId, passport: p, loans, config, partner, kept } = data;
  const entries = ledger(loans, config);
  const top = config.tier_limits.length - 1;

  return (
    <main className="screen wide">
      {head}
      <div className="passport-grid">
        <div style={{ display: "grid", gap: 16 }}>
          <PageBooklet name={readOnly ? (ON_CHAIN[real?.deployment.network ?? ""]?.find(x => x.address === viewing)?.name ?? null) : identity?.name ?? null} kyc={kycLevelFromName(meId.kycLevel)} did={meId.did}
            tiers={config.tier_limits.map(t => formatMec(t, 0))} entries={entries} tier={p.tier} locked={p.open_default} top={top} />
          <ul className="counts panel" aria-label="Loan record">
            <li><b>{p.loans_taken}</b><span>loans</span></li>
            <li className="c-ontime"><b>{p.repaid_on_time}</b><span>on time</span></li>
            <li className="c-late"><b>{p.repaid_late}</b><span>late</span></li>
            <li className="c-default"><b>{p.defaults}</b><span>defaults</span></li>
          </ul>
          <section className="panel" aria-labelledby="partner-title">
            <h2 id="partner-title">Trusted member badge</h2>
            <p className="muted">
              A community app reads this passport and gives members at tier 1 or higher, with no unpaid default, a Trusted member badge. It sees your counts
              and tier, never amounts.
            </p>
            {/* `unlocked` is history; `eligible` is the live answer (docs/contracts.md, security pass) */}
            {partner.unlocked && !partner.eligible
              ? <Notice tone="warn" title="Badge given earlier, not eligible now">{messageFor(partner.reason)} A community app should check the passport again, not the old badge.</Notice>
              : partner.unlocked
              ? <Notice tone="good" title="Trusted member">The community app checked this passport and gave the ME ID the badge.</Notice>
              : readOnly
                ? <p className="muted">{partner.eligible ? "Eligible, not claimed yet." : messageFor(partner.reason)}</p>
              : partner.eligible
                ? <button className="btn" disabled={pending} onClick={() => run(() => client.unlock(target), "Badge claimed.")}>Claim the Trusted member badge</button>
                : <Notice tone="warn" title="Not yet">{messageFor(partner.reason)}</Notice>}
          </section>
          {!readOnly && !judge && <AgentsPanel tier={p.tier} config={config} />}
        </div>
        <div style={{ display: "grid", gap: 16 }}>
          <LedgerPage entries={entries} tiers={config.tier_limits} kept={kept} fresh={fresh} title="Ledger"
            extra={readOnly ? undefined : p.open_default || p.has_open_loan
              ? <Link className="btn secondary" href="/borrow">{p.open_default ? "Repay the default" : "Repay your open loan"}</Link>
              : <Link className="btn palm" href="/borrow">Borrow up to {mec(config.tier_limits[Math.min(p.tier, top)], 0)}</Link>} />

        </div>
      </div>
      {toast}
    </main>
  );
}

/** Open any address's passport, read-only. */
function Lookup({ onOpen }: { onOpen: (a: string) => void }) {
  const [text, setText] = useState("");
  const a = text.trim().toLowerCase();
  const bad = a.length > 0 && !looksLikeAddress(a);
  return (
    <form className="panel" onSubmit={e => { e.preventDefault(); if (!bad && a) onOpen(a); }}>
      <h2>Look up a passport</h2>
      <div className="field">
        <label htmlFor="lookup">ME address</label>
        <input id="lookup" className="phrase" value={text} onChange={e => setText(e.target.value)} placeholder="me1…"
          autoComplete="off" spellCheck={false} aria-invalid={bad} aria-describedby="lookup-hint" />
        <span id="lookup-hint" className="hint">{bad ? "That isn't an ME address. It starts with me1." : "Passports are public and read-only: counts and tier, no amounts."}</span>
      </div>
      <button className="btn secondary" type="submit" disabled={!a || bad}>Open passport</button>
    </form>
  );
}
