import { Button, Description, Label, NumberField, Radio, RadioGroup, TextArea, TextField } from "@heroui/react";
import { useEffect, useState, type ReactNode } from "react";
import { UNITS, networkTime } from "../../lib/chain.ts";
import { findRooms, type RoomId } from "../../lib/code.ts";
import { MOST_ROOMS, WAIT, agree, decodePlan, encodePlan, makePlan, shareOf, type Plan } from "../../lib/plan.ts";
import { account } from "../accounts.ts";
import { clock, coins, day, sayError } from "../format.ts";
import { myPlans, save } from "../store.ts";
import { Problem } from "../ui.tsx";

/** Free test accounts hold 10,000 XLM, and some of it must stay for fees. */
const MOST = 9_900n * UNITS;
/** The rooms need some time to agree. */
const AHEAD = 10 * 60;

/** Whole minutes, because phones note whole minutes. */
const inMinutes = (n: number) => (now: number) => Math.ceil(now / 60 + n) * 60;
const nextAt = (hour: number) => (now: number) => {
  const at = new Date(now * 1000);
  at.setHours(hour, 0, 0, 0);
  if (at.getTime() / 1000 < now + AHEAD) at.setDate(at.getDate() + 1);
  return at.getTime() / 1000;
};
const STARTS: Record<string, (now: number) => number> = {
  "In 15 minutes": inMinutes(15),
  "In 1 hour": inMinutes(60),
  "At 6 in the evening": nextAt(18),
  "At 6 in the morning": nextAt(6),
};

function missing(rooms: RoomId[], perMinute: bigint, share: bigint): string {
  if (rooms.length < 3) return `Paste at least 3 room codes. ${rooms.length} found so far.`;
  if (rooms.length > MOST_ROOMS) return `A house can have ${MOST_ROOMS} rooms at most. You pasted ${rooms.length}.`;
  if (new Set(rooms.map((r) => r.payer)).size < rooms.length) return "Two codes are from the same phone. Keep only its newest one.";
  if (perMinute <= 0n) return "Set a price above zero.";
  if (share > MOST) return "A room can hold 9,900 test XLM at most. Lower the price or the hours.";
  return "";
}

