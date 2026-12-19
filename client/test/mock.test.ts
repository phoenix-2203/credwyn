import { test } from "node:test";
import assert from "node:assert/strict";
import { MockClient, DEMO_IDENTITIES, CredwynError, formatMec, parseMec, errorCodeFrom } from "../src/index";

const addr = (key: string) => DEMO_IDENTITIES.find(d => d.key === key)!.address;
const mk = () => new MockClient({ latencyMs: 0, startTime: 1_800_000_000 });
const DAY = 86_400;
const rejects = (p: Promise<unknown>, code: string) =>
  assert.rejects(p, (e: unknown) => e instanceof CredwynError && e.code === code);

test("units: parse and format MEC", () => {
  assert.equal(parseMec("2.5"), "250000000");
  assert.equal(formatMec("250000000"), "2.5");
  assert.equal(formatMec("2500000000000"), "25,000");
  assert.throws(() => parseMec("1.123456789"));
  assert.throws(() => parseMec("abc"));
});

test("errorCodeFrom finds the code inside a wrapped chain error", () => {
  assert.equal(errorCodeFrom("failed to execute message; message index: 0: KycTooLow: KYC level 1 is below 2"), "KycTooLow");
  assert.equal(errorCodeFrom("OpenLoanOrDefault: ME ID 1"), "OpenLoanOrDefault");
  assert.equal(errorCodeFrom("out of gas"), null);
});

test("limit: tier limit, boost from a deposit that outlasts the loan, and refusals", async () => {
  const c = mk();
  const ada = await c.limit(addr("ada"));
  assert.equal(ada.eligible, true);
  assert.equal(ada.tier, 2);
  assert.equal(ada.kyc_level, 2);
  assert.equal(formatMec(ada.total_limit), "7"); // tiers 2/4/7/10 (config/credwyn.default.json)
  const boosted = await c.limit(addr("ada"), { fixed_deposit_id: 11 }); // 40 MEC deposit x 25% = 10, capped at half of base 7
  assert.equal(formatMec(boosted.boost), "3.5");
  assert.equal(formatMec(boosted.total_limit), "10.5");
  // deposit 12 unlocks in 5 days: no boost for the default (30-day) duration, but fine for 3 days
  assert.equal((await c.limit(addr("ada"), { fixed_deposit_id: 12 })).boost_reason, "DepositUnlocksTooEarly");
  assert.equal(formatMec((await c.limit(addr("ada"), { fixed_deposit_id: 12, duration_seconds: 3 * DAY })).boost), "2");
  assert.equal((await c.limit(addr("efe2"))).reason, "NoMeId");
  assert.equal((await c.limit(addr("dami"))).reason, "KycTooLow");
  assert.equal((await c.limit(addr("efe"))).reason, "OpenLoanOrDefault");
  // Bayo is tier 0: the boost is locked before ownership is checked (contract order, v1.2.0)
  assert.equal((await c.limit(addr("bayo"), { fixed_deposit_id: 11 })).boost_reason, "BoostLocked");
});

test("boost starts at tier 1 and adds at most half the tier limit (interface v1.2.0, Q10)", async () => {
  const c = mk();
  const ada = addr("ada");
  // after a default is cleared Ada is back at tier 0: the boost is locked
  await c.borrow(ada, { amount: parseMec("1"), duration_seconds: DAY });
  c.advanceTime(3 * DAY);
  await c.markDefault(addr("bayo"), "1000000000101");
  await c.repay(ada);
  const l = await c.limit(ada, { fixed_deposit_id: 11 });
  assert.equal(formatMec(l.base_limit), "2");
  assert.equal(formatMec(l.boost), "0");
  assert.equal(l.boost_reason, "BoostLocked");
  assert.equal(formatMec(l.total_limit), "2");
  await rejects(c.borrow(ada, { amount: parseMec("1"), duration_seconds: DAY, fixed_deposit_id: 11 }), "BoostLocked");
  // one on-time repayment later (tier 1, 4 MEC): 40 MEC x 25% = 10, capped at half of 4
  await c.borrow(ada, { amount: parseMec("1"), duration_seconds: DAY });
  c.advanceTime(3600); // held min_duration_seconds (v1.3.0)
  await c.repay(ada);
  const l1 = await c.limit(ada, { fixed_deposit_id: 11 });
  assert.equal(formatMec(l1.boost), "2");
  assert.equal(formatMec(l1.total_limit), "6");
  await rejects(c.borrow(ada, { amount: parseMec("6.01"), duration_seconds: DAY, fixed_deposit_id: 11 }), "ExceedsLimit");
});

