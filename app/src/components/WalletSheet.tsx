"use client";
import { useEffect, useRef } from "react";
import { useSession } from "@/lib/session";

/** Choose a wallet. On the mock these are demo wallets; on chain this becomes Keplr / ME wallet connect (P7). */
export function WalletSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { mock, address, connect, disconnect } = useSession();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} className="sheet" onClose={onClose} aria-labelledby="wallet-title">
      <div className="sheet-head">
        <h2 id="wallet-title">Choose a wallet</h2>
        <button className="btn quiet" onClick={onClose}>Close</button>
      </div>
      {mock && (
        <p className="muted">This is the demo. Each wallet shows a different situation, and nothing touches a real chain.</p>
      )}
      <ul className="wallet-list">
        {mock?.identities.map(id => (
          <li key={id.key}>
            <button
              className="wallet-choice"
              aria-pressed={address === id.address}
              onClick={() => { connect(id.address); onClose(); }}
            >
              <strong>{id.name}</strong>
              <span>{id.shows}</span>
            </button>
          </li>
        ))}
      </ul>
      {address && <button className="btn secondary" onClick={() => { disconnect(); onClose(); }}>Disconnect</button>}
    </dialog>
  );
}
