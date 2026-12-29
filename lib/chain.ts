import {
  Account, Address, Asset, BASE_FEE, Keypair, Networks, Operation, StrKey, Transaction, TransactionBuilder, authorizeEntry,
  inspectAuthEntry, nativeToScVal, rpc, scValToNative, xdr,
} from "@stellar/stellar-sdk";
import { CONTRACT, UNITS, contractLink, txLink } from "./links.ts";
import type { Report } from "./phone.ts";

export { CONTRACT, UNITS, contractLink, txLink };

export const NETWORK = Networks.TESTNET;
const server = new rpc.Server("https://soroban-testnet.stellar.org");
/** Test money: the network's own coin, which its Friendbot gives away. */
export const TEST_TOKEN = Asset.native().contractId(NETWORK);
/** Reads need a source account, but any address will do. */
const NOBODY = StrKey.encodeEd25519PublicKey(new Uint8Array(32));
/** The most we offer to get in when the network is full, 0.001 XLM. It charges only what was needed. */
const TOP_FEE = "10000";

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * Asks the network again when its public server is busy or the connection drops. Safe for sending
 * too: a transaction has one hash, so the same one cannot count twice.
 */
async function patient<T>(ask: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ask();
    } catch (e) {
      const { code, message = "" } = e as { code?: number | string; message?: string };
      // The SDK fails with "undefined or null to object" when the server sends an empty answer.
      const busy = code === -32004
        || /fetch failed|failed to fetch|load failed|network|timeout|econnreset|etimedout|socket|429|50[0234]|undefined or null to object/i.test(message);
      if (busy && attempt === 6) throw new Error("Stellar’s test network does not answer right now");
      if (!busy) throw e instanceof Error ? e : new Error(message || String(e));
      await sleep(400 * 2 ** attempt * (0.5 + Math.random()));
    }
  }
}

/** The network's own time, in seconds. Contract deadlines follow this clock, not the device's. */
export async function networkTime(): Promise<number> {
  return Number((await patient(() => server.getLatestLedger())).closeTime);
}

/** Errors of the contract, in words a person can use. Numbers match `Error` in the contract. */
const REASONS: Record<number, string> = {
  1: "there is no such house",
  2: "there is no such room",
  3: "the terms are not allowed",
  4: "a house needs 3 to 40 rooms",
  5: "the same phone is listed twice",
  6: "the seller cannot pay for a room",
  7: "the amount is not allowed",
  8: "the house has ended",
  9: "the hour is not over yet",
  10: "the hour is already closed",
  11: "the report claims impossible minutes",
  12: "still waiting for phones that have not reported",
  13: "the room has left",
  14: "that house number is taken",
};

