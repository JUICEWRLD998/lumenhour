import { CONTRACT, type HourStory } from "./chain.ts";
import { decide } from "./minutes.ts";
import { checkReport } from "./phone.ts";

/** Works every closed hour of a house out again from the phones' signed reports. Returns what is wrong. */
export async function recompute(
  id: number, house: { price: bigint; rooms: { phone: Uint8Array }[] }, hours: HourStory[], contract = CONTRACT,
): Promise<string[]> {
  const wrong: string[] = [];
  let state = false;
  for (const [i, h] of hours.entries()) {
    if (h.hour !== i) return [...wrong, `hour ${i} is missing`];
    if (!h.closed) break;
    for (const r of h.reports) {
      const key = house.rooms[r.room]?.phone;
      const ok = key && (await checkReport(new Uint8Array(key), { contract, house: id, hour: h.hour, room: r.room }, r));
      if (!ok) wrong.push(`hour ${h.hour}, room ${r.room}: the signature is not the phone's`);
    }
    if (new Set(h.reports.map((r) => r.room)).size !== h.reports.length) wrong.push(`hour ${h.hour}: a room reported twice`);
    const ours = decide(state, h.reports);
    state = ours.state;
    if (ours.lit !== h.closed.lit) wrong.push(`hour ${h.hour}: the lit minutes differ`);
    if (ours.sure !== h.closed.sure) wrong.push(`hour ${h.hour}: the decided minutes differ`);
    if (h.closed.paid > house.price * BigInt(house.rooms.length * 60)) wrong.push(`hour ${h.hour}: too much was paid`);
  }
  return wrong;
}
