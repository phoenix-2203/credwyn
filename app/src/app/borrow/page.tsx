"use client";
import { useEffect, useMemo, useState } from "react";
import { bps, parseMec, type FixedDeposit, type Loan, type PoolConfig } from "@credwyn/client";
import { useRead, useSession } from "@/lib/session";
import { day, dayTime, durationLabel, mec, relative } from "@/lib/format";
import { messageFor } from "@/lib/messages";
import { ConnectPrompt, Notice, useTx } from "@/components/common";
import { feeReserve } from "@/lib/fees";
import { bigEnoughForStep, stepFrom, tierLimitOf, TIER_CREDIT_MIN_BPS } from "@/lib/ledger";
import { downloadLoanCalendar } from "@/lib/calendar";
import { RepayStamp } from "@/components/PassportBook";
import { AgentBorrowPanel } from "@/components/Agents";

// options outside the pool's min/max duration are hidden (main pool: 1 hour to 30 days)
/** Savings boost rules from interface v1.2.0 (credwyn_types::pool, QUESTIONS.md Q10). */
const BOOST_MIN_TIER = 1;
const BOOST_CAP_BPS = 5_000;

// 2 hours: the shortest main-pool loan that can still move a tier (it must be held 1 hour, and be repaid by the due date)
const DURATIONS = [600, 3_600, 7_200, 7 * 86_400, 14 * 86_400, 30 * 86_400];

export default function BorrowPage() {
  const { address } = useSession();
  const [duration, setDuration] = useState(14 * 86_400);
  const [depositId, setDepositId] = useState<number | null>(null);
  // after a repayment, the passport opens and the loan is stamped in (P39)
  const [stamped, setStamped] = useState<{ did: string; loanId: number; tierBefore: number } | null>(null);

  const [data, , loading] = useRead(async s => {
    if (!s.address) return null;
    const [meId, config, now, balance] = await Promise.all([
      s.client.meId(s.address), s.client.poolConfig(), s.client.now(), s.client.balance(s.address),
    ]);
    const [loan, deposits, limit] = await Promise.all([
      meId ? s.client.loan(meId.did) : Promise.resolve(null),
      s.client.fixedDeposits(s.address),
      s.client.limit(s.address, { fixed_deposit_id: depositId, duration_seconds: duration }),
    ]);
    return { meId, config, now, balance, loan, deposits, limit };
  }, [duration, depositId]);

  if (!address) return <main className="screen"><h1>Borrow</h1><ConnectPrompt what="see how much it can borrow" /></main>;
  if (!data) return <main className="screen" aria-busy="true"><h1>Borrow</h1></main>;

  const { loan, limit, config } = data;
  const active = loan && (loan.status === "open" || loan.status === "defaulted") ? loan : null;

  return (
    <main className="screen" aria-busy={loading}>
      <div>
        <h1>Borrow</h1>
        <p className="lede">Small loans in MEC. Repay on time and your limit grows, on every wallet tied to your ME ID.</p>
      </div>
      <AgentBorrowPanel config={config} balance={data.balance} />
      {stamped && <RepayStamp did={stamped.did} loanId={stamped.loanId} tierBefore={stamped.tierBefore} onClose={() => setStamped(null)} />}
      {active
        ? <ActiveLoan loan={active} now={data.now} balance={data.balance} config={config}
            onRepaid={() => setStamped({ did: active.did, loanId: active.loan_id, tierBefore: limit.tier })} />
        : !limit.eligible
          ? <Notice tone={limit.reason === "NoMeId" || limit.reason === "KycTooLow" ? "warn" : "bad"} title="This wallet can't borrow for itself">
              {messageFor(limit.reason)}
            </Notice>
          : stamped ? null : <>
              <BorrowForm data={data} duration={duration} setDuration={setDuration} depositId={depositId} setDepositId={setDepositId} />
              {config.boost_bps > 0 && limit.tier >= BOOST_MIN_TIER && <SavingsPanel balance={data.balance} />}
            </>}
    </main>
  );
}

