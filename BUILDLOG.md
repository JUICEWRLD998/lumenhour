# Build log

What broke, why, and the fix.

- **27 Dec. Opening a house with several signers failed with `Error(Auth, InvalidAction)`.** Testnet now
  returns `AddressV2` credentials, and our code looked for the older `Address` kind, so the payers' entries
  went out unsigned. Fix: read the signer with the SDK's `inspectAuthEntry`, which knows every kind.
- **27 Dec. The first house cost 23 XLM to open** ([transaction](https://stellar.expert/explorer/testnet/tx/6da4371e86360a794878f8b95a076f4c1dfe5d7aaeb245a41bb20df9f848b6cc)).
  `instance().extend_ttl` also pays rent for the contract's code, so the first user paid 120 days of it.
  Fix: the deployer pays that in the constructor, and `open` extends the contract instance only.
