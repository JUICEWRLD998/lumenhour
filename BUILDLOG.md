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
  [the open transaction](https://stellar.expert/explorer/testnet/tx/cd6bd1c3075ebb27366181de96efb2d6bb3dd931f41967e6ae928e8ccf8c32a1).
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
