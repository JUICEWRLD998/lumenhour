import { Keypair } from "@stellar/stellar-sdk";
import { expect, test } from "vitest";
import { findRooms, roomCode, toCode, type RoomId } from "../lib/code.ts";
import { newPhoneKey, publicKey } from "../lib/phone.ts";
import { MOST_ROOMS, WAIT, decodePlan, encodePlan, shareOf, unfair, type Plan } from "../lib/plan.ts";

const room = async (): Promise<RoomId> => ({ phone: await publicKey(await newPhoneKey()), payer: Keypair.random().publicKey() });
const rooms = (n: number) => Promise.all(Array.from({ length: n }, room));
const plan = (list: RoomId[], more: Partial<Plan> = {}): Plan => ({
  house: 123456, seller: Keypair.random().publicKey(), price: 1_000_000n, minute: 60, start: 1_798_400_000,
  hours: 48, wait: WAIT, until: 987_654, rooms: list, ...more,
});

test("room codes are found in a pasted chat, once each and in order", async () => {
  const [a, b] = await rooms(2) as [RoomId, RoomId];
  const chat = `[21:04] Ada: My room code for Lumenhour: ${roomCode(a)}\n[21:05] Bola: here ${roomCode(b)}.\nAda: again ${roomCode(a)}`;
  expect(findRooms(chat)).toEqual([a, b]);
});

test("a cut-off code and an old short code are not taken for a room", async () => {
  const [a] = await rooms(1) as [RoomId];
  expect(findRooms(roomCode(a).slice(0, 129))).toEqual([]);
  expect(findRooms(toCode(a.phone))).toEqual([]);
});

test("a plan survives its link, with 3 rooms and with the most rooms", async () => {
  for (const n of [3, MOST_ROOMS]) {
    const p = plan(await rooms(n));
    expect(decodePlan(encodePlan(p))).toEqual(p);
  }
});

test("links that could never open a house are refused", async () => {
  const three = await rooms(3);
  const good = encodePlan(plan(three));
  expect(decodePlan(good)).not.toBeNull();
  expect(decodePlan(good.slice(0, -7))).toBeNull();
  expect(decodePlan("")).toBeNull();
  expect(decodePlan("not a plan!")).toBeNull();
  expect(decodePlan(encodePlan(plan(three.slice(0, 2))))).toBeNull();
  expect(decodePlan(encodePlan(plan([three[0]!, three[1]!, three[1]!])))).toBeNull();
  expect(decodePlan(encodePlan(plan(three, { seller: three[0]!.payer })))).toBeNull();
  for (const bad of [{ hours: 0 }, { hours: 9_000 }, { minute: 0 }, { minute: 61 }, { wait: 90_000 }]) {
    expect(decodePlan(encodePlan(plan(three, bad)))).toBeNull();
  }
  expect(decodePlan(encodePlan(plan(await rooms(MOST_ROOMS + 1))))).toBeNull();
});

test("a room does not agree to terms that could take its money", async () => {
  const p = plan(await rooms(3));
  const [me, other] = p.rooms as [RoomId, RoomId];
  const before = p.start - 60;
  const ledger = p.until - 12;
  const why = (more: Partial<Plan>, phone: Uint8Array | null = me.phone, now = before, atLedger = ledger) =>
    unfair({ ...p, ...more }, me.payer, phone, now, atLedger);
  expect(why({})).toBeNull();
  expect(unfair(p, p.seller, null, before, ledger)).toBeNull();
  expect(why({ until: ledger + 12 + 60 })).toBeNull();
  expect(why({}, other.phone)).toMatch(/another phone/);
  expect(why({}, null)).toMatch(/another phone/);
  expect(why({ minute: 1 })).toMatch(/real hours/);
  expect(why({ wait: 0 })).toMatch(/real hours/);
  expect(why({}, me.phone, p.start)).toMatch(/start time/);
  expect(why({ until: ledger })).toMatch(/expired/);
  expect(why({ until: ledger + 12 + 500 })).toMatch(/after the start/);
  expect(unfair(p, Keypair.random().publicKey(), me.phone, before, ledger)).toMatch(/not part/);
});

test("a room puts in the price of every minute", () => {
  expect(shareOf({ price: 1_000_000n, hours: 48 })).toBe(1_000_000n * 60n * 48n);
});
