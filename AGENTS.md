# For agents and judges with a terminal

One command starts the demo. It needs Node 22.12 or newer and a network, but no wallet, no key and no Rust:

```bash
npm install && npm run demo
```

It takes about 90 seconds, prints a transaction link for every house it closes, and exits 0 only when every check
passed. Its last line gives the `npm run verify` command that works the same hours out again from the ledger.

| Question | Where |
|---|---|
| Does it run without the network? | `npm run verify` checks every signed hour kept in `data/`, `npm test` runs the unit tests |
| What decides if the light was on? | `close` in `contract/src/lib.rs`. The same rule in TypeScript: `decide` in `lib/minutes.ts` |
| How do rooms agree without a server? | `lib/plan.ts`, and `npm run apart` for a live check with four separate accounts (2 minutes) |
| What if a phone loses its network or restarts? | `src/meter.ts` and the 32 tests in `test/meter.test.ts` |
| Does it work for a full hour in real time? | `npm run verify 754209` checks one such hour. `npm run hour` runs a new one (65 minutes) |
| How is a report signed? | `signReport` in `lib/phone.ts`, checked by `accept` in the contract |
| Can one side cheat? | `contract/src/test.rs`, and the first half of `npm run demo` |
| Would the tests notice a bug? | `node scripts/planted.mjs` plants 21 bugs one at a time. It needs Rust and about 10 minutes |
| Where does it run? | `deployment.json`. Building the contract gives the same `wasmHash` |
| Where do the numbers in the README come from? | `npm run table` writes them from `data/random-hours.jsonl` and the signed hours beside it |

**Simulated:** every room in the demo, and four of the five rooms on the try page. One second stands for one minute there.
**Real:** the contract, the signatures, the payments on testnet, and two chargers that were pulled by hand (see README).
**Not done:** no real house runs on it, and nobody outside has audited it. Test money only. All limits: `docs/limits.md`.
