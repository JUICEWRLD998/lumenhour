import { expect, it } from "vitest";
import { CONTRACT, type HourStory } from "../lib/chain.ts";
import { FULL, count, decide, maskOf } from "../lib/minutes.ts";
import { newPhoneKey, publicKey, signReport } from "../lib/phone.ts";
import { notCharged, recompute } from "../lib/verify.ts";

async function honestHour() {
  const keys = await Promise.all([newPhoneKey(), newPhoneKey(), newPhoneKey()]);
  const rooms = await Promise.all(keys.map(async (k) =>
    ({ payer: "", phone: await publicKey(k), left: 1n, until: 0xffffffff })));
  const said = { seen: FULL, lit: maskOf((m) => m < 40) };
  const reports = await Promise.all(keys.map((k, room) =>
    signReport(k, { contract: CONTRACT, house: 5, hour: 0, room }, said)));
  const { lit, sure } = decide(false, reports);
  const closed = { lit, sure, phones: 3, paid: 10n * BigInt(count(lit)) * 3n, tx: "", at: "" };
  return { house: { price: 10n, rooms }, hours: [{ hour: 0, reports, closed }] satisfies HourStory[] };
}

it("accepts an honest hour", async () => {
  const { house, hours } = await honestHour();
  expect(await recompute(5, house, hours)).toEqual([]);
});

it("notices every way an hour can be wrong", async () => {
  const { house, hours } = await honestHour();
  const [h] = hours as [typeof hours[0] & object];
  const [r, ...rest] = h.reports;
  const spoiled: [string, HourStory[]][] = [
    ["signature", [{ ...h, reports: [{ ...r!, lit: 0n }, ...rest] }]],
    ["impossible", [{ ...h, reports: [{ ...r!, seen: 1n, lit: 3n }, ...rest] }]],
    ["twice", [{ ...h, reports: [...h.reports, r!] }]],
    ["lit minutes", [{ ...h, closed: { ...h.closed, lit: FULL } }]],
    ["decided minutes", [{ ...h, closed: { ...h.closed, sure: 0n } }]],
    ["too much", [{ ...h, closed: { ...h.closed, paid: 10_000n } }]],
    ["too much", [{ ...h, closed: { ...h.closed, paid: 1_500n } }]],
    ["too much", [{ ...h, closed: { ...h.closed, paid: -1n } }]],
    ["counted", [{ ...h, closed: { ...h.closed, phones: 2 } }]],
    ["missing", [{ ...h, hour: 1 }]],
  ];
  for (const [word, story] of spoiled) expect((await recompute(5, house, story)).join()).toContain(word);
  expect((await recompute(6, house, hours)).join()).toContain("signature");
});

it("computes uncharged money only across active rooms", () => {
  const STAYS = 0xffffffff;
  const house = {
    price: 10n,
    rooms: [{ until: 1 }, { until: STAYS }, { until: STAYS }, { until: STAYS }],
  };
  // Hour 0: 4 active rooms, 40 lit minutes -> paid 1600, flat 2400 -> 800 not charged.
  // Hour 1: room 0 has left, 3 active rooms, 60 lit minutes -> paid 1800, flat 1800 -> 0 not charged.
  expect(notCharged(house, [
    { hour: 0, paid: 1_600n },
    { hour: 1, paid: 1_800n },
  ])).toBe(800n);
  expect(notCharged({ price: 0n, rooms: house.rooms }, [{ hour: 0, paid: 0n }])).toBe(0n);
});
