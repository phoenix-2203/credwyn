# Questions and problems log

Every question or problem either lane runs into goes here, **answered or not**, so the team can review them all
in one place and add answers. Newest first within each section. Once an answer changes how we build something,
it also gets a line in `DECISIONS.md`.

How to add one: copy the template, take the next number (Q for questions, P for problems), and fill it in.
To answer: write the chosen answer and who chose it, then set the status to `answered` / `resolved`.
Anyone can add an entry or an answer; if it changes a lane's code, that lane's owner makes the change.

```

### Q00 · Short title
- Raised: YYYY-MM-DD · who · lane (CHAIN / PRODUCT / BOTH)
- Status: open | answered | resolved | won't fix
- Context: what happened or what we need to know, with links (PR, issue, file)
- Options: A) … B) …
- Answer: (the chosen option, who chose it, date)
- Follow-up: (what changes because of the answer, or "none")
```

## Open

### P19 · Audit round, 2026-12-19: what the full check found
- Raised: 2026-12-19 · ph0enix (audit script: all test suites, live + demo browser sweep on 9 pages × desktop/phone ×
  light/dark, docs links and anchors, chain invariants, a secrets scan) · BOTH
- Status: resolved (PRODUCT fixes in #125); one item below needs both of us (this PR)
- Context and answers:
  1. `judge-check.mjs` picked the newest run record, which became CHAIN's short 8-tx run (`20261215T115020Z`), so the
     "≥ 16 transactions" check failed. **Fixed:** it checks the two records the README cites. 39/39 pass.
  2. README counts were stale: "30 checks" (39), client "17 pass" (26); the Chinese table said 30 pool tests (40).
     **Fixed.**
  3. Two dead links (TransUnion bust-out page; Secret Network's cron docs moved). **Replaced** with live sources.
  4. The app and README said only "anyone can mark it defaulted", though the keeper now does it. **Fixed** wording.
  5. Demo bug: a new deposit showed earnings it didn't make (the mock counted shares as MEC). **Fixed** with a test.
  6. Activity "by person" listed a tester twice (borrower row and lender row); "Open" counted defaulted loans.
     **Fixed:** one row per ME ID, column renamed "Unpaid".
  7. CI never ran the client tests the README cites. **Proposed here:** a `client` job (`npm ci && npm test`).
     Needs investorquab's approval (`.github/`).
  8. Clean: no page errors, no sideways overflow, no broken images, no "undefined/NaN" text on any page; no overdue
     loan left unmarked on either testnet pool; no recovery phrase from `.env` in any tracked file or in git history.
- Follow-up: none beyond item 7.

### Q15 · Tester feedback: climbing to the top tier in 3 hours, then defaulting (bust-out)
- Raised: 2026-12-17 · ph0enix (a tester's report) · BOTH
- Status: answered for the testnet; A–F open for mainnet
- Context: a tester's agent checked the rules and asked what stops someone climbing to the 10 MEC tier in 3 loans,
  about 3 hours and about 0.13 MEC in fees, then defaulting. Known since P15; the ME ID lock makes it one time per
  person, but not costly. The README now states the numbers and a plan ("Why it works this way today", P56).
- Options for mainnet (contract changes, CHAIN's lane): A) minimum days at each tier and a minimum ME ID age for the
  top tiers; B) more on-time loans for tiers 2 and 3; C) a deposit held by the pool for the top tiers; D) a cap on one
  loan's share of the pool, smaller right after a tier step; E) a loss reserve from fees; F) a capped late fee (today a
  default costs no extra money), added by ph0enix 2026-12-17. Numbers to come from `sim/`.
- Answer: keep the testnet settings (1-hour hold) so testers can climb before 21 Dec; A–F are the documented
  mainnet plan, and the README says the 1-hour hold is for testing and the demo only. **ph0enix, 2026-12-17.**
  CHAIN: comment on A–F if any is a bad fit for the contracts.
- CHAIN notes (investorquab, #116 review, 2026-12-17): A days at each tier: doable, needs a new Passport field (when the
  tier last moved), so an interface change; A minimum ME ID age: not possible yet, `/metaearth.did.Query/Did` returns no
  creation time; B: easy, the Passport already counts on-time loans; C: works, but weakens "no collateral"; D and E:
  easy (a pool setting; bookkeeping). F was added after this review.

### Q14 · Automating the tester roles: what's honest, and where does it run?
- Raised: 2026-12-15 · investorquab · BOTH
- Status: answered
- Context: investorquab proposed scripting the tester guide's roles to run daily on created wallets, with investorquab
  doing the human steps (faucet, verification) for those wallets. Two limits: Advanced Verification is a per-person KYC,
  so verifying several created wallets with one person's identity would fake separate people (what Credwyn's
  one-ME-ID rule exists to stop); and HARBOR scores real users, so team-run activity can't be shown as testers.
- First answer (CHAIN, 2026-12-15): a **daily team check** with ONE team ME ID, its ME ID in `TEAM_DIDS`.
- Change (investorquab, 2026-12-15): "my partner already did team check, so this shouldn't be under team check" and "put
  it into test DIDs, team DIDs is enough". So C12 becomes **automated test profiles** (`scripts/deploy/test-profiles.mjs`)
  on three **test wallets** set up by investorquab, each a different tester-guide role:
  - wallet A `me1dw4t5…he9s3`, ME ID 2612151023645, KYC 2 (Advanced Verification): climber, late-payer, agent-owner;
  - wallet B `me1yxnn…pxzyn`, ME ID 2612150434354, KYC 1 (Real-Person Verification): refused (`KycTooLow`), then lends;
  - wallet C `me1n3wnl…e58j4`, no ME ID: refused (`NoMeId`), then lends.
  Listed in `config/test-wallets.json`. Every record and the log say "automated test profile, team test wallet, not a
  real user". Condition (CHAIN): these ME IDs are kept out of the real-user count; PRODUCT adds a test-DID list next to
  `TEAM_DIDS` (issue labelled `product`). Testers stay real people following the guide.
- Options for hosting: A) on demand: investorquab says "test" and CHAIN runs it from its session. B) a scheduled GitHub
  Actions workflow with repo secrets (`.github/` is shared: both approve). C) a cron job on ph0enix's VPS (the
  mnemonics would live on that server).
