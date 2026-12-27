/**
 * Many random hours on testnet, to find mistakes that planned cases miss.
 * npm run many -- <houses> <hours>
 *
 * For every hour we make up when the light was really on. Each phone sees that truth with faults: one
 * may lie or sit on a loose plug, one may sleep or stay silent. The contract must find the truth.
 * Half of the hours are quiet: the light stays on, only the faulty phone says otherwise, and nothing
 * may happen. Every result is written down, right or wrong.
 */
import { appendFileSync } from "node:fs";
import { closeHour, type Hour } from "../lib/chain.ts";
import { FULL, count, maskOf, type Seen } from "../lib/minutes.ts";
import { openTestHouse, signAll, sleep, until } from "../lib/simulate.ts";
import { sayError } from "../src/format.ts";

const houses = Number(process.argv[2] ?? 2);
const hours = Number(process.argv[3] ?? 2);
const ROOMS = 5;
const dice = (n: number) => Math.floor(Math.random() * n);

/** One or two cuts at random minutes. */
function cuts(): bigint {
  const from = dice(50);
  const long = 1 + dice(25);
  const second = dice(60);
  return maskOf((m) => !(m >= from && m < from + long) && !(dice(2) === 0 && m === second));
}

function phones(truth: bigint): (Seen | null)[] {
  const faulty = dice(ROOMS);
  const away = (faulty + 1 + dice(ROOMS - 1)) % ROOMS;
  const kind = dice(3);
  return Array.from({ length: ROOMS }, (_, room) => {
    if (room === faulty) {
      const said = kind === 0 ? FULL ^ truth : kind === 1 ? FULL : maskOf((m) => m < 30);
      return { seen: FULL, lit: said };
    }
    if (room === away) {
      if (kind === 0) return null;
      const seen = maskOf(() => dice(3) > 0);
      return { seen, lit: truth & seen };
    }
    return { seen: FULL, lit: truth };
  });
}

let right = 0;
let all = 0;
async function live(i: number) {
  await sleep(i * 1500);
  const h = await openTestHouse(ROOMS, { hours, wait: 5 });
  for (let hour = 0; hour < hours; hour++) {
    const quiet = dice(2) === 0;
    const truth = quiet ? FULL : cuts();
    const reports = await signAll(h, hour, phones(truth));
    await until(h.terms.start + (hour + 1) * 60 + 6);
    const closed = await closeHour(h.payers[0]!, h.id, reports);
    const found: Hour = closed.value;
    const ok = found.lit === truth && found.paid === h.terms.price * BigInt(count(truth) * ROOMS);
    all++;
    if (ok) right++;
    appendFileSync("data/random-hours.jsonl", JSON.stringify({
      at: new Date().toISOString(), house: h.id, hour, kind: quiet ? "quiet" : "cut", ok,
      truth: count(truth), found: count(found.lit), truthMask: truth.toString(16), foundMask: found.lit.toString(16),
      ms: closed.ms, fee: closed.fee, tx: closed.hash,
    }) + "\n");
  }
}
const ends = await Promise.allSettled(Array.from({ length: houses }, (_, i) => live(i)));
for (const e of ends) {
  if (e.status === "rejected") {
    console.log(`A house stopped: ${sayError(e.reason)}`);
    appendFileSync("data/random-hours.jsonl", JSON.stringify({ at: new Date().toISOString(), kind: "stopped", ok: false, why: sayError(e.reason) }) + "\n");
  }
}
console.log(`${right} of ${all} random hours were right`);
process.exitCode = right === all && ends.every((e) => e.status === "fulfilled") ? 0 : 1;
