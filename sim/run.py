"""Run the P2 simulation and write sim/results/ (table, sensitivity, chart).

    python run.py            # full run (10,000 borrowers x 20 runs)
    python run.py --quick    # 3 runs, for a fast check
"""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

import numpy as np

import credwyn_sim as cs

RESULTS = cs.SIM_DIR / "results"
LABEL = {"flat": "Flat limit", "tiers": "Tiers", "tiers_boost": "Tiers + boost"}
# dataviz reference palette, categorical slots 1-3 (light mode)
COLOR = {"flat": "#257de0", "tiers": "#f47230", "tiers_boost": "#00b894"}
INK, INK2 = "#191919", "#666666"
METRICS = ("lent", "fees", "net_loss", "loss_rate", "lender_margin",
           "lent_reliable", "defaulted_fraud")


def summarise(results: dict[str, list[dict]]) -> dict[str, dict[str, tuple]]:
    out = {}
    for pol, runs in results.items():
        out[pol] = {}
        for k in METRICS:
            v = np.array([r[k] for r in runs])
            out[pol][k] = (float(v.mean()), float(np.percentile(v, 5)), float(np.percentile(v, 95)))
    return out


def sweep(p: cs.Params, field: str, values) -> list[dict]:
    rows = []
    for v in values:
        s = summarise(cs.run_all(cs.Params(**{**p.__dict__, field: v})))
        rows.append({"value": v, **{pol: s[pol]["loss_rate"][0] for pol in cs.POLICIES}})
    return rows


def pct(x: float) -> str:
    return f"{100 * x:.2f}%"


