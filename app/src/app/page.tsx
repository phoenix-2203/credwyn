import Link from "next/link";
import { formatMec } from "@credwyn/client";
import cfg from "../../../config/credwyn.default.json";
import { LimitDemo } from "@/components/LimitDemo";
import { Guilloche, SectionHead } from "@/components/Editorial";
import { LiveStrip } from "@/components/LiveStrip";
import { AdaLimitFig } from "@/components/AdaLimitFig";
import { ProofBand } from "@/components/LiveProof";
import { durationLabel } from "@/lib/format";
import { PassportBook, BlockRibbon } from "@/components/PassportBook";
import { HeroNums } from "@/components/HeroNums";
import { OnMe } from "@/components/OnMe";
import { Reveal } from "@/components/Motion";

// Tier amounts and the fee come from the same config file the contracts are deployed with.
const tiers = cfg.tier_limits_umec.map(t => formatMec(t, 0));
const fee = `${cfg.fee_bps / 100}%`;
const days = durationLabel; // "1 hour", "1 day", "30 days"

const JUDGE_CHECK = "https://github.com/phoenix-2203/credwyn#what-has-been-verified";

const FAQ: [string, string][] = [
  ["What is an ME ID?", "The verified identity ME Network gives each person, through the ME Pass app. Credwyn needs KYC level 2. Each ME ID has one main wallet address, and the Credwyn contracts look it up on chain every time you borrow."],
  ["What does a loan cost?", `A ${fee} fee on the amount, paid with the repayment, plus the network's small transaction fee. There is no interest that grows over time. The fee goes to the lenders in the pool.`],
  ["Why didn't my tier move?", `A tier step needs a real loan: at least half your tier limit, kept for at least ${days(cfg.min_duration_seconds)} before you repay. Smaller or quicker loans still count as on time, but your tier stays. This stops anyone climbing to the top with tiny loans repaid at once.`],
  ["What if I repay late?", `Within the grace period (${days(cfg.grace_seconds)} on the main pool), a late repayment is stamped late and your tier stays where it is. After it, the loan is marked defaulted: Credwyn's keeper does it within about 10 minutes on the live testnet, and anyone else may too.`],
  ["What happens after a default?", "Your ME ID can't borrow, from any wallet, until you repay. Then the default is marked repaid on your passport and you start again at tier 0. The default stays on your record."],
  ["Is my savings deposit collateral?", "No. From tier 1, a fixed deposit that stays locked past your due date raises your limit by up to half, as a sign of commitment. ME Hub lets you withdraw it early, so Credwyn never touches it; if you do, your passport says so."],
  ["Who can see my passport?", "Anyone: it is public on ME Hub, keyed by your ME ID. It holds counts only (loans, on time, late, defaults, tier). No amounts, no name, no personal data."],
  ["Is this real money?", "Not yet. Credwyn runs on ME's test networks with test MEC, for the HARBOR hackathon."],
];

