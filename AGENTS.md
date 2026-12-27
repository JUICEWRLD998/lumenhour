# For agents and judges with a terminal

One command starts the demo. It needs Node 22.12 or newer and a network, but no wallet, no key and no Rust:

```bash
npm install && npm run demo
```

It takes about 90 seconds, prints a transaction link for every house it closes, and exits 0 only when every check
passed. Its last line gives the `npm run verify` command that works the same hours out again from the ledger.

| Question | Where |
|---|---|
| What decides if the light was on? | `close` in `contract/src/lib.rs`. The same rule in TypeScript: `decide` in `lib/minutes.ts` |
| How is a report signed? | `signReport` in `lib/phone.ts`, checked by `accept` in the contract |
| Can one side cheat? | `contract/src/test.rs`, and the first half of `npm run demo` |
| Where does it run? | `deployment.json` |

`one second stands for one minute` in every demo house. Rooms in the demo are simulated and are labelled so.
