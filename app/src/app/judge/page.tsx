"use client";
// Judge mode (P6): see every demo passport without connecting, and walk through each rule in a minute.
// On the mock, each step sets up the wallet (and the clock where needed) and opens the right screen.
// With real contracts (P7) the same page lists the seeded testnet ME IDs with explorer links.
import Link from "next/link";
import { ON_CHAIN, RUN_RECORD } from "@/lib/stories";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { parseMec, type DemoIdentity, type MockClient } from "@credwyn/client";
import { useRead, useSession } from "@/lib/session";
import { explain } from "@/lib/messages";

type Step = {
  title: string;
  what: string;
  look: string;
  wallet: string;
  go: string;
  setup?: (m: MockClient, id: (k: string) => DemoIdentity) => Promise<void>;
};

const ensureAdaLoan = async (m: MockClient, id: (k: string) => DemoIdentity) => {
  const loan = await m.loan("1000000000101");
  if (!loan || loan.status === "repaid") await m.borrow(id("ada").address, { amount: parseMec("2"), duration_seconds: 7 * 86_400 });
};

// the agent steps need Ada free of an open loan of her own (an earlier step may have opened one)
const clearAdaLoan = async (m: MockClient, id: (k: string) => DemoIdentity) => {
  const loan = await m.loan("1000000000101");
  if (loan && loan.status === "open") {
    const who = loan.agent ?? id("ada").address;
    m.airdrop(who, (BigInt(loan.amount) + BigInt(loan.fee)).toString());
    if (loan.agent) await m.agentRepay(loan.agent, id("ada").address); else await m.repay(who);
  }
};

const STEPS: Step[] = [
  { title: "A good record", what: "Ada has repaid three loans, two on time.", look: "Her tier, the ladder, and a stamp for every loan.", wallet: "ada", go: "/passport" },
  { title: "Borrow with savings", what: "Ada's 40 MEC fixed deposit raises her limit while it stays locked.", look: "Pick the deposit and watch the limit change. Try the 8 MEC one with a 30-day loan.", wallet: "ada", go: "/borrow" },
  { title: "Give an agent a line", what: "Ada lets her AI agent borrow on her ME ID, capped at half her tier limit.", look: "On her passport, under Agents: use her agent's wallet, set a cap, give the line. Its loans will be hers.", wallet: "ada", go: "/passport#agents", setup: clearAdaLoan },
  {
    title: "The agent borrows for Ada", what: "Ada's agent has no ME ID, only her line. It borrows on her ME ID and the MEC comes to the agent.", look: "Borrow, move the demo clock an hour, repay: Ada's passport gets the stamp and her tier moves.", wallet: "bot", go: "/borrow",
    setup: async (m, id) => {
      await clearAdaLoan(m, id);
      const ada = id("ada").address, bot = id("bot").address;
      if ((await m.agentLines({ owner: ada, agent: bot })).length === 0) await m.delegate(ada, bot, parseMec("3.5"));
    },
  },
  { title: "One loan per ME ID", what: "Ada borrows 2 MEC. Her ME ID now has a loan open.", look: "She can't open a second one until she repays, from this wallet or any other.", wallet: "ada", go: "/borrow", setup: ensureAdaLoan },
  { title: "A new wallet doesn't help", what: "Efe defaulted last month, so she makes a fresh wallet to borrow again.", look: "The new wallet has no ME ID, so it's refused. Another ME ID would need another KYC.", wallet: "efe2", go: "/borrow" },
  {
    title: "Miss the deadline", what: "Time moves past Ada's due date and the one-day grace period.", look: "Anyone can now mark the loan as defaulted. Do it, then open Passport.", wallet: "ada", go: "/borrow",
    setup: async (m, id) => {
      await ensureAdaLoan(m, id);
      const loan = await m.loan("1000000000101");
      const now = await m.now();
      if (loan && loan.status === "open" && now <= loan.default_at) m.advanceTime(loan.default_at - now + 3_600);
    },
  },
  { title: "The way back", what: "Efe has an unpaid default from last month.", look: "Repay it: the default clears and she restarts at tier 0, with the default still on her record.", wallet: "efe", go: "/borrow" },
  { title: "One record, every ME app", what: "A community app reads the passport and gives members at tier 1 or higher, with no unpaid default, a Trusted member badge.", look: "Ada can claim it; Efe can't while her default is open.", wallet: "ada", go: "/passport" },
];

const network = process.env.NEXT_PUBLIC_CREDWYN_NETWORK ?? "devnet";

