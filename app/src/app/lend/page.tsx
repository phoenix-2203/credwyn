"use client";
import { useMemo, useState } from "react";
import { LenderYield } from "@/components/LenderYield";
import { formatMec, parseMec } from "@credwyn/client";
import { useRead, useSession } from "@/lib/session";
import { mec, relative } from "@/lib/format";
import { ConnectPrompt, Notice, useTx } from "@/components/common";
import { feeReserve, spendable } from "@/lib/fees";

export default function LendPage() {
  const { address, client, mode: chainMode } = useSession();
  const { run, pending, toast } = useTx();
  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [text, setText] = useState("");
  // "Withdraw all" sends exactly the shares held, so no dust is left behind by rounding
  const [all, setAll] = useState(false);

  const [data] = useRead(async s => {
    const pool = await s.client.pool();
    if (!s.address) return { pool, me: null, balance: "0", mine: null };
    const [me, balance, mine] = await Promise.all([
      s.client.lender(s.address), s.client.balance(s.address),
      // This lender's own deposits and withdrawals, from the pool's events. Optional: the page works without it.
      s.client.activity().then(a => a.filter(e => e.actor === s.address && (e.kind === "deposit" || e.kind === "withdraw"))).catch(() => null),
    ]);
    return { pool, me, balance, mine };
  });

  const parsed = useMemo(() => {
    if (!text.trim()) return { umec: null, error: null };
    try { return { umec: parseMec(text), error: null }; } catch (e) { return { umec: null, error: (e as Error).message }; }
  }, [text]);

  if (!data) return <main className="screen" aria-busy="true"><h1>Lend</h1></main>;
  const { pool, me, balance, mine } = data;
  // Earned so far = what the share is worth now + what was taken out - what was put in.
  const sum = (k: "deposit" | "withdraw") => (mine ?? []).filter(e => e.kind === k).reduce((t, e) => t + BigInt(e.amount ?? "0"), 0n);
  const putIn = sum("deposit"), takenOut = sum("withdraw");
  const raw = BigInt(me?.value ?? "0") + takenOut - putIn;
  const earned = raw > -100n && raw < 100n ? 0n : raw; // share rounding leaves a few umec either way

  // withdraw is in shares; convert the MEC amount at the current share value (rounded down)
  const totalValue = BigInt(pool.total_value), totalShares = BigInt(pool.total_shares);
  const sharesFor = (umec: string) => (totalValue === 0n ? 0n : BigInt(umec) * totalShares / totalValue);
  const cap = mode === "deposit" ? spendable(balance, chainMode) : BigInt(me?.value ?? "0");
  const over = parsed.umec !== null && BigInt(parsed.umec) > cap;
  const ready = parsed.umec !== null && BigInt(parsed.umec) > 0n && !over;

  const submit = async () => {
    if (!address || !parsed.umec) return;
    const ok = mode === "deposit"
      ? await run(() => client.deposit(address, parsed.umec!), `Deposited ${mec(parsed.umec!)}.`)
      : await run(() => client.withdraw(address, all && me ? me.shares : sharesFor(parsed.umec!).toString()), `Withdrew ${mec(parsed.umec!)}.`);
    if (ok) { setText(""); setAll(false); }
  };

  return (
    <main className="screen">
      <div>
        <h1>Lend</h1>
        <p className="lede">
          Put MEC in the pool and earn the fee every borrower pays. Limits start small and grow only with on-time repayment,
          and one ME ID can hold one loan, so a defaulter can't come back with a new wallet.
        </p>
      </div>

      <section className="panel" aria-labelledby="pool-title">
        <h2 id="pool-title">The pool</h2>
        <LenderYield pool={pool} />
        <dl className="pool-figures">
          <div><dt>Total value</dt><dd>{mec(pool.total_value, 2)}</dd></div>
          <div><dt>Available now</dt><dd>{mec(pool.liquidity, 2)}</dd></div>
          <div><dt>Lent out</dt><dd>{mec(pool.outstanding, 2)}</dd></div>
          <div><dt>Fees earned</dt><dd>{mec(pool.fees_earned, 2)}</dd></div>
          <div><dt>Loans made</dt><dd>{pool.loans_made}</dd></div>
          <div><dt>Written off</dt><dd>{mec(pool.defaulted_principal, 2)}</dd></div>
        </dl>
        <p className="muted">
          {pool.open_loans} open {pool.open_loans === 1 ? "loan" : "loans"}, {pool.open_defaults} unpaid {pool.open_defaults === 1 ? "default" : "defaults"}.
          Unpaid defaults are written off. If the borrower repays later, the money comes back to the pool and is shared by
          whoever is lending at that moment, not only those who were lending when the loan defaulted.
        </p>
      </section>

      <OverdueLoans />

      {!address ? <ConnectPrompt what="lend from it" /> : (
        <section className="panel" aria-labelledby="mine-title">
          <h2 id="mine-title">Your share</h2>
          <dl className="rows">
            <div><dt>Worth now</dt><dd>{mec(me?.value ?? "0")}</dd></div>
            {mine && putIn > 0n && <>
              <div><dt>You put in</dt><dd>{mec(putIn)}</dd></div>
              {takenOut > 0n && <div><dt>You took out</dt><dd>{mec(takenOut)}</dd></div>}
              <div className="earned"><dt>Earned so far</dt>
                {earned > -10_000n && earned < 10_000n /* under 0.0001 MEC: shown as nothing yet */
                  ? <dd>0 MEC <span className="muted">(nothing yet)</span></dd>
                  : <dd className={earned < 0n ? "neg" : "pos"}>{earned < 0n ? "−" : "+"}{mec(earned < 0n ? -earned : earned, 4)}
                    <span className="muted"> ({(Number(earned * 10000n / putIn) / 100).toFixed(2)}%)</span></dd>}</div>
            </>}
            <div><dt>In this wallet</dt><dd>{mec(balance)}</dd></div>
          </dl>
          {mine && putIn > 0n && (
            <p className="muted small-print">
              Earned so far is what your share is worth now, plus what you took out, minus what you put in. It comes from
              borrowers&apos; fees; a loan written off lowers it until the borrower repays.
            </p>
          )}
          <div className="split" role="group" aria-label="Deposit or withdraw">
            {(["deposit", "withdraw"] as const).map(m => (
              <button key={m} type="button" aria-pressed={mode === m} className={`btn${mode === m ? "" : " secondary"}`}
                onClick={() => { setMode(m); setText(""); setAll(false); }}>
                {m === "deposit" ? "Deposit" : "Withdraw"}
              </button>
            ))}
          </div>
          <form className="field" onSubmit={e => { e.preventDefault(); submit(); }} noValidate>
            <label htmlFor="lend-amount">{mode === "deposit" ? "Amount to deposit" : "Amount to withdraw"}</label>
            <div className="amount">
              <input id="lend-amount" inputMode="decimal" autoComplete="off" placeholder="0" value={text}
                onChange={e => { setText(e.target.value); setAll(false); }} aria-invalid={!!parsed.error || over} aria-describedby="lend-hint" />
              <span>MEC</span>
            </div>
            <span id="lend-hint" className="hint" role={parsed.error || over ? "alert" : undefined}>
              {parsed.error ?? (over ? (mode === "deposit"
                ? `This wallet holds ${mec(balance)}${feeReserve(chainMode) > 0n ? `; keep ${mec(feeReserve(chainMode), 2)} for the network fee` : ""}.`
                : `Your share is worth ${mec(me?.value ?? "0")}.`) : "")}
            </span>
            {mode === "withdraw" && BigInt(me?.value ?? "0") > 0n && (
              <button type="button" className="btn quiet" onClick={() => { setText(formatMec(me!.value, 8)); setAll(true); }}>Withdraw all</button>
            )}
            {mode === "withdraw" && ready && BigInt(parsed.umec!) > BigInt(pool.liquidity) && (
              <Notice tone="warn">Only {mec(pool.liquidity)} is available right now; the rest is lent out.</Notice>
            )}
            <button className="btn" type="submit" disabled={pending || !ready}>
              {ready ? `${mode === "deposit" ? "Deposit" : "Withdraw"} ${mec(parsed.umec!)}` : mode === "deposit" ? "Deposit" : "Withdraw"}
            </button>
          </form>
        </section>
      )}
      {toast}
    </main>
  );
}

