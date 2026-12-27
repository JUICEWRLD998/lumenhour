/** One short house on testnet with five simulated phones: opens, closes one hour, checks every balance. */
import { CONTRACT, Refused, TEST_TOKEN, clockOffset, closeHour, newAccount, openHouse, readHouse, sendReport, server, txLink } from "../lib/chain.ts";
import { FULL, count, decide, maskOf } from "../lib/minutes.ts";
import { newPhoneKey, publicKey, signReport } from "../lib/phone.ts";

const check = (what: string, ok: boolean) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) process.exitCode = 1;
};
const refused = async (what: string, code: number | null, call: Promise<unknown>) =>
  check(`refused: ${what}`, await call.then(() => false, (e) => e instanceof Refused && e.code === code));

console.log("clock offset", await clockOffset());
const keys = await Promise.all(Array.from({ length: 6 }, newAccount));
const [seller, ...payers] = keys as [typeof keys[0], ...typeof keys];
const phones = await Promise.all(payers.map(newPhoneKey));
const start = Number((await server.getLatestLedger()).closeTime) + 12;
const amount = 1_000_000n;
const price = 1_000n;
const rooms = await Promise.all(phones.map(async (p, i) =>
  ({ payer: payers[i]!.publicKey(), phone: await publicKey(p), amount })));
const opened = await openHouse(seller, { token: TEST_TOKEN, price, minute: 1, start, hours: 1, wait: 0 }, rooms, payers);
console.log(`house ${opened.value} opened in ${opened.ms} ms, fee ${opened.fee}: ${txLink(opened.hash)}`);

const lit = maskOf((m) => m < 20 || m >= 37);
const said = phones.map((_, i) => ({ seen: FULL, lit: i === 4 ? FULL : lit }));
const reports = await Promise.all(phones.map((p, i) =>
  signReport(p, { contract: CONTRACT, house: opened.value, hour: 0, room: i }, said[i]!)));
await refused("an hour that is not over", 9, closeHour(seller, opened.value, reports));
while (Number((await server.getLatestLedger()).closeTime) < start + 60) await new Promise((r) => setTimeout(r, 1000));
await refused("a report edited after signing", null, sendReport(seller, opened.value, 0, { ...reports[4]!, lit: 0n }));
const closed = await closeHour(payers[0]!, opened.value, reports);
console.log(`closed in ${closed.ms} ms, fee ${closed.fee}: ${txLink(closed.hash)}`);
const model = decide(false, said);
check(`lit minutes ${count(closed.value.lit)} equal the model's ${count(model.lit)}`, closed.value.lit === model.lit);
check("43 minutes, against the phone that lied", count(closed.value.lit) === 43);
check("paid for exactly those", closed.value.paid === 43n * price * 5n);
const house = await readHouse(opened.value);
check("unspent money went back", house.rooms.every((r) => r.left === 0n) && house.owed === 0n);
await refused("closing a house that ended", 8, closeHour(seller, opened.value, []));