export default function JudgePage() {
  const { mock, connect } = useSession();
  const router = useRouter();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [people] = useRead(async s => {
    const list = s.mock?.identities ?? [];
    return Promise.all(list.map(async d => {
      const meId = await s.client.meId(d.address);
      const p = meId ? await s.client.passport(meId.did) : null;
      return { d, meId, p };
    }));
  });

  const idOf = (k: string) => mock!.identities.find(i => i.key === k)!;

  const run = async (i: number, step: Step) => {
    if (!mock) return;
    setBusy(i); setError(null);
    try {
      if (step.setup) await step.setup(mock, idOf);
      connect(idOf(step.wallet).address);
      router.push(step.go);
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(null);
    }
  };

  // Real mode: the guided steps need demo wallets and a movable clock, which only the simulated pool has, so
  // judges get the demo build for those. Here they can open the story wallets' passports on chain, and the run record.
  if (!mock) {
    const demo = process.env.NEXT_PUBLIC_CREDWYN_DEMO_URL;
    const onChain = ON_CHAIN[network] ?? [];
    return (
      <main className="screen">
        <h1>Try it as a judge</h1>
        <p className="lede">
          This site runs on a live ME network, so every step needs a wallet with an ME ID and real loan times.
        </p>
        {demo
          ? <p><a className="btn" href={`${demo.replace(/\/$/, "")}/judge/`}>Open the guided demo</a></p>
          : null}
        <p className="muted">
          The guided demo has ready-made wallets and a clock you can move forward, so you can see a loan go from
          borrowed to repaid, late or defaulted in a few minutes. It uses a simulated pool in your browser.
        </p>
        {onChain.length > 0 && (
          <section aria-labelledby="chain-title" style={{ display: "grid", gap: 10 }}>
            <h2 id="chain-title">The same rules on ME Hub {network}</h2>
            <p className="muted">
              These people used the real pool. Open a passport to see it read straight from the chain, no wallet needed.
            </p>
            <ul className="judge-chain">
              {onChain.map(p => (
                <li key={p.address}>
                  <Link href={`/passport/?address=${p.address}`}><strong>{p.name}</strong></Link>
                  <span>{p.story}</span>
                </li>
              ))}
            </ul>
            <p className="muted">
              Every step of a full run (borrow, repay, savings boost, default, refused wallets) with its transaction:{" "}
              <a href={RUN_RECORD}>run record on GitHub</a>.
            </p>
          </section>
        )}
      </main>
    );
  }

  return (
    <main className="screen">
      <div>
        <h1>Try it as a judge</h1>
        <p className="lede">
          No wallet or sign-up needed. Each step below picks the right demo wallet, sets the clock if needed, and opens
          the screen to look at. You can do them in any order.
        </p>
      </div>

      {mock && (
        <ol className="judge-steps">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <h2>{s.title}</h2>
              <p>{s.what}</p>
              <p className="muted">{s.look}</p>
              <button className="btn secondary" disabled={busy !== null} onClick={() => run(i, s)}>
                {busy === i ? "Setting up…" : `Show me as ${idOf(s.wallet).name}`}
              </button>
            </li>
          ))}
        </ol>
      )}
      {error && <p className="notice bad" role="alert">{error}</p>}

      <section aria-labelledby="all-title" style={{ display: "grid", gap: 10 }}>
        <h2 id="all-title">Every demo passport</h2>
        <p className="muted">Passports are public: anyone can read them, by ME ID or by any wallet tied to it.</p>
        <div className="table-wrap">
          <table className="ledger">
            <thead>
              <tr><th scope="col">Wallet</th><th scope="col">ME ID</th><th scope="col">Tier</th><th scope="col">On time</th><th scope="col">Late</th><th scope="col">Defaults</th></tr>
            </thead>
            <tbody>
              {people?.map(({ d, meId, p }) => (
                <tr key={d.key}>
                  <th scope="row">{d.name}</th>
                  {meId && p ? (
                    <>
                      <td className="mono-id">{meId.did}</td>
                      <td>{p.tier}{p.open_default ? " (locked)" : ""}</td>
                      <td>{p.repaid_on_time}</td>
                      <td>{p.repaid_late}</td>
                      <td>{p.defaults}</td>
                    </>
                  ) : <td colSpan={5} className="muted">No ME ID</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {mock && (
        <section className="panel">
          <h2>Start over</h2>
          <p className="muted">Puts every demo wallet, loan and the clock back to the beginning.</p>
          <button className="btn secondary" onClick={() => mock.reset()}>Reset the demo</button>
        </section>
      )}
      <p className="muted">Everything here runs on a simulated pool in your browser. {process.env.NEXT_PUBLIC_CREDWYN_LIVE_URL
        ? <><a href={process.env.NEXT_PUBLIC_CREDWYN_LIVE_URL}>See it on a live ME network</a>. </>
        : null}<Link href="/">What is Credwyn?</Link></p>
    </main>
  );
}
