import { test } from "node:test";
import assert from "node:assert/strict";
import { MsgDoFixedDepositForSctPrompt } from "../src/me-msgs";

test("MsgDoFixedDepositForSctPrompt encodes account = 1, principal = 2, term = 3 and round-trips", () => {
  const msg = { account: "me1abc", principal: { denom: "umec", amount: "100000000" }, term: 1 };
  const bytes = MsgDoFixedDepositForSctPrompt.encode(msg).finish();
  // field 1 (string): tag 0x0a; field 2 (message): tag 0x12; field 3 (varint): tag 0x18, value 1
  assert.equal(bytes[0], 0x0a);
  assert.ok(bytes.includes(0x12));
  assert.deepEqual([...bytes.slice(-2)], [0x18, 0x01]);
  assert.deepEqual(MsgDoFixedDepositForSctPrompt.decode(bytes), msg);
});
