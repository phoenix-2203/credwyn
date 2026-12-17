"use client";
import { useEffect, useRef, useState } from "react";
import { useSession } from "@/lib/session";
import { CopyAddress } from "./common";
import { connectKeplr, forgetTestWallet, keplrAvailable, newTestWallet, savedTestMnemonic, testWalletFrom } from "@/lib/wallets";

/** Choose a wallet. Mock: demo wallets. Real chain: Keplr, or a test wallet kept for this tab. */
export function WalletSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { mode, mock, real, address, connect, connectSigner, disconnect } = useSession();
  const ref = useRef<HTMLDialogElement>(null);
  const [phrase, setPhrase] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
    if (open) { setError(null); setCreated(null); }
  }, [open]);

  const attempt = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <dialog ref={ref} className="sheet" onClose={onClose} aria-labelledby="wallet-title">
      <div className="sheet-head">
        <h2 id="wallet-title">Choose a wallet</h2>
        <button className="btn quiet" onClick={onClose}>Close</button>
      </div>

      {address && (
        <div className="field connected-as">
          <label>Connected wallet</label>
          <span className="hint">{mode === "real" ? "Paste this address on the ME faucet to get MEC and a testnet ME ID." : "A demo wallet."}</span>
          <CopyAddress address={address} />
        </div>
      )}

      {mode === "mock" && (
        <>
          <p className="muted">This is the demo. Each wallet shows a different situation, and nothing touches a real chain.</p>
          <p className="notice">Testing with your own wallet? Use the live app on ME Hub testnet:{" "}
            <a href="https://app.credwyn.104-251-218-80.sslip.io/start/">app.credwyn.104-251-218-80.sslip.io</a></p>
          <ul className="wallet-list">
            {mock?.identities.map(id => (
              <li key={id.key}>
                <button className="wallet-choice" aria-pressed={address === id.address}
                  onClick={() => { connect(id.address); onClose(); }}>
                  <strong>{id.name}</strong>
                  <span>{id.shows}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {mode === "real" && real && (() => {
        const keplr = keplrAvailable();
        const keplrButton = (
          <button className={keplr ? "btn" : "btn secondary"} disabled={busy || !keplr}
            onClick={() => attempt(async () => { await connectSigner(await connectKeplr(real.deployment), "keplr"); onClose(); })}>
            Connect Keplr
          </button>
        );
        const create = (
          <button className={keplr ? "btn secondary" : "btn"} disabled={busy}
            onClick={() => attempt(async () => { const w = await newTestWallet(); await connectSigner(w.signer, "test"); setCreated(w.mnemonic); })}>
            Create a test wallet
          </button>
        );
        return (
          <>
            <p className="muted">Connected to ME Hub {real.deployment.network} ({real.deployment.chain_id}).</p>
            {keplr ? keplrButton : (
              <>
                <p>No wallet extension needed: create a test wallet here, in this browser. Then get MEC and a testnet ME ID
                  for its address on the <a href="https://www.mec.me/en-US/faucet">ME faucet</a>.</p>
                {create}
              </>
            )}
            {created && (
              <div className="notice warn">
                <strong>Write this recovery phrase down</strong>
                It&apos;s the only way back into this test wallet. It needs MEC (and an ME ID to borrow) before it can do anything.
                <p className="phrase-out">{created}</p>

              </div>
            )}

            <div className="field">
              <label htmlFor="test-phrase">{keplr ? "Or use a test wallet" : "Already made one? Paste its recovery phrase"}</label>
              <span className="hint">
                It stays in this tab only and is forgotten when you close it. Use test wallets only, never one that holds real MEC.
              </span>
              <textarea id="test-phrase" className="phrase" rows={3} autoComplete="off" spellCheck={false}
                value={phrase} onChange={e => setPhrase(e.target.value)} />
              <div className="split">
                <button className="btn secondary" disabled={busy || phrase.trim().split(/\s+/).length < 12}
                  onClick={() => attempt(async () => { await connectSigner(await testWalletFrom(phrase), "test"); setPhrase(""); onClose(); })}>
                  Use this wallet
                </button>
                {keplr && create}
              </div>
              {savedTestMnemonic() && !address && (
                <button className="btn quiet" onClick={() => attempt(async () => { await connectSigner(await testWalletFrom(savedTestMnemonic()!), "test"); onClose(); })}>
                  Reconnect this tab&apos;s test wallet
                </button>
              )}
            </div>

            {!keplr && (
              <p className="muted">
                Keplr works too, as a desktop browser extension. ME&apos;s own wallet apps can&apos;t connect here yet: they use a
                different key type, so the same recovery phrase gives a different address here.
              </p>
            )}
          </>
        );
      })()}

      {error && <p className="notice bad" role="alert">{error}</p>}
      {address && <button className="btn secondary" onClick={() => { disconnect(); forgetTestWallet(); onClose(); }}>Disconnect</button>}
    </dialog>
  );
}
