/** A room code is the phone's public key in letters that survive any chat app. */
export function toCode(key: Uint8Array): string {
  return btoa(String.fromCharCode(...key)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** Finds every room code in a pasted text, in order and without repeats. */
export function findCodes(text: string): string[] {
  return [...new Set(text.match(/(?<![\w-])B[\w-]{86}(?![\w-])/g) ?? [])];
}

export function fromCode(code: string): Uint8Array {
  return Uint8Array.from(atob(code.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
}
