import { useEffect, useState } from "react";
import { day } from "../format.ts";
import { Sample } from "../Sample.tsx";
import { myHouses, type MyHouse } from "../store.ts";

const filled = "button button--primary button--lg inline-flex no-underline";
const plain = "button button--tertiary button--lg inline-flex no-underline";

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

      <Sample />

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
