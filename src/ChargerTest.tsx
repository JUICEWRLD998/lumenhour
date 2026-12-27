import { useEffect, useRef, useState } from "react";
import { CONTRACT, TEST_TOKEN, newAccount, openHouse, read, sendReport, server, txLink } from "../lib/chain.ts";
import { hourOf, look, type Log } from "../lib/log.ts";
import { count } from "../lib/minutes.ts";
import { newPhoneKey, publicKey, signReport } from "../lib/phone.ts";
import { nativeToScVal } from "@stellar/stellar-sdk";
import { stayAwake, watchPower, type Power } from "./power.ts";

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour12: false });

/** Phase 0: does a real charger, pulled out of a real device, reach the contract? */
export function ChargerTest() {
  const [on, setOn] = useState<boolean | null>(null);
  const [supported, setSupported] = useState(true);
  const [lines, setLines] = useState<{ text: string; link?: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const power = useRef<Power | null>(null);
  const say = (text: string, link?: string) =>
    setLines((all) => [...all, { text: `${clock(Date.now())}  ${text}`, link }]);

  useEffect(() => {
    const release = stayAwake();
    void watchPower((now) => {
      setOn(now);
      say(now ? "Charger has power" : "Charger lost power");
    }).then((p) => {
      power.current = p;
      setSupported(p !== null);
      if (p) setOn(p.on());
    });
    return () => {
      power.current?.stop();
      release();
    };
  }, []);

  async function run() {
    setBusy(true);
    try {
      say("Making a test house on Stellar testnet");
      const [seller, payer] = await Promise.all([newAccount(), newAccount()]);
      const phone = await newPhoneKey();
      // Two spare keys fill the other rooms. They never report, so this phone alone decides nothing.
      const spare = await Promise.all([newPhoneKey(), newPhoneKey()]);
      const phones = await Promise.all([phone, ...spare].map(publicKey));
      const start = Number((await server.getLatestLedger()).closeTime) + 15;
      const opened = await openHouse(
        seller,
        { token: TEST_TOKEN, price: 1000n, minute: 1, start, hours: 1, wait: 0 },
        phones.map((key) => ({ payer: payer.publicKey(), phone: key, amount: 100_000n })),
        [payer],
      );
      say(`House ${opened.value} is open`, txLink(opened.hash));

      const log: Log = {};
      await sleep(Math.max(0, start * 1000 - Date.now()));
      say("Recording for 60 seconds. Pull the charger out now, then put it back.");
      while (Date.now() < (start + 60) * 1000) {
        look(log, Date.now(), 1, power.current!.on());
        await sleep(200);
      }

      const said = hourOf(log, start, 1, 0);
      say(`Awake ${count(said.seen)} s, with power ${count(said.lit)} s. Signing.`);
      const report = await signReport(phone, { contract: CONTRACT, house: opened.value, hour: 0, room: 0 }, said);
      while (Number((await server.getLatestLedger()).closeTime) < start + 60) await sleep(1000);
      const sent = await sendReport(payer, opened.value, 0, report);
      say(sent.value ? "The contract accepted the signed report" : "A report was already there", txLink(sent.hash));

      const u32 = (n: number) => nativeToScVal(n, { type: "u32" });
      const kept = await read<[bigint, bigint]>("said", [u32(opened.value), u32(0), u32(0)]);
      const same = kept[0] === said.seen && kept[1] === said.lit;
      say(same ? `PASS: Stellar holds ${count(kept[1])} lit seconds, the same as this device` : "FAIL: masks differ");
    } catch (e) {
      say(`FAIL: ${e instanceof Error ? e.message : String(e)}`);
    }
    setBusy(false);
  }

  return (
    <main style={{ font: "18px/1.5 system-ui", maxWidth: 640, margin: "0 auto", padding: 20 }}>
      <h1>{!supported ? "This browser does not show its charger" : on === null ? "Looking" : on ? "On power" : "Dark"}</h1>
      <button onClick={run} disabled={busy || !supported || on === null} style={{ font: "inherit", padding: "12px 20px" }}>
        Start the charger test
      </button>
      <ol style={{ paddingLeft: 0, listStyle: "none" }}>
        {lines.map((l, i) => (
          <li key={i}>{l.text} {l.link && <a href={l.link} target="_blank" rel="noreferrer">open</a>}</li>
        ))}
      </ol>
    </main>
  );
}
