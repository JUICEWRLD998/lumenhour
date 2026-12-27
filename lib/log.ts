import { MINUTES, maskOf, type Seen } from "./minutes.ts";

/**
 * What one phone noticed. The key is the number of the minute since 1970. The value says how much
 * the phone looked during that minute and how much of that it had power, in looks or in seconds.
 */
export type Log = Record<number, { looks: number; on: number }>;

/** Adds one look. `minute` is the length of a minute in seconds. */
export function look(log: Log, atMs: number, minute: number, power: boolean): void {
  add(log, Math.floor(atMs / 1000 / minute), 1, power);
}

/** A time without a gap in which the charger did not change, in milliseconds since 1970. */
export interface Span {
  from: number;
  to: number;
  on: boolean;
}

/** Adds a span: every minute it touches gets the seconds that belong to it. */
export function fill(log: Log, { from, to, on }: Span, minute: number): void {
  const length = minute * 1000;
  while (from < to) {
    const key = Math.floor(from / length);
    const until = Math.min(to, (key + 1) * length);
    add(log, key, (until - from) / 1000, on);
    from = until;
  }
}

function add(log: Log, key: number, weight: number, power: boolean): void {
  const entry = (log[key] ??= { looks: 0, on: 0 });
  entry.looks += weight;
  if (power) entry.on += weight;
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
