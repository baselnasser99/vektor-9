"""The city extent: land opens in stages of blocks from the centre (ADR-0021, SIM_VERSION 7), from
the inside out (SIM_VERSION 8)."""

import json

import pytest

from sim import rules as R
from sim.state import (
    BLOCKS,
    BUILT,
    N_BLOCKS,
    block_neighbours,
    block_ring,
    block_room,
    new_city,
    open_terrain_blocks,
    validate,
    xy,
)
from sim.step import is_hole, next_extent, step, tick_rng

START = [b for b in range(N_BLOCKS) if block_ring(b) < R.EXTENT_START]
SEEDS = range(1, 25)


def run(state, ticks):
    for _ in range(ticks):
        state, _ = step(state, [], tick_rng(state))
    return state


@pytest.mark.parametrize("seed", SEEDS)
def test_genesis_sits_inside_the_start_blocks(seed):
    """Genesis markets stand one each side of the hub plaza, on one axis, so the whole start area
    is within their reach; no genesis house or market is outside the start blocks, and the only
    other open blocks at genesis are terrain touching them."""
    city = new_city(seed)
    assert not validate(city)
    tiles, extent = city["tiles"], city["extent"]
    c, h = R.SIZE // 2, R.HUB_PLAZA
    markets = sorted(xy(i) for i, t in enumerate(tiles) if t["k"] == "market")
    assert len(markets) == R.START_MARKETS == 2
    xs, ys = {x for x, _ in markets}, {y for _, y in markets}
    sides, middle = {c - h - 1, c + h}, {c - 1, c}
    assert xs == sides and ys <= middle or ys == sides and xs <= middle
    start_tiles = [i for i in range(R.SIZE**2) if BLOCKS[i] in START]
    assert all(any(max(abs(x - mx), abs(y - my)) <= R.MARKET_RADIUS for mx, my in markets)
               for x, y in map(xy, start_tiles))  # fmt: skip
    assert all(BLOCKS[i] in START for i, t in enumerate(tiles) if t["k"] in ("house", "market"))
    room = block_room(tiles)
    for b, v in enumerate(extent):
        assert v in (0, -1)
        if v == 0 and b not in START:
            assert not room[b] and any(extent[n] == 0 for n in block_neighbours(b))


@pytest.mark.parametrize("seed", [7, 3, 11])
def test_closed_land_never_builds(seed):
    """Over two weeks: the extent stays valid (open land connected round the start, nothing built on
    closed blocks), only ever grows, and a block opened at a tick starts nothing at that tick."""
    state = new_city(seed)
    before = state["extent"]
    stages = 0
    for _ in range(14 * R.TICKS_PER_DAY):
        state, _ = step(state, [], tick_rng(state))
        tick, tiles, extent = state["tick"], state["tiles"], state["extent"]
        assert all(v == w or w < 0 <= v == tick for v, w in zip(extent, before, strict=True))
        if extent != before:
            stages += 1
            new = {b for b, v in enumerate(extent) if v == tick}
            assert not any(t["b"] == tick and t["k"] in BUILT for i, t in enumerate(tiles)
                           if BLOCKS[i] in new), tick  # fmt: skip
        assert not any(t["k"] in BUILT and extent[BLOCKS[i]] < 0 for i, t in enumerate(tiles))
        assert not [b for b in range(N_BLOCKS) if is_hole(extent, b)], tick  # inside out (v8)
        if tick % R.TICKS_PER_DAY == 0:
            assert not validate(state), validate(state)[:3]
        before = extent
    assert stages >= 4 and min(state["extent"]) >= 0  # the map opened in stages, and filled


def opened(extent):
    return sum(v >= 0 for v in extent)


def with_built(city, n):
    """The city's tiles with the first `n` lots of its open land built and the rest empty."""
    tiles, extent = list(city["tiles"]), city["extent"]
    room = [i for i, t in enumerate(tiles) if extent[BLOCKS[i]] >= 0 and t["k"] not in R.TERRAIN]
    for j, i in enumerate(room):
        tiles[i] = {**tiles[i], "k": "house" if j < n else "lot"}
    return tiles, len(room)


def at_trigger(room):
    """The fewest built lots, of `room` on open land, that reach EXTENT_TRIGGER."""
    return next(n for n in range(room + 1) if n >= R.EXTENT_TRIGGER * room)


def test_the_net_opens_a_stage_after_exactly_the_stall_ticks():
    """With nothing built, the next stage opens EXTENT_STALL_TICKS after the last one, and not a
    tick earlier."""
    city = new_city(7)
    tiles, _ = with_built(city, 0)
    assert next_extent(city, tiles, R.EXTENT_STALL_TICKS - 1) is city["extent"]
    grown = next_extent(city, tiles, R.EXTENT_STALL_TICKS)
    assert opened(grown) > opened(city["extent"])
    assert {v for v in grown if v > 0} == {R.EXTENT_STALL_TICKS}


def test_no_stage_opens_within_the_minimum_gap():
    """Past the trigger, the next stage still waits EXTENT_MIN_GAP ticks after the last one."""
    city = new_city(7)
    tiles, _ = with_built(city, 10**6)
    assert next_extent(city, tiles, R.EXTENT_MIN_GAP - 1) is city["extent"]
    grown = next_extent(city, tiles, R.EXTENT_MIN_GAP)
    assert {v for v in grown if v > 0} == {R.EXTENT_MIN_GAP}


