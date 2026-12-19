"use client";
// The landing page's working example: Ada's passport and ledger. Pick how her next loan ends and the passport,
// the ledger and the limit line react, by the same rules the pool contract applies. Nothing is sent anywhere.
import { useState } from "react";
import { DEFAULT_MOCK_CONFIG, bps, type Loan } from "@credwyn/client";
import { ledger, type EntryKind } from "@/lib/ledger";
import { LimitLine } from "./Ledger";
import { Booklet } from "./PassportBook";
import { formatMec } from "@credwyn/client";

const DAY = 86_400;
const T0 = Date.UTC(2026, 9, 3) / 1000; // 3 Oct 2026
const cfg = DEFAULT_MOCK_CONFIG;
const loan = (id: number, tier: number, at: number, status: Loan["status"], onTime: boolean | null, cleared = false): Loan => {
  const amount = cfg.tier_limits[tier];
  return {
    loan_id: id, did: "1000000000101", borrower: "me1ada", amount, fee: bps(amount, cfg.fee_bps).toString(), boost: "0",
    fixed_deposit_id: null, tier, opened_at: at - 14 * DAY, due_at: at, default_at: at + DAY, status, on_time: onTime,
    closed_at: status === "open" ? null : at, cleared_at: cleared ? at : null,
  };
};
const HISTORY: Loan[] = [loan(1, 0, T0, "repaid", true), loan(3, 1, T0 + 32 * DAY, "repaid", true), loan(5, 2, T0 + 60 * DAY, "repaid", false)];
type Pick = Exclude<EntryKind, "open" | "cleared">;
const CHOICES: { id: Pick; label: string; result: string }[] = [
  { id: "ontime", label: "Repaid on time", result: "Tier 3 · limit 10 MEC" },
  { id: "late", label: "Repaid late", result: "Tier holds · limit 7 MEC" },
  { id: "default", label: "Not repaid", result: "ME ID locked on every wallet" },
];
const SAYS: Record<Pick, string> = {
  ontime: "On time: a stamp, tier 3, and the limit steps up to the top, 10 MEC. Her 0.14 MEC fee goes to the lenders.",
  late: "Late but inside the grace period: it's stamped late and her limit holds at 7 MEC.",
  default: "Not repaid: once the grace period ends it's marked defaulted (Credwyn's keeper does it within about 10 minutes on the live testnet; anyone else may too). Her ME ID is locked from every wallet until she repays, then she starts again at tier 0.",
};

export function LimitDemo() {
  const [pick, setPick] = useState<Pick | null>(null);
  const loans = pick
    ? [...HISTORY, loan(7 + CHOICES.findIndex(c => c.id === pick), 2, T0 + 90 * DAY, pick === "default" ? "defaulted" : "repaid", pick === "default" ? null : pick === "ontime")]
    : HISTORY;
  const entries = ledger(loans, cfg);
  const tiers = cfg.tier_limits.map(t => formatMec(t, 0));
  const tier = pick === "ontime" ? 3 : pick === "default" ? 0 : 2;
  const locked = pick === "default";
  const points = entries.filter(e => e.limitAfter !== null).map(e => e.limitAfter!);

  return (
    <div className="try ed-indent">
      <div className="try-book pb pb-page">
        <div className="pb-scene">
          <Booklet holder="Ada (example) · KYC level 2" did="1000000000101" chainLabel="EXAMPLE" tiers={tiers}
            slots={entries.slice(-3)} shown={Math.min(3, entries.length)} tier={tier} locked={locked} open idle
            still={new Set(HISTORY.map(l => l.loan_id))} badgeKey={pick === "ontime" ? "up" : null}
            nextLabel={locked ? "REPAY TO\nREOPEN" : tier < 3 ? `NEXT\n${tiers[tier + 1]} MEC` : "TOP TIER"}
            label={`Ada's example passport: ${locked ? "locked by an unpaid default" : `tier ${tier}, limit ${tiers[tier]} MEC`}`} />
        </div>
      </div>
      <div className="try-side">
        <fieldset className="try-q">
          <legend>Ada borrows 7 MEC again. How does it end?</legend>
          {CHOICES.map(c => (
            <label key={c.id} className={`try-c try-${c.id}`}>
              <input type="radio" name="ada-ending" checked={pick === c.id} onChange={() => setPick(c.id)} />
              <span className="try-l">{c.label}</span>
              <span className="try-r">{c.result}</span>
            </label>
          ))}
        </fieldset>
        <p aria-live="polite" className="try-says">{pick ? SAYS[pick] : "Pick an ending. The passport and the line follow the same rules as the contracts on ME Hub."}</p>
        <figure className="try-fig">
          <p className="ed-fig-t">Ada&apos;s limit, loan by loan</p>
          <LimitLine start={BigInt(cfg.tier_limits[0])} points={points} tiers={cfg.tier_limits} next={pick ? null : BigInt(cfg.tier_limits[3])}
            label={`Limit after each loan: ${points.map(p => formatMec(p, 0)).join(", ")} MEC`} />
        </figure>
        {pick && <button type="button" className="try-reset" onClick={() => setPick(null)}>↻ Start again</button>}
      </div>
    </div>
  );
}
