import { MINUTES, bit, count, type Seen } from "../lib/minutes.ts";

/**
 * One hour as 60 ticks: tall while there was power, short while there was none, a dot where
 * nobody knows yet. `sure` marks the minutes the phones decided; the others are drawn thinner.
 */
export function HourLine({ seen, lit, sure, tall = false, label }: Seen & { sure?: bigint; tall?: boolean; label?: string }) {
  const height = tall ? 56 : 24;
  return (
    <svg role="img" viewBox={`0 0 300 ${height}`} preserveAspectRatio="none" className={`w-full ${tall ? "h-14" : "h-6"}`}
      aria-label={label ?? `${count(lit)} of ${count(seen)} minutes with power`}>
      {Array.from({ length: MINUTES }, (_, m) => {
        const known = bit(seen, m);
        const on = bit(lit, m);
        const h = !known ? 2 : on ? height : height * 0.3;
        const thin = known && sure !== undefined && !bit(sure, m);
        return (
          <rect key={m} x={m * 5 + (thin ? 1.75 : 0.75)} y={height - h} width={thin ? 1.5 : 3.5} height={h}
            className={!known ? "fill-rule" : on ? "fill-power" : "fill-off"} />
        );
      })}
    </svg>
  );
}
