"use client";
// Everything that happened on the pool, read live from its on-chain events: a feed you can sort into categories
// (borrowed, repaid on time, repaid late, defaults, lending, agent lines), and a by-person view for tracking testers.
import Link from "next/link";
import { useMemo, useState } from "react";
import type { ActivityEvent } from "@credwyn/client";
import { useRead, useSession } from "@/lib/session";
import { day, dayTime, mec } from "@/lib/format";
import { ON_CHAIN, TEAM_ADDRESSES, TEAM_DIDS, TEST_ADDRESSES, TEST_DIDS } from "@/lib/stories";

type Who = "tester" | "team" | "test";
type Cat = "borrow" | "ontime" | "late" | "default" | "lend" | "agent";
type CatFilter = "all" | Cat;
type WhoFilter = "everyone" | "tester" | "ours";
type View = "feed" | "people";

const CATS: { key: CatFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "borrow", label: "Borrowed" },
  { key: "ontime", label: "Repaid on time" },
  { key: "late", label: "Repaid late" },
  { key: "default", label: "Defaults" },
  { key: "lend", label: "Lending" },
  { key: "agent", label: "Agent lines" },
];
const WHO: Record<Who, string> = { tester: "Tester", team: "Team", test: "Test wallet" };

function category(e: ActivityEvent): Cat {
  switch (e.kind) {
    case "borrow": return "borrow";
    case "repay": return e.clearedDefault ? "default" : e.onTime ? "ontime" : "late";
    case "default": return "default";
    case "deposit": case "withdraw": return "lend";
    default: return "agent";
  }
}

/** One line in plain words. */
function label(e: ActivityEvent): string {
  const amt = e.amount ? mec(e.amount, 2) : "";
  switch (e.kind) {
    case "borrow": return `Borrowed ${amt}${e.agent ? " through an agent" : ""} at tier ${e.tier ?? 0}${e.dueAt ? `, due ${dayTime(e.dueAt)}` : ""}`;
    case "repay":
      if (e.clearedDefault) return `Repaid a defaulted loan (${amt}): lock lifted, back to tier 0`;
      return `Repaid ${amt} ${e.onTime ? "on time" : "late"}${e.newTier !== undefined ? `, now tier ${e.newTier}` : ""}`;
    case "default": return "Loan marked as defaulted: ME ID locked until repaid";
    case "deposit": return `Lent ${amt} to the pool`;
    case "withdraw": return `Withdrew ${amt} from the pool`;
    case "delegate": return `Gave an agent a line${e.cap ? `, cap ${mec(e.cap, 2)}` : ""}`;
    case "revoke": return "Revoked an agent's line";
  }
}

const short = (a: string) => (a ? `${a.slice(0, 9)}…${a.slice(-5)}` : "");

