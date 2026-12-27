# Lumenhour

**Pay for light only while it is on. A phone on its charger is the meter.**

In January 2026, students in private hostels in Ile-Ife, Nigeria petitioned their university. They had paid ₦250,000 to ₦350,000
each and were promised 24-hour electricity, and it did not come
([report](https://thenigeriaeducationnews.com/2026/01/15/students-petition-student-affairs-over-prolonged-power-failure-in-private-hostels/)).
The money was already gone.

Lumenhour keeps that money in a Stellar contract. Each room leaves a phone on its charger, and the phones note every minute with
and without power. After each hour the contract pays the seller for the lit minutes. What is not used goes back to the rooms.

**[Try it in one minute](https://lumenhour.vercel.app/#/try)**, no wallet and no login. Pull out your own charger and watch what the contract does.

![A house page: six hours, three of them with a cut, each with the minutes charged and a receipt](docs/house.png)

## Judges, start here

| You score | Look at | Time |
|---|---|---|
| Working product | [The try page](https://lumenhour.vercel.app/#/try) on a laptop or an Android phone in Chrome, or `npm install && npm run demo` | 90 seconds |
| Innovation | [How the house decides](#how-the-house-decides) and [What Stellar does here](#what-stellar-does-here) | 2 minutes |
| Market fit | [Who it is for](#who-it-is-for) | 1 minute |
| Code quality | [`contract/src/lib.rs`](contract/src/lib.rs), [`contract/src/test.rs`](contract/src/test.rs), `npm run verify` | 5 minutes |

Contract on testnet: [`CAH3TX4CV5X2ODU55PQG6UWRDF3ZPAKK425KYJLFQO6BKKHJSQXTXSM6`](https://stellar.expert/explorer/testnet/contract/CAH3TX4CV5X2ODU55PQG6UWRDF3ZPAKK425KYJLFQO6BKKHJSQXTXSM6)

**Not done:** no real home has used it yet, no seller has agreed to it, and it runs on test money only. Two real chargers were
pulled for real, one on a laptop and one on a phone. Every other room below is simulated, and says so.

## Results

<!-- results: written by npm run table -->
**Real homes**

None yet.

**Simulated rooms, real contract.** Random cuts, with one phone in each house that lies or sits on a loose plug, and often one that sleeps.

| | Right, to the minute |
|---|---|
| Hours with a cut | 67 of 67 |
| Quiet hours, where the light stays on and the faulty phone must change nothing | 55 of 55 |
| The same hours if one phone were believed, tried with each room in turn | 450 of 610 |
| Dark minutes a flat price would have charged each room for in these hours | 868 |
| Houses that stopped because of the network or our code | 0 |
| Time to close and pay an hour | 3.9 s in the middle, 7.2 s at worst |

Every hour, right or wrong, is in [`data/random-hours.jsonl`](data/random-hours.jsonl) with its transaction. [The last one](https://stellar.expert/explorer/testnet/tx/b9180e724e5ed8782952282dac032ea5729bb271e515c46c6f2387a687f1368f).
<!-- /results -->

**Real chargers**

| Device | What happened |
|---|---|
| Samsung A16, Chrome | The charger was pulled during a one-minute test hour. [The contract got 21 dark seconds](https://stellar.expert/explorer/testnet/tx/9da0f5d16e7834189730ea6430824a66583d77658366c8703bc65942185bf480) from that phone. The house stayed lit, because one phone never decides |
| Windows laptop, Chrome | Pulled for 16 seconds. The contract got 16 dark seconds, on an [earlier copy of the contract](https://stellar.expert/explorer/testnet/tx/cd6bd1c3075ebb27366181de96efb2d6bb3dd931f41967e6ae928e8ccf8c32a1) |

## Who it is for

**First: a hostel or shared compound in Nigeria** that pays one person for generator hours. At the University of Ibadan, residents of one
hostel complained of irregular generator hours "despite prior agreements promising three hours of generator use daily"
([Union of Campus Journalists, May 2026](https://www.ucjui.com/the-illusion-of-comfort-in-ui-private-hostels/)).

**Then: places where light is already sold by promised hours.**

- Baghdad's price list for December 2026 has a 24-hour line at 9,000 dinars per ampere, and a line from noon to 6 in the morning at 7,000
  ([copy of the letter](https://www.amsebehm2017.com/2026/11/2026_0570603213.html)).
- Sidon in Lebanon sets one price for at least 12 hours a day and a higher one above 17
  ([Daily Beirut](https://dailybeirut.com/en/lebanon-news/sidon-municipality-generator-subscription-costs-september/)).
- Neighbourhood generators in Iraq took in "around USD 4 billion in 2018" ([IEA](https://iea.blob.core.windows.net/assets/fb1f67b9-3515-4b5a-bb40-06ca0b83ef70/Iraq_Energy_Outlook.pdf)).

**Why a seller would accept it.** This is my reasoning, not something a seller has told me. The money is already there, so nobody has to
knock on doors for it. And "you do not pay for the dark hours" fills rooms.

**It is useful before any money moves.** With a price of zero the contract is a shared, signed record of the hours a house really got.

## How the house decides

Each phone signs one report an hour, with a key that cannot leave its browser. The contract checks every signature and applies one rule,
minute by minute:

- The house changes between lit and dark only when **at least two phones are awake and more of them agree than disagree**.
- Otherwise the last known state stands. A house starts dark.
- One phone can never decide.

A single phone is not enough, because a plug gets kicked. In sensor data from Accra, when one device at a site had no power,
another at the same site still had it in about 94 to 98% of the two-minute windows
([student team's notes](https://github.com/ASU-MICS-2028/mle-group-4-capstone/blob/main/knowledge/dataset/gridwatch.md)).

The last state stands so that phones running flat in a long cut do not turn the light back on.

There is no admin, no upgrade and no fee to us. The same rule is in [`lib/minutes.ts`](lib/minutes.ts), so anyone can work an hour out again.

```mermaid
flowchart LR
  A["Phones on chargers"] -- "one signed report an hour" --> B["Contract on Stellar"]
  C["Rooms"] -- "money in, once" --> B
  B -- "lit minutes" --> D["Seller"]
  B -- "what is left" --> C
```

## What Stellar does here

- **The contract checks the phone's own signature.** Browsers can make and keep P-256 keys, and Soroban verifies them with
  `secp256r1_verify`. No monitoring company stands between the phone and the money. See `accept` in the contract.
- **Hourly payment is the protection, and it needs small fees.** Because the house settles every hour, neither side can cheat the other of
  much more than the hours still waiting to close. Closing and paying an hour for five rooms cost 0.02 XLM (middle of 122 runs).
- **One call, signed by everyone who pays.** All payers sign the same list of rooms, so a seller cannot add an invented room later.
- **Any Stellar asset works.** The site uses testnet XLM. The contract takes any token address.

Without Stellar, the seller or my server would hold the money and keep the record. That is the problem again.

## Check it yourself

Needs Node 22.12 or newer. No wallet and no keys: test accounts are made on the spot.

```bash
npm install
npm run demo                 # about 90 seconds: three houses on testnet, and eight ways to cheat them
npm run verify               # works every kept hour out again from the phones' signatures, no network needed
npm run verify <house> ...   # the same from the ledger, for any house of about the last week
npm run many -- 4 3          # new random hours on testnet, compared with the truth they were made from
npm test                     # the rule, the minute log, signatures, the verifier
npm run dev                  # the site
```

The contract needs Rust 1.101 with the `wasm32v1-none` target, and `stellar-cli` 30:

```bash
cd contract
cargo test                   # 23 tests
stellar contract build       # gives the same bytes as the live contract, see wasmHash in deployment.json
cd .. && node scripts/planted.mjs   # plants 21 bugs, one at a time, and counts how many the tests catch
```

Last result: **21 of 21 planted bugs caught.** The first run caught 19. The two it missed are now covered by three new tests, and the story is in
[`BUILDLOG.md`](BUILDLOG.md).

## Use it in a house

1. In each room, open [Phone](https://lumenhour.vercel.app/#/phone) in Chrome on an old Android phone and press "Send the code".
2. One person pastes the codes in [New house](https://lumenhour.vercel.app/#/new), sets the price and the hours, and opens it.
3. The phones stay on their chargers with the page open. The house page shows every hour.

Use a socket that goes off with the light. The person who opened the house can take a room out or end the house, and unspent money goes back.

## Known limits

- **If most phones in a house lie together, the contract believes them.** The seller sees every hour and can stop after the running one.
- A phone shows whether its socket has power, not how strong the power is. On a power bank or an inverter it still looks lit.
- Chrome and Edge tell a page about the charger. iPhones, Safari and Firefox do not, so they cannot be meters.
- The meter page must stay open. Keeping phones awake is hard: a study in Accra went from 989 active phones to 310 in about three months
  ([paper](https://cseweb.ucsd.edu/~ppannuto/pubs/klugman19scale.pdf)).
- An hour closes at once when every phone has reported. If one is silent, it closes six hours later.
- On the site, one browser holds both test accounts, the seller’s and the payer’s. The contract itself lets each sign alone.
- The contract has not been audited.

## Related work

- [NetBond](https://github.com/Enginv1x/netbond) is the closest project I found in this event. It pays back internet customers from a provider's bond, and one monitor
  signs the outages. Lumenhour is about electricity, and the customers' own phones decide together.
- [Ejet Elkahraba](https://ejet-elkahraba.com/) in Lebanon sends alerts about cuts from its own sensors. I found no refunds there.
- [GridWatch](https://www.eecs.berkeley.edu/~prabal/pubs/papers/klugman14gridwatch.pdf) showed in 2014 that phones on chargers time a power cut
  within one second in 19 of 20 trials. This project stands on that result.

## How it was built

All work was done from 27 December 2026, during the event, with help from Claude Code. What broke, and how it was fixed, is in
[`BUILDLOG.md`](BUILDLOG.md).

MIT licence.
