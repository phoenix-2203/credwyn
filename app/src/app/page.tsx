import Link from "next/link";
import { formatMec } from "@credwyn/client";
import cfg from "../../../config/credwyn.default.json";

// Tier amounts come from the same config file the contracts are deployed with.
const tiers = cfg.tier_limits_umec.map(t => formatMec(t, 2));

// Landing page (P6). Server component: no wallet needed to read it.
export default function Home() {
  return (
    <main className="screen landing">
      <section className="hero" aria-labelledby="hero-title">
        <h1 id="hero-title">Credit that follows your ME ID, not your wallet.</h1>
        <p className="lede">
          Credwyn lends small amounts of MEC. Each loan you repay on time raises your limit, and the record lives
          on your ME ID, so it comes with you to every wallet and every ME app.
        </p>
        <div className="hero-book" aria-hidden="true">
          <div className="hero-cover">
            <span>Credit passport</span>
            <b>Tier {tiers.length - 1}</b>
          </div>
          <ul className="stamps hero-stamps">
            <li className="stamp stamp-ontime" style={{ ["--tilt" as string]: "-5deg" }}><span className="stamp-title">On time</span><span className="stamp-amount">{tiers[0]} MEC</span></li>
            <li className="stamp stamp-ontime" style={{ ["--tilt" as string]: "4deg" }}><span className="stamp-title">On time</span><span className="stamp-amount">{tiers[1]} MEC</span></li>
            <li className="stamp stamp-ontime" style={{ ["--tilt" as string]: "-2deg" }}><span className="stamp-title">On time</span><span className="stamp-amount">{tiers[2]} MEC</span></li>
          </ul>
        </div>
        <div className="cta-row">
          <Link className="btn" href="/judge">Try it as a judge</Link>
          <Link className="btn secondary" href="/passport">Open the app</Link>
        </div>
      </section>

      <section aria-labelledby="how-title" className="how">
        <h2 id="how-title">How your limit grows</h2>
        <ol className="steps">
          <li><b>Start small.</b> Any ME ID with KYC level 2 can borrow up to {tiers[0]} MEC.</li>
          <li><b>Repay on time.</b> Each on-time repayment moves you up a tier: {tiers.slice(1, -1).join(", ")}, then {tiers[tiers.length - 1]} MEC.</li>
          <li><b>Use your savings.</b> A fixed deposit that stays locked past your due date raises your limit. It stays yours.</li>
        </ol>
      </section>

      <section aria-labelledby="why-title" className="panel">
        <h2 id="why-title">Why a new wallet doesn't help a defaulter</h2>
        <p>
          The contracts look up the borrower's ME ID on chain. Each ME ID borrows from one address and holds one loan at a
          time, and an unpaid default blocks it until it's repaid. A fresh wallet has no ME ID, so it can't borrow, and
          another ME ID means another KYC.
        </p>
      </section>

      <section aria-labelledby="apps-title" className="panel">
        <h2 id="apps-title">One record, every ME app</h2>
        <p>
          The passport is public and holds counts only: loans, on time, late, defaults and tier. Any ME app can read it.
          In our demo, a community app gives tier 1+ members a Trusted member badge, without seeing a single amount.
        </p>
      </section>
    </main>
  );
}
