// The demo story (P8): real ME IDs with real history on a Credwyn pool. Run it again to move it forward:
// each person has a goal, and each run does the next step that's possible now (some need time to pass:
// a late repayment needs the 1-hour loan to pass its due time; a default needs due + 1-day grace).
//
//   Ada    on time twice, with a savings deposit as the boost        → tier 2
//   Bayo   new borrower, ME ID, no loans yet                          → tier 0
//   Chika  repays after the due time (late)                            → late stamp, tier stays
//   Efe    never repays; marked defaulted after the grace period      → locked
//   Efe2   Efe's fresh wallet with no ME ID                            → refused (NoMeId)
//   Dami   ME ID at KYC level 1                                        → refused (KycTooLow)
//   Funmi  lender                                                      → pool liquidity
import { SigningCosmWasmClient } from "@cosmjs/cosmwasm-stargate";
import { DirectSecp256k1HdWallet } from "@cosmjs/proto-signing";
import { GasPrice } from "@cosmjs/stargate";

const HOUR = 3600;
export const STORY = [
  { name: "FUNMI", role: "lender", mec: 160, kyc: "KYC_LEVEL_TWO", lend: 100 },
  { name: "ADA", role: "on time", mec: 50, kyc: "KYC_LEVEL_TWO", deposit: 40, onTime: 2 },
  { name: "BAYO", role: "new", mec: 10, kyc: "KYC_LEVEL_TWO" },
  { name: "CHIKA", role: "late", mec: 10, kyc: "KYC_LEVEL_TWO", late: 1 },
  { name: "EFE", role: "default", mec: 10, kyc: "KYC_LEVEL_TWO", default: 1 },
  { name: "EFE2", role: "new wallet, no ME ID", mec: 5, kyc: null },
  { name: "DAMI", role: "KYC too low", mec: 10, kyc: "KYC_LEVEL_ONE" },
];

/** Signing client for a plain-secp256k1 test wallet. */
export async function borrowerClient(rpc, mnemonic) {
  const w = await DirectSecp256k1HdWallet.fromMnemonic(mnemonic, { prefix: "me" });
  const [a] = await w.getAccounts();
  const c = await SigningCosmWasmClient.connectWithSigner(rpc, w, { gasPrice: GasPrice.fromString("0.1umec") });
  return { client: c, address: a.address };
}

const q = (c, contract, msg) => c.queryContractSmart(contract, msg);
const exec = async (c, sender, contract, msg, funds = []) => {
  const r = await c.execute(sender, contract, msg, "auto", "", funds);
  return r.transactionHash;
};

/** One step for one person. Returns a line describing what happened or what it's waiting for. */
export async function advance(person, w, pool, passport, did) {
  const { client: c, address } = w;
  const now = Math.floor(Date.parse((await c.getBlock()).header.time) / 1000);
  const loan = did ? await q(c, pool, { loan: { did } }) : null;
  const p = did ? await q(c, passport, { passport: { did } }) : null;
  const open = loan && loan.status === "open" ? loan : null;
  const hhmm = t => new Date(t * 1000).toISOString().slice(5, 16).replace("T", " ") + " UTC";

  if (person.lend) {
    const me = await q(c, pool, { lender: { address } });
    if (BigInt(me.shares) > 0n) return `lending ${(Number(me.value) / 1e8).toFixed(2)} MEC`;
    await exec(c, address, pool, { deposit: {} }, [{ denom: "umec", amount: String(person.lend * 1e8) }]);
    return `deposited ${person.lend} MEC`;
  }
  if (person.onTime) {
    if (p.repaid_on_time >= person.onTime) return `done: tier ${p.tier}, ${p.repaid_on_time} on time`;
    if (open) {
      await exec(c, address, pool, { repay: {} }, [{ denom: "umec", amount: String(BigInt(open.amount) + BigInt(open.fee)) }]);
      return `repaid on time (loan ${open.loan_id})`;
    }
    // the savings boost starts at tier 1 (interface v1.2.0, QUESTIONS.md Q10)
    const boosted = person.depositId != null && p.tier >= 1;
    const deposits = boosted ? { fixed_deposit_id: person.depositId } : {};
    const lim = await q(c, pool, { limit: { address, duration_seconds: HOUR, ...deposits } });
    const cap = BigInt(Math.round((person.maxBorrow ?? 3) * 1e8));
    const amount = BigInt(lim.total_limit) < cap ? lim.total_limit : cap.toString();
    await exec(c, address, pool, { borrow: { amount, duration_seconds: HOUR, ...deposits } });
    const l = await q(c, pool, { loan: { did } });
    await exec(c, address, pool, { repay: {} }, [{ denom: "umec", amount: String(BigInt(l.amount) + BigInt(l.fee)) }]);
    return `borrowed ${Number(amount) / 1e8} MEC${boosted ? " with savings boost" : ""} and repaid on time`;
  }
  if (person.late) {
    if (p.repaid_late >= person.late) return `done: ${p.repaid_late} late, tier ${p.tier}`;
    if (!open) {
      await exec(c, address, pool, { borrow: { amount: "100000000", duration_seconds: HOUR } });
      return `borrowed 1 MEC for 1 hour; repay late after ${hhmm(now + HOUR)}`;
    }
    if (now <= open.due_at) return `waiting: repay late after ${hhmm(open.due_at)}`;
    await exec(c, address, pool, { repay: {} }, [{ denom: "umec", amount: String(BigInt(open.amount) + BigInt(open.fee)) }]);
    return "repaid late";
  }
  if (person.default) {
    if (p.defaults >= person.default) return `done: defaulted, locked (open_default ${p.open_default})`;
    if (!open) {
      await exec(c, address, pool, { borrow: { amount: "200000000", duration_seconds: HOUR } });
      return `borrowed 2 MEC for 1 hour; can be marked defaulted after ${hhmm(now + HOUR + 86400)}`;
    }
    if (now <= open.default_at) return `waiting: can be marked defaulted after ${hhmm(open.default_at)}`;
    await exec(c, address, pool, { mark_default: { did } });
    return "marked defaulted";
  }
  if (!did) return "no ME ID (refused as NoMeId)";
  const lim = await q(c, pool, { limit: { address } });
  return lim.eligible ? `ready: tier ${lim.tier}, can borrow ${Number(lim.total_limit) / 1e8} MEC` : `refused: ${lim.reason}`;
}
