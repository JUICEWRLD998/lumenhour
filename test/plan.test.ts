import { Keypair } from "@stellar/stellar-sdk";
import { expect, test } from "vitest";
import { findRooms, roomCode, toCode, type RoomId } from "../lib/code.ts";
import { newPhoneKey, publicKey } from "../lib/phone.ts";
import { decodePlan, encodePlan, shareOf, type Plan } from "../lib/plan.ts";

const room = async (): Promise<RoomId> => ({ phone: await publicKey(await newPhoneKey()), payer: Keypair.random().publicKey() });
const rooms = (n: number) => Promise.all(Array.from({ length: n }, room));
const plan = (list: RoomId[], more: Partial<Plan> = {}): Plan => ({
  house: 123456, seller: Keypair.random().publicKey(), price: 1_000_000n, minute: 60, start: 1_798_400_000,
  hours: 48, wait: 21_600, until: 987_654, rooms: list, ...more,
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

test("a plan survives its link, with 3 and with 40 rooms", async () => {
  for (const n of [3, 40]) {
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
  expect(decodePlan(encodePlan(plan(three, { hours: 0 })))).toBeNull();
});

test("a room puts in the price of every minute", () => {
  expect(shareOf({ price: 1_000_000n, hours: 48 })).toBe(1_000_000n * 60n * 48n);
});
