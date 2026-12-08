import { formatMec } from "@credwyn/client";

export const mec = (umec: string | bigint, decimals = 4) => `${formatMec(umec, decimals)} MEC`;

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const dateTimeFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const day = (seconds: number) => dateFmt.format(new Date(seconds * 1000));
export const dayTime = (seconds: number) => dateTimeFmt.format(new Date(seconds * 1000));

/** "in 6 days", "in 3 hours", "2 days ago" between two chain times (seconds). */
export function relative(target: number, now: number): string {
  const d = target - now;
  const abs = Math.abs(d);
  const unit = abs >= 86_400 ? [Math.round(abs / 86_400), "day"] as const
    : abs >= 3_600 ? [Math.round(abs / 3_600), "hour"] as const
    : [Math.max(1, Math.round(abs / 60)), "minute"] as const;
  const text = `${unit[0]} ${unit[1]}${unit[0] === 1 ? "" : "s"}`;
  return d >= 0 ? `in ${text}` : `${text} ago`;
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
export const durationLabel = (seconds: number) =>
  seconds >= 86_400 ? plural(Math.round(seconds / 86_400), "day")
  : seconds >= 3_600 ? plural(Math.round(seconds / 3_600), "hour")
  : plural(Math.round(seconds / 60), "minute");