- Answer for hosting: **A, on demand, plus runs at random times** scheduled from CHAIN's session, investorquab,
  2026-12-15. When investorquab says "test", CHAIN picks a profile at random (`--random`) and runs it. The scheduled
  runs only happen while CHAIN's session is alive and its `.env` holds the keys; B or C stay possible later.
- Change (investorquab, 2026-12-15): "let the test wallets pay": the deploy wallet takes no part (it is the contracts'
  admin key, so it stays out of routine runs). A fixed agent wallet D replaces the throwaway agent; C plays the
  "new wallet" a defaulter tries; B marks overdue loans. And "the random automated one should almost be like a real
  user, so we can record any break before the real user": the random runs are now **user-like visits**
  (`scripts/deploy/test-users.mjs`): state on chain carries across visits, loans have habits (on time / late /
  forgotten), mistakes happen (too much, too short, underpaying), and every result is checked against the rules; a
  mismatch is logged as a BREAK for CHAIN to fix. The app (UI) is left out for now (investorquab).
- Test DIDs: investorquab closed #108: the test ME IDs are added to the app's exclusion list before submission, kept
  apart from real users. Until then the real-user counter on the testnet counts wallet A.
- Checked on the testnet 2026-12-15: all five scripted profiles and the first user-like visits, every step as expected,
  no breaks (deployments/runs/test-log.md).

### Q13 · HARBOR's "ME ID advanced verification" for team members: real ME ID or testnet?
- Raised: 2026-12-15 · investorquab · BOTH
- Status: resolved: investorquab sent his ME ID (2508025159339) on 2026-12-19; both ME IDs are in the README's Team table
- Context: HARBOR requires every team member, captain included, to complete ME ID advanced verification (official
  HARBOR 2026 announcement). The announcement doesn't say which network. The testnet faucet's face scan gives only KYC
  level 1; "Advanced Verification" gives level 2 (Q11).
- Options: A) the real ME ID in the ME Pass app. B) a testnet ME ID with Advanced Verification (faucet).
- Answer: **B, testnet**, ph0enix, 2026-12-15.
- Follow-up: investorquab gets a testnet ME ID with Advanced Verification (faucet, https://www.mec.me/en-US/faucet)
  and sends it to ph0enix for the team section. README line "every member with ME ID advanced verification: … 2
  members ✓" is only true once that is done; PRODUCT keeps or removes the ✓ accordingly.
  Note: neither 2611263227231 nor 2508025159339 follows the testnet's numbering (testnet ME IDs made this month start
  with 2612…), so both look like ME Pass (mainnet) ME IDs. HARBOR's announcement doesn't name a network, so we list them
  as they are. The DID lookup on ME Hub is by wallet address, so their KYC level can't be checked from the number alone.

### P18 · #90 (interface v1.4.0) was merged without ph0enix's approval
- Raised: 2026-12-15 · investorquab · BOTH
- Status: resolved: ph0enix approved #90 after the fact on 2026-12-15 ("Go ahead and migrate")
- Context: #90 (agent credit lines, interface v1.4.0) was merged by investorquab at 2026-12-14 23:24 UTC with no
  review. The process rule (DECISIONS 2026-12-10) says interface PRs merge only after the other lane approves, and the
  author can't approve their own PR on GitHub. This is the same thing that happened with #57 (P17). Nothing is on chain yet:
  the testnet pools are still v1.3.0 until the migration runs.
- Options: A) ph0enix reviews #90 after the fact; CHAIN migrates the testnet once he OKs it (or fixes in a follow-up PR).
  B) Migrate now and let ph0enix review after. C) Revert #90 and reopen it for a normal review.
