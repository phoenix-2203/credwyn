"use client";
// Proof from the pool itself: in real mode these are the contract's own numbers on ME Hub; in the demo they come
// from the simulated pool and say so.
import { useRead, useSession } from "@/lib/session";
import { mec } from "@/lib/format";
import { RUN_RECORD } from "@/lib/stories";
import { LenderYield } from "@/components/LenderYield";
import { RealUsers } from "@/components/RealUsers";
import { SectionHead } from "@/components/Editorial";
import { CountUp } from "@/components/Motion";

export function LiveProof() {
  const { mode, real } = useSession();
  const [pool, error] = useRead(s => s.client.pool());
  const where = mode === "mock" ? "the demo pool, simulated in your browser" : `the pool contract on ME Hub ${real?.deployment.network}`;
  return (
    <section className="proof" aria-labelledby="proof-title">
      <div className="proof-head">
        <h2 id="proof-title">The pool right now</h2>
        <p className="muted">Read just now from {where}.</p>
      </div>
      <RealUsers />
      {pool && <LenderYield pool={pool} dark />}
      {error ? <p className="muted">Couldn't read the pool. It refreshes on its own.</p> : (
        <dl className="proof-figures" aria-busy={!pool}>
          <div><dt>In the pool</dt><dd>{pool ? mec(pool.total_value, 2) : "…"}</dd></div>
          <div><dt>Lent out now</dt><dd>{pool ? mec(pool.outstanding, 2) : "…"}</dd></div>
          <div><dt>Loans made</dt><dd>{pool ? pool.loans_made : "…"}</dd></div>
          <div><dt>Fees to lenders</dt><dd>{pool ? mec(pool.fees_earned, 2) : "…"}</dd></div>
        </dl>
      )}
      {mode === "real" && real && (
        <p className="muted proof-addr">
          Pool <span className="mono-id">{real.deployment.pool.address}</span><br />
          Passport <span className="mono-id">{real.deployment.passport.address}</span><br />
          {real.deployment.network === "testnet" && <a href={RUN_RECORD}>Run record: every rule played on the testnet, with its transactions</a>}
        </p>
      )}
    </section>
  );
}

/** The landing page's proof band: what's been checked, the live pool, and the one command that checks it all. */
export function ProofBand({ n, judgeCheck }: { n: number; judgeCheck: string }) {
  const { mode, real } = useSession();
  const [pool, error] = useRead(s => s.client.pool());
  const where = mode === "mock" ? "the demo pool, simulated in your browser" : `the pool contract on ME Hub ${real?.deployment.network}`;
  return (
    <section className="ed-sec ed-proof" aria-labelledby="proof-title">
      <div className="ed-in">
        <SectionHead n={n} label="Proof" id="proof-title" sub="Read-only, no wallet, about ten seconds against ME Hub.">
          Every claim here is <em>one command</em> away from checked.
        </SectionHead>
        <dl className="ed-pstats ed-indent">
          <div><dt>contract tests pass</dt><dd>46</dd></div>
          <div><dt>testnet transactions in the run record</dt><dd>16</dd></div>
          <div><dt>claims re-checked on chain by the judge check</dt><dd>30/30</dd></div>
          <div><dt>loans the pool has made</dt><dd><CountUp value={pool ? pool.loans_made : null} format={x => String(Math.round(x))} /></dd></div>
        </dl>
        <pre className="ed-term ed-indent"><span className="g">$</span> node scripts/seed/judge-check.mjs{"\n"}✓ deployed code hashes match artifacts/checksums.txt{"\n"}✓ every run-record transaction: sender, contract, outcome{"\n"}✓ story passports and the pools&apos; books{"\n"}<span className="g">All 30 checks passed.</span></pre>
        <div className="ed-proof-live ed-indent">
          <RealUsers />
          {pool && <LenderYield pool={pool} dark />}
          {error ? <p className="muted">Couldn&apos;t read the pool. It refreshes on its own.</p> : (
            <dl className="proof-figures" aria-busy={!pool}>
              <div><dt>In the pool</dt><dd>{pool ? mec(pool.total_value, 2) : "…"}</dd></div>
              <div><dt>Lent out now</dt><dd>{pool ? mec(pool.outstanding, 2) : "…"}</dd></div>
              <div><dt>Loans made</dt><dd>{pool ? pool.loans_made : "…"}</dd></div>
              <div><dt>Fees to lenders</dt><dd>{pool ? mec(pool.fees_earned, 2) : "…"}</dd></div>
            </dl>
          )}
          <p className="muted proof-addr">Read just now from {where}.{mode === "real" && real && <><br />Pool <span className="mono-id">{real.deployment.pool.address}</span><br />Passport <span className="mono-id">{real.deployment.passport.address}</span></>}</p>
          <p className="cta-row">
            <a className="btn auto" href={judgeCheck}>How to run the judge check</a>
            {mode === "real" && real?.deployment.network === "testnet" && <a className="btn secondary auto" href={RUN_RECORD}>Run record, with every transaction</a>}
          </p>
        </div>
      </div>
    </section>
  );
}
