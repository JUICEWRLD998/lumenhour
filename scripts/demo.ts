/**
 * The one command: three short houses on Stellar testnet, and everything we could think of to cheat them.
 * Needs no wallet and no key. One second stands for one minute, so an hour takes a minute.
 */
import {
  CONTRACT, Refused, UNITS, closeHour, contractLink, openHouse, readHouse, sendReport, txLink,
} from "../lib/chain.ts";
import { FULL, bit, count, decide, maskOf, type Seen } from "../lib/minutes.ts";
import { publicKey, signReport } from "../lib/phone.ts";
import { openTestHouse, signAll, until } from "../lib/simulate.ts";

let failed = 0;
const check = (what: string, ok: boolean, link = "") => {
  if (!ok) failed++;
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${link && `\n        ${link}`}`);
};
/** Passes only when the contract itself refused, for the reason we expected. */
async function cheat(what: string, reason: RegExp, attempt: Promise<unknown>) {
  const said = await attempt.then(() => "it was accepted", (e) => e instanceof Refused ? e.message : `broken: ${e}`);
  check(`${what}: refused, "${said.split("\n")[0]}"`, reason.test(said));
}
const line = (lit: bigint) => Array.from({ length: 60 }, (_, m) => (bit(lit, m) ? "|" : ".")).join("");
const phone = (lit: bigint, seen = FULL): Seen => ({ seen, lit: lit & seen });

const cuts = maskOf((m) => m < 20 || m >= 37);
const evening = maskOf((m) => m >= 15);
const cases: { name: string; said: (Seen | null)[]; lit: number }[] = [
  { name: "Two cuts would be paid by a flat price. One phone swears the light never went.", lit: 43,
    said: [phone(cuts), phone(cuts), phone(cuts), phone(cuts), phone(FULL)] },
  { name: "A battery dies during the cut, and one room never reports.", lit: 45,
    said: [phone(evening), phone(evening, maskOf((m) => m < 6)), phone(evening), null, phone(evening)] },
  { name: "Only one phone is awake, and it says lit. One phone never decides, so nobody pays.", lit: 0,
    said: [phone(FULL), null, null, null, null] },
];

console.log(`Lumenhour on Stellar testnet: ${contractLink(CONTRACT)}`);
console.log("Opening three houses of five simulated rooms. Each lives for one hour of 60 seconds.\n");
const houses = await Promise.all(cases.map(() => openTestHouse(5, { wait: 5 })));
const [a] = houses as [typeof houses[0], ...typeof houses];
const signed = await Promise.all(houses.map((h, i) => signAll(h, 0, cases[i]!.said)));
const good = signed[0]!;

console.log("Cheating, while the hour runs and after it");
const rooms = await Promise.all(a.payers.map(async (p, i) =>
  ({ payer: p.publicKey(), phone: await publicKey(a.phones[i]!), amount: 1000n })));
const [stranger] = houses[1]!.payers;
await Promise.all([
  cheat("The seller adds an invented room that nobody signed for", /has to sign did not/, openHouse(a.seller, a.terms,
    [...rooms, { payer: stranger!.publicKey(), phone: await publicKey(houses[1]!.phones[0]!), amount: 1000n }], a.payers)),
  cheat("The same phone sits in two rooms", /listed twice/,
    openHouse(houses[1]!.seller, a.terms, [...rooms.slice(0, 4), { ...rooms[0]!, payer: rooms[4]!.payer }], a.payers)),
  cheat("The hour is closed before it is over", /not over/, closeHour(houses[2]!.seller, a.id, good)),
]);
await until(a.terms.start + 60);
const as = (room: number, key: number, house = a.id, hour = 0) =>
  signReport(a.phones[key]!, { contract: CONTRACT, house, hour, room }, phone(0n));
const post = async (r: Promise<Awaited<ReturnType<typeof as>>> | typeof good[0], by: number) =>
  sendReport(a.payers[by]!, a.id, 0, await r);
await Promise.all([
  cheat("A report is edited after signing", /did not sign/, post({ ...good[0]!, lit: 0n }, 0)),
  cheat("Room 2 signs in the name of room 1", /did not sign/, post(as(0, 1), 1)),
  cheat("A report from another house is used here", /did not sign/, post(as(0, 0, a.id + 1), 2)),
  cheat("A report from another hour is used here", /did not sign/, post(as(0, 0, a.id, 1), 3)),
  cheat("A phone claims power in minutes it slept through", /impossible/, post({ ...good[0]!, seen: 1n, lit: 3n }, 4)),
]);

console.log("\nClosing each house");
await until(Math.max(...houses.map((h) => h.terms.start)) + 66);
await Promise.all(houses.map(async (h, i) => {
  const { name, said, lit } = cases[i]!;
  const closed = await closeHour(h.payers[0]!, h.id, signed[i]!);
  const model = decide(false, said.filter((s) => s !== null));
  const after = await readHouse(h.id);
  const paid = closed.value.paid;
  console.log(`\n  House ${h.id}. ${name}\n        ${line(closed.value.lit)}`);
  check(`${count(closed.value.lit)} of 60 minutes were lit, as planned`, count(closed.value.lit) === lit);
  check("the same minutes come out of our own copy of the rule", closed.value.lit === model.lit);
  check(`the seller got ${Number(paid) / Number(UNITS)} and every unspent coin went back`,
    paid === BigInt(lit) * h.terms.price * 5n && after.rooms.every((r) => r.left === 0n) && after.owed === 0n,
    txLink(closed.hash));
}));

console.log(`\n${failed ? `FAILED: ${failed} checks` : "PASS"}. Work the hours out again: npm run verify ${houses.map((h) => h.id).join(" ")}`);
process.exitCode = failed ? 1 : 0;