test("borrow: limit, duration and deposit rules", async () => {
  const c = mk();
  await rejects(c.borrow(addr("bayo"), { amount: parseMec("3"), duration_seconds: 7 * DAY }), "ExceedsLimit");
  await rejects(c.borrow(addr("bayo"), { amount: parseMec("1"), duration_seconds: 31 * DAY }), "DurationTooLong");
  await rejects(c.borrow(addr("bayo"), { amount: parseMec("1"), duration_seconds: 60 }), "DurationTooShort");
  // deposit 12 unlocks in 5 days: can't back a 7-day loan
  await rejects(c.borrow(addr("ada"), { amount: parseMec("1"), duration_seconds: 7 * DAY, fixed_deposit_id: 12 }), "DepositUnlocksTooEarly");
  await rejects(c.borrow(addr("ada"), { amount: parseMec("10.51"), duration_seconds: 7 * DAY, fixed_deposit_id: 11 }), "ExceedsLimit");
  await c.borrow(addr("ada"), { amount: parseMec("10.5"), duration_seconds: 7 * DAY, fixed_deposit_id: 11 });
  const loan = await c.loan("1000000000101");
  assert.equal(loan?.status, "open");
  assert.equal(formatMec(loan!.fee), "0.21");
});

test("one open loan per ME ID, and a defaulter's new wallet has no ME ID (Q03)", async () => {
  const c = mk();
  await c.borrow(addr("ada"), { amount: parseMec("2"), duration_seconds: 7 * DAY });
  await rejects(c.borrow(addr("ada"), { amount: parseMec("1"), duration_seconds: 7 * DAY }), "OpenLoanOrDefault");
  await rejects(c.borrow(addr("efe2"), { amount: parseMec("1"), duration_seconds: 7 * DAY }), "NoMeId");
  assert.equal((await c.limit(addr("efe2"))).reason, "NoMeId");
});

test("overdue loans: listed only after the grace period, gone once marked", async () => {
  const c = mk();
  await c.borrow(addr("bayo"), { amount: parseMec("1"), duration_seconds: DAY });
  assert.equal((await c.overdueLoans()).length, 0);
  c.advanceTime(DAY + 3600);
  assert.equal((await c.overdueLoans()).length, 0); // late, still in grace
  c.advanceTime(DAY);
  const overdue = await c.overdueLoans();
  assert.deepEqual(overdue.map(l => l.did), ["1000000000102"]);
  await c.markDefault(addr("funmi"), overdue[0].did);
  assert.equal((await c.overdueLoans()).length, 0);
});

test("on-time repay moves up a tier; late repay keeps the tier", async () => {
  const c = mk();
  const bayo = addr("bayo");
  await c.borrow(bayo, { amount: parseMec("2"), duration_seconds: 7 * DAY });
  c.advanceTime(3600); // held min_duration_seconds (v1.3.0)
  await c.repay(bayo);
  let p = await c.passportByAddress(bayo);
  assert.equal(p?.tier, 1);
  assert.equal(p?.repaid_on_time, 1);
  await c.borrow(bayo, { amount: parseMec("1"), duration_seconds: 7 * DAY });
  c.advanceTime(8 * DAY);
  await c.repay(bayo);
  p = await c.passportByAddress(bayo);
  assert.equal(p?.tier, 1);
  assert.equal(p?.repaid_late, 1);
});

test("default: not before due + grace; then locked until repaid; then back to tier 0", async () => {
  const c = mk();
  const ada = addr("ada");
  await c.borrow(ada, { amount: parseMec("5"), duration_seconds: 7 * DAY });
  c.advanceTime(7 * DAY + 3600);
  await rejects(c.markDefault(addr("bayo"), "1000000000101"), "NotDue");
  c.advanceTime(DAY);
  await c.markDefault(addr("bayo"), "1000000000101");
  assert.equal((await c.loan("1000000000101"))?.status, "defaulted");
  assert.equal((await c.pool()).open_defaults, 2);
  assert.equal((await c.limit(ada)).reason, "OpenLoanOrDefault");
  assert.equal((await c.passportByAddress(ada))?.open_default, true);
  await c.repay(ada);
  const p = await c.passportByAddress(ada);
  assert.equal(p?.open_default, false);
  assert.equal(p?.tier, 0);
  assert.ok((await c.loan("1000000000101"))?.cleared_at);
  assert.equal((await c.limit(ada)).eligible, true);
});

