import { afterEach, expect, it, vi } from "vitest";
import { networkTime } from "../lib/chain.ts";

const answer = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const ledger = { jsonrpc: "2.0", id: 1, result: { id: "a", sequence: 5, closeTime: "1798400000", protocolVersion: 27, headerXdr: "", metadataXdr: "" } };

afterEach(() => vi.unstubAllGlobals());

it("asks again when the server is busy, sends an empty answer or cannot be reached", async () => {
  const bad = [
    () => answer(null),
    () => answer({ jsonrpc: "2.0", id: 1, error: { code: -32004, message: "preflight queue full; retry later" } }),
    () => { throw new TypeError("fetch failed"); },
  ];
  for (const first of bad) {
    const fetch = vi.fn<() => Promise<Response>>(async () => answer(ledger)).mockImplementationOnce(async () => first());
    vi.stubGlobal("fetch", fetch);
    const time = await networkTime().catch((e) => String(e));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(time).toBe(1798400000);
  }
});
