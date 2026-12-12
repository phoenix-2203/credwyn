"use client";
// Says where the site runs: the live ME network, or the simulated demo pool.
import { useSession } from "@/lib/session";

export function NetworkChip() {
  const { mode, real } = useSession();
  return mode === "real" && real
    ? <p className="net-chip"><span className="live-dot" aria-hidden="true" />Live on ME Hub {real.deployment.network}</p>
    : <p className="net-chip net-chip-demo">Demo: a simulated pool in your browser</p>;
}
