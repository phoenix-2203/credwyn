"use client";
// The landing hero's passport lookup: Ada's passport read from the chain as the page loads (the labelled demo passport
// in the demo build), and a box to open anyone's passport by ME ID or address, with no wallet.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DEMO_IDENTITIES, formatMec } from "@credwyn/client";
import { useRead, useSession } from "@/lib/session";
import { ON_CHAIN } from "@/lib/stories";
import { ledger } from "@/lib/ledger";
import { day } from "@/lib/format";

const looksLikeAddress = (a: string) => /^me1[02-9ac-hj-np-z]{38,90}$/.test(a);

export function HeroConsole({ tiers }: { tiers: string[] }) {
  const { mode, real, client } = useSession();
  const router = useRouter();
  const network = real?.deployment.network;
  const ada = mode === "real" ? (network ? ON_CHAIN[network]?.find(p => p.name === "Ada")?.address : undefined)
    : DEMO_IDENTITIES.find(d => d.key === "ada")?.address;
  const [data] = useRead(async s => {
    if (!ada) return null;
    const me = await s.client.meId(ada);
    if (!me) return null;
    const [pp, loans, config] = await Promise.all([s.client.passport(me.did), s.client.loans(me.did, 10), s.client.poolConfig()]);
    return { me, pp, entries: ledger(loans, config).filter(e => e.kind !== "open").reverse().slice(0, 3) };
  }, [ada]);

  const tier = data?.pp.tier ?? 0;
  const top = tiers.length - 1;
  // The one orchestrated moment: the ring fills to the tier as the passport arrives (skipped with reduced motion).
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!data) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(tier); return; }
    const id = window.setTimeout(() => setShown(tier), 120);
    return () => window.clearTimeout(id);
  }, [data, tier]);

  const [q, setQ] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lookUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = q.trim().toLowerCase();
    setErr(null);
    if (looksLikeAddress(v)) { router.push(`/passport/?address=${v}`); return; }
    if (/^\d{6,20}$/.test(v)) {
      setBusy(true);
      try {
        const hit = (await client.borrowers()).find(b => b.did === v);
        if (hit) { router.push(`/passport/?address=${hit.address}`); return; }
        setErr("No Credwyn loans for that ME ID yet. Try its me1… wallet address.");
      } catch { setErr("Couldn't reach ME Hub. Try again in a moment."); }
      finally { setBusy(false); }
      return;
    }
    setErr("Enter an ME ID (digits) or a wallet address starting with me1.");
  };

  const pct = top > 0 ? (shown / top) * 100 : 0;
  return (
    <div className="hx-console" aria-label={`Passport lookup. ${data ? `Showing Ada, tier ${tier}` : "Loading"}`}>
      <div className="hx-bar"><span className="hx-dots" aria-hidden="true"><i /><i /><i /></span><span>passport lookup · read-only, no wallet</span></div>
      <form className="hx-query" onSubmit={lookUp} role="search">
        <label htmlFor="hx-q" className="hx-k">ME ID</label>
        <input id="hx-q" value={q} onChange={e => setQ(e.target.value)} placeholder={data?.me.did ?? "2612109848812"}
          autoComplete="off" spellCheck={false} aria-describedby="hx-err" />
        <button type="submit" disabled={busy}>{busy ? "…" : "Look up"}</button>
      </form>
      <p id="hx-err" className="hx-err" role={err ? "alert" : undefined}>{err ?? ""}</p>
      <div className="hx-pass">
        <div className="hx-ring" style={{ "--p": `${pct}%` } as React.CSSProperties} aria-hidden="true">
          <div><b>{data ? tier : "–"}</b><span>TIER</span></div>
        </div>
        <dl className="hx-kv">
          <dt>holder</dt><dd>{mode === "real" ? "Ada" : "Ada (demo)"} · KYC level 2</dd>
          <dt>limit</dt><dd><b>{tiers[tier]} MEC</b>{tier < top && <span className="hx-soft"> next {tiers[tier + 1]}</span>}</dd>
          <dt>record</dt><dd>{data ? `${data.pp.repaid_on_time} on time · ${data.pp.repaid_late} late · ${data.pp.defaults} defaults` : "…"}</dd>
          <dt>tiers</dt><dd><ol className="hx-tiers" aria-label={`Tier ${tier} of ${top}`}>{tiers.map((t, i) => <li key={t} className={i <= tier && data ? "on" : ""}>{t}</li>)}</ol></dd>
        </dl>
      </div>
      <ul className="hx-tx" aria-label="Latest stamps">
        {(data?.entries ?? []).map(e => (
          <li key={e.loan.loan_id}>
            <span className="hx-d">{day(e.loan.closed_at ?? e.loan.opened_at)}</span>
            <span>{e.kind === "default" ? "Defaulted on" : "Repaid"} {formatMec(e.loan.amount, 0)} MEC</span>
            <span className={`hx-s hx-${e.kind}`}>{e.label}</span>
          </li>
        ))}
        {!data && <li className="hx-loading"><span>Reading the passport from ME Hub…</span></li>}
      </ul>
      {ada && <Link className="hx-open" href={`/passport/?address=${ada}`}>Open Ada&apos;s full passport</Link>}
    </div>
  );
}

/** The live line above the headline: the network and its latest block, ticking. */
export function LiveHead() {
  const { mode, real } = useSession();
  const [head] = useRead(s => (mode === "real" ? s.client.head() : Promise.resolve(null)), [mode]);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => { const id = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000); return () => window.clearInterval(id); }, []);
  if (mode !== "real" || !real) return <p className="hx-chip"><b>DEMO</b>a simulated pool in your browser</p>;
  const ago = head ? Math.max(0, now - head.time) : null;
  return (
    <p className="hx-chip">
      <b>{real.deployment.network.toUpperCase()}</b><span className="live-dot" aria-hidden="true" />
      {head ? <>block {head.height.toLocaleString("en-US")}<span className="hx-sep">·</span>{ago! < 60 ? `${ago}s ago` : `${Math.floor(ago! / 60)} min ago`}</> : "reading ME Hub…"}
    </p>
  );
}
