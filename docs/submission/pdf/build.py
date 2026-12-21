#!/usr/bin/env python3
"""Builds the HARBOR project summary PDF (docs/submission/pdf/Credwyn-HARBOR-summary.pdf).

    python3 docs/submission/pdf/build.py --commit <final commit hash> [--video <url>] [--out <path>]

Needs Python Playwright and Chrome. Fonts are read from the npm packages @fontsource/fraunces, @fontsource/inter and
@fontsource/geist-mono (folder given by --fonts, default /tmp/fm/node_modules/@fontsource).
"""
import argparse, json, pathlib, subprocess, html

ROOT = pathlib.Path(__file__).resolve().parents[3]
ap = argparse.ArgumentParser()
ap.add_argument("--commit", required=True)
ap.add_argument("--video", default="")
ap.add_argument("--out", default=str(ROOT / "docs/submission/pdf/Credwyn-HARBOR-summary.pdf"))
ap.add_argument("--fonts", default="/tmp/fm/node_modules/@fontsource")
ap.add_argument("--proof", default="", help="optional JSON of tester totals; read from PROOF.md if empty")
a = ap.parse_args()

NET = json.loads((ROOT / "deployments/testnet.json").read_text())
def find(o, key):
    if isinstance(o, dict):
        for k, v in o.items():
            if k == key:
                return v.get("address") if isinstance(v, dict) else v
            r = find(v, key)
            if r: return r
    return None

REST = "https://beta-hub-1317.explorer-testnet.me"
APP = "https://app.credwyn.104-251-218-80.sslip.io"
DEMO = "https://demo.credwyn.104-251-218-80.sslip.io"
REPO = "https://github.com/phoenix-2203/credwyn"
contracts = [
    ("Passport (code 105)", find(NET, "passport")),
    ("Pool (code 181)", find(NET, "pool")),
    ("Partner demo (code 107)", find(NET, "partner_demo")),
    ("Judge Passport", find(NET, "judge_passport")),
    ("Judge pool", find(NET, "judge_pool")),
    ("Judge partner demo", find(NET, "judge_partner_demo")),
]

# Tester totals, read from PROOF.md's Totals table (Tester column is last).
proof = (ROOT / "PROOF.md").read_text()
rows = {}
for line in proof.split("## Totals")[1].split("##")[0].splitlines():
    cells = [c.strip() for c in line.strip().strip("|").split("|")]
    if len(cells) == 4 and cells[3].isdigit():
        rows[cells[0]] = int(cells[3])
generated = proof.split("at ", 1)[1].split(".", 1)[0] if "at " in proof else ""

def tx(h, label=None):
    return f'<a href="{REST}/cosmos/tx/v1beta1/txs/{h}"><code>{html.escape(label or h[:10] + "…")}</code></a>'
def addr(x):
    return f'<a href="{REST}/cosmwasm/wasm/v1/contract/{x}"><code>{x}</code></a>'