export default function Home() {
  return (
    <main className="landing ed">
      <LiveStrip />

      <section className="ed-hero" aria-labelledby="hero-title">
        <Guilloche />
        <div className="ed-in ed-hero-grid">
          <div className="ed-hero-copy">
            <p className="ed-kick">Credit passport · on ME Network</p>
            <h1 id="hero-title">Show them you&apos;re <em>good for it.</em></h1>
            <p className="ed-lede">
              Credwyn keeps your credit record on your <b>ME ID</b>, where every ME app can read it. Borrow {tiers[0]} MEC, repay on
              time, and <b>each stamp raises your limit</b>, up to {tiers[tiers.length - 1]} MEC. A new wallet can&apos;t erase it.
            </p>
            <div className="cta-row">
              <Link className="btn auto" href="/start">Get your passport</Link>
              <Link className="btn secondary auto" href="/judge">Try it as a judge</Link>
            </div>
            <p className="ed-trust"><span>Live on ME Hub testnet</span><span>No collateral</span><span>56 contract tests · open source</span></p>
          </div>
          <PassportBook tiers={tiers} />
        </div>
        <div className="ed-in"><HeroNums tiers={tiers} /></div>
        <BlockRibbon />
      </section>

      <section className="ed-sec" aria-labelledby="problem-title">
        <div className="ed-in">
          <SectionHead n={1} label="The problem" id="problem-title"
            sub="On chain, lending mostly starts everyone at zero and asks for collateral. Repay a hundred loans and the next app still can't see it. Default, and a fresh wallet wipes the slate.">
            Good borrowers have <em>no way to prove it</em> on chain.
          </SectionHead>
          <div className="ed-figs">
            <AdaLimitFig />
            <div className="ed-fig ed-fig-dark">
              <p className="ed-fig-t">On Credwyn</p>
              <p className="ed-big">0</p>
              <p>wallets a defaulter can borrow from. The default sits on the ME ID, so every wallet linked to it is refused until it&apos;s repaid.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="ed-sec ed-band" aria-labelledby="diff-title">
        <div className="ed-in">
          <SectionHead n={2} label="The idea" id="diff-title" sub="No hidden number decides what you can borrow. Four public tiers, fixed rules, and a record anyone can read.">
            A passport, <em>not a score.</em>
          </SectionHead>
          <div className="ldiff ed-indent">
            <div><h3>A default follows the person</h3><p>It sits on the ME ID and blocks borrowing from every wallet until it is repaid. A fresh wallet has no ME ID, so it&apos;s refused.</p></div>
            <div><h3>Climbing takes real loans</h3><p>A tier moves only for a loan of at least half your limit, kept for the minimum time. Tiny loans repaid at once don&apos;t count.</p></div>
            <div><h3>Lenders earn, borrowers need no collateral</h3><p>Lenders fund the pool, earn every {fee} fee and withdraw their share at any time. Borrowers lock up nothing.</p></div>
            <div><h3>Any ME app can read it</h3><p>The passport is public on ME Hub. A separate contract already reads it to give a Trusted member badge, seeing counts, never amounts.</p></div>
          </div>
        </div>
      </section>

      <section id="how" className="ed-sec" aria-labelledby="steps-title">
        <div className="ed-in">
          <SectionHead n={3} label="How it works" id="steps-title">A small loan, a stamp, <em>a higher limit.</em></SectionHead>
          <ol className="ed-rows">
            <li><span className="ed-rn">01</span><h3>Borrow {tiers[0]} MEC</h3><p>Any ME ID at KYC level 2. Pick an amount and a time to repay, up to {days(cfg.max_duration_seconds)}. The MEC arrives in the same transaction.</p><code>metaearth.did.Query/Did</code></li>
            <li><span className="ed-rn">02</span><h3>Repay on time</h3><p>The amount plus the {fee} fee, which goes to the lenders. The pool writes an on-time stamp into your passport.</p><code>pool · repay</code></li>
            <li><span className="ed-rn">03</span><h3>Climb a tier</h3><p>{tiers.slice(1).join(", ")} MEC. A loan counts if it&apos;s at least half your limit and kept {days(cfg.min_duration_seconds)} or more. Late keeps your tier; a default locks your ME ID until you repay.</p><code>passport · tier</code></li>
          </ol>
          <Reveal className="hx-climb ed-indent"><ol className="hx-steps" aria-label="Tiers">
            {tiers.map((t, i) => (
              <li key={t} style={{ "--h": `${42 + (58 * i) / (tiers.length - 1)}%`, "--i": i } as React.CSSProperties}>
                <span>{i === 0 ? "Start" : `${i} on time`}</span><b>{t}<small> MEC</small></b>
              </li>
            ))}
          </ol></Reveal>
        </div>
      </section>

      <section className="ed-sec ed-band" aria-labelledby="try-title">
        <div className="ed-in">
          <SectionHead n={4} label="Try it" id="try-title" sub="Ada has repaid three loans, two on time and one late. Pick how her next one ends.">
            Every repayment is stamped. <em>Your limit follows the line.</em>
          </SectionHead>
          <LimitDemo />
        </div>
      </section>

      <OnMe n={5} />

      <section className="ed-sec ed-band" aria-labelledby="who-title">
        <div className="ed-in">
          <SectionHead n={6} label="Who it's for" id="who-title">Built for people <em>starting from nothing.</em></SectionHead>
          <div className="ed-who ed-indent">
            <div><h3>Borrowers</h3><p>Anyone with a verified ME ID and no credit history yet. It works like a credit-builder loan: borrow a little, repay on time, and your Passport shows it, on every wallet linked to your ME ID.</p><Link href="/start">Get started</Link></div>
            <div><h3>Lenders</h3><p>You earn the {fee} fee on every loan. If a loan defaults, the pool writes it off and the borrower&apos;s ME ID is locked until they repay, in Credwyn and in every app that reads the Passport. New borrowers start at {tiers[0]} MEC, so a stranger can&apos;t cost much.</p><Link href="/lend">Lend</Link></div>
            <div><h3>ME apps</h3><p>Check someone&apos;s Passport with one query before you trust them: a marketplace, a savings circle, a shop selling on credit. Our demo community app already does, giving a Trusted member badge without seeing a single amount.</p><Link href="/passport">See a passport</Link></div>
          </div>
        </div>
      </section>

      <section className="ed-sec" aria-labelledby="cmp-title">
        <div className="ed-in">
          <SectionHead n={7} label="Compared" id="cmp-title">Why the record lives <em>on your ME ID.</em></SectionHead>
          <div className="table-wrap ed-indent">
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
        </div>
      </section>

      <ProofBand n={8} judgeCheck={JUDGE_CHECK} />

      <section className="ed-sec" aria-labelledby="faq-title">
        <div className="ed-in">
          <SectionHead n={9} label="Questions" id="faq-title">Good to <em>know.</em></SectionHead>
          <div className="faq ed-indent">
            {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </div>
        </div>
      </section>

      <section className="ed-close" aria-labelledby="close-title">
        <div className="ed-in">
          <h2 id="close-title">Start your passport with <em>{tiers[0]} MEC.</em></h2>
          <p>Judges: the guided demo walks through every rule in a few minutes, with ready-made wallets and a clock you can move.</p>
          <div className="cta-row">
            <Link className="btn auto" href="/start">Get started</Link>
            <Link className="btn secondary auto" href="/judge">Try it as a judge</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
