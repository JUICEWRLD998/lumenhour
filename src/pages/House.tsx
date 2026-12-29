import { Button, Skeleton } from "@heroui/react";
import type { Keypair } from "@stellar/stellar-sdk";
import { useCallback, useEffect, useState } from "react";
import {
  closeHour, deliverHouse, houseStory, leaveHouse, networkTime, readHour, readHouse, stopHouse, txLink,
  type Hour, type House, type HourStory,
} from "../../lib/chain.ts";
import { FULL, count } from "../../lib/minutes.ts";
import type { Report } from "../../lib/phone.ts";
import { notCharged, recompute } from "../../lib/verify.ts";
import { knownAccount, type Role } from "../accounts.ts";
import { Ask } from "../Ask.tsx";
import { clock, coins, day, sayError } from "../format.ts";
import { HourLine } from "../HourLine.tsx";
import { Figure, Problem, Receipt } from "../ui.tsx";

type Row = Hour & { hour: number; tx?: string; reports?: Report[] };
interface Audit { hours: number; reports: number; wrong: string[] }
const SHOWN = 72;
const BATCH = 8;
/** The contract's mark for a room that has not left. */
const STAYS = 0xffffffff;

async function fetchHouse(id: number): Promise<{ house: House; rows: Row[]; story: HourStory[]; now: number; audit: Audit | null }> {
  const [house, now] = await Promise.all([readHouse(id), networkTime()]);
  const story = await houseStory(id, Number(house.start));
  const rows: Row[] = story.flatMap((h) => h.closed ? [{ ...h.closed, hour: h.hour, reports: h.reports }] : []);
  // The network forgets events after about a week. The contract still has the hours.
  const known = new Set(rows.map((r) => r.hour));
  const older = Array.from({ length: house.next }, (_, i) => i).filter((i) => !known.has(i)).slice(-SHOWN);
  for (let i = 0; i < older.length; i += BATCH) {
    const chunk = older.slice(i, i + BATCH);
    const found = await Promise.all(chunk.map(async (hour) => ({ hour, kept: await readHour(id, hour) })));
    for (const { hour, kept } of found) if (kept) rows.push({ ...kept, hour });
  }
  const closedStory = story.filter((h) => h.closed);
  let audit: Audit | null = null;
  if (house.next > 0 && closedStory.length === house.next) {
    const wrong = await recompute(id, house, story);
    const reports = closedStory.reduce((n, h) => n + h.reports.length, 0);
    audit = { hours: closedStory.length, reports, wrong };
  }
  return { house, rows: rows.sort((a, b) => b.hour - a.hour), story, now, audit };
}