test("loan history is newest first and records on-time vs late", async () => {
  const c = mk();
  const hist = await c.loans("1000000000101");
  assert.deepEqual(hist.map(l => l.loan_id), [5, 3, 1]);
  assert.deepEqual(hist.map(l => l.on_time), [false, true, true]);
  assert.equal((await c.passport("1000000000199")).loans_taken, 0); // unknown ME ID: zeros, not an error
  await rejects(c.repay(addr("bayo")), "NoOpenLoan");
});

test("lenders: deposit mints shares, fees raise share value, withdraw pays out", async () => {
  const c = mk();
  const funmi = addr("funmi");
  await rejects(c.withdraw(funmi, parseMec("501")), "InsufficientShares");
  const before = await c.lender(funmi);
  await c.borrow(addr("bayo"), { amount: parseMec("2"), duration_seconds: 7 * DAY });
  await c.repay(addr("bayo"));
  const after = await c.lender(funmi);
  assert.equal(BigInt(after.value) - BigInt(before.value), BigInt(parseMec("0.04"))); // 2% fee on 2 MEC
  await c.deposit(funmi, parseMec("100"));
  const more = await c.lender(funmi);
  assert.ok(BigInt(more.shares) > BigInt(after.shares));
  await c.withdraw(funmi, more.shares);
  assert.equal((await c.lender(funmi)).shares, "0");
});

test("activity logs deposits and withdrawals in umec, so a new lender's earnings start at 0", async () => {
  const c = mk();
  const funmi = addr("funmi"), bayo = addr("bayo");
  await c.borrow(bayo, { amount: parseMec("2"), duration_seconds: 7 * DAY });
  await c.repay(bayo); // a fee lifts the share value above 1 umec
  await c.deposit(bayo, parseMec("1"));
  const mine = (await c.activity()).filter(e => e.actor === bayo && e.kind === "deposit");
  assert.deepEqual(mine.map(e => e.amount), [parseMec("1")]);
  const value = BigInt((await c.lender(bayo)).value);
  assert.ok(BigInt(parseMec("1")) - value < 10n, "worth about what was put in");
  // a seeded lender keeps their starting deposit and adds the new one
  const before = (await c.activity()).filter(e => e.actor === funmi && e.kind === "deposit").length;
  await c.deposit(funmi, parseMec("5"));
  await c.withdraw(funmi, (await c.lender(funmi)).shares);
  const f = (await c.activity()).filter(e => e.actor === funmi);
  assert.equal(f.filter(e => e.kind === "deposit").length, before + 1);
  assert.equal(f.filter(e => e.kind === "withdraw").length, 1);
});

test("partner demo: unlock needs tier 1+ and no open default", async () => {
  const c = mk();
  assert.equal((await c.isUnlocked(addr("bayo"))).eligible, false);
  assert.equal(errorCodeFrom((await c.isUnlocked(addr("efe"))).reason ?? ""), "PartnerLocked");
  await rejects(c.unlock(addr("efe")), "PartnerLocked");
  await c.unlock(addr("ada"));
  assert.equal((await c.isUnlocked(addr("ada"))).unlocked, true);
});

test("snapshot round-trips the state", async () => {
  const c = mk();
  await c.borrow(addr("bayo"), { amount: parseMec("1"), duration_seconds: DAY });
  const c2 = new MockClient({ latencyMs: 0, startTime: 1_800_000_000, state: c.snapshot() });
  assert.equal((await c2.loan("1000000000102"))?.status, "open");
});

test("deposit kept (Q07): stamp records whether the boost deposit was there at repayment", async () => {
  const c = mk();
  const ada = addr("ada");
  const did = (await c.meId(ada))!.did;
  await c.borrow(ada, { amount: "100000000", duration_seconds: 3600, fixed_deposit_id: 11 });
  await c.repay(ada);
  const first = (await c.loans(did, 1))[0].loan_id;
  assert.equal((await c.depositKept(did))[first], true);

  await c.borrow(ada, { amount: "100000000", duration_seconds: 3600, fixed_deposit_id: 11 });
  c.withdrawFixedDeposit(ada, 11);
  await c.repay(ada);
  const second = (await c.loans(did, 1))[0].loan_id;
  assert.equal((await c.depositKept(did))[second], false);
  assert.ok(!(await c.fixedDeposits(ada)).some(d => d.id === 11));
  assert.throws(() => c.withdrawFixedDeposit(addr("bayo"), 12), (e: unknown) => e instanceof CredwynError && e.code === "DepositNotOwned");
});

