# Lumenhour

**Pay for light only while it is on. A phone on its charger is the meter.**

In many cities people pay a landlord or a generator owner for "24-hour light" months ahead, and the
light does not come. Lumenhour keeps that money in a Stellar contract instead. Each room leaves a phone
on its charger. The phones note every minute with and without power, and the seller is paid for the lit
minutes only. The rest goes back to the rooms.

> Work in progress, built for Stellar Hacks: Full Orbit. It runs on Stellar testnet with test money.

## How the house decides

A phone signs one report an hour with a key that cannot leave its browser. The contract checks every
signature and applies one rule, minute by minute:

- The house changes between lit and dark only when **at least two phones are awake and more of them agree
  than disagree**.
- Otherwise the last known state stands. A house starts dark.
- One phone can never decide.

There is no admin, no upgrade and no fee. Unspent money goes back by itself after the last hour.

## Results

<!-- results: written by npm run table -->
**Real homes**

None yet.

**Simulated rooms, real contract.** Random cuts, with one phone in each house that lies or sits on a loose plug, and often one that sleeps.

| | Right, to the minute |
|---|---|
| Hours with a cut | 67 of 67 |
| Quiet hours, where the light stays on and the faulty phone must change nothing | 55 of 55 |
| Houses that stopped because of the network or our code | 0 |
| Time to close and pay an hour | 3.9 s in the middle, 7.2 s at worst |

Every hour, right or wrong, is in [`data/random-hours.jsonl`](data/random-hours.jsonl) with its transaction. [The last one](https://stellar.expert/explorer/testnet/tx/b9180e724e5ed8782952282dac032ea5729bb271e515c46c6f2387a687f1368f).
<!-- /results -->

## Status

| Part | State |
|---|---|
| Contract | Works on testnet, address in [`deployment.json`](deployment.json) |
| Site | Live at [lumenhour.vercel.app](https://lumenhour.vercel.app): one-minute try, phone meter, new house, house history |
| Real charger | Pulled out of a Windows laptop in Chrome on 27 December. The contract accepted 16 dark seconds |
| Android phone | Charger pulled out of a Samsung A16 in Chrome on 27 December. [The contract recorded 21 dark seconds](https://stellar.expert/explorer/testnet/tx/9da0f5d16e7834189730ea6430824a66583d77658366c8703bc65942185bf480) from it, and the house stayed lit, because one phone never decides |
| Real homes | None yet |

## Run it

Needs Node 22.12 or newer. No wallet, no keys: test accounts are made on the spot.

```bash
npm install
npm run demo                 # about 90 seconds: three houses on testnet, eight ways to cheat them
npm run verify <house> ...   # works closed hours out again from the phones' signed reports
npm run many -- 4 3          # random hours on testnet, compared with the truth we made up
npm test                     # the rule, the minute log, signatures, the verifier
npm run dev                  # the site
```

The contract needs Rust 1.101 with the `wasm32v1-none` target, and `stellar-cli` 30:

```bash
cd contract
cargo test
stellar contract build
```

## Known limits

- If most phones in a house lie together, the contract believes them.
- A phone shows whether its socket has power, not how strong the power is.
- Chrome and Edge tell a page about the charger. iPhones, Safari and Firefox do not, so they cannot be meters.
- The meter page must stay open.
- On the site one browser holds both test accounts, the seller’s and the payer’s. The contract itself lets each sign alone.
- A phone on a power bank or an inverter still looks lit.

MIT licence.
