import type { Keypair } from "@stellar/stellar-sdk";
import { useEffect, useState } from "react";
import { Refused, UNITS, balanceOf, networkTime, readHouse } from "../lib/chain.ts";
import { publicKey } from "../lib/phone.ts";
import { agreed, openPlan, shareOf, signers, unfair, type Plan } from "../lib/plan.ts";
import { knownAccount } from "./accounts.ts";
import { sayError } from "./format.ts";
import { load } from "./store.ts";

/** What must stay in an account next to the room's share: the network's minimum, and fees. */
const SPARE = 5n * UNITS;
const LOOK_AGAIN = 5000;

export interface View {
  state: "asking" | "ready" | "open" | "late" | "taken";
  agreed: Map<string, Uint8Array>;
  /** This browser's accounts that belong to the plan. */
  room?: Keypair | undefined;
  /** The key of the phone in this browser. A plan with another one for this room is not safe to agree to. */
  phone: Uint8Array | null;
  /** Why the room must not agree, or null. */
  why: string | null;
  seller?: Keypair | undefined;
  /** False when the room's account holds less than its share. */
  enough: boolean;
}

/** A room spent its money after it agreed. Trying again does not help. */
class Short extends Error {}

async function houseOf(plan: Plan): Promise<"open" | "taken" | null> {
  try {
    const house = await readHouse(plan.house);
    return house.seller === plan.seller && Number(house.start) === plan.start ? "open" : "taken";
  } catch (e) {
    if (e instanceof Refused && e.code === 1) return null;
    throw e;
  }
}

/** The Phone page keeps this record. Here it is only read. */
async function phoneKey(): Promise<Uint8Array | null> {
  const saved = await load<{ key: CryptoKeyPair }>("phone");
  return saved ? publicKey(saved.key) : null;
}

async function look(plan: Plan): Promise<View> {
  const [house, done, now, seller, room, phone] = await Promise.all([
    houseOf(plan), agreed(plan), networkTime(), knownAccount("seller"), knownAccount("room"), phoneKey(),
  ]);
  const mine = plan.rooms.some((r) => r.payer === room?.publicKey()) ? room! : undefined;
  const everybody = signers(plan).every((who) => done.has(who));
  return {
    state: house ?? (now >= plan.start ? "late" : everybody ? "ready" : "asking"),
    agreed: done, room: mine, phone, why: mine ? unfair(plan, mine.publicKey(), phone, now) : null,
    seller: seller?.publicKey() === plan.seller ? seller : undefined,
    enough: !mine || done.has(mine.publicKey()) || await balanceOf(mine.publicKey()) >= shareOf(plan) + SPARE,
  };
}

async function openHouse(sender: Keypair, plan: Plan, view: View): Promise<"open" | "taken"> {
  try {
    await openPlan(sender, plan, view.agreed);
    return "open";
  } catch (e) {
    // Another page may have been faster. Its payment can need a few seconds to show.
    for (let i = 0; i < 3; i++) {
      const house = await houseOf(plan);
      if (house) return house;
      await new Promise((done) => setTimeout(done, 3000));
    }
    const money = await Promise.all(plan.rooms.map((r) => balanceOf(r.payer)));
    const short = money.findIndex((has) => has < shareOf(plan));
    if (short >= 0) throw new Short(`Room ${short + 1} no longer has enough money for this plan. The seller has to make a new one.`);
    throw e instanceof Refused ? new Error("The contract did not open the house") : e;
  }
}

/** Follows the plan until its house is open, and opens it when this browser takes part. */
export function usePlan(plan: Plan) {
  const [view, setView] = useState<View | null>(null);
  const [problem, setProblem] = useState("");
  const [round, setRound] = useState(0);
  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const turn = async () => {
      let wrong = "";
      try {
        let next = await look(plan);
        if (gone) return;
        setView(next);
        const sender = next.seller ?? next.room;
        if (next.state === "ready" && sender) {
          next = { ...next, state: await openHouse(sender, plan, next) };
          if (gone) return;
          setView(next);
        }
        // Not a new step in the history, so that Back does not come here and forward again.
        if (next.state === "open") return location.replace(`#/house/${plan.house}`);
      } catch (e) {
        wrong = e instanceof Short ? e.message : `${sayError(e).replace(/\.$/, "")}. This page keeps trying.`;
      }
      if (gone) return;
      setProblem(wrong);
      timer = setTimeout(turn, LOOK_AGAIN);
    };
    void turn();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [plan, round]);
  return { view, problem, refresh: () => setRound((n) => n + 1) };
}
