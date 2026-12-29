import { CONTRACT, type HourStory } from "./chain.ts";
import { FULL, bit, count, decide } from "./minutes.ts";
import { checkReport } from "./phone.ts";

/** Works every closed hour of a house out again from the phones' signed reports. Returns what is wrong. */
export async function recompute(
  id: number, house: { price: bigint; rooms: { phone: Uint8Array }[] }, hours: HourStory[], contract = CONTRACT,
): Promise<string[]> {
  const wrong: string[] = [];
  let state = false;
  for (const [i, h] of hours.filter((x) => x.closed).entries()) {
    if (h.hour !== i) return [...wrong, `hour ${i} is missing`];
    const closed = h.closed!;
    for (const r of h.reports) {
      if ((r.seen & ~FULL) !== 0n || (r.lit & ~r.seen) !== 0n) {
        wrong.push(`hour ${h.hour}, room ${r.room}: claims impossible minutes`);
      }
      const key = house.rooms[r.room]?.phone;
      const ok = key && (await checkReport(new Uint8Array(key), { contract, house: id, hour: h.hour, room: r.room }, r));
      if (!ok) wrong.push(`hour ${h.hour}, room ${r.room}: the signature is not the phone's`);
    }
    if (new Set(h.reports.map((r) => r.room)).size !== h.reports.length) wrong.push(`hour ${h.hour}: a room reported twice`);
    if (closed.phones !== h.reports.length) {
      // A room whose money ran out may still report, but the contract does not count its phone. Plans
      // cannot get here, because every room pays for all hours at the start.
      wrong.push(`hour ${h.hour}: ${h.reports.length} phones reported and ${closed.phones} counted, so it cannot be worked out here`);
      state = bit(closed.lit, 59);
      continue;
    }
    const ours = decide(state, h.reports);
    state = ours.state;
    if (ours.lit !== closed.lit) wrong.push(`hour ${h.hour}: the lit minutes differ`);
    if (ours.sure !== closed.sure) wrong.push(`hour ${h.hour}: the decided minutes differ`);
    if (closed.paid < 0n || closed.paid > house.price * BigInt(house.rooms.length * count(ours.lit))) {
      wrong.push(`hour ${h.hour}: too much was paid`);
    }
  }
  return wrong;
}

/** Money a flat price would have charged active rooms across these hours, minus what was actually paid. */
export function notCharged(
  house: { price: bigint; rooms: { until: number }[] },
  hours: { hour: number; paid: bigint }[],
): bigint {
  let flat = 0n;
  let paid = 0n;
  for (const h of hours) {
    const active = house.rooms.filter((r) => h.hour < r.until).length;
    flat += house.price * 60n * BigInt(active);
    paid += h.paid;
  }
  return flat > paid ? flat - paid : 0n;
}
