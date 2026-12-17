"use client";
// Get started: the path from nothing to a first stamp on your Passport, each step read live from the chain.
import Link from "next/link";
import { useState } from "react";
import { kycLevelFromName, type Loan, type PoolConfig } from "@credwyn/client";
import { useRead, useSession } from "@/lib/session";
import { durationLabel, mec, relative } from "@/lib/format";
import { feeReserve } from "@/lib/fees";
import { bigEnoughForStep, stepFrom } from "@/lib/ledger";
import { downloadLoanCalendar } from "@/lib/calendar";
import { ConnectButton } from "@/components/common";

const FAUCET = "https://www.mec.me/en-US/faucet";
type State = "done" | "now" | "later";

export default function StartPage() {
  const { address, mode } = useSession();
  const [data, , loading] = useRead(async s => {
    if (!s.address) return null;
    const [meId, balance, config, now] = await Promise.all([
      s.client.meId(s.address), s.client.balance(s.address), s.client.poolConfig(), s.client.now(),
    ]);
    const [passport, loan] = meId
      ? await Promise.all([s.client.passport(meId.did), s.client.loan(meId.did)])
      : [null, null];
    return { meId, balance, config, now, passport, loan };
  }, []);

  const kyc = data?.meId ? kycLevelFromName(data.meId.kycLevel) : 0;
  const minKyc = data?.config.min_kyc_level ?? 2;
  const s1 = !!address;
  const s2 = s1 && !!data?.meId && kyc >= minKyc;
  const s3 = s2 && BigInt(data!.balance) > feeReserve(mode);
  const s4 = s3 && (data!.passport?.loans_taken ?? 0) > 0;
  const s5 = s4 && ((data!.passport?.tier ?? 0) >= 1 || (data!.passport?.repaid_on_time ?? 0) > 0);
  const done = [s1, s2, s3, s4, s5];
  const first = done.indexOf(false);
  const state = (i: number): State => (done[i] ? "done" : i === first ? "now" : "later");
  const count = done.filter(Boolean).length;

  return (
    <main className="screen start" aria-busy={loading}>
      <div className="screen-head">
        <h1>Get started</h1>
        <p className="lede">Five steps from nothing to your first stamp. Your Passport is a credit-builder: small loans,
          repaid on time, build a record that every ME app can read.</p>
      </div>
      <div className="start-progress" role="progressbar" aria-valuemin={0} aria-valuemax={5} aria-valuenow={count} aria-label="Steps done">
        <span style={{ width: `${(count / 5) * 100}%` }} />
      </div>
      <ol className="steps-live">
        <Step n={1} state={state(0)} title="Connect a wallet">
          {s1 ? <p>Connected: <span className="mono">{address!.slice(0, 10)}…{address!.slice(-6)}</span></p>
            : <><p>Keplr works, or create a test wallet right here in the browser. No extension needed.</p><ConnectButton /></>}
        </Step>
        <Step n={2} state={state(1)} title="Get an ME ID with Advanced Verification">
          {s2 ? <p>ME ID <span className="mono">{data!.meId!.did}</span>, KYC level {kyc}.</p>
            : s1 && data && !data.meId ? <p>This wallet has no ME ID yet. Open the <a href={FAUCET}>ME testnet faucet</a>, paste this wallet&apos;s address and get a testnet ME ID.</p>
            : s1 && data ? <p>Your ME ID is at KYC level {kyc}. Borrowing needs level {minKyc}: on the <a href={FAUCET}>faucet</a>, choose <b>Advanced Verification</b> (the face scan alone gives level 1).</p>
            : <p>Your ME ID is who you are on ME Network. Credwyn keeps your record on it, so it follows you to any wallet.</p>}
        </Step>
        <Step n={3} state={state(2)} title="Get a little MEC for fees">
          {s3 ? <p>Balance {mec(data!.balance, 2)}. Enough for the network fees.</p>
            : <p>Each transaction costs a small fee in MEC. Claim free testnet MEC from the <a href={FAUCET}>faucet</a> (2 MEC a day).</p>}
        </Step>
        <Step n={4} state={state(3)} title="Borrow your first loan">
          {s4 ? <p>Done: {data!.passport!.loans_taken} {data!.passport!.loans_taken === 1 ? "loan" : "loans"} on your Passport.</p>
            : <>
                <p>Borrow at least half your limit, so the loan can move your tier: <b>1 MEC for 2 hours</b> at tier 0.</p>
                {state(3) === "now" && <Link className="btn" href="/borrow">Borrow</Link>}
              </>}
        </Step>
        <Step n={5} state={state(4)} title="Repay on time, after the hold">
          {s5 ? <p>Your Passport is at tier {data!.passport!.tier}: your limit is now {mec(data!.config.tier_limits[Math.min(data!.passport!.tier, data!.config.tier_limits.length - 1)], 0)}.</p>
            : data?.loan && data.loan.status === "open"
              ? <OpenLoan loan={data.loan} config={data.config} now={data.now} />
              : <p>Keep the loan at least {durationLabel(data?.config.min_duration_seconds ?? 3600)}, then repay before it&apos;s due. That stamps your Passport on time and moves you up a tier.</p>}
        </Step>
      </ol>
      {s1 && data?.meId && (
        <section className="panel">
          <h2>Your Passport</h2>
          <p className="muted">Anyone can read it, no wallet needed. Share the link to show your record.</p>
          <ShareLink address={address!} />
        </section>
      )}
    </main>
  );
}

function Step({ n, state, title, children }: { n: number; state: State; title: string; children: React.ReactNode }) {
  return (
    <li className={`step-live ${state}`} aria-current={state === "now" ? "step" : undefined}>
      <span className="step-mark" aria-hidden="true">
        {state === "done"
          ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          : n}
      </span>
      <div className="step-body">
        <h2>{title}<span className="sr-only">{state === "done" ? " (done)" : state === "now" ? " (next)" : ""}</span></h2>
        {children}
      </div>
    </li>
  );
}

function OpenLoan({ loan, config, now }: { loan: Loan; config: PoolConfig; now: number }) {
  const from = stepFrom(loan, config);
  const counts = bigEnoughForStep(loan, config);
  return (
    <>
      <p>
        {!counts ? "This loan is under half your limit: repaying it is on time, but your tier stays."
          : now < from ? <>Repay <b>{relative(from, now)}</b> or later, and before it&apos;s due ({relative(loan.due_at, now)}), to move up a tier.</>
          : <>Repay now, before it&apos;s due ({relative(loan.due_at, now)}), to move up a tier.</>}
      </p>
      <div className="cta-row">
        <Link className="btn" href="/borrow">Go to repay</Link>
        <button className="btn secondary" onClick={() => downloadLoanCalendar(loan, config)}>Add reminders to my calendar</button>
      </div>
    </>
  );
}

function ShareLink({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/passport/?address=${address}`;
  return (
    <div className="cta-row">
      <Link className="btn secondary auto" href={`/passport/?address=${address}`}>Open my Passport</Link>
      <button className="btn secondary auto" onClick={() => {
        navigator.clipboard?.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => {});
      }}>{copied ? "Link copied" : "Copy the link"}</button>
    </div>
  );
}
