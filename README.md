# Lumenhour

**Pay for light only while it is on.**

In a shared house, the rooms often pay one person for light, which means electricity, and the price stays the same when the light fails. With Lumenhour the money
waits in a contract on Stellar. Phones on their chargers note every minute with and without power. The seller is paid for the lit
minutes, and the rest goes back to the rooms. In 154 simulated hours on testnet, the contract found the true minutes every time.

**[Try it in two minutes](https://lumenhour.vercel.app/#/try)** (no wallet, no login) · [Open the app](https://lumenhour.vercel.app) · [The contract on testnet](https://stellar.expert/explorer/testnet/contract/CAH3TX4CV5X2ODU55PQG6UWRDF3ZPAKK425KYJLFQO6BKKHJSQXTXSM6)

![The page of a test house: six hours, three of them with a cut, each with its lit minutes, its price and a receipt](docs/house.png)

## For judges: three minutes

1. **Cut the light.** Open [the try page](https://lumenhour.vercel.app/#/try) in Chrome and start the hour. Press "Cut the light in the whole
   house". The house and the four simulated rooms turn dark, and at the end money comes back.
2. **Try to fool it.** Run it again on a laptop or an Android phone, and pull only your own charger. Your room turns dark, but the house stays lit: one phone never decides.
3. **Check the payment.** Press "See the payment on Stellar" on the result. One test account pays for all five rooms there, so the refund is five
   times the amount for your room.
4. **Or use a terminal:** `npm install && npm run demo` runs three houses and eight attempts to cheat them, in about 90 seconds.

| You score | Read |
|---|---|
| Working product | [What is real](#what-is-real-and-what-is-not), [Results](#results), [Run it yourself](#run-it-yourself) |
| Innovation | [How it works](#how-it-works), [Why Stellar](#why-stellar) |
| Market fit | [The problem](#the-problem), [Who it is for](#who-it-is-for) |
| Code quality | [The contract](contract/src/lib.rs), [its tests](contract/src/test.rs), [Find your way in the code](#find-your-way-in-the-code) |

## The problem

**A hostel owner told me how it works in his hostel.** Light is paid for at the end of every month. The bill is usually high, and they do not
get the light they pay for. I told him and students who live there about Lumenhour. The students like it and are willing to use it. He
asked how secure and reliable it is. [The answer is below](#is-it-secure-and-reliable).

**Two people then tried the app for about ten minutes.** They want to use it, because they would pay for the light they get and not be
cheated. It was a short try, not a full hour in a house, so it is not in the results.

**It is not only his hostel.** In January 2026, students in private hostels in Ile-Ife, Nigeria petitioned their university, because the
electricity they had been promised did not come. One of them said: "we are not getting what we paid for"
([news report](https://thenigeriaeducationnews.com/2026/01/15/students-petition-student-affairs-over-prolonged-power-failure-in-private-hostels/)).

Such an argument is hard to settle without a record that both sides trust.

## How it works

1. **The seller** sets a price for an hour of light and sends one link to the rooms.
2. **Each room** reads the terms, agrees on its own phone and puts in its money. When all have agreed, the house opens.
3. **An old phone in each room** stays on its charger and notes every minute with and without power.
4. **Every hour** the contract compares the phones and pays the seller for the lit minutes.
5. **At the end** the money for the dark minutes goes back to the rooms.

```mermaid
flowchart LR
  R["Rooms"] -- "money, once" --> C["Contract on Stellar"]
  P["Phones on chargers"] -- "one signed report an hour" --> C
  C -- "money for lit minutes" --> S["Seller"]
  C -- "the rest" --> R
```

**The rule for each minute:** if at least two phones are awake and most of them say the same, that is the state of the house. On a tie, or
with fewer phones, the house stays as it was. It starts dark. An example with five phones:

| Minute | The phones say | The house is | Why |
|---|---|---|---|
| 1 | 5 lit | **lit** | everybody agrees |
| 2 | 4 lit, 1 dark | **lit** | somebody kicked a plug |
| 3 | 1 lit, 4 dark | **dark** | a cut, and one phone is wrong or lies |
| 4 | 1 lit, 4 silent | **dark** | one phone alone changes nothing |

## Is it secure and reliable?

| What can go wrong | What happens |
|---|---|
| I, or anybody else, want to take the money | The contract has no owner and cannot be changed. It can only pay the seller for the minutes it counts as lit, and give the rest back to the rooms |
| A room says "dark" to save money, or "lit" to help the seller | Nothing, as long as two honest phones are awake |
| Somebody changes a report or sends it for another room | The contract refuses it. Each phone signs with a key that cannot be copied out of its browser |
| The seller changes the price or adds a room after people agreed | The agreements no longer count, and the house does not open |
| The internet goes down with the light | The phone keeps counting and sends its hours later. An hour waits up to six hours for it. After that, the phones that did report decide |
| My website disappears | The money is not in it. Anybody can close the hours on the contract, and at the end the unspent money goes back. But a phone page that is reloaded stops reporting |
| Several phones lie together | **Possible.** They win when they outnumber the honest phones that are awake |
| No phone reports for more than six hours | **Possible.** The last state stands. If that was lit, the rooms pay even in a blackout, up to the money they put in. Any room can leave |

It is tested, but it is not ready for real money. Nobody outside has audited it, and it has not yet run for days on real phones.

## Results

<!-- results: written by npm run table -->
**Real homes:** none yet.

**Simulated rooms, real contract.** A script makes up when the light was on, and five phones report it. In most hours one of them
lies or sits on a loose plug, and often another one sleeps. The contract then has to find the true minutes. This tests the code. It cannot
show that real phones behave this well. At least three of the five phones are always honest and awake, so a miss would mean a bug.

| | Result |
|---|---|
| Hours with a cut, right to the minute | 81 of 81 |
| Hours without a cut, right to the minute | 73 of 73 |
| Of these 154 hours, how many had a phone that reported something wrong | 126 |
| The same hours if one phone alone decided, tried with each room in turn | wrong in 201 of 770 |
| Dark minutes that a flat price would have charged each room for | 1045 |
| Houses that stopped because of the network or our code | 0 |
| Time to close and pay an hour | 3.9 s median, 7.2 s slowest |
| Network fee to close and pay an hour for five rooms, median of 32 hours | 0.021 XLM |

Every hour, right or wrong, is in [`data/random-hours.jsonl`](data/random-hours.jsonl) with its transaction. [The last one](https://stellar.expert/explorer/testnet/tx/35c953dcc4912fc9fc3b5fa9235decefb95feb321cc0420a12377baf3d3ac430).
<!-- /results -->

**One full hour of 60 real minutes** (`npm run hour`, 28 December). Three phones ran the meter code of the phone page, with simulated chargers.
In that hour one plug was kicked out, the light went for 15 minutes, one phone lost its network for 25, and one restarted. The contract found 45 lit minutes, as planned.
It paid the seller for them and gave the other 15 back ([payment](https://stellar.expert/explorer/testnet/tx/2810aa5fb495633a8f5d7015e082aa473d7e83830261f2401ff45eb10404298e)).

**Two real chargers, pulled by hand**

| Device | What happened |
|---|---|
| Samsung A16, Chrome | [The contract received 21 dark seconds](https://stellar.expert/explorer/testnet/tx/9da0f5d16e7834189730ea6430824a66583d77658366c8703bc65942185bf480) from this phone in a one-minute test hour, and the house stayed lit. It is room 5 in `npm run verify 577090` |
| Windows laptop, Chrome | Out for 16 seconds, and [the report](https://stellar.expert/explorer/testnet/tx/740253cc80a0bb9d8303f23c4979b34109cf14c8527e2e266dc9a0b17adc6f61) says 16 dark seconds. This was on an earlier copy of the contract |

## What is real and what is not

| Real | Simulated | Not done yet |
|---|---|---|
| The contract, every signature and every payment, on Stellar testnet | All rooms in `npm run demo`, in the 154 hours and in the full hour | No real house runs on it |
| Two chargers pulled by hand | Four of the five rooms on the try page | No outside audit |
| | Test money, and minutes that last one second in the demo | No full month: a house may last that long, but I have not run one |

## Who it is for

**First: hostels and shared compounds in Nigeria** where the rooms pay one person for light. The hostel above pays after the month. With
Lumenhour the rooms put the money in first, and it comes back for every dark minute. They do not pay in advance today, so this asks them to change.

**Why a seller would accept it:** the money is already there, so nobody has to knock on doors for it. That is my reasoning. No seller has used
it yet.

**Then: cities where homes buy hours of power from a neighbourhood generator.** Baghdad's official price for December 2026 is 9,000 dinars
per ampere for 24 hours a day, and 7,000 for noon to 6 in the morning
([copy of the letter](https://www.amsebehm2017.com/2026/11/2026_0570603213.html)). Such generators in Iraq took in "around USD 4 billion in
2018" ([International Energy Agency](https://iea.blob.core.windows.net/assets/fb1f67b9-3515-4b5a-bb40-06ca0b83ef70/Iraq_Energy_Outlook.pdf)).

## Why Stellar

- **The contract checks each phone itself.** A browser can make a signing key that cannot be copied (P-256), and a Stellar contract can check
  its signatures (`secp256r1_verify`). No monitoring company stands between the phone and the money. [Code](contract/src/lib.rs)
- **It pays every hour.** That only makes sense with tiny fees: 0.021 XLM to close an hour for five rooms.
- **Everybody agrees with their own account.** The agreements are kept on Stellar too. [Code](lib/plan.ts)
- **There is no server.** The site talks to Stellar directly.

Without a contract, the seller or I would hold the money and keep the record.

## Use it in a house

You need at least three rooms, each with an old Android phone, Chrome, and a socket that goes off with the light.

1. Each room opens [Phone](https://lumenhour.vercel.app/#/phone) and sends its code to the seller.
2. The seller pastes the codes in [New house](https://lumenhour.vercel.app/#/new), sets the terms and sends one link back.
3. Each room opens the link on the same phone, reads the terms and agrees.
4. The phones stay on their chargers with the page open.

<img src="docs/agree.png" width="260" alt="What a room sees before it agrees: the price, the hours, the most it can pay, and its own room in the list">

## Run it yourself

You need Node 22.12 or newer. No key and no wallet: the scripts make their own test accounts.

| Command | What it shows | Time |
|---|---|---|
| `npm install && npm run demo` | Three houses on testnet, and eight attempts to cheat them | 90 seconds |
| `npm run apart` | A seller and three rooms that never share a key | 2 minutes |
| `npm run verify` | Works out every hour in [`data/`](data) again from the phones' signatures | seconds |
| `npm test` | 45 unit tests | seconds |
| `npm run hour` | One hour in real time, with a cut and phones in trouble. Keep the computer awake | 65 minutes |
| `npm run many -- 4 3` | New random hours on testnet, compared with the truth | 4 minutes |

For the contract you need Rust 1.101 with the `wasm32v1-none` target, and `stellar-cli` 30:

```bash
cd contract
cargo test                          # 25 tests
stellar contract build              # the same bytes as the live contract: compare with wasmHash in deployment.json
cd .. && node scripts/planted.mjs   # plants 21 bugs, one at a time: the tests caught 21 of 21
```

GitHub starts no jobs for my account at the moment, so please run these checks yourself.

## Find your way in the code

| Path | What is in it |
|---|---|
| [`contract/src/lib.rs`](contract/src/lib.rs) | The whole contract: `open`, `report`, `close`, `top_up`, `leave`, `stop` |
| [`lib/minutes.ts`](lib/minutes.ts) | The house rule again in TypeScript, for the site and the verifier |
| [`lib/plan.ts`](lib/plan.ts) | The link that everybody agrees to, and the checks before a room agrees |
| [`src/meter.ts`](src/meter.ts), [`lib/phone.ts`](lib/phone.ts) | The meter on the phone page, and the phone's key and reports |
| [`lib/verify.ts`](lib/verify.ts) | Works an hour out again from the signatures |

## Known limits

- Only Chrome and Edge tell a page about the charger. iPhones, Safari and Firefox cannot be meters.
- The page must stay open on the phone.
- A phone sees whether its socket has power. On a power bank or an inverter it always looks lit.
- A house has 3 to 22 rooms.
- It uses test money, and the accounts live in the browser. Real use needs a stable coin and proper wallets.

The full list, with reasons, is in [`docs/limits.md`](docs/limits.md).

## Related work

- [GridWatch](https://www.eecs.berkeley.edu/~prabal/pubs/papers/klugman14gridwatch.pdf) (2014): ten phones on one power strip timed a cut within
  about one second of each other in 19 of 20 trials. This project stands on that idea.
- [NetBond](https://github.com/Enginv1x/netbond) is the closest project I found in this event. It pays internet customers back from a provider's
  bond, and one monitor signs the outages. Here the customers' own phones decide together.

## How it was built

All of it during the event, from 27 December 2026, with help from Claude Code. [`BUILDLOG.md`](BUILDLOG.md) tells what broke and how it was fixed.
MIT licence. Automated reviewers can start at [`AGENTS.md`](AGENTS.md).
