"use client";
// One CredwynClient for the whole app, the connected wallet, and a version number that bumps on every change so
// screens re-read.
//   NEXT_PUBLIC_CREDWYN_CLIENT=mock (default): MockClient, demo wallets, persisted in this browser.
//   NEXT_PUBLIC_CREDWYN_CLIENT=real: RealClient on NEXT_PUBLIC_CREDWYN_NETWORK (devnet | testnet), reading
//   deployments/<network>.json; wallets are Keplr or a test wallet (recovery phrase kept for this tab only).
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import {
  MockClient, RealClient, DEMO_IDENTITIES,
  type CredwynClient, type DemoIdentity, type Deployment, type MockState,
} from "@credwyn/client";
import type { OfflineSigner } from "@cosmjs/proto-signing";

const STORE_KEY = "credwyn.mock.v1";
const WALLET_KEY = "credwyn.wallet";
const MODE = process.env.NEXT_PUBLIC_CREDWYN_CLIENT === "real" ? "real" : "mock";
const NETWORK = process.env.NEXT_PUBLIC_CREDWYN_NETWORK ?? "devnet";
const REFRESH_MS = 15_000;

export type WalletKind = "demo" | "keplr" | "test";

interface Session {
  mode: "mock" | "real";
  client: CredwynClient;
  mock: MockClient | null;
  real: RealClient | null;
  address: string | null;
  walletKind: WalletKind | null;
  identity: DemoIdentity | null;
  /** Mock: switch to a demo wallet by address. */
  connect: (address: string) => void;
  /** Real: attach a signer (Keplr or test wallet). */
  connectSigner: (signer: OfflineSigner, kind: WalletKind) => Promise<void>;
  disconnect: () => void;
  /** Re-read everything (after a transaction). */
  refresh: () => void;
  /** Bumps after every transaction, time change or periodic refresh; use it as an effect dependency. */
  version: number;
  error: string | null;
}

const Ctx = createContext<Session | null>(null);

function load<T>(key: string): T | null {
  try { const v = window.localStorage.getItem(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
}
function save(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable: keep going in memory */ }
}

async function loadDeployment(network: string): Promise<Deployment> {
  try {
    return (await import(`../../../deployments/${network}.json`)).default as Deployment;
  } catch {
    throw new Error(`No deployment found for "${network}" (deployments/${network}.json).`);
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ client: CredwynClient; mock: MockClient | null; real: RealClient | null; address: string | null; walletKind: WalletKind | null } | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(() => setVersion(v => v + 1), []);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    let live = true;
    if (MODE === "mock") {
      const saved = load<{ startTime: number; state: MockState }>(STORE_KEY);
      const client = saved ? new MockClient({ startTime: saved.startTime, state: saved.state }) : new MockClient();
      const startTime = saved?.startTime ?? Math.floor(Date.now() / 1000);
      const persist = () => save(STORE_KEY, { startTime, state: client.snapshot() });
      if (!saved) persist();
      unsub = client.subscribe(() => { persist(); setVersion(v => v + 1); });
      setState({ client, mock: client, real: null, address: load<string>(WALLET_KEY), walletKind: "demo" });
    } else {
      loadDeployment(NETWORK)
        .then(dep => RealClient.connect(dep))
        .then(real => { if (live) setState({ client: real, mock: null, real, address: null, walletKind: null }); })
        .catch(e => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    }
    return () => { live = false; unsub?.(); };
  }, []);

  // chain state changes without us (other users, blocks): re-read periodically
  useEffect(() => {
    if (MODE !== "real") return;
    const t = setInterval(() => setVersion(v => v + 1), REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  const connect = useCallback((address: string) => {
    save(WALLET_KEY, address);
    setState(s => (s ? { ...s, address, walletKind: "demo" } : s));
    setVersion(v => v + 1);
  }, []);

  const connectSigner = useCallback(async (signer: OfflineSigner, kind: WalletKind) => {
    const real = state?.real;
    if (!real) throw new Error("Not connected to a chain.");
    const [address] = await real.connectSigner(signer);
    setState(s => (s ? { ...s, address, walletKind: kind } : s));
    setVersion(v => v + 1);
  }, [state?.real]);

  const disconnect = useCallback(() => {
    try { window.localStorage.removeItem(WALLET_KEY); } catch { /* ignore */ }
    state?.real?.disconnectSigner();
    setState(s => (s ? { ...s, address: null, walletKind: null } : s));
  }, [state?.real]);

  const value = useMemo<Session | null>(() => state && {
    mode: MODE,
    client: state.client,
    mock: state.mock,
    real: state.real,
    address: state.address,
    walletKind: state.walletKind,
    identity: DEMO_IDENTITIES.find(d => d.address === state.address) ?? null,
    connect, connectSigner, disconnect, refresh, version, error,
  }, [state, connect, connectSigner, disconnect, refresh, version, error]);

  if (error) {
    return (
      <div className="shell"><main className="screen">
        <h1>Credwyn</h1>
        <p className="notice bad" role="alert">Can't reach the {NETWORK} chain. {error}</p>
        <button className="btn" onClick={() => window.location.reload()}>Try again</button>
      </main></div>
    );
  }
  if (!value) {
    // Static export: nothing renders until the chain client is ready, so say what's happening instead of a blank page.
    return (
      <div className="boot" aria-busy="true">
        <p className="boot-mark"><Logo size={40} /></p>
        <p className="boot-note">{MODE === "real" ? `Connecting to ME Hub ${NETWORK}…` : "Loading…"}</p>
      </div>
    );
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}

/** Run an async read whenever the session changes; returns [data, error, loading]. */
export function useRead<T>(fn: (s: Session) => Promise<T>, deps: unknown[] = []): [T | undefined, unknown, boolean] {
  const s = useSession();
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    setLoading(true);
    fn(s).then(d => { if (live) { setData(d); setError(undefined); } }, e => { if (live) setError(e); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.version, s.address, ...deps]);
  return [data, error, loading];
}