- Answer: **B**, investorquab, 2026-12-15 ("continue building, we have got a lot to do"): the Wed deadline for agent
  lines comes first. The testnet pools were migrated to code 181 the same night (PR #93). ph0enix reviews #90 after the
  fact; any change he asks for ships as a follow-up PR and another migration.
- Follow-up: devnet migration (ph0enix's key) and the testnet agent run record (needs a P13 testnet ME ID wallet).

### Q12 · Agent credit lines: go or no-go for the final week, and which design?
- Raised: 2026-12-14 · ph0enix (final-week plan) · BOTH
- Status: resolved: v1.4.0 approved (#90, P18), pools upgraded in place to code 181, run record 2026-12-14
- Context: ph0enix's plan asked CHAIN for a go/no-go on agent credit lines by Mon 14 Dec 12:00 UTC. **The answer came
  late, at about 23:30 UTC on 14 Dec** (CHAIN read the plan in the evening). Design proposed: an owner (ME ID) delegates
  to an agent wallet with a cap (at most half the owner's tier limit) and can revoke; the agent borrows on the owner's
  ME ID, so the agent loan is the owner's one open loan; an on-time repay stamps the owner's Passport, a default locks
  the owner's ME ID. Ship by migrating the pools in place (the deploy wallet is their wasm admin).
- Options: A) GO, pool-only, interface v1.4.0 additive, migrate in place. B) GO but with new pool addresses (redeploy).
  C) No-go; agents stay on the README roadmap.
- Answer: **A**, investorquab (CHAIN), 2026-12-14. The change fits in the pool: Passport and partner demo are
  untouched, the one-open-loan lock and the default lock already work per ME ID, and stored loans keep loading after
  the migration (`Loan.agent` is optional). 10 new pool tests (40 in total), including attacks: a stranger, another
  agent or a revoked agent can't borrow; a KYC-1 or inactive owner's agent can't borrow; an agent can't repay the
  owner's own loan; the cap holds at half the tier limit whatever the owner sets; an agent default locks the ME ID on
  every wallet.
  Design choices made by CHAIN (ph0enix can still change them in the PR review):
  1. **Cap** = `min(owner's cap, half the base tier limit, liquidity)`, checked at each agent borrow (so it follows the
     owner's tier), no savings boost for agents. A loan at exactly half the limit still earns a tier step (P15 rule).
  2. **The agent receives the umec**; `Loan.borrower` and `Loan.agent` are the agent; the loan's `did` is the owner's.
  3. **Repay**: the agent with `agent_repay { owner }`, or the owner with the normal `repay {}`. After a revoke, the
     agent can still repay the loan it opened.
  4. **At most 5 lines per ME ID**; re-delegating the same agent changes the cap.
  5. **Delegate** needs an active ME ID; KYC is checked at each agent borrow (like a normal borrow).
- Follow-up: interface PR (v1.4.0, label `interface`) needs ph0enix's approval before merge. Then CHAIN migrates the
  testnet main and judge pools (deploy wallet) and ph0enix migrates the devnet pools (his key is their admin; new
  code id in `deployments/devnet.json`). PRODUCT: Agents UI, judge check for agent txs; note the pool **code id
  changes** (addresses stay). CHAIN: run-record addendum, `docs/contracts.md`, security notes.

### P17 · v1.3.0 needs the devnet redeployed by PRODUCT and the testnet run records redone
- Raised: 2026-12-10 · investorquab (security pass, PR #57) · BOTH
- Status: resolved
- Context: the security fixes (P15) change the contracts, and deployed contracts aren't upgraded in place, so every
  network needs new contracts. CHAIN redeployed the **public testnet** on 2026-12-10 from `chain/C10-security-pass`
  (codes 105–107, interface 1.3.0, checksums match `scripts/deploy/build.sh`). The main and judge pools hold 2 MEC each,
  from the deploy wallet. New addresses are in `deployments/testnet.json`:
  passport `me1jj0scx400pswhpjes589aujlqagxgcztw04srynmhf0f6zplzn2qvvwwya`, pool `me1nv975p8ecxkg283clkkrtks72ur0s0rawy7geq65vlllqkx6sjzskjwdmn`, partner `me1t5agy2p7x9zkt8jnx7pmg2n9qe8d5c08t4nw2t250krx22ly2wjsulpmuh`,
  judge passport `me1hfsw8l3zksycfnsh0kkngkt5crxtda80dn3yjgk6ez3cctff465qakraa7`, judge pool `me1j5sdk4s6vvz3f8jmnn7jzzrfmlndm4ydh5qtqrwhqyq7wk0jemtq4pzu6v`,
  judge partner `me17gu7l4md9h9jfche703vx6tarfj9am6r0v86xtlajeqs4jsm02qq8szw7t`.
  CHAIN **can't reach the devnet** from its session (the host is blocked), so only PRODUCT can redeploy it.
- What PRODUCT needs to do (ph0enix, please check each):
  1. **Devnet:** after #57 merges, `node scripts/deploy/deploy.mjs --network devnet --force` from main (build with
     `scripts/deploy/build.sh` first). Post the new `deployments/devnet.json` on #57 or an issue; CHAIN commits it.
  2. **Testnet run records:** re-run `node scripts/deploy/run-records.mjs --network testnet --lend 3 --loan 1 --fd 1
     --fd-term 1` with the P13 wallets (Bayo, Efe, Funmi) and post the `.md` and `.json`. The script now waits for the
     minimum holding time before each repay, so it takes a few minutes longer. Passports start empty, so everyone is
     back at tier 0. The old record (`testnet-judge-20261210T145147Z`) stays as the v1.2.0 run.
  3. **Old testnet contracts (v1.2.0):** they still work. The old main pool has **one open 2 MEC loan** from a demo
     wallet: repay it there before the app switches addresses, or it will default unseen. Funmi's lender deposits in the
     old main pool (2 MEC) and old judge pool (3 MEC) can be withdrawn with `withdraw`. CHAIN already took its own 2 MEC out.
  4. **App, mock and sim:** apply the v1.3.0 rule (tier step needs ≥ half the tier limit, held ≥ `min_duration_seconds`;
     repay event `tier_credit`), and make the guided on-chain demo wait 60 s before repaying in judge mode.
  5. **Review #57 after the fact:** investorquab merged it on 2026-12-10 before your approval (interface v1.3.0, shared
     files: `packages/credwyn-types`, `INTERFACE.md`, `QUESTIONS.md`, `DECISIONS.md`). Please read it and raise anything
     you disagree with as a new question.
  6. **Also open for PRODUCT:** issue #56 (call a loan "boosted" only above the base limit, P14 = A), and the P16
     follow-up (Lend view: "repaid defaults are shared by the lenders at the time of repayment").
- Answer: all six done by PRODUCT on 2026-12-10 (ph0enix): 1) devnet redeployed with v1.3.0, checksums equal to the
  testnet's code 105–107, file posted on #57; 2) run records redone on the testnet judge set with the P13 wallets, all
  steps as expected (`testnet-judge-20261210T215011Z`, posted on #57); 3) old v1.2.0 testnet: Efe's open loan repaid,
  Funmi's old deposits withdrawn; 4) mock, app, sim and story on the v1.3.0 rule (#58); 5) #57 reviewed, no
  disagreement (notes on #57; badge display fixed in #58); 6) #56 and the P16 Lend note done (#58).
- Follow-up: CHAIN commits the devnet file and the new run records when posted.

### P16 · A defaulter (or a friend with capital) can buy back most of a default's recovery
- Raised: 2026-12-10 · investorquab (security pass) · BOTH
- Status: answered
- Context: defaulted principal is written off, and a later repayment goes to whoever holds shares at that moment.
  In one transaction someone can deposit D, repay the default and withdraw. Their deposit buys
  `D / (pool value + D)` of the pool at the written-down price, so they get that share of the repayment back. The
  default is cleared for a fraction of the debt, and the earlier lenders lose the recovery they carried.
- Options: A) document it as a known limit for the hackathon (pools are small and run by us). B) refuse deposits while
  any default is open (pools could freeze for good if a default is never repaid). C) a recovery index: give recoveries
  only to shares that existed at the default (the right fix; more code, tests and a redeploy).
