import { Button, Skeleton } from "@heroui/react";
import type { Keypair } from "@stellar/stellar-sdk";
import { useMemo, useState, type ReactNode } from "react";
import { agree, decodePlan, shareOf, signers, type Plan } from "../../lib/plan.ts";
import { usePlan, type View } from "../follow.ts";
import { clock, coins, day, sayError } from "../format.ts";
import { expectHouse } from "../meter.ts";
import { Problem } from "../ui.tsx";
import { Terms } from "./New.tsx";

export function Join({ link }: { link: string }) {
  const plan = useMemo(() => decodePlan(link), [link]);
  if (plan) return <PlanPage plan={plan} />;
  return (
    <div className="grid gap-3">
      <h1>This link is broken</h1>
      <p className="max-w-[56ch] text-lg text-muted">
        A part of it is missing. Ask the seller to send it again, and open it from the message instead of typing it.
      </p>
    </div>
  );
}

function PlanPage({ plan }: { plan: Plan }) {
  const { view, problem, refresh } = usePlan(plan);
  const people = signers(plan);
  const status = (who: string) => !view ? "Checking" : view.agreed.has(who) ? "Agreed" : "Not yet";
  const here = view?.room?.publicKey();
  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[3fr_2fr] lg:grid-rows-[auto_1fr]">
      <header className="grid content-start gap-2">
        <h1>Plan for house {plan.house}</h1>
        <p className="text-muted">
          One seller and {plan.rooms.length} rooms. The house opens when all of them have agreed to the same terms.
        </p>
      </header>
      <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1"><Terms title="The terms" {...plan} /></div>
      <div className="grid content-start gap-10">
        {view ? <Next plan={plan} view={view} stuck={!!problem} refresh={refresh} /> : <Skeleton className="h-40 w-full rounded-lg" />}
        {problem && <Problem>{problem}</Problem>}
        <section className="grid gap-3">
          <h2>{view ? `${view.agreed.size} of ${people.length} agreed` : "Who agreed"}</h2>
          <ul className="m-0 list-none border-t border-rule p-0">
            {people.map((who, i) => (
              <li key={who} className="flex justify-between gap-4 border-b border-rule py-3">
                <span>{i === 0 ? "Seller" : `Room ${i}`}{who === here || (i === 0 && view?.seller) ? " (you)" : ""}</span>
                <span className={status(who) === "Agreed" ? "font-medium" : "text-muted"}>{status(who)}</span>
              </li>
            ))}
          </ul>
          {view?.seller && <p className="text-sm text-muted">Rooms are in the order of the codes you pasted.</p>}
        </section>
      </div>
    </div>
  );
}

/** The one thing this person can do now. */
function Next({ plan, view, stuck, refresh }: { plan: Plan; view: View; stuck: boolean; refresh: () => void }) {
  const start = `${day(plan.start)}, ${clock(plan.start)}`;
  if (view.state === "ready" || view.state === "open") {
    return (
      <Part title="Everybody agreed">
        <p role="status">{stuck ? "The house is not open yet, and no money has moved." : "Opening the house and moving the money into the contract."}</p>
      </Part>
    );
  }
  if (view.state !== "asking") {
    return (
      <Part title={view.state === "late" ? "The start time has passed" : "This plan cannot open"}>
        <p>
          {view.state === "late" ? `The house was not open by ${start}. ` : "Another house already has this number. "}
          No money moved. {view.seller ? "The room codes stay the same, so you can use them again."
            : "Ask the seller for a new plan. Your room code stays the same."}
        </p>
        {view.seller && <a className="button button--primary button--lg inline-flex no-underline" href="#/new">Make a new plan</a>}
      </Part>
    );
  }
  if (!view.agreed.has(plan.seller)) {
    return (
      <Part title="Ask for the link again">
        <p>The seller has not agreed to these terms. The link may have been changed on its way.</p>
      </Part>
    );
  }
  if (!view.room && !view.seller) {
    return (
      <Part title="You can read this plan">
        <p>
          Only its seller and its rooms can agree. Did this phone send a room code? Then open the link in the same
          browser as its Phone page.
        </p>
      </Part>
    );
  }
  return (
    <>
      {view.room && <RoomPart plan={plan} view={view} room={view.room} start={start} refresh={refresh} />}
      {view.seller && <SellerPart plan={plan} start={start} />}
    </>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return <section className="grid max-w-[60ch] justify-items-start gap-4"><h2>{title}</h2>{children}</section>;
}

function RoomPart({ plan, view, room, start, refresh }: { plan: Plan; view: View; room: Keypair; start: string; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const most = coins(shareOf(plan));
  const say = async () => {
    setBusy(true);
    setProblem("");
    try {
      await agree(room, plan, view.phone);
      await expectHouse(plan.house);
      refresh();
    } catch (e) {
      setProblem(sayError(e));
    }
    setBusy(false);
  };
  if (view.agreed.has(room.publicKey())) {
    return (
      <Part title="This room has agreed">
        <p>
          When the last room agrees, {most} moves into the contract and the house opens. If that does not happen
          by {start}, nothing is paid. Your agreement counts until then and cannot be taken back. A newer plan does not
          cancel this one: agree to both, and both can take money.
        </p>
        <p className="text-muted">You can close this page. Keep the <a className="link" href="#/phone">Phone page</a> open, it joins by itself.</p>
      </Part>
    );
  }
  if (view.why) {
    return (
      <Part title="This room cannot agree">
        <p>{view.why}. Ask the seller for a new plan, made with the code that your Phone page shows now.</p>
      </Part>
    );
  }
  if (!view.enough) {
    return <Part title="Not enough test money"><p>This room’s account holds less than {most}. Ask the seller for fewer hours or a lower price.</p></Part>;
  }
  return (
    <Part title="Does your room agree?">
      <p>
        Nothing is paid now. When everybody has agreed, {most} moves from this phone’s test account into the contract.
        The seller gets only the minutes with light, and the rest comes back to you.
      </p>
      <Button size="lg" isPending={busy} onPress={say} className="max-sm:w-full">
        {busy ? "Saving your agreement" : `Agree to pay up to ${most}`}
      </Button>
      <p className="text-sm text-muted">Agree only if this link came from the person who sells you light. Your agreement counts until the house starts,
        {" "}{start}, and you cannot take it back before. A newer plan does not cancel it: agree to both, and both can take money.</p>
      {problem && <Problem>{problem}</Problem>}
    </Part>
  );
}

function SellerPart({ plan, start }: { plan: Plan; start: string }) {
  const [said, setSaid] = useState("");
  const share = async () => {
    const text = `Plan for house ${plan.house}: ${coins(plan.price * 60n)} for each hour of light, from ${start}. `
      + `Open it on the phone in your room and agree: ${location.href}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setSaid("Copied. Paste it in a message to the rooms.");
      }
    } catch (e) {
      // Closing the share menu is not a problem.
      if (!(e instanceof DOMException && e.name === "AbortError")) setSaid("Copy the address of this page and send it to the rooms.");
    }
  };
  return (
    <Part title="Send this plan to the rooms">
      <p>
        One link is for all rooms. Each one opens it on its own phone and agrees, until {start}. If a room does not,
        no money moves. You have agreed already, and cannot take that back before the start.
      </p>
      <Button size="lg" onPress={share} className="max-sm:w-full">Send the link</Button>
      {said && <p role="status">{said}</p>}
    </Part>
  );
}
