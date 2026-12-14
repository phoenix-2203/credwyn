"use client";
// Agent credit lines (interface v1.4.0). The owner side lives on the Passport page: give an agent wallet a line with a
// cap, see what it can borrow now, revoke it. The agent side lives on the Borrow page: borrow on the owner's ME ID and
// repay. An agent loan is the owner's one open loan: on time raises the owner's tier, a default locks the owner's ME ID.
import { useMemo, useState } from "react";
import { parseMec, type AgentLineInfo, type CredwynClient, type Loan, type PoolConfig } from "@credwyn/client";
import { useRead, useSession } from "@/lib/session";
import { durationLabel, mec } from "@/lib/format";
import { messageFor } from "@/lib/messages";
import { Notice, useTx } from "@/components/common";

// loose on purpose: the chain checks the address; the demo wallets are not real bech32
const looksLikeAddress = (a: string) => /^me1[0-9a-z]{30,90}$/.test(a);
const short = (a: string) => `${a.slice(0, 9)}…${a.slice(-5)}`;
/** Why an agent can't borrow, said about the owner (the checks are on the owner's ME ID). */
const ownerReason = (r: string | null | undefined) =>
  r === "OpenLoanOrDefault" ? "The owner's ME ID already has a loan open or an unpaid default. It can borrow again once that's repaid."
  : r === "KycTooLow" ? "The owner's ME ID is below KYC level 2."
  : r === "DidInactive" ? "The owner's ME ID isn't active."
  : r === "InsufficientLiquidity" ? "The pool has no MEC free to lend right now."
  : messageFor(r);
const MAX_LINES = 5;
const AGENT_CAP_BPS = 5_000n;

/** Owner side: on your own Passport page. */
export function AgentsPanel({ tier, config }: { tier: number; config: PoolConfig }) {
  const { client, address, mock } = useSession();
  const { run, pending, toast } = useTx();
  const [lines, linesError] = useRead(s => (address ? s.client.agentLines({ owner: address }) : Promise.resolve([] as AgentLineInfo[])), [address]);
  const ceiling = BigInt(config.tier_limits[Math.min(tier, config.tier_limits.length - 1)]) * AGENT_CAP_BPS / 10_000n;
  const demoAgent = mock?.identities.find(i => i.key === "bot")?.address;

  const [agent, setAgent] = useState("");
  const [capText, setCapText] = useState("");
  const [ok, setOk] = useState(false);
  const a = agent.trim().toLowerCase();
  const badAgent = a.length > 0 && (!looksLikeAddress(a) || a === address);
  const cap = useMemo(() => { try { return capText.trim() ? parseMec(capText) : null; } catch { return null; } }, [capText]);
  const full = (lines?.length ?? 0) >= MAX_LINES && !lines?.some(l => l.line.agent === a);
  const can = !!address && looksLikeAddress(a) && a !== address && !!cap && BigInt(cap) > 0n && ok && !full;

  // a pool without agent lines (before the v1.4.0 upgrade) refuses the query: show nothing rather than a broken form
  if (linesError) return null;

  const give = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!can) return;
    const existing = lines?.some(l => l.line.agent === a);
    if (await run(() => client.delegate(address!, a, cap!), existing ? `Cap changed for ${short(a)}.` : `Line given to ${short(a)}.`)) {
      setAgent(""); setCapText(""); setOk(false);
    }
  };

  return (
    <section className="panel agents" id="agents" aria-labelledby="agents-title">
      <h2 id="agents-title">Agents</h2>
      <p className="muted">
        Let an AI agent or a bot borrow on your ME ID, for example to pay for a job it does for you. Each loan is at most
        half your tier limit ({mec(ceiling, 2)} now) and goes to the agent&apos;s wallet. <b>Its loans are yours:</b> repaid on
        time, they raise your tier; a default locks your ME ID on every wallet until it&apos;s repaid.
      </p>

      {lines && lines.length > 0 && (
        <ul className="agent-lines" aria-label="Your agent lines">
          {lines.map(l => (
            <li key={l.line.agent}>
              <div>
                <span className="mono-id">{short(l.line.agent)}</span>
                <span className="muted">Cap {mec(l.line.cap, 2)} · {l.eligible ? <>can borrow <b>{mec(l.available, 2)}</b> now</> : messageFor(l.reason)}</span>
              </div>
              <button className="btn secondary auto" disabled={pending}
                onClick={() => run(() => client.revoke(address!, l.line.agent), `Line to ${short(l.line.agent)} revoked.`)}>Revoke</button>
            </li>
          ))}
        </ul>
      )}

      <form className="agent-form" onSubmit={give} noValidate>
        <div className="field">
          <label htmlFor="agent-addr">Agent wallet</label>
          <input id="agent-addr" className="phrase" value={agent} onChange={e => setAgent(e.target.value)} placeholder="me1…"
            autoComplete="off" spellCheck={false} aria-invalid={badAgent} aria-describedby="agent-addr-hint" />
          <span id="agent-addr-hint" className="hint">
            {badAgent ? (a === address ? "That's this wallet. An agent needs its own wallet." : "That isn't an ME address. It starts with me1.")
              : demoAgent && !a ? <>Demo: <button type="button" className="btn quiet" onClick={() => setAgent(demoAgent)}>use Ada&apos;s agent wallet</button></> : "The agent doesn't need an ME ID."}
          </span>
        </div>
        <div className="field">
          <label htmlFor="agent-cap">Cap per loan</label>
          <div className="amount"><input id="agent-cap" inputMode="decimal" autoComplete="off" placeholder="0" value={capText} onChange={e => setCapText(e.target.value)} /><span>MEC</span></div>
          <span className="hint">The contract also caps each loan at half your tier limit, whatever you set here.</span>
        </div>
        <label className="agent-ok"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /> I understand a default by this agent locks my ME ID.</label>
        {full && <Notice tone="warn">An ME ID can have {MAX_LINES} agent lines. Revoke one to add another.</Notice>}
        <button className="btn" type="submit" disabled={pending || !can}>
          {lines?.some(l => l.line.agent === a) ? "Change the cap" : "Give this agent a line"}
        </button>
      </form>
      {toast}
    </section>
  );
}

