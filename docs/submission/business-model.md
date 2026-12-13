# Credwyn: business model

_What exists today on the testnet is marked **live**. Everything else is a plan, marked **plan**, with its assumptions
stated. No market figures here: we would rather show less than show numbers we can't back._

## Who pays whom (live)

| Who | Pays | Gets |
|---|---|---|
| Borrower | A flat 2% fee on each loan, fixed when the loan is opened, paid back with the loan. No interest that grows over time. | MEC now, and a stamp on their Passport when they repay. |
| Lender | Puts MEC into the pool for shares. Can withdraw their share at any time (when the MEC isn't lent out). | The fees. Every fee stays in the pool and raises the value of every share. |
| ME app reading the Passport | Nothing. Reading is a free on-chain query. | A trust signal for its own decisions: a badge, a seat, a payout order, a pay-later limit. |
| Credwyn | Nothing taken today. | Nothing today: 100% of fees go to lenders on the testnet. |

**What lenders have earned so far (live, testnet main pool, 13 December 2026):** 5 loans, 0.16 MEC of fees, one
default that was later repaid. 1 MEC lent when the pool opened is worth 1.0351 MEC. The Lend page shows this figure,
read from the pool contract. It's a tiny test pool, so it says the mechanism works, not what a real pool would earn.

## What a lender risks (live)

- **A default costs the pool what was lent out.** It's written off at once, so share value drops for everyone lending
  at that moment. If the borrower repays later, the money comes back to whoever is lending then.
- **What limits it:** every borrower is a verified person (ME ID at KYC level 2); limits start at 2 MEC and rise only
  with real, on-time loans held for the minimum time; one open loan per ME ID; and a defaulter can't borrow again
  from any wallet until they repay. Their default also shows to every app that reads the Passport.
- **What doesn't limit it:** a patient fraudster can climb to the top tier (10 MEC) and then default. The tier limits
  are kept small for that reason.

## How Credwyn could earn (plan)

1. **A protocol share of the fee.** For example, a fraction of the 2% fee goes to a Credwyn treasury once the
   contracts are audited and on mainnet. Assumption: lenders accept a slightly lower share in exchange for the
   Passport and the default protection that come with it.
2. **Pools for partners.** The Passport already accepts several writer pools. A shop or an ME app that wants to offer
   pay-later to its own users could run its own pool on the shared Passport, so its customers' repayments count
   everywhere. Credwyn could take a share of those pools' fees. Assumption: apps would rather plug into a shared
   credit record than build their own.
3. **Reading stays free.** The Passport is worth more the more apps read it, so charging for reads would work against
   the product.

## First users (plan)

1. **New ME ID holders who want a credit record.** On the testnet now, through the Get started page.
2. **ME apps that need a trust signal**: savings circles, peer-to-peer marketplaces, community apps. The partner demo
   contract is the template.
3. **Lenders:** MEC holders who want a return on idle MEC and understand the risk above.

## Not decided yet

- The fee level and the protocol share.
- Mainnet launch: it needs an outside audit first.
- Rules for lending to people differ by country; anything beyond test MEC needs that worked out first.
