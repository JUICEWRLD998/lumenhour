import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Refused, type House } from "../lib/chain.ts";
import { FULL, bit, count, decide, maskOf, type Seen } from "../lib/minutes.ts";
import { publicKey, type Report } from "../lib/phone.ts";
import { Meter, type MeterView, type Outside } from "../src/meter.ts";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const START = Date.UTC(2026, 11, 27, 18) / 1000;
const PRICE = 10n;
const STAYS = 0xffffffff;
vi.setConfig({ testTimeout: 30_000 });

const PAYER = Keypair.random();
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const refuse = (code: number): never => { throw new Refused(`Error(Contract, #${code})`); };
/** Minutes `from` to `to` of an hour, without `to`. */
const span = (from: number, to: number) => maskOf((m) => m >= from && m < to);

/** The contract's rules for reports and closing, with a ledger that takes a few seconds. */
class Contract {
  next = 0;
  lit = false;
  gone = false;
  closed: { lit: bigint; phones: number }[] = [];
  reports = new Map<string, Seen>();
  sent: { hour: number; at: number }[] = [];
  rooms = Array.from({ length: 3 }, () => ({ payer: "", phone: new Uint8Array(), left: PRICE * 60n * 48n, until: STAYS }));

  constructor(public hours = 48, readonly wait = 6 * 3600) {}

  private over = (hour: number) => Date.now() / 1000 >= START + (hour + 1) * 3600;

  house(): House {
    if (this.gone) refuse(1);
    return {
      seller: "", token: "", price: PRICE, minute: 60, start: BigInt(START), owed: 0n, hours: this.hours, wait: this.wait,
      next: this.next, lit: this.lit, rooms: this.rooms.map((r) => ({ ...r })),
    };
  }

  private checkReport(hour: number, room: number) {
    if (hour < this.next) refuse(10);
    if (hour >= this.hours) refuse(8);
    if (!this.over(hour)) refuse(9);
    if (hour >= this.rooms[room]!.until) refuse(13);
  }

  report(hour: number, room: number, said: Seen) {
    this.checkReport(hour, room);
    const key = `${hour}/${room}`;
    if (!this.reports.has(key)) this.reports.set(key, { seen: said.seen, lit: said.lit });
  }

  private checkClose() {
    if (this.next >= this.hours) refuse(8);
    if (!this.over(this.next)) refuse(9);
    const expected = this.rooms.filter((r) => this.next < r.until).length;
    if (this.heard().length < expected && Date.now() / 1000 < START + (this.next + 1) * 3600 + this.wait) refuse(12);
  }

  private heard = () => this.rooms.flatMap((_, room) => this.reports.get(`${this.next}/${room}`) ?? []);

  close() {
    this.checkClose();
    const phones = this.heard();
    const { lit, state } = decide(this.lit, phones);
    this.lit = state;
    this.closed.push({ lit, phones: phones.length });
    for (const r of this.rooms) if (this.next < r.until) r.left -= PRICE * BigInt(count(lit));
    this.next++;
  }

  async sendReport(room: number, hour: number, report: Report) {
    this.checkReport(hour, room);
    await pause(4 * SECOND);
    this.report(hour, room, report);
    this.sent.push({ hour, at: Date.now() / 1000 });
    return { hash: `report ${hour}` };
  }

  /** A second close of the same hour passes the first check, and fails in the ledger. */
  async closeHour() {
    this.checkClose();
    const { next } = this;
    await pause(4 * SECOND);
    if (this.next !== next) throw new Error("The network refused it.");
    this.close();
  }
}

/** One phone with everything around its page: charger, clock, storage and network. */
class Device {
  power = true;
  net: "up" | "down" | "hangs" | "slow" | "still" = "up";
  /** How far this device's own clock is ahead. */
  ahead = 0;
  /** How long it slept. A sleeping phone counts no time, but its clock goes on. */
  slept = 0;
  diskFull = false;
  /** Every report this phone's key ever signed. */
  signed: { hour: number; said: string }[] = [];
  refuseHour: number | null = null;
  view: MeterView | null = null;
  meter: Meter | null = null;
  /** What the page of the agreed plan left for the meter, and what the network says about this phone. */
  agreed: number | undefined;
  listed = 7;
  houses = new Map<number, Contract>();
  key: Uint8Array | null = null;
  private stoodAt = 0;
  private disk: unknown;
  private charger = () => {};
  private page = () => {};

