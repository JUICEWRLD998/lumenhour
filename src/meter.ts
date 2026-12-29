import type { Keypair } from "@stellar/stellar-sdk";
import {
  CONTRACT, Refused, closeHour, findPhone, networkTime, readHour, readHouse, sendReport, type House,
} from "../lib/chain.ts";
import { roomCode, toCode } from "../lib/code.ts";
import { fill, hourOf, type Log, type Span } from "../lib/log.ts";
import { count, type Seen } from "../lib/minutes.ts";
import { newPhoneKey, publicKey, signReport, type Report } from "../lib/phone.ts";
import { account, knownAccount } from "./accounts.ts";
import { Clock, type Device } from "./clock.ts";
import { sayError } from "./format.ts";
import { followPage, watchPower, type Power } from "./power.ts";
import { load, save } from "./store.ts";

const MINUTE = 60;
const HOUR = 3600;
/** The browser reports a charger change by itself. So when it only slows this page down, the time between two looks is known. */
const AWAKE = 150_000;
/** A step that takes longer than this is given up and tried again later. */
const PATIENCE = 90_000;
/** After a cut the phones of a house come back one by one. An hour with missing reports waits this long for them, in seconds. */
const RETURNING = 300;
/** The contract refuses a phone's report for good in these cases, so there is no use in keeping it. */
const TOO_LATE = [8, 10, 13];
const NO_HOUSE = 1;
const EXPECTED = "expected-house";

/** Tells this browser's meter which house its room agreed to. */
export const expectHouse = (id: number) => save(EXPECTED, id);

interface Saved {
  key: CryptoKeyPair;
  log: Log;
  /** What the phone noted while it could not be sure of the time, a new list after every break. */
  loose: Span[][];
  /** What to add to this device's clock to get the network's, in milliseconds. */
  offset: number;
  house: { id: number; room: number; start: number; hours: number } | null;
  /** The house this phone was in last. Its hours may never be signed again. */
  lastHouse: number | null;
  nextToSign: number;
  /** Hours that are signed and wait for a network connection. */
  waiting: { hour: number; report: Report }[];
  lastSent: string | null;
  money: Money | null;
}

interface Money {
  left: bigint;
  spent: bigint;
  /** Closed hours that are counted in `spent`. */
  hours: number;
}

export interface MeterView {
  /** Null until this phone had a network connection once. */
  code: string | null;
  power: boolean;
  offline: boolean;
  house: Saved["house"];
  lastHouse: number | null;
  /** House this room agreed to that has not opened yet, if any. */
  expected: number | null;
  /** Hour of the house that is running, and what this phone saw of it. Null before the start and after the end. */
  now: { hour: number; seen: Seen } | null;
  before: { hour: number; seen: Seen }[];
  /** Hours that are over and not sent yet. */
  waiting: number;
  lastSent: string | null;
  money: Money | null;
  problem: string | null;
}

/** Everything the meter needs from outside, so that a test can stand in for the browser and the network. */
export interface Outside {
  device: Device;
  load: typeof load;
  save: (key: string, value: unknown) => Promise<unknown>;
  watchPower: typeof watchPower;
  /** Calls back when the page comes into view or leaves it, and when the network comes or goes. */
  followPage: typeof followPage;
  online(): boolean;
  /** This room's account. The first call makes it, which needs the network. */
  account(): Promise<Keypair>;
  knownAccount(): Promise<Keypair | null>;
  sign: typeof signReport;
  networkTime(): Promise<number>;
  findPhone(phone: Uint8Array): Promise<[number, number] | null>;
  readHouse(house: number): Promise<House>;
  readHour(house: number, hour: number): Promise<{ lit: bigint } | null>;
  sendReport(payer: Keypair, house: number, hour: number, report: Report): Promise<{ hash: string }>;
  closeHour(payer: Keypair, house: number): Promise<unknown>;
}

const browser: Outside = {
  device: { wall: () => Date.now(), steady: () => performance.now() },
  load, save, watchPower, followPage,
  online: () => navigator.onLine,
  account: () => account("room"),
  knownAccount: () => knownAccount("room"),
  sign: signReport,
  networkTime, findPhone, readHouse, readHour, sendReport,
  closeHour: (payer, house) => closeHour(payer, house, []),
};

/** First hour in which this room no longer takes part. */
const endOf = (h: House, room: number) => Math.min(h.hours, h.rooms[room]?.until ?? h.hours);

