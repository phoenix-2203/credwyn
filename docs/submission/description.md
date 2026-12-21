# Credwyn: project description

_For the HARBOR submission, track "On-chain finance and trading". The summary PDF uploaded with the video is built from
this and the README by `docs/submission/pdf/build.py`._

## One line

A credit record on your ME ID that any ME app can read, built with small MEC loans that grow with each on-time
repayment.

## The problem

On ME Network everyone has a verified identity, but nobody has a credit history. A new ME ID holder can't show that
they repay, so nobody lends to them. And an ME app that needs to trust someone (a marketplace, a savings circle, a
shop selling on credit) has nothing to check.

Off chain, banks and credit unions solve this with credit-builder loans: a small loan whose real purpose is to build a
record of on-time repayment. On most chains that can't work, because a bad record is easy to escape: make a new wallet
and start over. On ME Network it can, because the record can live on the ME ID instead of the wallet.

## Who it's for

- **Borrowers:** anyone with a verified ME ID who wants a credit record. They start at 2 MEC; the point of the first
  loans is the stamp on the Passport, which unlocks larger limits and shows in any app that reads it.
- **ME apps:** anything that needs to know whether someone keeps their word. One query returns an ME ID's tier and
  counts (loans, on time, late, defaults), never amounts. Our partner demo contract does exactly this on chain.
- **Lenders:** MEC holders who fund the pool. They earn the 2% fee on every loan. An unpaid default is written off
  against the pool, and the borrower's ME ID is locked until they repay, in Credwyn and in every app that reads the
  Passport. New borrowers start at 2 MEC, so a stranger can't cost much. How the money flows, and how Credwyn could
  earn: [business model](business-model.md).

## What Credwyn does

- **Borrow small, then more.** Everyone starts at tier 0 (2 MEC). Each on-time repayment of a real loan moves you up
  a tier: 2, 4, 7, then 10 MEC. To count, a loan must be at least half your tier limit and kept for the pool's minimum
  time, so nobody can climb with tiny loans repaid at once. A late repayment keeps your tier. A default locks
  borrowing until you repay it, then you start again at tier 0.
- **The record belongs to your ME ID, not your wallet.** The contracts ask ME Hub which ME ID owns the wallet that is
  borrowing. Loans, tiers and defaults are recorded against that ME ID. A defaulter who moves to a new wallet is
  refused, because the new wallet has no ME ID of its own. One person has one open loan at a time across every Credwyn pool that shares a
  Passport, and an unpaid default blocks them all.
- **Only verified people borrow.** Borrowing needs ME ID KYC level 2. A wallet with no ME ID, or a lower level, is
  turned away with a plain reason.
- **Savings boost.** From tier 1, a borrower who holds an ME Hub fixed deposit that stays locked past the due date
  gets a higher limit: a quarter of the deposit, capped at half the tier limit. ME Hub lets people withdraw deposits early, so we treat the boost
  as a sign of commitment, not as security: it starts only after one on-time repayment, it is capped, and the deposit
  is checked again at repayment. The repayment records whether it was kept, and the app's Passport page shows it.
- **Lenders earn the fee.** Lenders put MEC into a shared pool and get pool shares. Borrowers pay a 2% fee, which goes
  to the pool. Once a loan's grace period ends it can be marked defaulted. Anyone may do it (the Lend page lists
  overdue loans), and Credwyn's keeper, live on the testnet since 18 December, checks every 10 minutes and marks them
  itself. Each lender sees their own earnings: what their share is worth now against what they put in, from their own
  deposit and withdraw transactions.
- **Credit lines for agents.** An ME ID holder can give a bot, script or AI agent wallet a credit line on their own
  record, capped at half their tier limit, and revoke it at any time. The agent borrows and repays on the owner's ME
  ID; a default by the agent locks the owner. Live on the testnet since contracts v1.4.0.
