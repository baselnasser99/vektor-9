"""The low-rise old town (ADR-0015, SIM_VERSION 5)."""

import random

import pytest

from sim import rules as R
from sim.state import interchange, market_quarter, new_city, old_town, old_town_caps, site_tiles, xy
from sim.step import step, tick_rng
from tests.test_golden import OLD_TOWN_NEUTRAL

RENDERER_OLD_STYLE = 16  # web/src/families.js: the old style needs fewer floors than this
S = R.SIZE // R.BLOCK
CORNERS = (
    (1, 1),
    (S - 2, 1),
    (1, S - 2),
    (S - 2, S - 2),
)  # the middle ring's corner sectors, row order
CENTRE = {(sx, sy) for sx in (S // 2 - 1, S // 2) for sy in (S // 2 - 1, S // 2)}


def inside(i, town):
    x, y = xy(i)
    return town[0] <= x <= town[2] and town[1] <= y <= town[3]


def renderers_pick(tiles, seed):
    """web/src/city.js cityLayout's old town, read from a snapshot's tiles the way it reads them:
    the market quarter is the quarter touching the centre with no road or site tile; of the
    corner sectors outside it with no road, site, rail or works tile, the least terrain, then
    (k + seed) % 4."""

    def rect(sx, sy, w):
        return (sx * R.BLOCK, sy * R.BLOCK, (sx + w) * R.BLOCK - 1, (sy + w) * R.BLOCK - 1)

    def kinds(r):
        return [t["k"] for i, t in enumerate(tiles) if inside(i, r)]

    m = S // 2
    market = [
        r
        for sy in (m - 2, m)
        for sx in (m - 2, m)
        if not {"road", "site"} & set(kinds(r := rect(sx, sy, 2)))
    ]
    assert len(market) == 1
    open_ = [
        (sum(k in TERRAIN for k in kinds(r)), (k + seed) % 4, r)
        for k, (sx, sy) in enumerate(CORNERS)
        if not inside(sy * R.BLOCK * R.SIZE + sx * R.BLOCK, market[0])
        and not {"road", "site", "rail", "works"} & set(kinds(r := rect(sx, sy, 1)))
    ]
    return min(open_)[2], len(open_)


TERRAIN = ("rail", "park", "works", "road", "site")  # web/src/world.js TERRAIN


@pytest.mark.parametrize("seed", range(100))
def test_the_old_town_is_the_renderers_corner_sector(seed):
    """The sim's old town is the renderer's: one middle-ring corner sector, in no centre sector and
    meeting none along a street, outside the market quarter, with no reserved tile, and the pick
    was made from at least two candidates."""
    city = new_city(seed)
    town = old_town(seed, city["plan"])
    pick, candidates = renderers_pick(city["tiles"], seed)
    assert town == pick and candidates >= 2
    sx, sy = town[0] // R.BLOCK, town[1] // R.BLOCK
    assert (sx, sy) in CORNERS and town[2] - town[0] == town[3] - town[1] == R.BLOCK - 1
    assert all(abs(sx - cx) + abs(sy - cy) > 1 for cx, cy in CENTRE)  # diagonal at most
    reserved = {*interchange(), *site_tiles(city["plan"])}
    assert not any(inside(i, town) for i in reserved)
    assert not any(
        inside(i, town) and t["k"] in ("rail", "works") for i, t in enumerate(city["tiles"])
    )
    assert not any(
        inside(i, market_quarter(city["plan"])) for i in range(R.SIZE**2) if inside(i, town)
    )


@pytest.mark.parametrize("seed", [7, 3])
def test_the_renderers_pick_holds_for_the_life_of_the_city(seed):
    """The renderer reads terrain from each snapshot, so it must find the same sector every tick
    (sampled every 36 ticks over three days)."""
    state = new_city(seed)
    town = old_town(seed, state["plan"])
    for tick in range(3 * R.TICKS_PER_DAY + 1):
        if tick % 36 == 0:
            assert renderers_pick(state["tiles"], seed)[0] == town, tick
        state, _ = step(state, [], tick_rng(state))


def test_caps_follow_the_low_rise_profile():
    """Most caps between 3 and 8 floors, a few up to 12, none at 14 or more, so every old-town
    building stays under the renderer's old-style limit. Fixed per seed, different between seeds."""
    caps = {s: old_town_caps(old_town(s, new_city(s)["plan"]), s) for s in range(20)}
    every = [f for c in caps.values() for f in c.values()]
    assert len(every) == 20 * R.BLOCK**2
    assert min(every) >= 3 and max(every) <= 12 < 14 < RENDERER_OLD_STYLE
    low = sum(3 <= f <= 8 for f in every) / len(every)
    assert 0.8 < low < 0.9  # OLD_TOWN_TALL_SHARE 0.15
    assert caps[7] == old_town_caps(old_town(7, new_city(7)["plan"]), 7)
    assert caps[7] != caps[3]


@pytest.mark.parametrize("seed", [7, 3, 11])
def test_no_old_town_building_rises_above_its_cap(seed):
    """Over fourteen days from a new city, no house or building site in the old town has, or aims
    at, more floors than its tile's cap. (Fourteen, not seven: under the maturity ceiling, version
    6, seed 7's old town has no house before tick 3000.)"""
    state = new_city(seed)
    caps = old_town_caps(old_town(seed, state["plan"]), seed)
    for _ in range(14 * R.TICKS_PER_DAY + 1):
        for i, cap in caps.items():
            t = state["tiles"][i]
            assert t["k"] not in ("build", "house") or max(t["f"], t["t"]) <= cap, (seed, i, t)
        state, _ = step(state, [], tick_rng(state))
    assert sum(state["tiles"][i]["k"] == "house" for i in caps) > 20  # the old town did grow


class Counted(random.Random):
    """A tick rng that counts its draws (sim/rng.py builds every draw on random() alone)."""

    def __init__(self, seed):
        super().__init__(seed)
        self.draws = 0

    def random(self):
        self.draws += 1
        return super().random()


def test_outside_the_old_town_a_tick_is_version_4s(monkeypatch):
    """From the same state, a version 5 tick and a version 4 tick leave every tile outside the old
    town the same whenever both made the same number of draws. They can differ only when an old-town
    rebuild that version 4 allows is refused, which skips its two draws and shifts every later draw
    of that tick (one rng per tick, in row order). Runs never stay identical: old-town floors also
    reach neighbours through height_cap's average, and population through plant loads."""
    state, same = new_city(7), 0
    town = old_town(7, state["plan"])
    ticks = R.TICKS_PER_DAY
    for _ in range(ticks):
        v5_rng = Counted(f"{state['seed']}:{state['tick'] + 1}")
        v5, _ = step(state, [], v5_rng)
        with monkeypatch.context() as m:
            for name, value in OLD_TOWN_NEUTRAL.items():
                m.setattr(R, name, value)
            v4_rng = Counted(f"{state['seed']}:{state['tick'] + 1}")
            v4, _ = step(state, [], v4_rng)
        if v5_rng.draws == v4_rng.draws:
            same += 1
            outside = [i for i in range(R.SIZE**2) if not inside(i, town)]
            assert [v5["tiles"][i] for i in outside] == [v4["tiles"][i] for i in outside]
        state = v5
    assert same > 0.9 * ticks