/** Turns this device into the meter of one room. Runs while the page is open. */
export class Meter {
  private stopped = false;
  private busy: Promise<void> | null = null;
  private again = false;
  private clock: Clock;
  /** The last look at the charger. */
  private last: { at: number; on: boolean } | null = null;
  /** Since when the network answers, in seconds. */
  private backSince: number | null = null;
  private trouble: string | null = null;
  private notSaved = false;
  private expected: number | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];
  private unfollow = () => {};
  private halt = () => {};
  private halted = new Promise<never>((_, fail) => { this.halt = () => fail(new Error("Stopped")); });

  private constructor(
    private saved: Saved, private power: Power, private phone: Uint8Array, private payer: Keypair | null,
    private changed: (v: MeterView) => void, private out: Outside,
  ) {
    this.clock = new Clock(out.device, saved.offset);
    this.halted.catch(() => undefined);
  }

  /** Returns null when the browser does not tell about its charger. */
  static async start(changed: (v: MeterView) => void, out: Outside = browser): Promise<Meter | null> {
    let meter: Meter | null = null;
    const power = await out.watchPower(() => meter?.tick());
    if (!power) return null;
    const old = await out.load<Saved>("phone");
    const saved: Saved = {
      key: old?.key ?? await newPhoneKey(), log: {}, loose: [], offset: 0, house: null, lastHouse: old?.house?.id ?? null,
      nextToSign: 0, waiting: [], lastSent: null, money: null, ...old,
    };
    // Saved before the code is shown, because a code whose key is lost would be worthless.
    await out.save("phone", saved);
    const phone = await publicKey(saved.key);
    meter = new Meter(saved, power, phone, await out.knownAccount(), changed, out);
    const agreed = await out.load<number>(EXPECTED);
    meter.expected = !saved.house && agreed !== undefined && agreed !== saved.lastHouse ? agreed : null;
    meter.run();
    return meter;
  }

  /** Resolves when nothing of this meter runs any more, so that the next one can take over its hours. */
  async stop(): Promise<void> {
    this.tick();
    this.stopped = true;
    this.power.stop();
    this.unfollow();
    this.timers.forEach(clearInterval);
    this.halt();
    await this.busy;
    await this.keep().catch(() => undefined);
  }

  private run() {
    // Nobody knows what happened to the clock while the page was closed.
    this.saved.loose.push([]);
    const wake = () => {
      this.tick();
      this.keep().catch(() => undefined);
      this.sync(true);
    };
    wake();
    this.unfollow = this.out.followPage(wake);
    this.timers = [
      setInterval(() => this.tick(), 2_000),
      setInterval(() => this.sync(), 20_000),
      setInterval(() => this.keep().catch(() => undefined), 10_000),
    ];
  }

  private now = () => this.clock.now() / 1000;

  /** Looks at the charger and notes the time since the last look. */
  private tick() {
    if (this.stopped) return;
    const { at, leapt } = this.clock.read();
    if (leapt) this.saved.loose.push([]);
    if (this.last && !leapt && at - this.last.at <= AWAKE) this.note({ from: this.last.at, to: at, on: this.last.on });
    this.last = { at, on: this.power.on() };
    this.show();
  }

  private note(span: Span) {
    if (this.clock.sure) return fill(this.saved.log, span, MINUTE);
    const list = this.saved.loose.at(-1)!;
    const before = list.at(-1);
    if (before?.to === span.from && before.on === span.on) before.to = span.to;
    else list.push(span);
  }

  /** Asks the network for the time, and gives the minutes noted without it their right place. */
  private async setClock() {
    const asked = this.out.device.steady();
    const network = await this.ask(() => this.out.networkTime());
    this.tick();
    const moved = this.clock.hear(network * 1000, this.out.device.steady() - asked);
    if (this.last) this.last.at += moved;
    if (!this.clock.sure) return;
    // If the clock was wrong, it was so since the last break. What came before that has no sure time and stays unseen.
    const { log, loose } = this.saved;
    for (const { from, to, on } of (moved === 0 ? loose : loose.slice(-1)).flat()) {
      fill(log, { from: from + moved, to: to + moved, on }, MINUTE);
    }
    this.saved.loose = [];
  }

  private show() {
    if (this.stopped) return;
    const { house, lastHouse, log, loose, waiting, nextToSign, lastSent, money } = this.saved;
    const guess: Log = {};
    for (const span of loose.flat()) fill(guess, span, MINUTE);
    const seen = (hour: number) => {
      const sure = hourOf(log, house!.start, MINUTE, hour);
      if (loose.length === 0) return { hour, seen: sure };
      const more = hourOf(guess, house!.start, MINUTE, hour);
      return { hour, seen: { seen: sure.seen | more.seen, lit: sure.lit | more.lit } };
    };
    const running = house ? Math.floor((this.now() - house.start) / HOUR) : -1;
    const over = house ? Math.max(0, Math.min(running, house.hours)) : 0;
    this.changed({
      code: this.payer && roomCode({ phone: this.phone, payer: this.payer.publicKey() }),
      power: this.power.on(),
      offline: !this.out.online(),
      house, lastHouse, expected: house ? null : this.expected, lastSent, money,
      now: house && running >= 0 && running < house.hours ? seen(running) : null,
      before: Array.from({ length: Math.min(over, 24) }, (_, i) => seen(over - 1 - i)),
      waiting: waiting.length + Math.max(0, over - nextToSign),
      problem: this.notSaved ? "This phone cannot save what it sees. Free some space on it" : this.trouble,
    });
  }

  private async keep() {
    if (this.clock.sure) {
      const old = Math.floor(this.now() / MINUTE) - 7 * 24 * 60;
      for (const key of Object.keys(this.saved.log)) if (Number(key) < old) delete this.saved.log[Number(key)];
    }
    this.saved.offset = this.clock.offset;
    try {
      await this.out.save("phone", this.saved);
      this.notSaved = false;
    } catch (e) {
      this.notSaved = true;
      throw e;
    }
  }

  /** One step outside this phone. It ends when it takes too long or when the meter stops. */
  private async ask<T>(step: () => Promise<T>): Promise<T> {
    if (this.stopped) return this.halted;
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<never>((_, fail) => {
      timer = setTimeout(() => fail(new Error("The network takes too long to answer")), PATIENCE);
    });
    return Promise.race([step(), late, this.halted]).finally(() => clearTimeout(timer));
  }

  /** Runs one round with the network, or one more after the round that is running when it is `urgent`. */
  private sync(urgent = false) {
    if (this.busy) this.again ||= urgent;
    else if (!this.stopped) {
      this.busy = this.round().finally(() => {
        this.busy = null;
        if (!this.again) return;
        this.again = false;
        this.sync();
      });
    }
  }

  /** Finds the house, signs hours that ended, delivers them, and closes hours when it can. */
  private async round() {
    try {
      if (this.out.online()) {
        await this.setClock();
        this.backSince ??= this.now();
        if (!this.saved.house) await this.join();
        if (this.saved.house) await this.work(this.saved.house);
      } else this.backSince = null;
      this.trouble = null;
    } catch (e) {
      if (!(e instanceof Refused)) this.backSince = null;
      this.trouble = sayError(e);
    }
    this.show();
  }

  private async account(): Promise<Keypair> {
    return this.payer ??= await this.ask(() => this.out.account());
  }

  private async join() {
    const payer = (await this.account()).publicKey();
    // Anyone can list this phone in a house of their own, and the network then names that one. So the agreed house comes first.
    const agreed = await this.out.load<number>(EXPECTED);
    this.expected = agreed !== undefined && agreed !== this.saved.lastHouse ? agreed : null;
    const [listed] = await this.ask(() => this.out.findPhone(this.phone)) ?? [];
    for (const id of new Set([agreed, listed])) {
      if (id === undefined) continue;
      const h = await this.lookUp(id);
      // Only this room can open a house in which its own account pays, because the contract asks that account.
      const room = h?.rooms.findIndex((r) => r.payer === payer && toCode(r.phone) === toCode(this.phone)) ?? -1;
      if (!h || room < 0) continue;
      const hours = endOf(h, room);
      if (h.minute !== MINUTE || h.next >= hours) continue;
      this.saved.nextToSign = this.saved.lastHouse === id ? Math.max(this.saved.nextToSign, h.next) : h.next;
      if (this.saved.lastHouse !== id) this.saved.lastSent = null;
      this.saved.house = { id, room, start: Number(h.start), hours };
      this.saved.lastHouse = id;
      this.expected = null;
      return this.keep();
    }
  }

  /** Reads a house. Null when there is none with this number, for example because it is not open yet. */
  private lookUp(id: number): Promise<House | null> {
    return this.ask(() => this.out.readHouse(id)).catch((e) => {
      if (e instanceof Refused && e.code === NO_HOUSE) return null;
      throw e;
    });
  }

  /** A few seconds more than an hour, because the network's last ledger must be past the end too. */
  private ended = (house: { start: number | bigint }, hour: number) => this.now() > Number(house.start) + (hour + 1) * HOUR + 8;

  private async work(house: NonNullable<Saved["house"]>) {
    let state = await this.lookUp(house.id);
    // The test network is emptied now and then, and all houses with it.
    if (state) {
      house.hours = endOf(state, house.room);
      await this.sign(house, state.next);
      await this.deliver(house, state);
      state = await this.close(house, state);
      house.hours = endOf(state, house.room);
      await this.countMoney(house, state);
      if (state.next < house.hours) return;
    }
    // This house is over. The phone is free for the next one.
    this.saved.house = null;
    this.saved.waiting = [];
    this.saved.lastSent = null;
    this.saved.money = null;
    await this.keep();
  }

  /** Signs every hour that is over and still open. No hour is ever signed twice. */
  private async sign(house: NonNullable<Saved["house"]>, open: number) {
    this.tick();
    this.saved.nextToSign = Math.max(this.saved.nextToSign, open);
    while (this.clock.sure && this.saved.nextToSign < house.hours && this.ended(house, this.saved.nextToSign)) {
      const hour = this.saved.nextToSign;
      const said = hourOf(this.saved.log, house.start, MINUTE, hour);
      const report = await this.out.sign(this.saved.key, { contract: CONTRACT, house: house.id, hour, room: house.room }, said);
      this.saved.waiting.push({ hour, report });
      this.saved.nextToSign = hour + 1;
    }
  }

  private async deliver(house: NonNullable<Saved["house"]>, state: House) {
    this.saved.waiting = this.saved.waiting.filter((w) => w.hour >= state.next && w.hour < house.hours);
    // A report leaves this phone only once it is saved. Otherwise a restart could sign the hour again.
    if (this.saved.waiting.length > 0) await this.keep();
    for (const item of [...this.saved.waiting]) {
      try {
        const payer = await this.account();
        const sent = await this.ask(() => this.out.sendReport(payer, house.id, item.hour, item.report));
        this.saved.lastSent = sent.hash;
      } catch (e) {
        if (!(e instanceof Refused)) throw e;
        // Refused for now: the other hours go on, and this one is tried again until its hour closes.
        if (e.code === null || !TOO_LATE.includes(e.code)) continue;
      }
      this.saved.waiting = this.saved.waiting.filter((w) => w !== item);
      await this.keep();
      this.show();
    }
  }

  /** Closes every hour that can be closed, one after the other. */
  private async close(house: NonNullable<Saved["house"]>, state: House): Promise<House> {
    if (!this.clock.sure) return state;
    while (state.next < house.hours && this.ended(house, state.next)) {
      const lastCall = house.start + (state.next + 1) * HOUR + state.wait;
      if (this.now() >= lastCall && this.now() < this.backSince! + RETURNING) break;
      // Phones of one house take turns, so that they do not all pay to close the same hour.
      await this.ask(() => new Promise((r) => setTimeout(r, Math.min(house.room, 10) * 3000)));
      const { next } = state;
      state = await this.ask(() => this.out.readHouse(house.id));
      if (state.next !== next) continue;
      let failed: unknown = null;
      try {
        const payer = await this.account();
        await this.ask(() => this.out.closeHour(payer, house.id));
      } catch (e) {
        failed = e;
      }
      state = await this.ask(() => this.out.readHouse(house.id));
      if (state.next !== next) continue;
      // Refused here means that the contract still waits for other phones.
      if (failed && !(failed instanceof Refused)) throw failed;
      break;
    }
    return state;
  }

  private async countMoney(house: NonNullable<Saved["house"]>, state: House) {
    if (state.price === 0n) return;
    let { spent, hours } = this.saved.money ?? { spent: 0n, hours: 0 };
    for (; hours < Math.min(state.next, house.hours); hours++) {
      const hour = await this.ask(() => this.out.readHour(house.id, hours));
      spent += state.price * BigInt(count(hour?.lit ?? 0n));
    }
    this.saved.money = { left: state.rooms[house.room]!.left, spent, hours };
  }
}
