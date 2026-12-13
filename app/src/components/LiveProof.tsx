"use client";
// Proof from the pool itself: in real mode these are the contract's own numbers on ME Hub; in the demo they come
// from the simulated pool and say so.
import { useRead, useSession } from "@/lib/session";
import { mec } from "@/lib/format";
import { RUN_RECORD } from "@/lib/stories";
import { LenderYield } from "@/components/LenderYield";
import { RealUsers } from "@/components/RealUsers";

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