F = a.fonts
fonts = f"""
@font-face{{font-family:Fraunces;font-weight:400;src:url(file://{F}/fraunces/files/fraunces-latin-400-normal.woff2)}}
@font-face{{font-family:Fraunces;font-weight:600;src:url(file://{F}/fraunces/files/fraunces-latin-600-normal.woff2)}}
@font-face{{font-family:Inter;font-weight:400;src:url(file://{F}/inter/files/inter-latin-400-normal.woff2)}}
@font-face{{font-family:Inter;font-weight:600;src:url(file://{F}/inter/files/inter-latin-600-normal.woff2)}}
@font-face{{font-family:Mono;font-weight:400;src:url(file://{F}/geist-mono/files/geist-mono-latin-400-normal.woff2)}}
"""
css = fonts + """
@page{size:A4;margin:16mm 16mm 18mm}
*{box-sizing:border-box}
body{font-family:Inter,sans-serif;font-size:10.5pt;line-height:1.45;color:#0b1220;margin:0}
h1{font-family:Fraunces,serif;font-weight:600;font-size:22pt;margin:0 0 2mm;line-height:1.15}
h2{font-family:Fraunces,serif;font-weight:600;font-size:14pt;margin:7mm 0 2mm;padding-top:2mm;border-top:1.5px solid #0b1220}
h3{font-size:10.5pt;font-weight:600;margin:4mm 0 1mm}
p{margin:0 0 2.2mm}
ul{margin:0 0 2.5mm;padding-left:5mm} li{margin:0 0 1mm}
a{color:#0a7a70;text-decoration:none}
code{font-family:Mono,monospace;font-size:8.6pt;word-break:break-all}
table{width:100%;border-collapse:collapse;margin:1mm 0 3mm;font-size:9.5pt}
th,td{text-align:left;vertical-align:top;padding:1.6mm 2mm;border-bottom:1px solid #d5e0db}
th{font-weight:600;background:#e6efeb}
td.n,th.n{text-align:right}
.top{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:4mm}
.top img{width:46mm}
.meta{font-size:9pt;text-align:right;color:#3a4658}
.lead{font-family:Fraunces,serif;font-size:13pt;line-height:1.35;margin:0 0 3mm}
.box{background:#f3f6f4;border-left:3px solid #12b3a3;padding:3mm 4mm;margin:2mm 0 3mm}
pre{font-family:Mono,monospace;font-size:8.4pt;background:#0b1220;color:#e6efeb;padding:3mm 4mm;margin:1mm 0 3mm;white-space:pre-wrap;word-break:break-all}
.avoid{break-inside:avoid}
h2,h3{break-after:avoid}
pre{break-inside:avoid}
.small{font-size:9pt;color:#3a4658}
"""
commit_short = a.commit[:7]
video = (f'<a href="{a.video}">{html.escape(a.video)}</a>' if a.video
         else "the video file uploaded with this summary")

