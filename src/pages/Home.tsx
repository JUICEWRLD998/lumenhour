import { Sample } from "../Sample.tsx";
import { MyPlans } from "./New.tsx";

const filled = "button button--primary button--lg inline-flex no-underline";
const plain = "button button--tertiary button--lg inline-flex no-underline";

export function Home() {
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

      <MyPlans />

      <section className="grid gap-8 sm:grid-cols-[1fr_2fr]">
        <h2>How a house works</h2>
        <ol className="m-0 grid list-none gap-6 p-0">
          <Step name="Each room leaves a phone on its charger">
            The phone opens one page and shows a room code. When the light goes, the charger stops, and the phone
            knows the minute.
          </Step>
          <Step name="Every room agrees on its own phone">
            The seller pastes the room codes, sets the price of an hour, and sends one link to all. When the last room
            has agreed, each room’s money moves into the contract. From then on nobody can take it, not even us.
          </Step>
          <Step name="Every hour pays for itself">
            The phones report what they saw. The seller gets the minutes with light. After the last hour, what is left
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
