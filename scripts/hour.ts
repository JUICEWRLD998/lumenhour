/**
 * One full hour of 60 real minutes, from the agreement to the payment: npm run hour (about 65 minutes)
 * Keep the computer awake. A sleeping one cannot see the light, just like a phone.
 *
 * Three phones run the same meter code as the phone page, against the real contract. Their chargers are
 * simulated, and so is the trouble: a kicked plug, a cut of 15 minutes, a phone that loses its network
 * with the light, and a phone that restarts.
 */
import type { Keypair } from "@stellar/stellar-sdk";
import {
  closeHour, findPhone, houseStory, newAccount, networkTime, readHour, readHouse, sendReport, txLink,
} from "../lib/chain.ts";
import { count, maskOf } from "../lib/minutes.ts";
import { publicKey, signReport } from "../lib/phone.ts";
import { agree, agreed, makePlan, openPlan, shareOf, signers } from "../lib/plan.ts";
import { sleep, until } from "../lib/simulate.ts";
import { recompute } from "../lib/verify.ts";
import { Meter, type MeterView, type Outside } from "../src/meter.ts";

const say = (what: string) => console.log(`${new Date().toISOString().slice(11, 19)}  ${what}`);

/** A phone with its own storage, charger, network and account. */
class Phone {
  readonly store = new Map<string, unknown>();
  view: MeterView | null = null;
  private meter: Meter | null = null;
  private charging = true;
  private connected = true;
  private changed = () => {};
  private woken = () => {};

  constructor(readonly account: Keypair) {}

  private outside(): Outside {
    const net = <A extends unknown[], T>(ask: (...a: A) => Promise<T>) => async (...a: A) => {
      if (!this.connected) throw new Error("No network");
      return ask(...a);
    };
    return {
      device: { wall: () => Date.now(), steady: () => performance.now() },
      load: async <T>(key: string) => structuredClone(this.store.get(key)) as T | undefined,
      save: async (key, value) => this.store.set(key, structuredClone(value)),
      watchPower: async (changed) => {
        this.changed = () => changed(this.charging);
        return { on: () => this.charging, stop: () => {} };
      },
      followPage: (woken) => {
        this.woken = woken;
        return () => {};
      },
      online: () => this.connected,
      account: async () => this.account,
      knownAccount: async () => this.account,
      sign: signReport,
      networkTime: net(networkTime), findPhone: net(findPhone), readHouse: net(readHouse), readHour: net(readHour),
      sendReport: net(sendReport), closeHour: net((payer, house) => closeHour(payer, house, [])),
    };
  }
  async start() {
    this.meter = await Meter.start((v) => { this.view = v; }, this.outside());
  }
  async restart() {
    await this.meter!.stop();
    await this.start();
  }
  stop = () => this.meter!.stop();
  key = () => publicKey((this.store.get("phone") as { key: CryptoKeyPair }).key);
  plug(on: boolean) {
    this.charging = on;
    this.changed();
  }
  connect(on: boolean) {
    this.connected = on;
    this.woken();
  }
}

const [seller, ...accounts] = await Promise.all(Array.from({ length: 4 }, newAccount));
const phones = accounts.map((a) => new Phone(a)) as [Phone, Phone, Phone];
await Promise.all(phones.map((p) => p.start()));
const rooms = await Promise.all(phones.map(async (p) => ({ phone: await p.key(), payer: p.account.publicKey() })));
const start = (Math.ceil(await networkTime() / 60) + 1) * 60;
const plan = await makePlan({ seller: seller!.publicKey(), price: 1_000_000n, minute: 60, start, hours: 1, wait: 6 * 3600, rooms });
await Promise.all([agree(seller!, plan, null), ...phones.map((p, i) => agree(p.account, plan, rooms[i]!.phone))]);
const signatures = await agreed(plan);
if (signatures.size !== signers(plan).length) throw new Error("Not everybody has agreed");
const opened = await openPlan(seller!, plan, signatures);
say(`House ${plan.house} is open: ${txLink(opened.hash)}`);

const [one, two, three] = phones;
const story: [number, string, () => unknown][] = [
  [10, "Somebody kicks the plug of room 1", () => one.plug(false)],
  [14, "Room 1 is plugged in again", () => one.plug(true)],
  [20, "The light goes. Room 3 loses its network too", () => { phones.forEach((p) => p.plug(false)); three.connect(false); }],
  [35, "The light is back", () => phones.forEach((p) => p.plug(true))],
  [42, "The phone of room 2 restarts", () => two.restart()],
  [45, "Room 3 has its network again", () => three.connect(true)],
];
for (const [minute, what, act] of story) {
  await until(start + minute * 60);
  await act();
  say(`minute ${minute}: ${what}`);
}
await until(start + 3600);
say("The hour is over. The phones report and close it by themselves");

let house = await readHouse(plan.house);
for (let i = 0; i < 40 && house.next === 0; i++) {
  await sleep(10_000);
  house = await readHouse(plan.house);
}
await Promise.all(phones.map((p) => p.stop()));
const hours = await houseStory(plan.house, start);
const closed = hours[0]?.closed;
if (!closed) throw new Error("The hour did not close");
const truth = maskOf((m) => m < 20 || m >= 35);
// A change comes a moment after the minute begins, so the two minutes at the edges of the cut may go either way.
const unlike = count(closed.lit ^ truth);
const wrong = await recompute(plan.house, house, hours);
const returned = shareOf(plan) * 3n - closed.paid;
say(`${count(closed.lit)} of 60 minutes were lit, ${unlike} unlike the plan. Every phone reported: ${closed.phones === 3}`);
say(`The seller got ${Number(closed.paid) / 1e7} XLM, and ${Number(returned) / 1e7} XLM went back: ${txLink(closed.tx)}`);
for (const w of wrong) say(`WRONG  ${w}`);
const good = unlike <= 2 && closed.phones === 3 && wrong.length === 0
  && closed.paid === plan.price * 3n * BigInt(count(closed.lit)) && house.rooms.every((r) => r.left === 0n);
console.log(good ? "\nPASS" : "\nFAILED");
process.exit(good ? 0 : 1);