function ActiveLoan({ loan, now, balance, config, onRepaid }: { loan: Loan; now: number; balance: string; config: PoolConfig; onRepaid: () => void }) {
  const { client, address, mode } = useSession();
  const { run, pending, toast } = useTx();
  const owed = (BigInt(loan.amount) + BigInt(loan.fee)).toString();
  const reserve = feeReserve(mode);
  const late = loan.status === "open" && now > loan.due_at;
  const defaultable = loan.status === "open" && now > loan.default_at;
  const otherWallet = loan.borrower !== address;
  const short = BigInt(balance) < BigInt(owed) + reserve;

  return (
    <section className={`loan-card${loan.status === "defaulted" ? " defaulted" : late ? " late" : ""}`} aria-labelledby="loan-title">
      <h2 id="loan-title">{loan.status === "defaulted" ? "Unpaid default" : "Your open loan"}</h2>
      {loan.status === "defaulted"
        ? <p>This loan passed its grace period without repayment, so borrowing is locked. Repay it to clear the default; you'll restart at tier 0.</p>
        : <p className="due">{late ? `Late: was due ${relative(loan.due_at, now)}` : `Due ${relative(loan.due_at, now)}`}</p>}
      <dl className="rows">
        <div><dt>Borrowed</dt><dd>{mec(loan.amount)}</dd></div>
        <div><dt>Fee ({config.fee_bps / 100}%)</dt><dd>{mec(loan.fee)}</dd></div>
        <div className="total"><dt>To repay</dt><dd>{mec(owed)}</dd></div>
        <div><dt>Due</dt><dd>{dayTime(loan.due_at)}</dd></div>
        {loan.status === "open" && <div><dt>Grace ends</dt><dd>{dayTime(loan.default_at)}</dd></div>}
      </dl>
      {otherWallet && <Notice>Opened from another wallet with the same ME ID. You can repay it from this one.</Notice>}
      {loan.status === "open" && <Notice>One loan per ME ID: you can't open another until this one is repaid, from this wallet or any other.</Notice>}
      {loan.status === "open" && !late && loan.tier < config.tier_limits.length - 1 && (
        !bigEnoughForStep(loan, config)
          ? <Notice title="This loan won't move your tier">It's under half your tier limit ({mec(bps(tierLimitOf(loan, config), TIER_CREDIT_MIN_BPS), 2)}), so repaying counts as on time but your tier stays.</Notice>
          : now < stepFrom(loan, config)
            ? <Notice title={`Repay ${relative(stepFrom(loan, config), now)} to move up a tier`}>A loan has to be held at least {durationLabel(config.min_duration_seconds)} to count. Repaying sooner is still on time, but your tier stays.</Notice>
            : <Notice tone="good" title="Repay now to move up a tier">Repaid on time, this loan takes you to tier {loan.tier + 1}.</Notice>
      )}
      {late && !defaultable && <Notice tone="warn" title="Repay before the grace period ends">A late repayment keeps your tier. After {dayTime(loan.default_at)} it becomes a default.</Notice>}
      {short && (
        <Notice tone="warn">
          This wallet holds {mec(balance)}. Add MEC to repay {mec(owed)}{reserve > 0n ? `, plus a little for the network fee (keep ${mec(reserve, 2)} spare)` : ""}.
        </Notice>
      )}
      <button className="btn" disabled={pending || short} onClick={async () => { if (await run(() => client.repay(address!), loan.status === "defaulted" ? "Default cleared." : "Repaid.")) onRepaid(); }}>
        Repay {mec(owed)}
      </button>
      {loan.status === "open" && !late && (
        <button className="btn secondary" onClick={() => downloadLoanCalendar(loan, config)}>
          Add reminders to my calendar
        </button>
      )}
      {defaultable && (
        <>
          <Notice tone="bad" title="The grace period is over">
            Anyone can now mark this loan as defaulted. That's how lenders are protected without an admin.
          </Notice>
          <button className="btn danger" disabled={pending} onClick={() => run(() => client.markDefault(address!, loan.did), "Marked as defaulted.")}>
            Mark as defaulted
          </button>
        </>
      )}
      {toast}
    </section>
  );
}

type BorrowData = { config: PoolConfig; now: number; balance: string; deposits: FixedDeposit[]; limit: { total_limit: string; base_limit: string; boost: string; boost_reason?: string | null; tier: number } };

function BorrowForm({ data, duration, setDuration, depositId, setDepositId }: {
  data: BorrowData; duration: number; setDuration: (n: number) => void; depositId: number | null; setDepositId: (n: number | null) => void;
}) {
  const { client, address, mode } = useSession();
  const { run, pending, toast } = useTx();
  const [amountText, setAmountText] = useState("");
  const { config, now, deposits, limit, balance } = data;

  const parsed = useMemo(() => {
    if (!amountText.trim()) return { umec: null, error: null };
    try { return { umec: parseMec(amountText), error: null }; } catch (e) { return { umec: null, error: (e as Error).message }; }
  }, [amountText]);
  const over = parsed.umec !== null && BigInt(parsed.umec) > BigInt(limit.total_limit);
  const fee = parsed.umec ? bps(parsed.umec, config.fee_bps) : 0n;
  const durations = DURATIONS.filter(d => d >= config.min_duration_seconds && d <= config.max_duration_seconds);
  const dueAt = now + duration;
  const selected = deposits.find(d => d.id === depositId);

  // the pool's limits decide which loan lengths exist (the judge pool allows minutes only): keep a valid one picked
  useEffect(() => {
    if (durations.length && !durations.includes(duration)) {
      setDuration(durations.filter(d => d <= 14 * 86_400).pop() ?? durations[0]);
    }
  }, [durations, duration, setDuration]);
  // a deposit that unlocks before the new due date can't boost: drop it rather than send a loan that will fail
  useEffect(() => {
    if (selected && selected.end_time <= dueAt) setDepositId(null);
  }, [selected, dueAt, setDepositId]);

  const boostBlocked = depositId !== null && !!limit.boost_reason;
  const capped = BigInt(limit.total_limit) < BigInt(limit.base_limit) + BigInt(limit.boost);
  const noFee = feeReserve(mode) > 0n && BigInt(balance) < feeReserve(mode);

  const submit = async () => {
    if (!parsed.umec) return;
    const ok = await run(() => client.borrow(address!, { amount: parsed.umec!, duration_seconds: duration, fixed_deposit_id: depositId }), `Borrowed ${mec(parsed.umec!)}.`);
    if (ok) setAmountText("");
  };

  return (
    <form className="panel" onSubmit={e => { e.preventDefault(); submit(); }} noValidate>
      <div className="limit-head">
        <span className="muted">You can borrow up to</span>
        <span className="big">{mec(limit.total_limit, 2)}</span>
        <span className="muted">
          Tier {limit.tier} limit {mec(limit.base_limit, 2)}
          {BigInt(limit.boost) > 0n && `, plus ${mec(limit.boost, 2)} savings boost`}
          {capped && ". Lower for now: that's all the pool has available."}
        </span>
      </div>
      {noFee && (
        <Notice tone="warn" title="Add a little MEC first">
          Sending a transaction costs a small network fee, paid from this wallet. Keep at least {mec(feeReserve(mode), 2)} in it.
        </Notice>
      )}

      <div className="field">
        <label htmlFor="amount">Amount</label>
        <div className="amount">
          <input id="amount" inputMode="decimal" autoComplete="off" placeholder="0" value={amountText}
            onChange={e => setAmountText(e.target.value)} aria-describedby="amount-hint" aria-invalid={!!parsed.error || over} />
          <span>MEC</span>
        </div>
        <span id="amount-hint" className="hint" role={parsed.error || over ? "alert" : undefined}>
          {parsed.error ?? (over ? `That's more than your limit of ${mec(limit.total_limit, 2)}.`
            : parsed.umec && BigInt(parsed.umec) > 0n && limit.tier < config.tier_limits.length - 1
              && BigInt(parsed.umec) * 10_000n < BigInt(limit.base_limit) * BigInt(TIER_CREDIT_MIN_BPS)
              ? `Loans under ${mec(bps(limit.base_limit, TIER_CREDIT_MIN_BPS), 2)} don't move your tier.` : "")}
        </span>
      </div>

      <fieldset className="field" style={{ border: "none", padding: 0, margin: 0 }}>
        <legend>Time to repay</legend>
        <div className="choices">
          {durations.map(d => (
            <label key={d}><input type="radio" name="duration" checked={duration === d} onChange={() => setDuration(d)} />{durationLabel(d)}</label>
          ))}
        </div>
        {duration <= config.min_duration_seconds && (
          <span className="hint">
            Too short to move your tier: a loan has to be held at least {durationLabel(config.min_duration_seconds)}, and
            this one is due by then. Repaying it on time still counts on your record.
          </span>
        )}
      </fieldset>

      {deposits.length > 0 && config.boost_bps > 0 && (
        <fieldset className="field" style={{ border: "none", padding: 0, margin: 0 }}>
          <legend>Savings boost</legend>
          <span className="hint">
            From tier 1, a fixed deposit that stays locked past your due date adds {config.boost_bps / 100}% of it to
            your limit, up to half your tier limit. The deposit stays yours and isn't touched.
          </span>
          {limit.tier < BOOST_MIN_TIER
            ? <Notice title="Unlocks at tier 1">Repay one loan on time and your savings can raise your limit.</Notice>
            : (
          <ul className="deposits">
            <li>
              <label className="deposit-choice">
                <input type="radio" name="deposit" checked={depositId === null} onChange={() => setDepositId(null)} />
                <span>No boost</span>
              </label>
            </li>
            {deposits.map(d => {
              const readable = d.readable !== false;
              const usable = readable && d.end_time > dueAt;
              // the pool caps the boost at half the tier (base) limit (interface v1.2.0, Q10)
              const rawBoost = bps(d.principal, config.boost_bps);
              const cap = bps(limit.base_limit, BOOST_CAP_BPS);
              const shownBoost = rawBoost < cap ? rawBoost : cap;
              return (
                <li key={d.id}>
                  <label className={`deposit-choice${usable ? "" : " unusable"}`}>
                    <input type="radio" name="deposit" checked={depositId === d.id} disabled={!usable} onChange={() => setDepositId(d.id)} />
                    <span>{mec(d.principal, 2)} deposit, +{mec(shownBoost, 2)}</span>
                    <span className="sub">
                      {!readable ? "Opened the older way, which Credwyn can't read on this network. Open one below instead."
                        : usable ? `Unlocks ${day(d.end_time)}` : `Unlocks ${day(d.end_time)}, before this loan is due`}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
            )}
          {limit.boost_reason && limit.boost_reason !== "BoostLocked" && <span className="hint" role="alert">{messageFor(limit.boost_reason)}</span>}
        </fieldset>
      )}

      {parsed.umec && !over && (
        <dl className="rows" aria-live="polite">
          <div><dt>You receive</dt><dd>{mec(parsed.umec)}</dd></div>
          <div><dt>Fee ({config.fee_bps / 100}%)</dt><dd>{mec(fee)}</dd></div>
          <div className="total"><dt>Repay by {dayTime(dueAt)}</dt><dd>{mec(BigInt(parsed.umec) + fee)}</dd></div>
        </dl>
      )}

      <button className="btn" type="submit" disabled={pending || noFee || boostBlocked || !parsed.umec || over || BigInt(parsed.umec) === 0n}>
        {parsed.umec && !over ? `Borrow ${mec(parsed.umec)}` : "Borrow"}
      </button>
      {toast}
    </form>
  );
}

/** Open an ME fixed deposit of the kind the pool can read, so it can raise the limit (issue #30, QUESTIONS.md P10). */
function SavingsPanel({ balance }: { balance: string }) {
  const { client, address, mode } = useSession();
  const { run, pending, toast } = useTx();
  const [terms] = useRead(s => s.client.fixedDepositTerms(), []);
  const [term, setTerm] = useState<number | null>(null);
  const [amountText, setAmountText] = useState("");
  const parsed = useMemo(() => {
    if (!amountText.trim()) return { umec: null, error: null };
    try { return { umec: parseMec(amountText), error: null }; } catch (e) { return { umec: null, error: (e as Error).message }; }
  }, [amountText]);
  const picked = term ?? terms?.[0] ?? null;
  // keep the network fee for this and the loan after it
  const spendable = BigInt(balance) - 2n * feeReserve(mode);
  const over = parsed.umec !== null && BigInt(parsed.umec) > (spendable > 0n ? spendable : 0n);

  if (terms && terms.length === 0) return null;

  const submit = async () => {
    if (!parsed.umec || picked === null) return;
    const ok = await run(() => client.openFixedDeposit(address!, parsed.umec!, picked),
      `Opened a ${mec(parsed.umec!)} fixed deposit for ${picked} ${picked === 1 ? "day" : "days"}.`);
    if (ok) setAmountText("");
  };

  return (
    <form className="panel savings" onSubmit={e => { e.preventDefault(); submit(); }} noValidate>
      <h2>Open a savings deposit</h2>
      <p className="hint">
        ME Hub locks the MEC in your wallet's name for the term and pays its interest. While it stays locked past a
        loan's due date, Credwyn counts it toward your limit. Credwyn never holds it; it's yours when the term ends.
      </p>
      <div className="field">
        <label htmlFor="save-amount">Amount</label>
        <div className="amount">
          <input id="save-amount" inputMode="decimal" autoComplete="off" placeholder="0" value={amountText}
            onChange={e => setAmountText(e.target.value)} aria-describedby="save-hint" aria-invalid={!!parsed.error || over} />
          <span>MEC</span>
        </div>
        <span id="save-hint" className="hint" role={parsed.error || over ? "alert" : undefined}>
          {parsed.error ?? (over ? `Keep ${mec(2n * feeReserve(mode), 2)} for network fees: at most ${mec(spendable > 0n ? spendable : 0n, 2)}.` : "")}
        </span>
      </div>
      {terms && terms.length > 1 && (
        <fieldset className="field" style={{ border: "none", padding: 0, margin: 0 }}>
          <legend>Locked for</legend>
          <div className="choices">
            {terms.map(t => (
              <label key={t}><input type="radio" name="term" checked={picked === t} onChange={() => setTerm(t)} />{t} {t === 1 ? "day" : "days"}</label>
            ))}
          </div>
        </fieldset>
      )}
      {terms && terms.length === 1 && (
        <span className="hint">
          ME Hub offers one term here: {terms[0]} {terms[0] === 1 ? "day" : "days"}. It boosts loans due before it unlocks.
        </span>
      )}
      <button className="btn secondary" type="submit" disabled={pending || picked === null || !parsed.umec || over || BigInt(parsed.umec) === 0n}>
        {parsed.umec && !over && picked !== null ? `Lock ${mec(parsed.umec)} for ${picked} ${picked === 1 ? "day" : "days"}` : "Open deposit"}
      </button>
      {toast}
    </form>
  );
}
