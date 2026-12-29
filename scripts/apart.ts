/**
 * Three rooms and a seller who never share a key. npm run apart
 * Each signs the same plan with its own account, as four separate devices would. Then we try to change the plan.
 */
import { Refused, closeHour, newAccount, networkTime, readHouse, txLink } from "../lib/chain.ts";
import { FULL, count, maskOf } from "../lib/minutes.ts";
import { newPhoneKey, publicKey } from "../lib/phone.ts";
import { agree, agreed, decodePlan, encodePlan, makePlan, openPlan, shareOf, signers, type Plan } from "../lib/plan.ts";
import { signAll, until } from "../lib/simulate.ts";

let failed = 0;
const check = (what: string, ok: boolean, link = "") => {
  if (!ok) failed++;
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${link && `\n        ${link}`}`);
};
const refused = (attempt: Promise<unknown>, reason: RegExp) =>
  attempt.then(() => false, (e) => (e instanceof Refused || e instanceof Error) && reason.test(e.message));

const [seller, stranger, ...payers] = await Promise.all(Array.from({ length: 5 }, newAccount));
const phones = await Promise.all(payers.map(newPhoneKey));
const start = await networkTime() + 45;
const made = await makePlan({
  seller: seller!.publicKey(), price: 1000n, minute: 1, start, hours: 1, wait: 5,
  rooms: await Promise.all(payers.map(async (p, i) => ({ phone: await publicKey(phones[i]!), payer: p.publicKey() }))),
});
const link = encodePlan(made);
const plan = decodePlan(link)!;
console.log(`House ${plan.house}. The plan is a link of ${link.length} letters.\n`);
check("The link says the same as the plan", encodePlan(plan) === link && plan.seller === made.seller);

const own = (i: number) => plan.rooms[i]!.phone;
check("A room does not agree when the plan lists another phone for it",
  await refused(agree(payers[0]!, plan, own(1), true), /another phone/));
check("A room does not agree to minutes that last a second, except in a test like this",
  await refused(agree(payers[0]!, plan, own(0)), /real hours/));
check("A room does not agree when signatures stay valid long after the start time",
  await refused(agree(payers[0]!, { ...plan, until: plan.until + 10_000 }, own(0), true), /after the start/));
await Promise.all([agree(seller!, plan, null, true), agree(payers[0]!, plan, own(0), true), agree(payers[1]!, plan, own(1), true)]);
const early = await agreed(plan);
check(`3 of 4 agreed, and the house cannot open yet`, early.size === 3 && await refused(openPlan(stranger!, plan, early), /Not everybody/));
await agree(payers[2]!, plan, own(2), true);
const all = await agreed(plan);
check("Everybody agreed, each with its own account", signers(plan).every((s) => all.has(s)));

const dearer: Plan = { ...plan, price: plan.price * 2n };
check("After the price is changed, no signature counts", (await agreed(dearer)).size === 0);
check("The old signatures cannot open the dearer plan", await refused(openPlan(stranger!, dearer, all), /match/));

const opened = await openPlan(stranger!, plan, all);
const house = await readHouse(plan.house);
check("A stranger's device sends it, and the house opens", house.seller === plan.seller && house.rooms.every((r, i) =>
  r.payer === plan.rooms[i]!.payer && r.left === shareOf(plan)), txLink(opened.hash));
check("The same signatures cannot open it twice", await refused(openPlan(stranger!, plan, all), /taken|sign/));

const cut = maskOf((m) => m < 40);
const reports = await signAll({ id: plan.house, phones }, 0, [{ seen: FULL, lit: cut }, { seen: FULL, lit: cut }, { seen: FULL, lit: FULL }]);
await until(start + 66);
const closed = await closeHour(stranger!, plan.house, reports);
const after = await readHouse(plan.house);
check(`${count(closed.value.lit)} minutes paid, and the rest went back to each room's own account`,
  count(closed.value.lit) === 40 && after.rooms.every((r) => r.left === 0n), txLink(closed.hash));

console.log(failed ? `\nFAILED: ${failed}` : "\nPASS");
process.exitCode = failed ? 1 : 0;