/** Loans past their grace period. Anyone can mark them defaulted, which is how lenders are protected (Q06). */
function OverdueLoans() {
  const { client, address } = useSession();
  const { run, pending, toast } = useTx();
  const [data] = useRead(async s => ({ loans: await s.client.overdueLoans(), now: await s.client.now() }));
  if (!data) return null;
  return (
    <section className="panel" aria-labelledby="overdue-title">
      <h2 id="overdue-title">Overdue loans</h2>
      {data.loans.length === 0
        ? <p className="muted">None right now. When a loan passes its grace period without repayment, it shows up here. Credwyn's keeper marks it as defaulted within about 10 minutes on the live testnet, and anyone else may too.</p>
        : (
          <>
            <p className="muted">These passed their grace period. Marking one locks the borrower's ME ID until they repay, and writes the loss off.</p>
            <ul className="overdue">
              {data.loans.map(l => (
                <li key={l.loan_id}>
                  <div>
                    <strong>{mec(l.amount, 2)}</strong> <span className="muted">ME ID <span className="mono-id">{l.did}</span></span>
                    <span className="muted">Grace ended {relative(l.default_at, data.now)}</span>
                  </div>
                  <button className="btn danger" disabled={pending || !address}
                    onClick={() => run(() => client.markDefault(address!, l.did), "Marked as defaulted.")}>
                    Mark as defaulted
                  </button>
                </li>
              ))}
            </ul>
            {!address && <p className="muted">Connect any wallet to mark a loan.</p>}
          </>
        )}
      {toast}
    </section>
  );
}
