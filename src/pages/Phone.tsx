import { Button } from "@heroui/react";
import { useEffect, useState } from "react";
import { txLink } from "../../lib/chain.ts";
import { count } from "../../lib/minutes.ts";
import { clock, minutes } from "../format.ts";
import { HourLine } from "../HourLine.tsx";
import { Meter, type MeterView } from "../meter.ts";
import { stayAwake } from "../power.ts";
import { Problem, Receipt } from "../ui.tsx";

type State = "starting" | "elsewhere" | "unsupported" | "running";

/** The page that stays open on the phone in each room. */
export function Phone() {
  const [state, setState] = useState<State>("starting");
  const [view, setView] = useState<MeterView | null>(null);
  const [failed, setFailed] = useState("");

  useEffect(() => {
    let meter: Meter | null = null;
    let release: (() => void) | undefined;
    let gone = false;
    const awake = stayAwake();
    // Two tabs with one key would sign two different hours, so only one tab may be the meter.
    void navigator.locks.request("meter", { ifAvailable: true }, async (lock) => {
      if (gone) return;
      if (!lock) return setState("elsewhere");
      meter = await Meter.start(setView);
      if (gone) return meter?.stop();
      setState(meter ? "running" : "unsupported");
      if (meter) await new Promise<void>((done) => { release = done; });
    }).catch((e) => setFailed(String(e)));
    return () => {
      gone = true;
      meter?.stop();
      release?.();
      awake();
    };
  }, []);

  if (failed) return <Problem>This phone could not start: {failed}</Problem>;
  if (state === "elsewhere") return <Notice title="Already open">This page is open in another tab. Use that one.</Notice>;
  if (state === "unsupported") {
    return (
      <Notice title="This browser does not show its charger">
        Open this page in Chrome on an Android phone. iPhones and Firefox do not tell a page when the charger has power.
      </Notice>
    );
  }
  if (!view) return <p className="text-muted">Starting</p>;
  return view.house ? <Running view={view} house={view.house} /> : <Waiting view={view} />;
}

function Notice({ title, children }: { title: string; children: string }) {
  return <div className="grid gap-3"><h1>{title}</h1><p className="text-lg text-muted">{children}</p></div>;
}

function PowerNow({ on }: { on: boolean }) {
  return (
    <div role="status" className={`rounded-lg px-5 py-6 ${on ? "bg-power text-ink" : "bg-ink text-cotton"}`}>
      <p className="text-3xl font-semibold tracking-tight">{on ? "Power is on" : "No power"}</p>
      <p>{on ? "The charger is working." : "The charger gives nothing."}</p>
    </div>
  );
}

function Waiting({ view }: { view: MeterView }) {
  const [done, setDone] = useState("");
  const share = async () => {
    const text = `My room code for Lumenhour: ${view.code}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setDone("Copied. Paste it in a message to the person who opens the house.");
      }
    } catch {
      setDone("");
    }
  };
  return (
    <div className="grid max-w-xl gap-8">
      <PowerNow on={view.power} />
      <section className="grid gap-4">
        <h1>Send this room’s code</h1>
        <p className="text-muted">
          Send it to the person who opens the house. This phone joins by itself when they are done, in under a minute.
        </p>
        <code className="block rounded-lg border border-rule bg-cotton p-4 text-sm break-all">{view.code}</code>
        <Button size="lg" fullWidth onPress={share}>Send the code</Button>
        {done && <p role="status">{done}</p>}
      </section>
      <Care />
      {view.problem && <Problem>{view.problem}</Problem>}
    </div>
  );
}

function Running({ view, house }: { view: MeterView; house: NonNullable<MeterView["house"]> }) {
  const from = (hour: number) => house.start + hour * 3600;
  return (
    <div className="grid max-w-xl gap-8">
      <PowerNow on={view.power} />
      <section className="grid gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1>Room {house.room + 1}</h1>
          <a className="link" href={`#/house/${house.id}`}>House {house.id}</a>
        </div>
        {view.now ? (
          <>
            <HourLine {...view.now.seen} tall />
            <p className="flex justify-between text-sm text-muted">
              <span>{clock(from(view.now.hour))}</span>
              <span>{minutes(count(view.now.seen.lit))} with power so far</span>
              <span>{clock(from(view.now.hour + 1))}</span>
            </p>
          </>
        ) : <p className="text-muted">The house starts at {clock(house.start)}.</p>}
      </section>
      {view.before.length > 0 && (
        <section className="grid gap-2">
          <h2>What this phone saw</h2>
          <ul className="m-0 list-none border-t border-rule p-0">
            {view.before.map(({ hour, seen }) => (
              <li key={hour} className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center gap-3 border-b border-rule py-3">
                <span className="num text-sm text-muted">{clock(from(hour))}</span>
                <HourLine {...seen} />
                <span className="num text-right text-sm">{count(seen.lit)} min</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-sm text-muted">
        {view.waiting > 0 ? `${view.waiting} signed ${view.waiting === 1 ? "hour waits" : "hours wait"} to be sent. ` : ""}
        {view.lastSent ? <>Last report sent. <Receipt href={txLink(view.lastSent)} /></> : "The first report goes out when the hour ends."}
      </p>
      <Care />
      {view.problem && <Problem>{view.problem} The phone keeps noting the minutes and tries again.</Problem>}
    </div>
  );
}

function Care() {
  return (
    <p className="border-t border-rule pt-4 text-sm text-muted">
      Keep this page open and the phone on its charger. Use a socket that goes off with the light, not one on an
      inverter or a power bank.
    </p>
  );
}
