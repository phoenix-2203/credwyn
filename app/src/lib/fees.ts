// Every transaction on ME Hub pays a small network fee from the same wallet (at least 10 000 umec; a Credwyn
// transaction costs a few times that). Keep this much back when a form fills in or checks "everything in the
// wallet", so the transaction doesn't fail for want of the fee. The mock has no fees.
export const NETWORK_FEE_RESERVE_UMEC = 1_000_000n; // 0.01 MEC

export const feeReserve = (mode: "mock" | "real"): bigint => (mode === "real" ? NETWORK_FEE_RESERVE_UMEC : 0n);

/** What a wallet can put into a transaction after keeping the network fee back. */
export const spendable = (balance: string | bigint, mode: "mock" | "real"): bigint => {
  const left = BigInt(balance) - feeReserve(mode);
  return left > 0n ? left : 0n;
};
