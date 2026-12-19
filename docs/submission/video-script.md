# Video script (draft, target 4 minutes, English)

_Screen recording of the live app on the testnet, with voice-over. Times are a guide. A loan has to be held 1 hour to
move a tier, so pause the recording during the wait and cut it. Don't show recovery phrases on screen._

_Agent credit lines (v1.4.0) still need a scene. Word them as "a bot, a script or an AI agent acting for a verified
person". Say an AI agent *could* use a line; don't show or claim one, since our runs used a script._

## 0:00–0:30 · The problem
**Screen:** landing page.
**Say:** "If you've never borrowed, nobody will lend to you. And on most blockchains, if you've borrowed and didn't
pay, you just make a new wallet and your history is gone. Credwyn fixes both, using ME ID."

## 0:30–1:00 · The idea
**Screen:** landing page tiers (2, 4, 7, 10 MEC), then the Passport page.
**Say:** "You start with a small loan. Pay on time and your limit goes up. Your record isn't kept on your wallet,
it's kept on your ME ID, the verified identity ME Network gives each person. So it follows you, and any ME app can
read it."

## 1:00–2:10 · Borrow and repay
**Screen:** connect Bayo's wallet (ME ID, KYC level 2) → Borrow → 2 MEC, 2 hours → Borrow shows "Repay in 1 hour to
move up a tier" → pause the recording for an hour → Repay → stamp lands, tier 0 → tier 1.
**Say:** "The contract asks ME Hub who owns this wallet and checks the KYC level. I borrow 2 MEC, which is tier 0.
To count toward a higher tier, a loan has to be real: at least half my limit, and kept for a minimum time, so nobody
can climb with tiny loans. … I repay on time, and the passport moves me to tier 1. Next time I can borrow 4."

## 2:10–2:40 · The record travels
**Screen:** partner demo: claim the Trusted member badge.
**Say:** "Here's a different app. It reads my Credwyn passport on chain and gives tier 1 members a badge. It sees
counts and my tier, never amounts."

## 2:40–3:20 · Defaults can't be escaped
**Screen:** the guided demo (demo site, its clock moved past the grace period): Efe's overdue loan → Lend page "Mark
as defaulted" → her passport shows the default → a second loan is refused → Efe's new wallet → refused (no ME ID).
Then the live testnet: Efe's real passport, default on record, repaid.
**Say:** "If a loan isn't repaid, our keeper marks it defaulted when the grace period ends (anyone else may too). Now this ME ID can't borrow until it pays. Trying
from a fresh wallet doesn't help: it has no ME ID, so it's refused. On the testnet, Efe did default, then repaid: the
money went back to the lenders, and the default stays on her record."

## 3:20–3:45 · Lenders and the savings boost
**Screen:** Lend page (deposit, shares, fee earned); Borrow page with a fixed deposit selected (Ada, tier 2).
**Say:** "Lenders fund the pool and earn the 2% fee. Once you've repaid on time, an ME fixed deposit can raise your
limit by a quarter of the deposit, up to half. Deposits can be withdrawn early on ME Hub, so it's a signal, not collateral, and the Passport page
shows if it was withdrawn."

## 3:45–4:00 · Proof and close
**Screen:** the run record table (description.md) with one transaction opened; then the /judge page and repo link.
**Say:** "Every one of these rules has been played on ME's public testnet, and every transaction is linked. Credwyn:
credit that grows with you, kept on your ME ID. Try it yourself at demo.credwyn.104-251-218-80.sslip.io/judge."