test("parity with credwyn-pool: default dates, tier source, limit without ME ID, check order", async () => {
  const c = mk();
  // marking a default records when; clearing it keeps that date and adds cleared_at
  const efe = (await c.meId(addr("efe")))!.did;
  const before = (await c.loan(efe))!;
  await c.repay(addr("efe"));
  const cleared = (await c.loans(efe, 1))[0];
  assert.equal(cleared.closed_at, before.closed_at);
  assert.ok(cleared.cleared_at);

  const bayo = addr("bayo");
  await c.borrow(bayo, { amount: "100000000", duration_seconds: 3600 });
  c.advanceTime(3600 + DAY + 1);
  await c.markDefault(addr("ada"), (await c.meId(bayo))!.did);
  const d = (await c.loan((await c.meId(bayo))!.did))!;
  assert.equal(d.status, "defaulted");
  assert.equal(d.closed_at, await c.now());

  // no ME ID: no base limit
  const lim = await c.limit(addr("efe2"));
  assert.equal(lim.reason, "NoMeId");
  assert.equal(lim.base_limit, "0");
  // a bad duration is reported before the borrower checks, as in the contract
  await rejects(c.borrow(addr("efe2"), { amount: "1", duration_seconds: 1 }), "DurationTooShort");
  // a boost that doesn't apply leaves no deposit id on the loan
  await c.borrow(addr("ada"), { amount: "100000000", duration_seconds: 3600 });
  assert.equal((await c.loan((await c.meId(addr("ada")))!.did))!.fixed_deposit_id, null);
});

test("first deposit locks 1000 shares; a pool worth nothing refuses deposits", async () => {
  const c = new MockClient({ latencyMs: 0, startTime: 1_800_000_000 });
  const s = c.snapshot();
  Object.assign(s.pool, { liquidity: "0", outstanding: "0", totalShares: "0" });
  s.shares = {};
  const fresh = new MockClient({ latencyMs: 0, startTime: 1_800_000_000, state: s });
  await fresh.deposit(addr("funmi"), "100000000");
  assert.equal((await fresh.lender(addr("funmi"))).shares, (100_000_000n - 1_000n).toString());
  assert.equal((await fresh.pool()).total_shares, "100000000");

  const z = c.snapshot();
  Object.assign(z.pool, { liquidity: "0", outstanding: "0" });
  const dead = new MockClient({ latencyMs: 0, startTime: 1_800_000_000, state: z });
  await rejects(dead.deposit(addr("funmi"), "100000000"), "InvalidFunds");
});

test("v1.3.0: a tier step needs a loan of half the tier limit, held min_duration_seconds (P15)", async () => {
  const c = mk();
  const bayo = addr("bayo");
  const did = (await c.meId(bayo))!.did;
  // dust loan repaid at once: on time, tier stays
  await c.borrow(bayo, { amount: "1", duration_seconds: 3600 });
  await c.repay(bayo);
  let p = await c.passport(did);
  assert.equal(p.repaid_on_time, 1);
  assert.equal(p.tier, 0);
  // full-size loan repaid at once: still too short
  await c.borrow(bayo, { amount: parseMec("2"), duration_seconds: 2 * 3600 });
  c.advanceTime(3599);
  await c.repay(bayo);
  assert.equal((await c.passport(did)).tier, 0);
  // half the limit, held an hour: tier 1
  await c.borrow(bayo, { amount: parseMec("1"), duration_seconds: 2 * 3600 });
  c.advanceTime(3600);
  await c.repay(bayo);
  p = await c.passport(did);
  assert.equal(p.tier, 1);
  assert.equal(p.repaid_on_time, 3);
  // a late repayment never lowers the tier
  await c.borrow(bayo, { amount: parseMec("2"), duration_seconds: 3600 });
  c.advanceTime(3600 + 60);
  await c.repay(bayo);
  assert.equal((await c.passport(did)).tier, 1);
});

test("borrowers: every ME ID that has borrowed, once, with its first wallet", async () => {
  const c = mk();
  const bayo = DEMO_IDENTITIES.find(i => i.key === "bayo")!.address;
  const before = await c.borrowers();
  assert.ok(before.length > 0, "seeded history has borrowers");
  assert.equal(new Set(before.map(b => b.did)).size, before.length, "each ME ID once");
  const did = (await c.meId(bayo))!.did;
  assert.ok(!before.some(b => b.did === did), "Bayo hasn't borrowed yet");
  await c.borrow(bayo, { amount: parseMec("1"), duration_seconds: 7_200 });
  const after = await c.borrowers();
  assert.deepEqual(after.find(b => b.did === did), { did, address: bayo });
});

