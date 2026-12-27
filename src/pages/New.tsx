import { Button, Description, Label, NumberField, TextArea, TextField } from "@heroui/react";
import { useState } from "react";
import { TEST_TOKEN, UNITS, networkTime, newAccount, openHouse } from "../../lib/chain.ts";
import { findCodes, fromCode } from "../../lib/code.ts";
import { clock, coins, sayError } from "../format.ts";
import { myHouses, save } from "../store.ts";
import { Problem } from "../ui.tsx";

/** Free test accounts hold 10,000 coins, and some of it must stay for fees. */
const MOST = 9_900n * UNITS;
const WAIT = 6 * 3600;

export function NewHouse() {
  const [text, setText] = useState("");
  const [price, setPrice] = useState(6);
  const [hours, setHours] = useState(24);
  const [step, setStep] = useState("");
  const [problem, setProblem] = useState("");
  const codes = findCodes(text);
  const perMinute = BigInt(Math.round((price * Number(UNITS)) / 60));
  const perRoom = perMinute * 60n * BigInt(hours);
  const total = perRoom * BigInt(codes.length);
  const missing = codes.length < 3 ? `Paste at least 3 room codes. ${codes.length} found so far.`
    : codes.length > 40 ? "A house can have 40 rooms at most."
    : perMinute <= 0n ? "Set a price above zero."
    : total > MOST ? "That is more than the 9,900 test XLM one account can hold. Lower the price or the hours."
    : "";

  async function open() {
    setProblem("");
    try {
      setStep("Getting test money");
      const [seller, payer] = await Promise.all([newAccount(), newAccount()]);
      setStep("Putting the money in the contract");
      const start = (Math.floor((await networkTime()) / 60) + 2) * 60;
      const { value: id } = await openHouse(
        seller, { token: TEST_TOKEN, price: perMinute, minute: 60, start, hours, wait: WAIT },
        codes.map((code) => ({ payer: payer.publicKey(), phone: fromCode(code), amount: perRoom })), [payer],
      );
      await save("houses", [{ id, seller: seller.secret(), payer: payer.secret(), opened: start }, ...await myHouses()]);
      location.hash = `#/house/${id}`;
    } catch (e) {
      setProblem(sayError(e));
      setStep("");
    }
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
      <form className="grid content-start gap-7" onSubmit={(e) => { e.preventDefault(); void open(); }}>
        <div className="grid gap-2">
          <h1>Set up a house</h1>
          <p className="text-muted">
            In each room, open <a className="link" href="#/phone">Phone</a> on an old Android phone and send you its code.
          </p>
        </div>
        <TextField className="w-full" value={text} onChange={setText}>
          <Label>Room codes</Label>
          <TextArea rows={5} className="w-full" placeholder="Paste the messages you got" />
          <Description>Whole chat messages are fine. {codes.length} {codes.length === 1 ? "code" : "codes"} found.</Description>
        </TextField>
        <div className="grid gap-6 sm:grid-cols-2">
          <NumberField value={price} onChange={(v) => setPrice(v ?? 0)} minValue={0.01} maxValue={9999} fullWidth>
            <Label>Price of one hour of light, per room, in XLM</Label>
            <NumberField.Group>
              <NumberField.DecrementButton /><NumberField.Input /><NumberField.IncrementButton />
            </NumberField.Group>
          </NumberField>
          <NumberField value={hours} onChange={(v) => setHours(Math.max(1, Math.round(v ?? 1)))} minValue={1} maxValue={8784} fullWidth>
            <Label>How many hours</Label>
            <NumberField.Group>
              <NumberField.DecrementButton /><NumberField.Input /><NumberField.IncrementButton />
            </NumberField.Group>
          </NumberField>
        </div>
        {problem && <Problem>{problem}</Problem>}
        <div className="grid gap-2">
          <Button type="submit" size="lg" isDisabled={!!missing} isPending={!!step}>{step || "Open the house"}</Button>
          {missing && <p className="text-sm text-muted">{missing}</p>}
        </div>
      </form>
      <aside className="content-start self-start rounded-lg border border-rule bg-cotton p-6">
        <h2>What goes in</h2>
        <dl className="num mt-4 grid grid-cols-[1fr_auto] gap-y-3">
          <dt className="text-muted">Rooms</dt><dd className="m-0 text-right">{codes.length}</dd>
          <dt className="text-muted">Each room, if the light never goes</dt><dd className="m-0 text-right">{coins(perRoom)}</dd>
          <dt className="border-t border-rule pt-3 font-medium">Total</dt>
          <dd className="m-0 text-right border-t border-rule pt-3 font-medium">{coins(total)}</dd>
        </dl>
        <p className="mt-5 text-sm text-muted">
          Starts about {clock(Date.now() / 1000 + 90)}. The seller is paid after each hour for the minutes with light.
          What is left after the last hour comes back by itself. This version uses test money, and this browser holds
          both test accounts, the seller’s and the payer’s.
        </p>
      </aside>
    </div>
  );
}