  constructor(readonly contract: Contract, readonly room = 0) {
    this.houses.set(7, contract);
  }

  /** Reaches the network as this device's connection allows. */
  private reach = async <T>(answer: () => T | Promise<T>): Promise<T> => {
    if (this.net === "down") throw new Error("Stellar’s test network does not answer right now");
    if (this.net === "hangs") return new Promise<never>(() => undefined);
    if (this.net === "slow") await pause(15 * SECOND);
    return answer();
  };

  private outside: Outside = {
    device: { wall: () => Date.now() + this.ahead, steady: () => Date.now() - this.slept },
    load: async <T>(name: string) => structuredClone(name === "phone" ? this.disk : this.agreed) as T | undefined,
    save: async (_, value) => {
      if (this.diskFull) throw new Error("No space");
      this.disk = structuredClone(value);
      if (this.key) return;
      this.key = await publicKey((value as { key: CryptoKeyPair }).key);
      Object.assign(this.contract.rooms[this.room]!, { payer: PAYER.publicKey(), phone: this.key });
    },
    watchPower: async (changed) => {
      this.charger = () => changed(this.power);
      return { on: () => this.power, stop: () => { this.charger = () => {}; } };
    },
    followPage: (changed) => {
      this.page = changed;
      return () => { this.page = () => {}; };
    },
    online: () => this.net !== "down",
    account: () => this.reach(() => PAYER),
    knownAccount: async () => null,
    sign: async (_, { hour, room }, said) => {
      this.signed.push({ hour, said: `${said.seen}/${said.lit}` });
      return { room, ...said, sig: new Uint8Array(64) };
    },
    networkTime: () => this.reach(() => Math.floor((this.net === "still" ? this.stoodAt : Date.now()) / 1000)),
    findPhone: () => this.reach((): [number, number] | null => this.contract.gone ? null : [this.listed, 0]),
    readHouse: (id) => this.reach(() => this.houses.get(id)?.house() ?? refuse(1)),
    readHour: (_, hour) => this.reach(() => this.contract.closed[hour] ?? null),
    sendReport: (_, _house, hour, report) => this.reach(() => {
      if (hour === this.refuseHour) throw new Refused("Error(Budget, ExceededLimit)");
      return this.contract.sendReport(this.room, hour, report);
    }),
    closeHour: () => this.reach(() => this.contract.closeHour()),
  };

  async open() {
    this.meter = await Meter.start((v) => { this.view = v; }, this.outside);
  }

  /** The phone goes off or the browser closes the page, without a word to it. */
  kill() {
    const dead = this.outside;
    this.outside = { ...dead };
    dead.save = async () => undefined;
    dead.sign = () => new Promise(() => undefined);
    void this.meter!.stop();
  }

  setPower(on: boolean) {
    this.power = on;
    this.charger();
  }

  setNet(net: Device["net"]) {
    this.net = net;
    this.stoodAt = Date.now();
    this.page();
  }

  setDisk(change: (saved: any) => unknown) {
    this.disk = change(this.disk);
  }
}

const go = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** Time goes on in one piece, as for a page that gets no turn. */
const skip = (ms: number) => vi.setSystemTime(Date.now() + ms);
const until = (hour: number, minute = 0) => go((START + hour * 3600 + minute * 60) * SECOND - Date.now());
const others = (c: Contract, hour: number, said: Seen) => [1, 2].forEach((room) => c.report(hour, room, said));
const said = (c: Contract, hour: number, room = 0) => c.reports.get(`${hour}/${room}`);
const signedOnce = (d: Device) => expect(new Set(d.signed.map((s) => s.hour)).size).toBe(d.signed.length);

