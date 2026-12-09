// Protobuf encoders for the ME Hub messages the seed scripts send (me-hub d5d0e10 protos), as CosmJS
// GeneratedTypes so they can go into a Registry. Hand-written: these messages are only strings, an enum, an
// int64 and a Coin, so pulling in the whole proto toolchain isn't worth it.
import { BinaryReader, BinaryWriter } from "cosmjs-types/binary.js";
import { Coin } from "cosmjs-types/cosmos/base/v1beta1/coin.js";

const KYC_LEVELS = { KYC_LEVEL_NONE: 0, KYC_LEVEL_ONE: 1, KYC_LEVEL_TWO: 2, KYC_LEVEL_THREE: 3, KYC_LEVEL_FOUR: 4 };

/** Build a GeneratedType from a field list: [name, fieldNumber, "string" | "int64" | "enum" | "coin"]. */
function type(fields) {
  return {
    encode(msg, w = BinaryWriter.create()) {
      for (const [name, no, kind] of fields) {
        const v = msg[name];
        if (v === undefined || v === null || v === "" || v === 0) continue;
        if (kind === "string") w.uint32((no << 3) | 2).string(v);
        else if (kind === "int64") w.uint32((no << 3) | 0).int64(BigInt(v));
        else if (kind === "enum") w.uint32((no << 3) | 0).int32(typeof v === "string" ? KYC_LEVELS[v] : v);
        else if (kind === "coin") Coin.encode(v, w.uint32((no << 3) | 2).fork()).ldelim();
      }
      return w;
    },
    decode(input) {
      const r = input instanceof BinaryReader ? input : new BinaryReader(input);
      const out = {};
      while (r.pos < r.len) {
        const tag = r.uint32();
        const f = fields.find(([, no]) => no === tag >>> 3);
        if (!f) { r.skipType(tag & 7); continue; }
        const [name, , kind] = f;
        out[name] = kind === "string" ? r.string() : kind === "int64" ? r.int64().toString()
          : kind === "enum" ? r.int32() : Coin.decode(r.bytes());
      }
      return out;
    },
    fromPartial(o) { return { ...o }; },
  };
}

/** metaearth.kyc.MsgApprove: a KYC issuer creates/approves an ME ID (DID) for an address. */
export const MsgApprove = type([
  ["issuer", 1, "string"], ["did", 2, "string"], ["regionId", 3, "string"], ["address", 4, "string"],
  ["pubkey", 5, "string"], ["level", 6, "enum"], ["uri", 7, "string"], ["hash", 8, "string"], ["inviter", 9, "string"],
]);
/** metaearth.wstaking.MsgDoFixedDepositForSctPrompt: the deposit contracts can read on the testnet (P10). term in days. */
export const MsgDoFixedDepositForSctPrompt = type([["account", 1, "string"], ["principal", 2, "coin"], ["term", 3, "int64"]]);
/** metaearth.wstaking.MsgDoFixedDeposit: the older deposit; contracts on the testnet can't see it. term in days. */
export const MsgDoFixedDeposit = type([["account", 1, "string"], ["principal", 2, "coin"], ["term", 4, "int64"]]);

export const ME_TYPES = [
  ["/metaearth.kyc.MsgApprove", MsgApprove],
  ["/metaearth.wstaking.MsgDoFixedDepositForSctPrompt", MsgDoFixedDepositForSctPrompt],
  ["/metaearth.wstaking.MsgDoFixedDeposit", MsgDoFixedDeposit],
];

/** ME's pubkey string format for MsgApprove (what `med keys show -p` prints) for a plain secp256k1 key. */
export const pubkeyJson = pubkeyBytes =>
  JSON.stringify({ "@type": "/cosmos.crypto.secp256k1.PubKey", key: Buffer.from(pubkeyBytes).toString("base64") });