- **Activity, read from the chain.** An Activity page lists every borrow, repayment (on time or late), default,
  deposit and agent line on the pool, with a by-person view and a CSV download, so anyone can audit what happened.
  Team and test wallets are labelled as such.
- **Passport any ME app can read.** The Credwyn Passport is a public contract that stores counts only (loans, on time, late,
  defaults, tier), no amounts and no personal data. To show this working, a second app (a community demo) reads the
  passport on chain and gives members at tier 1 or higher, with no unpaid default,
  a Trusted member badge.

- **Checked before we shipped.** Our own security pass found that three tiny loans could take a new ME ID to the top
  tier, and that a second pool could lower a borrower's tier. Both are fixed in the contracts (v1.3.0) and covered
  by attack tests; the known limits that remain are written up in `docs/contracts.md`.

## What makes Credwyn different

- **A passport, not a score.** Credwyn keeps no hidden score. There are four public tiers (2, 4, 7, 10 MEC), fixed
  rules, and a record of counts anyone can read. A borrower knows exactly what moves them up; a lender knows exactly
  what was checked.
- **A default follows the person.** A default is recorded on the ME ID and blocks borrowing from every wallet until it
  is repaid. A fresh wallet is refused because it has no ME ID. Both cases are in the testnet run record.
- **Climbing takes real loans.** A tier only moves for a loan of at least half the tier limit, held for the pool's
  minimum time, so nobody reaches the top with tiny loans repaid at once.
- **Both sides of the market.** Lenders fund the pool, earn every fee and can withdraw their share at any time.
  Borrowers need no collateral.
- **Built from ME's own parts.** ME ID and its KYC level decide who can borrow, ME fixed deposits can raise a limit,
  loans are in MEC, and another contract on ME Hub already reads the passport to give a badge.

## Try it (experience mode)

- **Guided demo, no wallet needed:** https://demo.credwyn.104-251-218-80.sslip.io/judge/ walks through the whole loop
  with ready-made ME IDs and a clock you can move forward, on a simulated pool in the browser. Every rule it shows is
  the contracts' rule.