let phones: Device[] = [];
async function phone(contract: Contract, room = 0): Promise<Device> {
  const d = new Device(contract, room);
  phones.push(d);
  await d.open();
  return d;
}

beforeEach(() => {
  vi.useFakeTimers({
    now: START * SECOND - 5 * MINUTE,
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
});
afterEach(async () => {
  for (const d of phones) d.kill();
  phones = [];
  vi.useRealTimers();
});

describe("a normal hour", () => {
  it("goes from the start to the payment with exact minutes", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0, 20);
    d.setPower(false);
    await until(0, 35);
    d.setPower(true);
    await until(1);
    others(c, 0, { seen: FULL, lit: FULL & ~span(20, 35) });
    await go(MINUTE);
    expect(said(c, 0)).toEqual({ seen: FULL, lit: FULL & ~span(20, 35) });
    expect(c.closed).toEqual([{ lit: FULL & ~span(20, 35), phones: 3 }]);
    expect(d.view).toMatchObject({ waiting: 0, problem: null, lastSent: "report 0" });
    expect(d.view!.money).toEqual({ left: PRICE * (60n * 48n - 45n), spent: PRICE * 45n, hours: 1 });
  });

  it("counts a minute by its seconds, not by how often the phone looked", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0, 10);
    // The browser gave the page no turn while the light was on, and many after it went.
    skip(40 * SECOND);
    d.setPower(false);
    await go(20 * SECOND);
    await until(1, 1);
    expect(bit(said(c, 0)!.lit, 10)).toBe(true);
    expect(bit(said(c, 0)!.lit, 11)).toBe(false);
  });
});

describe("a network that comes and goes", () => {
  it("delivers every hour of a long cut and loses no minute", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0, 30);
    d.setPower(false);
    d.setNet("down");
    expect(d.view).toMatchObject({ offline: true });
    await until(5, 30);
    expect(d.view).toMatchObject({ offline: true, waiting: 5 });
    d.setPower(true);
    for (let hour = 0; hour < 5; hour++) others(c, hour, { seen: 0n, lit: 0n });
    d.setNet("up");
    await go(2 * MINUTE);
    expect(said(c, 0)).toEqual({ seen: FULL, lit: span(0, 30) });
    for (let hour = 1; hour < 5; hour++) expect(said(c, hour)).toEqual({ seen: FULL, lit: 0n });
    expect(c.sent.map((s) => s.hour)).toEqual([0, 1, 2, 3, 4]);
    // All five hours are closed in the same round, not one every 20 seconds.
    expect(c.next).toBe(5);
    signedOnce(d);
    await until(6, 1);
    expect(said(c, 5)).toEqual({ seen: FULL, lit: span(30, 60) });
  });

  it("sends at once when the network is back", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0, 50);
    d.setNet("down");
    await until(1, 5);
    await go(3 * SECOND);
    d.setNet("up");
    await go(5 * SECOND);
    expect(said(c, 0)).toBeDefined();
  });

  it("gives phones that come back later time to report, before it closes an hour without them", async () => {
    const c = new Contract(48, 3600);
    const all = [await phone(c, 0), await phone(c, 1), await phone(c, 2)];
    await until(0, 5);
    for (const d of all) { d.setPower(false); d.setNet("down"); }
    // The waiting time for the first hours is over when the light comes back.
    await until(4);
    for (const d of all) { d.setPower(true); d.setNet("up"); await go(90 * SECOND); }
    await go(10 * MINUTE);
    expect(c.closed.slice(0, 3)).toEqual([
      { lit: span(0, 5), phones: 3 }, { lit: 0n, phones: 3 }, { lit: 0n, phones: 3 },
    ]);
    expect(c.next).toBe(4);
  });

  it("closes without a silent phone after the waiting time", async () => {
    const c = new Contract(48, 3600);
    const d = await phone(c);
    await until(1);
    c.report(0, 1, { seen: FULL, lit: FULL });
    await until(1, 58);
    expect(c.next).toBe(0);
    await until(2, 2);
    expect(c.closed).toEqual([{ lit: FULL, phones: 2 }]);
    expect(d.view!.problem).toBeNull();
  });

  it("gives up on a network that never answers, and tries again", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0, 59);
    d.setNet("hangs");
    await until(1, 5);
    d.net = "up";
    await go(3 * MINUTE);
    expect(said(c, 0)).toEqual({ seen: FULL, lit: FULL });
  });

  it("starts without a network and gets its code later", async () => {
    const d = new Device(new Contract());
    phones.push(d);
    d.net = "down";
    await d.open();
    await go(MINUTE);
    expect(d.view).toMatchObject({ code: null, offline: true, problem: null });
    d.contract.gone = true;
    d.setNet("up");
    await go(SECOND);
    expect(d.view!.code).toHaveLength(130);
  });
});

