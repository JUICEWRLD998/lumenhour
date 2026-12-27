import { MINUTES, maskOf, type Seen } from "./minutes.ts";

/**
 * What one phone noticed. The key is the number of the minute since 1970, the value counts how
 * often the phone looked during that minute and how often it had power.
 */
export type Log = Record<number, { looks: number; on: number }>;

/** Adds one look. `minute` is the length of a minute in seconds. */
export function look(log: Log, atMs: number, minute: number, power: boolean): void {
  const key = Math.floor(atMs / 1000 / minute);
  const entry = (log[key] ??= { looks: 0, on: 0 });
  entry.looks++;
  if (power) entry.on++;
}

/** One hour of a house, as this phone saw it. A minute counts as lit if power was on for most of it. */
export function hourOf(log: Log, start: number, minute: number, hour: number): Seen {
  const first = Math.floor(start / minute) + hour * MINUTES;
  const seen = maskOf((m) => (log[first + m]?.looks ?? 0) > 0);
  const lit = maskOf((m) => {
    const entry = log[first + m];
    return !!entry && entry.on * 2 > entry.looks;
  });
  return { seen, lit };
}
