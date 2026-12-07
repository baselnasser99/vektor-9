"""One tick of the city: step(state, marks, rng) -> (new_state, events). Pure and deterministic."""

import random
from functools import cache

from sim import rules as R
from sim.cycles import blackout_window, wave
from sim.rng import choice, randint
from sim.state import (
    BLOCKS,
    BLOCKS_WIDE,
    BUILT,
    N_BLOCKS,
    SECTORS,
    apply_power,
    block_neighbours,
    block_ring,
    block_room,
    chebyshev,
    counter,
    is_count,
    near,
    new_tile,
    old_town,
    old_town_caps,
    open_terrain_blocks,
    power_grid,
    sector,
    xy,
)


def tick_rng(state):
    """The rng for the tick after `state`, so any tick can be replayed from its snapshot alone."""
    return random.Random(f"{state['seed']}:{state['tick'] + 1}")


def resume_error(state):
    """Why this code must not advance `state`, or None (ADR-0013). validate() says whether a
    snapshot is well formed; this says whether these rules may continue it. Older rules versions may
    be continued: the next tick records the new version. Newer rules or another schema are refused,
    so rules versions are never mixed silently."""
    if state.get("schema") != R.SCHEMA:
        return f"snapshot schema {state.get('schema')!r}; this code advances schema {R.SCHEMA}"
    sim = state.get("sim")
    if not (is_count(sim) and 1 <= sim <= R.SIM_VERSION):
        return f"snapshot from simulation version {sim!r}; this code runs version {R.SIM_VERSION}"
    return None


def mark_error(mark):
    """Return why a visitor mark is malformed, or None. Lot availability is checked in step()."""
    if not isinstance(mark, dict):
        return "mark must be an object"
    mid = mark.get("id")
    if not isinstance(mid, str) or not 0 < len(mid) <= R.MARK_ID_MAX_LEN:
        return "bad id"
    if mark.get("kind") not in R.MARK_KINDS:
        return "bad kind"
    for key in ("x", "y"):
        if not (is_count(mark.get(key)) and mark[key] < R.SIZE):
            return f"bad {key}"
    return None


def event(kind, x, y):
    return {"kind": kind, "sector": sector(x, y), "x": x, "y": y}


# Ring of every tile index: its Chebyshev distance from the centre in tiles, 0 for the centre four.
RINGS = [
    max(abs(2 * x + 1 - R.SIZE), abs(2 * y + 1 - R.SIZE)) // 2 for x, y in map(xy, range(R.SIZE**2))
]


def outside(x, y, rect):
    """Chebyshev distance in tiles from (x, y) to the rectangle (x0, y0, x1, y1); 0 inside."""
    x0, y0, x1, y1 = rect
    return max(x0 - x, x - x1, y0 - y, y - y1, 0)


@cache
def _weights(backbone, campus, arterial, minor, reach, front_build, centre_build, clear, town):
    best = {}  # tile index: the strongest backbone role it faces
    for along, at, role in backbone:
        for i in range(R.SIZE**2):
            # A corridor along x on boundary `at` is faced by rows at - 1 and at; along y, columns.
            if xy(i)[1 if along == "x" else 0] in (at - 1, at) and best.get(i) != "boulevard":
                best[i] = role
    c0, h = R.SIZE // 2, R.HUB_PLAZA
    plaza = (c0 - h, c0 - h, c0 + h - 1, c0 + h - 1)  # sim.state.hub_plaza's tiles
    (tower_r, tower_cap), (hq_r, hq_cap) = clear
    caps = old_town_caps(*town[:2])  # town's constants are in the key so a changed rule recomputes
    out = []
    for i, ring in enumerate(RINGS):
        f = {"boulevard": 1, "arterial": arterial}.get(best.get(i), minor)
        c = max(0, 1 - ring / reach)
        top = R.FLOORS_MAX
        for rect, radius, cap in ((plaza, tower_r, tower_cap), (campus, hq_r, hq_cap)):
            if 0 < outside(*xy(i), rect) <= radius:
                top = min(top, cap)
        top = min(top, caps.get(i, top))
        out.append((f, c, 1 + front_build * f + centre_build * c, top))
    return tuple(out)