export class Refused extends Error {
  readonly code: number | null;
  constructor(detail: string) {
    const found = /Error\(Contract, #(\d+)\)/.exec(detail);
    const code = found ? Number(found[1]) : null;
    const known = code ? REASONS[code]
      : /Error\(Crypto/.test(detail) ? "the phone did not sign this"
      : /Error\(Auth/.test(detail) ? "someone who has to sign did not"
      : undefined;
    super(known ?? detail.slice(0, 300));
    this.code = code;
  }
}

/** A throwaway account with free test money. */
export async function newAccount(): Promise<Keypair> {
  const key = Keypair.random();
  for (let attempt = 1; ; attempt++) {
    const answer = await fetch(`https://friendbot.stellar.org/?addr=${key.publicKey()}`, { signal: AbortSignal.timeout(20_000) })
      .catch(() => null);
    if (answer?.ok) return key;
    if (attempt === 4) throw new Error("Stellar’s test money service did not answer. Try again in a minute.");
    await sleep(1500 * attempt);
  }
}

export interface Sent<T> {
  hash: string;
  value: T;
  /** Fee charged, in units of 0.0000001 XLM. */
  fee: number;
  ms: number;
}

/**
 * Prices, signs and sends one operation, and waits until it is in a ledger. `make` gets the
 * signed authorizations when `others` have to sign too.
 */
export async function submit<T>(
  payer: Keypair, make: (auth?: xdr.SorobanAuthorizationEntry[]) => xdr.Operation, others: Keypair[] = [],
): Promise<Sent<T>> {
  const began = Date.now();
  const sequence = (await patient(() => server.getAccount(payer.publicKey()))).sequenceNumber();
  const prepare = async (auth?: xdr.SorobanAuthorizationEntry[]) => {
    const tx = new TransactionBuilder(new Account(payer.publicKey(), sequence), {
      fee: TOP_FEE, networkPassphrase: NETWORK,
    }).addOperation(make(auth)).setTimeout(60).build();
    const sim = await patient(() => server.simulateTransaction(tx));
    if (rpc.Api.isSimulationError(sim)) throw new Refused(sim.error);
    return { tx, sim };
  };

  let { tx, sim } = await prepare();
  if (others.length > 0) {
    const until = sim.latestLedger + 60;
    const auth = await Promise.all((sim.result?.auth ?? []).map((entry) => {
      const who = inspectAuthEntry(entry).address;
      const signer = others.find((k) => k.publicKey() === who);
      return signer ? authorizeEntry(entry, signer, until, NETWORK) : entry;
    }));
    // The signatures cost something to check, so the price is worked out again with them in place.
    ({ tx, sim } = await prepare(auth));
  }

  const done = await sendAndWait(rpc.assembleTransaction(tx, sim).build(), payer);
  return {
    hash: done.txHash,
    value: (done.returnValue ? scValToNative(done.returnValue) : undefined) as T,
    fee: Number(done.resultXdr.feeCharged),
    ms: Date.now() - began,
  };
}

/** Signs a finished transaction, sends it, and waits until it is in a ledger. */
async function sendAndWait(ready: Transaction, payer: Keypair): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
  ready.sign(payer);
  let sent = await patient(() => server.sendTransaction(ready));
  for (let i = 0; i < 5 && sent.status === "TRY_AGAIN_LATER"; i++) {
    await sleep(2000);
    sent = await patient(() => server.sendTransaction(ready));
  }
  const missed = "The network did not take it. Try again in a minute.";
  if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") throw new Error(missed);
  const done = await patient(() => server.pollTransaction(sent.hash, { attempts: 60, sleepStrategy: () => 700 }));
  if (done.status === rpc.Api.GetTransactionStatus.NOT_FOUND) throw new Error(missed);
  if (done.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`The network refused it. Its number is ${sent.hash}.`);
  return done;
}

/** Writes one small public note (at most 64 bytes) on an account. */
export async function writeNote(key: Keypair, name: string, value: Uint8Array): Promise<string> {
  const account = await patient(() => server.getAccount(key.publicKey()));
  const tx = new TransactionBuilder(account, { fee: TOP_FEE, networkPassphrase: NETWORK })
    .addOperation(Operation.manageData({ name, value })).setTimeout(60).build();
  return (await sendAndWait(tx, key)).txHash;
}

/** Reads the note with this name from every account that has one. */
export async function readNotes(accounts: string[], name: string): Promise<Map<string, Uint8Array>> {
  const keys = accounts.map((a) => xdr.LedgerKey.data(new xdr.LedgerKeyData({
    accountId: Keypair.fromPublicKey(a).xdrAccountId(), dataName: name,
  })));
  const { entries } = await patient(() => server.getLedgerEntries(...keys));
  const found = new Map<string, Uint8Array>();
  for (const { val } of entries) {
    if (val.type === "data") found.set(StrKey.encodeEd25519PublicKey(val.data.accountId.ed25519.value), new Uint8Array(val.data.dataValue.value));
  }
  return found;
}

/** Test money an account holds, in units of 0.0000001 XLM. */
export async function balanceOf(account: string): Promise<bigint> {
  return BigInt((await patient(() => server.getAccountEntry(account))).balance);
}

export const latestLedger = async () => (await patient(() => server.getLatestLedger())).sequence;

/** Calls the contract. `payer` sends the transaction, `others` only sign their part of it. */
const send = <T>(payer: Keypair, method: string, args: xdr.ScVal[], others: Keypair[], contract: string) =>
  submit<T>(payer, (auth) => Operation.invokeContractFunction({ contract, function: method, args, auth }), others);

/** Reads from the contract. Costs nothing and needs no account. */
export async function read<T>(method: string, args: xdr.ScVal[], contract = CONTRACT): Promise<T> {
  const tx = new TransactionBuilder(new Account(NOBODY, "0"), { fee: BASE_FEE, networkPassphrase: NETWORK })
    .addOperation(Operation.invokeContractFunction({ contract, function: method, args }))
    .setTimeout(60).build();
  const sim = await patient(() => server.simulateTransaction(tx));
  if (rpc.Api.isSimulationError(sim)) throw new Refused(sim.error);
  return (sim.result ? scValToNative(sim.result.retval) : undefined) as T;
}

/** Milliseconds to add to this device's clock to get the network's. */
export async function clockOffset(): Promise<number> {
  const before = Date.now();
  const network = await networkTime();
  const here = (before + Date.now()) / 2;
  const drift = network * 1000 - here;
  // A ledger closes about every five seconds, so a small difference is only its age.
  return Math.abs(drift) < 10_000 ? 0 : drift;
}

const u32 = (n: number) => nativeToScVal(n, { type: "u32" });
const u64 = (n: bigint | number) => nativeToScVal(n, { type: "u64" });
const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
const bytes = (b: Uint8Array) => nativeToScVal(b, { type: "bytes" });
const address = (a: string) => Address.fromString(a).toScVal();
/** Contract structs are maps whose keys are in alphabetical order. */
const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(Object.keys(fields).sort().map((k) =>
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: fields[k]! })));

