import Link from "next/link";
import { formatMec } from "@credwyn/client";
import cfg from "../../../config/credwyn.default.json";
import { LimitDemo } from "@/components/LimitDemo";
import { durationLabel } from "@/lib/format";
import { LiveProof } from "@/components/LiveProof";
import { HeroPassport } from "@/components/HeroPassport";
import { OnMe } from "@/components/OnMe";
import { NetworkChip } from "@/components/NetworkChip";

// Tier amounts and the fee come from the same config file the contracts are deployed with.
const tiers = cfg.tier_limits_umec.map(t => formatMec(t, 0));
const fee = `${cfg.fee_bps / 100}%`;
const days = durationLabel; // "1 hour", "1 day", "30 days"

const FAQ: [string, string][] = [
  ["What is an ME ID?", "The verified identity ME Network gives each person, through the ME Pass app. Credwyn needs KYC level 2. Each ME ID has one main wallet address, and the Credwyn contracts look it up on chain every time you borrow."],
  ["What does a loan cost?", `A ${fee} fee on the amount, paid with the repayment, plus the network's small transaction fee. There is no interest that grows over time. The fee goes to the lenders in the pool.`],
  ["Why didn't my tier move?", `A tier step needs a real loan: at least half your tier limit, kept for at least ${days(cfg.min_duration_seconds)} before you repay. Smaller or quicker loans still count as on time, but your tier stays. This stops anyone climbing to the top with tiny loans repaid at once.`],
  ["What if I repay late?", `Within the grace period (${days(cfg.grace_seconds)} on the main pool), a late repayment is stamped late and your tier stays where it is. After it, anyone can mark the loan defaulted.`],
  ["What happens after a default?", "Your ME ID can't borrow, from any wallet, until you repay. Then the default is marked repaid on your passport and you start again at tier 0. The default stays on your record."],
  ["Is my savings deposit collateral?", "No. From tier 1, a fixed deposit that stays locked past your due date raises your limit by up to half, as a sign of commitment. ME Hub lets you withdraw it early, so Credwyn never touches it; if you do, your passport says so."],
  ["Who can see my passport?", "Anyone: it is public on ME Hub, keyed by your ME ID. It holds counts only (loans, on time, late, defaults, tier). No amounts, no name, no personal data."],
  ["Is this real money?", "Not yet. Credwyn runs on ME's test networks with test MEC, for the HARBOR hackathon."],
];

