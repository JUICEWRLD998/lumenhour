/**
 * Works closed hours out again from the phones' signatures.
 * npm run verify <house> ...   from the ledger, which keeps the reports for about a week, or else from data/
 * npm run verify               from the signed hours kept in data/, which needs no network
 */
import { readdirSync } from "node:fs";
import { CONTRACT, houseStory, readHouse, txLink, type HourStory } from "../lib/chain.ts";
import { readArchive } from "../lib/archive.ts";
import { count } from "../lib/minutes.ts";
import { recompute } from "../lib/verify.ts";

interface Result { id: number; from: string; closed: HourStory[]; wrong: string[] }

async function fromLedger(id: number): Promise<Result> {
  try {
    const house = await readHouse(id);
    const hours = await houseStory(id, Number(house.start));
    const closed = hours.filter((h) => h.closed);
    const wrong = await recompute(id, house, hours, CONTRACT);
    if (closed.length < house.next && kept.includes(id)) return fromFiles(id);
    if (closed.length !== house.next) wrong.push(`${house.next} hours are closed, but the ledger's events show ${closed.length}`);
    return { id, from: "the ledger", closed, wrong };
  } catch (e) {
    if (kept.includes(id)) return fromFiles(id);
    throw e;
  }
}

async function fromFiles(id: number): Promise<Result> {
  const a = readArchive(id)!;
  return { id, from: "data/", closed: a.hours, wrong: await recompute(id, a, a.hours, a.contract) };
}

/** Names the phones that did not see what the house decided. */
const others = (h: HourStory) => h.reports
  .filter((r) => r.lit !== h.closed!.lit)
  .map((r) => `room ${r.room + 1} said ${count(r.lit)} lit and ${count(r.seen & ~r.lit)} dark`).join(", ");

const kept = readdirSync("data").flatMap((f) => /^house-(\d+)\.json$/.exec(f)?.[1] ?? []).map(Number);
const asked = process.argv.slice(2).map(Number);
if (asked.some((n) => !Number.isInteger(n) || n < 0)) {
  console.error("Which house? For example: npm run verify 357584");
  process.exit(2);
}
const results = await Promise.all(asked.length ? asked.map(fromLedger) : kept.map(fromFiles));
for (const { id, from, closed, wrong } of results) {
  const reports = closed.reduce((n, h) => n + h.reports.length, 0);
  console.log(`\nHouse ${id}: ${closed.length} closed hours, ${reports} signed reports checked, from ${from}`);
  for (const h of closed) {
    console.log(`  hour ${h.hour}: ${count(h.closed!.lit)} lit minutes, ${h.reports.length} phones  ${txLink(h.closed!.tx)}`);
    if (others(h)) console.log(`          ${others(h)}`);
  }
  for (const w of wrong) console.log(`  WRONG  ${w}`);
}
const bad = results.length === 0 || results.some((r) => r.wrong.length > 0 || r.closed.length === 0);
console.log(bad ? "\nFAILED" : "\nPASS");
process.exitCode = bad ? 1 : 0;
