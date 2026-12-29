import { Button } from "@heroui/react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import {
  CONTRACT, TEST_TOKEN, UNITS, clockOffset, closeHour, networkTime, newAccount, openHouse, txLink, type Hour,
} from "../../lib/chain.ts";
import { hourOf, look, type Log } from "../../lib/log.ts";
import { FULL, bit, count, decide, type Seen } from "../../lib/minutes.ts";
import { newPhoneKey, publicKey, signReport } from "../../lib/phone.ts";
import { coins, minutes, sayError } from "../format.ts";
import { HourLine } from "../HourLine.tsx";
import { stayAwake, watchPower, type Power } from "../power.ts";
import { Sample } from "../Sample.tsx";
import { Figure, Problem, Receipt } from "../ui.tsx";

const ROOMS = 5;
/** This device. The other rooms are simulated. */
const MINE = ROOMS - 1;
const PRICE = UNITS / 10n;
const EACH = PRICE * 60n;
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, Math.max(0, ms)));

type Phase =
  | { name: "ready" }
  | { name: "opening"; step: string }
  | { name: "live"; house: number; rooms: Seen[]; second: number; opened: string }
  | { name: "closing"; house: number; rooms: Seen[]; step: string }
  | { name: "done"; house: number; rooms: Seen[]; hour: Hour; tx: string; ms: number }
  | { name: "failed"; why: string };

export function Try() {
  const [phase, setPhase] = useState<Phase>({ name: "ready" });
  const [charger, setCharger] = useState<boolean | null | undefined>(undefined);
  const [houseOn, setHouseOn] = useState(true);
  const [plugged, setPlugged] = useState(true);
  /** What the running loop reads. State would be stale inside it. */
  const now = useRef({ house: true, plugged: true, power: null as Power | null, gone: false });
  now.current.house = houseOn;
  now.current.plugged = plugged;

  useEffect(() => {
    const live = now.current;
    live.gone = false;
    const awake = stayAwake();
    void watchPower(setCharger).then((p) => {
      if (live.gone) return p?.stop();
      live.power = p;
      setCharger(p ? p.on() : null);
    });
    return () => {
      live.gone = true;
      live.power?.stop();
      awake();
    };
  }, []);

  async function run() {
    const live = now.current;
    setHouseOn(true);
    setPlugged(true);
    try {
      setPhase({ name: "opening", step: "Making two test accounts" });
      const [seller, payer] = await Promise.all([newAccount(), newAccount()]);
      const phones = await Promise.all(Array.from({ length: ROOMS }, newPhoneKey));
      const keys = await Promise.all(phones.map(publicKey));
      setPhase({ name: "opening", step: "Putting the rooms' money in the contract" });
      const [offset, netNow] = await Promise.all([clockOffset(), networkTime()]);
      const time = () => Date.now() + offset;
      const start = Math.max(netNow, Math.floor(time() / 1000)) + 16;
      const opened = await openHouse(
        seller, { token: TEST_TOKEN, price: PRICE, minute: 1, start, hours: 1, wait: 30 },
        keys.map((phone) => ({ payer: payer.publicKey(), phone, amount: EACH })), [payer],
      );
      const house = opened.value;
      for (let wait = start * 1000 - time(); wait > 0; wait = start * 1000 - time()) {
        if (live.gone) return;
        const secs = Math.ceil(wait / 1000);
        setPhase({ name: "opening", step: secs > 1 ? `The hour starts in ${secs} seconds` : "The hour starts in a moment" });
        await sleep(Math.min(wait, 500));
      }

      const logs: Log[] = Array.from({ length: ROOMS }, () => ({}));
      const seen = () => logs.map((log) => hourOf(log, start, 1, 0));
      while (time() < (start + 60) * 1000) {
        if (live.gone) return;
        const mine = live.power ? live.power.on() : live.plugged && live.house;
        logs.forEach((log, room) => look(log, time(), 1, room === MINE ? mine : live.house));
        setPhase({ name: "live", house, rooms: seen(), second: Math.floor(time() / 1000 - start), opened: opened.hash });
        await sleep(200);
      }

      const rooms = seen();
      setPhase({ name: "closing", house, rooms, step: "The phones sign what they saw" });
      const reports = await Promise.all(phones.map((key, room) =>
        signReport(key, { contract: CONTRACT, house, hour: 0, room }, rooms[room]!)));
      while ((await networkTime()) < start + 60) await sleep(700);
      setPhase({ name: "closing", house, rooms, step: "The contract counts and pays" });
      const closed = await closeHour(payer, house, reports);
      setPhase({ name: "done", house, rooms, hour: closed.value, tx: closed.hash, ms: closed.ms });
    } catch (e) {
      if (!live.gone) setPhase({ name: "failed", why: sayError(e) });
    }
  }

  const running = phase.name === "live" || phase.name === "closing" || phase.name === "done";
  return (
    <div className="grid gap-8">
      <header className="grid gap-2">
        <h1>One hour in one minute</h1>
        <p className="max-w-[60ch] text-muted">
          A real contract on Stellar testnet, with test money. One second stands for one minute. You are room {ROOMS},
          and the other four rooms are simulated.
        </p>
      </header>

      {!running && (
        <div className="grid max-w-xl gap-5">
          <p>
            {charger === undefined ? "Looking for a charger."
              : charger === null ? "This browser does not show its charger, so a button will stand in for it."
              : charger ? "This device is on its charger. When the hour runs, pull the plug and watch your room."
              : "Plug in this device’s charger first, so that you can pull it out."}
          </p>
          {phase.name === "failed" && (
            <>
              <Problem>{phase.why}</Problem>
              <p>Until it works again, this is an hour that was paid earlier:</p>
              <Sample />
            </>
          )}
          <Button size="lg" onPress={run} isPending={phase.name === "opening"} isDisabled={charger === undefined}>
            {phase.name === "opening" ? phase.step : phase.name === "failed" ? "Try again" : "Start the hour"}
          </Button>
          {phase.name === "ready" && (
            <>
              <h2 className="mt-8">What you will get</h2>
              <Sample />
            </>
          )}
        </div>
      )}

      {running && <House phase={phase} />}

      {phase.name === "live" && (
        <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-3 border-t border-rule bg-paper px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:static sm:m-0 sm:border-0 sm:p-0">
          <Button size="lg" onPress={() => setHouseOn((on) => !on)}>
            {houseOn ? "Cut the light in the whole house" : "Bring the light back"}
          </Button>
          {charger === null
            ? <Button size="lg" variant="tertiary" onPress={() => setPlugged((on) => !on)}>
                {plugged ? "Pull your plug" : "Put your plug back"}
              </Button>
            : <p className="self-center font-medium">{charger ? "Now pull out your real charger." : "Your charger is out. Put it back when you like."}</p>}
        </div>
      )}
      {phase.name === "closing" && <p role="status" className="text-lg">{phase.step}</p>}
      <AnimatePresence>
        {phase.name === "done" && <Result phase={phase} real={charger !== null} again={() => setPhase({ name: "ready" })} />}
      </AnimatePresence>
    </div>
  );
}

