/**
 * Writes the results table in the README from the ledger and from data/. Nothing in it is typed by hand.
 * Real homes are listed in data/houses.json as { "house": 123456, "place": "Lagos, Nigeria" }.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { txLink } from "../lib/chain.ts";
import { collect, readArchive } from "../lib/archive.ts";
import { FULL, MINUTES, bit, count, decide, type Decided } from "../lib/minutes.ts";
import { recompute } from "../lib/verify.ts";

const START = "<!-- results: written by npm run table -->";
const END = "<!-- /results -->";

const homes: { house: number; place: string }[] = JSON.parse(readFileSync("data/houses.json", "utf8"));
const rows: string[] = [];
let bad = 0;
for (const { house, place } of homes) {
  const a = await collect(house);
  const wrong = await recompute(house, a, a.hours, a.contract);
  if (wrong.length) { bad++; console.error(`House ${house}: ${wrong.join("; ")}`); }
  // Every closed hour with at least three phones counts. The others are shown, not hidden.
  const counted = a.hours.filter((h) => h.reports.length >= 3);
  const lit = counted.reduce((n, h) => n + count(h.closed!.lit), 0);
  let before = false;
  let ended = 0;
  let alone = 0;
  let one = false;
  for (const h of a.hours) {
    for (let m = 0; m < MINUTES; m++) {
      const on = bit(h.closed!.lit, m);
      if (before && !on) ended++;
      before = on;
    }
    // What room 1 would have decided by itself.
    const first = h.reports.find((r) => r.room === 0);
    const own: Decided = first ? decide(one, [first, first]) : { lit: one ? FULL : 0n, sure: 0n, state: one };
    one = own.state;
    if (counted.includes(h)) alone += count(own.lit ^ h.closed!.lit);
  }
  const flat = counted.length * MINUTES;
  rows.push(`| [${house}](https://lumenhour.vercel.app/#/house/${house}), ${place} | ${counted.length} | ${flat} | ${lit} | ${flat - lit} | ${ended} | ${alone} | ${a.hours.length - counted.length} |`);
}

interface Run { kind: "quiet" | "cut" | "stopped"; ok: boolean; house: number; truth: number; ms: number; fee?: number; tx: string }
const log = "data/random-hours.jsonl";
const runs: Run[] = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
const of = (kind: Run["kind"]) => runs.filter((r) => r.kind === kind);
const score = (list: Run[]) => `${list.filter((r) => r.ok).length} of ${list.length}`;
const times = runs.filter((r) => r.ms).map((r) => r.ms).sort((x, y) => x - y);
const fees = runs.flatMap((r) => r.fee ?? []).sort((x, y) => x - y);
const last = runs.findLast((r) => r.tx);

// The plain alternatives on the same hours: a flat price, and believing one phone, tried with every room in turn.
const flatOver = runs.reduce((n, r) => n + (r.tx ? MINUTES - r.truth : 0), 0);
let trusted = 0;
let fooled = 0;
for (const id of new Set(runs.filter((r) => r.tx).map((r) => r.house))) {
  const a = readArchive(id);
  if (!a) throw new Error(`House ${id} is not in data/. Run: npm run collect ${id}`);
  a.rooms.forEach((_, room) => {
    let state = false;
    for (const h of a.hours) {
      const said = h.reports.find((r) => r.room === room);
      const own: Decided = said ? decide(state, [said, said]) : { lit: state ? FULL : 0n, sure: 0n, state };
      state = own.state;
      trusted++;
      if (own.lit !== h.closed!.lit) fooled++;
    }
  });
}

const text = [
  START,
  "**Real homes:** " + (homes.length === 0 ? "none yet." : [
    "",
    "",
    "| House | Hours | Minutes a flat price charges | Minutes Lumenhour charged | Not charged | Cuts | Minutes one phone alone gets wrong | Hours with too few phones |",
    "|---|---|---|---|---|---|---|---|",
    ...rows,
  ].join("\n")),
  "",
  "**Simulated rooms, real contract.** A script makes up when the light was on, and five phones report it. One of them lies or sits on a",
  "loose plug, and often another one sleeps. The contract then has to find the true minutes. This tests the code. It cannot show that real",
  "phones behave this well. At least three of the five phones are always honest and awake, so a miss would mean a bug.",
  "",
  "| | Result |",
  "|---|---|",
  `| Hours with a cut, right to the minute | ${score(of("cut"))} |`,
  `| Hours without a cut, where the faulty phone must change nothing | ${score(of("quiet"))} |`,
  `| The same hours if a single phone decided, tried with each room in turn | ${trusted - fooled} of ${trusted} |`,
  `| Dark minutes that a flat price would have charged each room for | ${flatOver} |`,
  `| Houses that stopped because of the network or our code | ${of("stopped").length} |`,
  `| Time to close and pay an hour | ${times.length ? `${(times[times.length >> 1]! / 1000).toFixed(1)} s median, ${(times.at(-1)! / 1000).toFixed(1)} s slowest` : "no runs yet"} |`,
  ...(fees.length ? [`| Network fee to close and pay an hour for five rooms, median of ${fees.length} hours | ${(fees[fees.length >> 1]! / 1e7).toFixed(3)} XLM |`] : []),
  "",
  `Every hour, right or wrong, is in [\`${log}\`](${log}) with its transaction.${last ? ` [The last one](${txLink(last.tx)}).` : ""}`,
  END,
].join("\n");

const readme = readFileSync("README.md", "utf8");
const [from, to] = [readme.indexOf(START), readme.indexOf(END)];
if (from < 0 || to < 0) throw new Error(`Put these two lines in README.md first:\n${START}\n${END}`);
writeFileSync("README.md", readme.slice(0, from) + text + readme.slice(to + END.length));
console.log(text);
process.exitCode = bad ? 1 : 0;
