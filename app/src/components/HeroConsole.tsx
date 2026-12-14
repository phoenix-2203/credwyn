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
    return { me, pp, config, entries: ledger(loans, config).filter(e => e.kind !== "open") }; // oldest first
  }, [ada]);

  const top = tiers.length - 1;
  const entries = data?.entries ?? [];
  // The hero's one orchestrated moment: Ada's real record replays, oldest loan first. Each repayment slides in and is
  // stamped, the ring and the limit climb with it, then it settles on her live passport. Reduced motion: no replay.
  const [step, setStep] = useState(0);
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (!data) return;
    const n = data.entries.length;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setStep(n); return; }
    setStep(0);
    let i = 0;
    const id = window.setInterval(() => { i += 1; setStep(i); if (i >= n) window.clearInterval(id); }, 1100);
    return () => window.clearInterval(id);
  }, [data, run]);
  const done = !!data && step >= entries.length;
  const tierAfter = (k: number) => {
    if (k === 0 || !data) return 0;
    const lim = entries[k - 1].limitAfter ?? 0n;
    return Math.max(0, data.config.tier_limits.findIndex(t => BigInt(t) === lim));
  };
  const tier = done ? data!.pp.tier : tierAfter(step);
  const rose = step > 0 && !done ? tierAfter(step) > tierAfter(step - 1) : false;
  const shownEntries = entries.slice(0, step);
  const counts = done ? { on: data!.pp.repaid_on_time, late: data!.pp.repaid_late, def: data!.pp.defaults } : {
    on: shownEntries.filter(e => e.kind === "ontime").length,
    late: shownEntries.filter(e => e.kind === "late").length,
    def: shownEntries.filter(e => e.kind === "default" || e.kind === "cleared").length,
  };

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

  const pct = top > 0 ? (tier / top) * 100 : 0;
  return (
    <div className="hx-console" aria-label={`Passport lookup. ${data ? `Showing Ada, tier ${data.pp.tier}` : "Loading"}`}>
      <div className="hx-bar">
        <span className="hx-dots" aria-hidden="true"><i /><i /><i /></span>
        <span>passport lookup · read-only, no wallet</span>
        {done && entries.length > 0 && <button type="button" className="hx-replay" onClick={() => setRun(r => r + 1)} aria-label="Replay Ada's record">↻ replay</button>}
      </div>
      <form className="hx-query" onSubmit={lookUp} role="search">
        <label htmlFor="hx-q" className="hx-k">ME ID</label>
        <input id="hx-q" value={q} onChange={e => setQ(e.target.value)} placeholder={data?.me.did ?? "2612109848812"}
          autoComplete="off" spellCheck={false} aria-describedby="hx-err" />
        <button type="submit" disabled={busy}>{busy ? "…" : "Look up"}</button>
      </form>
      <p id="hx-err" className="hx-err" role={err ? "alert" : undefined}>{err ?? ""}</p>
      <div className="hx-pass">
        <div className="hx-ring" style={{ "--p": `${pct}%` } as React.CSSProperties} aria-hidden="true">
          <div><b key={tier} className="hx-pop">{data ? tier : "–"}</b><span>TIER</span></div>
          {rose && <em key={`up${step}`} className="hx-up-badge">+1 tier</em>}
        </div>
        <dl className="hx-kv">
          <dt>holder</dt><dd>{mode === "real" ? "Ada" : "Ada (demo)"} · KYC level 2</dd>
          <dt>limit</dt><dd><b key={tier} className="hx-pop">{tiers[tier]} MEC</b>{tier < top && <span className="hx-soft"> next {tiers[tier + 1]}</span>}</dd>
          <dt>record</dt><dd>{data ? `${counts.on} on time · ${counts.late} late · ${counts.def} defaults` : "…"}</dd>
          <dt>tiers</dt><dd><ol className="hx-tiers" aria-label={`Tier ${tier} of ${top}`}>{tiers.map((t, i) => <li key={t} className={i <= tier && data ? "on" : ""}>{t}</li>)}</ol></dd>
        </dl>
      </div>
      <ul className="hx-tx" aria-label="Latest stamps">
        {[...shownEntries].reverse().slice(0, 3).map((e, i) => (
          <li key={e.loan.loan_id} className={i === 0 && !done ? "hx-fresh" : undefined}>
            <span className="hx-d">{day(e.loan.closed_at ?? e.loan.opened_at)}</span>
            <span>{e.kind === "default" ? "Defaulted on" : "Repaid"} {formatMec(e.loan.amount, 0)} MEC</span>
            <span className={`hx-s hx-${e.kind}`}>{e.label}</span>
          </li>
        ))}
        {data && step === 0 && entries.length > 0 && <li className="hx-loading"><span>Replaying Ada&apos;s record from ME Hub…</span></li>}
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
