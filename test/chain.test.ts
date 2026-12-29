import { afterEach, expect, it, vi } from "vitest";
import { readNotes } from "../lib/chain.ts";

const answer = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const nothing = { jsonrpc: "2.0", id: 1, result: { entries: [], latestLedger: 5 } };
const account = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

afterEach(() => vi.unstubAllGlobals());

it("asks again when the server is busy, sends an empty answer or cannot be reached", async () => {
  const bad = [
    () => answer(null),
    () => answer({ jsonrpc: "2.0", id: 1, error: { code: -32004, message: "preflight queue full; retry later" } }),
    () => { throw new TypeError("fetch failed"); },
    () => { throw new TypeError("Load failed"); },
  ];
  for (const first of bad) {
    const fetch = vi.fn<() => Promise<Response>>(async () => answer(nothing)).mockImplementationOnce(async () => first());
    vi.stubGlobal("fetch", fetch);
    expect((await readNotes([account], "a note")).size).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(2);
  }
});
