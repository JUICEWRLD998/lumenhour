import { StrKey } from "@stellar/stellar-sdk";

/** Bytes as letters that survive any chat app and any link. */
export function toCode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function fromCode(code: string): Uint8Array {
  return Uint8Array.from(atob(code.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
}

/** What a room brings to a house: its phone, and the account that pays and gets the rest back. */
export interface RoomId {
  phone: Uint8Array;
  payer: string;
}

/** A room code is the phone's public key and the room's account: 130 letters, the first one always B. */
export function roomCode({ phone, payer }: RoomId): string {
  return toCode(Uint8Array.of(...phone, ...StrKey.decodeEd25519PublicKey(payer)));
}

/** Finds every room code in a pasted text, in order and without repeats. */
export function findRooms(text: string): RoomId[] {
  const codes = new Set(text.match(/(?<![\w-])B[\w-]{129}(?![\w-])/g));
  return [...codes].map(fromCode).filter((b) => b[0] === 4)
    .map((b) => ({ phone: b.slice(0, 65), payer: StrKey.encodeEd25519PublicKey(b.slice(65)) }));
}