def test_the_trigger_opens_the_best_share_of_the_frontier():
    """Once built lots reach EXTENT_TRIGGER of all lots on open land, the next stage opens
    EXTENT_GROW_SHARE of the frontier (at least EXTENT_GROW_MIN), plus the terrain blocks it
    reaches; one built lot short, nothing opens."""
    city, tick = new_city(7), R.EXTENT_MIN_GAP
    extent = city["extent"]
    _, room = with_built(city, 0)
    under, _ = with_built(city, at_trigger(room) - 1)
    assert next_extent(city, under, tick) is extent
    tiles, _ = with_built(city, at_trigger(room))
    frontier = [b for b in range(N_BLOCKS)
                if extent[b] < 0 and any(extent[n] >= 0 for n in block_neighbours(b))]  # fmt: skip
    grown = next_extent(city, tiles, tick)
    new = [b for b, v in enumerate(grown) if v == tick]
    room_of = block_room(tiles)
    k = max(R.EXTENT_GROW_MIN, round(R.EXTENT_GROW_SHARE * len(frontier)))
    assert len([b for b in new if b in frontier and room_of[b]]) == k
    assert all(b in frontier or not room_of[b] for b in new)


def test_a_ragged_frontier_opens_whole():
    """Once fewer than EXTENT_RAGGED frontier blocks are left, the next stage opens every closed
    block."""
    city, tick = new_city(7), R.EXTENT_STALL_TICKS
    extent = [0] * N_BLOCKS
    for b in range(R.EXTENT_RAGGED - 1):  # along the top edge: each touches open land
        extent[b] = -1
    grown = next_extent({**city, "extent": extent}, city["tiles"], tick)
    assert min(grown) == 0 and grown[: R.EXTENT_RAGGED - 1] == [tick] * (R.EXTENT_RAGGED - 1)


def ring_of(r):
    """An extent with every block under ring r open and the rest closed."""
    return [0 if block_ring(b) < r else -1 for b in range(N_BLOCKS)]


def test_a_stage_opens_holes_first_and_leaves_none(monkeypatch):
    """A closed block with 3 open neighbours opens in the next stage before any other frontier
    block: here one its score alone leaves closed (found with the hole rule off). No stage leaves
    a hole."""
    city, tick = new_city(7), R.EXTENT_STALL_TICKS

    def stage(hole):  # rings 0 to 3 open, and the two ring-4 blocks either side of `hole`
        extent = ring_of(4)
        for n in block_neighbours(hole):
            if block_ring(n) == 4:
                extent[n] = 0
        state = {**city, "extent": extent}
        return extent, next_extent(state, with_built(state, 0)[0], tick)

    rim = [b for b in range(N_BLOCKS) if block_ring(b) == 4]
    candidates = [b for b in rim if is_hole(stage(b)[0], b)]
    with monkeypatch.context() as m:
        m.setattr(R, "EXTENT_HOLES", False)
        left = [b for b in candidates if stage(b)[1][b] < 0]
    assert left, "every candidate opens on its score alone: the case tests nothing"
    for hole in left:
        _, grown = stage(hole)
        assert grown[hole] == tick, hole
        assert not [b for b in range(N_BLOCKS) if is_hole(grown, b)]


def test_a_stage_takes_inner_rings_first():
    """Frontage and jitter only order a ring: no frontier block left closed is in a lower ring than
    a block the stage opened."""
    city, tick = new_city(11), R.EXTENT_STALL_TICKS
    extent = ring_of(2)
    for b in range(N_BLOCKS):  # a ragged frontier: two rings open on one side only
        if block_ring(b) in (2, 3) and b % 12 < 6:
            extent[b] = 0
    for b in range(N_BLOCKS):
        if is_hole(extent, b):
            extent[b] = 0
    frontier = [
        b
        for b in range(N_BLOCKS)
        if extent[b] < 0 and any(extent[n] >= 0 for n in block_neighbours(b))
    ]
    tiles, _ = with_built({**city, "extent": extent}, 0)
    grown = next_extent({**city, "extent": extent}, tiles, tick)
    room = block_room(tiles)
    new = [b for b in frontier if grown[b] == tick and room[b]]
    left = [b for b in frontier if grown[b] < 0]
    assert new and left and max(map(block_ring, new)) <= min(map(block_ring, left))


def test_terrain_blocks_open_only_when_they_touch_open_land():
    """A block with no buildable tile opens with the land it touches, in a chain, and waits while
    it touches none."""
    extent = [-1] * N_BLOCKS
    extent[0] = 0
    room = [1] * N_BLOCKS
    room[1] = room[2] = room[30] = 0  # a chain from the open corner, and one far off
    open_terrain_blocks(extent, room, 5)
    assert extent[:3] == [0, 5, 5] and extent[30] == -1 and opened(extent) == 3


def test_replay_from_a_snapshot_matches_the_continuous_run():
    """Across stage openings: a snapshot written mid-run and read back continues exactly as the
    run that never stopped, and the same seed gives the same history."""
    a = run(new_city(7), 150)
    b = run(json.loads(json.dumps(run(new_city(7), 75))), 75)
    assert a == b
    assert opened(a["extent"]) > opened(new_city(7)["extent"])  # stages opened on the way
