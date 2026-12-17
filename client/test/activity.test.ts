import { test } from "node:test";
import assert from "node:assert/strict";
import { MockClient, DEMO_IDENTITIES, parseActivity } from "../src/index";

const POOL = "me1pool";
const wasm = (attrs: Record<string, string>) => ({
  type: "wasm", attributes: Object.entries({ _contract_address: POOL, ...attrs }).map(([key, value]) => ({ key, value })),
});

test("parseActivity: pool actions from events, newest first, other contracts and record_* ignored", () => {
  const txs = [
    { hash: "A", height: 10, time: 100, events: [wasm({ action: "deposit", lender: "me1l", amount: "200", shares: "200" })] },
    { hash: "B", height: 11, time: 200, events: [
      wasm({ action: "borrow", did: "7", borrower: "me1b", loan_id: "1", amount: "100", fee: "2", boost: "0", tier: "0", due_at: "999" }),
      { type: "wasm", attributes: [{ key: "_contract_address", value: "me1passport" }, { key: "action", value: "record_loan_opened" }] },
    ] },
    { hash: "C", height: 12, time: 300, events: [wasm({ action: "repay", did: "7", payer: "me1b", loan_id: "1", paid: "102", on_time: "false", new_tier: "0", cleared_default: "true", tier_credit: "false" })] },
    { hash: "D", height: 13, time: 250, events: [wasm({ action: "mark_default", did: "7", loan_id: "1", caller: "me1k" })] },
    { hash: "E", height: 14, time: 260, events: [wasm({ action: "delegate", did: "8", owner: "me1o", agent: "me1bot", cap: "50" })] },
    { hash: "B", height: 11, time: 200, events: [] }, // duplicate page entry
  ];
  const a = parseActivity(txs, POOL);
  assert.deepEqual(a.map(e => e.kind), ["repay", "delegate", "default", "borrow", "deposit"]);
  const [repay, delegate, dflt, borrow, deposit] = a;
  assert.equal(repay.amount, "102"); assert.equal(repay.onTime, false); assert.equal(repay.clearedDefault, true); assert.equal(repay.actor, "me1b");
  assert.equal(delegate.agent, "me1bot"); assert.equal(delegate.cap, "50"); assert.equal(delegate.actor, "me1o");
  assert.equal(dflt.actor, "me1k"); assert.equal(dflt.did, "7");
  assert.equal(borrow.amount, "100"); assert.equal(borrow.dueAt, 999); assert.equal(borrow.hash, "B");
  assert.equal(deposit.actor, "me1l"); assert.equal(deposit.did, undefined);
});

test("mock activity: borrow and repay for each demo loan, lenders' deposits", async () => {
  const c = new MockClient({ latencyMs: 0, startTime: 1_800_000_000 });
  const a = await c.activity();
  assert.ok(a.some(e => e.kind === "borrow"));
  assert.ok(a.some(e => e.kind === "repay" && e.onTime === true));
  assert.ok(a.some(e => e.kind === "default"));
  const funmi = DEMO_IDENTITIES.find(d => d.key === "funmi")!.address;
  assert.ok(a.some(e => e.kind === "deposit" && e.actor === funmi));
  for (let i = 1; i < a.length; i++) assert.ok(a[i - 1].time >= a[i].time);
});