@cache
def _old_town(seed, sites):
    """old_town, cached: it lays the seed's terrain, too slow for every tick."""
    return old_town(seed, {"sites": [dict(s) for s in sites]})


def weights(plan, seed):
    """(F, C, growth factor, highest envelope) for every tile index: its frontage on the plan's
    backbone, its centrality, what its build chance is multiplied by, and the landmark clearance
    and old-town cap over its envelope (ADR-0015). Cached per plan, seed and constants, so a tick
    pays for one lookup."""
    backbone = tuple((b["along"], b["at"], b["role"]) for b in plan["backbone"])
    sites = [s for s in plan["sites"] if s["use"] in ("hq", "court")]
    campus = (min(s["x0"] for s in sites), min(s["y0"] for s in sites),
              max(s["x1"] for s in sites), max(s["y1"] for s in sites))  # fmt: skip
    clear = ((R.TOWER_CLEAR_RADIUS, int(R.TOWER_CLEAR_SHARE * R.TOWER_FLOORS)),
             (R.HQ_CLEAR_RADIUS, int(R.HQ_CLEAR_SHARE * R.HQ_FLOORS)))  # fmt: skip
    sites = tuple(tuple(sorted(s.items())) for s in plan["sites"])
    town = (_old_town(seed, sites), seed, R.OLD_TOWN_FLOORS, R.OLD_TOWN_TALL, R.OLD_TOWN_TALL_SHARE)
    return _weights(backbone, campus, R.ARTERIAL_SHARE, R.MINOR_SHARE, R.CENTRE_REACH,
                    R.FRONT_BUILD, R.CENTRE_BUILD, clear, town)  # fmt: skip


def maturity(tick):
    """An age as a share of MATURE_TICKS, 0 at genesis to 1 when mature (ADR-0015). Since version 7
    the age is the tile's block's, ticks since it opened (ADR-0021)."""
    return min(1, tick / R.MATURE_TICKS) if R.MATURE_TICKS else 1


def catch_up(tick):
    """The share of the catch-up rate at `tick`: 1 while the city is young, fading to 0 over
    CATCH_UP_FADE_TICKS from maturity; 0 with the maturity ceiling off."""
    if not R.MATURE_TICKS or tick >= R.MATURE_TICKS + R.CATCH_UP_FADE_TICKS:
        return 0
    return (
        min(1, 1 - (tick - R.MATURE_TICKS) / R.CATCH_UP_FADE_TICKS) if tick > R.MATURE_TICKS else 1
    )


def ceiling(tick, c=1):
    """The most floors a building commissioned at `tick` may aim at, at centrality `c`. Never falls;
    while the city is young it lags toward the edge, so the centre stays tallest."""
    m = maturity(tick)
    lag = int(R.EDGE_LAG * (1 - c) * (1 - m))
    return max(R.FLOORS_MIN + 2, R.YOUNG_CEILING + int((R.FLOORS_MAX - R.YOUNG_CEILING) * m) - lag)


def height_cap(x, y, tiles, w, tick):
    """Tallest a new building here may be: a few floors above its neighbors' average, more on the
    backbone and toward the centre, never above the envelope that falls toward the edge and stays
    below the landmarks near them, nor above the city's ceiling at its age."""
    f, c, _, top = w
    r = R.HEIGHT_RADIUS
    floors = [
        tiles[ny * R.SIZE + nx]["f"]
        for ny in range(max(0, y - r), min(R.SIZE, y + r + 1))
        for nx in range(max(0, x - r), min(R.SIZE, x + r + 1))
        if tiles[ny * R.SIZE + nx]["k"] == "house"
    ]
    avg = sum(floors) // len(floors) if floors else 0
    front = int(R.FRONT_FLOORS * f)
    # `top` is FLOORS_MAX, as before, so no building gets taller than any version has drawn, or a
    # landmark's clearance.
    envelope = min(top, R.EDGE_FLOORS + int((R.FLOORS_MAX - R.EDGE_FLOORS) * c) + front)
    wanted = avg + R.HEIGHT_STEP + front + int(R.CENTRE_FLOORS * c)
    return min(ceiling(tick, c), envelope, max(R.FLOORS_MIN + 2, wanted))