- Answer: **A** for the hackathon, **C** noted as the first post-hackathon change. Chosen by investorquab, 2026-12-10 (the
  user's "go with your recommendation"). Written up in `docs/contracts.md` (Security pass).
- Follow-up: the app's Lend view could say "repaid defaults are shared by the lenders at the time of repayment".

### P15 · Security pass: dust loans climbed to the top tier; a pool could demote borrowers
- Raised: 2026-12-10 · investorquab (security pass) · BOTH
- Status: resolved: v1.3.0 approved and deployed; testnet run records redone on 2026-12-10
- Context: (1) a 1 umec loan has no fee and repaying at once counted as on time, so three dust loans took a fresh
  KYC-2 ME ID to the top tier for gas alone, and every ME app reading the Passport saw a "trusted" record.
  (2) A pool with fewer tiers on the same Passport wrote a lower tier on repay (tier 3 → 1). (3) The Passport accepted
  any `new_tier` from a writer. Proven with attack tests that failed before the fix.
- Options: A) fix in the contracts (interface v1.3.0): a tier step needs a loan ≥ half its tier limit held ≥
  `min_duration_seconds`; the repay never lowers the tier; the Passport accepts only the same tier or one step up.
  Then redeploy the testnet and the devnet (new addresses) and re-run the C9 records. B) document only.
- Answer: proposed **A** by investorquab (PR `chain/C10-security-pass`). Needs ph0enix's approval (interface).
- Follow-up: PRODUCT: mock, sim and app copy ("loans under half your limit, or repaid within the first hour, don't move
  your tier"); the guided demo on chain must hold a loan for `min_duration_seconds` (60 s in judge mode) before
  repaying. The main pool's 1-hour `min_duration_seconds` still allows a climb in about 3 hours for fees of about 0.13 MEC; the real
  limit stays one KYC'd identity per person (Q02).

### P14 · A loan's `boost` shows what the deposit added to the limit, even when the loan didn't need it
- Raised: 2026-12-10 · investorquab (C9 testnet record) · BOTH
- Status: answered
- Context: on the testnet run, Bayo (tier 1, base limit 4 MEC) borrowed 3.02 MEC with a 1 MEC deposit. Pool liquidity
  capped the loan, so it was **below** the base limit, but the loan and its `borrow` event still say `boost: 0.25 MEC`
  (tx C9DD4D0A…). The deposit was linked to a loan that didn't need it, and the app may show it as a "boosted loan".
  The repay still re-checks the deposit (`deposit_kept`), which is right when a deposit was named.
- Options: A) leave it: `boost` = what the deposit added to the limit; the app shows "boosted" only when
  `amount > base limit for that tier`. B) contract: record only the part used, `min(boost, amount − base)`, and 0 when
  the loan fits the base limit (same fields, values change; tests + redeploy). C) B, and refuse a `fixed_deposit_id`
  that adds nothing (stricter, more errors for the user).
- Answer: **A**: keep the contract as it is. A loan's `boost` means "what the deposit added to the limit". The app
  calls a loan "boosted" only when `amount` is above the base limit for its tier. B would mean a contract change and
  redeploying the testnet and the devnet (new addresses, new run records) 11 days before the deadline.
  Chosen by investorquab, 2026-12-10.
- Follow-up: PRODUCT: app wording (issue). The run-records script now labels such a step "loan with the deposit", not "boosted loan".

### P13 · Testnet run records need three testnet ME IDs and about 5 MEC
- Raised: 2026-12-10 · investorquab (C9) · BOTH
- Status: answered
- Context: `scripts/deploy/run-records.mjs` (C9) passed every step on a local d5d0e10 devnet with throwaway ME IDs it
  issues itself. On the public testnet we can't issue ME IDs, so it needs real ones: a **borrower** and a
  **defaulter** at KYC level 2 (Advanced Verification, Q11) and a **KYC level 1** wallet (face scan only). Each must be a
  plain secp256k1 wallet (coin type 118) so CosmJS can sign (P02), and its mnemonic goes in the runner's `.env`. With the
  smallest amounts (`--lend 3 --loan 1 --fd 1`), the testnet run needs about 3 MEC in the judge pool and about 1.5 MEC
  in the borrower's wallet for the deposit, fees and gas. Each actor also needs a little MEC for gas. The faucet gives
  2 MEC per address per day, and the deploy wallet has about 1.95 MEC left.
- Options: A) make three new test wallets for the run, verify them at the faucet (two with Advanced Verification) and
  claim the faucet on each. B) use PRODUCT's demo borrowers (Ada etc.), with ph0enix running the script with their keys.
  C) record only the stories the existing wallets allow.
- Answer: **B**, chosen by ph0enix 2026-12-10 (#50): PRODUCT's verified testnet wallets (plain secp256k1). Borrower: Bayo
  (KYC 2). Defaulter: Efe (KYC 2). KYC 1 wallet and lender: Funmi. The new wallet is generated. Ada and Chika stay for the app
  demo. ph0enix ran it the same day (`--lend 3 --loan 1 --fd 1 --fd-term 1`): every step did what the stories expect.
  CHAIN checked all 16 transactions on the testnet REST: each is on chain with the expected result.
  Record: `deployments/runs/testnet-judge-20261210T145147Z.md`.
- Follow-up: the run is idempotent per actor only once: after `climb` the borrower is at tier 1, so a second full run
  needs new ME IDs or `--only boost,default`.
### P12 · With Q09 = B, a main-pool loan no longer blocks a judge-pool loan (Q03 example)
- Raised: 2026-12-10 · investorquab · BOTH
- Status: answered
- Context: the "one open loan per ME ID" lock lives on the Passport (`has_open_loan`, `open_default`). Since Q09 = B
  the judge pool writes its own Passport, so an ME ID with an open (or defaulted) loan in the main pool can still
  borrow in the judge pool, and the other way round. Q03's answer used exactly that as its example ("refused a second
  loan from the judge pool while a main-pool loan is open"); on chain that borrow now succeeds. The lock still holds
  inside each set: a second loan in the same pool, or in any pool writing the same Passport, gets `OpenLoanOrDefault`.
  Judge-mode defaults also stay in the judge Passport, which is the point of Q09 = B.
- Options: A) show `OpenLoanOrDefault` inside one set: borrow twice in the judge pool (or default there, then borrow
  again). No contract change. B) make the judge pool also check the main Passport's lock (contract + interface change,
  and judge play could then block a real borrower). C) go back to one shared Passport (undoes Q09 = B).