test("openFixedDeposit: locks MEC on ME Hub for a term, and the new deposit can boost a loan", async () => {
  const c = mk();
  const ada = addr("ada");
  assert.deepEqual(await c.fixedDepositTerms(), [1, 7, 30, 90]);
  const bal = BigInt(await c.balance(ada));
  const before = await c.fixedDeposits(ada);
  await c.openFixedDeposit(ada, parseMec("4"), 30);
  assert.equal(BigInt(await c.balance(ada)), bal - BigInt(parseMec("4")));
  const added = (await c.fixedDeposits(ada)).filter(d => !before.some(b => b.id === d.id));
  assert.equal(added.length, 1);
  assert.equal(added[0].principal, parseMec("4"));
  assert.equal(added[0].end_time - added[0].start_time, 30 * DAY);
  const lim = await c.limit(ada, { fixed_deposit_id: added[0].id, duration_seconds: 14 * DAY });
  assert.equal(lim.boost_reason ?? null, null);
  assert.ok(BigInt(lim.boost) > 0n);
  await assert.rejects(c.openFixedDeposit(ada, parseMec("1"), 2));
  await assert.rejects(c.openFixedDeposit(ada, "999999999999999", 30));
});

test("head: the simulated chain's height and time move with the demo clock", async () => {
  const c = mk();
  const a = await c.head();
  c.advanceTime(60);
  const b = await c.head();
  assert.ok(b.height > a.height);
  assert.equal(b.time - a.time, 60);
});

test("agent lines: the owner delegates, the agent borrows on the owner's ME ID (half the tier at most), repays, and the owner's tier moves", async () => {
  const c = mk();
  const ada = addr("ada"), bot = "me1agent0000000000000000000000000000bot", other = "me1agent00000000000000000000000000other";
  await c.delegate(ada, bot, parseMec("10"));
  const [line] = await c.agentLines({ owner: ada });
  assert.equal(line.line.agent, bot);
  assert.equal(line.eligible, true);
  assert.equal(line.available, parseMec("3.5")); // tier 2 (7 MEC) × 50%, though the cap is 10
  await assert.rejects(c.agentBorrow(other, ada, parseMec("1"), 2 * DAY), /NoAgentLine/);
  await assert.rejects(c.agentBorrow(bot, ada, parseMec("4"), 2 * DAY), /ExceedsLimit/);
  await c.agentBorrow(bot, ada, parseMec("3.5"), 2 * DAY);
  const did = (await c.meId(ada))!.did;
  const loan = (await c.loan(did))!;
  assert.equal(loan.agent, bot);
  assert.equal(loan.borrower, bot);
  assert.equal((await c.agentLines({ agent: bot }))[0].reason, "OpenLoanOrDefault");
  await assert.rejects(c.borrow(ada, { amount: parseMec("1"), duration_seconds: 2 * DAY }), /OpenLoanOrDefault/);
  await assert.rejects(c.agentRepay(other, ada), /Unauthorized/);
  c.advanceTime(2 * 3600);
  c.airdrop(bot, parseMec("0.07")); // the fee
  await c.agentRepay(bot, ada);
  assert.equal((await c.passport(did)).tier, 3);
});

test("agent lines: revoke stops new loans, the owner can repay an agent loan, an agent default locks the owner, 5 lines at most", async () => {
  const c = mk();
  const ada = addr("ada"), bot = "me1agent0000000000000000000000000000bot";
  await assert.rejects(c.delegate(ada, ada, parseMec("1")), /InvalidConfig/);
  await assert.rejects(c.delegate(ada, bot, "0"), /InvalidConfig/);
  await c.delegate(ada, bot, parseMec("2"));
  await c.agentBorrow(bot, ada, parseMec("2"), 2 * DAY);
  await c.revoke(ada, bot);
  assert.deepEqual(await c.agentLines({ owner: ada }), []);
  await c.repay(ada); // the owner can repay the agent's loan
  await c.delegate(ada, bot, parseMec("2"));
  await c.agentBorrow(bot, ada, parseMec("2"), 3600);
  c.advanceTime(3 * DAY);
  const did = (await c.meId(ada))!.did;
  await c.markDefault(addr("funmi"), did);
  assert.equal((await c.passport(did)).open_default, true);
  assert.equal((await c.limit(ada)).eligible, false);
  for (let i = 1; i <= 4; i++) await c.delegate(ada, `me1agent${String(i).padStart(31, "0")}`, parseMec("1"));
  await assert.rejects(c.delegate(ada, "me1agent9999999999999999999999999999999", parseMec("1")), /TooManyAgentLines/);
});