describe("a page that closes, sleeps or runs slowly", () => {
  it("keeps the minutes before a restart, and leaves out the ones in which it was closed", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0, 20);
    d.kill();
    await until(0, 25);
    d.net = "down";
    await d.open();
    await until(0, 40);
    d.kill();
    await until(0, 41);
    await d.open();
    await until(0, 50);
    d.setNet("up");
    await until(1, 1);
    // Minute 19 lasts until the last save, ten seconds before the end at most.
    expect(said(c, 0)).toEqual({ seen: span(0, 20) | span(25, 40) | span(41, 60), lit: span(0, 20) | span(25, 40) | span(41, 60) });
    signedOnce(d);
  });

  it("knows every minute when the browser slows its timers to one a minute", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0);
    // Every look comes a little later, so now and then a whole minute goes by between two looks.
    for (let i = 0; i < 50; i++) {
      skip(63 * SECOND);
      if (i === 20) d.setPower(false);
      await go(2 * SECOND);
    }
    await until(1, 1);
    // The power went 43 seconds into minute 22.
    expect(said(c, 0)).toEqual({ seen: FULL, lit: span(0, 23) });
  });

  it("does not guess what happened while the phone slept", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0, 10);
    skip(2 * MINUTE);
    d.slept += 2 * MINUTE;
    await until(0, 30);
    // Here the browser stopped the page, and the phone stayed awake.
    skip(12 * MINUTE);
    await until(1, 1);
    expect(said(c, 0)!.seen).toBe(FULL & ~span(10, 12) & ~span(30, 42));
  });
});

describe("a clock that is wrong", () => {
  it("does not matter, not even before the first network time", async () => {
    const c = new Contract();
    const d = new Device(c);
    phones.push(d);
    d.ahead = 40 * MINUTE;
    await d.open();
    await until(0, 30);
    d.setPower(false);
    await until(1, 1);
    expect(said(c, 0)).toEqual({ seen: FULL, lit: span(0, 30) });
  });

  it("may be set while there is no network", async () => {
    for (const change of [3 * HOUR, -3 * HOUR]) {
      const c = new Contract();
      const d = await phone(c);
      await until(0, 10);
      d.setPower(false);
      d.setNet("down");
      await until(0, 20);
      d.ahead = change;
      await until(0, 40);
      d.setPower(true);
      await until(0, 50);
      d.setNet("up");
      await until(1, 1);
      expect(said(c, 0)).toEqual({ seen: FULL, lit: span(0, 10) | span(40, 60) });
      d.kill();
      vi.setSystemTime(START * SECOND - 5 * MINUTE);
    }
  });

  it("may be lost in a restart after the battery ran flat", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0, 10);
    d.setNet("down");
    d.kill();
    await until(0, 20);
    d.ahead = -Date.now();
    await d.open();
    await until(0, 45);
    d.setNet("up");
    await until(1, 1);
    expect(said(c, 0)!.seen).toBe(span(0, 10) | span(20, 60));
  });

  it("does not wipe the log when it is a month ahead", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0, 30);
    d.kill();
    d.net = "down";
    d.ahead = 30 * 24 * HOUR;
    await d.open();
    await until(0, 40);
    d.setNet("up");
    await until(1, 1);
    expect(said(c, 0)!.seen & span(0, 29)).toBe(span(0, 29));
  });

  it("is right when the network itself stands still", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0, 10);
    d.setNet("still");
    await until(0, 25);
    d.setPower(false);
    await until(0, 40);
    d.setNet("up");
    await until(1, 1);
    expect(said(c, 0)).toEqual({ seen: FULL, lit: span(0, 25) });
  });
});

