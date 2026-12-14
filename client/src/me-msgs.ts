// ME Hub messages the app sends that CosmJS doesn't know (me-hub d5d0e10 protos), as CosmJS GeneratedTypes.
// Hand-written like scripts/seed/lib/me-msgs.mjs: the message is two strings-and-numbers fields and a Coin.
import { BinaryReader, BinaryWriter } from "cosmjs-types/binary";
import { Coin } from "cosmjs-types/cosmos/base/v1beta1/coin";
import type { GeneratedType } from "@cosmjs/proto-signing";

export interface MsgDoFixedDepositForSctPromptValue {
  account: string;
  principal: { denom: string; amount: string };
  /** In days. */
  term: number;
}

export const FIXED_DEPOSIT_FOR_CONTRACTS = "/metaearth.wstaking.MsgDoFixedDepositForSctPrompt";

/** metaearth.wstaking.MsgDoFixedDepositForSctPrompt: the only fixed deposit contracts can read on ME's public
 *  testnet (QUESTIONS.md P10). Fields: account = 1, principal = 2, term = 3 (days). */
export const MsgDoFixedDepositForSctPrompt: GeneratedType = {
  encode(msg: MsgDoFixedDepositForSctPromptValue, w: BinaryWriter = BinaryWriter.create()) {
    if (msg.account) w.uint32(10).string(msg.account);
    if (msg.principal) Coin.encode(Coin.fromPartial(msg.principal), w.uint32(18).fork()).ldelim();
    if (msg.term) w.uint32(24).int64(BigInt(msg.term));
    return w;
  },
  decode(input: Uint8Array | BinaryReader) {
    const r = input instanceof BinaryReader ? input : new BinaryReader(input);
    const out: MsgDoFixedDepositForSctPromptValue = { account: "", principal: { denom: "", amount: "0" }, term: 0 };
    while (r.pos < r.len) {
      const tag = r.uint32();
      if (tag >>> 3 === 1) out.account = r.string();
      else if (tag >>> 3 === 2) { const c = Coin.decode(r.bytes()); out.principal = { denom: c.denom, amount: c.amount }; }
      else if (tag >>> 3 === 3) out.term = Number(r.int64());
      else r.skipType(tag & 7);
    }
    return out;
  },
  fromPartial(o: Partial<MsgDoFixedDepositForSctPromptValue>) {
    return { account: o.account ?? "", principal: o.principal ?? { denom: "umec", amount: "0" }, term: o.term ?? 0 };
  },
} as unknown as GeneratedType;

export const ME_TYPES: [string, GeneratedType][] = [[FIXED_DEPOSIT_FOR_CONTRACTS, MsgDoFixedDepositForSctPrompt]];