def write_outputs(p: cs.Params, base: dict, patience: list[dict], flat: list[dict], gaming: list[dict]) -> None:
    RESULTS.mkdir(exist_ok=True)
    with open(RESULTS / "summary.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["policy", "metric", "mean", "p5", "p95"])
        for pol, ms in base.items():
            for k, (m, lo, hi) in ms.items():
                w.writerow([pol, k, f"{m:.6f}", f"{lo:.6f}", f"{hi:.6f}"])

    lines = [
        "# P2 simulation results",
        "",
        "**Simulated with illustrative assumptions (`sim/assumptions.json`), not measured data.**",
        f"{p.borrowers:,} borrowers × {p.rounds} loan rounds × {p.runs} runs. "
        f"Tier limits {', '.join(f'{x:g}' for x in p.tier_limits)} MEC, fee {p.fee_rate:.0%}, "
        f"boost {p.boost_rate:.0%} of a fixed deposit, flat limit {p.flat_limit:g} MEC. "
        "Every policy keeps the ME ID lock (a defaulter can't borrow again until they repay).",
        "",
        "## Base case (mean, with 5th–95th percentile across runs)",
        "",
        "| Policy | Net loss rate | Lender margin (fees − net loss) / lent | Total lent (MEC) | Lent to reliable borrowers (MEC) | Lost to fraud (MEC) |",
        "|---|---|---|---|---|---|",
    ]
    for pol in cs.POLICIES:
        s = base[pol]
        lines.append(
            f"| {LABEL[pol]} | {pct(s['loss_rate'][0])} ({pct(s['loss_rate'][1])}–{pct(s['loss_rate'][2])}) "
            f"| {pct(s['lender_margin'][0])} | {s['lent'][0]:,.0f} | {s['lent_reliable'][0]:,.0f} "
            f"| {s['defaulted_fraud'][0]:,.0f} |")
    lines += ["", "## Sensitivity: share of fraudsters who default on their first loan", "",
              "| Impatient share | Flat | Tiers | Tiers + boost |", "|---|---|---|---|"]
    lines += [f"| {r['value']:.0%} | {pct(r['flat'])} | {pct(r['tiers'])} | {pct(r['tiers_boost'])} |" for r in patience]
    lines += ["", "## Sensitivity: flat limit (tier policies unchanged)", "",
              "| Flat limit (MEC) | Flat | Tiers | Tiers + boost |", "|---|---|---|---|"]
    lines += [f"| {r['value']:g} | {pct(r['flat'])} | {pct(r['tiers'])} | {pct(r['tiers_boost'])} |" for r in flat]
    lines += ["", "## Sensitivity: fraudsters who game the savings boost (P03)", "",
              "ME Hub lets a fixed deposit be withdrawn early, so a deposit costs a fraudster only the interest given up. "
              "These fraudsters open one just big enough to max out the boost before they strike, and take it back after. "
              "The boost is never collateral, so every extra MEC it lends them is lost.", "",
              "| Fraudsters who game it | Flat | Tiers | Tiers + boost (v1.2.0: from tier 1, half cap) | Extra loss from the boost | Old rule (from tier 0, cap = tier limit) |", "|---|---|---|---|---|---|"]
    lines += [f"| {r['value']:.0%} | {pct(r['flat'])} | {pct(r['tiers'])} | {pct(r['tiers_boost'])} "
              f"| {pct(r['tiers_boost'] - r['tiers'])} | {pct(r['tiers_boost_old_rule'])} |" for r in gaming]
    (RESULTS / "results.md").write_text("\n".join(lines) + "\n")
    (RESULTS / "sensitivity.json").write_text(json.dumps({"fraud_impatient": patience, "flat_limit": flat, "fraud_games_boost": gaming}, indent=2))


def chart(base: dict, patience: list[dict]) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    plt.rcParams.update({"font.size": 10, "axes.edgecolor": INK2, "axes.labelcolor": INK2,
                         "xtick.color": INK2, "ytick.color": INK2, "text.color": INK})
    fig, (a, b) = plt.subplots(1, 2, figsize=(11, 4.4), gridspec_kw={"width_ratios": [1, 1.4]})

    xs = np.arange(len(cs.POLICIES))
    for i, pol in enumerate(cs.POLICIES):
        m, lo, hi = base[pol]["loss_rate"]
        a.bar(i, 100 * m, width=0.55, color=COLOR[pol], zorder=2)
        a.errorbar(i, 100 * m, yerr=[[100 * (m - lo)], [100 * (hi - m)]], color=INK2, capsize=4, lw=1, zorder=3)
        a.text(i, 100 * hi + 0.08, pct(m), ha="center", va="bottom", color=INK)
    a.set_xticks(xs, [LABEL[p] for p in cs.POLICIES])
    a.set_ylabel("Net loss rate (% of amount lent)")
    a.set_title("Base case (half of fraud is patient)", loc="left", color=INK)

    vals = [100 * r["value"] for r in patience]
    for pol in cs.POLICIES:
        ys = [100 * r[pol] for r in patience]
        b.plot(vals, ys, color=COLOR[pol], lw=2, marker="o", ms=6, label=LABEL[pol], zorder=2)
    b.set_xlabel("Share of fraudsters who default on their first loan (%)")
    b.set_ylabel("Net loss rate (% of amount lent)")
    b.set_title("Loss rate vs. how patient fraud is", loc="left", color=INK)
    b.legend(frameon=False, loc="upper right")
    b.set_xlim(vals[0] - 5, vals[-1] + 5)
    b.set_xticks(vals)

    for ax in (a, b):
        ax.grid(axis="y", color="#e5e5e5", lw=0.8, zorder=0)
        for s in ("top", "right"):
            ax.spines[s].set_visible(False)
        ax.set_ylim(0, ax.get_ylim()[1] * 1.12)
    fig.text(0.01, 0.01, "SIMULATED with illustrative assumptions (sim/assumptions.json). Not measured data.",
             color=INK2, fontsize=8.5)
    fig.tight_layout(rect=(0, 0.04, 1, 1))
    fig.savefig(RESULTS / "loss_rate.png", dpi=160)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true")
    args = ap.parse_args()
    p = cs.load_params(**({"runs": 3} if args.quick else {}))
    swp = cs.Params(**{**p.__dict__, "runs": max(3, p.runs // 4)})
    base = summarise(cs.run_all(p))
    patience = sweep(swp, "fraud_impatient", [0.0, 0.25, 0.5, 0.75, 1.0])
    flat = sweep(swp, "flat_limit", [float(x) for x in p.tier_limits])
    gaming = sweep(swp, "fraud_games_boost", [0.0, 0.25, 0.5, 1.0])
    old = cs.Params(**{**swp.__dict__, "boost_cap": 1.0, "boost_min_tier": 0})
    for row, r2 in zip(gaming, sweep(old, "fraud_games_boost", [0.0, 0.25, 0.5, 1.0])):
        row["tiers_boost_old_rule"] = r2["tiers_boost"]
    write_outputs(p, base, patience, flat, gaming)
    chart(base, patience)
    print((RESULTS / "results.md").read_text())


if __name__ == "__main__":
    main()
