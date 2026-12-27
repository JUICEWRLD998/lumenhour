import { describe, expect, it } from "vitest";
import { hourOf, look, type Log } from "../lib/log.ts";
import { FULL, count, decide, maskOf } from "../lib/minutes.ts";
import { checkReport, lowS, newPhoneKey, publicKey, signReport } from "../lib/phone.ts";

const phone = (lit: bigint, seen = FULL) => ({ seen, lit });

describe("the house rule", () => {
  it("needs two phones to change anything", () => {
    expect(decide(true, [phone(0n)])).toEqual({ lit: FULL, sure: 0n, state: true });
    expect(decide(true, [phone(0n), phone(0n)])).toEqual({ lit: 0n, sure: FULL, state: false });
  });
  it("lets the last state stand on a tie", () => {
    expect(decide(true, [phone(0n), phone(FULL)]).lit).toBe(FULL);
    expect(decide(false, [phone(0n), phone(FULL)]).lit).toBe(0n);
  });
  it("outvotes one phone that lies", () => {
    const dark = maskOf((m) => m < 10);
    expect(count(decide(false, [phone(dark), phone(dark), phone(FULL)]).lit)).toBe(10);
  });
});

describe("the minute log", () => {
  it("leaves out minutes in which the phone slept", () => {
    const log: Log = {};
    look(log, 3_600_000, 60, true);
    look(log, 3_600_000 + 5 * 60_000, 60, false);
    expect(hourOf(log, 3600, 60, 0)).toEqual({ seen: 1n | (1n << 5n), lit: 1n });
    expect(hourOf(log, 3600, 60, 1)).toEqual({ seen: 0n, lit: 0n });
  });
  it("calls a minute lit when power was on for most of it", () => {
    const log: Log = {};
    for (const on of [true, true, false]) look(log, 0, 60, on);
    for (const on of [true, false]) look(log, 60_000, 60, on);
    expect(hourOf(log, 0, 60, 0).lit).toBe(1n);
  });
});

describe("signed reports", () => {
  const at = { contract: "CCBSKSWZA5OHGJHIF3SRHICSSKFOUJZKABCAZJWFNOZORGOZYMFUPFRF", house: 1, hour: 2, room: 3 };
  it("hold for one room, hour and house only, with the low signature Stellar wants", async () => {
    const key = await newPhoneKey();
    const mine = await publicKey(key);
    for (let i = 0; i < 20; i++) {
      const r = await signReport(key, at, phone(5n));
      expect(lowS(r.sig)).toEqual(r.sig);
      expect(await checkReport(mine, at, r)).toBe(true);
      expect(await checkReport(mine, { ...at, hour: 3 }, r)).toBe(false);
      expect(await checkReport(mine, { ...at, room: 4 }, r)).toBe(false);
      expect(await checkReport(mine, at, { ...r, lit: 4n })).toBe(false);
    }
  });
});
