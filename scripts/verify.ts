/** Recomputes closed hours from the phones' signed reports on the ledger: npm run verify <house> [<house> ...] */
import { CONTRACT, contractLink, houseStory, readHouse, txLink } from "../lib/chain.ts";
import { count } from "../lib/minutes.ts";
import { recompute } from "../lib/verify.ts";

const ids = process.argv.slice(2).map(Number);
if (ids.length === 0 || ids.some((n) => !Number.isInteger(n) || n < 0)) {
  console.error("Which house? For example: npm run verify 3");
  process.exit(2);
}
console.log(contractLink(CONTRACT));
const results = await Promise.all(ids.map(async (id) => {
  const house = await readHouse(id);
  const hours = await houseStory(id, Number(house.start));
  const closed = hours.filter((h) => h.closed);
  const wrong = await recompute(id, house, hours);
  if (closed.length !== house.next) wrong.push(`${house.next} hours are closed, but ${closed.length} were found`);
  return { id, closed, wrong };
}));
for (const { id, closed, wrong } of results) {
  const reports = closed.reduce((n, h) => n + h.reports.length, 0);
  console.log(`\nHouse ${id}: ${closed.length} closed hours, ${reports} signed reports checked`);
  for (const h of closed) console.log(`  hour ${h.hour}: ${count(h.closed!.lit)} lit minutes, ${h.reports.length} phones  ${txLink(h.closed!.tx)}`);
  for (const w of wrong) console.log(`  WRONG  ${w}`);
}
const bad = results.some((r) => r.wrong.length > 0 || r.closed.length === 0);
console.log(bad ? "\nFAILED" : "\nPASS");
process.exitCode = bad ? 1 : 0;
