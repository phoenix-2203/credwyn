"use client";
import { useState } from "react";
import { useRead, useSession } from "@/lib/session";
import { dayTime } from "@/lib/format";

const STEPS = [
  { label: "+1 hour", s: 3_600 },
  { label: "+1 day", s: 86_400 },
  { label: "+7 days", s: 7 * 86_400 },
];

/** Mock-only: move chain time forward and reset the demo. Hidden when running against a real chain. */
export function DemoControls() {
  const { mock, address } = useSession();
  const [open, setOpen] = useState(false);
  const [now] = useRead(s => s.client.now());
  const [deposits] = useRead(s => (s.address ? s.client.fixedDeposits(s.address) : Promise.resolve([])));
  if (!mock) return null;

  return (
    <div className="demo">
      <button className="demo-toggle" aria-expanded={open} aria-controls="demo-panel" onClick={() => setOpen(o => !o)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
        <span className="demo-label">Demo clock</span>
      </button>
      {open && (
        <div id="demo-panel" className="demo-panel" role="region" aria-label="Demo controls">
          <p><strong>Demo clock</strong> {now ? dayTime(now) : "…"}</p>
          <p className="muted">Move time forward to make a loan due, late, or ready to mark as defaulted.</p>
          <div className="demo-row">
            {STEPS.map(x => <button key={x.s} className="btn secondary" onClick={() => mock.advanceTime(x.s)}>{x.label}</button>)}
          </div>
          {address && deposits && deposits.length > 0 && (
            <>
              <p className="muted">Take a savings deposit out early. A loan that named it still gets repaid, but its stamp says the deposit was withdrawn.</p>
              <div className="demo-row">
                {deposits.map(d => (
                  <button key={d.id} className="btn secondary" onClick={() => mock.withdrawFixedDeposit(address, d.id)}>
                    Withdraw deposit #{d.id}
                  </button>
                ))}
              </div>
            </>
          )}
          <button className="btn quiet" onClick={() => { if (confirm("Reset all demo wallets and loans?")) mock.reset(); }}>Reset the demo</button>
        </div>
      )}
    </div>
  );
}
