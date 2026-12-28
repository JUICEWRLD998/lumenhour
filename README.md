# Lumenhour

**Pay for light only while it is on. A phone on its charger is the meter.**

In January 2026, students in private hostels in Ile-Ife, Nigeria petitioned their university. The hostels had promised electricity 24 hours
a day, and it did not come. One of them said: "I paid ₦250,000. Others paid ₦300,000 and ₦350,000. [...] we are not getting what we paid for"
([news report](https://thenigeriaeducationnews.com/2026/01/15/students-petition-student-affairs-over-prolonged-power-failure-in-private-hostels/)).
They had paid before the light failed.

With Lumenhour, the money for light waits in a contract on Stellar instead:

1. Every room puts in money for the hours it was promised.
2. Every room leaves an old phone on its charger. The phone notes each minute with and without power.
3. After every hour the contract compares the phones and pays the seller for the lit minutes only.
4. At the end, the money for the dark minutes goes back to the rooms.

**[Try it in one minute](https://lumenhour.vercel.app/#/try).** No wallet and no login. Cut the light in the whole house, and money comes back.
Then pull out your own charger: the house stays lit, because one phone never decides.

![A house page: six hours, three of them with a cut, each with the minutes charged and a receipt](docs/house.png)

## Judges, start here

| You score | Look at | Time |
|---|---|---|
| Working product | [The try page](https://lumenhour.vercel.app/#/try) in Chrome, on a laptop or an Android phone. Or in a terminal: `npm install && npm run demo` | 2 minutes |
| Innovation | [How the house decides](#how-the-house-decides) and [What Stellar does here](#what-stellar-does-here) | 2 minutes |
| Market fit | [Who it is for](#who-it-is-for) | 1 minute |
| Code quality | [The contract](contract/src/lib.rs), [its tests](contract/src/test.rs) and [Check it yourself](#check-it-yourself) | 5 minutes |

The contract on testnet, Stellar's free test network: [`CAH3TX4CV5X2ODU55PQG6UWRDF3ZPAKK425KYJLFQO6BKKHJSQXTXSM6`](https://stellar.expert/explorer/testnet/contract/CAH3TX4CV5X2ODU55PQG6UWRDF3ZPAKK425KYJLFQO6BKKHJSQXTXSM6)

**What is real and what is not**

| Real | Simulated | Not done |
|---|---|---|
| The contract, every signature and every payment, on Stellar testnet | All rooms in `npm run demo` and in the results below | No real home has used it yet |
| Two chargers pulled by hand, on a phone and on a laptop | Four of the five rooms on the try page | No seller has agreed to it yet |
| | Test money, and minutes that last one second in the demo | No outside audit |

## How the house decides

Once an hour each phone signs what it saw, with a key that cannot leave its browser. The contract checks the signatures and goes
through the hour minute by minute:

- **If at least two phones are awake and most of them say the same, that is the state of the house.**
- On a tie, or with fewer than two phones awake, the house stays as it was. It starts dark.

An example with five phones. "Asleep" means that the battery is empty or the page is closed.

| Minute | Room 1 | Room 2 | Room 3 | Room 4 | Room 5 | The house is | Why |
|---|---|---|---|---|---|---|---|
| 1 | lit | lit | lit | lit | lit | **lit** | everybody agrees |
| 2 | lit | lit | dark | lit | lit | **lit** | only room 3 is dark: somebody kicked the plug |
| 3 | dark | dark | dark | dark | lit | **dark** | a cut. Room 5 is wrong or lies |
| 4 | asleep | asleep | asleep | asleep | lit | **dark** | one phone alone changes nothing |

Minute 2 may be common. In sensor data from Accra, when one device at a site had no power, another device at the
same site still had it in about 94 to 98% of the two-minute windows
([student team's notes](https://github.com/ASU-MICS-2028/mle-group-4-capstone/blob/main/knowledge/dataset/gridwatch.md)).
Minute 4 matters in long cuts, when phones run flat one after the other.

```mermaid
flowchart TB
  R["Rooms"] -- "money, once" --> C["Contract on Stellar"]
  P["Phones on chargers"] -- "one signed report an hour" --> C
  C -- "money for lit minutes" --> S["Seller"]
  C -- "the rest" --> R
```

## Results

<!-- results: written by npm run table -->
**Real homes:** none yet.

**Simulated rooms, real contract.** A script makes up when the light was on, and five phones report it. One of them lies or sits on a
loose plug, and often another one sleeps. The contract then has to find the true minutes. This tests the code. It cannot show that real
phones behave this well. At least three of the five phones are always honest and awake, so a miss would mean a bug.

| | Result |
|---|---|
| Hours with a cut, right to the minute | 81 of 81 |
| Hours without a cut, where the faulty phone must change nothing | 73 of 73 |
| The same hours if a single phone decided, tried with each room in turn | 569 of 770 |
| Dark minutes that a flat price would have charged each room for | 1045 |
| Houses that stopped because of the network or our code | 0 |
| Time to close and pay an hour | 3.9 s median, 7.2 s slowest |
| Network fee to close and pay an hour for five rooms, median of 32 hours | 0.021 XLM |

Every hour, right or wrong, is in [`data/random-hours.jsonl`](data/random-hours.jsonl) with its transaction. [The last one](https://stellar.expert/explorer/testnet/tx/35c953dcc4912fc9fc3b5fa9235decefb95feb321cc0420a12377baf3d3ac430).
<!-- /results -->

**Real chargers**

| Device | What happened |
|---|---|
| Samsung A16, Chrome | Pulled during a one-minute test hour. [The contract received 21 dark seconds](https://stellar.expert/explorer/testnet/tx/9da0f5d16e7834189730ea6430824a66583d77658366c8703bc65942185bf480) from this phone: room 5 in `npm run verify 577090`. The house stayed lit |
| Windows laptop, Chrome | Pulled for 16 seconds. The contract received 16 dark seconds, on an earlier copy of the contract: [its report](https://stellar.expert/explorer/testnet/tx/740253cc80a0bb9d8303f23c4979b34109cf14c8527e2e266dc9a0b17adc6f61) |

## Who it is for

**First: a hostel or a shared compound in Nigeria** where everybody pays one person for generator hours. At the University of Ibadan,
residents of one hostel complained of irregular generator hours "despite prior agreements promising three hours of generator use
daily" ([Union of Campus Journalists, May 2026](https://www.ucjui.com/the-illusion-of-comfort-in-ui-private-hostels/)).

**Then: places where the price already depends on the hours of light.**

- Baghdad's price list for December 2026 has 24 hours a day at 9,000 dinars per ampere, and noon to 6 in the morning at 7,000
  ([copy of the letter](https://www.amsebehm2017.com/2026/11/2026_0570603213.html)).
- Sidon in Lebanon sets one price per kilowatt-hour for at least 12 hours a day, and a higher one above 17 hours
  ([Daily Beirut](https://dailybeirut.com/en/lebanon-news/sidon-municipality-generator-subscription-costs-september/)).
- Neighbourhood generators in Iraq took in "around USD 4 billion in 2018"
  ([International Energy Agency](https://iea.blob.core.windows.net/assets/fb1f67b9-3515-4b5a-bb40-06ca0b83ef70/Iraq_Energy_Outlook.pdf)).

**Why would a seller accept it?** The money is already there, so nobody has to knock on doors for it, and "you do not pay for the dark
hours" helps to fill rooms. This is my reasoning. No seller has told me so.

**It is useful without money too.** With a price of zero, the contract is a shared record of the hours a house really got. The site does
not offer this yet.

## What Stellar does here

- **It checks the phone itself.** A browser can make a signing key that nobody can copy (P-256), and a Stellar contract can check its
  signatures (`secp256r1_verify`). So no monitoring company has to stand between the phone and the money.
- **It pays every hour.** That needs tiny fees. The results above show what closing an hour costs.
- **Everybody agrees to the same terms with their own account.** The seller sends one link. Each room reads the terms and agrees on its own
  phone. If anyone changes the price or adds a room afterwards, the agreements no longer count.
- **No server of mine is involved.** The site talks to Stellar directly. Even the agreements are kept on Stellar.

Without a contract, the seller or I would hold the money and keep the record.

## Can somebody cheat?

| Attempt | What happens |
|---|---|
| One room always says "dark" to save money, or "lit" to help the seller | Nothing, as long as two honest phones are awake. One phone never decides |
| Somebody changes a report, sends it twice, or sends it for another room or hour | The contract refuses it, or counts it once |
| The seller changes the terms or adds an invented room after people agreed | The agreements no longer count, and the house does not open |
| A link lists somebody else's phone for your room, or hides unusual terms | Your phone does not let you agree |
| The seller invents rooms before people agree | **Possible.** The link shows how many rooms there are, so count them against the rooms you know |
| Several phones lie together | **Possible.** They win when they outnumber the honest phones that are awake. Two are enough if the others are silent |

The seller can end the house and a room can leave at any time. Both take effect after the running hour.

## Use it in a house

You need at least three rooms, each with an old Android phone and Chrome.

1. **Each room** opens [Phone](https://lumenhour.vercel.app/#/phone) and sends its code to the seller.
2. **The seller** pastes the codes in [New house](https://lumenhour.vercel.app/#/new), sets the price, the hours and the start, and sends one link back.
3. **Each room** opens the link on the same phone, reads the terms and agrees. When the last one has agreed, the house opens by itself.
4. **The phones** stay on their chargers with the page open. Use a socket that goes off with the light.

If the internet goes down with the power, the phone keeps counting and sends its hours later.

## Check it yourself

You need Node 22.12 or newer. There is nothing to configure, because the scripts make their own test accounts.

| Command | What it shows | Time |
|---|---|---|
| `npm install && npm run demo` | Three houses on testnet, and eight attempts to cheat them | 90 seconds |
| `npm run apart` | A seller and three rooms that never share a key, and attempts to change their agreement | 2 minutes |
| `npm run verify` | Works out every hour in [`data/`](data) again from the phones' signatures, without a network | seconds |
| `npm run verify <house>` | The same from Stellar, for any house of about the last week | seconds |
| `npm test` | Unit tests | seconds |
| `npm run many -- 4 3` | New random hours on testnet, compared with the truth they were made from | 4 minutes |
| `npm run dev` | The site | |

The contract needs Rust 1.101 with the `wasm32v1-none` target, and `stellar-cli` 30:

```bash
cd contract
cargo test                          # 25 tests
stellar contract build              # the same bytes as the live contract: compare with wasmHash in deployment.json
cd .. && node scripts/planted.mjs   # plants 21 bugs, one at a time, and counts how many the tests catch
```

GitHub does not run these checks at the moment, so please run them yourself. The last run caught 21 of 21. The first run caught 19, and that story is in [`BUILDLOG.md`](BUILDLOG.md).

## Find your way in the code

| Path | What is in it |
|---|---|
| [`contract/src/lib.rs`](contract/src/lib.rs) | The whole contract: `open`, `report`, `close`, `top_up`, `leave`, `stop` |
| [`lib/minutes.ts`](lib/minutes.ts) | The house rule again in TypeScript, used by the site and the verifier |
| [`lib/plan.ts`](lib/plan.ts) | The link that everybody agrees to, and the checks before a room agrees |
| [`lib/phone.ts`](lib/phone.ts), [`src/meter.ts`](src/meter.ts) | The phone's key and its reports, and the meter that runs on the phone page |
| [`lib/verify.ts`](lib/verify.ts) | Works an hour out again from the signatures |

## Known limits

- A phone shows whether its socket has power, not how strong the power is. On a power bank or an inverter it always looks lit.
- Only Chrome and Edge tell a page about the charger. iPhones, Safari and Firefox cannot be meters.
- The page must stay open. Keeping phones alive is hard: a study in Accra went from 989 active phones to 310 in about three months
  ([paper](https://cseweb.ucsd.edu/~ppannuto/pubs/klugman19scale.pdf)).
- If every phone goes silent while the house is lit, the house stays lit and the rooms keep paying, up to the money they put in. A room can
  leave at any time.
- An hour closes at once when every phone has reported. If one is silent, it closes six hours later.
- A house has 3 to 22 rooms. The contract allows 40, but every agreement contains the whole list of rooms, and 23 agreements do not fit in one
  Stellar transaction.
- Prices are in test XLM, Stellar's own coin. Real use needs a stable coin. The rooms' phones pay the network fees.
- An agreement cannot be taken back before the start time. A second link does not cancel the first one.
- Somebody who sees a link early could take its house number. No money moves then, and the seller has to send a new link.
- The accounts live in the browser. If its data is deleted, they are gone. Before real money, they must be proper wallets.

## Related work

- [NetBond](https://github.com/Enginv1x/netbond) is the closest project I found in this event. It pays internet customers back from a
  provider's bond, and one monitor signs the outages. Lumenhour is about electricity, and the customers' own phones decide together.
- [Ejet Elkahraba](https://ejet-elkahraba.com/) in Lebanon sends alerts about cuts from its own sensors. I found no refunds there.
- [GridWatch](https://www.eecs.berkeley.edu/~prabal/pubs/papers/klugman14gridwatch.pdf) showed in 2014 that phones on chargers can time a
  power cut together: ten phones on one power strip agreed within about one second in 19 of 20 trials. This project stands on that idea.

## How it was built

Everything was built during the event, from 27 December 2026, with help from Claude Code. [`BUILDLOG.md`](BUILDLOG.md) tells what broke and how it
was fixed. MIT licence.
