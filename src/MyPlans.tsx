import { useEffect, useState } from "react";
import type { Plan } from "../lib/plan.ts";
import { clock, day } from "./format.ts";
import { myPlans } from "./store.ts";

/** The plans this browser made, the newest first. Loads the plan decoder only when saved plans exist. */
export function useMyPlans() {
  const [plans, setPlans] = useState<{ link: string; plan: Plan }[]>([]);
  useEffect(() => {
    let gone = false;
    void myPlans().then(async (links) => {
      if (gone || links.length === 0) return;
      const { decodePlan } = await import("../lib/plan.ts");
      if (gone) return;
      setPlans(links.flatMap((link) => {
        const plan = decodePlan(link);
        return plan ? [{ link, plan }] : [];
      }));
    }, () => undefined);
    return () => { gone = true; };
  }, []);
  return plans;
}

/** Each link leads to the plan, and to the house once it is open. */
export function MyPlans() {
  const plans = useMyPlans();
  if (plans.length === 0) return null;
  return (
    <section className="grid content-start gap-3">
      <h2>Houses you sell to</h2>
      <ul className="m-0 list-none border-t border-rule p-0">
        {plans.map(({ link, plan }) => (
          <li key={link} className="border-b border-rule">
            <a className="flex justify-between gap-4 py-4 no-underline hover:bg-cotton" href={`#/join/${link}`}>
              <span className="font-medium whitespace-nowrap">House {plan.house}</span>
              <span className="num text-muted">{day(plan.start)}, {clock(plan.start)}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
