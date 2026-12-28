# Known limits

Everything I know that does not work, or works only partly.

**Phones**

- A phone shows whether its socket has power, not how strong the power is. On a power bank or an inverter it always looks lit.
- Only Chrome and Edge tell a page about the charger. iPhones, Safari and Firefox cannot be meters.
- The page must stay open. Keeping phones alive is hard: a study in Accra went from 989 active phones to 310 in about three months
  ([paper](https://cseweb.ucsd.edu/~ppannuto/pubs/klugman19scale.pdf)).
- One dark phone is common while the house is lit. In sensor data from Accra, when one device at a site had no power, another one at the same
  site still had it in about 94 to 98% of the two-minute windows
  ([student team's notes](https://github.com/ASU-MICS-2028/mle-group-4-capstone/blob/main/knowledge/dataset/gridwatch.md)). That is why one
  phone never decides.

**The rule**

- If no phone reports for more than six hours, the last state stands. If that was lit, the rooms pay even in a blackout, up to the money they
  put in. A room can leave at any time. This takes effect after the running hour.
- Several phones that lie together win when they outnumber the honest phones that are awake. Two are enough if the others are silent.
- The seller can invent rooms before people agree. The link shows how many rooms there are, so count them against the rooms you know.
- An hour closes at once when every phone has reported. If one is silent, it closes six hours later.

**Agreements**

- A house has 3 to 22 rooms. The contract allows 40, but every agreement contains the whole list of rooms, and 23 agreements do not fit in one
  Stellar transaction.
- The seller can end the house at any time. This takes effect after the running hour.
- An agreement cannot be taken back before the start time. A second link does not cancel the first one.
- Somebody who sees a link early could take its house number. No money moves then, and the seller has to send a new link.

**Money**

- Prices are in test XLM, Stellar's own coin. Real use needs a stable coin. The rooms' phones pay the network fees.
- The accounts live in the browser. If its data is deleted, they are gone. Before real money, they must be proper wallets.
- If the website disappears, a phone page that is reloaded stops reporting, and the account of that room stays in the browser storage of the
  missing site. The money is still in the contract, and it goes back when the hours are closed.
- Nobody outside has audited the contract.

**Not tried yet**

- A house can last up to 8,784 hours, but I have not run a full month.
- Real phones have not run it for days, with battery saver and long nights.
- With a price of zero, the contract is a shared record of the hours a house really got. The site does not offer this yet.
