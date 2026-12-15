"use client";
// Agent credit lines (interface v1.4.0). The owner side lives on the Passport page: give an agent wallet a line with a
// cap, see what it can borrow now, revoke it. The agent side lives on the Borrow page: borrow on the owner's ME ID and
// repay. An agent loan is the owner's one open loan: on time raises the owner's tier, a default locks the owner's ME ID.
import { useMemo, useState } from "react";
import { parseMec, type AgentLineInfo, type CredwynClient, type Loan, type PoolConfig } from "@credwyn/client";
import { useRead, useSession } from "@/lib/session";
import { durationLabel, mec } from "@/lib/format";
import { feeReserve } from "@/lib/fees";
import { TIER_CREDIT_MIN_BPS } from "@/lib/ledger";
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

// Owners an agent wallet has borrowed for, kept in this browser: a revoke removes the line, but the agent can still
// repay the open loan (#101), so the agent panel also looks these up. Light per-viewer memory; the chain decides.
const OWNERS_KEY = "credwyn.agent-owners";
type OwnerRef = { owner: string; did: string };
function rememberOwner(agent: string, o: OwnerRef) {
  try {
    const all = JSON.parse(localStorage.getItem(OWNERS_KEY) ?? "{}") as Record<string, OwnerRef[]>;
    const list = (all[agent] ?? []).filter(x => x.did !== o.did);
    all[agent] = [...list, o].slice(-10);
    localStorage.setItem(OWNERS_KEY, JSON.stringify(all));
  } catch { /* storage off: the panel then finds loans through active lines only */ }
}
function rememberedOwners(agent: string): OwnerRef[] {
  try { return (JSON.parse(localStorage.getItem(OWNERS_KEY) ?? "{}") as Record<string, OwnerRef[]>)[agent] ?? []; } catch { return []; }
}
const AGENT_CAP_BPS = 5_000n;

