import { Skeleton } from "@heroui/react";
import type { Keypair } from "@stellar/stellar-sdk";
import { useCallback, useEffect, useState } from "react";
import {
  houseStory, leaveHouse, readHour, readHouse, stopHouse, txLink, type Hour, type House,
} from "../../lib/chain.ts";
import { FULL, count } from "../../lib/minutes.ts";
import { knownAccount, type Role } from "../accounts.ts";
import { Ask } from "../Ask.tsx";
import { clock, coins, day, sayError } from "../format.ts";
import { HourLine } from "../HourLine.tsx";
import { Figure, Problem, Receipt } from "../ui.tsx";

type Row = Hour & { hour: number; tx?: string; rooms?: number[] };
const SHOWN = 72;
/** The contract's mark for a room that has not left. */
const STAYS = 0xffffffff;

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
  /** This browser's own accounts, when it has them. */
  const [mine, setMine] = useState<Record<Role, Keypair | null>>({ seller: null, room: null });

  const refresh = useCallback(() => fetchHouse(id).then(
    (d) => { setData(d); setProblem(""); },
    (e) => setProblem(sayError(e)),
  ), [id]);
  useEffect(() => {
    void refresh();
    void Promise.all([knownAccount("seller"), knownAccount("room")])
      .then(([seller, room]) => setMine({ seller, room }), () => undefined);
    const timer = setInterval(refresh, 30_000);
    return () => clearInterval(timer);
  }, [id, refresh]);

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
  const seller = !over && mine.seller?.publicKey() === house.seller ? mine.seller : null;
  const myRoom = house.rooms.findIndex((r) => r.payer === mine.room?.publicKey());
  const canLeave = !over && house.rooms[myRoom]?.until === STAYS;
  const early = Date.now() / 1000 < start;
  const nextEnd = start + (house.next + 1) * hourLength;

  return (
    <div className="grid gap-10">
      <header className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1>House {id}</h1>
          {seller && (
            <Ask label="End the house" title={`End house ${id}?`}
              text={early ? "It has not started, so every room gets all its money back at once. This cannot be undone."
                : "The hour that is running is still paid by the minute. After it closes, every room gets its unspent money back. This cannot be undone."}
              act={() => stopHouse(seller, id).then(refresh)} />
          )}
        </div>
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
            {over ? "This house ended before its first hour. All the money went back."
              : `${early ? `The house starts ${day(start)}, ${clock(start)}. ` : ""}No hour is closed yet. The first one ends at ${clock(nextEnd)}, and closes when every phone has reported.`}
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
              {canLeave && <th className="py-2"><span className="visually-hidden">Leave</span></th>}
            </tr>
          </thead>
          <tbody>
            {house.rooms.map((room, i) => (
              <tr key={i} className="border-b border-rule">
                <td className="py-3">{i + 1}{i === myRoom && " (you)"}</td>
                <td className="py-3">{room.until !== STAYS ? "Has left" : rows[0]?.rooms ? (rows[0].rooms.includes(i) ? "Phone reported" : "Phone was silent") : "Nothing yet"}</td>
                <td className="py-3 text-right">{coins(room.left)}</td>
                {canLeave && (
                  <td className="py-1 pl-3 text-right">
                    {i === myRoom && (
                      <Ask label="Leave" title={`Leave house ${id}?`}
                        text={early ? "It has not started, so this room gets all its money back at once. This cannot be undone."
                          : "This room still pays for the hour that is running. After that hour closes, its unspent money comes back. This cannot be undone."}
                        act={() => leaveHouse(mine.room!, id, i).then(refresh)} />
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {problem && <Problem>{problem}. Showing what was last read.</Problem>}
    </div>
  );
}