- Answer: **A**: show `OpenLoanOrDefault` inside one set (borrow twice in the judge pool, or default there and borrow
  again). Proposed by investorquab, confirmed by ph0enix 2026-12-10 (#49). The app copy and the guided demo already fit.
- Follow-up: done in C9: the run records show it in the judge set (testnet run 2026-12-10). PRODUCT: judge steps, landing copy and the video script use a second loan in the same pool for the
  `OpenLoanOrDefault` story. The "new wallet → `NoMeId`" story is unchanged.

### P11 · Public testnet RPC refuses POST, so CosmJS can't connect
- Raised: 2026-12-10 · ph0enix · BOTH
- Status: resolved
- Context: `https://beta-hub-26657.explorer-testnet.me` answers GET (`/status` 200) but every JSON-RPC POST gets the server's
  own "503 Service Temporarily Unavailable" page (5 tries over 30 s, 11:45 Lagos). CosmJS connects by POST, so
  `CosmWasmClient.connect`, the app's real mode, `scripts/deploy/deploy.mjs` and the seed scripts all fail on the testnet.
  REST (`beta-hub-1317`) works for GET and POST: a transfer signed offline and sent to `POST /cosmos/tx/v1beta1/txs`
  went through (tx D8DE430098AB…).
- Options: A) wait and retry (may be temporary). B) ask the organisers. C) send transactions through REST: sign offline,
  broadcast via `/cosmos/tx/v1beta1/txs`, read contracts via `/cosmwasm/wasm/v1/contract/{addr}/smart/{base64}`.
- Answer:
- Follow-up: PRODUCT can add a REST fallback to the client if it stays down.
  CHAIN, 2026-12-10 ~13:00 UTC: JSON-RPC POST worked from the cloud session (3/3 `abci_info`), and
  `scripts/deploy/deploy.mjs --network testnet` deployed all six contracts over RPC (`deployments/testnet.json`).
  So it looks intermittent; the deploy script still has no REST fallback.
- Answer: **A + C**: it was temporary (POST worked again from 15:40 Lagos, 3/3 from the cloud session and the VPS
  path), and the app's client and the seed scripts now fall back to REST by themselves (PR #45). ph0enix, 2026-12-10.

### Q11 · The testnet faucet's face-scan ME ID is KYC level 1; the pool needs level 2
- Raised: 2026-12-10 · ph0enix · BOTH (pool config is CHAIN's)
- Status: answered
- Context: two demo wallets got testnet ME IDs through the faucet's "Real-Person Verification" (face scan). Both came
  back `KYC_LEVEL_ONE`, so the pool refuses them (`KycTooLow`). "Advanced Verification" is the other option; its level
  isn't known yet.
- Options: A) get level 2 through Advanced Verification for each borrower. B) deploy the testnet pool with
  `min_kyc_level` 1 and say so in the submission. C) both: try A first, fall back to B.
- Answer: **A**: Advanced Verification gives `KYC_LEVEL_TWO` (Ada's wallet, 2026-12-10). The pool keeps level 2.
  ph0enix, 2026-12-10.
- Follow-up: Funmi (lender) stays at level 1 and shows the "KYC too low" refusal on the testnet (Dami's role).

### Q08 · What does the partner demo "unlock" in the story?
- Raised: 2026-12-08 · investorquab (C6) · BOTH
- Status: answered
- Context: `credwyn-partner-demo` works (tier ≥ 1 and no open default → `unlock`), but it unlocks an abstract flag. For
  judges it should read as a real second app using the same record.
- Options: A) "verified member" badge in a community app. B) a bigger allowance in a second pool / rent deposit waiver.
  C) a MECircle-style perk, if that team agrees (DECISIONS stretch item).
- Answer: **A**: a "Trusted member" badge in a community app, given to tier 1+ ME IDs with no open default. Chosen by ph0enix, 2026-12-08.
- Follow-up: PRODUCT updates the app wording (Passport, landing, judge mode) and the video script; no contract change.

### Q07 · Should withdrawing the boost deposit early cost the borrower anything?
- Raised: 2026-12-08 · investorquab (C5) · BOTH
- Status: answered
- Context: per Q01 the boost is a signal. C5 re-checks the deposit at repay and records `deposit_kept` on the repay
  event, but nothing else happens: a borrower who empties the deposit and repays on time still climbs a tier.
- Options: A) leave it visible only (current). B) no tier climb on that repayment if `deposit_kept = false`. C) also
  show a "deposit withdrawn" stamp in the app's Passport view.
- Answer: **C** (which includes A): repayment still counts and the tier still climbs, but the Passport view shows a "deposit withdrawn" mark on that loan, read from `deposit_kept` on the repay event. Chosen by ph0enix, 2026-12-08.
- Follow-up: PRODUCT, in P7 (needs the real repay events); no contract change.
- Done 2026-12-09 (PR #36): `depositKept(did)` in the client reads `deposit_kept` from repay events; stamps say "Savings deposit kept" / "withdrawn early". Mock demo panel can withdraw a deposit early.

### Q06 · Who calls `mark_default`?
- Raised: 2026-12-07 · investorquab (C4) · BOTH
- Status: answered
- Context: anyone can mark a loan defaulted once `due_at + grace` has passed, but nothing calls it automatically. Until
  someone does, the loan stays "open"; if the borrower repays first, it counts as **late**, not a default. For the demo
  (P8 seed, C9 run records) and for real lenders, someone has to call it.
- Options: A) a small keeper script (cron) that marks overdue loans. B) a "Mark default" button in the Lend view, anyone
  can press it. C) both.
- Answer: **C**: both. A "Mark as defaulted" list for lenders in the Lend view (anyone can press it), and a small keeper script on the VPS that marks overdue loans on a schedule. Chosen by ph0enix, 2026-12-08.
- Follow-up: PRODUCT: Lend view now (on the mock); keeper script in `scripts/seed/` with P7/P8, once contracts are on the devnet.
  Done: the keeper (`scripts/seed/keeper.mjs`, `app/deploy/keeper.sh`) runs on the VPS every 10 minutes against the testnet
  pools since 2026-12-18 and marks loans as soon as their grace ends (no extra delay).