/** Owner side: on your own Passport page. */
export function AgentsPanel({ tier, config }: { tier: number; config: PoolConfig }) {
  const { client, address, mock } = useSession();
  const { run, pending, toast } = useTx();
  const [lines, linesError] = useRead(s => (address ? s.client.agentLines({ owner: address }) : Promise.resolve([] as AgentLineInfo[])), [address]);
  // an open loan an agent took on this ME ID (it stays open, and repayable by the agent, after a revoke)
  const [agentLoan] = useRead(async s => {
    if (!s.address) return null;
    const me = await s.client.meId(s.address);
    const l = me ? await s.client.loan(me.did) : null;
    return l && l.agent && (l.status === "open" || l.status === "defaulted") ? l : null;
  }, [address]);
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

      {agentLoan && !lines?.some(l => l.line.agent === agentLoan.agent) && (
        <Notice tone="warn" title="A revoked agent's loan is still open">
          {short(agentLoan.agent!)} borrowed {mec(agentLoan.amount)} on your ME ID. Revoking stopped new loans, not this one: the
          agent can still repay it, or you can repay it yourself on Borrow.
        </Notice>
      )}
      {lines && lines.length > 0 && (
        <ul className="agent-lines" aria-label="Your agent lines">
          {lines.map(l => (
            <li key={l.line.agent}>
              <div>
                <span className="mono-id">{short(l.line.agent)}</span>
                <span className="muted">Cap {mec(l.line.cap, 2)} · {l.eligible ? <>can borrow <b>{mec(l.available, 2)}</b> now</> : messageFor(l.reason)}</span>
              </div>
              <button className="btn secondary auto" disabled={pending}
                onClick={() => run(() => client.revoke(address!, l.line.agent),
                  agentLoan?.agent === l.line.agent
                    ? `Line to ${short(l.line.agent)} revoked. Its open loan stays: the agent can still repay it, or you can on Borrow.`
                    : `Line to ${short(l.line.agent)} revoked.`)}>Revoke</button>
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
    const withLoans = await Promise.all(lines.map(async l => ({
      l, loan: await s.client.loan(l.line.did), tier: (await s.client.passport(l.line.did)).tier,
    })));
    // revoked lines: an open loan this agent took for a remembered owner is still repayable (#101)
    const extra = await Promise.all(rememberedOwners(s.address).filter(o => !lines.some(l => l.line.did === o.did)).map(async o => {
      const loan = await s.client.loan(o.did);
      if (!loan || loan.agent !== s.address || (loan.status !== "open" && loan.status !== "defaulted")) return null;
      const l: AgentLineInfo = { line: { owner: o.owner, did: o.did, agent: s.address!, cap: "0", created_at: 0 }, eligible: false, reason: "NoAgentLine", available: "0" };
      return { l, loan, tier: 0 };
    }));
    return [...withLoans, ...extra.filter(x => x !== null)];
  }, [address]);
  if (!data || data.length === 0) return null;
  return (
    <>
      {data.map(({ l, loan, tier }) => (
        <AgentLine key={l.line.did} info={l} loan={loan && loan.agent === address && (loan.status === "open" || loan.status === "defaulted") ? loan : null}
          config={config} balance={balance} client={client} me={address!} ownerTier={tier} />
      ))}
    </>
  );
}

const DURATIONS = [3_600, 7_200, 86_400, 7 * 86_400];

function AgentLine({ info, loan, config, balance, client, me, ownerTier }: {
  info: AgentLineInfo; loan: Loan | null; config: PoolConfig; balance: string; client: CredwynClient; me: string; ownerTier: number;
}) {
  const { mode } = useSession();
  const { run, pending, toast } = useTx();
  const [amountText, setAmountText] = useState("");
  const durations = DURATIONS.filter(d => d >= config.min_duration_seconds && d <= config.max_duration_seconds);
  const [duration, setDuration] = useState(durations.includes(7_200) ? 7_200 : durations[0] ?? config.min_duration_seconds);
  const amount = useMemo(() => { try { return amountText.trim() ? parseMec(amountText) : null; } catch { return null; } }, [amountText]);
  const over = amount !== null && BigInt(amount) > BigInt(info.available);
  // the same tier-step rule as a normal loan (TIER_CREDIT_MIN_BPS): at least half the owner's tier limit
  const tierLimit = BigInt(config.tier_limits[Math.min(ownerTier, config.tier_limits.length - 1)]);
  const stepMin = tierLimit * BigInt(TIER_CREDIT_MIN_BPS) / 10_000n;
  const tooSmall = amount !== null && !over && BigInt(amount) > 0n && BigInt(amount) < stepMin && ownerTier < config.tier_limits.length - 1;
  const owner = info.line.owner;

  if (loan) {
    const owed = (BigInt(loan.amount) + BigInt(loan.fee)).toString();
    const need = BigInt(owed) + feeReserve(mode); // the amount owed plus the network fee
    const short_ = BigInt(balance) < need;
    return (
      <section className="panel agent-side" aria-label="Agent loan">
        <p className="ed-fig-t">Agent loan · on ME ID {info.line.did}</p>
        <h2>{loan.status === "defaulted" ? "Defaulted: the owner's ME ID is locked" : `Repay ${mec(owed)}`}</h2>
        <p className="muted">Borrowed {mec(loan.amount)} for {short(owner)}. Repaying on time stamps the owner&apos;s passport.</p>
        {short_ && <Notice tone="warn">This wallet holds {mec(balance)}. It needs {mec(owed)} to repay{feeReserve(mode) > 0n ? `, plus about ${mec(feeReserve(mode), 2)} for the network fee` : ""}.</Notice>}
        <button className="btn" disabled={pending || short_} onClick={() => run(() => client.agentRepay(me, owner), "Repaid for the owner.")}>Repay {mec(owed)}</button>
        {toast}
      </section>
    );
  }
  return (
    <form className="panel agent-side" onSubmit={e => { e.preventDefault(); if (amount && !over) { rememberOwner(me, { owner, did: info.line.did }); run(() => client.agentBorrow(me, owner, amount, duration), `Borrowed ${mec(amount)} for the owner.`); } }} noValidate>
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
              {tooSmall && <span className="hint">Too small to move the owner&apos;s tier: repaid on time, a loan needs at least {mec(stepMin, 2)} to count.</span>}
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

