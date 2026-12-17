"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { TxResult } from "@credwyn/client";
import { explain } from "@/lib/messages";
import { useSession } from "@/lib/session";

/** A wallet address in full, with a Copy button (for the faucet, or to send to someone). */
export function CopyAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(address); }
    catch { const r = document.createRange(); const el = document.getElementById(`addr-${address}`); if (el) { r.selectNodeContents(el); getSelection()?.removeAllRanges(); getSelection()?.addRange(r); } }
    setCopied(true); setTimeout(() => setCopied(false), 1800);
  };
  return (
    <span className="copy-addr">
      <span id={`addr-${address}`} className="mono">{address}</span>
      <button className="btn quiet" onClick={copy}>{copied ? "Copied" : "Copy address"}</button>
    </span>
  );
}

/** Opens the wallet sheet from anywhere on the page (AppShell listens). */
export const openWallet = () => window.dispatchEvent(new Event("credwyn:connect"));

export function ConnectButton({ label = "Connect wallet" }: { label?: string }) {
  return <button className="btn" onClick={openWallet}>{label}</button>;
}

export function ConnectPrompt({ what }: { what: string }) {
  const { mode } = useSession();
  return (
    <div className="panel">
      <h2>Connect a wallet</h2>
      <p className="lede">Choose a wallet to {what}.{mode === "real" ? " No extension needed: you can create a test wallet here." : ""}</p>
      <ConnectButton />
    </div>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warn" | "bad" | "good"; title?: string; children?: ReactNode }) {
  return (
    <div className={`notice ${tone === "info" ? "" : tone}`} role={tone === "bad" ? "alert" : undefined}>
      {title && <strong>{title}</strong>}
      {children}
    </div>
  );
}

/** Runs a transaction, tracks pending state, and shows the outcome in a toast. */
export function useTx() {
  const { refresh, real } = useSession();
  const [pending, setPending] = useState(false);
  const [toast, setToast] = useState<{ text: string; bad?: boolean; link?: string | null } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.bad || toast.link ? 8000 : 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const run = useCallback(async (action: () => Promise<TxResult>, done: string): Promise<boolean> => {
    setPending(true);
    try {
      const r = await action();
      setToast({ text: `${done} Transaction ${r.txHash.slice(0, 8)}…`, link: real?.explorerTx(r.txHash) ?? null });
      refresh();
      return true;
    } catch (e) {
      setToast({ text: explain(e), bad: true });
      return false;
    } finally {
      setPending(false);
    }
  }, [refresh, real]);

  const node = toast ? (
    <div className="toast" role="status" aria-live="polite">
      {toast.text}{toast.link && <> <a href={toast.link} target="_blank" rel="noreferrer">View on explorer</a></>}
    </div>
  ) : null;
  return { run, pending, toast: node };
}
