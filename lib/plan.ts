import { Address, Keypair, authorizeEntry, buildAuthorizationEntryPreimage, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import {
  CONTRACT, NETWORK, TEST_TOKEN, freeNumber, latestLedger, networkTime, openArgs, openSigned, readNotes, writeNote,
  type NewRoom, type Sent, type Terms,
} from "./chain.ts";
import { fromCode, toCode } from "./code.ts";

/**
 * A plan is a house that nobody has paid for yet. The seller shares it as a link. The seller and every
 * room sign it with their own account, each on their own device, in any order.
 *
 * A signature is written as a note on the signer's own Stellar account. So the devices need no
 * server between them, and whoever sees the last signature first can open the house.
 */
export interface Plan {
  house: number;
  seller: string;
  /** Price of one lit minute for one room. */
  price: bigint;
  minute: number;
  start: number;
  hours: number;
  wait: number;
  /** Last ledger in which the signatures count. After it, nobody can open this house. */
  until: number;
  rooms: { phone: Uint8Array; payer: string }[];
}

/** What one room puts in: the price of every minute, as if the light never went. */
export const shareOf = (p: Pick<Plan, "price" | "hours">) => p.price * 60n * BigInt(p.hours);

/** Everyone who has to sign, the seller first. */
export const signers = (p: Plan) => [p.seller, ...p.rooms.map((r) => r.payer)];

const LEDGER_SECONDS = 5;

export async function makePlan(p: Omit<Plan, "house" | "until">): Promise<Plan> {
  const ahead = Math.max(0, p.start - await networkTime()) / LEDGER_SECONDS;
  // Ledgers may close a little faster than every five seconds, so there is some room.
  return { ...p, house: freeNumber(), until: await latestLedger() + Math.ceil(ahead * 1.2) + 60 };
}

const HEAD = 1 + 4 + 8 + 1 + 4 + 2 + 4 + 4 + 32;
const ROOM = 64 + 32;

/** The plan as letters for a link: about 130 for each room. */
export function encodePlan(p: Plan): string {
  const out = new Uint8Array(HEAD + ROOM * p.rooms.length);
  const v = new DataView(out.buffer);
  v.setUint8(0, 1);
  v.setUint32(1, p.house);
  v.setBigUint64(5, p.price);
  v.setUint8(13, p.minute);
  v.setUint32(14, p.start);
  v.setUint16(18, p.hours);
  v.setUint32(20, p.wait);
  v.setUint32(24, p.until);
  out.set(rawKey(p.seller), 28);
  p.rooms.forEach((r, i) => {
    // Every phone key starts with the same byte, so it stays out of the link.
    out.set(r.phone.subarray(1), HEAD + ROOM * i);
    out.set(rawKey(r.payer), HEAD + ROOM * i + 64);
  });
  return toCode(out);
}

/** Reads a link. Returns null when it is cut off, changed beyond reading, or could never open. */
export function decodePlan(text: string): Plan | null {
  if (!/^[\w-]+$/.test(text)) return null;
  let b: Uint8Array;
  try {
    b = fromCode(text);
  } catch {
    return null;
  }
  const count = (b.length - HEAD) / ROOM;
  if (b[0] !== 1 || !Number.isInteger(count) || count < 3 || count > 40) return null;
  const v = new DataView(b.buffer, b.byteOffset);
  const plan: Plan = {
    house: v.getUint32(1), price: v.getBigUint64(5), minute: v.getUint8(13), start: v.getUint32(14),
    hours: v.getUint16(18), wait: v.getUint32(20), until: v.getUint32(24), seller: account(b.subarray(28, 60)),
    rooms: Array.from({ length: count }, (_, i) => {
      const at = HEAD + ROOM * i;
      return { phone: Uint8Array.of(4, ...b.subarray(at, at + 64)), payer: account(b.subarray(at + 64, at + ROOM)) };
    }),
  };
  const phones = new Set(plan.rooms.map((r) => toCode(r.phone)));
  if (phones.size !== count || new Set(signers(plan)).size !== count + 1 || plan.minute === 0 || plan.hours === 0) return null;
  return plan;
}

const rawKey = (a: string) => Keypair.fromPublicKey(a).rawPublicKey();
const account = (raw: Uint8Array) => new Keypair({ type: "ed25519", publicKey: new Uint8Array(raw) }).publicKey();
const noteName = (p: Plan) => `lumenhour ${p.house}`;

function args(p: Plan): xdr.ScVal[] {
  const terms: Terms = { token: TEST_TOKEN, price: p.price, minute: p.minute, start: p.start, hours: p.hours, wait: p.wait };
  const rooms: NewRoom[] = p.rooms.map((r) => ({ ...r, amount: shareOf(p) }));
  return openArgs(p.house, p.seller, terms, rooms);
}

const call = (contract: string, name: string, values: xdr.ScVal[], inside: xdr.SorobanAuthorizedInvocation[] = []) =>
  new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({
      contractAddress: Address.fromString(contract).toScAddress(), functionName: name, args: values,
    })),
    subInvocations: inside,
  });

/**
 * What one signer agrees to: this one house with exactly these terms and rooms, and for a room
 * also the one payment it makes. It is built here from the plan, not taken from the network.
 */
function entry(p: Plan, who: string): xdr.SorobanAuthorizationEntry {
  const pays = who !== p.seller && p.price > 0n;
  const payment = call(TEST_TOKEN, "transfer", [
    Address.fromString(who).toScVal(), Address.fromString(CONTRACT).toScVal(), nativeToScVal(shareOf(p), { type: "i128" }),
  ]);
  // The number that stops a second use. It follows from the plan, so that every device builds the same bytes.
  const seed = hash(new TextEncoder().encode(`${encodePlan(p)} ${who}`));
  const nonce = new DataView(seed.buffer, seed.byteOffset).getBigInt64(0);
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(new xdr.SorobanAddressCredentials({
      address: Address.fromString(who).toScAddress(), nonce: xdr.Int64(nonce),
      signatureExpirationLedger: p.until, signature: xdr.ScVal.scvVoid(),
    })),
    rootInvocation: call(CONTRACT, "open", args(p), pays ? [payment] : []),
  });
}

const payload = (p: Plan, who: string) => hash(buildAuthorizationEntryPreimage(entry(p, who), p.until, NETWORK).toXdr());

/** Signs the plan and publishes the signature on the signer's own account. */
export async function agree(key: Keypair, p: Plan): Promise<string> {
  if (!signers(p).includes(key.publicKey())) throw new Error("This account is not part of the plan");
  return writeNote(key, noteName(p), key.sign(payload(p, key.publicKey())));
}

/** Signatures that are published and fit this exact plan. A signature for other terms does not count. */
export async function agreed(p: Plan): Promise<Map<string, Uint8Array>> {
  const notes = await readNotes(signers(p), noteName(p));
  return new Map([...notes].filter(([who, sig]) =>
    sig.length === 64 && Keypair.fromPublicKey(who).verify(payload(p, who), sig)));
}

/** Opens the house once everybody agreed. Any account may send it and pays only the network fee. */
export async function openPlan(sender: Keypair, p: Plan, signatures: Map<string, Uint8Array>): Promise<Sent<void>> {
  const auth = await Promise.all(signers(p).map((who) => {
    const signature = signatures.get(who);
    if (!signature) throw new Error("Not everybody has agreed yet");
    return authorizeEntry(entry(p, who), async () => ({ signature, publicKey: who }), p.until, NETWORK);
  }));
  return openSigned(sender, args(p), auth);
}
