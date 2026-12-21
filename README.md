<p><img src="docs/submission/brand/logo-light.png" alt="Credwyn" width="300"></p>

**English** · [简体中文](README.zh-CN.md) (for MetaEarth's Chinese-speaking organisers and judges)

**A credit record on your ME ID that any ME app can read.**

Credwyn is a credit-builder for ME Network. You build your record the way people build credit everywhere: a small
loan, repaid on time. Everyone starts at 2 MEC with no collateral; each loan repaid on time moves you up a tier, to 4,
7 and then 10 MEC (hackathon limits, sized for testnet MEC; real limits will be higher, with more tiers). The record
is kept on your ME ID, not your wallet, so it follows you to every wallet and every ME app, and a defaulter can't
start fresh with a new one. Lenders fund the pool and earn the fee every borrower pays; any ME app can check a
Passport before it trusts someone.

| | |
|---|---|
| **Live** | Three contracts on ME Hub testnet (`mechain_400-1`), and the web app at [app.credwyn.104-251-218-80.sslip.io](https://app.credwyn.104-251-218-80.sslip.io) |
| **Used by** | The team and 3 testers from a community we're part of, each funded only by the public faucet: 8 tester loans, 5 repaid, 2 defaults (one since repaid), 1 still open. Every action is listed in [PROOF.md](PROOF.md) |
| **Proof** | `node scripts/seed/judge-check.mjs`: 39 checks against the chain in about 10 seconds, read-only, no wallet. Run records of [16](deployments/runs/testnet-judge-20261210T215011Z.md) and [8](deployments/runs/testnet-judge-20261214T234614Z.md) transactions |
| **Tests** | 56 contract tests, 26 client tests and a lender-loss simulation, all in CI |
| **Built for** | **MetaEarth Hackathon 2026: HARBOR**, track **On-chain finance and trading** |
| **Team** | Quabnix Labs: ph0enix (team leader, ME ID 2611263227231) and Investorquab |

**Try it in a minute:** [the live app](https://app.credwyn.104-251-218-80.sslip.io) ([Get started](https://app.credwyn.104-251-218-80.sslip.io/start/): five steps, each checked live) ·
[guided demo, no wallet, about 5 minutes](https://demo.credwyn.104-251-218-80.sslip.io/judge/) ·
[a real passport](https://app.credwyn.104-251-218-80.sslip.io/passport/?address=me1cjfcrwtm9t0clersckwkd7xsqqjak5tfxs5mev) ·
[every loan, live](https://app.credwyn.104-251-218-80.sslip.io/activity/) ·
[demo video, 3:20](https://youtu.be/We7HFpVy2LE)

[![Credwyn's landing page on the testnet: Ada's passport opens and her real repayments are stamped in as her tier climbs to 2](docs/submission/screens/hero.gif)](https://app.credwyn.104-251-218-80.sslip.io)

*The landing page on the public testnet. Ada's passport opens and her real repayments, read from ME Hub, are stamped in while her tier climbs.*

**Jump to:** [Scored against HARBOR](#scored-against-harbor) · [Who has used it](#who-has-used-it) · [The problem](#the-problem) · [One loan's life](#one-loans-life) · [What makes it different](#what-makes-credwyn-different) · [What only ME makes possible](#what-only-me-makes-possible) · [For other ME apps](#for-other-me-apps-read-a-passport) · [Deployed contracts](#deployed-contracts) · [Verified](#what-has-been-verified) · [Limits and the mainnet plan](#trust-model-and-limits) · [Run it](#run-it) · [Roadmap](#roadmap)

---

## Scored against HARBOR

HARBOR scores every track on the same five criteria. Where to find each one here:

| Criterion (weight) | Where to look |
|---|---|
| **Technical implementation (30)** | Three CosmWasm contracts with 56 tests, including attack tests ([verified](#what-has-been-verified)); a one-command check against the chain; contracts upgraded in place on the testnet without losing a record ([docs/contracts.md](docs/contracts.md)) |
| **ME application (25)** | Every borrow reads the wallet's ME ID and KYC level from ME Hub inside the transaction; the savings boost reads ME fixed deposits; loans and fees are MEC ([what only ME makes possible](#what-only-me-makes-possible)) |
| **Product value (20)** | Credit without collateral for verified people, earnings for lenders, and a trust check for every ME app ([use cases](#use-cases), [business model](docs/submission/business-model.md)); testers have used it on chain ([who has used it](#who-has-used-it)) |
| **Degree of innovation (15)** | A public credit record keyed to identity, not wallet, that other contracts read; credit lines for AI agents on their owner's record ([what makes it different](#what-makes-credwyn-different)) |
| **User experience (10)** | A live app with a five-step Get started, a passport booklet that stamps each repayment, a guided demo with no wallet, a phone layout and dark mode ([screens](#screens)) |

## Who has used it

Besides the team's own wallets and the scripted test wallets, 3 people from a community ph0enix is part of tried
Credwyn on the testnet between 16 and 18 December. We asked them to; they are testers, not users who found it on
their own. Each one got their MEC from the public faucet (2 MEC per request), not from us.

| Both testnet pools | Testers | Team | Test wallets |
|---|---:|---:|---:|
| ME IDs that borrowed | 3 | 4 | 1 |
| Loans | 8 | 10 | 7 |
| Repaid on time | 4 | 7 | 6 |
| Repaid late | 1 | 1 | 0 |
| Defaults marked | 2 | 2 | 1 |
| Defaults repaid | 1 | 2 | 1 |
| Lender deposits | 3 | 8 | 3 |

All tester activity is on the main pool. The team column includes the judge pool and the story passports (Ada,
Bayo, Chika, Efe). Of the testers' two defaults, the keeper marked one and another tester marked the other.

One tester shows the rules at work: they repaid three loans on time, but only two moved their tier, because the first
was repaid inside the 1-hour minimum hold. At tier 2 they borrowed their full 7 MEC limit, let it default, then repaid
it, and their passport went back to tier 0 with the default still on it.

[PROOF.md](PROOF.md) lists every tester action with its transaction and where each tester's MEC came from. It is
written by `node scripts/seed/proof.mjs`, which reads the chain, so the numbers can be re-checked. The same activity
is on the app's [Activity page](https://app.credwyn.104-251-218-80.sslip.io/activity/), with team and test wallets
labelled.

## The problem

- **No history, no credit.** On ME Network everyone has a verified identity, but nobody has a credit history. Someone
  who has never borrowed can't show they're good for it, so nobody lends to them, and an ME app that needs to trust
  someone has nothing to check.
- **On chain, a bad history is easy to escape.** A borrower who doesn't repay makes a new wallet and starts clean.
  Lenders can't tell a newcomer from someone running away from a default.
- **So lending on chain asks for collateral.** You lock up more than you borrow, which shuts out the people who need
  a small loan most.

Off chain, banks and credit unions answer this with credit-builder loans: a small loan whose real purpose is to build
a record. ME Network gives each person one verified identity, the ME ID, so Credwyn keeps that record there instead
of on the wallet, which fixes both problems at once.

## One loan's life

Bayo's first loan, played on the public testnet on 10 December 2026 against the judge set (loans of minutes, its own
Passport). Every arrow that changes something is a real transaction.

```mermaid
sequenceDiagram
    actor Bayo as Bayo (wallet with an ME ID)
    participant Pool as Credwyn pool
    participant Hub as ME Hub (ME ID, fixed deposits)
    participant PP as Passport
    participant App as Partner app
    Bayo->>App: unlock
    App->>PP: tier of Bayo's ME ID?
    App-->>Bayo: refused, tier 0 (PartnerLocked) [1]
    Bayo->>Pool: borrow 1 MEC (half his 2 MEC limit)
    Pool->>Hub: whose ME ID, what KYC level?
    Hub-->>Pool: ME ID 2612104035633, KYC level 2
    Pool->>PP: loan opened
    Pool-->>Bayo: 1 MEC [2]
    Bayo->>Pool: borrow again
    Pool-->>Bayo: refused, one open loan per ME ID (OpenLoanOrDefault) [3]
    Bayo->>Pool: repay 1.02 MEC, on time, after the minimum hold
    Pool->>PP: on time, tier 0 to 1 [4]
    Bayo->>App: unlock
    App->>PP: tier?
    App-->>Bayo: Trusted member badge [5]
    Bayo->>Pool: borrow 4.25 MEC with an ME fixed deposit (tier limit 4 MEC)
    Pool->>Hub: his fixed deposit: owner, amount, unlock date
    Pool-->>Bayo: 4.25 MEC [6]
```

[1] [`156A9C25…`](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/156A9C25F51DA7752CB2A78867767E7F439E1B4E7AFC245F1744385A363B1E6B) ·
[2] [`74FC9D43…`](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/74FC9D439F44A8BEB4A5D79506B047F1D4EB7085D9BC575B28F896045FF3D9EC) ·
[3] [`1F6735BD…`](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/1F6735BDA721A39DE8063C7AE3542D1D5EBABD6049EC621B540292A906D2C3F4) ·
[4] [`1C14B429…`](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/1C14B4298CD7C46CF121B75E26F89CD628F2532EE7E2D7D2A8C224C33F374232) ·
[5] [`EECBB5BC…`](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/EECBB5BC6EE3DD4BDF6501BFCE87105641BF27BFF3E72855D285A8789A60A260) ·
[6] [`8CEF38EE…`](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/8CEF38EE5116142F80EE1B0A8A9AB0E81353528AA545235F1F3A77E16AE237E6)

And when a loan isn't repaid: marking it too early is refused (`NotDue`), it is marked after the grace period, the
same ME ID is refused, a brand-new wallet is refused (`NoMeId`), and repaying the default is the way back. All of it
is in the [run record](deployments/runs/testnet-judge-20261210T215011Z.md).

### The pieces

| Piece | What it does |
|---|---|
| **Passport** (`credwyn-passport`) | The credit record, one per ME ID: loans, on time, late, defaults, tier. Public for everyone to read; only the pools listed as writers can change it, and a repay can only keep the tier or move it one step up. |
| **Pool** (`credwyn-pool`) | Lenders deposit MEC for shares. Borrowers take loans within their tier limit, and every borrow checks the wallet's ME ID and KYC level on ME Hub. The 2% fee stays in the pool and raises the value of every share. |
| **Savings boost** | From tier 1, an ME fixed deposit that stays locked past the due date raises the limit by a quarter of it, up to half the tier limit. Credwyn reads the deposit on ME Hub; it never holds it. |
| **Agent lines** | A verified person gives a bot or AI agent wallet a credit line on their own record, up to half their tier limit, and can revoke it. The agent's loans are the owner's loans. |
| **Partner demo** (`credwyn-partner-demo`) | A separate contract standing in for any ME app: it reads the Passport and gives a Trusted member badge at tier 1 or higher with no unpaid default. It sees counts and the tier, never amounts. |
| **Keeper** | A small script on our server that marks overdue loans every 10 minutes ([why](#marking-defaults-why-a-keeper-and-what-comes-next)). |
| **Web app** | Borrow, Lend, Passport (with a lookup for any address), Activity and Judge. The same app runs on the testnet and, as a guided demo, on a simulated pool in the browser with the same rules. |

### Late and unpaid loans

| What happens | You pay | Your tier | Your record |
|---|---|---|---|
| **Repaid on time** | The loan + the 2% fee | Up one step, if the loan counts | On-time stamp |
| **Repaid late** (after the due time, within the 1-day grace) | The loan + the 2% fee | Stays the same | Late stamp |
| **Not repaid after the grace:** marked defaulted (the keeper does it within about 10 minutes; anyone else may) | Nothing more is charged | Locked: no wallet of your ME ID can borrow | Default stamp, kept for good |
| **Default repaid** | The loan + the 2% fee, the same as on time | Back to tier 0 | "Default repaid", and the default stays visible |

There are no penalty fees today: a default costs the borrower their access and their record, not extra money. A
capped late fee is in the [mainnet plan](#how-credwyn-plans-to-address-it).

## What makes Credwyn different

- **A passport, not a score.** No hidden number decides what you can borrow. Four public tiers, fixed rules, and
  counts anyone can read.
- **Resistant to fake wallets by design.** The record is keyed to the ME ID. One ME ID holds one open loan, a default
  blocks every wallet of that ME ID, and a fresh wallet with no ME ID is refused.
- **Climbing takes real loans.** A tier moves only for a loan of at least half the tier limit, held for the pool's
  minimum time. On the testnet that minimum is 1 hour, a setting for testing and the demo only
  ([why](#demo-settings-and-what-changes-for-mainnet)).
- **Credit you can carry.** The Passport is its own contract on ME Hub. Any ME app, or an agent acting for one, can
  check it before extending credit; the partner demo already does, on chain.
- **Both sides of the market.** Lenders earn every fee, see their own earnings and can withdraw at any time; borrowers
  post no collateral.

### How it compares

| | Credwyn | Collateral lending | A score tied to a wallet | A hidden score on an ID |
|---|---|---|---|---|
| Borrow without locking up assets first | Yes | No: you post more than you borrow | Depends on the lender | Depends on the lender |
| Your good record follows you to a new wallet | Yes, it's on your ME ID | No record kept | No, it stays with the old wallet | Yes |
| A defaulter can start fresh with a new wallet | No: no ME ID, no loan | Not relevant: the collateral covers it | Yes | No |
| You can see exactly why your limit is what it is | Yes: public tiers and counts | Yes: the collateral | Rarely | No: a number made by a formula |
| Other apps can check your record | Yes, one on-chain query | No | Sometimes | Sometimes |

## What only ME makes possible

| Feature | What it relies on in ME | Where in the code |
|---|---|---|
| A default follows the person, not the wallet | **ME ID**: one per verified person, read with the stargate query `/metaearth.did.Query/Did` inside every borrow and repay | [`contracts/me-query/src/lib.rs`](contracts/me-query/src/lib.rs) (`query_did`), [`contracts/credwyn-pool/src/contract.rs`](contracts/credwyn-pool/src/contract.rs) |
| Only verified people borrow; no oracle, no server | **KYC level** returned by the same query: level 2 (Advanced Verification) to borrow, level 1 refused with `KycTooLow` | `contracts/credwyn-pool/src/contract.rs` (`min_kyc_level`) |
| Savings count toward your limit | **ME fixed deposits** (`metaearth.wstaking`): owner, amount and unlock date read on chain; the pool never holds them | `contracts/me-query/src/lib.rs` (`query_fixed_deposit`), `contracts/credwyn-pool/src/contract.rs` (`fixed_deposit_id`) |
| One record that every ME app shares | **ME Hub CosmWasm**: the Passport is a public contract that other contracts query | [`contracts/credwyn-passport/`](contracts/credwyn-passport/), [`contracts/credwyn-partner-demo/`](contracts/credwyn-partner-demo/) |
| Agents borrow on a person's record | **ME ID** again: the line is keyed to the owner's ME ID, so the owner answers for the agent | `contracts/credwyn-pool/src/contract.rs` (`delegate`, `revoke`) |
| Loans, fees and lenders' shares | **MEC** on ME Hub (`umec`, 10^8 per MEC) | all three contracts |

Built for ME Hub's wasmd 0.43 and wasmvm 1.4: cosmwasm-std 1.5 with the `stargate` feature, Rust 1.81.

**Why CosmWasm and not ME's EVM side:** ME Hub also runs an EVM, and a wallet's ME ID covers both forms of its address
(`me1…` and `0x…`). But only CosmWasm contracts can query the DID module on chain; a Solidity contract on ME has no way
to ask ME Hub for an ME ID, so it must trust a list someone keeps or a check done off chain. Credwyn's pool asks ME Hub
itself inside every borrow and repay, with no list of ours in between.

## For other ME apps: read a Passport

Any ME app can check a person's record with one query and no permission from us. This is the step toward the
[reputation layer](#roadmap) we're building for:

```bash
PASSPORT=me1jj0scx400pswhpjes589aujlqagxgcztw04srynmhf0f6zplzn2qvvwwya
Q=$(printf '{"passport_by_address":{"address":"me1cjfcrwtm9t0clersckwkd7xsqqjak5tfxs5mev"}}' | base64 -w0)
curl -s "https://beta-hub-1317.explorer-testnet.me/cosmwasm/wasm/v1/contract/$PASSPORT/smart/$Q"
# {"data":{"did":"2612109848812","loans_taken":2,"repaid_on_time":2,"repaid_late":0,"defaults":0,
#          "open_default":false,"has_open_loan":false,"tier":2,"updated_at":1796952345}}
```

[INTEGRATE.md](INTEGRATE.md) has the same check in CosmJS and inside a CosmWasm contract, and what to look at.

## Use cases

| Use | Who | Status |
|---|---|---|
| **Build a credit record from nothing:** small loans repaid on time, like a credit-builder loan | Anyone with a verified ME ID | **Live** on the testnet |
| **Check someone before trusting them:** one query for an ME ID's tier and counts | ME apps: community apps, marketplaces, savings circles | **Live:** the partner demo contract gives a Trusted member badge on chain |
| **Earn on idle MEC:** fund the pool, earn the fee on every loan | MEC holders | **Live** on the testnet |
| **Borrow more with savings behind you:** an ME fixed deposit raises the limit | Borrowers at tier 1 and up | **Live** on the testnet |
| **Agents borrowing for their owner,** on the owner's ME ID and limit | People who run a bot, script or AI agent | **Live** on the testnet (v1.4.0); [run record](deployments/runs/testnet-judge-20261214T234614Z.md), played by a script |
| **Pay later at a shop or app** that runs its own pool on the shared Passport | Merchants and ME apps | Plan ([business model](docs/submission/business-model.md)) |

## When money moves

| Moment | MEC moves | The Passport records |
|---|---|---|
| A lender deposits | Lender → pool, for shares | Nothing |
| A loan opens | Pool → borrower, the amount | Loan opened |
| A loan is repaid | Borrower → pool, amount + 2% fee; the fee raises every share's value | On time or late; tier up if the loan counts |
| A loan defaults (marked after the grace period) | Nothing moves; the loan is written off against the pool | Default; the ME ID can't borrow |
| A default is repaid | Borrower → pool, amount + fee | The way back: tier 0 again, the default stays on record |
| A lender withdraws | Pool → lender, their shares' value | Nothing |

Who pays whom, what lenders risk and how Credwyn could earn: [business model](docs/submission/business-model.md).

## Deployed contracts

Chain `mechain_400-1`, interface v1.4.0. Code ids 105 (Passport), 181 (pool, upgraded in place on 14 December),
107 (partner demo).

| Contract | Address |
|---|---|
| Passport | [`me1jj0scx…qvvwwya`](https://beta-hub-1317.explorer-testnet.me/cosmwasm/wasm/v1/contract/me1jj0scx400pswhpjes589aujlqagxgcztw04srynmhf0f6zplzn2qvvwwya) |
| Pool | [`me1nv975p…sjzskjwdmn`](https://beta-hub-1317.explorer-testnet.me/cosmwasm/wasm/v1/contract/me1nv975p8ecxkg283clkkrtks72ur0s0rawy7geq65vlllqkx6sjzskjwdmn) |
| Partner demo | [`me1t5agy2…wjsulpmuh`](https://beta-hub-1317.explorer-testnet.me/cosmwasm/wasm/v1/contract/me1t5agy2p7x9zkt8jnx7pmg2n9qe8d5c08t4nw2t250krx22ly2wjsulpmuh) |
| Judge Passport | [`me1hfsw8l…qakraa7`](https://beta-hub-1317.explorer-testnet.me/cosmwasm/wasm/v1/contract/me1hfsw8l3zksycfnsh0kkngkt5crxtda80dn3yjgk6ez3cctff465qakraa7) |
| Judge pool | [`me1j5sdk4…jemtq4pzu6v`](https://beta-hub-1317.explorer-testnet.me/cosmwasm/wasm/v1/contract/me1j5sdk4s6vvz3f8jmnn7jzzrfmlndm4ydh5qtqrwhqyq7wk0jemtq4pzu6v) |
| Judge partner demo | [`me17gu7l4…jsm02qq8szw7t`](https://beta-hub-1317.explorer-testnet.me/cosmwasm/wasm/v1/contract/me17gu7l4md9h9jfche703vx6tarfj9am6r0v86xtlajeqs4jsm02qq8szw7t) |

All addresses: [`deployments/testnet.json`](deployments/testnet.json). The same code is also deployed on our own ME
Hub devnet ([`deployments/devnet.json`](deployments/devnet.json)), with the same checksums.

### HARBOR submission checklist

- At least one core feature runs on ME Network: borrowing, repaying, defaults, the Passport and the partner read are
  all contracts on ME Hub testnet ✓
- Accesses ME: ME ID, its KYC level and ME fixed deposits, all queried on chain ([details](#what-only-me-makes-possible)) ✓
- Run records: [contract addresses](deployments/testnet.json) and transaction-by-transaction records
  ([16 txs](deployments/runs/testnet-judge-20261210T215011Z.md), [8 txs](deployments/runs/testnet-judge-20261214T234614Z.md)) ✓
- Experience mode: a live online entry point, a guided demo and local run instructions ([Run it](#run-it)) ✓
- Project description: target users, problem, core features and how it accesses ME
  ([`docs/submission/description.md`](docs/submission/description.md)) ✓
- Team of 2 to 5, every member with ME ID advanced verification: Quabnix Labs, 2 members, ME IDs in [Team](#team) ✓
- All materials in English, with the team name and the team leader's ME ID from registration ✓
- Demo video, 3–5 minutes, English narration and captions: [3:20 on YouTube](https://youtu.be/We7HFpVy2LE) ✓

## Screens

Everything on screen is read from ME Hub as the page loads: there are no sample numbers on the live site. The demo
site runs the same app on a simulated pool and says so in its live strip.

| Landing (light) | Landing (dark) |
|---|---|
| ![Landing page: live ME Hub strip, headline, Ada's passport booklet and live figures](docs/submission/screens/landing.png) | ![The same landing page in dark mode](docs/submission/screens/landing-dark.png) |
| **Passport** (Ada's, read from the testnet) | **Try it** (no wallet: pick how Ada's next loan ends) |
| ![Ada's passport page: the booklet, her counts and her ledger](docs/submission/screens/passport.png) | ![Try it section: the example passport stamped on time, tier 3, limit 10 MEC](docs/submission/screens/try-it.png) |
| **Borrow** (guided demo, with a savings deposit) | **Repaid:** the stamp lands and the tier moves |
| ![Borrow page with the savings boost](docs/submission/screens/borrow.png) | ![Right after a repayment: the passport opens and the loan is stamped on time, tier 0 to 1](docs/submission/screens/repaid.png) |
| **Lend** (what lending has earned) | **Get started** (five steps, each checked live) |
| ![Lend page on the testnet](docs/submission/screens/lend.png) | ![Get started page with five live steps](docs/submission/screens/start.png) |
| **Judge** | **Passport, on a phone** |
| ![Judge page with the testnet story passports](docs/submission/screens/judge.png) | <img src="docs/submission/screens/passport-phone.png" alt="Ada's passport on a phone" width="300"> |

<details>
<summary>What you'll see on the site</summary>

- **A live strip under the nav:** the latest block, the pool's size, what 1 MEC lent has earned, loans made, loans
  overdue and MEC lent out right now.
- **The passport as a booklet.** On the landing page, Ada's passport opens and her real repayments are stamped in
  one by one while her tier rolls up and her limit climbs. A box underneath opens any passport by ME ID or address,
  with no wallet.
- **A stamp when you repay.** Right after a repayment, your passport opens on the Borrow page and the loan is stamped
  in, with "+1 tier" when it moves you up.
- **Activity:** every borrow, repayment, default and deposit on the pool, by category or by person, with a CSV
  download. Team and test wallets are labelled.
- **Try it without a wallet.** Pick how Ada's next loan ends (on time, late or not repaid) and watch the passport,
  her tier and her limit follow the same rules as the contracts.
- **Light and dark,** phone to desktop. Motion is switched off for visitors who ask for reduced motion.

The look is a credit passport's: security-paper green with a guilloche rosette, navy ink and teal, Fraunces for
headlines and figures, Inter for text and Geist Mono for chain data. Brand kit: [`docs/submission/brand/`](docs/submission/brand/).

</details>

## What has been verified

| Check | Where | Result |
|---|---|---|
| 40 pool tests, 11 Passport tests and 5 partner demo tests, including attack tests that each failed before their fix (dust loans, demotion by a smaller pool, a writer setting any tier, share inflation) and the agent-line attacks (strangers, revoked agents, caps above half the tier, an agent default locking the owner) | `contracts/*/src/tests.rs` (`cargo test --workspace`) | all pass |
| The mock client follows the contracts' rules (tiers, tier credit, boost, defaults, lender earnings) | `client/test/` (`npm test`) | 26 pass |
| Simulation of lender losses under flat limits, tiers, and tiers with the boost, with fraudster strategies | `sim/` (pytest) | pass |
| Every rule played on the public testnet, v1.3.0 | [run record](deployments/runs/testnet-judge-20261210T215011Z.md) | 16 transactions, each checked on chain |
| Agent credit lines on the public testnet, v1.4.0 (pools upgraded in place to code 181) | [run record](deployments/runs/testnet-judge-20261214T234614Z.md) | 8 transactions: delegate, agent borrow, repay, revoke, and 4 refusals with the expected errors; the owner's tier 2 → 3 |
| One command re-checks it all from the chain: code hashes of the deployed wasm, every run-record transaction (sender, contract, outcome), the story passports and the pools' books | `node scripts/seed/judge-check.mjs` | 39 checks pass |
| Who has used it, from the chain, with each tester's funding traced | `node scripts/seed/proof.mjs` → [PROOF.md](PROOF.md) | 3 testers, all faucet-funded |
| The web app against the testnet and the demo, every page, desktop and phone, light and dark: page errors, overflow, broken images, empty values; plus a scripted borrow, repay, default and lend flow on the demo | Playwright | no errors |
| Contracts build with the chain's Rust (1.81), and the same checksums are deployed on both networks | CI `wasm` job; checksums in [docs/contracts.md](docs/contracts.md) (Deployments) | match |
| Two internal security reviews by the team (8 and 10 December), with findings fixed or documented | [docs/contracts.md](docs/contracts.md#security-pass-2026-12-10-interface-v130) | see below |

CI runs the contract tests, the wasm build, the client tests, the simulation and the app build on every pull request.

## Trust model and limits

- **No admin access to money.** The pool admin can pause new loans and change settings for new loans only. Repay,
  withdraw and marking defaults keep working while paused.
- **The team can upgrade the code during the hackathon.** The deploy wallet is the wasm admin of every contract, so it
  can migrate them to new code at the same addresses. That is how agent credit lines (v1.4.0) shipped without wiping a
  passport. Before real money, the wasm admin moves to a multisig or is removed. Details: [docs/contracts.md](docs/contracts.md),
  "Upgrades: who can change the code".
- **Nobody can move a borrower's record by hand.** Only listed pools write to the Passport, and a repay can only keep
  the tier or raise it by one step.
- **Lenders' MEC leaves the pool only as loans to borrowers or as withdrawals to lenders.**

**Honest limits:**
- **Not audited, testnet only.** Two internal reviews, no outside audit. Test MEC only.
- **A fraudster can climb fast, then default.** With testnet settings, about 3 hours and 0.13 MEC in fees reach the
  10 MEC tier. The ME ID lock makes it one time per person; the plan to make it slow and costly is
  [below](#the-main-risk-climb-fast-then-default).
- **The savings boost is a signal, not collateral.** ME Hub lets a fixed deposit be withdrawn early, so the boost is
  small and starts at tier 1, and each repayment records whether the deposit was kept.
- **Recoveries go to whoever is lending when a default is repaid,** not only to those lending when it defaulted
  (documented in [docs/contracts.md](docs/contracts.md#security-pass-2026-12-10-interface-v130)).
- **Default marking depends on someone sending it.** A contract can't run on a timer, so our keeper marks overdue
  loans on the testnet. If it stops, a loan repaid after its grace but before anyone marks it counts as late, not as a
  default ([why and the fix](#marking-defaults-why-a-keeper-and-what-comes-next)).
- **Repaying needs the borrower's ME ID.** If ME unbinds the wallet from the ME ID, that loan can't be repaid from it.
- **Few users so far.** Three testers in three days is a start, not proof of demand.

## Why it works this way today, and the plan for real money

Credwyn is a testnet build for a hackathon. A few settings are tuned so testers and judges can see a full loan cycle
in hours instead of weeks. Those same settings are the main thing to change before real money.

### Why ME ID is the right base

A credit record is only worth something if the person can't throw it away. Most chains can't give that: a wallet costs
nothing, so a borrower who defaults makes a new one. ME Network can:

- **One verified person, one ME ID.** Credwyn keys the record to the ME ID, so a new wallet doesn't wipe a default and
  a good record follows you to every wallet you bind.
- **Contracts can check it themselves.** The pool asks ME Hub for the wallet's ME ID and KYC level on every borrow and
  repay. There is no oracle or off-chain server to trust.
- **It's shared across ME apps.** Any ME app can read the same Passport with one query. A default isn't hidden in one
  app's database.

### Demo settings and what changes for mainnet

**The testnet settings below are for testing and the demo, not for real money.** We are keeping them until the
hackathon ends so testers can climb tiers within a day.

| Setting | Today (testnet) | Why | Before real money |
|---|---|---|---|
| Time to climb a tier | 1 loan held at least **1 hour** (testing and demo only) | Testers and judges see a tier move the same day | A minimum number of **days at each tier** |
| Loans needed per tier step | 1 | Same | More on-time loans for the higher tiers |
| Tier limits | 4 tiers: 2, 4, 7, 10 MEC | Small enough for faucet MEC | **Higher limits and more tiers**, set from real repayment data |
| Judge pool | 60-second loans, its own Passport | Judges can try it in minutes | Not deployed on mainnet |
| Savings boost | Reads an ME fixed deposit, which can be withdrawn early | Uses ME's own savings product | A deposit **held by Credwyn** until the loan is repaid, for the top tiers |
| Default marking | Anyone; our keeper marks loans within 10 minutes of the grace ending | Permissionless; the keeper makes sure someone does | A loan counts as defaulted the moment its grace ends, keeper or not |
| Upgrades | The team can migrate the contracts | Ship fixes during the hackathon | Admin moves to a multisig or is removed; outside audit first |

### The main risk: climb fast, then default

With today's settings, one verified person can reach the top tier in **3 loans and about 3 hours**, paying about
**0.13 MEC** in fees (1, 2 and 3.5 MEC loans at 2%), then borrow 10 MEC and not repay. Lenders call this a
[bust-out](https://socure.com/glossary/bust-out-fraud). What limits it today:

- **One time per person.** The default locks the ME ID until it is repaid, on every wallet and in every ME app that
  reads the Passport. A fraudster needs a new verified identity for each attempt, so the system is only as strong as
  ME's identity verification.
- **Small exposure.** At most 10 MEC per ME ID, one open loan per ME ID.
- **Real loans to climb.** A tier step needs a loan of at least half the limit, held for the minimum time.

That makes the attack one-time, not expensive. The plan below makes it slow and costly too.

### How Credwyn plans to address it

<details>
<summary>Seven changes, following what consumer lenders already do</summary>

1. **Time at each tier.** Afterpay says new customers start low and the limit grows with on-time payments and
   [time with Afterpay](https://www.afterpay.com/en-US/help/218320803-Available-to-Spend); M-Shwari needs
   [six months of M-PESA use](https://thekenyatimes.com/business/how-to-increase-your-m-shwari-loan-limit-from-zero/)
   before the first loan. Credwyn will add a minimum number of days per tier. A minimum ME ID age for the top tiers
   would help too, but ME Hub's ME ID lookup doesn't return when an ME ID was created yet, so it needs that from ME
   Network first.
2. **More history for the higher tiers.** More than one on-time loan to reach tiers 2 and 3.
3. **Money held as security at the top.** Credit-builder loans such as Self's
   [hold the money until the loan is repaid](https://www.nerdwallet.com/article/finance/self-lender-credit-builder-loans).
   Credwyn will hold a deposit in the pool for the top tiers instead of only reading an ME fixed deposit.
4. **Exposure caps.** A cap on any one loan's share of the pool, and a smaller cap right after a tier step. Fraud teams
   watch [how fast a credit line has grown](https://www.sardine.ai/learn/bust-out) for the same reason.
5. **A loss reserve.** Part of each fee set aside to cover defaults before lenders' shares lose value.
6. **Defaults counted by the clock.** A loan counts as defaulted as soon as its grace ends, marked or not
   ([details](#marking-defaults-why-a-keeper-and-what-comes-next)).
7. **A capped late fee.** Today a default costs no extra money. A small late fee with a hard cap, as Afterpay keeps
   its late fees to [at most 25% of the order](https://afterpay.com/responsible-spending), would pay lenders for the
   wait and could feed the loss reserve, without letting the debt grow without limit.

The exact numbers (days per tier, caps, reserve share, late fee) are open: they should come from the sim in `sim/`
and from real repayment data, not from guesses. Limits should also grow slowly for honest borrowers: a
[study of a digital lender](https://cega.berkeley.edu/research/impact-of-credit-limit-changes-on-digital-loan-repayment)
found that raising credit limits lowered repayment rates.

</details>

### Marking defaults: why a keeper, and what comes next

A loan that isn't repaid by the end of its grace period has to be **marked** defaulted before the default counts: the
ME ID locks, the Passport gets a default stamp and the pool writes the loan off. On ME Hub, as on most Cosmos chains,
a contract runs only when a transaction calls it; nothing wakes it at a set time.

<details>
<summary>How the keeper works, and what we suggest for mainnet and for ME Network</summary>

So the pool lets **anyone** mark an overdue loan. The contract checks the clock itself and refuses one that isn't past
its grace, so nobody can mark a loan early, and nobody (the team included) has to be trusted to do it. The gap: if
nobody marks it, a borrower who repays after the grace still counts as **late** (tier kept), not as a default.

That's why we run a **keeper** on the testnet: a small script on our server
([`scripts/seed/keeper.mjs`](scripts/seed/keeper.mjs), installed with [`app/deploy/keeper.sh`](app/deploy/keeper.sh))
that checks the main pool every 10 minutes and marks every loan past its grace. It adds no trust: it can only mark
what the contract agrees is overdue, and anyone can still mark a loan if the keeper is down. The judge pool is left
alone, so judges can mark their own test default.

What we suggest next:

- **For Credwyn (mainnet): count the default by the clock.** The contract can treat a loan as defaulted as soon as its
  grace ends, whenever anyone reads or touches it: queries show it as defaulted, the ME ID can't borrow, and a late
  repayment counts as a default repaid. A small reward for marking would give anyone a reason to run a keeper.
- **For ME Network: a scheduler on ME Hub.** Some Cosmos chains have a module that calls contracts on a schedule
  (Neutron's [cron module](https://docs.neutron.org/neutron/modules/cron/overview), which Secret Network also adopted,
  for example). One on ME Hub would let every ME app run time-based rules (due dates, subscriptions, savings terms)
  without its own server.

</details>

## Architecture

```
app/ (Next.js, static)  ──►  client/ (TypeScript: CosmJS with a REST fallback, or the mock with the same rules)
                                   │
                                   ▼
                      ME Hub (mechain_400-1, CosmWasm)
       credwyn-pool ──writes──► credwyn-passport ◄──reads── credwyn-partner-demo, any ME app
            │
            └── stargate queries: metaearth.did (ME ID, KYC level), metaearth.wstaking (fixed deposits)
keeper (scripts/seed/keeper.mjs, every 10 min) ──► mark_default on overdue loans
```

| Folder | What it is |
|---|---|
| `contracts/` | The three CosmWasm contracts and the ME Hub query helpers ([docs](docs/contracts.md)) |
| `packages/credwyn-types/` | Shared message types; the interface is in [`INTERFACE.md`](INTERFACE.md) |
| `app/` | The web app ([run it](app/README.md)) |
| `client/` | TypeScript client for ME Hub, and the mock |
| `sim/` | Lender-protection simulation ([details](sim/README.md)) |
| `scripts/` | Deploy, run records, the keeper, the judge check and PROOF.md |
| `deployments/` | Deployed addresses per network, and the run records |
| `docs/submission/` | Description, business model, video script, screens and brand kit |

## Run it

```bash
# Check the deployed contracts and the README's claims against the chain (Node 18+, no wallet, no install)
node scripts/seed/judge-check.mjs
node scripts/seed/proof.mjs --check

# Contracts: test and build (Rust 1.81, as the chain's wasmvm 1.4 requires)
cargo +1.81.0 test --workspace
scripts/deploy/build.sh

# Client tests
cd client && npm ci && npm test && cd ..

# The app as the guided demo (no chain needed)
cd app && npm ci && npm run dev

# The app against the public testnet
cd app && NEXT_PUBLIC_CREDWYN_CLIENT=real NEXT_PUBLIC_CREDWYN_NETWORK=testnet npm run dev
```

Deploying your own copy: [Building and deploying](docs/contracts.md#building-and-deploying-c7).

## Roadmap

All of this is plan, not built yet.

- **The Passport as ME's reputation layer.** The goal is for the Credwyn Passport to become the record ME apps check
  before they trust someone: a marketplace before a seller sells on credit, a savings circle before it admits a member,
  a DeFi app before it asks for less collateral or offers a better rate, an agent platform before it gives a bot a
  budget. One query on ME Hub returns an ME ID's tier and counts, never amounts, and every repayment in any Credwyn
  pool adds to the same record. Next steps: a small SDK and a drop-in "check this ME ID" component, an ME Pass entry
  point, and the first outside ME apps reading it ([INTEGRATE.md](INTEGRATE.md) is the start).
- **The Passport for EVM apps on ME.** EVM contracts on ME can't read CosmWasm contracts or the DID module today. Two
  ways to let them read the Passport: ME Network adds a way for EVM contracts to query the DID module and CosmWasm
  (the clean fix), or Credwyn runs a small EVM mirror of the Passport, kept in sync from ME Hub.
- **Bigger loans and more tiers.** 2, 4, 7 and 10 MEC across four tiers are hackathon settings, sized for faucet MEC.
  On mainnet the limits will be higher and there will be more tiers, set from real repayment data and the sim in
  `sim/`, under the safety rules below.
- **Loans in stablecoins.** ME Hub's built-in bridge (the `gravity` module) brings USDT and USDC from BNB Chain and
  TRON onto ME Hub as native tokens (`uusdt`, `uusdc`, 6 decimals), which CosmWasm contracts handle like MEC. The pool
  already records its token; once a bridged stablecoin is live where Credwyn runs, a `uusdt` or `uusdc` pool can lend
  dollars with the same on-chain ME ID check, and borrowers can bridge out to BNB Chain or TRON. A bridged stablecoin
  is only as safe as the bridge, so the README will say which one.
- **Mainnet safety rules:** time at each tier, more loans for the top tiers, a held deposit, exposure caps, a loss
  reserve, defaults counted by the clock and a capped late fee ([plan](#how-credwyn-plans-to-address-it)), then an
  outside audit.
- **Yield on idle MEC:** putting MEC the pool isn't lending into ME fixed deposits, so lenders earn ME's interest as
  well as the fees.
- **Recoveries to the lenders who carried the loss:** give a repaid default only to the shares that existed when it
  defaulted.
- **Links to DeFi on ME:** lender shares as a token that can be traded or used as collateral, outside pools (DAOs,
  community treasuries) funding first loans, and partly secured loans at the top tiers, where the tier sets how much a
  borrower pledges. These are possible links we would build toward, not partnerships today.
- **Pay later in ME apps:** a shop or app runs its own pool on the shared Passport
  ([business model](docs/submission/business-model.md)).

## Team

**Quabnix Labs**

| Member | ME ID | Role |
|---|---|---|
| ph0enix ([@phoenix-2203](https://github.com/phoenix-2203)), team leader | 2611263227231 | Product: the web app, client, simulation, demo stories, keeper, submission |
| Investorquab ([@Investorquab](https://github.com/Investorquab)) | 2508025159339 | Chain: the three contracts, interface, deployments, run records, security reviews |

## Licence

[MIT](LICENSE), © 2026 Quabnix Labs.