const reportVal = (r: Report) =>
  struct({ room: u32(r.room), seen: u64(r.seen), lit: u64(r.lit), sig: bytes(r.sig) });

export interface Terms {
  token: string;
  price: bigint;
  /** Seconds in a minute: 60 in real homes, 1 in the demo. */
  minute: number;
  start: number;
  hours: number;
  wait: number;
}

export interface NewRoom {
  payer: string;
  phone: Uint8Array;
  amount: bigint;
}

export interface House extends Omit<Terms, "start"> {
  seller: string;
  start: bigint;
  next: number;
  lit: boolean;
  owed: bigint;
  rooms: { payer: string; phone: Uint8Array; left: bigint; until: number }[];
}

export interface Hour {
  lit: bigint;
  sure: bigint;
  phones: number;
  paid: bigint;
}

export async function openHouse(
  seller: Keypair, t: Terms, rooms: NewRoom[], payers: Keypair[], contract = CONTRACT,
): Promise<Sent<number>> {
  const house = freeNumber();
  const sent = await send<void>(seller, "open", openArgs(house, seller.publicKey(), t, rooms), payers, contract);
  return { ...sent, value: house };
}

/** A house number that is almost surely free. The contract refuses a taken one. */
export const freeNumber = () => 100_000 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 900_000);

/** The arguments of `open`, in the contract's order. Everyone who takes part signs exactly these. */
export function openArgs(house: number, seller: string, t: Terms, rooms: NewRoom[]): xdr.ScVal[] {
  const list = rooms.map((r) => struct({ payer: address(r.payer), phone: bytes(r.phone), amount: i128(r.amount) }));
  return [
    u32(house), address(seller), address(t.token), i128(t.price), u32(t.minute), u64(t.start), u32(t.hours),
    u32(t.wait), xdr.ScVal.scvVec(list),
  ];
}

