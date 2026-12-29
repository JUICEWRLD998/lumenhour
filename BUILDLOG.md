# Build log

What broke, why, and the fix.

- **27 Dec. Opening a house with several signers failed with `Error(Auth, InvalidAction)`.** Testnet now
  returns `AddressV2` credentials, and our code looked for the older `Address` kind, so the payers' entries
  went out unsigned. Fix: read the signer with the SDK's `inspectAuthEntry`, which knows every kind.
- **27 Dec. The first house cost 23 XLM to open** ([transaction](https://stellar.expert/explorer/testnet/tx/6da4371e86360a794878f8b95a076f4c1dfe5d7aaeb245a41bb20df9f848b6cc)).
  `instance().extend_ttl` also pays rent for the contract's code, so the first user paid 120 days of it.
  Fix: the deployer pays that in the constructor, and `open` extends the contract instance only.
- **27 Dec. Three houses opened in the same second, and one failed** ([transaction](https://stellar.expert/explorer/testnet/tx/66561b0cf759cb7589880c6cad9e845485d817f5e656394f1697ed255a255402)).
  Each new house took the next number from a counter, so houses that opened together wrote to the same place.
  Fix: whoever opens a house picks a free number, and the contract keeps no counter at all.
- **27 Dec. A real charger was pulled out of a laptop** and the contract accepted what the page saw: 16 dark seconds, starting
  one second after the page noticed. That house lived on an earlier copy of the contract:
  [the report](https://stellar.expert/explorer/testnet/tx/740253cc80a0bb9d8303f23c4979b34109cf14c8527e2e266dc9a0b17adc6f61).
- **27 Dec. The demo broke because Stellar's public server answered "preflight queue full; retry later".** Every call now waits and
  asks again when the server is busy.
- **27 Dec. The try page was blank in new Chrome.** `scrollTo` now returns a promise there, our effect passed it on, and React calls
  whatever an effect returns. Fix: return nothing. An error screen now replaces the page if anything else breaks.
- **27 Dec. A tester pressed the wrong thing.** The try page put "Cut the light" in front and mentioned the real charger beside it, so the
  first phone test never pulled the plug. The page now asks for the real charger, counts each room, and says at the end if it was out.
- **27 Dec. Our tests missed 2 of 21 planted bugs.** One let a room that had left keep paying while its refund could not be delivered. The
  other left the room number out of the signed message. The contract was right in both places, but no test would have noticed a change.
  Three new tests cover them, and the second run caught 21 of 21.
- **27 Dec. A planted bug leaked into a normal test run.** The bug check shared its build folder with the real contract, so `cargo test` ran a
  binary with a bug in it and failed. The source was never changed. The bug check now builds in its own folder.
- **27 Dec. One browser held everybody's money.** The site made the seller's and the payer's account in the same browser, so in truth one person
  controlled the whole house. Now each room has its own account, the seller shares one link, and every room agrees on its own phone.
  `npm run apart` checks it with four accounts that never share a key.
- **27 Dec. The new link could take a room's money.** A review of our own code made a link with one-second minutes and the seller's phones
  in the rooms' places. Three hours closed at once and the seller got everything
  ([transaction](https://stellar.expert/explorer/testnet/tx/fdd68c8e9a7e9977caefeeb4d462eb21377bfe843ae1ba893e164338484fd87b)). The contract did what
  all of them had signed. Fix: the phone refuses to agree when the link lists another phone for its room, short minutes or another waiting time.
- **27 Dec. We promised 40 rooms, and 23 did not fit.** Each signature repeats the whole room list, so the transaction grows with the square of the
  number of rooms. [22 rooms](https://stellar.expert/explorer/testnet/tx/997e2e2e98ab9fe6947fda2bf396b1df44797be1be92ccd032f294431fbefc11) worked, so 22 is the limit.
- **27 Dec. A stranger could lead a phone away.** Anyone may list any phone in a house of their own, and the contract then named that house when
  the phone asked where it belongs. Now the phone joins only a house in which its own account pays.
- **27 Dec. The meter lost minutes when things went wrong together.** 25 of 30 new tests failed on the old meter: slowed timers, a clock that was set by
  hand, one refused report that blocked all later ones, and several hours due at once after a long time without internet. All 30 pass now.
- **28 Dec. The first full hour of 60 minutes failed.** The laptop went to sleep after four minutes. The three phones reported those four and marked
  the rest as not seen, so [the last state stood](https://stellar.expert/explorer/testnet/tx/92131fae037957ba06eba42e7c068f84f9b931cb1c1abfcf097cf1db3c471553) and the seller was paid for all 60. That is now in the known limits. The run also
  met an empty answer from Stellar's server, and the site now asks again. A second run was stopped because the laptop was low on memory. The third one
  [passed](https://stellar.expert/explorer/testnet/tx/2810aa5fb495633a8f5d7015e082aa473d7e83830261f2401ff45eb10404298e).
- **29 Dec. A plan link could stay valid long after its start time.** The join page promised that an agreement expired at the start time,
  but never checked the signature expiry ledger encoded in the link. A dishonest seller could set it days ahead, wait until the hours had
  passed, open the house late and close every hour at once. Fix: `unfair` now refuses any plan whose expiry ledger is already past or
  sits more than 25 minutes after the start time, and the join page treats an expired ledger as late.
- **29 Dec. Small gaps found across the site and verifier.** The house page now checks every phone signature in the browser, lets you inspect
  what each phone signed, computes uncharged money across active rooms only when a room has left, shows undelivered seller money with a retry
  button, and lets a participant close a ready hour. The try page gives opening more headroom with a countdown so minute 0 is not missed,
  and compares your phone against the house on the same second. The meter waits for a confirmed clock before closing hours and clears old
  receipts between houses. The home page now code-splits out the Stellar SDK (initial JS dropped from 1.13 MB to 217 kB) and ships a
  standalone web manifest with mobile touch fixes.
