import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CONTRACT, houseStory, readHouse, type HourStory } from "./chain.ts";
import { fromCode, toCode } from "./code.ts";

/**
 * Signed hours kept in this repository. The network forgets events after about a week, and with
 * this copy every hour can still be worked out again from the phones' signatures.
 */
export interface Archive {
  contract: string;
  house: number;
  price: bigint;
  start: number;
  minute: number;
  rooms: { phone: Uint8Array }[];
  hours: HourStory[];
}

const file = (house: number) => `data/house-${house}.json`;

export function readArchive(house: number): Archive | null {
  if (!existsSync(file(house))) return null;
  const a = JSON.parse(readFileSync(file(house), "utf8"));
  return {
    ...a,
    price: BigInt(a.price),
    rooms: a.phones.map((p: string) => ({ phone: fromCode(p) })),
    hours: a.hours.map((h: any) => ({
      hour: h.hour,
      reports: h.reports.map((r: any) => ({ room: r.room, seen: BigInt(r.seen), lit: BigInt(r.lit), sig: fromCode(r.sig) })),
      closed: { ...h.closed, lit: BigInt(h.closed.lit), sure: BigInt(h.closed.sure), paid: BigInt(h.closed.paid) },
    })),
  };
}

export function writeArchive(a: Archive): void {
  mkdirSync("data", { recursive: true });
  const { rooms, hours, ...rest } = a;
  const lines = hours.map((h) => JSON.stringify(
    { ...h, reports: h.reports.map((r) => ({ ...r, sig: toCode(r.sig) })) },
    (_, v) => (typeof v === "bigint" ? v.toString() : v),
  ));
  const head = JSON.stringify({ ...rest, price: a.price.toString(), phones: rooms.map((r) => toCode(r.phone)) }, null, 1);
  writeFileSync(file(a.house), `${head.slice(0, -2)},\n "hours": [\n${lines.join(",\n")}\n ]\n}\n`);
}

/** Adds what the ledger tells about a house to our copy, and returns the copy. */
export async function collect(id: number): Promise<Archive> {
  const kept = readArchive(id);
  const house = await readHouse(id);
  const news = (await houseStory(id, Number(house.start))).filter((h) => h.closed);
  const hours = new Map((kept?.hours ?? []).map((h) => [h.hour, h]));
  for (const h of news) hours.set(h.hour, h);
  const archive: Archive = {
    contract: CONTRACT, house: id, price: house.price, start: Number(house.start), minute: house.minute,
    rooms: house.rooms.map((r) => ({ phone: new Uint8Array(r.phone) })),
    hours: [...hours.values()].sort((a, b) => a.hour - b.hour),
  };
  writeArchive(archive);
  return archive;
}