function House({ phase }: { phase: Extract<Phase, { rooms: Seen[] }> }) {
  const { lit, sure } = decide(false, phase.rooms);
  const current = Math.max(0, Math.min(59, phase.name === "live" ? phase.second : 59));
  const known = phase.name === "live" ? (1n << BigInt(Math.min(60, Math.max(0, phase.second + 1)))) - 1n : FULL;
  const houseLit = bit(lit, current);
  const alone = phase.name === "live" && differs(phase.rooms, current, houseLit);
  return (
    <section className="grid gap-5 rounded-lg border border-rule bg-cotton p-5 sm:p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2>The house</h2>
        <span className="num text-muted">
          {phase.name === "live" ? `Minute ${Math.min(60, phase.second + 1)} of 60` : `${count(lit & known)} minutes with light`}
        </span>
      </div>
      <div className="grid items-end gap-3 sm:grid-cols-[9rem_1fr_2rem]">
        <span className="hidden font-medium sm:block">Decides the money</span>
        <HourLine seen={known} lit={lit & known} sure={sure} tall />
        <span className="num hidden text-right sm:block">{count(lit & known)}</span>
      </div>
      <ul className="m-0 grid list-none gap-3 border-t border-rule p-0 pt-5">
        {phase.rooms.map((room, i) => (
          <li key={i} className="grid grid-cols-[5.5rem_1fr_1.5rem] items-center gap-3 sm:grid-cols-[9rem_1fr_2rem]">
            <span className={i === MINE ? "font-medium" : "text-muted"}>{i === MINE ? "Your room" : `Room ${i + 1}`}</span>
            <HourLine {...room} />
            <span className="num text-right text-sm text-muted">{count(room.lit)}</span>
          </li>
        ))}
      </ul>
      {phase.name === "live" && (
        <p role="status" className="min-h-12 sm:min-h-6">
          {!alone ? "The rooms agree."
            : houseLit ? "Only your phone says dark, so the house stays lit."
            : "The house is dark. Only your phone still has power, so nobody pays for this minute."}
        </p>
      )}
    </section>
  );
}

/** True while this device sees something else than the house in the current minute. */
function differs(rooms: Seen[], minute: number, houseLit: boolean): boolean {
  const mine = rooms[MINE]!;
  return bit(mine.seen, minute) && bit(mine.lit, minute) !== houseLit;
}

function Result({ phase, real, again }: { phase: Extract<Phase, { name: "done" }>; real: boolean; again: () => void }) {
  const lit = count(phase.hour.lit);
  const mine = phase.rooms[MINE]!;
  const out = count(mine.seen & ~mine.lit);
  const back = EACH - PRICE * BigInt(lit);
  return (
    <motion.section className="grid gap-6" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.23, 1, 0.32, 1] }}>
      <h2 className="max-w-none text-3xl sm:text-4xl">
        {lit} of 60 minutes had light. {back > 0n ? `${coins(back)} came back to you.` : "Nothing to give back."}
      </h2>
      {real && (
        <p>
          {out > 0
            ? `Your own charger was out for ${minutes(out)}, and this device noticed.`
            : "Your own charger stayed in all the time. Run it again and pull it out to test this device."}
        </p>
      )}
      <dl className="m-0 grid grid-cols-2 gap-6 border-y border-rule py-6 sm:grid-cols-4">
        <Figure name="You put in">{coins(EACH)}</Figure>
        <Figure name="You paid">{coins(EACH - back)}</Figure>
        <Figure name="Seller got" note="from five rooms">{coins(phase.hour.paid)}</Figure>
        <Figure name="Paid out in">{(phase.ms / 1000).toFixed(1)} s</Figure>
      </dl>
      <p className="flex flex-wrap gap-x-6 gap-y-2">
        <Receipt href={txLink(phase.tx)}>See the payment on Stellar</Receipt>
        <a className="link" href={`#/house/${phase.house}`}>Open house {phase.house}</a>
      </p>
      <p className="max-w-[60ch] text-sm text-muted">
        One test account pays for all five rooms here, so Stellar shows the money of the five rooms together.
      </p>
      <div className="flex flex-wrap gap-3">
        <a className="button button--primary button--lg inline-flex no-underline" href="#/new">Set up a real house</a>
        <Button size="lg" variant="tertiary" onPress={again}>Run it again</Button>
      </div>
    </motion.section>
  );
}