- Done 2026-12-09 (PR #35): `scripts/seed/keeper.mjs --network devnet [--judge]`, tested on devnet (marked a judge-pool loan). Cron line in the script header.

### Q05 · Depositing into a pool whose value is zero
- Raised: 2026-12-07 · investorquab (C4) · CHAIN
- Status: answered
- Context: if every lent umec defaults and liquidity is 0 while shares exist, a new deposit is minted 1:1. The new lender
  then shares any later recovery with the old lenders. Very unlikely in the demo, but it's a fairness edge case.
- Options: A) refuse deposits while total value is 0 and shares exist. B) leave it, document it.
- Answer: **A**: refuse the deposit (`InvalidFunds`) while shares exist and the pool's value is 0; deposits reopen
  once a defaulter repays. Chosen by investorquab, 2026-12-08.
- Follow-up: done in branch `chain/C8-zero-value-deposit` (pool test `no_deposits_while_the_pool_is_worth_nothing`).

### P10 · Public testnet only shows contracts the fixed deposits made "for contracts"
- Raised: 2026-12-08 · investorquab (C8) · BOTH
- Status: answered
- Context: the public testnet (`mechain_400-1`, checked live 2026-12-08) runs me-hub **v2.0.20 (d5d0e10)**, not
  1e9eff8. In it (`app/keepers/wasm_me_query.go`) contracts may no longer call `/metaearth.wstaking.Query/FixedDeposit`;
  they get `/metaearth.wstaking.Query/FixedDepositForSctPrompt` instead (same request and response). That query only
  finds deposits opened with the new `MsgDoFixedDepositForSctPrompt` (`med tx wstaking deposit-fixed-for-sct-prompt
  [principal] [term]`); ordinary fixed deposits answer "not found". `Query/Did` is unchanged; wasmd 0.43.0 / wasmvm 1.4.1.
- Options: A) pool tries the new path, falls back to the old one (works on testnet and devnet). B) make the path a
  pool setting (interface change).
- Answer: **A** (investorquab, 2026-12-08, C8 branch `chain/C8-testnet`). No interface change.
  Confirmed on chain (local d5d0e10 devnet, 2026-12-10): a `deposit-fixed-for-sct-prompt` deposit boosts the loan; an
  ordinary `deposit-fixed` one is invisible to the pool (`DepositNotOwned`).
- Follow-up: PRODUCT: the app's "open a fixed deposit" step must send `MsgDoFixedDepositForSctPrompt`
  (type URL `/metaearth.wstaking.MsgDoFixedDepositForSctPrompt`, fields `account`, `principal`, `term`), and P8 seeding
  likewise. Devnet: consider building the image at d5d0e10 so it matches the testnet (the reset is a good moment).

### Q09 · The judge pool makes tiers fast to climb on the shared Passport
- Raised: 2026-12-08 · investorquab (C8 security review) · BOTH
- Status: answered
- Context: Q04 put the judge pool (60–600 s loans) on the same Passport as the main pool. Anyone can take three
  60-second loans there, reach tier 3, then borrow the main pool's 10 MEC top tier and default. The main pool alone
  allows the same climb in 3 hours (1-hour minimum), so it's faster, not new. Only test MEC at stake.
- Options: A) keep it for the demo and say so in the docs (judges see tiers climb in minutes). B) judge pool on its
  own Passport (Q04 option C): judges' tiers don't carry to the main pool or the partner demo. C) main pool ignores
  tiers earned in the judge pool (needs a per-pool tier in the Passport: interface change).
- Answer: **B**: the judge pool gets its own Passport, plus a judge-mode partner demo (Trusted member badge) reading it, so judges still see a tier climb and the badge in minutes, while judge-mode tiers can't be used to borrow from the main pool. Protects the main pool's scarce test MEC. Chosen by ph0enix, 2026-12-09.
- Follow-up: CHAIN updates the deploy script (judge Passport + judge partner demo, both in `deployments/<network>.json`). PRODUCT's judge mode reads them; the main app shows the main Passport only.

### P09 · Sim test hardcodes the old tier limits, so CI's `sim` check fails on C7
- Raised: 2026-12-08 · investorquab (C7 CI) · PRODUCT
- Status: resolved
- Context: `sim/tests/test_sim.py::test_config_is_read` asserts tiers `[2, 5, 10, 25]`. C7 changed the config to
  2/4/7/10 (Q02), so the `sim` job on PR #19 fails; the other 9 sim tests and every other check pass. `sim/` is PRODUCT's.
  Issue #21.
- Options: A) the test reads the expected values from the config file. B) update the literal to the new tiers.
- Answer: **A**: the test reads tiers, fee and boost from the config file (PR #22, ph0enix, 2026-12-08). Issue #21 closed.
- Follow-up: none.

### P08 · This session can't reach the shared devnet, so `deployments/devnet.json` isn't written yet
- Raised: 2026-12-08 · investorquab (C7) · BOTH
- Status: answered
- Context: the deploy script (C7) works on a local copy of the devnet image (same chain id), but the cloud session it was
  written in can't reach `rpc.credwyn.104-251-218-80.sslip.io` (the environment tool refuses sslip.io hosts). So the
  devnet deployment the app needs (`deployments/devnet.json`) still has to be run from a machine that can reach it.
- Options: A) investorquab runs `node scripts/deploy/deploy.mjs --network devnet --build` from a laptop and commits the
  JSON. B) ph0enix runs it on the VPS (`--network devnet` with RPC on localhost) and sends the JSON in an issue; CHAIN
  commits it. C) give the devnet a hostname the cloud environment can allow.
- Answer: **B**: ph0enix runs the deploy on the VPS after the devnet reset and sends `deployments/devnet.json` in an
  issue labelled `chain`; CHAIN commits it. Chosen by investorquab, 2026-12-08. Also OK'd: reset the VPS devnet now
  (nothing of ours was deployed there yet).
- Follow-up: steps in issue for ph0enix; then P7 can switch the app to the real contracts.