/** Agent side: on the Borrow page, for a wallet that owners have given lines to. */
export function AgentBorrowPanel({ config, balance }: { config: PoolConfig; balance: string }) {
  const { client, address } = useSession();
  const [data] = useRead(async s => {
    if (!s.address) return [];
    const lines = await s.client.agentLines({ agent: s.address });
    return Promise.all(lines.map(async l => ({ l, loan: await s.client.loan(l.line.did) })));
  }, [address]);
  if (!data || data.length === 0) return null;
  return (
    <>
      {data.map(({ l, loan }) => (
        <AgentLine key={l.line.did} info={l} loan={loan && loan.agent === address && (loan.status === "open" || loan.status === "defaulted") ? loan : null}
          config={config} balance={balance} client={client} me={address!} />
      ))}
    </>
  );
}

const DURATIONS = [3_600, 7_200, 86_400, 7 * 86_400];

function AgentLine({ info, loan, config, balance, client, me }: {
  info: AgentLineInfo; loan: Loan | null; config: PoolConfig; balance: string; client: CredwynClient; me: string;
}) {
  const { run, pending, toast } = useTx();
  const [amountText, setAmountText] = useState("");
  const durations = DURATIONS.filter(d => d >= config.min_duration_seconds && d <= config.max_duration_seconds);
  const [duration, setDuration] = useState(durations.includes(7_200) ? 7_200 : durations[0]);
  const amount = useMemo(() => { try { return amountText.trim() ? parseMec(amountText) : null; } catch { return null; } }, [amountText]);
  const over = amount !== null && BigInt(amount) > BigInt(info.available);
  const owner = info.line.owner;

  if (loan) {
    const owed = (BigInt(loan.amount) + BigInt(loan.fee)).toString();
    const short_ = BigInt(balance) < BigInt(owed);
    return (
      <section className="panel agent-side" aria-label="Agent loan">
        <p className="ed-fig-t">Agent loan · on ME ID {info.line.did}</p>
        <h2>{loan.status === "defaulted" ? "Defaulted: the owner's ME ID is locked" : `Repay ${mec(owed)}`}</h2>
        <p className="muted">Borrowed {mec(loan.amount)} for {short(owner)}. Repaying on time stamps the owner&apos;s passport.</p>
        {short_ && <Notice tone="warn">This wallet holds {mec(balance)}. It needs {mec(owed)} to repay.</Notice>}
        <button className="btn" disabled={pending || short_} onClick={() => run(() => client.agentRepay(me, owner), "Repaid for the owner.")}>Repay {mec(owed)}</button>
        {toast}
      </section>
    );
  }
  return (
    <form className="panel agent-side" onSubmit={e => { e.preventDefault(); if (amount && !over) run(() => client.agentBorrow(me, owner, amount, duration), `Borrowed ${mec(amount)} for the owner.`); }} noValidate>
      <p className="ed-fig-t">Agent line · from ME ID {info.line.did}</p>
      <h2>{info.eligible ? <>Borrow up to {mec(info.available, 2)}</> : "Can't borrow on this line now"}</h2>
      <p className="muted">
        You&apos;re an agent for {short(owner)}. The loan goes on their ME ID and the MEC comes to this wallet. Cap {mec(info.line.cap, 2)};
        the contract allows at most half their tier limit.
      </p>
      {!info.eligible
        ? <Notice tone="warn">{ownerReason(info.reason)}</Notice>
        : <>
            <div className="field">
              <label htmlFor={`agent-amt-${info.line.did}`}>Amount</label>
              <div className="amount"><input id={`agent-amt-${info.line.did}`} inputMode="decimal" autoComplete="off" placeholder="0" value={amountText} onChange={e => setAmountText(e.target.value)} /><span>MEC</span></div>
              {over && <span className="hint" role="alert">At most {mec(info.available, 2)} on this line now.</span>}
            </div>
            <fieldset className="field" style={{ border: "none", padding: 0, margin: 0 }}>
              <legend>Time to repay</legend>
              <div className="choices">
                {durations.map(d => <label key={d}><input type="radio" name={`agent-dur-${info.line.did}`} checked={duration === d} onChange={() => setDuration(d)} />{durationLabel(d)}</label>)}
              </div>
            </fieldset>
            <button className="btn" type="submit" disabled={pending || !amount || over || BigInt(amount) === 0n}>
              {amount && !over ? `Borrow ${mec(amount)} for the owner` : "Borrow for the owner"}
            </button>
          </>}
      {toast}
    </form>
  );
}