export default function Home() {
  return (
    <main className="landing">
      <section className="lhero" aria-labelledby="hero-title">
        <div className="lhero-copy">
          <NetworkChip />
          <h1 id="hero-title">Show them you&apos;re good for it.</h1>
          <p className="lede">
            Credwyn is a credit record on your ME ID that any ME app can read. You build it the way people build credit
            everywhere: a small loan, repaid on time. Start at {tiers[0]} MEC, and each on-time repayment raises your limit,
            up to {tiers[tiers.length - 1]} MEC.
          </p>
          <div className="cta-row">
            <Link className="btn auto" href="/start">Get started</Link>
            <Link className="btn secondary auto" href="/judge">Try it as a judge</Link>
          </div>
        </div>
        <HeroPassport tiers={tiers} />
      </section>

      <section className="lsec" aria-labelledby="diff-title">
        <div className="lsec-head">
          <h2 id="diff-title">A passport, not a score.</h2>
          <p className="lede">No hidden number decides what you can borrow. Four public tiers, fixed rules, and a record anyone can read.</p>
        </div>
        <div className="ldiff">
          <div><h3>A default follows the person</h3><p>It sits on the ME ID and blocks borrowing from every wallet until it is repaid. A fresh wallet has no ME ID, so it&apos;s refused.</p></div>
          <div><h3>Climbing takes real loans</h3><p>A tier moves only for a loan of at least half your limit, kept for the minimum time. Tiny loans repaid at once don&apos;t count.</p></div>
          <div><h3>Lenders earn, borrowers need no collateral</h3><p>Lenders fund the pool, earn every {fee} fee and withdraw their share at any time. Borrowers lock up nothing.</p></div>
          <div><h3>Any ME app can read it</h3><p>The passport is public on ME Hub. A separate contract already reads it to give a Trusted member badge, seeing counts, never amounts.</p></div>
        </div>
      </section>

      <OnMe />

      <section id="how" className="lsec" aria-labelledby="how-title">
        <div className="lsec-head">
          <h2 id="how-title">Every repayment is stamped. Your limit follows the line.</h2>
          <p className="lede">Try it with Ada. She has repaid three loans, two on time and one late.</p>
        </div>
        <LimitDemo />
      </section>

      <section className="lsec" aria-labelledby="steps-title">
        <h2 id="steps-title">How it works</h2>
        <ol className="lsteps">
          <li><h3>Borrow {tiers[0]} MEC</h3><p>Connect a wallet with an ME ID at KYC level 2. Pick an amount and a time to repay, up to {days(cfg.max_duration_seconds)}. The MEC arrives in the same transaction.</p></li>
          <li><h3>Repay on time</h3><p>Pay back the amount plus the {fee} fee before the due date. The pool writes an on-time stamp into your passport.</p></li>
          <li><h3>Borrow more next time</h3><p>Each on-time stamp moves you up a tier: {tiers.slice(1).join(", ")} MEC. To count, a loan must be at least half your limit and kept for {days(cfg.min_duration_seconds)} or more. A late stamp keeps your tier. A default locks your ME ID until you repay.</p></li>
        </ol>
      </section>

      <section className="lsec" aria-labelledby="who-title">
        <h2 id="who-title">Who it&apos;s for</h2>
        <div className="lwho">
          <div><h3>Borrowers</h3><p>Anyone with a verified ME ID and no credit history yet. It works like a credit-builder loan: borrow a little, repay on time, and your Passport shows it, on every wallet linked to your ME ID.</p><Link href="/start">Get started</Link></div>
          <div><h3>Lenders</h3><p>You earn the {fee} fee on every loan. If a loan defaults, the pool writes it off and the borrower&apos;s ME ID is locked until they repay, in Credwyn and in every app that reads the Passport. New borrowers start at {tiers[0]} MEC, so a stranger can&apos;t cost much.</p><Link href="/lend">Lend</Link></div>
          <div><h3>ME apps</h3><p>Check someone&apos;s Passport with one query before you trust them: a marketplace, a savings circle, a shop selling on credit. Our demo community app already does, giving a Trusted member badge without seeing a single amount.</p><Link href="/passport">See a passport</Link></div>
        </div>
      </section>

      <LiveProof />

      <section className="lsec" aria-labelledby="cmp-title">
        <h2 id="cmp-title">Why the record lives on your ME ID</h2>
        <div className="table-wrap">
          <table className="ledger cmp">
            <thead><tr><th scope="col"></th><th scope="col">Credwyn</th><th scope="col">Collateral lending</th><th scope="col">A score tied to a wallet</th></tr></thead>
            <tbody>
              <tr><th scope="row">Borrow without locking up assets first</th><td>Yes</td><td>No: you post more than you borrow</td><td>Depends on the lender</td></tr>
              <tr><th scope="row">Your good record follows you to a new wallet</th><td>Yes, it&apos;s on your ME ID</td><td>No record kept</td><td>No, it stays with the old wallet</td></tr>
              <tr><th scope="row">A defaulter can start fresh with a new wallet</th><td>No: no ME ID, no loan</td><td>Not relevant: the collateral covers it</td><td>Yes</td></tr>
              <tr><th scope="row">Other apps can check your record</th><td>Yes, one on-chain query</td><td>No</td><td>Sometimes</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="lsec" aria-labelledby="faq-title">
        <h2 id="faq-title">Questions</h2>
        <div className="faq">
          {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      </section>

      <section className="lclose on-indigo" aria-labelledby="close-title">
        <h2 id="close-title">Start your passport with {tiers[0]} MEC.</h2>
        <p>Judges: the guided demo walks through every rule in a few minutes, with ready-made wallets and a clock you can move.</p>
        <div className="cta-row">
          <Link className="btn palm auto" href="/judge">Try it as a judge</Link>
          <Link className="btn secondary auto lclose-2" href="/borrow">Borrow</Link>
        </div>
      </section>
    </main>
  );
}
