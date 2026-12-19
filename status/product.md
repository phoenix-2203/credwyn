# Status — PRODUCT lane (owner: ph0enix)
_Last updated: 2026-12-19_

## Done
- Plan + starter pack committed
- P2 simulation: `sim/` model, 10 tests, `python run.py` writes `sim/results/` (table, CSV, sensitivity, chart)
- Repo created (phoenix-2203/credwyn); CI fixed (hashFiles was in job-level `if`, so no workflow ran)
- P3 devnet live: https://rpc.credwyn.104-251-218-80.sslip.io (merged, PR #3)
- P1 spike 3 (wallet signing): CosmJS signs for both plain secp256k1 and eth_secp256k1 accounts on the
  devnet; results in `client/spikes/wallet/README.md`
- P4 (mock half, merged PR #11): `client/` built from interface v1 schema (PR #8's branch) with ts-codegen;
  `CredwynClient`, `MockClient` following INTERFACE.md v1, 11 tests
- P5 (merged): `app/` Next.js app on the mock: Passport, Borrow, Lend, wallet switcher, demo clock
- P6 (mock part): landing page and `/judge` guided steps + public passport table
- Mock caps the boost at the base limit, matching C5 / interface v1.1 (PR #18)

- Partner stack (#8 → #19, interface v1.1 + all contracts + deploy scripts) approved and merged
- Mock, landing page and sim follow the merged config (tiers 2/4/7/10, 1-hour minimum loan, capped boost)
- Issue #21 fixed (sim test reads the config)
- QUESTIONS.md answered (ph0enix): Q03 both stories, Q06 button + keeper, Q07 passport mark, Q08 Trusted member badge
- Q03/Q06/Q08 done in the app on the mock: Efe's new wallet (no ME ID) refused, overdue list in Lend, badge wording

- Devnet reset onto me-hub d5d0e10 (matches the testnet); KYC + both deposit kinds tested
- Devnet deploy done from this session (P08); `deployments/devnet.json` handed to CHAIN to commit (#28)
- P7: `RealClient` + app real mode (Keplr / test wallet), tested in the browser on the devnet
- P8 started: `scripts/seed/seed.mjs wallet` (funded, KYC'd test borrower with an SCT-prompt deposit)
- P05 answered on chain: fixed deposit id 0 works as a boost; nanosecond timestamps parse

- P8 (PR #35): `seed.mjs story` seeds 7 demo people on devnet (Ada tier 2, Funmi lender, Bayo new, Chika and Efe
  borrowed for late/default, Efe2 no ME ID, Dami KYC 1); one step per run
- Q06 keeper (PR #35): `scripts/seed/keeper.mjs`, tested on devnet
- Q07 (PR #36): passport stamps show whether the savings deposit was kept, real + mock
- P10 drafts (PR #37): description, how Credwyn uses ME, video script

- Review of the whole lane (PR #40): 17 fixes (network-fee reserve on the real chain, judge-pool loan lengths,
  unusable deposits, exact "withdraw all", plain chain errors, mock matches the contracts), browser-tested
- App online (PR #39): `app/deploy/setup.sh` serves app.credwyn.<domain> (real mode) and demo.credwyn.<domain> (mock)
  from the VPS Caddy
- Redesign (PR #41): indigo passport, ink-stamped ledger and limit line; landing with a working "how does Ada's next
  loan end?" demo, live pool figures, comparison and FAQ; every screen restyled; AA contrast, 360 px, flow tests
- P03 (PR #52): sim models fraudsters gaming the withdrawable boost → Q10, answered by CHAIN (boost from tier 1,
  half cap, v1.2.0)
- v1.2.0 on the product side (PR #53): `BoostLocked`, mock/app/sim/story follow the new boost rule
- REST fallback (PR #45, P11): client and seed scripts work when the RPC refuses POST
- Testnet: demo wallets verified (Advanced Verification = KYC 2, Q11), funded; testnet story script (PRs #43, #44, #47)
- Devnet redeployed with v1.2.0 (devnet.json on #28); devnet story re-seeded
- **C9 run records on the public testnet** (P13 = B, our wallets): all steps as expected; posted on #50
- Passport lookup (PR #54): any passport read-only via `?address=`, judge set via `&set=judge`
- Testnet main-pool story started: Funmi lent 2, Ada tier 2 (boosted), Chika and Efe have loans open
- Drafts (PR #37) updated: testnet addresses, linked run-record transactions, lookup links, ME Hub notes
- v1.3.0 (P17, all six steps): devnet redeployed (checksums = testnet), testnet run records redone (all as expected),
  old v1.2.0 testnet loan repaid and deposits withdrawn, product side in #58 (mock, ledger, Borrow timing, landing,
  sim, story, #56 wording, P16 Lend note, badge shown as not eligible after a default), #57 reviewed
- Drafts (PR #37) on v1.3.0: new run-record table, addresses, tier rule, security pass; video script shows the hold

- 11–13 Dec: brand kit and logo (#64); UI to fit HARBOR, premium light/dark themes, live hero passport (#65–#67,
  #70, #71); judge check, 30/30 from the chain in ~10 s (#72); Get started page with calendar reminders (#73); story
  rewrite and business model (#74); real-user counter (#75); Chinese README and description (#76); README in the
  Arra/Imprest structure, Quabnix Labs team, badges, MIT licence (#69, #77, #78); name ph0enix everywhere in our
  files (#79). Efe repaid her testnet default (lender value +3.51%).
- P35 (14 Dec): Borrow can open a savings deposit of the kind the pool reads on the testnet, and marks older-kind
  deposits instead of offering them (issue #30). Tested on the testnet over RPC and REST (Chika, deposits 28 and 29,
  0.05 MEC for 1 day each) and in the browser on the mock.

- P36–P43 (14 Dec, evening): new UI. "Open ledger" type and live block line (P36); hero motion (P37); 3D
  passport booklet that opens and is stamped with Ada's real repayments, plus a live ME Hub block ribbon (P38); the
  booklet on the Passport page and a stamping moment after each repayment (P39); editorial look across the site:
  Fraunces, security-paper green, guilloche, numbered sections, live strip, proof band (P40); "Try it" rebuilt (P41);
  README (EN and 中文) with the hero GIF, a write-up and ten new screens (P42); brand kit redone: covers, thumbnail,
  social card, booklet, product shots (P43). Client: `head()` for the latest block.

- 15 Dec (night): approved #90 (interface v1.4.0, agent credit lines) after the fact; README fixes from CHAIN's
  review (#92 → #94: wasm admin trust assumption, checksums link, 56 tests); client and app for agent lines
  (P45, #96, #97: owner panel on Passport, agent panel on Borrow, ledger marks, demo agent wallet, two judge steps);
  judge check now reads the published sha256s from docs/contracts.md (30/30 after the migration to code 181).
  At CHAIN's request: ran the testnet agent run record (Bayo as owner, 10/10 as expected) and migrated the devnet
  pools to v1.4.0, code 10 (#98, for CHAIN to merge).

- 16–18 Dec: tester guide; wallet sheet on phones (#110); Activity page with categories, by-person view and CSV
  (#112, #118); in-page Connect and copy address (#113, #114); README limits, risks and mainnet plan, 1-hour hold
  labelled testing-only, late and unpaid loans with a capped late fee in the plan (#115, #117, #119, #120);
  per-lender earnings (#121); keeper (#122–#124), funded and live on the testnet since 18 Dec, every 10 minutes;
  demo video draft 2 (Motion).
- 19 Dec: full audit (P19 in QUESTIONS.md). Fixed in #125: judge-check run-record choice (39/39), README counts and
  two dead links, keeper wording in the app, demo earnings bug (client test 26), Activity by person merges a tester's
  lending into their ME ID row, submission description (EN + 中文) brought up to date. #126 (BOTH): CI client job.

## In progress
- #126 (BOTH: CI client tests, QUESTIONS.md P19): needs investorquab's approval.
- Demo video draft 2: ph0enix reviews, exports the MP4 (check the voice is in it), uploads to YouTube.

## Next
- ph0enix: deploy latest main to the VPS (`cd ~/credwyn && git pull && NETWORK=testnet bash app/deploy/setup.sh`);
  the live site still runs a build from before #121.
- After the upload: video link in the README (two "[link to add]") and in description.md ("[VIDEO URL]").
- Investorquab's testnet ME ID with Advanced Verification (Q13), or drop "2 members ✓" from the README by Sunday.
- Tester quotes with permission for a Named users section (optional).
- Submit by Mon 21 Dec 12:00 UTC (13:00 Lagos); hard deadline 15:59 UTC.

## Blockers
- None. Testnet MEC is still tight (faucet 2 MEC/address/day).

## Notes for CHAIN lane
- 14 Dec: from Node, the testnet RPC accepted CosmJS's POSTs again (P35 test, `transport: auto` chose RPC). The REST
  fallback stays; worth re-checking before closing #46.
- Remaining "Abayomi" mentions are in CHAIN files only (status/chain.md, deployments/runs/*.md,
  contracts/me-query/src/lib.rs:352); please change them to ph0enix when you next touch those files.
- P2 finding (simulated, illustrative assumptions): with tiers 2/5/10/25 MEC and a 2% fee, patient fraudsters
  repay three small loans and then default at 25 MEC. Tiers lose *more* than a flat 10 MEC limit unless
  more than ~60% of fraud is impatient. A slower ladder (2–3 repays per tier) didn't help. Worth considering
  a smaller top tier or a slower step to the top tier in `config/credwyn.default.json`. See `sim/results/results.md`.
  Raised as issue #5 (label `chain`).
- Devnet facts (me-hub @ 1e9eff8), details in `devnet/README.md`: keys default to `eth_secp256k1` on coin
  type 60, not 118; `global_dao` is a KYC issuer on the devnet, so we can create test ME IDs with KYC level 2;
  1 MEC = 10^8 umec confirmed (exponent 8). Worth a DECISIONS.md entry once you've seen it.
- me-hub @ 1e9eff8: upstream `docker/Dockerfile` builds with golang:1.23 but go.mod needs Go 1.24, so the
  stock image build fails. Our workflow swaps the builder to golang:1.24-bookworm; nothing else changes.
- Wallet spike: ME ID lookup "not found" comes back as HTTP 500 with did code 111. ME's own SDK binds the
  ETH-derived address as an ME ID *sub-account* of the Cosmos-derived one, so please check in C1 whether
  `/metaearth.did.Query/Did` resolves a sub-account address to the same ME ID.
- Issue #10: fixed in `devnet/image/` (experience region via `create-experience-node` signed by global_dao,
  fixed-deposit terms 1/7/30/90 days for me_earth). Once the VPS devnet is reset, `kyc approve` and
  `deposit-fixed` work there. The reset wipes devnet state, so redeploy afterwards.
- 2026-12-10: thanks for v1.2.0 and the run-records script. PRODUCT ran it on the public testnet with our wallets
  (Funmi lender + KYC 1, Bayo borrower, Efe defaulter): all steps passed; the .md is on #50, the .json is with
  ph0enix. Please commit `deployments/devnet.json` from #28 and the run record into `deployments/runs/`.
- The deploy script has no REST fallback; if the testnet RPC refuses POST again, `client/src/rest.ts` and
  `scripts/seed/lib/rest-client.mjs` have the sign + broadcast + wait code.
- 2026-12-10 evening: P17 done (see QUESTIONS.md). Please commit `deployments/devnet.json` (v1.3.0, on #57) and
  `deployments/runs/testnet-judge-20261210T215011Z.{md,json}` (the .md is on #57; ph0enix has the .json).