/** The seller's page: makes a plan, which every room then has to agree to. */
export function NewHouse() {
  const [text, setText] = useState("");
  const [price, setPrice] = useState(6);
  const [hours, setHours] = useState(24);
  const [choice, setChoice] = useState("In 1 hour");
  const [now, setNow] = useState(() => Date.now() / 1000);
  const [step, setStep] = useState("");
  const [problem, setProblem] = useState("");
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() / 1000), 20_000);
    return () => clearInterval(timer);
  }, []);

  const waiting = useMyPlans().filter(({ plan }) => plan.start > now);
  const rooms = findRooms(text);
  const perMinute = BigInt(Math.round((price * Number(UNITS)) / 60));
  const terms = { price: perMinute, hours };
  const choices = Object.entries(STARTS).map(([name, start]) => [name, start(now)] as const).sort((a, b) => a[1] - b[1]);
  const wrong = missing(rooms, perMinute, shareOf(terms));

  async function make() {
    setProblem("");
    try {
      setStep("Getting your account ready");
      const seller = await account("seller");
      setStep("Making the plan");
      const start = STARTS[choice]!(await networkTime());
      const plan = await makePlan({ ...terms, minute: 60, seller: seller.publicKey(), start, wait: WAIT, rooms });
      await agree(seller, plan, null);
      const link = encodePlan(plan);
      await save("plans", [link, ...await myPlans()]);
      location.hash = `#/join/${link}`;
    } catch (e) {
      setProblem(sayError(e));
      setStep("");
    }
  }

  return (
    <div className="grid gap-x-10 gap-y-12 lg:grid-cols-[3fr_2fr]">
      <form className="grid content-start gap-7" onSubmit={(e) => { e.preventDefault(); void make(); }}>
        <div className="grid gap-2">
          <h1>Set up a house</h1>
          <p className="text-muted">
            This page is for the person who sells the electricity. Ask each room to open{" "}
            <a className="link" href="#/phone">Phone</a> on an old Android phone and send you its code.
          </p>
        </div>
        <TextField className="w-full" value={text} onChange={setText}>
          <Label>Room codes</Label>
          <TextArea rows={5} className="w-full" placeholder="Paste the messages you got" />
          <Description>
            From 3 to {MOST_ROOMS} rooms. Whole chat messages are fine. {rooms.length} {rooms.length === 1 ? "code" : "codes"} found.
          </Description>
        </TextField>
        <div className="grid gap-6 sm:grid-cols-2">
          <NumberField value={price} onChange={(v) => setPrice(v || 0)} minValue={0.01} maxValue={9999} fullWidth>
            <Label>Price of one hour, per room, in XLM</Label>
            <NumberField.Group>
              <NumberField.DecrementButton /><NumberField.Input /><NumberField.IncrementButton />
            </NumberField.Group>
          </NumberField>
          <NumberField value={hours} onChange={(v) => setHours(Math.max(1, Math.round(v || 1)))} minValue={1} maxValue={8784} fullWidth>
            <Label>How many hours</Label>
            <NumberField.Group>
              <NumberField.DecrementButton /><NumberField.Input /><NumberField.IncrementButton />
            </NumberField.Group>
          </NumberField>
        </div>
        <RadioGroup name="start" value={choice} onChange={setChoice}>
          <Label>When it starts</Label>
          <Description>Every room has to agree before then.</Description>
          {choices.map(([name, start]) => (
            <Radio key={name} value={name}>
              <Radio.Content>
                <Radio.Control><Radio.Indicator /></Radio.Control>
                {name}
              </Radio.Content>
              <Description>{day(start)}, {clock(start)}</Description>
            </Radio>
          ))}
        </RadioGroup>
        {waiting.length > 0 && (
          <p className="text-sm text-muted">
            A new plan does not cancel an older one.
            {waiting.map(({ plan }) =>
              ` If house ${plan.house} is not open yet, it can still open and take money until ${day(plan.start)}, ${clock(plan.start)}.`)}
          </p>
        )}
        {problem && <Problem>{problem}</Problem>}
        <div className="grid justify-items-start gap-2">
          <Button type="submit" size="lg" isDisabled={!!wrong} isPending={!!step}>{step || "Make the plan"}</Button>
          <p className="text-sm text-muted">
            {wrong || "Next, you get a link for the rooms. No money moves until every room has agreed."}
          </p>
        </div>
      </form>
      <Terms title="What the rooms will see" {...terms} start={STARTS[choice]!(now)} />
      <MyPlans />
    </div>
  );
}

/** What a room agrees to. The seller sees the same while writing the plan. */
export function Terms({ title, price, hours, start, seller }:
  { title: string; seller?: string } & Pick<Plan, "price" | "hours" | "start">) {
  const end = start + hours * 3600;
  return (
    <aside className="self-start rounded-lg border border-rule bg-cotton p-6">
      <h2>{title}</h2>
      <dl className="num mt-4 mb-5 grid gap-3">
        <Term name="One hour of light">{coins(price * 60n)}</Term>
        <Term name="Hours">{hours.toLocaleString("en")}</Term>
        <Term name="Starts">{day(start)}, {clock(start)}</Term>
        <Term name="Ends">{day(end)}, {clock(end)}</Term>
        {seller && <Term name="Seller">Account ending in {seller.slice(-5)}</Term>}
        <div className="flex justify-between gap-4 border-t border-rule pt-3 font-medium">
          <dt>Most a room can pay</dt><dd className="m-0">{coins(shareOf({ price, hours }))}</dd>
        </div>
      </dl>
      <p className="text-sm text-muted">
        After each hour, the seller is paid for the minutes with light. A minute without light costs nothing. If a
        phone is silent, the hour waits {WAIT / 3600} hours for it, and then the phones that did report decide. What is left after the
        last hour goes back to the room it came from, by itself.
      </p>
    </aside>
  );
}

function Term({ name, children }: { name: string; children: ReactNode }) {
  return <div className="flex justify-between gap-4"><dt className="text-muted">{name}</dt><dd className="m-0 text-right">{children}</dd></div>;
}

/** The plans this browser made, the newest first. */
function useMyPlans() {
  const [plans, setPlans] = useState<{ link: string; plan: Plan }[]>([]);
  useEffect(() => {
    const read = (link: string) => {
      const plan = decodePlan(link);
      return plan ? [{ link, plan }] : [];
    };
    void myPlans().then((links) => setPlans(links.flatMap(read)), () => undefined);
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
