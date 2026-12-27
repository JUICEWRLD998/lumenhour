import { Keypair } from "@stellar/stellar-sdk";
import {
  CONTRACT, Refused, clockOffset, closeHour, findPhone, newAccount, readHouse, sendReport,
} from "../lib/chain.ts";
import { toCode } from "../lib/code.ts";
import { hourOf, look, type Log } from "../lib/log.ts";
import type { Seen } from "../lib/minutes.ts";
import { newPhoneKey, publicKey, signReport, type Report } from "../lib/phone.ts";
import { sayError } from "./format.ts";
import { watchPower, type Power } from "./power.ts";
import { load, save } from "./store.ts";

const MINUTE = 60;
const HOUR = 3600;
/** The contract refuses a phone's report for good in these cases, so there is no use in keeping it. */
const TOO_LATE = [8, 10, 13];

interface Saved {
  key: CryptoKeyPair;
  log: Log;
  house: { id: number; room: number; start: number; hours: number } | null;
  /** Hours that are signed and wait for a network connection. */
  waiting: { hour: number; report: Report }[];
  nextToSign: number;
  /** Test account that pays the network fee for this phone's reports. */
  fees: string | null;
}

export interface MeterView {
  code: string;
  power: boolean;
  house: Saved["house"];
  /** Hour of the house that is running, and what this phone saw of it. Null before the start and after the end. */
  now: { hour: number; seen: Seen } | null;
  before: { hour: number; seen: Seen }[];
  waiting: number;
  lastSent: string | null;
  problem: string | null;
}

/** Turns this device into the meter of one room. Runs while the page is open. */
export class Meter {
  private view: MeterView | null = null;
  private stopped = false;
  private busy = false;
  private offset = 0;
  private timers: ReturnType<typeof setInterval>[] = [];

  private constructor(private saved: Saved, private power: Power, private code: string, private changed: (v: MeterView) => void) {}

  /** Returns null when the browser does not tell about its charger. */
  static async start(changed: (v: MeterView) => void): Promise<Meter | null> {
    let meter: Meter | null = null;
    const power = await watchPower(() => meter?.tick());
    if (!power) return null;
    let saved = await load<Saved>("phone");
    if (!saved) {
      saved = { key: await newPhoneKey(), log: {}, house: null, waiting: [], nextToSign: 0, fees: null };
      await save("phone", saved);
    }
    // Asks the browser not to throw the key away when space runs low.
    void navigator.storage?.persist?.();
    meter = new Meter(saved, power, toCode(await publicKey(saved.key)), changed);
    meter.run();
    return meter;
  }

  stop() {
    this.stopped = true;
    this.power.stop();
    this.timers.forEach(clearInterval);
  }

  private run() {
    this.tick();
    void this.sync();
    this.timers = [
      setInterval(() => this.tick(), 2_000),
      setInterval(() => void this.sync(), 20_000),
      setInterval(() => void this.keep(), 10_000),
    ];
  }

  private seconds = () => (Date.now() + this.offset) / 1000;

  private tick() {
    if (this.stopped) return;
    look(this.saved.log, this.seconds() * 1000, MINUTE, this.power.on());
    this.show();
  }

  private show(more: Partial<Pick<MeterView, "lastSent" | "problem">> = {}) {
    const { house, log, waiting } = this.saved;
    const running = house ? Math.floor((this.seconds() - house.start) / HOUR) : -1;
    const seen = (hour: number) => ({ hour, seen: hourOf(log, house!.start, MINUTE, hour) });
    const last = house ? Math.min(running, house.hours) : 0;
    this.view = {
      code: this.code,
      power: this.power.on(),
      house,
      now: house && running >= 0 && running < house.hours ? seen(running) : null,
      before: Array.from({ length: Math.max(0, Math.min(last, 24)) }, (_, i) => seen(last - 1 - i)),
      waiting: waiting.length,
      lastSent: this.view?.lastSent ?? null,
      problem: this.view?.problem ?? null,
      ...more,
    };
    this.changed(this.view);
  }

  private async keep() {
    const old = Math.floor(this.seconds() / MINUTE) - 7 * 24 * 60;
    for (const key of Object.keys(this.saved.log)) if (Number(key) < old) delete this.saved.log[Number(key)];
    await save("phone", this.saved);
  }

  /** Finds the house, signs hours that ended, delivers them, and closes the hour when it can. */
  private async sync() {
    if (this.busy || this.stopped) return;
    this.busy = true;
    try {
      this.offset = await clockOffset();
      if (!this.saved.house) await this.join();
      if (this.saved.house) await this.work(this.saved.house);
      this.show({ problem: null });
    } catch (e) {
      this.show({ problem: sayError(e) });
    }
    this.busy = false;
  }

  private async join() {
    const found = await findPhone(await publicKey(this.saved.key));
    if (!found) return;
    const [id, room] = found;
    const h = await readHouse(id);
    if (h.minute !== MINUTE || h.next >= h.hours) return;
    this.saved.house = { id, room, start: Number(h.start), hours: h.hours };
    this.saved.nextToSign = h.next;
    await this.keep();
  }

  private async work(house: NonNullable<Saved["house"]>) {
    const ended = (hour: number) => this.seconds() > house.start + (hour + 1) * HOUR + 8;
    while (this.saved.nextToSign < house.hours && ended(this.saved.nextToSign)) {
      const hour = this.saved.nextToSign++;
      const said = hourOf(this.saved.log, house.start, MINUTE, hour);
      const report = await signReport(this.saved.key, { contract: CONTRACT, house: house.id, hour, room: house.room }, said);
      this.saved.waiting.push({ hour, report });
      await this.keep();
    }

    const state = await readHouse(house.id);
    for (const item of [...this.saved.waiting]) {
      const done = item.hour < state.next || state.hours <= item.hour || await this.deliver(house.id, item);
      if (!done) break;
      this.saved.waiting = this.saved.waiting.filter((w) => w !== item);
      await this.keep();
    }

    if (state.next < state.hours && ended(state.next)) {
      // Phones of one house take turns, so that they do not all pay to close the same hour.
      await new Promise((r) => setTimeout(r, house.room * 3000));
      await closeHour(await this.feeAccount(), house.id, []).catch((e) => {
        if (!(e instanceof Refused)) throw e;
      });
    }
    if (state.next >= state.hours && this.saved.waiting.length === 0) {
      // This house is over. The phone is free for the next one.
      this.saved.house = null;
      this.saved.nextToSign = 0;
      await this.keep();
    }
  }

  private async deliver(house: number, { hour, report }: Saved["waiting"][number]): Promise<boolean> {
    try {
      const sent = await sendReport(await this.feeAccount(), house, hour, report);
      this.show({ lastSent: sent.hash });
      return true;
    } catch (e) {
      if (e instanceof Refused) return e.code !== null && TOO_LATE.includes(e.code);
      throw e;
    }
  }

  private async feeAccount(): Promise<Keypair> {
    if (!this.saved.fees) {
      this.saved.fees = (await newAccount()).secret();
      await this.keep();
    }
    return Keypair.fromSecret(this.saved.fees);
  }
}