describe("a contract that says no", () => {
  it("does not hold up the next hours when one report is refused", async () => {
    const c = new Contract();
    const d = await phone(c);
    d.refuseHour = 0;
    await until(2, 1);
    expect(said(c, 0)).toBeUndefined();
    expect(said(c, 1)).toEqual({ seen: FULL, lit: FULL });
    expect(d.view!.waiting).toBe(1);
    d.refuseHour = null;
    await go(MINUTE);
    expect(said(c, 0)).toEqual({ seen: FULL, lit: FULL });
  });

  it("drops a report for an hour that others closed", async () => {
    const c = new Contract(48, 0);
    const d = await phone(c);
    await until(0, 50);
    d.setNet("down");
    await until(2, 5);
    others(c, 0, { seen: FULL, lit: FULL });
    c.close();
    d.setNet("up");
    await go(MINUTE);
    expect(said(c, 0)).toBeUndefined();
    expect(said(c, 1)).toBeDefined();
    expect(d.signed.map((s) => s.hour)).toEqual([1]);
  });

  it("closes an hour once when two phones try together", async () => {
    const c = new Contract();
    const a = await phone(c, 0);
    const b = await phone(c, 1);
    await until(1);
    others(c, 0, { seen: FULL, lit: FULL });
    const troubles = new Set<string | null>();
    for (let i = 0; i < 90; i++) {
      await go(SECOND);
      troubles.add(a.view!.problem).add(b.view!.problem);
    }
    expect(c.closed.length).toBe(1);
    expect([...troubles]).toEqual([null]);
  });
});

describe("no hour is signed twice", () => {
  it("not after a restart between signing and sending", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(1);
    await go(28 * SECOND);
    expect(d.signed.length).toBe(1);
    d.kill();
    await d.open();
    await until(2, 1);
    expect(d.signed.map((s) => s.hour)).toEqual([0, 1]);
  });

  it("not when the house is looked up again", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(1, 1);
    c.gone = true;
    await go(MINUTE);
    expect(d.view!.house).toBeNull();
    c.gone = false;
    await go(MINUTE);
    expect(d.view!.house).not.toBeNull();
    signedOnce(d);
  });

  it("sends nothing that it could not save first", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0, 59);
    d.diskFull = true;
    await until(1, 2);
    expect(said(c, 0)).toBeUndefined();
    expect(d.view!.problem).toContain("cannot save");
    d.diskFull = false;
    await go(MINUTE);
    expect(said(c, 0)).toEqual({ seen: FULL, lit: FULL });
    expect(d.view!.problem).toBeNull();
    signedOnce(d);
  });

  it("not by a page that was left while it worked", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0, 59);
    d.net = "slow";
    await until(1);
    await go(10 * SECOND);
    const left = d.meter!.stop();
    d.net = "up";
    await left;
    await d.open();
    await go(5 * MINUTE);
    expect(said(c, 0)).toBeDefined();
    signedOnce(d);
  });
});

