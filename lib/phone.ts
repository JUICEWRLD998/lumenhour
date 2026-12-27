import { Address } from "@stellar/stellar-sdk";
import type { Seen } from "./minutes.ts";

/** Order of the P-256 curve. Stellar only takes signatures whose `s` is in the lower half. */
const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;

export interface Report extends Seen {
  room: number;
  sig: Uint8Array;
}

/** Where a report belongs, so that it cannot be used for another room, hour, house or contract. */
export interface Slot {
  contract: string;
  house: number;
  hour: number;
  room: number;
}

/** A key that stays in this browser: its private half can sign but cannot be read out. */
export function newPhoneKey(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
}

export async function publicKey(key: CryptoKeyPair): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.exportKey("raw", key.publicKey));
}

/** The exact bytes a phone signs. The contract builds the same ones. */
export function message(at: Slot, said: Seen): Uint8Array<ArrayBuffer> {
  const tag = new TextEncoder().encode("LUMENHOUR-1");
  const contract = Address.fromString(at.contract).toScVal().toXDR();
  const out = new Uint8Array(tag.length + contract.length + 28);
  out.set(tag);
  out.set(contract, tag.length);
  const view = new DataView(out.buffer, tag.length + contract.length);
  view.setUint32(0, at.house);
  view.setUint32(4, at.hour);
  view.setUint32(8, at.room);
  view.setBigUint64(12, said.seen);
  view.setBigUint64(20, said.lit);
  return out;
}

export function lowS(sig: Uint8Array): Uint8Array {
  let s = 0n;
  for (const b of sig.subarray(32)) s = (s << 8n) | BigInt(b);
  if (s <= N / 2n) return sig;
  s = N - s;
  const out = sig.slice();
  for (let i = 63; i >= 32; i--) {
    out[i] = Number(s & 0xffn);
    s >>= 8n;
  }
  return out;
}

export async function signReport(key: CryptoKeyPair, at: Slot, said: Seen): Promise<Report> {
  const raw = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key.privateKey, message(at, said));
  return { room: at.room, seen: said.seen, lit: said.lit, sig: lowS(new Uint8Array(raw)) };
}

export async function checkReport(phone: Uint8Array, at: Slot, report: Report): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "raw", phone.slice(), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"],
  );
  return crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" }, key, report.sig.slice(), message(at, report),
  );
}
