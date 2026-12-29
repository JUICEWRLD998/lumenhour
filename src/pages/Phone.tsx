import { Button } from "@heroui/react";
import { useEffect, useState } from "react";
import { txLink } from "../../lib/chain.ts";
import { count } from "../../lib/minutes.ts";
import { clock, coins, day, minutes, sayError } from "../format.ts";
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
    let leave = () => {};
    const left = new Promise<void>((done) => { leave = done; });
    const waiting = new AbortController();
    const awake = stayAwake();
    // Two tabs with one key would sign two different hours, so only one tab may be the meter. The other waits for its turn.
    const elsewhere = setTimeout(() => setState("elsewhere"), 1000);
    void navigator.locks.request("meter", { signal: waiting.signal }, async () => {
      clearTimeout(elsewhere);
      const meter = await Meter.start(setView);
      if (!waiting.signal.aborted) setState(meter ? "running" : "unsupported");
      await left;
      await meter?.stop();
    }).catch((e) => { if (!waiting.signal.aborted) setFailed(sayError(e)); });
    return () => {
      clearTimeout(elsewhere);
      waiting.abort();
      leave();
      awake();
    };
  }, []);

  if (failed) return <Problem>This phone could not start. {failed}</Problem>;
  if (state === "elsewhere") return <Notice title="Already open">This page is open in another tab, and only one can watch the charger. Close the other one, and this one takes over.</Notice>;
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
  return (
    <div className="grid max-w-xl gap-8">
      <PowerNow on={view.power} />
      {view.expected !== null && (
        <p role="status">
          Waiting for house {view.expected} to open. Leave this page open; it joins as soon as every room agrees.
        </p>
      )}
      {view.lastHouse !== null && (
        <p>
          <a className="link" href={`#/house/${view.lastHouse}`}>House {view.lastHouse}</a> has ended for this room. What
          the room did not use goes back to its account.
        </p>
      )}
      {view.code ? <SendCode code={view.code} /> : (
        <section className="grid gap-3">
          <h1>{view.offline ? "Connect this phone to the internet" : "Making this room’s code"}</h1>
          <p role="status" className="text-muted">
            {view.offline
              ? "It needs the internet once to make the room’s code. It tries again by itself when it is connected."
              : "The room gets its own account with free test money. This takes a few seconds."}
          </p>
        </section>
      )}
      {view.code && view.offline && <p role="status" className="text-sm text-muted">No internet right now. This phone joins its house when it is back.</p>}
      <Care />
      <Trouble view={view} />
    </div>
  );
}

function SendCode({ code }: { code: string }) {
  const [said, setSaid] = useState("");
  const share = async () => {
    const text = `My room code for Lumenhour: ${code}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setSaid("Copied. Paste it in a message to the seller.");
      }
    } catch (e) {
      // Closing the share menu is not a problem.
      if (!(e instanceof DOMException && e.name === "AbortError")) setSaid("Press and hold the code to copy it, then send it to the seller.");
    }
  };
  return (
    <section className="grid gap-4">
      <h1>Send this room’s code to the seller</h1>
      <code className="block rounded-lg border border-rule bg-cotton p-4 text-sm break-all">{code}</code>
      <Button size="lg" fullWidth onPress={share}>Send the code</Button>
      {said && <p role="status">{said}</p>}
      <h2 className="mt-4">What happens next</h2>
      <ol className="m-0 list-none border-t border-rule p-0">
        {NEXT.map((step, i) => (
          <li key={step} className="grid grid-cols-[1.5rem_1fr] border-b border-rule py-3 last:border-0">
            <span className="num text-muted">{i + 1}</span><span>{step}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

const NEXT = [
  "The seller sends you a link with the price and the hours.",
  "Open the link on this phone, in this same browser, and agree.",
  "Come back to this page and leave it open. The phone joins the house by itself.",
];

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
        ) : (
          <p className="text-muted">
            {view.before.length === 0 ? `The house starts on ${day(house.start)} at ${clock(house.start)}.`
              : "The last hour is over. This phone is free again when that hour is paid."}
          </p>
        )}
        {view.money && <Spent money={view.money} />}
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
        {view.offline && "No internet right now. The phone keeps noting the minutes and sends them when it is back. "}
        {view.waiting > 0 && `${view.waiting} ${view.waiting === 1 ? "hour waits" : "hours wait"} to be sent. `}
        {view.lastSent ? <>Last report sent. <Receipt href={txLink(view.lastSent)} /></>
          : view.waiting === 0 && "The first report goes out when the hour ends."}
      </p>
      <Care />
      <Trouble view={view} />
    </div>
  );
}

function Spent({ money }: { money: NonNullable<MeterView["money"]> }) {
  const hours = `${money.hours} ${money.hours === 1 ? "hour" : "hours"}`;
  return (
    <p className="num text-sm text-muted">
      {money.hours > 0 && <>Paid so far: {coins(money.spent)} for {hours}. </>}
      {money.left > 0n ? <>This room has {coins(money.left)} left in the house.</>
        : "This room’s money is used up, so it no longer pays and its phone no longer counts."}
    </p>
  );
}

function Trouble({ view }: { view: MeterView }) {
  if (!view.problem) return null;
  return <Problem>{view.problem.replace(/\.$/, "")}. This phone keeps noting the minutes and tries again.</Problem>;
}

function Care() {
  return (
    <p className="border-t border-rule pt-4 text-sm text-muted">
      Keep this page open and the phone on its charger. Use a socket that goes off with the light, not one on an
      inverter or a power bank.
    </p>
  );
}
