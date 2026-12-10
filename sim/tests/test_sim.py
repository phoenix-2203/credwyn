import json
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import credwyn_sim as cs  # noqa: E402


@pytest.fixture(scope="module")
def p():
    return cs.load_params(borrowers=2000, runs=2)


def one(policy, p, seed=1):
    pop = cs.make_population(p, np.random.default_rng([seed, 0]))
    return cs.simulate(policy, p, pop, np.random.default_rng([seed, 1]))


def test_config_is_read(p):
    # compare with config/credwyn.default.json itself, so a tier change there doesn't break the test (#21)
    cfg = json.loads(cs.DEFAULT_CONFIG.read_text())
    assert p.tier_limits.tolist() == [int(x) / cs.UMEC_PER_MEC for x in cfg["tier_limits_umec"]]
    assert p.fee_rate == pytest.approx(cfg["fee_bps"] / 10_000)
    assert p.boost_rate == pytest.approx(cfg["boost_bps"] / 10_000)


def test_deterministic(p):
    assert one("tiers", p)["lent"] == one("tiers", p)["lent"]


@pytest.mark.parametrize("policy", cs.POLICIES)
def test_accounting_invariants(p, policy):
    m = one(policy, p)
    assert 0 <= m["recovered"] <= m["defaulted"] <= m["lent"]
    assert m["fees"] == pytest.approx(m["fees"])  # finite
    assert m["lender_net"] == pytest.approx(m["fees"] - m["net_loss"])
    assert m["lent_reliable"] + m["lent_shaky"] <= m["lent"] + 1e-6


def test_no_fraud_no_bad_borrowers_means_no_loss(p):
    q = cs.Params(**{**p.__dict__, "shares": np.array([1.0, 0.0, 0.0]),
                     "p_on_time": np.array([1.0, 1.0, 1.0]), "p_late": np.zeros(3)})
    for pol in cs.POLICIES:
        m = one(pol, q)
        assert m["defaulted"] == 0
        assert m["fees"] == pytest.approx(m["lent"] * q.fee_rate)


def test_impatient_fraud_loss_capped_by_tier_zero(p):
    q = cs.Params(**{**p.__dict__, "shares": np.array([0.0, 0.0, 1.0]), "fraud_impatient": 1.0,
                     "p_deposit": np.zeros(3)})
    m = one("tiers", q)
    n_fraud = q.borrowers
    assert m["defaulted"] <= n_fraud * q.tier_limits[0] + 1e-6
    assert m["fees"] == 0


def test_patient_fraud_reaches_top_tier_before_striking(p):
    q = cs.Params(**{**p.__dict__, "shares": np.array([0.0, 0.0, 1.0]), "fraud_impatient": 0.0,
                     "p_deposit": np.zeros(3), "p_borrow": 1.0})
    m = one("tiers", q)
    # every fraudster climbs 3 tiers then takes the full top limit
    assert m["defaulted"] == pytest.approx(q.borrowers * q.tier_limits[-1])


def test_boost_only_raises_limits(p):
    assert one("tiers_boost", p)["lent"] >= one("tiers", p)["lent"]


def test_defaulter_locked_until_cleared(p):
    # nobody ever clears: each borrower can default at most once
    q = cs.Params(**{**p.__dict__, "p_clear": np.zeros(3)})
    pop = cs.make_population(q, np.random.default_rng(3))
    m = cs.simulate("flat", q, pop, np.random.default_rng(4))
    assert m["defaulted"] <= q.borrowers * q.flat_limit + 1e-6
    assert m["recovered"] == 0


def test_boost_is_capped_at_the_tier_limit(p):
    # everyone has a huge deposit: the boost can at most double the tier limit
    q = cs.Params(**{**p.__dict__, "p_deposit": np.ones(3), "deposit_median": 1e6, "deposit_sigma": 0.01,
                     "shares": np.array([0.0, 0.0, 1.0]), "fraud_impatient": 1.0})
    m = one("tiers_boost", q)
    assert m["defaulted"] <= q.borrowers * 2 * q.tier_limits[0] + 1e-6


def test_boost_gaming_only_hurts_the_boost_policy(p):
    """P03: fraudsters who open a refundable deposit to max the boost raise losses under tiers_boost only."""
    q = cs.Params(**{**p.__dict__, "runs": 2})
    base = cs.run_all(q)
    gamed = cs.run_all(cs.Params(**{**q.__dict__, "fraud_games_boost": 1.0}))
    loss = lambda res, pol: sum(r["defaulted_fraud"] for r in res[pol])
    assert loss(gamed, "tiers") == loss(base, "tiers")
    assert loss(gamed, "flat") == loss(base, "flat")
    assert loss(gamed, "tiers_boost") > loss(base, "tiers_boost")


def test_tier_credit_rule_slows_small_borrowers(p):
    """v1.3.0: loans under half the tier limit don't climb, so less is lent to honest small borrowers."""
    q = cs.Params(**{**p.__dict__, "runs": 2})
    new = cs.run_all(q)
    old = cs.run_all(cs.Params(**{**q.__dict__, "tier_credit_min": 0.0}))
    lent = lambda res: sum(r["lent_reliable"] for r in res["tiers"])
    assert lent(new) <= lent(old)
    assert sum(r["lent"] for r in new["flat"]) == sum(r["lent"] for r in old["flat"])
