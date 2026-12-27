import { Keypair } from "@stellar/stellar-sdk";
import { newAccount } from "../lib/chain.ts";
import { load, save } from "./store.ts";

/**
 * This browser's own test accounts. A laptop can sell light and be a room's meter at the same time,
 * and the contract does not let one account do both, so each role has its own.
 */
export type Role = "seller" | "room";

const running = new Map<Role, Promise<Keypair>>();

/** The account of a role, or null when this browser never had one. */
export async function knownAccount(role: Role): Promise<Keypair | null> {
  const secret = await load<string>(`account-${role}`);
  return secret ? Keypair.fromSecret(secret) : null;
}

/** The account of a role. The first call makes it, with free test money. */
export function account(role: Role): Promise<Keypair> {
  let one = running.get(role);
  if (!one) {
    one = navigator.locks.request(`account-${role}`, async () => {
      const known = await knownAccount(role);
      if (known) return known;
      const made = await newAccount();
      await save(`account-${role}`, made.secret());
      return made;
    });
    running.set(role, one);
    // A failed try must not stay in the way of the next one.
    one.catch(() => running.delete(role));
  }
  return one;
}
