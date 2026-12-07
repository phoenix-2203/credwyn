"use client";
// One CredwynClient for the whole app, the connected wallet, and a version number that bumps on every
// state change so screens re-read. Today the client is the mock (persisted in this browser);
// NEXT_PUBLIC_CREDWYN_CLIENT=real will select the chain client once contracts are deployed (P7).
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { MockClient, DEMO_IDENTITIES, type CredwynClient, type DemoIdentity, type MockState } from "@credwyn/client";

const STORE_KEY = "credwyn.mock.v1";
const WALLET_KEY = "credwyn.wallet";

interface Session {
  client: CredwynClient;
  mock: MockClient | null;
  address: string | null;
  identity: DemoIdentity | null;
  connect: (address: string) => void;
  disconnect: () => void;
  /** Bumps after every transaction or time change; use it as an effect dependency to re-read. */
  version: number;
}

const Ctx = createContext<Session | null>(null);

function load<T>(key: string): T | null {
  try { const v = window.localStorage.getItem(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
}
function save(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable: keep going in memory */ }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ client: MockClient; address: string | null } | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const saved = load<{ startTime: number; state: MockState }>(STORE_KEY);
    const client = saved
      ? new MockClient({ startTime: saved.startTime, state: saved.state })
      : new MockClient();
    const startTime = saved?.startTime ?? Math.floor(Date.now() / 1000);
    const persist = () => save(STORE_KEY, { startTime, state: client.snapshot() });
    if (!saved) persist();
    const unsub = client.subscribe(() => { persist(); setVersion(v => v + 1); });
    setState({ client, address: load<string>(WALLET_KEY) });
    return unsub;
  }, []);

  const connect = useCallback((address: string) => {
    save(WALLET_KEY, address);
    setState(s => (s ? { ...s, address } : s));
    setVersion(v => v + 1);
  }, []);
  const disconnect = useCallback(() => {
    try { window.localStorage.removeItem(WALLET_KEY); } catch { /* ignore */ }
    setState(s => (s ? { ...s, address: null } : s));
  }, []);

  const value = useMemo<Session | null>(() => state && {
    client: state.client,
    mock: state.client,
    address: state.address,
    identity: DEMO_IDENTITIES.find(d => d.address === state.address) ?? null,
    connect, disconnect, version,
  }, [state, connect, disconnect, version]);

  if (!value) return <div className="boot" aria-busy="true" />;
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
