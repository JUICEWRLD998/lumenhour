import {
  Account, Address, Asset, BASE_FEE, Keypair, Networks, Operation, StrKey, TransactionBuilder, authorizeEntry,
  inspectAuthEntry, nativeToScVal, rpc, scValToNative, xdr,
} from "@stellar/stellar-sdk";
import deployment from "../deployment.json" with { type: "json" };
import type { Report } from "./phone.ts";

export const NETWORK = Networks.TESTNET;
export const CONTRACT = deployment.contract;
export const server = new rpc.Server("https://soroban-testnet.stellar.org");
/** Test money: the network's own coin, which its Friendbot gives away. */
export const TEST_TOKEN = Asset.native().contractId(NETWORK);
/** Reads need a source account, but any address will do. */
const NOBODY = StrKey.encodeEd25519PublicKey(new Uint8Array(32));
export const UNITS = 10_000_000n;

export const txLink = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export const contractLink = (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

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
};

export class Refused extends Error {
  readonly code: number | null;
  constructor(detail: string) {
    const found = /Error\(Contract, #(\d+)\)/.exec(detail);
    const code = found ? Number(found[1]) : null;
    const signature = /Error\(Crypto/.test(detail);
    super(code ? (REASONS[code] ?? detail) : signature ? "the phone did not sign this" : detail.slice(0, 300));
    this.code = code;
  }
}

/** A throwaway account with free test money. */
export async function newAccount(): Promise<Keypair> {
  const key = Keypair.random();
  for (let attempt = 1; ; attempt++) {
    const answer = await fetch(`https://friendbot.stellar.org/?addr=${key.publicKey()}`).catch(() => null);
    if (answer?.ok) return key;
    if (attempt === 4) throw new Error("Stellar's test money service did not answer. Try again in a minute.");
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
  const sequence = (await server.getAccount(payer.publicKey())).sequenceNumber();
  const prepare = async (auth?: xdr.SorobanAuthorizationEntry[]) => {
    const tx = new TransactionBuilder(new Account(payer.publicKey(), sequence), {
      fee: BASE_FEE, networkPassphrase: NETWORK,
    }).addOperation(make(auth)).setTimeout(60).build();
    const sim = await server.simulateTransaction(tx);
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

  const ready = rpc.assembleTransaction(tx, sim).build();
  ready.sign(payer);
  const sent = await server.sendTransaction(ready);
  if (sent.status === "ERROR") throw new Error("The network did not take the transaction.");
  const done = await server.pollTransaction(sent.hash, { attempts: 60, sleepStrategy: () => 500 });
  if (done.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`Transaction ${sent.hash} failed.`);
  return {
    hash: sent.hash,
    value: (done.returnValue ? scValToNative(done.returnValue) : undefined) as T,
    fee: Number(done.resultXdr.feeCharged),
    ms: Date.now() - began,
  };
}

/** Calls the contract. `payer` sends the transaction, `others` only sign their part of it. */
const send = <T>(payer: Keypair, method: string, args: xdr.ScVal[], others: Keypair[], contract: string) =>
  submit<T>(payer, (auth) => Operation.invokeContractFunction({ contract, function: method, args, auth }), others);

/** Reads from the contract. Costs nothing and needs no account. */
export async function read<T>(method: string, args: xdr.ScVal[], contract = CONTRACT): Promise<T> {
  const tx = new TransactionBuilder(new Account(NOBODY, "0"), { fee: BASE_FEE, networkPassphrase: NETWORK })
    .addOperation(Operation.invokeContractFunction({ contract, function: method, args }))
    .setTimeout(60).build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Refused(sim.error);
  return (sim.result ? scValToNative(sim.result.retval) : undefined) as T;
}

/** Milliseconds to add to this device's clock to get the network's. */
export async function clockOffset(): Promise<number> {
  const before = Date.now();
  const { closeTime } = await server.getLatestLedger();
  const here = (before + Date.now()) / 2;
  const drift = Number(closeTime) * 1000 - here;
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

export function openHouse(seller: Keypair, t: Terms, rooms: NewRoom[], payers: Keypair[], contract = CONTRACT) {
  const list = rooms.map((r) => struct({ payer: address(r.payer), phone: bytes(r.phone), amount: i128(r.amount) }));
  return send<number>(seller, "open", [
    address(seller.publicKey()), address(t.token), i128(t.price), u32(t.minute), u64(t.start), u32(t.hours),
    u32(t.wait), xdr.ScVal.scvVec(list),
  ], payers, contract);
}

export const sendReport = (payer: Keypair, house: number, hour: number, r: Report, contract = CONTRACT) =>
  send<boolean>(payer, "report", [u32(house), u32(hour), reportVal(r)], [], contract);

export const closeHour = (payer: Keypair, house: number, reports: Report[], contract = CONTRACT) =>
  send<Hour>(payer, "close", [u32(house), xdr.ScVal.scvVec(reports.map(reportVal))], [], contract);

export const readHouse = (house: number, contract = CONTRACT) => read<House>("house", [u32(house)], contract);

export const readHour = (house: number, hour: number, contract = CONTRACT) =>
  read<Hour | null>("hour", [u32(house), u32(hour)], contract);

export const findPhone = (phone: Uint8Array, contract = CONTRACT) =>
  read<[number, number] | null>("find", [bytes(phone)], contract);
