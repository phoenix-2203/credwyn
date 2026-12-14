"use client";
// The live line above the landing headline: the network and its latest block, ticking.
import { useEffect, useState } from "react";
import { useRead, useSession } from "@/lib/session";

/** The live line above the headline: the network and its latest block, ticking. */
export function LiveHead() {
  const { mode, real } = useSession();
  const [head] = useRead(s => (mode === "real" ? s.client.head() : Promise.resolve(null)), [mode]);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => { const id = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000); return () => window.clearInterval(id); }, []);
  if (mode !== "real" || !real) return <p className="hx-chip"><b>DEMO</b>a simulated pool in your browser</p>;
  const ago = head ? Math.max(0, now - head.time) : null;
  return (
    <p className="hx-chip">
      <b>{real.deployment.network.toUpperCase()}</b><span className="live-dot" aria-hidden="true" />
      {head ? <>block {head.height.toLocaleString("en-US")}<span className="hx-sep">·</span>{ago! < 60 ? `${ago}s ago` : `${Math.floor(ago! / 60)} min ago`}</> : "reading ME Hub…"}
    </p>
  );
}
