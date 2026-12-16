"use client";
// How many people outside the team have borrowed, read from the pool's borrow events on the live network. Shown only
// on a real network and only once someone has: the number is the claim, so it never includes our own ME IDs
// or our test wallets'.
import { useRead, useSession } from "@/lib/session";
import { TEAM_DIDS, TEST_DIDS } from "@/lib/stories";

export function RealUsers() {
  const { mode, real } = useSession();
  const network = real?.deployment.network;
  const [list] = useRead(s => (mode === "real" ? s.client.borrowers() : Promise.resolve([])), [mode]);
  if (mode !== "real" || !network || !list) return null;
  const team = new Set([...(TEAM_DIDS[network] ?? []), ...(TEST_DIDS[network] ?? [])]);
  const outside = list.filter(b => !team.has(b.did)).length;
  if (outside === 0) return null;
  return (
    <p className="real-users">
      <span className="live-dot" aria-hidden="true" />
      <b>{outside}</b> {outside === 1 ? "person" : "people"} outside the team {outside === 1 ? "has" : "have"} borrowed on ME Hub {network}, each with their own ME ID.
    </p>
  );
}
