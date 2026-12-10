"use client";
// The landing page's working example: Ada's passport and ledger. Pick how her next loan ends and the passport,
// the ledger and the limit line react, by the same rules the pool contract applies. Nothing is sent anywhere.
import { useState } from "react";
import { DEFAULT_MOCK_CONFIG, bps, type Loan } from "@credwyn/client";
import { ledger, type EntryKind } from "@/lib/ledger";
import { LedgerPage } from "./Ledger";
import { IndigoPassport } from "./IndigoPassport";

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
const CHOICES: { id: Pick; label: string; cls: string }[] = [
  { id: "ontime", label: "On time", cls: "btn" },
  { id: "late", label: "Late", cls: "btn secondary" },
  { id: "default", label: "Not repaid", cls: "btn danger" },
];
const SAYS: Record<Pick, string> = {
  ontime: "On time: a stamp, tier 3, and the limit steps up to the top, 10 MEC. Her 0.14 MEC fee goes to the lenders.",
  late: "Late but inside the grace period: it's stamped late and her limit holds at 7 MEC.",
  default: "Not repaid: once the grace period ends anyone can mark it defaulted. Her ME ID is locked from every wallet until she repays, then she starts again at tier 0.",
};

export function LimitDemo() {
  const [pick, setPick] = useState<Pick | null>(null);
  const loans = pick
    ? [...HISTORY, loan(7, 2, T0 + 90 * DAY, pick === "default" ? "defaulted" : "repaid", pick === "default" ? null : pick === "ontime")]
    : HISTORY;
  const entries = ledger(loans, cfg);
  const tier = pick === "ontime" ? 3 : 2;
  const locked = pick === "default";
  const fresh = new Set(pick ? [`7:${pick}`] : []);

  return (
    <div className="spread">
      <IndigoPassport did="1000000000101" kyc={2} tier={locked ? 0 : tier} config={cfg} locked={locked} holder="Ada"
        next={!locked && tier < 3 ? cfg.tier_limits[tier + 1] : null} />
      <LedgerPage entries={entries} tiers={cfg.tier_limits} fresh={fresh} title="Ada's ledger"
        next={pick ? null : BigInt(cfg.tier_limits[3])} />
      <div className="spread-side">
        <fieldset className="field" style={{ border: "none", padding: 0, margin: 0 }}>
          <legend>Ada borrows 7 MEC again. How does it end?</legend>
          <div className="spread-choices">
            {CHOICES.map(c => (
              <button key={c.id} type="button" className={`${c.cls} auto`} aria-pressed={pick === c.id} onClick={() => setPick(c.id)}>{c.label}</button>
            ))}
          </div>
        </fieldset>
        <p aria-live="polite" className="spread-says">{pick ? SAYS[pick] : "Pick an ending. The passport, the ledger and the line follow the same rules as the contracts on ME Hub."}</p>
        {pick && <button type="button" className="btn quiet" onClick={() => setPick(null)}>Start again</button>}
      </div>
    </div>
  );
}