export default function ActivityPage() {
  const { mode, real, mock } = useSession();
  const network = real?.deployment.network ?? "demo";
  const [view, setView] = useState<View>("feed");
  const [cat, setCat] = useState<CatFilter>("all");
  const [who, setWho] = useState<WhoFilter>("everyone");

  // Show the last copy at once (kept in this browser), then the fresh one from the chain.
  const cacheKey = `credwyn.activity.${network}`;
  const [cached] = useState<ActivityEvent[] | null>(() => {
    if (mode !== "real") return null;
    try { const v = localStorage.getItem(cacheKey); return v ? JSON.parse(v) as ActivityEvent[] : null; } catch { return null; }
  });
  const [fresh, error, loading] = useRead(async s => {
    const list = await s.client.activity();
    if (mode === "real") { try { localStorage.setItem(cacheKey, JSON.stringify(list)); } catch { /* storage full or blocked */ } }
    return list;
  });
  const events = fresh ?? cached ?? undefined;

  const classify = useMemo(() => {
    const dids = { team: new Set(TEAM_DIDS[network] ?? []), test: new Set(TEST_DIDS[network] ?? []) };
    const addrs = {
      team: new Set([...(TEAM_ADDRESSES[network] ?? []), ...(ON_CHAIN[network] ?? []).map(p => p.address)]),
      test: new Set(TEST_ADDRESSES[network] ?? []),
    };
    return (e: ActivityEvent): Who => {
      if (mode !== "real") return "team";
      if (e.did) return dids.test.has(e.did) ? "test" : dids.team.has(e.did) ? "team" : "tester";
      return addrs.test.has(e.actor) ? "test" : addrs.team.has(e.actor) ? "team" : "tester";
    };
  }, [network, mode]);

  const names = useMemo(() => new Map(mode === "real" ? (ON_CHAIN[network] ?? []).map(p => [p.address, p.name] as const)
    : (mock?.identities ?? []).map(i => [i.address, i.name] as const)), [network, mode, mock]);
  const rows = useMemo(() => (events ?? []).map(e => ({ e, who: classify(e), cat: category(e) })), [events, classify]);
  const byWho = rows.filter(r => who === "everyone" || (who === "tester" ? r.who === "tester" : r.who !== "tester"));
  const shown = byWho.filter(r => cat === "all" || r.cat === cat);
  const countOf = (c: CatFilter) => (c === "all" ? byWho.length : byWho.filter(r => r.cat === c).length);

  // One row per person: an ME ID for borrowers (with any lending from a wallet that borrowed under it), a wallet for
  // lenders and agents without one.
  const people = useMemo(() => {
    const didOf = new Map<string, string>();
    for (const { e } of byWho) if (e.kind === "borrow" && e.did && !e.agent) didOf.set(e.actor, e.did);
    const m = new Map<string, { key: string; did?: string; wallet: string; who: Who; loans: number; ontime: number; late: number;
      defaults: number; open: number; lent: bigint; last: number }>();
    const open = new Map<string, number>();
    for (const { e, who: w } of [...byWho].reverse()) {
      const lending = e.kind === "deposit" || e.kind === "withdraw";
      const did = lending ? didOf.get(e.actor) : e.did;
      const key = did ? `did:${did}` : `addr:${e.actor}`;
      if (e.kind === "default" && !e.did) continue;
      const p = m.get(key) ?? { key, did, wallet: e.actor, who: w, loans: 0, ontime: 0, late: 0, defaults: 0, open: 0, lent: 0n, last: 0 };
      if (e.kind === "borrow") { p.loans++; open.set(key, (open.get(key) ?? 0) + 1); p.wallet = e.actor; }
      if (e.kind === "repay") { if (e.clearedDefault) { /* counted at the default */ } else if (e.onTime) p.ontime++; else p.late++; open.set(key, Math.max(0, (open.get(key) ?? 0) - 1)); }
      if (e.kind === "default") p.defaults++;
      if (e.kind === "deposit") p.lent += BigInt(e.amount ?? "0");
      if (e.kind === "withdraw") p.lent -= BigInt(e.amount ?? "0");
      p.last = Math.max(p.last, e.time);
      m.set(key, p);
    }
    for (const [k, n] of open) { const p = m.get(k); if (p) p.open = n; }
    return [...m.values()].sort((a, b) => b.last - a.last);
  }, [byWho]);

  const testers = rows.filter(r => r.who === "tester");
  const testerIds = new Set(testers.filter(r => r.e.did).map(r => r.e.did));
  const testerLenders = new Set(testers.filter(r => r.cat === "lend").map(r => r.e.actor));
  const nOf = (c: Cat) => testers.filter(r => r.cat === c).length;

  const csv = () => {
    const iso = (s: number) => new Date(s * 1000).toISOString();
    const lines = view === "feed"
      ? [["time_utc", "category", "who", "me_id", "wallet", "what", "amount_mec", "tx"].join(","),
        ...shown.map(({ e, who: w, cat: c }) => [iso(e.time), c, WHO[w], e.did ?? "", e.actor, `"${label(e)}"`,
          e.amount ? (Number(e.amount) / 1e8).toString() : "", e.hash ?? ""].join(","))]
      : [["who", "me_id", "wallet", "loans", "on_time", "late", "defaults", "unpaid", "net_lent_mec", "last_utc"].join(","),
        ...people.map(p => [WHO[p.who], p.did ?? "", p.wallet, p.loans, p.ontime, p.late, p.defaults, p.open,
          (Number(p.lent) / 1e8).toString(), iso(p.last)].join(","))];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = `credwyn-${view === "feed" ? "activity" : "people"}-${network}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const person = (did: string | undefined, wallet: string) => (
    <>
      <Link href={`/passport/?address=${wallet}`}>{names.get(wallet) ?? (did ? `ME ID ${did}` : short(wallet))}</Link>
      {(did || names.has(wallet)) && <span className="mono muted sub">{short(wallet)}</span>}
    </>
  );

  // group the feed by day
  const groups: { day: string; items: typeof shown }[] = [];
  for (const r of shown) {
    const d = day(r.e.time);
    if (groups.at(-1)?.day !== d) groups.push({ day: d, items: [] });
    groups.at(-1)!.items.push(r);
  }

  return (
    <main className="screen activity">
      <h1>Activity</h1>
      <p className="lede">{mode === "real" ? `Everything that happened on the ME Hub ${network} pool, read live from the chain.` : "Everything that happened on the demo pool, simulated in your browser."}</p>

      {error != null && <p className="notice bad" role="alert">Couldn&apos;t read the pool&apos;s activity: {String(error)}</p>}
      {!events && error == null && <p className="muted" aria-busy="true">Reading the pool&apos;s activity from the chain…</p>}
      {events && !fresh && loading && <p className="muted small" aria-live="polite">Showing your last copy; updating from the chain…</p>}

      {events && mode === "real" && (
        <dl className="history-sum" aria-label="Testers so far">
          <div><dt>Testers who borrowed</dt><dd>{testerIds.size}</dd></div>
          <div><dt>Tester lenders</dt><dd>{testerLenders.size}</dd></div>
          <div><dt>Loans</dt><dd>{nOf("borrow")}</dd></div>
          <div><dt>On time</dt><dd>{nOf("ontime")}</dd></div>
          <div><dt>Late</dt><dd>{nOf("late")}</dd></div>
          <div><dt>Defaults</dt><dd>{testers.filter(r => r.e.kind === "default").length}</dd></div>
        </dl>
      )}

      {events && (
        <>
          <div className="history-bar">
            <div className="seg" role="group" aria-label="View">
              <button aria-pressed={view === "feed"} onClick={() => setView("feed")}>Feed</button>
              <button aria-pressed={view === "people"} onClick={() => setView("people")}>By person</button>
            </div>
            {mode === "real" && (
              <label className="who-pick">Show
                <select value={who} onChange={e => setWho(e.target.value as WhoFilter)}>
                  <option value="everyone">Everyone</option>
                  <option value="tester">Testers only</option>
                  <option value="ours">Team and test wallets</option>
                </select>
              </label>
            )}
            <button className="btn quiet" onClick={csv} disabled={view === "feed" ? shown.length === 0 : people.length === 0}>Download CSV</button>
          </div>

          {view === "feed" && (
            <>
              <div className="chips" role="group" aria-label="Category">
                {CATS.map(c => (
                  <button key={c.key} className={`chip chip-${c.key}`} aria-pressed={cat === c.key} onClick={() => setCat(c.key)}>
                    {c.label}<span className="n">{countOf(c.key)}</span>
                  </button>
                ))}
              </div>
              {shown.length === 0 ? <p className="muted empty">Nothing here yet{who === "tester" ? " from testers" : ""}.</p> : groups.map(g => (
                <section key={g.day} className="feed-day" aria-label={g.day}>
                  <h2>{g.day}</h2>
                  <ul className="feed">
                    {g.items.map(({ e, who: w, cat: c }) => (
                      <li key={`${e.hash ?? ""}:${e.kind}:${e.loanId ?? ""}:${e.time}:${e.actor}`} className={`ev ev-${c}`}>
                        <span className="ev-time mono">{dayTime(e.time).split(", ").at(-1)}</span>
                        <span className="ev-cat">{CATS.find(x => x.key === c)!.label}</span>
                        <span className="ev-what">
                          {label(e)}
                          <span className="ev-who">
                            {e.kind === "default" && e.did ? <>ME ID {e.did}{e.actor && <>, marked by {short(e.actor)}</>}</> : person(e.did, e.actor)}
                            {e.agent && <span className="muted"> · agent {short(e.agent)}</span>}
                          </span>
                        </span>
                        {mode === "real" ? <span className={`who who-${w}`}>{WHO[w]}</span> : <span />}
                        {e.hash && real?.explorerTx(e.hash)
                          ? <a className="ev-tx" href={real.explorerTx(e.hash)!} target="_blank" rel="noreferrer">Tx</a>
                          : <span className="ev-tx" />}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}

          {view === "people" && (people.length === 0 ? <p className="muted empty">Nobody yet.</p> : (
            <div className="history-scroll">
              <table className="history-table">
                <caption className="sr-only">One row per person, most recent first</caption>
                <thead>
                  <tr><th>Who</th><th></th><th className="num">Loans</th><th className="num">On time</th><th className="num">Late</th>
                    <th className="num">Defaults</th><th className="num" title="Loans not yet repaid: open, or defaulted and not cleared">Unpaid</th><th className="num">Lent now</th><th>Last seen</th></tr>
                </thead>
                <tbody>
                  {people.map(p => (
                    <tr key={p.key}>
                      <td>{person(p.did, p.wallet)}</td>
                      <td>{mode === "real" && <span className={`who who-${p.who}`}>{WHO[p.who]}</span>}</td>
                      <td className="num mono">{p.loans}</td>
                      <td className="num mono">{p.ontime}</td>
                      <td className="num mono">{p.late}</td>
                      <td className="num mono">{p.defaults}</td>
                      <td className="num mono">{p.open}</td>
                      <td className="num mono">{p.lent >= 500_000n ? mec(p.lent, 2) : "–"}</td>
                      <td className="mono">{dayTime(p.last)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

          {mode === "real" && <p className="muted small">
            Testers are anyone outside the team. Team: our story wallets, ME IDs and deploy wallets. Test wallet: CHAIN&apos;s
            automated test runs. Times are in your time zone.
          </p>}
        </>
      )}
    </main>
  );
}
