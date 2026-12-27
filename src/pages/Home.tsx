import { useEffect, useState } from "react";
import { txLink } from "../../lib/chain.ts";
import { FULL, maskOf } from "../../lib/minutes.ts";
import { day } from "../format.ts";
import { HourLine } from "../HourLine.tsx";
import { myHouses, type MyHouse } from "../store.ts";
import { Receipt } from "../ui.tsx";

const filled = "button button--primary button--lg inline-flex no-underline";
const plain = "button button--tertiary button--lg inline-flex no-underline";

/** House 357584, closed on testnet by `npm run demo` on 27 December 2026. */
const SAMPLE = {
  lit: maskOf((m) => m < 20 || m >= 37),
  tx: "3fce9380aa6c8545844b1d06e952c8aca41e4988af172494a127803ef9543ea2",
};

export function Home() {
  const [mine, setMine] = useState<MyHouse[]>([]);
  useEffect(() => void myHouses().then(setMine, () => undefined), []);
  return (
    <div className="grid gap-14">
      <section className="grid gap-6">
        <h1 className="max-w-[16ch] text-4xl sm:text-6xl">Pay for light only while it is on</h1>
        <p className="max-w-[56ch] text-lg text-muted">
          Your house puts the month’s generator money in a safe place. An old phone on a charger in each room notes
          when there is light. The seller is paid for those minutes, and the rest comes back to you.
        </p>
        <div className="flex flex-wrap gap-3">
          <a className={filled} href="#/try">Try it in one minute</a>
          <a className={plain} href="#/new">Set up a house</a>
        </div>
      </section>

      <figure className="m-0 grid gap-3 rounded-lg border border-rule bg-cotton p-5 sm:p-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-xl font-medium">43 of 60 minutes</span>
          <span className="text-muted">17 minutes not paid</span>
        </div>
        <HourLine seen={FULL} lit={SAMPLE.lit} tall />
        <figcaption className="flex flex-wrap justify-between gap-x-6 text-sm text-muted">
          <span>A test hour with five simulated rooms. Each tick is one minute.</span>
          <Receipt href={txLink(SAMPLE.tx)}>See it on Stellar</Receipt>
        </figcaption>
      </figure>

      {mine.length > 0 && (
        <section className="grid gap-3">
          <h2>Houses you opened</h2>
          <ul className="m-0 list-none border-t border-rule p-0">
            {mine.map((h) => (
              <li key={h.id} className="border-b border-rule">
                <a className="flex justify-between py-4 no-underline hover:bg-cotton" href={`#/house/${h.id}`}>
                  <span className="font-medium">House {h.id}</span>
                  <span className="text-muted">{day(h.opened)}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid gap-8 sm:grid-cols-[1fr_2fr]">
        <h2>How a house works</h2>
        <ol className="m-0 grid list-none gap-6 p-0">
          <Step name="Each room leaves a phone on its charger">
            The phone opens one page and shows a room code. When the light goes, the charger stops, and the phone
            knows the minute.
          </Step>
          <Step name="One person opens the house">
            They paste the room codes, agree the price of an hour with the seller, and put the money in. From then on
            nobody can take it, not even us.
          </Step>
          <Step name="Every hour pays for itself">
            The phones sign what they saw. The seller gets the minutes with light. After the last hour, what is left
            goes back by itself.
          </Step>
        </ol>
      </section>

      <section className="grid gap-8 sm:grid-cols-[1fr_2fr]">
        <h2>When phones disagree</h2>
        <p className="max-w-[60ch]">
          One phone never decides. The house goes dark, or comes back on, only when at least two phones are awake and
          more of them agree than disagree. So a loose plug costs the seller nothing, and one dishonest room changes
          nothing.
        </p>
      </section>
    </div>
  );
}

function Step({ name, children }: { name: string; children: string }) {
  return (
    <li className="max-w-[60ch] border-t border-rule pt-4">
      <h3 className="mb-1">{name}</h3>
      <p className="text-muted">{children}</p>
    </li>
  );
}
