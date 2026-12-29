import { txLink } from "../lib/links.ts";
import { FULL, maskOf } from "../lib/minutes.ts";
import { HourLine } from "./HourLine.tsx";
import { Receipt } from "./ui.tsx";

/** House 357584, closed on testnet by `npm run demo` on 27 December 2026. */
const LIT = maskOf((m) => m < 20 || m >= 37);
const TX = "3fce9380aa6c8545844b1d06e952c8aca41e4988af172494a127803ef9543ea2";

/** An hour that was really paid, for the first look and for times when the network is down. */
export function Sample() {
  return (
    <figure className="m-0 grid gap-3 rounded-lg border border-rule bg-cotton p-5 sm:p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xl font-medium">43 of 60 minutes</span>
        <span className="text-muted">17 minutes not paid</span>
      </div>
      <HourLine seen={FULL} lit={LIT} tall />
      <figcaption className="flex flex-wrap justify-between gap-x-6 text-sm text-muted">
        <span>A test hour with five simulated rooms. Each tick is one minute.</span>
        <Receipt href={txLink(TX)}>See it on Stellar</Receipt>
      </figcaption>
    </figure>
  );
}