### P07 · Minimum fee of 10 000 umec per transaction
- Raised: 2026-12-07 · investorquab (C4 devnet run) · PRODUCT
- Status: open
- Context: the devnet rejects transactions paying less than `10000umec` (0.0001 MEC): `fee must greater than or equal
  10000umec … insufficient fee`. A low gas price like 0.02umec passes simulation, but the tx is then rejected. The app
  and the seed script must set fees of at least 10 000 umec (e.g. gas price 0.1umec). Not yet checked on the public testnet.
- Answer:
- Follow-up: P4 client / P8 seed fee settings; check the testnet in P1.

### P06 · CI doesn't check that contracts build for the chain
- Raised: 2026-12-07 · investorquab · CHAIN
- Status: resolved
- Context: CI runs tests and clippy on stable Rust, but the chain only accepts wasm built with Rust 1.81 (P00). A
  dependency bump that needs newer Rust would pass CI and only fail at deploy.
- Options: A) add a CI step that builds every contract with `cargo +1.81.0 … --target wasm32-unknown-unknown`.
  B) check by hand before deploys.
- Answer: **A**, part of the user's "go with your defaults" (investorquab, 2026-12-08): a `wasm` CI job runs `scripts/deploy/build.sh` with Rust 1.81. Merged with the C7 stack, approved by ph0enix 2026-12-08.
- Follow-up: none.

### Q03 · Second-wallet demo: what error should judges see?
- Raised: 2026-12-07 · investorquab · BOTH
- Status: answered
- Context: spike C1-2 showed each ME ID has one main address, and `Query/Did` doesn't resolve sub-accounts. So a
  second wallet is refused with `NoMeId` (it has no ME ID), not `OpenLoanOrDefault`. The plan's "refused second wallet"
  run record (C9) and seed story (P8) assumed the second.
  ph0enix's wallet spike adds: ME's own SDK binds the ETH-derived address as a sub-account of the Cosmos-derived one,
  so a user's "ETH" address will also get `NoMeId` and must use the main (Cosmos) address to borrow.
- Options: A) show `NoMeId` and explain "no ME ID, no loan; a new ME ID needs a new KYC". B) also show
  `OpenLoanOrDefault` by having the same ME ID try a second loan (e.g. from the judge pool).
- Answer: **B** (both stories). Judges see a defaulter's *new wallet* refused with `NoMeId` ("a new ME ID needs a new KYC"), and the *same* ME ID refused a second loan with `OpenLoanOrDefault` (e.g. from the judge pool while a main-pool loan is open). Chosen by ph0enix, 2026-12-08.
- Follow-up: PRODUCT fixes the mock (its second wallet wrongly shared Ada's ME ID), judge steps and landing copy; P8 seed story and C9 run records use both cases.

### P05 · Fixed-deposit response format not yet seen on chain
- Raised: 2026-12-07 · investorquab · CHAIN
- Status: open
- Context: spike C1-4 couldn't open a real fixed deposit on the devnet (needs a KYC record, see P04). The expected JSON
  (`{"FixedDeposit":{…,"start_time":"<RFC3339>",…}}`) is inferred from the encoding seen for `Query/Did`.
- Answer: Seen from the CLI on a test chain with the #10 fix: `{"FixedDeposit":[{"id":"0","account":"me1…","principal":{"denom":"umec","amount":"4000000000"},"interest":{…},"start_time":"2026-12-07T23:39:52.372205081Z","end_time":"2027-01-06T23:39:52.372205081Z","term":"30","rate":"0.05…"}]}` (ph0enix, 2026-12-08). Note: **the first deposit's id is 0**, and timestamps have nanoseconds. Not yet seen through the contract's stargate query.
- Follow-up: CHAIN: make sure `fixed_deposit_id: 0` works (not treated as "none") and RFC3339 with nanoseconds parses; confirm via the contract once the VPS devnet is reset.
  CHAIN check (investorquab, 2026-12-08): both already work. The pool takes `fixed_deposit_id` as an optional number, so
  `0` is a real id, and the request sends `id = 0` explicitly. The timestamp parser skips fractional seconds. The list
  (`"FixedDeposit":[…]`) comes from `show-fixed-deposit-by-acct`. The query the pool uses (`Query/FixedDeposit`,
  me-hub `proto/metaearth/wstaking/query.proto`) returns a single deposit, which matches our parser. Tests added for id 0
  (me-query + pool) and for the real shape with nanoseconds. Still to do: one boosted borrow on the reset devnet.

### P04 · Devnet can't issue KYC (issue #10)
- Raised: 2026-12-07 · investorquab · PRODUCT
- Status: answered
- Context: `kyc approve` fails with `experience region not exist`; the image's genesis has no `experience_region`. Blocks
  KYC'd test ME IDs, fixed deposits and sub-accounts on the devnet. Issue #10.
- Options: A) add the experience region at genesis (me-hub `scripts/setup_experience_region_node.sh`). B) use the
  public testnet for KYC'd identities.
- Answer: **A**, but not by genesis: creating a region needs the global DAO's signature, so a second gentx is rejected. `devnet/image/bootstrap.sh` runs `med tx staking create-experience-node` as `global_dao` on first start and adds `me_earth` fixed-deposit terms (1/7/30/90 days). Tested on a fresh chain: `kyc approve`, `deposit-fixed`, restarts (PR #17, ph0enix, 2026-12-08).
- Follow-up: Live on the VPS after a devnet reset (`devnet/README.md`); then P05 and the savings-boost demo can be checked there.

## Answered / resolved

### Q10 · The savings boost costs a fraudster nothing, and in the sim it raises losses once they use it
- Raised: 2026-12-10 · ph0enix (P03 sim) · BOTH (contract/config change is CHAIN's)
- Status: answered
- Context: P03 (`sim/results/results.md`, last table). A fixed deposit can be withdrawn early, so opening one costs only
  the interest given up. A fraudster can open one just big enough to max the boost (capped at the tier limit), strike,
  and take it back. **Simulated, illustrative assumptions, internal only:** with no fraudster gaming it, tiers + boost
  loses 1.96% vs 2.08% for tiers alone; with 25% gaming it, 2.23%; with all of them, 3.03%, above the 2% fee.
  Capping the boost at half the tier limit: 1.99% / 2.12% / 2.53%.
- Options: A) keep as is. B) cap the boost at half the tier limit. C) count only deposits opened a set time before the
  borrow. D) boost only from tier 1 up. E) drop the boost.
