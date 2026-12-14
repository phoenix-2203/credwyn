// What Credwyn takes from ME Network, one row per feature, with the on-chain call behind it for technical readers.
import Link from "next/link";
import cfg from "../../../config/credwyn.default.json";

const fee = `${cfg.fee_bps / 100}%`;

const ROWS: { name: string; text: string; call: string }[] = [
  { name: "ME ID",
    text: "Every borrow asks ME Hub who owns the wallet. The record is kept on that ME ID, so a new wallet can't escape a default, and a good record follows the person.",
    call: "metaearth.did.Query/Did" },
  { name: "KYC level 2",
    text: "Only ME IDs with Advanced Verification can borrow, and each ME ID holds one open loan at a time across the Credwyn pools that share its passport.",
    call: "DidInfo.kycLevel = KYC_LEVEL_TWO" },
  { name: "Fixed deposits",
    text: "From tier 1, an ME fixed deposit that stays locked past the due date raises the limit by a quarter of it, up to half the tier limit. Credwyn reads it; it never holds it.",
    call: "metaearth.wstaking fixed deposit query" },
  { name: "MEC",
    text: `Loans, repayments, the ${fee} fee and lenders' shares are all MEC on ME Hub, in one transaction each.`,
    call: "CosmWasm on ME Hub (wasmd)" },
  { name: "Any ME app",
    text: "The passport is public and keyed by ME ID. Our community demo contract reads it and gives a Trusted member badge, seeing counts and tier, never amounts.",
    call: "passport { did } / passport_by_address { address }" },
];

export function OnMe() {
  return (
    <section className="lsec onme" aria-labelledby="onme-title">
      <div className="lsec-head">
        <p className="hx-eyebrow">Built on ME Network</p>
        <h2 id="onme-title">Every claim on this page can be checked on <span className="hx-accent">ME Hub</span>.</h2>
        <p className="lede">Credwyn only works because ME gives each person one verified identity. Here is what it uses, and the call behind each.</p>
      </div>
      <ul className="hx-cards">
        {ROWS.map(r => (
          <li key={r.name}>
            <code>{r.call}</code>
            <h3>{r.name}</h3>
            <p>{r.text}</p>
          </li>
        ))}
      </ul>
      <p className="muted">Every rule has been played on ME&apos;s public testnet: <Link href="/judge">see the passports and the run record</Link>.</p>
    </section>
  );
}
