# Handoff prompt — paste as the first message of a new Claude session

Swap PRODUCT/CHAIN and the status file for your lane.

```
I'm Abayomi, owner of the PRODUCT lane of Credwyn (MetaEarth HARBOR hackathon, submission due 21 Dec 2026 15:59 UTC). My teammate owns the CHAIN lane and may have pushed work since my last session.

Before doing anything else, catch up from the repo:
1. Run `git fetch --all` and `git pull` on main, then read CLAUDE.md, INTERFACE.md, DECISIONS.md, status/product.md and status/chain.md.
2. Run `git log --oneline -30` and, if gh is set up, `gh pr list` and `gh issue list`.
3. Check whether deployments/*.json or schema/ changed since my last session.

Then reply with:
- a 5-line summary of where the project stands,
- anything the chain lane changed that affects my lane,
- my next package from status/product.md and a short plan for this session.

Wait for my go-ahead before writing code.

Rules: only edit my lane's folders (see CLAUDE.md); never change packages/credwyn-types or schema/; small commits prefixed with the package ID, pushed one by one; update status/product.md before we stop.
```