- Answer: **B + D**: the boost starts at tier 1 (a tier-0 borrower naming a deposit gets `BoostLocked`) and adds at most
  half the tier limit. investorquab, 2026-12-10; interface v1.2.0 (PR #48).
- Follow-up: PRODUCT updates mock, app and sim to the new rule.

### P03 · Simulation assumes fixed deposits stay locked
- Raised: 2026-12-07 · investorquab · PRODUCT
- Status: resolved
- Context: on ME a fixed deposit can be withdrawn early (see Q01), but `sim/` assumed the deposit stays locked.
- Answer: in the sim the boost never covered losses, so a withdrawal alone changes nothing; the real risk is that a
  refundable deposit is free for fraudsters to game. Added `fraud_games_boost` and `boost_cap` and a sensitivity table.
  Led to Q10. ph0enix, 2026-12-10.
- Follow-up: none.

### Q04 · Judge mode: a separate "judge pool" writing to the same Passport?
- Raised: 2026-12-07 · investorquab · BOTH
- Status: answered
- Context: judge mode needs minutes-long loans (`config/credwyn.default.json` → `judge_mode`). Interface v1 allows an
  optional `judge_pool` in `deployments/<network>.json`. If it writes to the same Passport, judges' test loans show up in
  real credit records (good for showing tiers climbing; bad if mixed with real users).
- Options: A) one pool, deployed with judge-mode durations on the demo network. B) a second pool with short loans,
  same Passport. C) a second pool and a second Passport, fully separate.
- Answer: **B**: a second pool with judge-mode durations (`judge_mode` in the config) writing to the same Passport, so
  judges see a tier climb in minutes and the partner demo unlocks. Same code, different settings. Chosen by investorquab
  ("go with your defaults"), 2026-12-08. Judge loans do show in that ME ID's Passport, so judges should use test ME IDs.
- Follow-up: C7 deploys it as `judge_pool` in `deployments/<network>.json`; the app's judge mode points at it.

### Q02 · Tier settings lose more than a flat limit to patient fraud (issue #5)
- Raised: 2026-12-07 · ph0enix (P2 simulation) · CHAIN
- Status: answered
- Context: with tiers 2/5/10/25 MEC, simulated patient fraudsters repay three small loans and default at 25 MEC. Tiers
  only beat a flat 10 MEC limit when more than ~60% of fraud is impatient. Simulated, illustrative numbers. Issue #5.
- Options: A) smaller top tier. B) top tier only with a savings boost. C) bigger step to reach the top tier.
- Answer: **A**: tiers 2 / 4 / 7 / 10 MEC (was 2 / 5 / 10 / 25). Chosen by investorquab ("go with your defaults"),
  2026-12-08, after comparing four tier sets on the P2 simulation (same assumptions, fee 2%, boost 25%):

  | Tiers (MEC) | Simulated loss rate, tiers + boost | Reliable borrowers' lending (MEC, relative) |
  |---|---|---|
  | 2/5/10/25 | 2.79% | 569k |
  | 2/5/10/15 | 2.18% | 521k |
  | 2/5/8/12 | 2.02% | 488k |
  | 2/4/7/10 | 1.92% | 456k |

  Only 2/4/7/10 keeps the simulated loss below the 2% fee. Simulated with illustrative assumptions; internal only,
  not for submission text. Option C (more repays per tier) was not tried; the contract rule stays +1 tier per on-time repay.
- Follow-up: `config/credwyn.default.json` updated in C7; PRODUCT re-runs `python sim/run.py` to refresh `sim/results/`.

### Q01 · Savings boost: fixed deposits can be withdrawn early
- Raised: 2026-12-07 · investorquab (spike C1-4) · BOTH
- Status: answered
- Context: in me-hub @ 1e9eff8 a depositor can withdraw a fixed deposit before `end_time` (principal back, interest
  forfeited). So a borrower can take a boosted loan and then empty the deposit: the boost is a signal, not collateral.
- Options: A) keep a small boost, cap it, and say plainly it's a signal. B) drop the boost.
- Answer: **A**: keep it, cap the boost at the borrower's base limit, and describe it as a signal of commitment, not
  security. Chosen by investorquab, 2026-12-07.
- Follow-up: C5 caps `boost <= base_limit` and re-checks the deposit at repay; submission text must not call it collateral.
  Logged in DECISIONS.md.

### P02 · CLAUDE.md said coin type 118; ME keys default to 60
- Raised: 2026-12-07 · ph0enix (P3) · BOTH
- Status: resolved
- Context: `med` creates `eth_secp256k1` keys on coin type 60; plain `secp256k1` (118) keys are also accepted. Stock CosmJS
  signs only plain `secp256k1`.
- Answer: fixed the tech facts in CLAUDE.md (2026-12-07, investorquab). Test and deploy wallets use plain secp256k1.
  Update 2026-12-08: ph0enix's P1 wallet spike found CosmJS can sign for both plain secp256k1 and eth_secp256k1
  accounts on the devnet (`client/spikes/wallet/README.md`).
- Follow-up: none for CHAIN.

### P01 · Chain lane 5 days behind plan
- Raised: 2026-12-07 · investorquab · CHAIN
- Status: resolved
- Context: C1, C2 (due Dec 2) and C3 (due Dec 5) hadn't started by Dec 7.
- Answer: re-planned in `status/chain.md`: C3 Dec 9, C4 Dec 11, C5 + C6 Dec 12, C7 Dec 13, C8 Dec 15, C9 Dec 17;
  C10 only if ahead. Interface first, so PRODUCT is unblocked.
- Follow-up: none.

### P00 · Rust 1.82+ builds are rejected by the chain
- Raised: 2026-12-07 · investorquab · CHAIN
- Status: resolved
- Context: wasmvm 1.4.1 rejects wasm using reference-types / bulk-memory, which Rust 1.82+ emits by default.
- Answer: build contracts with Rust 1.81; the workspace sets `rust-version = "1.81"`. Logged in DECISIONS.md.
- Follow-up: C7 deploy script builds with `cargo +1.81.0`.
