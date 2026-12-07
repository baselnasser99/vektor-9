"""Golden outputs: the simulation's results at fixed seeds and ticks, recorded per SIM_VERSION.

If a change to sim/ makes these tests fail, either it changed the city by accident (fix it), or on
purpose: bump SIM_VERSION in sim/rules.py and record the new outputs (ADR-0013) with

    uv run python -m tests.test_golden --write
"""

import hashlib
import json
import random
import sys
from functools import cache
from pathlib import Path

import pytest

import sim.step as S
from sim import rules as R
from sim.rng import choice, randint, randrange
from sim.state import BLOCKS, apply_power, new_city, new_tile
from sim.step import step, tick_rng

GOLDEN = Path(__file__).parent / "golden" / f"sim-v{R.SIM_VERSION}.json"
# What is compared: the city itself. "schema" and "sim" are labels, so a format change that keeps
# the city the same does not touch these files, and a rules change cannot hide behind one. Each file
# lists its fields; "extent" from version 7 (ADR-0021).
FIELDS = ("seed", "tick", "size", "plan", "tiles", "power", "extent", "events", "mark_ids")
DAY = R.TICKS_PER_DAY


def chaotic_city(seed):
    """Any mix of tiles in any valid state, dense enough for decline, redevelopment, overcrowding
    and new plants on the first day. Frozen: changing it changes the golden file."""
    rng = random.Random(seed)
    tiles = []
    for _ in range(R.SIZE * R.SIZE):
        kind = choice(rng, R.KINDS)
        target = randint(rng, 1, R.FLOORS_MAX) if kind in ("build", "house") else 0
        floors = randrange(rng, target) if kind == "build" else target
        people = randint(rng, 0, floors * R.PEOPLE_PER_FLOOR * 2) if kind == "house" else 0
        tiles.append(new_tile(kind, rng, floors, target, people))
    return {**new_city(seed), "tiles": tiles, "power": apply_power(tiles)}


def lone_market(seed):
    """A new city with an extra market on the first open lot of the top row, far from any house,
    so it closes. Frozen like chaotic_city."""
    city = new_city(seed)
    tiles = [dict(t) for t in city["tiles"]]
    i = next(i for i in range(R.SIZE) if tiles[i]["k"] == "lot")
    tiles[i] = new_tile("market", random.Random(seed))
    return {**city, "tiles": tiles, "power": apply_power(tiles)}


