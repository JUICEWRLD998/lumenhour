/** A mask holds one bit for each minute of an hour. Bit 0 is the first minute. */
export const MINUTES = 60;
export const FULL = (1n << 60n) - 1n;

/** What one phone noted: the minutes it was awake, and which of those had power. */
export interface Seen {
  seen: bigint;
  lit: bigint;
}

export const bit = (mask: bigint, minute: number) => ((mask >> BigInt(minute)) & 1n) === 1n;

export function maskOf(test: (minute: number) => boolean): bigint {
  let mask = 0n;
  for (let m = 0; m < MINUTES; m++) if (test(m)) mask |= 1n << BigInt(m);
  return mask;
}

export function count(mask: bigint): number {
  let n = 0;
  for (let m = 0; m < MINUTES; m++) if (bit(mask, m)) n++;
  return n;
}

export interface Decided {
  lit: bigint;
  /** Minutes the phones decided. In the others the last state stood. */
  sure: bigint;
  /** State of the house after the last minute. */
  state: boolean;
}

/**
 * The house rule, the same one the contract applies: the state changes only when at least two
 * phones are awake and more of them agree than disagree.
 */
export function decide(before: boolean, phones: Seen[]): Decided {
  let state = before;
  let lit = 0n;
  let sure = 0n;
  for (let m = 0; m < MINUTES; m++) {
    const awake = phones.filter((p) => bit(p.seen, m));
    const on = awake.filter((p) => bit(p.lit, m)).length;
    const off = awake.length - on;
    if (awake.length >= 2 && on !== off) {
      state = on > off;
      sure |= 1n << BigInt(m);
    }
    if (state) lit |= 1n << BigInt(m);
  }
  return { lit, sure, state };
}