describe("a stranger who lists this phone", () => {
  it("does not get it into a house that this room did not agree to", async () => {
    const strange = new Contract();
    const d = new Device(new Contract());
    phones.push(d);
    d.houses.set(8, strange);
    d.listed = 8;
    d.net = "down";
    await d.open();
    strange.rooms[0]!.phone = new Uint8Array(d.key!);
    d.setNet("up");
    await until(1, 1);
    expect(d.view).toMatchObject({ house: null, problem: null });
    expect(d.signed).toEqual([]);
  });

  it("cannot hide the house it did agree to", async () => {
    const c = new Contract();
    const d = new Device(c);
    phones.push(d);
    d.houses.set(8, new Contract());
    d.listed = 8;
    // The plan is agreed, and its house opens a few minutes later.
    d.agreed = 7;
    c.gone = true;
    await d.open();
    await go(MINUTE);
    expect(d.view).toMatchObject({ house: null, problem: null });
    c.gone = false;
    await go(MINUTE);
    expect(d.view!.house!.id).toBe(7);
    await until(1, 1);
    expect(said(c, 0)).toEqual({ seen: FULL, lit: FULL });
  });
});

describe("the end of a house", () => {
  it("frees the phone after the last hour, whoever closed it", async () => {
    const c = new Contract(1);
    const d = await phone(c);
    await until(0, 30);
    d.setNet("down");
    await until(1);
    [0, 1, 2].forEach((room) => c.report(0, room, { seen: FULL, lit: FULL }));
    c.close();
    await go(MINUTE);
    d.setNet("up");
    await go(MINUTE);
    expect(d.view).toMatchObject({ house: null, lastHouse: 7, waiting: 0, problem: null, money: null });
    expect(d.view!.code).toHaveLength(130);
  });

  it("follows a seller who ends the house early", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(1, 30);
    c.hours = 2;
    await go(MINUTE);
    expect(d.view!.house!.hours).toBe(2);
    others(c, 0, { seen: FULL, lit: FULL });
    await until(2);
    others(c, 1, { seen: FULL, lit: FULL });
    await go(2 * MINUTE);
    expect(c.next).toBe(2);
    expect(d.view!.house).toBeNull();
  });

  it("frees the phone of a room that was taken out", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0, 30);
    c.rooms[0]!.until = 1;
    await until(1);
    others(c, 0, { seen: FULL, lit: FULL });
    await go(2 * MINUTE);
    expect(c.closed).toEqual([{ lit: FULL, phones: 3 }]);
    expect(d.view!.house).toBeNull();
  });

  it("frees a phone whose house is gone from the network", async () => {
    const c = new Contract();
    const d = await phone(c);
    await until(0, 5);
    c.gone = true;
    await until(0, 7);
    expect(d.view).toMatchObject({ house: null });
  });
});

it("goes on with what an older version of this page saved", async () => {
  const c = new Contract();
  const d = await phone(c);
  await until(0, 30);
  d.kill();
  d.setDisk(({ key, log, house, nextToSign }) => ({ key, log, house, nextToSign, waiting: [], fees: PAYER.secret() }));
  await d.open();
  await until(1, 1);
  expect(said(c, 0)).toEqual({ seen: FULL, lit: FULL });
  expect(d.view!.house!.id).toBe(7);
});

it("clears the previous house receipt and shows the expected house while waiting", async () => {
  const first = new Contract(1);
  const d = await phone(first);
  await until(1);
  others(first, 0, { seen: FULL, lit: FULL });
  await go(MINUTE);
  expect(d.view).toMatchObject({ house: null, lastHouse: 7, lastSent: null });

  const second = new Contract(2);
  second.gone = true;
  d.houses.set(9, second);
  d.agreed = 9;
  d.listed = 9;
  await go(MINUTE);
  expect(d.view).toMatchObject({ house: null, expected: 9 });

  second.gone = false;
  second.rooms[0] = { ...first.rooms[0]!, left: PRICE * 60n * 2n, until: STAYS };
  await go(MINUTE);
  expect(d.view).toMatchObject({ house: { id: 9 }, expected: null, lastSent: null });
});

it("does not try to close an hour while its clock is still unverified", async () => {
  const c = new Contract(24, 0);
  const d = new Device(c);
  phones.push(d);
  // Device clock starts 2 hours ahead, while the real hour has not ended yet.
  d.ahead = 2 * HOUR;
  await d.open();
  await go(5 * SECOND);
  expect(c.closed).toEqual([]);
  expect(d.view!.problem).toBeNull();
});
