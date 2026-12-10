"""Credwyn lender-protection simulation (package P2).

Compares three lending policies on the same synthetic borrower population:
  flat         every borrower gets the same limit
  tiers        limit starts at tier 0 and climbs one tier per on-time repayment
  tiers_boost  tiers, plus a boost of boost_bps of a locked fixed deposit: from tier 1, at most half the tier limit

Contract parameters (tier limits, fee, boost rate, tier rules) are read from
config/credwyn.default.json, which the CHAIN lane owns. Behavioural assumptions
(borrower mix, repayment odds, fraud strategy) live in sim/assumptions.json and
are illustrative, not measured.

All three policies keep Credwyn's identity rule: a default is tied to the
borrower's ME ID, so the borrower is locked out until the default is repaid.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

UMEC_PER_MEC = 100_000_000
POLICIES = ("flat", "tiers", "tiers_boost")
TYPES = ("reliable", "shaky", "fraud")

SIM_DIR = Path(__file__).resolve().parent
DEFAULT_CONFIG = SIM_DIR.parent / "config" / "credwyn.default.json"
DEFAULT_ASSUMPTIONS = SIM_DIR / "assumptions.json"


@dataclass(frozen=True)
class Params:
    tier_limits: np.ndarray  # MEC, index = tier
    fee_rate: float
    boost_rate: float
    flat_limit: float  # MEC
    borrowers: int
    rounds: int
    runs: int
    seed: int
    p_borrow: float
    need_median: float
    need_sigma: float
    deposit_median: float
    deposit_sigma: float
    shares: np.ndarray  # by type
    p_on_time: np.ndarray
    p_late: np.ndarray
    p_clear: np.ndarray
    p_deposit: np.ndarray
    fraud_impatient: float
    repays_per_tier: int = 1  # config rule is 1; >1 is a design proposal tested here
    # P03: ME Hub lets a fixed deposit be withdrawn early, so it costs a fraudster only the forgone interest.
    # This share of fraudsters opens one just big enough to max out the boost, then takes it back after the strike.
    fraud_games_boost: float = 0.0
    # boost rule (interface v1.2.0, QUESTIONS.md Q10): from tier 1, at most half the tier limit.
    # The old rule (from tier 0, up to the whole tier limit) is boost_min_tier=0, boost_cap=1.0.
    boost_cap: float = 0.5
    boost_min_tier: int = 1
    # tier credit (interface v1.3.0, QUESTIONS.md P15): an on-time repay moves the tier only for a loan of at least
    # this share of the tier limit (held min_duration_seconds; every simulated loan is). 0 = the old rule.
    tier_credit_min: float = 0.5

    @property
    def top_tier(self) -> int:
        return len(self.tier_limits) - 1


def load_params(config_path: Path = DEFAULT_CONFIG,
                assumptions_path: Path = DEFAULT_ASSUMPTIONS,
                **overrides) -> Params:
    cfg = json.loads(Path(config_path).read_text())
    a = json.loads(Path(assumptions_path).read_text())
    t = a["types"]
    shares = np.array([t[k]["share"] for k in TYPES], dtype=float)
    if not np.isclose(shares.sum(), 1.0):
        raise ValueError(f"type shares must sum to 1, got {shares.sum()}")
    p = Params(
        tier_limits=np.array([int(x) for x in cfg["tier_limits_umec"]], dtype=float) / UMEC_PER_MEC,
        fee_rate=cfg["fee_bps"] / 10_000,
        boost_rate=cfg["boost_bps"] / 10_000,
        flat_limit=int(a["flat_limit_umec"]) / UMEC_PER_MEC,
        borrowers=a["borrowers"],
        rounds=a["rounds"],
        runs=a["runs"],
        seed=a["seed"],
        p_borrow=a["p_borrow_each_round"],
        need_median=a["need_mec"]["median"],
        need_sigma=a["need_mec"]["sigma"],
        deposit_median=a["deposit_mec"]["median"],
        deposit_sigma=a["deposit_mec"]["sigma"],
        shares=shares,
        p_on_time=np.array([t[k]["p_on_time"] for k in TYPES]),
        p_late=np.array([t[k]["p_late"] for k in TYPES]),
        p_clear=np.array([t[k]["p_clear_default_per_round"] for k in TYPES]),
        p_deposit=np.array([t[k]["p_has_deposit"] for k in TYPES]),
        fraud_impatient=t["fraud"]["share_impatient"],
    )
    if overrides:
        p = Params(**{**p.__dict__, **overrides})
    return p


def make_population(p: Params, rng: np.random.Generator) -> dict:
    n = p.borrowers
    kind = rng.choice(len(TYPES), size=n, p=p.shares)
    has_dep = rng.random(n) < p.p_deposit[kind]
    deposit = np.where(has_dep, rng.lognormal(np.log(p.deposit_median), p.deposit_sigma, n), 0.0)
    impatient = (kind == 2) & (rng.random(n) < p.fraud_impatient)
    # drawn last so the earlier draws (and the base results) are unchanged when fraud_games_boost is 0
    games = (kind == 2) & (rng.random(n) < p.fraud_games_boost)
    max_boost_deposit = p.tier_limits[-1] / p.boost_rate if p.boost_rate else 0.0
    deposit = np.where(games, np.maximum(deposit, max_boost_deposit), deposit)
    return {"kind": kind, "deposit": deposit, "impatient": impatient}


def simulate(policy: str, p: Params, pop: dict, rng: np.random.Generator) -> dict:
    """Run one policy over `p.rounds` loan rounds. Returns totals in MEC."""
    if policy not in POLICIES:
        raise ValueError(policy)
    kind, deposit, impatient = pop["kind"], pop["deposit"], pop["impatient"]
    n = len(kind)
    fraud = kind == 2
    tier = np.zeros(n, dtype=int)
    locked = np.zeros(n, dtype=bool)
    outstanding = np.zeros(n)  # unpaid defaulted principal
    fraud_done = np.zeros(n, dtype=bool)
    streak = np.zeros(n, dtype=int)  # on-time repays since the last tier-up

    m = {k: 0.0 for k in ("lent", "fees", "defaulted", "recovered",
                         "lent_reliable", "lent_shaky", "defaulted_fraud")}
    net_loss_by_round = []

    for r in range(p.rounds):
        last_round = r == p.rounds - 1

        # 1. locked borrowers may repay their default (and then restart at tier 0)
        clear = locked & (rng.random(n) < p.p_clear[kind])
        m["recovered"] += outstanding[clear].sum()
        outstanding[clear] = 0.0
        locked[clear] = False
        tier[clear] = 0
        streak[clear] = 0

        # 2. current limit
        if policy == "flat":
            limit = np.full(n, p.flat_limit)
        else:
            limit = p.tier_limits[tier]
        base = limit.copy() if policy != "flat" else limit
        if policy == "tiers_boost":
            # as in the pool contract (interface v1.2.0): from tier 1, capped at half the base (tier) limit
            boost = np.minimum(deposit * p.boost_rate, limit * p.boost_cap)
            limit = limit + np.where(tier >= p.boost_min_tier, boost, 0.0)
        can_grow = np.full(n, False) if policy == "flat" else tier < p.top_tier

        # 3. who borrows, and how much
        borrows = ~locked & ~clear & ~fraud_done & (rng.random(n) < p.p_borrow)
        need = rng.lognormal(np.log(p.need_median), p.need_sigma, n)
        amount = np.minimum(limit, need)
        # fraud strikes now if impatient, if the limit can't grow further, or at the end
        strike = fraud & borrows & (impatient | ~can_grow | last_round)
        amount = np.where(strike, limit, amount)
        # a fraudster still climbing sizes the loan to earn the tier step (v1.3.0)
        climb_min = np.minimum(base * p.tier_credit_min, limit)
        amount = np.where(fraud & borrows & ~strike, np.maximum(amount, climb_min), amount)
        amount = np.where(borrows, amount, 0.0)

        # 4. outcome
        u = rng.random(n)
        on_time = borrows & ~strike & (u < p.p_on_time[kind])
        late = borrows & ~strike & ~on_time & (u < p.p_on_time[kind] + p.p_late[kind])
        default = borrows & ~on_time & ~late

        m["lent"] += amount.sum()
        m["lent_reliable"] += amount[kind == 0].sum()
        m["lent_shaky"] += amount[kind == 1].sum()
        m["fees"] += (amount[on_time | late] * p.fee_rate).sum()
        m["defaulted"] += amount[default].sum()
        m["defaulted_fraud"] += amount[default & fraud].sum()

        # 5. tier rules: on-time +1 (for a loan big enough to earn it, v1.3.0), late same, default locked
        credit = on_time & (amount >= base * p.tier_credit_min - 1e-9)
        streak = np.where(credit, streak + 1, streak)
        up = streak >= p.repays_per_tier
        tier = np.where(up, np.minimum(tier + 1, p.top_tier), tier)
        streak = np.where(up, 0, streak)
        outstanding[default] += amount[default]
        locked |= default
        fraud_done |= default & fraud
        net_loss_by_round.append(m["defaulted"] - m["recovered"])

    net_loss = m["defaulted"] - m["recovered"]
    m.update(
        net_loss=net_loss,
        loss_rate=net_loss / m["lent"] if m["lent"] else 0.0,
        lender_net=m["fees"] - net_loss,
        lender_margin=(m["fees"] - net_loss) / m["lent"] if m["lent"] else 0.0,
        net_loss_by_round=net_loss_by_round,
    )
    return m


def run_all(p: Params) -> dict[str, list[dict]]:
    """Each run uses one population and the same random stream for every policy."""
    out = {pol: [] for pol in POLICIES}
    for i in range(p.runs):
        pop = make_population(p, np.random.default_rng([p.seed, i, 0]))
        for pol in POLICIES:
            out[pol].append(simulate(pol, p, pop, np.random.default_rng([p.seed, i, 1])))
    return out