def new_build(x, y, tiles, rng, tick, w, age, low=None):
    """A building site commissioned at `tick` on a block `age` ticks old (ADR-0021)."""
    cap = height_cap(x, y, tiles, w, age)
    if low is None:
        low = min(cap, R.FLOORS_MIN + int(R.CENTRE_LOW * w[1] * maturity(age) ** 2))
    return new_tile("build", rng, target=randint(rng, low, cap), tick=tick)


@cache
def _block_frontage(weights_):
    """Each block's strongest frontage on the backbone (ADR-0015's F)."""
    front = [0] * N_BLOCKS
    for b, w in zip(BLOCKS, weights_, strict=True):
        front[b] = max(front[b], w[0])
    return tuple(front)


def extent_rng(seed, tick):
    """The generator for a stage opened at `tick`, apart from the tick's, so replay needs no more
    than the snapshot."""
    return random.Random(f"{seed}:extent:{tick}")


def next_extent(state, tiles, tick):
    """The extent after `tick` (ADR-0021). The next stage opens once built tiles reach
    EXTENT_TRIGGER of the lots on open land (terrain aside) and EXTENT_MIN_GAP ticks have passed
    since the last stage, or EXTENT_STALL_TICKS after it whatever the share: the best-scored
    EXTENT_GROW_SHARE of the frontier (the closed blocks touching open land), or every closed block
    once the frontier is under EXTENT_RAGGED, then the terrain blocks they touch. With EXTENT_HOLES,
    holes (closed blocks with 3 or 4 open neighbours) come first and any the stage leaves are filled
    (version 8). New blocks carry `tick` and take effect from the next tick."""
    extent = state["extent"]
    if min(extent) >= 0:
        return extent
    since = tick - max(extent)
    if since < R.EXTENT_MIN_GAP:
        return extent
    if since < R.EXTENT_STALL_TICKS:
        room = built = 0
        for b, t in zip(BLOCKS, tiles, strict=True):
            if extent[b] >= 0 and t["k"] not in R.TERRAIN:
                room += 1
                built += t["k"] in BUILT
        if built < R.EXTENT_TRIGGER * room:
            return extent
    extent = list(extent)
    frontier = [b for b in range(N_BLOCKS)
                if extent[b] < 0 and any(extent[n] >= 0 for n in block_neighbours(b))]  # fmt: skip
    if len(frontier) < R.EXTENT_RAGGED:
        opening = [b for b in range(N_BLOCKS) if extent[b] < 0]
    else:
        rng, rings = extent_rng(state["seed"], tick), BLOCKS_WIDE // 2
        front = _block_frontage(weights(state["plan"], state["seed"]))
        score = {b: R.EXTENT_FRONT * front[b] + R.EXTENT_CENTRE * (1 - block_ring(b) / rings)
                 + R.EXTENT_JITTER * rng.random() - R.EXTENT_RING * block_ring(b)
                 for b in frontier}  # fmt: skip
        k = max(R.EXTENT_GROW_MIN, round(R.EXTENT_GROW_SHARE * len(frontier)))
        holes = [b for b in frontier if R.EXTENT_HOLES and is_hole(extent, b)]
        rest = sorted((b for b in frontier if b not in holes), key=lambda b: -score[b])
        opening = holes + rest[: max(0, k - len(holes))]
    for b in opening:
        extent[b] = tick
    room = block_room(tiles)
    open_terrain_blocks(extent, room, tick)
    while R.EXTENT_HOLES and (left := [b for b in range(N_BLOCKS) if is_hole(extent, b)]):
        for b in left:  # holes this stage left: filled in it
            extent[b] = tick
        open_terrain_blocks(extent, room, tick)
    return extent