export function HousePage({ id }: { id: number }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchHouse>> | null>(null);
  const [problem, setProblem] = useState("");
  const [closing, setClosing] = useState(false);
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

  const { house, rows, story, now, audit } = data;
  const hourLength = 60 * house.minute;
  const start = Number(house.start);
  const minutes = rows.reduce((n, r) => n + count(r.lit), 0);
  const paid = rows.reduce((n, r) => n + r.paid, 0n);
  const left = house.rooms.reduce((n, r) => n + r.left, 0n);
  const held = left + house.owed;
  const saved = notCharged(house, rows);
  const over = house.next >= house.hours;
  const seller = !over && mine.seller?.publicKey() === house.seller ? mine.seller : null;
  const caller = mine.seller ?? mine.room;
  const myRoom = house.rooms.findIndex((r) => r.payer === mine.room?.publicKey());
  const canLeave = !over && house.rooms[myRoom]?.until === STAYS;
  const early = now < start;
  const nextEnd = start + (house.next + 1) * hourLength;
  const pending = story.find((h) => h.hour === house.next && !h.closed);
  const takesPart = (r: House["rooms"][number]) => house.next < r.until && (house.price === 0n || r.left > 0n);
  const activeNext = house.rooms.filter(takesPart).length;
  const reportedNext = new Set(
    (pending?.reports ?? []).filter((r) => { const rm = house.rooms[r.room]; return rm && takesPart(rm); }).map((r) => r.room),
  ).size;
  const canClose = !over && !!caller && now >= nextEnd && (reportedNext >= activeNext || now >= nextEnd + house.wait);
  const deliverable = !!caller && (house.owed > 0n || house.rooms.some((r) => r.left > 0n && (over || house.next >= r.until)));
  const withReports = rows.filter((r) => r.reports && r.reports.length > 0);
  const partial = rows.length < house.next;

  const doClose = async () => {
    if (!caller) return;
    setClosing(true);
    setProblem("");
    try {
      await closeHour(caller, id, []);
      await refresh();
    } catch (e) {
      setProblem(sayError(e));
    }
    setClosing(false);
  };

  return (
    <div className="grid gap-10">
      <header className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1>House {id}</h1>
          <div className="flex flex-wrap gap-2">
            {deliverable && (
              <Ask label="Send waiting money" title={`Send waiting money for house ${id}?`}
                text="Retries any payment to the seller or refund to a finished room that could not be delivered earlier."
                act={() => deliverHouse(caller, id).then(refresh)} />
            )}
            {seller && (
              <Ask label="End the house" title={`End house ${id}?`}
                text={early ? "It has not started, so every room gets all its money back at once. This cannot be undone."
                  : "The hour that is running is still paid by the minute. After it closes, every room gets its unspent money back. This cannot be undone."}
                act={() => stopHouse(seller, id).then(refresh)} />
            )}
          </div>
        </div>
        <p className="text-muted">
          {house.rooms.length} rooms, {coins(house.price * 60n)} for an hour of light in each.{" "}
          {over ? "This house is finished." : `${house.next} of ${house.hours} hours are closed.`}
          {house.minute < 60 && " A test house: one second stands for one minute."}
        </p>
      </header>

      <dl className="m-0 grid grid-cols-2 gap-6 border-y border-rule py-6 sm:grid-cols-4">
        <Figure name="Minutes with light" note={rows.length > 0 && `of ${rows.length * 60}${partial ? ` (last ${rows.length} hours)` : ""}`}>
          {minutes.toLocaleString("en")}
        </Figure>
        <Figure name="Seller got">{coins(paid)}</Figure>
        <Figure name="Not charged" note="compared with a flat price">{coins(saved)}</Figure>
        <Figure name={over ? "Still held" : "Held for the rooms"} note={house.owed > 0n ? `includes ${coins(house.owed)} owed to seller` : undefined}>
          {coins(held)}
        </Figure>
      </dl>

      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2>Hours</h2>
          {canClose && (
            <Button size="sm" variant="tertiary" isPending={closing} onPress={doClose}>
              {closing ? "Closing hour" : `Close hour ${house.next + 1}`}
            </Button>
          )}
        </div>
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
        {audit && audit.wrong.length === 0 && (
          <p className="text-sm text-muted">
            Verified in this browser: {audit.reports} signed phone {audit.reports === 1 ? "report" : "reports"} across{" "}
            {audit.hours} {audit.hours === 1 ? "hour" : "hours"} match the contract.
          </p>
        )}
        {audit && audit.wrong.length > 0 && (
          <Problem>Browser verification found a mismatch: {audit.wrong.join("; ")}</Problem>
        )}
        {withReports.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer py-1 text-muted hover:text-ink">Inspect signed phone reports</summary>
            <div className="mt-3 grid gap-5 rounded-lg border border-rule bg-cotton p-4 sm:p-5">
              {withReports.slice(0, 12).map((r) => (
                <div key={r.hour} className="grid gap-2">
                  <div className="flex flex-wrap justify-between gap-2 font-medium">
                    <span className="num">{day(start + r.hour * hourLength)}, {clock(start + r.hour * hourLength)}</span>
                    <span className="num text-muted">House decided {count(r.lit)} lit minutes</span>
                  </div>
                  <ul className="m-0 grid list-none gap-2 p-0">
                    {[...r.reports!].sort((a, b) => a.room - b.room).map((rep) => {
                      const differs = ((rep.lit ^ r.lit) & rep.seen) !== 0n;
                      return (
                        <li key={rep.room} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-3">
                          <span className={differs ? "font-medium" : "text-muted"}>Room {rep.room + 1}</span>
                          <HourLine seen={rep.seen} lit={rep.lit} />
                          <span className="num text-right text-muted">
                            {count(rep.lit)} lit, {count(rep.seen & ~rep.lit)} dark
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </details>
        )}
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
                <td className="py-3">
                  {room.until !== STAYS
                    ? (house.next >= room.until ? "Has left" : "Leaving after this hour")
                    : rows[0]?.reports
                      ? (rows[0].reports.some((r) => r.room === i) ? "Phone reported" : "Phone was silent")
                      : "Nothing yet"}
                </td>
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
