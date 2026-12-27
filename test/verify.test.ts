import { expect, it } from "vitest";
import { CONTRACT, type HourStory } from "../lib/chain.ts";
import { FULL, count, decide, maskOf } from "../lib/minutes.ts";
import { newPhoneKey, publicKey, signReport } from "../lib/phone.ts";
import { recompute } from "../lib/verify.ts";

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
    ["twice", [{ ...h, reports: [...h.reports, r!] }]],
    ["lit minutes", [{ ...h, closed: { ...h.closed, lit: FULL } }]],
    ["decided minutes", [{ ...h, closed: { ...h.closed, sure: 0n } }]],
    ["too much", [{ ...h, closed: { ...h.closed, paid: 10_000n } }]],
    ["counted", [{ ...h, closed: { ...h.closed, phones: 2 } }]],
    ["missing", [{ ...h, hour: 1 }]],
  ];
  for (const [word, story] of spoiled) expect((await recompute(5, house, story)).join()).toContain(word);
  expect((await recompute(6, house, hours)).join()).toContain("signature");
});