def is_hole(extent, b):
    """A closed block with 3 or 4 open neighbours (3 of 3 at the map's edge) (version 8)."""
    return extent[b] < 0 and sum(extent[n] >= 0 for n in block_neighbours(b)) >= 3


def built_percent(tiles):
    """Percent of each sector's buildable tiles (not terrain) that are built on, keyed by sector."""
    built, room = {}, {}
    for s, t in zip(SECTORS, tiles, strict=True):
        if t["k"] not in R.TERRAIN:
            built[s] = built.get(s, 0) + (t["k"] != "lot")
            room[s] = room.get(s, 0) + 1
    return {s: 100 * built.get(s, 0) // room[s] if s in room else 0 for s in sorted(set(SECTORS))}


def step(state, marks, rng):
    if why := resume_error(state):
        raise ValueError(f"cannot advance this snapshot: {why}")
    old = state["tiles"]
    tiles = [dict(t) for t in old]
    tick = state["tick"] + 1
    events = []
    # The extent (ADR-0021): closed land never builds; each block's age, once a tick, stands in for
    # the city's in the ceiling, low end and catch-up of new buildings.
    extent = state["extent"]
    shut = [v < 0 for v in extent]
    block_age = [tick - v for v in extent]
    ages = [block_age[b] for b in BLOCKS]

    # Visitor marks: malformed ones are dropped, each valid ID is handled at most once.
    w = weights(state["plan"], state["seed"])
    seen = set(state["mark_ids"])
    mark_ids = list(state["mark_ids"])
    for m in marks:
        if mark_error(m) or m["id"] in seen:
            continue
        seen.add(m["id"])
        mark_ids.append(m["id"])
        i = m["y"] * R.SIZE + m["x"]
        if tiles[i]["k"] == "lot" and not shut[BLOCKS[i]]:
            tiles[i] = new_build(m["x"], m["y"], old, rng, tick, w[i], ages[i])
            events.append(event("commissioned", m["x"], m["y"]))

    # Growth and decay read last tick's layout and power: a change shows up for neighbors next tick.
    plants, serving, loads = power_grid(old)
    maxed = [plant_load >= R.PLANT_CAPACITY for plant_load in loads]
    built = built_percent(old)
    waves = {s: wave(state["seed"], s, tick) for s in built}
    booms = {s: w > R.BOOM for s, w in waves.items()}
    declines = {s: w < R.DECLINE and built[s] >= R.DECLINE_MIN_BUILT for s, w in waves.items()}
    markets_near, houses_near = counter(old, "market"), counter(old, "house")
    for i, t in enumerate(tiles):
        x, y = xy(i)
        s = SECTORS[i]
        powered = old[i]["on"]
        has_market = markets_near(x, y, R.MARKET_RADIUS) > 0
        can_grow = powered and serving[i] is not None and not maxed[serving[i]]
        booming, declining = booms[s], declines[s]
        k = t["k"]
        if k == "lot" and shut[BLOCKS[i]]:
            continue  # closed land: no draw is made for it
        if k == "lot":
            chance = R.BUILD_CHANCE * (R.BOOM_BUILD_BONUS if booming else 1) * w[i][2]
            if can_grow and not declining and rng.random() < chance and has_market:
                tiles[i] = new_build(x, y, old, rng, tick, w[i], ages[i])
            elif (
                rng.random() < R.MARKET_OPEN_CHANCE
                and not has_market
                and houses_near(x, y, R.MARKET_RADIUS) >= R.MARKET_OPEN_HOUSES
            ):
                tiles[i] = new_tile("market", rng, tick=tick)
                events.append(event("market_opened", x, y))
        elif k == "build":
            if powered:
                t["f"] += 1
                if t["f"] >= t["t"]:
                    t.update(k="house", f=t["t"], p=0, b=tick)
                    if t["t"] >= R.TALL:
                        events.append(event("topped_out", x, y))
        elif k == "house":
            if not powered:
                t["p"] = max(0, t["p"] - R.DECAY)
            elif declining:
                t["p"] = max(0, t["p"] - R.DECLINE_LOSS)
            elif can_grow and has_market:
                t["p"] = min(t["f"] * R.PEOPLE_PER_FLOOR, t["p"] + randint(rng, 0, R.GROWTH))
            if t["p"] > t["f"] * R.PEOPLE_PER_FLOOR:
                if rng.random() < R.OVERCROWD_DECAY_CHANCE:
                    t["f"] -= 1
                    t["p"] = max(0, t["p"] - R.PEOPLE_PER_FLOOR)
            elif (
                t["p"] == 0
                and (declining or not has_market)
                and rng.random() < R.EMPTY_DECAY_CHANCE
            ):
                t["f"] -= 1
            if t["f"] == 0:
                tiles[i] = new_tile("lot", rng, tick=tick)
                events.append(event("collapse", x, y))
            elif can_grow and not declining:
                chance = R.REDEVELOP_CHANCE if built[s] >= R.REDEVELOP_BUILT else 0
                age = ages[i]
                young = maturity(age) < 1
                cap = height_cap(x, y, old, w[i], age) if chance or young else 0
                fade = catch_up(age) if young or chance else 0  # from maturity, busy sectors only
                if fade and cap - t["f"] >= R.CATCH_UP_GAP:  # houses climb with the ceiling
                    chance = max(chance, R.CATCH_UP_CHANCE * fade * (cap - t["f"]))
                if chance and rng.random() < chance and cap >= t["f"] + 2:
                    tiles[i] = new_build(x, y, old, rng, tick, w[i], age, low=t["f"] + 2)
        elif k == "market":
            if not houses_near(x, y, R.MARKET_RADIUS) and rng.random() < R.MARKET_CLOSE_CHANCE:
                tiles[i] = new_tile("lot", rng, tick=tick)
                events.append(event("market_closed", x, y))

    # A strained plant gets a new neighbor at the city's edge, extending where the city can grow.
    strained = [
        j for j, plant_load in enumerate(loads) if plant_load >= R.PLANT_STRAIN * R.PLANT_CAPACITY
    ]
    if strained and rng.random() < R.PLANT_BUILD_CHANCE:
        hub = xy(plants[max(strained, key=lambda j: loads[j])])
        plant_xy = [xy(i) for i in plants]
        spots = [
            i
            for i, t in enumerate(tiles)
            if t["k"] == "lot"
            and not shut[BLOCKS[i]]
            and chebyshev(*xy(i), *hub) <= R.PLANT_REACH
            and not near(*xy(i), plant_xy, R.PLANT_SPACING - 1)
            and houses_near(*xy(i), 1)
        ]
        if spots:
            i = choice(rng, spots)
            tiles[i] = new_tile("plant", rng, tick=tick)
            events.append(event("plant_opened", *xy(i)))

    extent = next_extent(state, tiles, tick)

    # Scheduled blackout: the most loaded plant goes dark for the whole window.
    dark = None
    in_window, first = blackout_window(state["seed"], tick)
    if in_window and plants:
        still_dark = [i for i in plants if not old[i]["on"]]
        dark = still_dark[0] if still_dark and not first else plants[loads.index(max(loads))]
    power = apply_power(tiles, dark)
    for i in plants:
        if tiles[i]["on"] != old[i]["on"]:
            events.append(event("power_restored" if tiles[i]["on"] else "blackout", *xy(i)))

    new_state = {
        **state,
        "sim": R.SIM_VERSION,  # the rules that made this tick, not the ones that made the last
        "tick": tick,
        "tiles": tiles,
        "power": power,
        "extent": extent,
        "events": events,
        "mark_ids": mark_ids[-R.MARK_IDS_KEEP :],
    }
    return new_state, events
