import { Skeleton } from "@heroui/react";
import { useEffect, useState } from "react";
import { houseStory, readHour, readHouse, txLink, type Hour, type House } from "../../lib/chain.ts";
import { FULL, count } from "../../lib/minutes.ts";
import { clock, coins, day, sayError } from "../format.ts";
import { HourLine } from "../HourLine.tsx";
import { Figure, Problem, Receipt } from "../ui.tsx";

type Row = Hour & { hour: number; tx?: string; rooms?: number[] };
const SHOWN = 72;

async function fetchHouse(id: number): Promise<{ house: House; rows: Row[] }> {
  const house = await readHouse(id);
  const story = await houseStory(id, Number(house.start));
  const rows: Row[] = story.flatMap((h) => h.closed ? [{ ...h.closed, hour: h.hour, rooms: h.reports.map((r) => r.room) }] : []);
  // The network forgets events after about a week. The contract still has the hours.
  const known = new Set(rows.map((r) => r.hour));
  const older = Array.from({ length: house.next }, (_, i) => i).filter((i) => !known.has(i)).slice(-SHOWN);
  for (const hour of older) {
    const kept = await readHour(id, hour);
    if (kept) rows.push({ ...kept, hour });
  }
  return { house, rows: rows.sort((a, b) => b.hour - a.hour) };
}

export function HousePage({ id }: { id: number }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchHouse>> | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let gone = false;
    const refresh = () => fetchHouse(id).then(
      (d) => { if (!gone) { setData(d); setProblem(""); } },
      (e) => { if (!gone) setProblem(sayError(e)); },
    );
    void refresh();
    const timer = setInterval(refresh, 30_000);
    return () => { gone = true; clearInterval(timer); };
  }, [id]);

  if (!data) {
    return (
      <div className="grid gap-8">
        <h1>House {id}</h1>
        {problem ? <Problem>{problem}. Check the house number, or try again in a minute.</Problem> : (
          <div className="grid gap-4" aria-label="Loading">
            <Skeleton className="h-16 w-full rounded-lg" />
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
          </div>
        )}
      </div>
    );
  }

  const { house, rows } = data;
  const hourLength = 60 * house.minute;
  const start = Number(house.start);
  const minutes = rows.reduce((n, r) => n + count(r.lit), 0);
  const paid = rows.reduce((n, r) => n + r.paid, 0n);
  const left = house.rooms.reduce((n, r) => n + r.left, 0n);
  const over = house.next >= house.hours;
  const nextEnd = start + (house.next + 1) * hourLength;

  return (
    <div className="grid gap-10">
      <header className="grid gap-2">
        <h1>House {id}</h1>
        <p className="text-muted">
          {house.rooms.length} rooms, {coins(house.price * 60n)} for an hour of light in each.{" "}
          {over ? "This house is finished." : `${house.next} of ${house.hours} hours are closed.`}
          {house.minute < 60 && " A test house: one second stands for one minute."}
        </p>
      </header>

      <dl className="m-0 grid grid-cols-2 gap-6 border-y border-rule py-6 sm:grid-cols-4">
        <Figure name="Minutes with light" note={rows.length > 0 && `of ${rows.length * 60}`}>{minutes.toLocaleString("en")}</Figure>
        <Figure name="Seller got">{coins(paid)}</Figure>
        <Figure name="Not charged" note="compared with a flat price">
          {coins(house.price * BigInt(rows.length * 60 * house.rooms.length) - paid)}
        </Figure>
        <Figure name={over ? "Still held" : "Held for the rooms"}>{coins(left)}</Figure>
      </dl>

      <section className="grid gap-3">
        <h2>Hours</h2>
        {rows.length === 0 ? (
          <p className="text-muted">
            No hour is closed yet. The first one ends at {clock(nextEnd)}, and closes when every phone has reported.
          </p>
        ) : (
          <ul className="m-0 list-none border-t border-rule p-0">
            {rows.slice(0, SHOWN).map((r) => (
              <li key={r.hour} className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-2 border-b border-rule py-4 sm:grid-cols-[9rem_1fr_6rem_6rem_4rem]">
                <span className="num text-sm">
                  {day(start + r.hour * hourLength)}, {clock(start + r.hour * hourLength)}
                </span>
                <span className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto">
                  <HourLine seen={FULL} lit={r.lit} sure={r.sure} label={`${count(r.lit)} of 60 minutes with light, ${count(r.sure)} decided by the phones`} />
                </span>
                <span className="num text-right text-sm">{count(r.lit)} minutes</span>
                <span className="num text-sm font-medium sm:text-right">{coins(r.paid)}</span>
                <span className="text-right text-sm">{r.tx && <Receipt href={txLink(r.tx)} />}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted">Tall ticks had light. Thin ticks are minutes with too few phones, where the last state stands.</p>
      </section>

      <section className="grid gap-3">
        <h2>Rooms</h2>
        <table className="num w-full text-left text-sm">
          <thead className="text-muted">
            <tr className="border-b border-rule">
              <th className="py-2 font-normal">Room</th>
              <th className="py-2 font-normal">Last closed hour</th>
              <th className="py-2 text-right font-normal">Money left</th>
            </tr>
          </thead>
          <tbody>
            {house.rooms.map((room, i) => (
              <tr key={i} className="border-b border-rule">
                <td className="py-3">{i + 1}</td>
                <td className="py-3">{rows[0]?.rooms ? (rows[0].rooms.includes(i) ? "Phone reported" : "Phone was silent") : "Nothing yet"}</td>
                <td className="py-3 text-right">{coins(room.left)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {problem && <Problem>{problem}. Showing what was last read.</Problem>}
    </div>
  );
}
