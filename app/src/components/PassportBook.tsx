"use client";
// The landing hero: Ada's Credwyn passport as a 3D booklet. It opens, and her real repayments (read from ME Hub) are
// stamped onto the page one by one while her tier and limit climb. Then it floats and follows the pointer. Below it,
// a box opens anyone's passport by ME ID or address, no wallet. Reduced motion: it shows open and stamped, still.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DEMO_IDENTITIES, formatMec } from "@credwyn/client";
import { useRead, useSession } from "@/lib/session";
import { ON_CHAIN } from "@/lib/stories";
import { ledger, type Entry } from "@/lib/ledger";
import { day } from "@/lib/format";

const looksLikeAddress = (a: string) => /^me1[02-9ac-hj-np-z]{38,90}$/.test(a);
const SLOTS = 3; // stamps shown on the page; the fourth slot is the next one to earn
const STAMP: Record<Entry["kind"], string> = { ontime: "On time", late: "Late", default: "Default", cleared: "Repaid", open: "Open" };
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function PassportBook({ tiers }: { tiers: string[] }) {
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
  const all = data?.entries ?? [];
  const page = all.slice(-SLOTS); // the latest stamps fit the page
  const before = all.length - page.length;
  const ready = !!data;

  // open → stamp each entry → settle. Runs once when the passport first arrives (and on replay), not on every refresh.
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [run, setRun] = useState(0);
  const [thud, setThud] = useState(0);
  const book = useRef<HTMLDivElement>(null);
  const n = page.length;
  useEffect(() => {
    if (!ready) return;
    if (reducedMotion()) { setOpen(true); setStep(n); return; }
    setOpen(false); setStep(0);
    const timers = [window.setTimeout(() => setOpen(true), 450)];
    for (let i = 1; i <= n; i++) timers.push(window.setTimeout(() => { setStep(i); setThud(t => t + 1); }, 1900 + (i - 1) * 1250));
    return () => timers.forEach(t => window.clearTimeout(t));
  }, [ready, run, n]);
  const done = ready && step >= n;
  const tierOfLimit = (lim: bigint | null) => !data ? 0 : Math.max(0, data.config.tier_limits.findIndex(t => BigInt(t) === (lim ?? 0n)));
  // before the first stamp on the page: the tier after older loans that don't fit on it (0 if there are none)
  const tierAt = (k: number) => k === 0 ? (before === 0 ? 0 : tierOfLimit(all[before - 1].limitAfter)) : tierOfLimit(page[k - 1].limitAfter);
  const tier = !data ? 0 : done ? data.pp.tier : tierAt(step);
  const rose = step > 0 && tierAt(step) > tierAt(step - 1);

  // each stamp lands with a small dip of the book
  useEffect(() => {
    if (thud === 0 || !book.current?.animate) return;
    book.current.animate([{ translate: "0 0" }, { translate: "0 5px", offset: 0.3 }, { translate: "0 0" }], { duration: 350, easing: "ease-out" });
  }, [thud]);

  // pointer tilt once settled (fine pointers only)
  useEffect(() => {
    if (!done || reducedMotion() || !window.matchMedia("(pointer: fine)").matches) return;
    const el = book.current; if (!el) return;
    const move = (e: PointerEvent) => {
      const x = e.clientX / window.innerWidth - 0.5, y = e.clientY / window.innerHeight - 0.5;
      el.style.setProperty("--tx", `${(14 - y * 10).toFixed(2)}deg`);
      el.style.setProperty("--ty", `${(x * 14).toFixed(2)}deg`);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [done]);

  // lookup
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

  const holder = mode === "real" ? "Ada" : "Ada (demo)";
  const did = data?.me.did ?? "…";
  return (
    <div className="pb">
      <div className="pb-scene">
        <div ref={book} className={`pb-book${open ? " open" : ""}${done ? " idle" : ""}`}
          role="img" aria-label={data ? `${holder}'s passport: tier ${data.pp.tier}, ${data.pp.repaid_on_time} on time, ${data.pp.repaid_late} late, ${data.pp.defaults} defaults` : "Loading a passport from ME Hub"}>
          <div className="pb-shadow" />
          {/* right page: the stamps */}
          <div className="pb-right">
            <div className="pb-paper" />
            <div className="pb-inner">
              <span className="pb-lab">Repayments · read from ME Hub</span>
              <div className="pb-slots">
                {page.map((e, i) => (
                  <div className="pb-slot" key={e.loan.loan_id}>
                    {i < step && <>
                      <span className="pb-ink" />
                      <div className={`pb-stamp pb-${e.kind}`} style={{ "--r": `${[-9, 7, -4][i % 3]}deg` } as React.CSSProperties}>
                        <b>{STAMP[e.kind]}</b><span>{formatMec(e.loan.amount, 0)} MEC · {day(e.loan.closed_at ?? e.loan.opened_at)}</span>
                      </div>
                    </>}
                  </div>
                ))}
                {Array.from({ length: Math.max(0, SLOTS - page.length) }, (_, i) => <div className="pb-slot" key={`e${i}`} />)}
                <div className="pb-slot">
                  <div className="pb-next">{data && data.pp.tier < top ? <>NEXT<br />{tiers[data.pp.tier + 1]} MEC</> : "TOP TIER"}</div>
                </div>
              </div>
            </div>
          </div>
          {/* the cover; its inside is the identity page */}
          <div className="pb-cover">
            <div className="pb-face pb-front">
              <span className="pb-t">CREDIT PASSPORT</span>
              <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#0b1220" /><path d="M44.23 20.19 A17 17 0 1 0 44.23 43.81" fill="none" stroke="#fff" strokeWidth="11" /><rect x="41" y="28" width="8" height="8" rx="1.5" fill="#12b3a3" /></svg>
              <span className="pb-n">credwyn.</span>
              <small>ME HUB · {real?.deployment.chain_id.toUpperCase() ?? "DEMO"}</small>
            </div>
            <div className="pb-face pb-back">
              <div className="pb-paper pb-guil" />
              <div className="pb-inner">
                <span className="pb-lab">Holder</span><span className="pb-val">{holder.toUpperCase()} · KYC LEVEL 2</span>
                <span className="pb-lab">ME ID</span><span className="pb-val">{did}</span>
                <span className="pb-lab">Tier</span>
                <div className="pb-tierbox">
                  <div className="pb-odo"><div style={{ transform: `translateY(-${tier}em)` }}>{tiers.map((_, i) => <div key={i}>{i}</div>)}</div></div>
                  <div className="pb-lim">limit<b key={tier}>{tiers[tier]} MEC</b></div>
                  {rose && <em key={`r${step}`} className="pb-badge">+1 tier</em>}
                </div>
                <div className="pb-chips">{tiers.map((t, i) => <i key={t} className={i <= tier && ready ? "on" : ""}>{t}</i>)}</div>
                <div className="pb-mrz">P&lt;CRDWYN&lt;{holder.split(" ")[0].toUpperCase()}&lt;&lt;{did}&lt;&lt;&lt;ME&lt;HUB&lt;&lt;&lt;&lt;</div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <form className="pb-look" onSubmit={lookUp} role="search">
        <label htmlFor="pb-q">ME ID</label>
        <input id="pb-q" value={q} onChange={e => setQ(e.target.value)} placeholder={data?.me.did ?? "2612109848812"}
          autoComplete="off" spellCheck={false} aria-describedby="pb-err" />
        <button type="submit" disabled={busy}>{busy ? "…" : "Look up"}</button>
      </form>
      <p id="pb-err" className="pb-err" role={err ? "alert" : undefined}>{err ?? ""}</p>
      <p className="pb-links">
        {ada && <Link href={`/passport/?address=${ada}`}>Open Ada&apos;s full passport</Link>}
        {done && n > 0 && <button type="button" onClick={() => setRun(r => r + 1)}>↻ Replay</button>}
      </p>
    </div>
  );
}

/** ME Hub's latest blocks, arriving live (real network only). */
export function BlockRibbon() {
  const { mode, client } = useSession();
  const [blocks, setBlocks] = useState<number[]>([]);
  useEffect(() => {
    if (mode !== "real") return;
    let live = true;
    const poll = async () => {
      try {
        const h = (await client.head()).height;
        if (!live) return;
        setBlocks(bs => {
          const last = bs[bs.length - 1];
          const add = last === undefined ? Array.from({ length: 10 }, (_, i) => h - 9 + i)
            : h > last ? Array.from({ length: Math.min(h - last, 6) }, (_, i) => h - Math.min(h - last, 6) + 1 + i) : [];
          return [...bs, ...add].slice(-14);
        });
      } catch { /* the next poll tries again */ }
    };
    poll();
    const id = window.setInterval(poll, 3000);
    return () => { live = false; window.clearInterval(id); };
  }, [mode, client]);
  if (mode !== "real" || blocks.length === 0) return null;
  const newest = blocks[blocks.length - 1];
  return (
    <div className="pb-ribbon" aria-label={`ME Hub's latest block: ${newest.toLocaleString("en-US")}`}>
      <span className="pb-rlab"><span className="live-dot" aria-hidden="true" />ME Hub, live</span>
      <ol className="pb-rail" aria-hidden="true">
        {blocks.map(b => <li key={b} className={b === newest ? "new" : undefined}><i />#{b.toLocaleString("en-US")}</li>)}
      </ol>
    </div>
  );
}
