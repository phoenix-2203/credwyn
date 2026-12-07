// MEC <-> umec. 1 MEC = 10^8 umec (ME Hub denom metadata, exponent 8). All maths in BigInt.
export const UMEC_PER_MEC = 100_000_000n;
const DECIMALS = 8;

/** "150000000" umec -> "1.5" MEC (trailing zeros trimmed, at most `maxDecimals` shown). */
export function formatMec(umec: string | bigint, maxDecimals = 4): string {
  const v = BigInt(umec);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const whole = abs / UMEC_PER_MEC;
  let frac = (abs % UMEC_PER_MEC).toString().padStart(DECIMALS, "0").slice(0, maxDecimals).replace(/0+$/, "");
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${wholeStr}${frac ? "." + frac : ""}`;
}

/** "1.5" MEC -> "150000000" umec. Throws on bad input or more than 8 decimals. */
export function parseMec(mec: string): string {
  const s = mec.trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error("Enter an amount like 2 or 2.5");
  const [w, f = ""] = s.split(".");
  if (f.length > DECIMALS) throw new Error("MEC has at most 8 decimal places");
  return (BigInt(w) * UMEC_PER_MEC + BigInt(f.padEnd(DECIMALS, "0"))).toString();
}

export const bps = (amount: string | bigint, basisPoints: number): bigint =>
  (BigInt(amount) * BigInt(basisPoints)) / 10_000n;