def visitor_marks(state):
    """Marks for the next tick: commissions on the first two lots on open land (all land before
    version 7), one repeated, one malformed."""
    tiles, extent = state["tiles"], state["extent"]
    lots = [i for i, t in enumerate(tiles) if t["k"] == "lot" and extent[BLOCKS[i]] >= 0][:2]
    t = state["tick"]
    marks = [
        {"id": f"m{t}-{i}", "kind": "commission", "x": i % R.SIZE, "y": i // R.SIZE} for i in lots
    ]
    return [*marks, *marks[:1], {"id": "bad", "kind": "nuke", "x": 0, "y": 0}]


# name: (start, ticks to run, checkpoints, whether visitors leave marks)
CASES = {
    "seed7-day": (lambda: new_city(7), DAY, (0, 1, 12, 96, DAY), False),
    "seed3-day": (lambda: new_city(3), DAY, (0, 1, 12, 96, DAY), False),
    "seed11-day": (lambda: new_city(11), DAY, (0, 1, 12, 96, DAY), False),
    "seed7-3days": (lambda: new_city(7), 3 * DAY, (DAY - 1, DAY, DAY + 1, 2 * DAY, 3 * DAY), False),
    "seed5-marks": (lambda: new_city(5), 24, (1, 2, 12, 24), True),
    "chaotic-seed2": (lambda: chaotic_city(2), 48, (0, 1, 12, 48), False),
    "seed9-lone-market": (lambda: lone_market(9), 48, (0, 48), False),
    # Inside the catch-up's fade (version 6), the only case past maturity.
    "seed7-fade": (lambda: new_city(7), 8 * DAY, (8 * DAY,), False),
    # Either side of seed 7's first stages (version 7): the gap at 144, the trigger at 288, and
    # past where a two-day net would open the next (432; the trigger opens it at 634).
    "seed7-stages": (lambda: new_city(7), 440, (143, 144, 145, 287, 288, 289, 440), False),
}


def digest(state, fields=FIELDS):
    """SHA-256 of each compared field, as canonical JSON."""
    canon = lambda v: json.dumps(v, sort_keys=True, separators=(",", ":")).encode()  # noqa: E731
    return {f: hashlib.sha256(canon(state[f])).hexdigest() for f in fields}


def older(version):
    """An older version's recorded file: its cases and the fields it compared."""
    data = json.loads((GOLDEN.parent / f"sim-v{version}.json").read_text())
    return data["cases"], tuple(data["fields"])


def run(case, fields=FIELDS):
    start, ticks, checkpoints, marked = CASES[case]
    state, out, kinds = start(), {}, set()
    for _ in range(ticks + 1):
        if state["tick"] in checkpoints:
            out[str(state["tick"])] = digest(state, fields)
        if state["tick"] == ticks:
            break
        state, events = step(state, visitor_marks(state) if marked else [], tick_rng(state))
        kinds.update(e["kind"] for e in events)
    return out, sorted(kinds)


@cache
def current():
    return {case: run(case) for case in CASES}


def recorded():
    if not GOLDEN.exists():
        pytest.fail(f"no golden outputs for SIM_VERSION {R.SIM_VERSION}: record them with "
                    "`uv run python -m tests.test_golden --write` (ADR-0013)")  # fmt: skip
    return json.loads(GOLDEN.read_text())


def python_version():
    return f"{sys.version_info.major}.{sys.version_info.minor}"


@pytest.mark.parametrize("case", CASES)
def test_simulation_matches_its_golden_outputs(case):
    golden = recorded()
    assert golden["sim"] == R.SIM_VERSION
    outputs, _ = current()[case]
    wrong = [
        f"tick {tick} {field}"
        for tick, fields in golden["cases"][case].items()
        for field, sha in fields.items()
        if outputs[tick][field] != sha
    ]
    assert not wrong, (
        f"{case}: {', '.join(wrong)} differ from SIM_VERSION {R.SIM_VERSION} "
        f"(recorded on Python {golden['python']}, running {python_version()}). If the change is "
        "intended, bump SIM_VERSION and record new outputs (ADR-0013)."
    )


def test_golden_cases_cover_every_event_kind():
    kinds = set().union(*(kinds for _, kinds in current().values()))
    assert kinds == set(R.EVENT_KINDS)


@pytest.mark.parametrize(
    "name, value, case, tick",
    [
        ("START_HOUSE_CHANCE", 0.5, "seed7-day", "0"),  # the starting city
        ("GROWTH", R.GROWTH + 1, "seed7-day", "12"),  # a per-tick rule
        ("BUILD_CHANCE", R.BUILD_CHANCE * 2, "seed3-day", "96"),
        ("REDEVELOP_CHANCE", R.REDEVELOP_CHANCE * 3, "chaotic-seed2", "48"),
        ("FRONT_BUILD", R.FRONT_BUILD * 2, "seed3-day", "96"),  # the growth weights (ADR-0015)
        ("YOUNG_CEILING", R.YOUNG_CEILING + 4, "seed7-day", "96"),  # the maturity ceiling
        ("EDGE_LAG", R.EDGE_LAG + 8, "seed7-day", "96"),
        ("CATCH_UP_CHANCE", R.CATCH_UP_CHANCE * 2, "seed7-3days", "576"),
        # By day 8 only the start blocks are in the fade (block ages, version 7): end it at once.
        ("CATCH_UP_FADE_TICKS", 1, "seed7-fade", str(8 * DAY)),
        ("GENESIS_RADIUS", R.GENESIS_RADIUS - 1, "seed7-day", "0"),  # the extent (ADR-0021)
        ("EXTENT_TRIGGER", 0.9, "seed7-stages", "289"),
        ("EXTENT_MIN_GAP", 100, "seed7-stages", "143"),
        ("EXTENT_STALL_TICKS", 5, "seed7-stages", "440"),
        ("EXTENT_RING", 0, "seed7-stages", "440"),  # inside out (version 8)
        ("EXTENT_FRONT", 1, "seed7-stages", "440"),
        ("EXTENT_JITTER", 3, "seed7-stages", "440"),  # enough to skip a ring
        ("EXTENT_HOLES", False, "seed7-3days", "864"),  # seed 7 leaves its first hole by day 3
    ],
)
def test_golden_outputs_catch_a_rule_change(monkeypatch, name, value, case, tick):
    golden = recorded()["cases"][case][tick]
    monkeypatch.setattr(R, name, value)
    outputs, _ = run(case)
    assert outputs[tick] != golden


def test_golden_outputs_catch_another_extent_generator(monkeypatch):
    """The stage draws come from their own generator: another one opens other blocks."""
    golden = recorded()["cases"]["seed7-stages"]["145"]
    monkeypatch.setattr(S, "extent_rng", lambda seed, tick: random.Random(f"{seed}:other:{tick}"))
    outputs, _ = run("seed7-stages")
    assert outputs["145"]["extent"] != golden["extent"]


@pytest.mark.parametrize(
    "name, value, case, tick",
    [
        ("CENTRE_FLOORS", R.CENTRE_FLOORS + 4, "seed7-day", "96"),
        ("EDGE_FLOORS", R.EDGE_FLOORS - 4, "chaotic-seed2", "48"),
        ("OLD_TOWN_FLOORS", (30, 30), "chaotic-seed2", "48"),  # the only case reaching it
    ],
)
def test_older_golden_outputs_catch_a_masked_rule_change(monkeypatch, name, value, case, tick):
    """The young ceiling (version 6) masks these rules in every golden case's first three days, so
    they are caught with the ceiling switched off, against version 5's outputs."""
    cases, fields = older(5)
    golden = cases[case][tick]
    for n, v in {**MATURITY_NEUTRAL, name: value}.items():
        monkeypatch.setattr(R, n, v)
    outputs, _ = run(case, fields)
    assert outputs[tick] != golden


# The stage score of version 7 and no hole rule: version 7's extent.
INSIDE_OUT_NEUTRAL = {
    "EXTENT_RING": 0,
    "EXTENT_FRONT": 1,
    "EXTENT_JITTER": 1,
    "EXTENT_HOLES": False,
}
# The extent and genesis at the values that switch them off: version 6's city.
EXTENT_NEUTRAL = {"EXTENT_START": 6, "GENESIS_RADIUS": R.START_RADIUS, "PLAZA_MARKETS": False}
# The growth weights and landmark clearance at the values that switch them off (sim/rules.py):
# version 3's growth.
# The old-town caps at the values that switch them off: version 4's growth.
# The maturity ceiling switched off: version 5's growth.
MATURITY_NEUTRAL = {"MATURE_TICKS": 0, **EXTENT_NEUTRAL}
OLD_TOWN_NEUTRAL = {"OLD_TOWN_FLOORS": (R.FLOORS_MAX, R.FLOORS_MAX),
                    "OLD_TOWN_TALL": (R.FLOORS_MAX, R.FLOORS_MAX)}  # fmt: skip
NEUTRAL = {"FRONT_BUILD": 0, "CENTRE_BUILD": 0, "FRONT_FLOORS": 0, "CENTRE_FLOORS": 0,
           "CENTRE_LOW": 0, "EDGE_FLOORS": R.FLOORS_MAX,
           "TOWER_CLEAR_RADIUS": 0, "HQ_CLEAR_RADIUS": 0, **OLD_TOWN_NEUTRAL,
           **MATURITY_NEUTRAL}  # fmt: skip


def test_neutral_weights_reproduce_version_3(monkeypatch):
    """Version 4 only adds weights to version 3's growth (ADR-0015): switched off, every golden
    case gives version 3's recorded outputs, digest for digest."""
    v3, fields = older(3)
    for name, value in NEUTRAL.items():
        monkeypatch.setattr(R, name, value)
    assert {case: run(case, fields)[0] for case in v3} == v3


def test_neutral_old_town_reproduces_version_4(monkeypatch):
    """Version 5 only caps the old town's heights (ADR-0015): switched off, every golden case gives
    version 4's recorded outputs, digest for digest, so nothing else in the rules moved."""
    v4, fields = older(4)
    for name, value in {**OLD_TOWN_NEUTRAL, **MATURITY_NEUTRAL}.items():
        monkeypatch.setattr(R, name, value)
    assert {case: run(case, fields)[0] for case in v4} == v4


def test_neutral_maturity_reproduces_version_5(monkeypatch):
    """Version 6 only adds the maturity ceiling and its catch-up rebuilds (ADR-0015): switched off,
    every golden case gives version 5's recorded outputs, digest for digest."""
    v5, fields = older(5)
    for name, value in MATURITY_NEUTRAL.items():
        monkeypatch.setattr(R, name, value)
    assert {case: run(case, fields)[0] for case in v5} == v5


def test_neutral_extent_reproduces_version_6(monkeypatch):
    """Version 7 only adds the extent and moves genesis (ADR-0021): with every block open at
    genesis and version 6's genesis, every golden case gives version 6's recorded outputs, digest
    for digest, so block ages equal the city's and nothing else in the rules moved."""
    v6, fields = older(6)
    for name, value in EXTENT_NEUTRAL.items():
        monkeypatch.setattr(R, name, value)
    assert {case: run(case, fields)[0] for case in v6} == v6


def test_neutral_inside_out_reproduces_version_7(monkeypatch):
    """Version 8 only changes the stage order (holes first, ring by ring): with version 7's score
    and no hole rule, every golden case gives version 7's recorded outputs, digest for digest."""
    v7, fields = older(7)
    for name, value in INSIDE_OUT_NEUTRAL.items():
        monkeypatch.setattr(R, name, value)
    assert {case: run(case, fields)[0] for case in v7} == v7


def write(force=False):
    if GOLDEN.exists() and not force:
        sys.exit(f"{GOLDEN} exists: a released version's outputs never change. Bump SIM_VERSION.")
    data = {
        "sim": R.SIM_VERSION,
        "python": python_version(),
        "fields": list(FIELDS),
        "cases": {case: outputs for case, (outputs, _) in current().items()},
    }
    GOLDEN.parent.mkdir(exist_ok=True)
    GOLDEN.write_text(json.dumps(data, indent=1) + "\n")
    print(f"wrote {GOLDEN}")


if __name__ == "__main__":
    if "--write" not in sys.argv:
        sys.exit("usage: uv run python -m tests.test_golden --write")
    write(force="--force" in sys.argv)
