import { Keypair } from "@stellar/stellar-sdk";
import { CONTRACT, TEST_TOKEN, networkTime, newAccount, openHouse, type Sent, type Terms } from "./chain.ts";
import type { Seen } from "./minutes.ts";
import { newPhoneKey, publicKey, signReport, type Report } from "./phone.ts";

/** A short house on testnet whose rooms are simulated, used by the demo command and the tests. */
export interface TestHouse {
  id: number;
  seller: Keypair;
  payers: Keypair[];
  phones: CryptoKeyPair[];
  terms: Terms;
  opened: Sent<number>;
}

export const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, Math.max(0, ms)));

/** Waits until the network's own clock has passed a moment. */
export async function until(second: number): Promise<void> {
  for (let left = second - (await networkTime()); left > 0; left = second - (await networkTime())) {
    await sleep(Math.min(left, 20) * 1000);
  }
}

export async function openTestHouse(rooms: number, more: Partial<Terms> = {}): Promise<TestHouse> {
  const accounts = await Promise.all(Array.from({ length: rooms + 1 }, newAccount));
  const seller = accounts[0]!;
  const payers = accounts.slice(1);
  const phones = await Promise.all(payers.map(newPhoneKey));
  const keys = await Promise.all(phones.map(publicKey));
  const terms: Terms = {
    token: TEST_TOKEN, price: 1_000n, minute: 1, start: (await networkTime()) + 12, hours: 1, wait: 30, ...more,
  };
  const opened = await openHouse(
    seller, terms, keys.map((phone, i) => ({ payer: payers[i]!.publicKey(), phone, amount: 1_000_000n })), payers,
  );
  return { id: opened.value, seller, payers, phones, terms, opened };
}

/** Signs what each phone saw. A null phone stays silent. */
export async function signAll(h: Pick<TestHouse, "id" | "phones">, hour: number, said: (Seen | null)[]): Promise<Report[]> {
  const all = await Promise.all(said.map((s, room) =>
    s && signReport(h.phones[room]!, { contract: CONTRACT, house: h.id, hour, room }, s)));
  return all.filter((r) => r !== null);
}