/** Opens a house with signatures that were collected earlier. Anyone may send it. */
export const openSigned = (sender: Keypair, args: xdr.ScVal[], auth: xdr.SorobanAuthorizationEntry[], contract = CONTRACT) =>
  submit<void>(sender, () => Operation.invokeContractFunction({ contract, function: "open", args, auth }));

export const sendReport = (payer: Keypair, house: number, hour: number, r: Report, contract = CONTRACT) =>
  send<boolean>(payer, "report", [u32(house), u32(hour), reportVal(r)], [], contract);

export const closeHour = (payer: Keypair, house: number, reports: Report[], contract = CONTRACT) =>
  send<Hour>(payer, "close", [u32(house), xdr.ScVal.scvVec(reports.map(reportVal))], [], contract);

export const readHouse = (house: number, contract = CONTRACT) => read<House>("house", [u32(house)], contract);

export const readHour = (house: number, hour: number, contract = CONTRACT) =>
  read<Hour | null>("hour", [u32(house), u32(hour)], contract);

export const findPhone = (phone: Uint8Array, contract = CONTRACT) =>
  read<[number, number] | null>("find", [bytes(phone)], contract);

/** One hour as the ledger's events tell it: every report that was taken, and the closing. */
export interface HourStory {
  hour: number;
  reports: Report[];
  closed?: Hour & { tx: string; at: string };
}

/** Everything published about one house. The network keeps events for about seven days. */
export async function houseStory(house: number, since: number, contract = CONTRACT): Promise<HourStory[]> {
  const [{ sequence, closeTime }, { oldestLedger }] = await Promise.all([
    patient(() => server.getLatestLedger()),
    patient(() => server.getHealth()),
  ]);
  const age = Math.max(0, Math.ceil((Number(closeTime) - since) / 4));
  const topic = u32(house).toXDR("base64");
  const filters: rpc.Api.EventFilter[] = [{ type: "contract", contractIds: [contract], topics: [["*", topic, "*"]] }];
  const hours = new Map<number, HourStory>();
  const startLedger = Math.min(sequence, Math.max(oldestLedger + 10, sequence - age - 400));
  let page = await patient(() => server.getEvents({ startLedger, filters, limit: 200 }));
  let prevCursor = "";
  for (;;) {
    for (const event of page.events) {
      const [name, , hour] = event.topic.map((t) => scValToNative(t)) as [string, number, number];
      const data = scValToNative(event.value) as Report & Hour;
      const story = hours.get(hour) ?? { hour, reports: [] };
      hours.set(hour, story);
      if (name === "reported") story.reports.push({ room: data.room, seen: data.seen, lit: data.lit, sig: new Uint8Array(data.sig) });
      if (name === "closed") story.closed = { lit: data.lit, sure: data.sure, phones: data.phones, paid: data.paid, tx: event.txHash, at: event.ledgerClosedAt };
    }
    if (!page.cursor || page.cursor === prevCursor) break;
    prevCursor = page.cursor;
    const reached = Number(BigInt(page.cursor.split("-")[0]!) >> 32n);
    if (reached >= sequence) break;
    const { cursor } = page;
    page = await patient(() => server.getEvents({ cursor, filters, limit: 200 }));
  }
  return [...hours.values()].sort((a, b) => a.hour - b.hour);
}

/** The seller ends the house with the hour that is running. */
export const stopHouse = (seller: Keypair, house: number, contract = CONTRACT) =>
  send<void>(seller, "stop", [u32(house)], [], contract);

/** A room leaves with the hour that is running, and gets its unspent money back after it. */
export const leaveHouse = (payer: Keypair, house: number, room: number, contract = CONTRACT) =>
  send<void>(payer, "leave", [u32(house), u32(room)], [], contract);

/** Tries again to deliver money that an account could not receive earlier. */
export const deliverHouse = (payer: Keypair, house: number, contract = CONTRACT) =>
  send<void>(payer, "deliver", [u32(house)], [], contract);