- **Live on ME's public testnet (`mechain_400-1`):** https://app.credwyn.104-251-218-80.sslip.io runs the same app
  against the Credwyn contracts on ME Hub. Anyone can open a real passport there without a wallet, for example
  Ada's passport
  (https://app.credwyn.104-251-218-80.sslip.io/passport/?address=me1cjfcrwtm9t0clersckwkd7xsqqjak5tfxs5mev) or, in the
  judge set used for the run records below, the borrower's
  (https://app.credwyn.104-251-218-80.sslip.io/passport/?address=me1ule9a4as636cme7exz4y76m9c927gdxsvt75fc&set=judge). To borrow, connect Keplr or a test wallet whose ME ID is at KYC level 2.
- **Run records:** every story below was played on the public testnet on 10 December 2026 (contracts v1.3.0, after
  our security pass), against the judge set (loans of 1 to 10 minutes, held at least 1 minute to earn a tier step).
  Every step did what the rules say. Each line links to the transaction.

| Story | What happened on chain | Transaction |
|---|---|---|
| Lender | 3 MEC deposited into the pool | [FDD76D00…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/FDD76D00C83B0E55EB54C54CCCE867F314B32467C99B5AA0BBA7CB1BCADA0062) |
| Kyc | A KYC level 1 ME ID is refused (`KycTooLow`) | [FE4E2D1E…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/FE4E2D1EA0FC0805AC5322688F546B154179F2C5CDF8305CF08B4302DAFEA613) |
| Climb | The partner app refuses tier 0 (`PartnerLocked`) | [156A9C25…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/156A9C25F51DA7752CB2A78867767E7F439E1B4E7AFC245F1744385A363B1E6B) |
| Climb | Borrow 1 MEC (half the tier limit) | [74FC9D43…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/74FC9D439F44A8BEB4A5D79506B047F1D4EB7085D9BC575B28F896045FF3D9EC) |
| Climb | A second loan for the same ME ID is refused (`OpenLoanOrDefault`) | [1F6735BD…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/1F6735BDA721A39DE8063C7AE3542D1D5EBABD6049EC621B540292A906D2C3F4) |
| Climb | Held the minimum time, repaid on time: tier 0 → 1 (`tier_credit: true`) | [1C14B429…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/1C14B4298CD7C46CF121B75E26F89CD628F2532EE7E2D7D2A8C224C33F374232) |
| Climb | The partner app reads the passport and lets the member in | [EECBB5BC…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/EECBB5BC6EE3DD4BDF6501BFCE87105641BF27BFF3E72855D285A8789A60A260) |
| Boost | Fixed deposit opened (the kind contracts can read) | [B4DAF020…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/B4DAF0201E58AAD3F8C57AA09FA49A6ACC3EADBD4AB66DF1676D0B3040D296EE) |
| Boost | Boosted loan: 4.25 MEC against a 4 MEC tier limit | [8CEF38EE…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/8CEF38EE5116142F80EE1B0A8A9AB0E81353528AA545235F1F3A77E16AE237E6) |
| Boost | Repaid; the event records the deposit was kept | [10050A2A…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/10050A2A618BCDA82257AB7E4970A07D1E40ABE97412F0BFE9D80A96502BB24B) |
| Default | Borrow 1 MEC | [EF9574A0…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/EF9574A0745C9D3A64363843DF7ACD8E481A785EF2BE2AD1F542E40F2E10714D) |
| Default | Marking a default before the grace period ends is refused (`NotDue`) | [52E98631…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/52E986312E2780D632DB779B3846E54C857A49036E4495977AF7019BECA9F471) |
| Default | Anyone marks the missed loan defaulted | [BA6ADCA6…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/BA6ADCA6414EC7E1132AD8E3847C4A79BBE105737A633A3777C4B033D5EDD463) |
| Default | The same ME ID is refused (`OpenLoanOrDefault`) | [2319FFB6…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/2319FFB69E5AF7A7EE74DC677D41050162AAF96CE856776CE837A6617BE9509C) |
| Default | A brand-new wallet is refused (`NoMeId`) | [8AAF1288…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/8AAF12881FAE9E4C9AFEACB864B64C4DA8E6C806485883A48E5F7FCF1527C8BC) |
| Default | Repaying the default is the way back (tier 0) | [00644ED6…](https://beta-hub-1317.explorer-testnet.me/cosmos/tx/v1beta1/txs/00644ED60B588C839614650FDCC23CF41CE18DDF82F1EFE97CDC59A5D9D3D2A3) |

Full record with every step and the state before and after: `deployments/runs/testnet-judge-20261210T215011Z.md` in the repo; every transaction in it was checked on chain.

Agent credit lines were played the same way on 14 December 2026, after the pools were upgraded in place to v1.4.0:
delegate, agent borrow, repay, revoke, and four refusals with the expected errors (an agent with no line, a loan over
the cap, the owner borrowing while the agent's loan is open, the agent after the revoke). The agent's on-time repayment
moved the owner from tier 2 to 3. Record: `deployments/runs/testnet-judge-20261214T234614Z.md`.

One command re-checks all of it from the chain (code hashes, every run-record transaction, the passports and the
pools' books): `node scripts/seed/judge-check.mjs`.

## Who has used it

Besides the team's wallets and scripted test wallets, 3 testers from a community we're part of used the main pool
between 16 and 18 December 2026, each funded only by the public faucet: 8 loans, 5 repaid (4 on time, 1 late), 2
defaults (one since repaid), 1 loan still open, and 3 lender deposits. They are testers we invited, not users who found Credwyn on their own.
Every action, with its transaction and where each tester's MEC came from, is in `PROOF.md`, written from the chain by
`node scripts/seed/proof.mjs`.

## Limits today, and the plan for real money

Credwyn is a testnet build. Some settings are tuned so testers see a full loan cycle in hours: a tier step needs one
loan held for 1 hour. With those settings one verified person could reach the top tier in about 3 hours and then
default on 10 MEC, once: the default locks their ME ID on every wallet and in every app that reads the Passport. Before
real money we plan, following what consumer lenders already do: a minimum time at each tier, more on-time loans for
the top tiers, a deposit held by the pool for the top tiers, exposure caps, a loss reserve from part of each fee,
defaults counted by the clock, a small late fee with a hard cap, and an outside audit. The README's "Why it works this
way today" section has the details and sources.

## What's next

- **The Passport as ME's reputation layer:** the record ME apps check before they trust someone (marketplaces, savings
  circles, DeFi apps, agent platforms), with a small SDK, a drop-in "check this ME ID" component and an ME Pass entry
  point.
- **Bigger loans and more tiers:** 2, 4, 7 and 10 MEC are hackathon limits sized for testnet MEC; mainnet limits will
  be higher, with more tiers.
- **Loans in stablecoins:** USDT and USDC bridged onto ME Hub by its built-in bridge (`uusdt`, `uusdc`), lent with the
  same on-chain ME ID check, once a bridged stablecoin is live where Credwyn runs.
- **Mainnet safety rules:** the plan above, with the numbers set from the simulation and real repayment data.
- **Recoveries to the lenders who carried the loss:** a repaid default goes only to the shares that existed when it
  defaulted.
- **Yield on idle MEC:** putting the MEC the pool isn't lending into ME fixed deposits, so lenders earn ME's interest
  as well as the fees. This needs a contract change and a check that contracts can open fixed deposits on ME Hub.
- **Links to DeFi on ME:** lender shares as a token, outside pools funding first loans, and partly secured loans at
  the top tiers. Possible links, not partnerships today.

## Built with

- CosmWasm contracts in Rust (cosmwasm-std 1.5) on ME Hub: `credwyn-passport`, `credwyn-pool`,
  `credwyn-partner-demo`.
- The contracts read ME ID and fixed deposits directly from ME Hub with on-chain queries (no oracle, no off-chain
  list of users).
- Next.js web app with CosmJS; Keplr or a browser test wallet.
- A keeper (Node.js, systemd timer) that marks overdue loans every 10 minutes.
- Testnet contracts (`mechain_400-1`, interface 1.4.0): Passport `me1jj0scx400pswhpjes589aujlqagxgcztw04srynmhf0f6zplzn2qvvwwya`,
  pool `me1nv975p8ecxkg283clkkrtks72ur0s0rawy7geq65vlllqkx6sjzskjwdmn`, partner demo
  `me1t5agy2p7x9zkt8jnx7pmg2n9qe8d5c08t4nw2t250krx22ly2wjsulpmuh`; judge set: Passport
  `me1hfsw8l3zksycfnsh0kkngkt5crxtda80dn3yjgk6ez3cctff465qakraa7`, pool
  `me1j5sdk4s6vvz3f8jmnn7jzzrfmlndm4ydh5qtqrwhqyq7wk0jemtq4pzu6v`, partner demo
  `me17gu7l4md9h9jfche703vx6tarfj9am6r0v86xtlajeqs4jsm02qq8szw7t`.

## Team

**Quabnix Labs**

- ph0enix ([@phoenix-2203](https://github.com/phoenix-2203), ME ID 2611263227231): product: the web app, client, demo network, simulation,
  submission.
- Investorquab ([@Investorquab](https://github.com/Investorquab), ME ID 2508025159339): chain: the contracts, interface, deployments, run
  records, security passes.

## Links

- Repo: https://github.com/phoenix-2203/credwyn
- Live app (ME public testnet): https://app.credwyn.104-251-218-80.sslip.io
- Guided demo: https://demo.credwyn.104-251-218-80.sslip.io
- Video: https://youtu.be/We7HFpVy2LE (3:20)
