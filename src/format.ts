import { UNITS } from "../lib/chain.ts";

/** Money with at most two decimals, or more for very small amounts. The test token is testnet XLM. */
export function coins(amount: bigint): string {
  const n = Number(amount) / Number(UNITS);
  return `${n.toLocaleString("en", { maximumFractionDigits: n !== 0 && Math.abs(n) < 0.1 ? 4 : 2 })} XLM`;
}

export const minutes = (n: number) => `${n} ${n === 1 ? "minute" : "minutes"}`;

export const clock = (seconds: number) =>
  new Date(seconds * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export const day = (seconds: number) =>
  new Date(seconds * 1000).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

export const sayError = (e: unknown) => {
  const text = e instanceof Error ? e.message : String(e);
  return text.charAt(0).toUpperCase() + text.slice(1);
};