body = f"""
<div class="top">
  <img src="file://{ROOT}/docs/submission/brand/logo-light.png" alt="Credwyn">
  <div class="meta">Meta Earth Hackathon 2026: HARBOR<br>Track: On-chain finance and trading<br>Project summary</div>
</div>
<h1>Credwyn: a credit record on your ME ID that any ME app can read</h1>
<p class="lead">Small MEC loans that grow with each on-time repayment, kept on the borrower's ME ID, not their wallet,
so a good record follows them everywhere and a defaulter can't start fresh with a new wallet.</p>

<h2>1. Team</h2>
<table>
<tr><th>Team name</th><td colspan="2"><b>Quabnix Labs</b></td></tr>
<tr><th>Team captain</th><td>ph0enix (<a href="https://github.com/phoenix-2203">@phoenix-2203</a>)</td><td>ME ID <b>2611263227231</b></td></tr>
<tr><th>Member</th><td>Investorquab (<a href="https://github.com/Investorquab">@Investorquab</a>)</td><td>ME ID 2508025159339</td></tr>
</table>
<p class="small">ph0enix built the product side (web app, client, simulation, keeper, submission); Investorquab built the
chain side (the three contracts, interface, deployments, run records, security reviews).</p>

<h2>2. Project overview</h2>
<h3>Who it is for</h3>
<ul>
<li><b>Borrowers:</b> anyone with a verified ME ID who has no credit history and no collateral.</li>
<li><b>Lenders:</b> MEC holders who fund the pool and earn the fee every borrower pays.</li>
<li><b>ME apps:</b> marketplaces, savings circles, DeFi apps and agent platforms that need to know whether to trust
someone, with one on-chain query.</li>
</ul>
<h3>The problem</h3>
<ul>
<li><b>No history, no credit.</b> Everyone on ME Network has a verified identity, but nobody has a credit history,
so nobody lends to newcomers and apps have nothing to check.</li>
<li><b>On chain, a bad history is easy to escape:</b> a defaulter makes a new wallet and starts clean.</li>
<li><b>So on-chain lending asks for collateral,</b> which shuts out the people who need a small loan most.</li>
</ul>
<h3>Main features (all live on ME Hub testnet)</h3>
<ul>
<li><b>Tiers you climb by repaying:</b> 2, 4, 7 and 10 MEC with no collateral; each qualifying on-time repayment moves
the borrower up one tier. These are hackathon limits sized for testnet MEC; mainnet limits will be higher, with more
tiers.</li>
<li><b>The Passport:</b> one public record per ME ID (loans, on time, late, defaults, tier). Only the pools can write
to it; any app can read it. Counts only, never amounts.</li>
<li><b>Defaults that can't be escaped:</b> one open loan per ME ID; a default locks every wallet of that ME ID until it
is repaid; a wallet with no ME ID is refused. A keeper marks overdue loans within about 10 minutes; anyone may too.</li>
<li><b>Lenders:</b> deposit for shares, earn the 2% fee, see their own earnings, withdraw any time.</li>
<li><b>Savings boost:</b> an ME fixed deposit kept past the due date raises the limit.</li>
<li><b>Agent credit lines:</b> a verified person gives a bot or AI agent wallet a line on their own record, capped at
half their tier limit, revocable; the owner answers for the agent.</li>
<li><b>Partner demo:</b> a separate contract standing in for any ME app reads the Passport and gives a Trusted member
badge at tier 1 or more with no unpaid default.</li>
<li><b>Web app:</b> Borrow, Lend, Passport lookup, Activity (every loan, read from the chain, with CSV) and a guided
demo that needs no wallet.</li>
</ul>
<h3>How it uses ME Network</h3>
<table class="avoid">
<tr><th>ME feature</th><th>What Credwyn does with it</th><th>Code</th></tr>
<tr><td><b>ME ID</b></td><td>Every borrow and repay asks ME Hub which ME ID owns the wallet (stargate query
<code>/metaearth.did.Query/Did</code>); the Passport and the default lock are keyed to it.</td><td><code>contracts/me-query</code>, <code>contracts/credwyn-pool</code></td></tr>
<tr><td><b>KYC level</b></td><td>Only ME IDs at level 2 (Advanced Verification) can borrow; level 1 is refused
(<code>KycTooLow</code>). No oracle or server.</td><td><code>contracts/credwyn-pool</code></td></tr>
<tr><td><b>ME fixed deposits</b></td><td>The savings boost reads the deposit's owner, amount and unlock date on chain
(<code>metaearth.wstaking</code>); Credwyn never holds it.</td><td><code>contracts/me-query</code></td></tr>
<tr><td><b>ME Hub CosmWasm</b></td><td>The Passport is a public contract other contracts query; the partner demo does.</td><td><code>contracts/credwyn-passport</code>, <code>contracts/credwyn-partner-demo</code></td></tr>
<tr><td><b>MEC</b></td><td>Loans, fees and lenders' shares, in umec.</td><td>all contracts</td></tr>
</table>

<h2>3. Code and how to try it</h2>
<table>
<tr><th>Repository</th><td><a href="{REPO}">{REPO}</a> (public)</td></tr>
<tr><th>Final commit</th><td><a href="{REPO}/commit/{a.commit}"><code>{a.commit}</code></a></td></tr>
<tr><th>Live app (testnet)</th><td><a href="{APP}">{APP}</a>; start at <a href="{APP}/start/">/start</a> (five steps, each checked live)</td></tr>
<tr><th>Guided demo, no wallet</th><td><a href="{DEMO}/judge/">{DEMO}/judge/</a> (about 5 minutes, same rules on a simulated pool)</td></tr>
<tr><th>Look up a passport</th><td><a href="{APP}/passport/?address=me1cjfcrwtm9t0clersckwkd7xsqqjak5tfxs5mev">{APP}/passport/</a> (any ME address or ME ID)</td></tr>
<tr><th>Every loan, live</th><td><a href="{APP}/activity/">{APP}/activity/</a></td></tr>
<tr><th>Demo video</th><td>{video}</td></tr>
</table>
<h3>Try it with a wallet</h3>
<p>Get a testnet ME ID and 2 MEC from the <a href="https://www.mec.me/en-US/faucet">ME faucet</a>, open the live app,
connect Keplr (the app adds the ME Hub testnet) and follow Get started: borrow up to 2 MEC, repay on time after the
1-hour minimum hold, and watch your passport move to tier 1.</p>
<h3>Run the code</h3>
<pre># Re-check every claim against the chain (Node 18+, read-only)
node scripts/seed/judge-check.mjs          # 39 checks
node scripts/seed/proof.mjs --check        # who has used it, from the chain

# Contracts: tests and build (Rust 1.81, as ME Hub's wasmvm 1.4 requires)
cargo +1.81.0 test --workspace             # 56 contract tests
scripts/deploy/build.sh

# Client tests, and the app as the guided demo or against the testnet
cd client && npm ci && npm test            # 26 tests
cd ../app && npm ci && npm run dev
NEXT_PUBLIC_CREDWYN_CLIENT=real NEXT_PUBLIC_CREDWYN_NETWORK=testnet npm run dev</pre>
<p class="small">CI runs the contract tests, the wasm build, the client tests, the simulation and the app build on
every pull request. Full instructions: README, "Run it".</p>

<h2>4. ME Network evidence</h2>
<h3>Contracts on ME Hub testnet (<code>mechain_400-1</code>, interface v1.4.0)</h3>
<table>
<tr><th>Contract</th><th>Address</th></tr>
{''.join(f'<tr><td>{n}</td><td>{addr(x)}</td></tr>' for n, x in contracts)}
</table>
<p class="small">All addresses: <code>deployments/testnet.json</code>. The pool was upgraded in place to code 181 on 14
December 2026 without losing a record. The same checksums are deployed on our own ME Hub devnet.</p>

<h3>Run records: every rule played on chain</h3>
<p><b>Record 1, 10 December 2026, 16 transactions</b> (<code>deployments/runs/testnet-judge-20261210T215011Z.md</code>).
Bayo's first loan on the judge set:</p>
<table class="avoid">
<tr><th>Step</th><th>Result</th><th>Transaction</th></tr>
<tr><td>Partner app unlock at tier 0</td><td>refused, <code>PartnerLocked</code></td><td>{tx("156A9C25F51DA7752CB2A78867767E7F439E1B4E7AFC245F1744385A363B1E6B")}</td></tr>
<tr><td>Borrow 1 MEC (ME ID and KYC level read from ME Hub)</td><td>ok</td><td>{tx("74FC9D439F44A8BEB4A5D79506B047F1D4EB7085D9BC575B28F896045FF3D9EC")}</td></tr>
<tr><td>Borrow again with a loan open</td><td>refused, <code>OpenLoanOrDefault</code></td><td>{tx("1F6735BDA721A39DE8063C7AE3542D1D5EBABD6049EC621B540292A906D2C3F4")}</td></tr>
<tr><td>Repay 1.02 MEC on time</td><td>ok, tier 0 → 1</td><td>{tx("1C14B4298CD7C46CF121B75E26F89CD628F2532EE7E2D7D2A8C224C33F374232")}</td></tr>
<tr><td>Partner app unlock at tier 1</td><td>Trusted member badge</td><td>{tx("EECBB5BC6EE3DD4BDF6501BFCE87105641BF27BFF3E72855D285A8789A60A260")}</td></tr>
<tr><td>Borrow 4.25 MEC with an ME fixed deposit (limit 4)</td><td>ok, boost applied</td><td>{tx("8CEF38EE5116142F80EE1B0A8A9AB0E81353528AA545235F1F3A77E16AE237E6")}</td></tr>
</table>
<p>The same record also plays a default: marking early is refused (<code>NotDue</code>), the default locks the ME ID, a
fresh wallet with no ME ID is refused (<code>NoMeId</code>), and repaying the default is the way back.</p>
<p><b>Record 2, 14 December 2026, 8 transactions, agent credit lines</b>
(<code>deployments/runs/testnet-judge-20261214T234614Z.md</code>):</p>
<table class="avoid">
<tr><th>Step</th><th>Result</th><th>Transaction</th></tr>
<tr><td>Agent borrows with no line</td><td>refused, <code>NoAgentLine</code></td><td>{tx("C446189251479AD3C524E5A7DCF87323A9892442F29BD7F3C06E13E9ADA1A327")}</td></tr>
<tr><td>Owner delegates, cap 3.5 MEC</td><td>ok</td><td>{tx("4498E0204CA2DD75EF2AD8A2970744755083423A42E26F3510EB38E4CC12C65F")}</td></tr>
<tr><td>Agent borrows over the cap</td><td>refused, <code>ExceedsLimit</code></td><td>{tx("0C07BCBC7CD3763C9143A4B8E52EB02263D07AFECB082D5B91B14018BE77F989")}</td></tr>
<tr><td>Agent borrows 3.5 MEC on the owner's ME ID</td><td>ok</td><td>{tx("4B3B9B7631896E487E30C8D7310456585D476AFDC64BF0EE152165B9D632E66D")}</td></tr>
<tr><td>Owner borrows while the agent's loan is open</td><td>refused, <code>OpenLoanOrDefault</code></td><td>{tx("0BF53DCB59B88A6CB58A367D2861CD333D40726BA658020583D2B4CBE810EA75")}</td></tr>
<tr><td>Agent repays 3.57 MEC on time</td><td>ok, owner's tier 2 → 3</td><td>{tx("A3F282692670D9819D8F07B09081A5BE62B6F59301DE5FA811D996C744DE6A92")}</td></tr>
<tr><td>Owner revokes the agent</td><td>ok</td><td>{tx("26F02CE85B2D6EBFFDA1D9E44CEEE41A921BEBE51C53FA169A87C98F7B4CBE00")}</td></tr>
<tr><td>Agent borrows after the revoke</td><td>refused, <code>NoAgentLine</code></td><td>{tx("01BF661608D9D4C42C2702C8B7399938CF598213881E1ED01E86EE263E77B6E0")}</td></tr>
</table>

<h3>Who has used it</h3>
<p>Besides the team's wallets and scripted test wallets, {rows.get("ME IDs that borrowed", 0)} testers from a community
we're part of used the main pool. We invited them; each got their MEC only from the public faucet, not from us.</p>
<table class="avoid">
<tr><th>Tester activity on chain</th><th class="n">Count</th></tr>
{''.join(f'<tr><td>{k}</td><td class="n">{v}</td></tr>' for k, v in rows.items() if k != "Wallets")}
</table>
<p class="small">Every action, with its transaction and each tester's funding, is in <code>PROOF.md</code>, written
from the chain by <code>node scripts/seed/proof.mjs</code>{f" (last run {generated})" if generated else ""}.</p>

<h3>Read a Passport yourself</h3>
<pre>PASSPORT={find(NET, "passport")}
Q=$(printf '{{"passport_by_address":{{"address":"me1cjfcrwtm9t0clersckwkd7xsqqjak5tfxs5mev"}}}}' | base64 -w0)
curl -s "{REST}/cosmwasm/wasm/v1/contract/$PASSPORT/smart/$Q"</pre>

<h2>Limits and what comes next</h2>
<ul>
<li><b>Testnet build, not audited.</b> Two internal security reviews by the team; no outside audit. Test MEC only.</li>
<li><b>Demo settings:</b> a tier step needs one loan held 1 hour, so testers see a full cycle in a day. Before real
money: days at each tier, more loans for the top tiers, a held deposit, exposure caps, a loss reserve, defaults counted
by the clock, a capped late fee, then an outside audit.</li>
<li><b>Roadmap:</b> the Passport as ME's reputation layer (an SDK and a drop-in check for any ME app), higher limits
and more tiers on mainnet, loans in stablecoins bridged onto ME Hub (<code>uusdt</code>, <code>uusdc</code>), the Passport readable from ME's EVM side, yield on idle MEC, and links to DeFi on ME.</li>
</ul>
<p class="small">Full details: the repository README (English, with a Chinese translation), <code>INTEGRATE.md</code>,
<code>docs/contracts.md</code> and <code>docs/submission/business-model.md</code>.</p>
"""

page = f"<!doctype html><html lang=en><meta charset=utf-8><title>Credwyn: HARBOR project summary</title><style>{css}</style><body>{body}</body></html>"
tmp = pathlib.Path("/tmp/credwyn-summary.html"); tmp.write_text(page)

from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    pg = b.new_page()
    pg.goto(f"file://{tmp}", wait_until="networkidle")
    pg.wait_for_timeout(500)
    pg.pdf(path=a.out, format="A4", print_background=True, display_header_footer=True,
           header_template="<span></span>",
           footer_template='<div style="font-family:sans-serif;font-size:8px;color:#5a6678;width:100%;padding:0 16mm;display:flex;justify-content:space-between"><span>Credwyn · Quabnix Labs · captain ME ID 2611263227231</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
           margin={"top": "16mm", "bottom": "18mm", "left": "16mm", "right": "16mm"})
    b.close()
print("wrote", a.out)
