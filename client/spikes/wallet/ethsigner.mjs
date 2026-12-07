// Minimal Ethermint-style (eth_secp256k1, coin type 60) signer + helpers for CosmJS on ME Hub.
// - address  = bech32("me", keccak256(uncompressed_pubkey[1:])[-20:])
// - pubkey   = Any{ "/ethermint.crypto.v1.ethsecp256k1.PubKey", PubKey{key: compressed 33 bytes} }
// - sign     = secp256k1( keccak256(SignDoc bytes) ), 64-byte r||s, low-S
import { HDKey } from "@scure/bip32";
import { mnemonicToSeedSync } from "@scure/bip39";
import { secp256k1 } from "@noble/curves/secp256k1";
import { keccak_256 } from "@noble/hashes/sha3";
import { toBech32, toBase64 } from "@cosmjs/encoding";
import { makeSignBytes, makeAuthInfoBytes, makeSignDoc } from "@cosmjs/proto-signing";
import { PubKey } from "cosmjs-types/cosmos/crypto/secp256k1/keys.js";
import { BaseAccount } from "cosmjs-types/cosmos/auth/v1beta1/auth.js";
import { BinaryReader } from "cosmjs-types/binary.js";
import { TxRaw } from "cosmjs-types/cosmos/tx/v1beta1/tx.js";
import { accountFromAny } from "@cosmjs/stargate";

export const ETH_PUBKEY_TYPE = "/ethermint.crypto.v1.ethsecp256k1.PubKey";
export const ETH_ACCOUNT_TYPE = "/ethermint.types.v1.EthAccount";

export function ethKeyFromMnemonic(mnemonic, index = 0, prefix = "me") {
  const node = HDKey.fromMasterSeed(mnemonicToSeedSync(mnemonic)).derive(`m/44'/60'/0'/0/${index}`);
  const priv = node.privateKey;
  const pubCompressed = secp256k1.getPublicKey(priv, true);
  const pubUncompressed = secp256k1.getPublicKey(priv, false);
  const address = toBech32(prefix, keccak_256(pubUncompressed.slice(1)).slice(-20));
  return { priv, pubCompressed, address };
}

export function ethPubkeyAny(pubCompressed) {
  return { typeUrl: ETH_PUBKEY_TYPE, value: PubKey.encode({ key: pubCompressed }).finish() };
}

export function signEthDirect(priv, signDoc) {
  const hash = keccak_256(makeSignBytes(signDoc));
  return secp256k1.sign(hash, priv, { lowS: true }).toCompactRawBytes();
}

// CosmJS can't parse EthAccount; unwrap its base_account (field 1) and hand back a normal Account.
export function accountParser(any) {
  if (any.typeUrl === ETH_ACCOUNT_TYPE) {
    const r = new BinaryReader(any.value);
    let base;
    while (r.pos < r.len) {
      const tag = r.uint32();
      if (tag >>> 3 === 1) base = BaseAccount.decode(r.bytes());
      else r.skipType(tag & 7);
    }
    if (!base) throw new Error("EthAccount without base_account");
    return { address: base.address, pubkey: null, accountNumber: Number(base.accountNumber), sequence: Number(base.sequence) };
  }
  return accountFromAny(any);
}

// Build, sign and broadcast a tx from an eth_secp256k1 key (SIGN_MODE_DIRECT).
export async function signAndBroadcastEth(client, registry, key, msgs, { gas = 200000, gasPrice = 10, denom = "umec", memo = "" } = {}) {
  const chainId = await client.getChainId();
  const acct = await client.getAccount(key.address);
  if (!acct) throw new Error(`account ${key.address} not found (fund it first)`);
  const body = registry.encodeTxBody({ messages: msgs, memo });
  const fee = [{ denom, amount: String(Math.ceil(gas * gasPrice)) }];
  const authInfo = makeAuthInfoBytes([{ pubkey: ethPubkeyAny(key.pubCompressed), sequence: acct.sequence }], fee, gas, undefined, undefined);
  const signDoc = makeSignDoc(body, authInfo, chainId, acct.accountNumber);
  const sig = signEthDirect(key.priv, signDoc);
  const raw = TxRaw.encode({ bodyBytes: body, authInfoBytes: authInfo, signatures: [sig] }).finish();
  return client.broadcastTx(raw);
}

export const b64 = toBase64;
