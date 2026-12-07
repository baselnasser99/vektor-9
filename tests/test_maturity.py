"""A young city starts low and grows taller (ADR-0015, SIM_VERSION 6)."""

from statistics import median

import pytest

from sim import rules as R
from sim.state import new_city
from sim.step import RINGS, catch_up, ceiling, maturity, step, tick_rng, weights


def test_the_ceiling_only_rises():
    """From YOUNG_CEILING at genesis to FLOORS_MAX at MATURE_TICKS, never falling, then flat."""
    ceilings = [ceiling(t) for t in range(3 * R.MATURE_TICKS)]
    assert ceilings == sorted(ceilings)
    assert ceilings[0] == R.YOUNG_CEILING < R.FLOORS_MAX
    assert ceilings[R.MATURE_TICKS - 1] < R.FLOORS_MAX == ceilings[R.MATURE_TICKS] == ceilings[-1]
    assert maturity(0) == 0 and maturity(R.MATURE_TICKS) == maturity(10**9) == 1
    for c in (0, 0.5):  # toward the edge the young ceiling lags, by less as the city matures
        lagging = [ceiling(t, c) for t in range(3 * R.MATURE_TICKS)]
        assert lagging == sorted(lagging) and all(map(int.__le__, lagging, ceilings))
        assert lagging[0] == max(R.FLOORS_MIN + 2, R.YOUNG_CEILING - int(R.EDGE_LAG * (1 - c)))
        assert lagging[R.MATURE_TICKS :] == ceilings[R.MATURE_TICKS :]


def test_mature_ticks_0_is_neutral(monkeypatch):
    monkeypatch.setattr(R, "MATURE_TICKS", 0)
    assert {ceiling(t, c) for t in (0, 1, 288) for c in (0, 1)} == {R.FLOORS_MAX}
    assert maturity(0) == 1 and {catch_up(t) for t in (0, 1, 288, 10**6)} == {0}


def test_the_catch_up_fades_out():
    """Full rate while young, then falling, never rising, to 0 at MATURE_TICKS +
    CATCH_UP_FADE_TICKS, and 0 from then on."""
    end = R.MATURE_TICKS + R.CATCH_UP_FADE_TICKS
    rates = [catch_up(t) for t in range(end + R.TICKS_PER_DAY)]
    assert set(rates[: R.MATURE_TICKS + 1]) == {1}
    assert rates == sorted(rates, reverse=True) and 0 < rates[end - 1] < 1
    assert set(rates[end:]) == {0}


def test_catch_up_fade_0_stops_at_maturity(monkeypatch):
    """CATCH_UP_FADE_TICKS 0 stops the catch-up at maturity, as the first version of the rule did:
    full rate exactly while maturity is below 1."""
    monkeypatch.setattr(R, "CATCH_UP_FADE_TICKS", 0)
    assert all(catch_up(t) == (maturity(t) < 1) for t in range(2 * R.MATURE_TICKS))


@pytest.mark.parametrize(
    "seed, ticks",
    [
        (7, R.MATURE_TICKS + R.CATCH_UP_FADE_TICKS + R.TICKS_PER_DAY),  # through the fade
        (3, R.MATURE_TICKS + R.TICKS_PER_DAY),
        (11, R.MATURE_TICKS + R.TICKS_PER_DAY),
    ],
)
def test_no_building_aims_above_the_ceiling_of_its_tick(seed, ticks):
    """From a new city past maturity (seed 7: past the catch-up's fade), with a visitor commission
    now and then: every building site commissioned or rebuilt at a tick (catch-up rebuilds
    included) aims at most at that tick's ceiling for its tile, and no house stands taller than the
    ceiling of the tick its site began. Day 1 is low-rise."""
    state, began = new_city(seed), {}
    c = [w[1] for w in weights(state["plan"], seed)]
    for _ in range(ticks):
        tick = state["tick"] + 1
        lot = next(i for i, t in enumerate(state["tiles"]) if t["k"] == "lot")
        marks = [{"id": f"m{tick}", "kind": "commission", "x": lot % R.SIZE, "y": lot // R.SIZE}]
        state, _ = step(state, marks if tick % 97 == 0 else [], tick_rng(state))
        for i, t in enumerate(state["tiles"]):
            if t["k"] == "build" and t["b"] == tick:
                assert t["t"] <= ceiling(tick, c[i]), (seed, tick, i, t)
                began[i] = tick
            elif t["k"] == "house" and i in began:
                assert t["f"] <= ceiling(began[i], c[i]), (seed, tick, i, t)
        if tick == R.TICKS_PER_DAY:
            floors = [t["f"] for t in state["tiles"] if t["k"] == "house"]
            assert median(floors) <= 12 and max(floors) <= ceiling(tick)
    assert len(began) > 500  # the city did grow


def band(tiles, lo, hi):
    """Floors of the houses in rings lo to hi."""
    return [t["f"] for i, t in enumerate(tiles) if t["k"] == "house" and lo <= RINGS[i] <= hi]


@pytest.mark.parametrize("seed", [7, 3, 11])
def test_the_centre_leads_while_the_city_grows(seed):
    """The centre stays the tallest part as the city grows: the median floors of houses in bands
    0-7 exceed those of bands 16-23 at days 3, 7 and 14, through the edge's lagging ceiling and the
    catch-up rebuilds. At day 3 the edge may still be closed (the extent fills from the inside
    out, version 8): then the centre leads the middle, bands 8-15, instead."""
    state = new_city(seed)
    for _ in range(14 * R.TICKS_PER_DAY):
        state, _ = step(state, [], tick_rng(state))
        if state["tick"] in (3 * R.TICKS_PER_DAY, 7 * R.TICKS_PER_DAY, 14 * R.TICKS_PER_DAY):
            inner, outer = band(state["tiles"], 0, 7), band(state["tiles"], 16, 23)
            if state["tick"] == 3 * R.TICKS_PER_DAY and not outer:  # the edge still closed (v8)
                outer = band(state["tiles"], 8, 15)
            assert inner and outer and median(inner) > median(outer), (seed, state["tick"])
