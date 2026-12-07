"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { TxResult } from "@credwyn/client";
import { explain } from "@/lib/messages";

export function ConnectPrompt({ what }: { what: string }) {
  return (
    <div className="panel">
      <h2>Connect a wallet</h2>
      <p className="lede">Use the button at the top to choose a wallet and {what}.</p>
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
  const [pending, setPending] = useState(false);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.bad ? 7000 : 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const run = useCallback(async (action: () => Promise<TxResult>, done: string): Promise<boolean> => {
    setPending(true);
    try {
      const r = await action();
      setToast({ text: `${done} Transaction ${r.txHash.slice(0, 8)}…` });
      return true;
    } catch (e) {
      setToast({ text: explain(e), bad: true });
      return false;
    } finally {
      setPending(false);
    }
  }, []);

  const node = toast ? <div className="toast" role="status" aria-live="polite">{toast.text}</div> : null;
  return { run, pending, toast: node };
}
