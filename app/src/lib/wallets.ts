// Wallets for the real chain (P7). Keplr signs with plain secp256k1 (coin type 118), which ME Hub accepts.
// The test wallet keeps its recovery phrase in this tab only (sessionStorage): for devnet and testnet test wallets.
import { DirectSecp256k1HdWallet, type OfflineSigner } from "@cosmjs/proto-signing";
import type { Deployment } from "@credwyn/client";

const TEST_KEY = "credwyn.testwallet";

type Keplr = {
  experimentalSuggestChain(info: unknown): Promise<void>;
  enable(chainId: string): Promise<void>;
  getOfflineSigner(chainId: string): OfflineSigner;
};

export function keplrAvailable(): boolean {
  return typeof window !== "undefined" && !!(window as unknown as { keplr?: Keplr }).keplr;
}

export async function connectKeplr(dep: Deployment): Promise<OfflineSigner> {
  const keplr = (window as unknown as { keplr?: Keplr }).keplr;
  if (!keplr) throw new Error("Keplr isn't installed in this browser.");
  const mec = { coinDenom: "MEC", coinMinimalDenom: "umec", coinDecimals: 8 };
  await keplr.experimentalSuggestChain({
    chainId: dep.chain_id,
    chainName: dep.network === "testnet" ? "ME Hub testnet" : `ME Hub ${dep.network}`,
    rpc: dep.rpc,
    rest: dep.rest,
    bip44: { coinType: 118 },
    bech32Config: {
      bech32PrefixAccAddr: "me", bech32PrefixAccPub: "mepub", bech32PrefixValAddr: "mevaloper",
      bech32PrefixValPub: "mevaloperpub", bech32PrefixConsAddr: "mevalcons", bech32PrefixConsPub: "mevalconspub",
    },
    currencies: [mec],
    feeCurrencies: [{ ...mec, gasPriceStep: { low: 0.1, average: 0.1, high: 0.2 } }],
    stakeCurrency: mec,
  });
  await keplr.enable(dep.chain_id);
  return keplr.getOfflineSigner(dep.chain_id);
}

export async function testWalletFrom(mnemonic: string): Promise<OfflineSigner> {
  const w = await DirectSecp256k1HdWallet.fromMnemonic(mnemonic.trim().replace(/\s+/g, " "), { prefix: "me" });
  try { sessionStorage.setItem(TEST_KEY, mnemonic.trim()); } catch { /* tab-only convenience */ }
  return w;
}

export async function newTestWallet(): Promise<{ signer: OfflineSigner; mnemonic: string }> {
  const w = await DirectSecp256k1HdWallet.generate(24, { prefix: "me" });
  try { sessionStorage.setItem(TEST_KEY, w.mnemonic); } catch { /* tab-only convenience */ }
  return { signer: w, mnemonic: w.mnemonic };
}

export function savedTestMnemonic(): string | null {
  try { return sessionStorage.getItem(TEST_KEY); } catch { return null; }
}

export function forgetTestWallet() {
  try { sessionStorage.removeItem(TEST_KEY); } catch { /* ignore */ }
}
