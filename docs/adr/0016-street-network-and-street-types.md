# ADR-0016: Street network and street types

**Status:** Accepted (2026-11-12)

Concept drawing: [`0016-concept.svg`](0016-concept.svg) (seed 7, today on the left and as proposed on the right; drawn, not built).

## Context

ADR-0009 and ADR-0010 built the street network: corridors between 4 x 4-tile blocks, a lane graph, signals and walkers. ADR-0015 then gave the simulation a fixed `plan`. It names the boulevard and the four main streets as the backbone and reserves the headquarters' site and court. Until now nobody has set out the street types as a catalogue, or measured what the traffic does on the v3 city.

This ADR measures the v3 network, proposes a catalogue of street types and a set of traffic fixes, and sorts every proposal into two classes:

- **(S)** changes what the simulation stores.
- **(R)** is renderer only.

It is a design pass. Nothing here is implemented.

Method. This pass applies the street-design and masterplan-design methods (hierarchy, cross-sections, junction types, traffic calming, streetscape, block and network structure) to a stylised city. Vektor-9 is not a real site. This ADR claims no compliance with any street standard and uses no real-world counts. Where a method asks for a real-world input, it uses one of the city's own measurements instead, and says which:

| The method asks for | This ADR uses |
|---|---|
| Average daily traffic | Cars passing a point per hour in the headless traffic (`tests/js/harness.mjs` `city()`) |
| Pedestrian volumes | The walking network's coverage. Walker counts were not measured (see Decisions, 2) |
| Land use | The simulation's tile kinds and `masterplan.js` roles |
| Density | Floors per tile, as measured in ADR-0015 |

The section "Which method shaped what" maps each decision to the section of the method it came from.

### Measured baseline

**Snapshots.** The v3 frozen fixtures `tests/fixtures/sim-v3-seed7-t288.json.gz` and `sim-v3-seed3-t288.json.gz`. On schema 6 the street layout depends only on the seed and the plan, not on the tick: corridor kinds, the old town and the headquarters' cut all come from fixed terrain and `plan`. Traffic density depends only on street kind. So tick 288 shows the same network as tick 4032.

**Commands.** Scratch scripts, run from the repository root and not committed. Each one imports the renderer's own modules through the test harness, so it holds no second copy of the layout rules.

- `node --import ./tests/js/three-loader.mjs <scratch>/baseline.mjs <fixture> 600` does the following:
  - **Network length.** It samples `kindAt` every metre along every corridor and both axes, leaving out junction boxes.
  - **Dead ends.** It applies the dead-end rule of `masterplan.test.mjs` (`deadEnds`).
  - **Walking network.** It measures the walking network from `people.js` `network()`.
  - **Traffic.** It builds the city with `city()`, warms the traffic up for 60 s, then steps it for 600 s at 0.1 s per step. It records two things:
    - Each car's entry into each lane link. Entries summed over a corridor's lanes and divided by its blocks give the cars passing a typical point on that corridor, in both directions.
    - Each car's continuous time below 0.2 m/s, and for every stop over 75 s, where the car stood and what move it was waiting to make.
  - Runs are deterministic: two runs gave identical counts.
- `<scratch>/density.mjs <fixtures>`: junction counts and density.
- `<scratch>/hq.mjs <fixtures>`: the crossing between the headquarters and the court.

**Thresholds.** A stop counts as *long* above 75 s. That is longer than any signal cycle in `life.js` `control()`:

- 40 s at a plain signal: 2 x (15 s green + 3 s amber + 2 s all-red).
- 64 s where a protected left phase runs.
- 74 s at the roundabout.

So a long stop means a car missed at least one whole cycle.

#### Street types in use today

The table gives each street's measured share of the network's centre-line length, junction boxes excluded. The total is 17,876 m on both seeds. Seed 7 comes first, then seed 3.

- **Cross-sections and traffic rules** come from `web/src/world.js` `STREETS`, `streets.js` (`lamps`, `block`, `roadNet`) and `life.js` (`control`). They are read from the code, not measured.
- **Car speed** is the same on every street type: each car draws a cruising speed of 9 to 16 m/s (32 to 58 km/h) when placed (`life.js`, `speed: 9 + rand() * 7`).

| Type (`STREETS` key) | Width | Lanes, lane 3.25 m | Sidewalk each side | Parking | Median | Lighting | Traffic rules | Share, seed 7 / 3 |
|---|---|---|---|---|---|---|---|---|
| Boulevard (`boulevard`) | 36 m | 3 + 3 | 6.5 m | none | 3.5 m planted, refuges at zebras | sodium lamps on both kerbs about every 40 m; lit studs at zebras | signals with a protected left phase; inner lane left only; shuttle stops; the roundabout at the tower | 5.4% / 5.4% |
| Avenue (`avenue`, the boulevard's second sector out) | 36 m | 2 + 2 | 6.5 m | none | 10 m, trees | as the boulevard | as the boulevard; outer lane merges where it narrows | 2.5% / 2.5% |
| Main street (`street`) | 21 m | 2 + 2 | 3.75 m | none | double centre line | both kerbs about every 40 m | signals; left turns permitted (they give way); shuttle stops | 15.5% / 15.5% |
| Ring road (`ring`) | 16 m | 1 + 1 | 2.5 m | 6 m bays in runs of three, both sides, about half filled | none | one kerb, alternating, about every 40 m | signal where it meets a main street, the boulevard or a walk; otherwise give way | 15.4% / 15.4% |
| Lane (`lane`, a 14 m line) | 14 m | 1 + 1 | 3.75 m | none | none | alternating | signal at main streets and walks; otherwise all-way give way | 3.8% / 7.7% |
| Local mid street (`local`) | 13 m | 1 + 1 | 3.25 m | none | none | alternating | all-way give way at other local streets | 13.8% / 14.9% |
| One-way mid street (`oneway`) | 13 m | 2, one way | 3.25 m | none | none | alternating | as local | 10.2% / 8.8% |
| Walk (`walk`, a 14 m line, or an old-town mid street) | 14 / 13 m | none | paved across | none | trees, planters, benches; food streets on about three in four long stretches | alternating | no cars; a walk crossing a car street gets lights with a walk phase | 16.5% / 13.0% |
| Service alley (`alley`, outer sectors' mid streets) | 6 m | none drawn, no cars | none | none | none | none | no cars | 15.2% / 15.2% |
| Built over (`none`: half-sector pocket squares and the headquarters' campus) | 13 m | none | paved | none | two trees (pocket squares) | none | no cars | 1.6% / 1.6% |

Corridor counts (one corridor per axis):

| | Seed 7 | Seed 3 |
|---|---|---|
| Ring road | 4 | 4 |
| Main street | 4 | 4 |
| Boulevard | 2 | 2 |
| Walk lines | 3 | 2 |
| Lane lines | 1 | 2 |
| Local mid streets | 5 | 5 |
| One-way mid streets | 3 | 3 |
| Alleys | 4 | 4 |

**Junctions** (measured):

- **Node types in the road graph.**
  - Seed 7: 70 signals, 38 give-way, 1 roundabout, 1 priority, 20 free (merges and splits at the interchange).
  - Seed 3: 69, 43, 1, 1 and 12.
- **Corridor crossings with three or more street arms** (walks and alleys count): 163 on seed 7 and 165 on seed 3 over 0.764 km², or 213 and 216 per km².
- **Crossings where three or more arms carry cars:** 80 on seed 7 (43 T, 37 four-way) and 90 on seed 3 (48 T, 42 four-way), or 105 and 118 per km².

#### Traffic (measured)

Cars in town: 870 on seed 7 and 910 on seed 3.

**Cars per hour past a typical point, both directions.** This is the stand-in for daily traffic. Mean per corridor type, with the range in brackets:

| Type | Seed 7 | Seed 3 |
|---|---|---|
| Main street | 656 (592-715) | 600 (558-632) |
| Boulevard | 656 (637-674) | 603 (526-680) |
| Ring road | 421 (356-535) | 423 (353-490) |
| Lane | 304 | 329 (280-377) |
| Local mid street | 209 (177-249) | 204 (149-255) |
| One-way mid street | 189 (156-246) | 173 (158-199) |
| Expressway median ramp | 48 | 80 |

Only the ratios carry meaning. The absolute numbers follow from how many cars `life.js` places per metre of lane (`EVERY`), not from any demand. Main street and boulevard are equal (1.0). The ring road is about 0.65 of them, the 14 m lanes 0.5, and the mid streets about 0.3.

**Stopped.** 25.1% (seed 7) and 25.6% (seed 3) of car-frames are below 0.2 m/s. That includes every normal wait at a red light.

**Long stops (over 75 s) in 10 minutes:**

| | Seed 7 | Seed 3 |
|---|---|---|
| Long stops | 42 | 124 |
| Of those, over 150 s | 11 | 23 |
| Longest | 211 s | 264 s |

Where they happen, as (x, z) in metres from the centre, with the approach:

- **Seed 7.** Mostly at the four corners where the main streets meet the ring road and leave town:
  - (292.5, 429), ring approach: 14 stops, up to 211 s.
  - (292.5, -292.5), main-street approach: 5.
  - (-429, 292.5), ring approach: 4.
  - Where main streets meet each other: 3.
- **Seed 3.**
  - Where main streets meet 14 m lanes and ring corners: (150, -292.5) 11 stops, up to 239 s; (-292.5, -429) 11; (80.5, -292.5) 10; (292.5, -429) 10, up to 264 s.
  - At give-way crossings of a lane or one-way street: (150, 80.5) 8 and 4; (80.5, 80.5) 5 and 4.

**Cause.** The car at the head of a long-stopped queue was waiting to turn left on 10 of 11 occasions on seed 7, and on 21 of 25 on seed 3. The cars behind it wanted to go straight or right: 20 of 24 on seed 7 and 68 of 87 on seed 3.

A permitted left turn gives way to oncoming traffic. While a steady oncoming stream lasts, the turning car stays at the stop line and holds every car behind it in a lane shared with straight-on traffic.

ADR-0009 says permitted lefts "clear at the end of the phase". The measurements show the head car still waiting at the stop line (not in the junction box) across several cycles. So that clearing applies only to cars already in the box. This is an inference from the measurements; the code path was not traced.

#### Dead ends (measured)

The test for a dead end is a crossing with exactly one car arm (the rule of `masterplan.test.mjs`):

- Seed 7: one, at (-80.5, -150).
- Seed 3: two, at (80.5, 150) and (219.5, 150).

All three have the same cause, read from `cityLayout`'s `closed` rule and confirmed by sampling `kindAt` along those corridors.

- A two-way mid street is built over for half a sector.
- The half it keeps ends at a 14 m line that is a walk, so it carries no cars there.
- The kept half becomes a one-block stub with cars at only one end.

ADR-0010's rule "at most one half per sector, so no stretch is left a dead end" assumes the crossing line carries cars, and a walk line does not. `life.js` drops dead-end lanes, so these stubs are drawn as streets with no traffic. The existing self-checks do not catch them. `masterplan.test.mjs` looks for dead ends only around the headquarters' approach.

#### Walkers (measured)

The walking network (`people.js` `network()`) has 140 corner nodes on both seeds:

| | Seed 7 | Seed 3 |
|---|---|---|
| Sidewalk links | 17,190 m | 17,190 m |
| All sidewalk on both sides of every street | 29,768 m | 29,744 m |
| Share walkers can use | 57.7% | 57.8% |
| Mid streets' sidewalks | 10,400 m | 10,376 m |
| Crossings | 104 | 98 |
| Links on at least one shortest route | 244 of 244 | 238 of 238 |

- Walkers have no link along any mid street's sidewalks; they only cross mid streets.
- Every link lies on at least one shortest route, so the network has no unused links.
- Walker counts per street were not measured.

#### CURRENT.md's open street items, checked on v3

- **"A pedestrian crossing between the HQ and the court": still present** (measured with `hq.mjs`).
  - **Seed 7.** The headquarters (columns 24-27, rows 9-14) and the court (columns 22-23) face each other across the avenue on the line of the mid street at z = -219.5. That mid street is paved over on both sides, and the avenue has no zebra there. The nearest walker crossings of the avenue are at the next lines either way, z = -150 and z = -292.5, whose centre lines are 69.5 m and 73 m from the headquarters' line.
  - **Seed 3.** The mid street west of the avenue is a local street meeting it at a signalled T, but `hasZebra` gives no zebra on either arm across the avenue.
- **ADR-0011's "slip roads cross only mid-street sidewalks, which nobody walks along yet": still true.** The walking network has no mid-street sidewalk links (above).
- **Not re-measured here:**
  - ADR-0012's "second layout in `main.js`" (the page's walkers do not see the headquarters' cut) needs a browser check.
  - The `URBAN_*` documents still describe the v1 city. They are not street items.

#### What the measurements say

- **Variety.** The network already has ten kinds. Three things hide them:
  - Every car street drives at the same speed.
  - Junctions are either signals or all-way give-way.
  - Walks, pocket squares and campus all read as "no cars" in the same way.
- **Congestion.** The worst congestion comes from permitted left turns sharing a lane with straight traffic. It is worst on single-lane approaches (the ring road) and at main-street crossings that carry the most cars.
- **Dead ends.** Three exist, all from one rule.
- **Walkers.** They use about 58% of the sidewalk. The mid streets are crossed, never walked along.

## Street type catalogue

Every type keeps an existing corridor width. No width changes in the proposed option; see Option C for what a width change would move.

### Hierarchy

The classes come from the measured flow ratios above, in place of the daily-traffic bands of the street-design hierarchy:

| Class | Corridors | Flow (main street = 1.0) |
|---|---|---|
| Arterial | Boulevard, avenue, main streets | 1.0 |
| Collector | Ring road, 14 m lanes | 0.5-0.65 |
| Local | Mid streets | about 0.3 |
| Shared and pedestrian | Shared streets, market and night-market streets, passages | below local |

Each type below has a target speed. Today every car draws 32 to 58 km/h whatever the street; the proposal caps cruising speed by type (roadmap PR 5).

| # | Type (invented display name) | Corridor and width | Cross-section, each side from the building line in | Traffic rules | Where |
|---|---|---|---|---|---|
| 1 | **Grand boulevard** (Orrin Boulevard) | `boulevard`, 36 m | 6.5 m sidewalk (frontage, clear walkway, a furnishing strip with shuttle stops and lamps), 3 x 3.25 m lanes, 3.5 m planted median with refuges | signals, protected left phase (as today); target 50 km/h | both central axes, from the tower out one sector, and the outermost sector to the highway |
| 2 | **Civic avenue** (Vessa Avenue) | `avenue`, 36 m | 6.5 m sidewalk, 2 x 3.25 m lanes, 10 m median with trees; a signalled walk crossing on the headquarters-court line | as the boulevard; target 40 km/h | the boulevard's second sector out, where the headquarters and court face each other |
| 3 | **Main street** (Kiln Street and its three sisters) | `street`, 21 m | 3.75 m sidewalk, 2 x 3.25 m lanes, double centre line | signals with protected-permitted left turns at other main streets and the ring road; target 40 km/h | lines 1 and 5 on both axes (the plan's arterials) |
| 4 | **Ring road** (Outer Loop) | `ring`, 16 m | 2.5 m sidewalk, parking bays in runs of three with kerb build-outs and trees, 1 x 3.25 m lane | signals with protected-permitted lefts at the main streets; priority over side streets elsewhere; target 40 km/h | the perimeter |
| 5 | **Lane** | `lane`, 14 m | 3.75 m sidewalk, 1 x 3.25 m lane | priority over the mid streets it crosses; signals at main streets; target 30 km/h | the 14 m lines the seed makes lanes |
| 6 | **Night-market street** (Lantern Row, on seed 7) | `walk`, 14 m line | paved kerb to kerb; stalls, cafe terraces, overhead canopies and strings of low lights at 3-5 m; trees and benches in between | no cars; a lit walk phase where it crosses a car street, with a raised table; target: walking | the 14 m lines the seed makes walks |
| 7 | **Market lane** | `walk` in the old town, 13 m | paved; awnings and stall frames along both edges; a clear middle at least 3.5 m wide for service access | no cars (service at no time drawn); walkers cross at its ends | the old town's mid streets |
| 8 | **One-way pair** | `oneway`, 13 m | 3.25 m sidewalk, 2 x 3.25 m lanes in one direction, arrows on every approach | runs opposite to its partner; priority over local streets; target 30 km/h | at most one pair per axis: the two mid streets either side of that axis's first walk line, carrying the through traffic the night-market street does not |
| 9 | **Local street** | `local`, 13 m | 3.25 m sidewalk, 1 x 3.25 m lane each way | all-way give-way at other local streets, drawn as a raised junction; target 30 km/h | the other inner mid streets |
| 10 | **Shared street** | new `shared`, 13 m | one flush surface; a single 4 m way, one direction, that bends between planters, benches and trees; bollard lights at 1 m | cars give way to everything; target 15 km/h; entered over a continuous sidewalk | the half-sector stretches built over today (except the headquarters' cut) |
| 11 | **Service alley** | `alley`, 6 m | asphalt, no sidewalks; dumpsters and planters at the edges; wall lamps | no through traffic; parked delivery vans only | the outer sectors' mid streets |
| 12 | **Campus passage** | `none` at the headquarters' cut, 13 m | paved, pedestrian only | no cars | the mid street the headquarters straddles |

How the catalogue changes today's layout:

- **One-way streets come only in pairs.** Today 45% of inner mid streets, chosen at random, are one way, not always next to a partner. Under the proposal, a one-way street that is not part of a pair becomes a local street.
- **Built-over halves become shared streets.** They still carry cars, slowly, so they never leave a stub. This removes all three measured dead ends. On seed 7, one of the three is also removed by its mid street becoming part of the pair.
- **Night-market streets and market lanes are walks dressed by where they lie** (a main line or the old town). No new kind is needed in `world.js`.

### The network on seed 7 (the v3 plan)

Drawn in `0016-concept.svg`. Seed 7's lines along x are ring, main street, walk, boulevard, walk, main street, ring. Along z they are ring, main street, walk, boulevard, lane, main street, ring. The old town is quarter (1, 3). The headquarters is on the north candidate (sector 9).

- **Grand boulevard and civic avenue: unchanged.** These are the plan's `boulevard` corridors.
- **The avenue at the headquarters.** A signalled walk crossing on the headquarters-court line (z = -219.5) gives the forecourt a direct way over. It needs no node beyond the walk-only signal that `life.js` `control()` already runs where a walk crosses a car street.
- **Main streets:** the plan's four `arterial` corridors. The four crossings of main street with main street, and the eight where a main street meets the ring road, get protected-permitted left turns (amber squares in the drawing). All five of seed 7's crossings with repeated long stops are among them, and 4 of seed 3's 10 worst.
- **Lantern Row** (the walk at z = -150 along x, and x = -150 along z) becomes a night-market street. The second walk along x (z = 150) borders the old town: a night-market street too, but its pair is not built (one pair per axis).
- **One-way pairs.** Along x, the mid streets at z = -219.5 (eastbound) and z = -80.5 (westbound) either side of Lantern Row. Along z, those at x = -219.5 and x = -80.5. The x pair is interrupted at the headquarters' cut and becomes the campus passage there.
  - This removes the dead end at (-80.5, -150): that mid street's built-over half goes, since one-way streets are never built over.
  - Elsewhere it turns seed 7's lone one-way streets (x = 80.5 and 219.5 along z) into local streets.
- **Shared streets.** The remaining built-over halves outside the pairs. On seed 7 that is one stretch, east of the avenue in the south.
- **Market lanes.** The old town's mid streets in quarter (1, 3), as today.
- **Ring road and alleys:** as today, with the junction and dressing changes below.

### Traffic improvements

**Junction types.**

| Meeting | Today | Proposed |
|---|---|---|
| Boulevard or avenue with any car street | signal, protected left | unchanged |
| Main street with main street, main street with ring road | signal, permitted left (gives way) | signal with a protected-permitted left: a left arrow phase (7 s, as the boulevard's) after each street's own phase, permitted the rest of the time. The first car waiting to turn pulls into the junction box on green and clears on amber |
| Main street with a lane or mid street | signal, permitted left | signal, permitted left, with the same pull-in-and-clear rule. No arrow phase |
| Ring road with a lane or mid street | all-way give-way | priority: the ring road does not stop; the side street gives way (node type `priority`, which exists since ADR-0011) |
| Lane with a mid street; one-way pair with a local street | all-way give-way | priority to the lane or the one-way pair |
| Local street with local street | all-way give-way | unchanged in behaviour; drawn as a raised junction (paving at sidewalk height, short ramps) |
| Shared street with anything | (built over today) | give way to everything; entry over a continuous sidewalk |
| Walk (night-market) across a car street | signal with a walk phase | unchanged, plus a raised table at the zebra |
| Tower roundabout | roundabout | unchanged |
| Headquarters-court line on the avenue | none | walk-only signal (existing walk phase type), timed with its neighbours |

**Signals or give-way.** The street-design method decides with traffic thresholds. Here the measured flow ratios stand in for them:

- **Signals** where an arterial is involved (as today) or a walk crosses a car street (as today).
- **Priority** where a collector meets a local street.
- **All-way give-way** only where two equal local streets meet.

How many of today's 38 (seed 7) and 43 (seed 3) give-way crossings become priority junctions was not counted here. PR 4 measures it.

**Turn lanes.** None are added. Every carriageway is already full at its width, and the boulevard and avenue already have their inner lane as a left-turn lane. The protected-permitted phase and the pull-in-and-clear rule do the work a pocket would do, without moving a kerb. The left-turn arrows painted today follow the same lane rules (`lanesMay`), so the paint stays true.

**One-way systems.** At most one pair per axis, either side of the first night-market street (above).

**Calming.**

- A cruising-speed cap per type (the target speeds above). It is ambient only and changes nothing stored.
- Raised tables at mid-street zebras and night-market crossings.
- Raised junctions where two local streets meet.
- A gateway where each main street enters the city at the ring road: a change of paving and a narrowing in paint.
- On shared streets, the bending way between planters.
- Nothing flashes. Raised tables are drawn, not animated.

**Fixes for each measured problem.**

| Measured | Fix | Check in its PR |
|---|---|---|
| Long stops behind permitted lefts where main streets meet each other or the ring road (seed 7 at (292.5, ±429), (±292.5, -292.5), (-429, 292.5); seed 3 at (±292.5, -429), (-292.5, 429), (-292.5, 292.5)) | protected-permitted left, pull-in-and-clear | `baseline.mjs` method as a Node test on both v3 fixtures: long stops at least halved and none over 150 s, with no rise in two cars' bodies overlapping |
| Long stops where an arterial meets a 14 m lane or a mid street (seed 3: (150, -292.5), (80.5, -292.5), (-292.5, 219.5), (150, 0)) | pull-in-and-clear | the same test |
| Long stops at give-way crossings of a lane or one-way street (seed 3: (150, 80.5), (80.5, 80.5)) | priority junctions | the same test |
| Dead ends (seed 7: (-80.5, -150); seed 3: (80.5, 150), (219.5, 150)) | PR 2: `closed` never builds over a half whose other end meets a corridor carrying no cars; then PR 7: shared streets | in CI, the frozen v3 fixtures asserting none; the PR also reports a local sweep over seeds 0-49 (measured, not in CI) |
| No crossing between headquarters and court | walk-only signal on the avenue | the walking network gains the crossing; `hasZebra` true there; browser check of seeds 7 and 3 |
| Mid streets' sidewalks never walked along | R8 (later): walkers on the full block-corner network | the walking network's coverage of sidewalk length (57.7% today) |

## Options

- **A. Catalogue on today's widths, renderer only (proposed).** Everything above. The `plan` is unchanged. PR B reads the backbone as ADR-0015 defines it.
- **B. A, plus every corridor's class in the plan (S).** The plan's `backbone` today names 6 corridors. Under B it would list all 14 lines with a class each: the ring road as `collector`, and each 14 m line as `lane` or `market`. The lane-or-walk draw would move from the renderer's generator (`rng(seed * 13 + 5)` in `cityLayout`) into `plan_for(seed)`. PR B's frontage weighting could then give night-market and ring-road frontage their own weight (`MINOR_SHARE` split by class).
- **C. Real cross-sections with new widths (R, but it moves tiles).** The method's full cross-sections:
  - main streets at 24 m with parking and a tree strip;
  - the ring road at 18 m;
  - mid streets at 12 m.

  Tile centres come from the sum of corridor widths (`cityLayout`), so every width change moves buildings on screen. By `cityLayout`'s arithmetic (estimated, not run):
  - Main streets 21 to 24 m move every tile beyond them 3 m outward.
  - The ring road 16 to 18 m grows the city's edge by 2 m each side.
  - Mid streets 13 to 12 m move every tile in an inner sector by up to 2 m inward.
  - The headquarters and court lie between the boulevard and the 14 m line, so they move only with the mid-street change.
  - The interchange's ramps are laid round the main street at x = 292.5 and would need their curves redone.

| | A. Renderer catalogue | B. A + classes in the plan | C. New widths |
|---|---|---|---|
| Class | R | S + R | R (moves tiles) |
| Sim and schema | none | `plan` gains entries and roles; `validate()` changes; a new `SIM_VERSION` and golden; a schema decision (6 with new roles, or 7) | none |
| Must land before PR B and genesis | no | yes | no, but it should land before the first public view |
| Moves anything on screen | no tile moves | no tile moves; on every seed some 14 m lines switch between walk and lane (a fresh draw) | every building, the headquarters, the interchange geometry |
| Renderer fixtures and tests | new tests; existing ones keep their meaning | v3 fixtures stay valid (schema 6 code still reads a v3 plan) only if the new entries are optional | screen-space and position-based checks rework |
| Variety gained | 12 types, junction variety, speed by type | as A, plus height and frontage that follow the street type | real proportions: narrower locals, parked main streets |
| Cost and risk | low: renderer PRs one at a time | medium: one more sim change before genesis | high |
| Reversibility | revert each PR | before genesis: easy; after: a new schema | revert, but every check redone |

**Decision: option A.** Street classes are not stored in the plan; option B is not taken. Option C is not taken.

## Classification of every proposal

**(S): changes what the simulation stores.** None. With option A chosen, nothing in this ADR touches the simulation, the snapshot or the plan.

**(R): renderer only.** Can land at any time, in the roadmap's order:

1. Protected-permitted lefts and pull-in-and-clear.
2. Dead-end fix in `closed`.
3. The walk crossing between headquarters and court.
4. Priority junctions.
5. Speed by street type; raised tables, raised junctions and gateways.
6. One-way pairs by rule.
7. Shared streets (a new `STREETS` entry, same 13 m).
8. Dressing by type: night-market canopies and low lights, market-lane awnings, alley wall lamps, a second row of low lamps on the boulevard and main streets.
9. Walkers along mid streets.

**Widths.** No width change is proposed. Every type keeps its corridor's width, so no tile, building, headquarters or interchange piece moves on screen. What moves on screen:

- paint (arrows, raised tables, gateways);
- which mid streets are one way;
- where cars may drive (shared streets);
- signal phases;
- car speeds.

## Compatibility with ADR-0015

**The headquarters' site and court stay valid.**

- The boulevard and avenue keep their widths, kinds and lanes.
- The site's front edge stays on the avenue and the court directly across it. The campus's cut mid street stays paved over (the campus passage).
- The proposed crossing lies on the site's own centre line, the mid street it straddles, so it needs nothing from the plan.
- On seed 3 that line is today a signalled T on the avenue. The crossing becomes a zebra on that T's arms across the avenue.
- On seed 7 it is a walk-only signal mid-block. Seed 7's mid street there is paved over on both sides.
- The test in ADR-0015's acceptance criterion 5 (`hq.front.kind` is `avenue`) is unaffected.

**What PR B's frontage weighting should read.**

- Only `state["plan"]["backbone"]`, as ADR-0015 defines it: `F = 1` on the `boulevard` corridors, `ARTERIAL_SHARE` on the `arterial` ones, `MINOR_SHARE` (0) elsewhere.
- It must not read anything from this catalogue: the renderer's types are not in the snapshot, and the simulation never reads the renderer (ADR-0002).
- Night-market and ring-road frontage get no weight of their own: option B, which would have made that possible, is not taken.

**The transect as a shape for a height envelope.** Kept as an idea only. PR B does not use it (Decisions, 5) and keeps ADR-0015's envelope.

- **The idea.** The transect's zones (T3 to T6) order height from the core outward. The masterplan method adds that transitions should fall at streets, not mid-block.
- **ADR-0015's centrality term.** `C = max(0, 1 - ring / CENTRE_REACH)` changes every tile. Two faces of one 56 m block can therefore get different caps.
- **A transect version.** Make `C` a step function of the sector ring instead (the Chebyshev distance of the tile's sector from the centre, 0 to 2). The envelope would then change only at the main streets.

| Zone | Where | Envelope |
|---|---|---|
| T6 | the four centre sectors | `FLOORS_MAX` |
| T5 | the next ring | between |
| T4 | the outer ring | `EDGE_FLOORS` |

- Backbone frontage keeps `FRONT_FLOORS` on top, as ADR-0015 has it, which reads as a T5 band along the arterials. The ordering is the transect's. Its storey numbers (T6 6-30+, T5 4-8) are for real towns and are not proposed.
- **Cost.** One `if` instead of a division, and the same draws. Whether it passes criteria 1 to 4 is untested. It might make criterion 2 (no reversal) easier, since steps fall where bands already change.

## Later: building variety (out of scope here)

A separate pass on how buildings look should cover:

- **Frontage by street type.** Shopfronts and arcades on main streets and the boulevard. Stalls built into ground floors on night-market streets. Stoops and small entrances on local and shared streets. Loading doors on alleys.
- **Corner buildings** at main-street crossings.
- **Podium and tower forms** matching the transect zones above, once PR B's heights exist.
- **Street walls.** Setback zero on arterials, small setbacks on local streets.
- **How new models enter `families.js`**, and their levels of detail.
- **A download budget.** Today `web/assets` holds 64 glTF models (0.93 MB of JSON and 9.9 MB of buffers, about 10.9 MB raw) and 20.6 MB of textures (measured with `find web/assets`). Proposed budget: new building models add at most 3 MB raw (about +28% of today's model data). New textures go into existing atlases rather than new files. Mesh compression (the open GLB-with-meshopt item) should land first, so the budget is measured compressed.
- **The frame-time check** (`?bench=1000x625`) before and after.

## Roadmap

In order. Every PR is renderer only (R). Sizes are estimates.

| # | PR | Class | Size | Tests | Depends on |
|---|---|---|---|---|---|
| 1 | Protected-permitted lefts at main-street and ring-road corners; pull-in-and-clear for permitted lefts. First trace where `life.js` holds a permitted left at the stop line and confirm the cause, before changing it | R | 100-150 lines | long-stop test on both v3 fixtures (halved, none over 150 s); no body overlap; the interchange tests unchanged | none |
| 2 | `closed` never builds over a half that would leave a stub | R | 20-40 lines | in CI: no dead end on the frozen v3 fixtures (seeds 7 and 3); existing lane and walking self-checks. The PR also reports a local sweep over seeds 0-49 (measured, not in CI) | none |
| 3 | Walk crossing between headquarters and court | R | 40-80 lines | walking network has the crossing on seeds 7 and 3; `hasZebra` there; walk signal heads drawn; browser check | none |
| 4 | Priority junctions (collector over local, pair over local) | R | 40-80 lines | long stops at give-way crossings; no stuck lanes; turning cars still give way to walkers | 1 (shares the long-stop test) |
| 5 | Speed by street type; raised tables, raised junctions, gateways | R | 80-150 lines | speeds per kind in the harness; frame time with `?bench` | none |
| 6 | One-way pairs by rule (one pair per axis); lone one-ways to local | R | 40-80 lines | one pair per axis at most; arrows match `lanesMay`; no dead end; long-stop test | 2, 4 |
| 7 | Shared streets on built-over halves | R | 200-300 lines | new kind in `STREETS`, `CARS`; no dead end; cars yield; walkers cross; long-stop test | 2, 5, 6 |
| 8 | Dressing by type (night-market, market lane, alleys, low lamps) | R | 300-500 lines | headless fingerprint changes only where intended; frame time; style guide updated | 6, 7 |
| 9 | Walkers along mid streets (full block-corner network, ADR-0009's deferred alternative). Its design note counts walkers per street first | R | large, its own ADR | coverage of sidewalk length; route table size and load time | 7 |

PR B (ADR-0015) is independent of all of them: it can land before, between or after 1 to 9.

## Which method shaped what

- **street-design, §1 Street Hierarchy Classification** (classes by daily traffic and function; contextual modifiers): the four classes above, using measured flow ratios in place of daily-traffic bands. The "historic district" modifier set the old town's market lanes; the "commercial" modifier set night-market dressing.
- **street-design, §2 Cross-Section Design Methodology** (layers from the building face in): each catalogue row is written as frontage, clear walkway, furnishing strip, then lanes. It also gave the check that option A fits every type inside today's widths, and the rejection of turn pockets (no room at fixed widths).
- **street-design, §4 Intersection Design** and **references/intersection-design.md** (signal warrants, stop-controlled and raised intersections, turn lanes "only where warranted", the pedestrian-hybrid-beacon spacing of 90 m from the nearest signal):
  - the junction table;
  - priority instead of all-way give-way;
  - raised junctions where two local streets meet;
  - the headquarters crossing as a walk phase tied to its neighbours rather than a free-standing beacon, since it is 69.5 to 73 m from the nearest signals.
- **street-design, §6 Traffic Calming Toolkit:** speed targets by type; raised tables; gateways; bending shared-street ways with no straight run over 30-50 m.
- **street-design, §5 Streetscape** and **references/street-typologies.md** (lighting heights by type, festival street, alley, passage): the dressing per type and the night-market's low lights at 3-5 m.
- **masterplan-design, §2 Movement Framework and §4 Step 5** (connectivity, multiple routes, T-junctions, "avoid cul-de-sac plans"): the dead-end fixes, and keeping T-junctions as a source of variety. The one-pair-per-axis rule follows "distribute traffic across multiple routes".
- **masterplan-design, §5 Phasing** and **references/phasing-strategies.md** ("infrastructure leads development"; the primary road built to full cross-section first): the rule that the only S choice must land before PR B and genesis.
- **masterplan-design references/typologies.md** (block faces and intersection density):
  - Today's 56 m blocks are below every maximum block length given there.
  - 213 junctions per km² is above every minimum given.
  - So no block or network change is proposed.
- **zoning-and-codes, §2 Transect Zone Specifications:** the height-envelope suggestion (ordering and steps at streets, not the storey numbers).
- **urban-calculator, `walkability_scorer.py`**, run from the skill's folder with arguments only (`python -I scripts/walkability_scorer.py --intersection-density 213`). Output: "Intersection Bonus: 10.0", "WALK SCORE: 10 / 100", "Amenities within range: 0 / 9".
  - Its connectivity term is at its maximum at the measured density.
  - The amenity terms need real-world distances, which this city does not have, so none were substituted.
  - It decided nothing beyond confirming that the grid needs no more junctions.

## Consequences

- **Option A** changes nothing stored. The simulation, the snapshot, the plan, the fixtures and the golden files are untouched. PR B proceeds as ADR-0015 says.
- **What changes is the renderer only, one PR at a time:** which mid streets are one way, a new shared-street kind, junction control, car speeds, paint and dressing. Two visitors still see the same streets, since all of it is derived from the seed and the plan.
- **ADR-0002 holds.** Cars and walkers stay browser-only. They react to the snapshot's streets and sites and invent nothing. Shared streets replace stretches that are already streets in the renderer; they are not simulated land.
- **ADR-0010 is amended** by PRs 2 and 6 (built-over halves and one-way choice) and **ADR-0009** by PR 1 (permitted lefts), each recorded in its PR.
- **What could break:**
  - Priority junctions can starve a side street. PR 4 needs the same patience rule as ADR-0011's merges.
  - Protected-permitted phases lengthen cycles at 12 crossings, from 40 s to 64 s. Walkers wait longer there, still within the 60-90 s the method gives as the most a walker should wait.
  - Shared streets bring cars onto paving that walkers use. Cars must give way, which needs a walker check like the ramps' (ADR-0011).
  - Changing one-way choices changes every seed's mid streets, as ADR-0010 did.
- **Cost:** no AWS, no API, no visitor input. Frame time is checked in PRs 5 and 8.

## Decisions

Settled at acceptance (2026-11-12), in place of the proposal's open questions:

1. **Option A.** Street classes are not stored in the plan (option B is not taken), so this ADR has no S items. PR B reads only the plan's backbone, as ADR-0015 defines it.
2. **Walker counts.** Walkers are counted per street as part of the design note for the walkers-on-mid-streets PR (roadmap PR 9), not before.
3. **One-way pairs.** One pair per axis.
4. **Mini-roundabouts.** No prototype now. Fix left turns first (roadmap PR 1), measure the long stops again, and revisit only if they stay high.
5. **Height envelope.** No stepped height limit for PR B. The transect idea is kept as an idea only.
6. **Dead-end tests.** CI uses the frozen fixtures. The dead-end PR also reports a local sweep over seeds 0 to 49 (measured, not in CI).
7. **Order and the left-turn hold.** The roadmap's order is as listed above. Its first PR traces where `life.js` holds a permitted left at the stop line and confirms the cause before changing anything, since this ADR inferred the cause from where cars stopped, not from the code.

## Implementation note: roadmap 1, left turns (2026-11-15)

**Traced cause.** On the frozen v3 fixtures (seeds 7 and 3, 10 minutes after a 60 s warm-up), every long stop at a lit crossing with a left-turner at its head was held in `life.js` `mayGo` (at `355fff5`, lines 371-382):

- During green, by line 379. The oncoming lane's front car counted as oncoming traffic even when it was itself a left-turner standing at its line, so two opposing left-turners held each other for the whole green. At (292.5, -429) on seed 7, the head car spent 57 s held this way and 5 s by real oncoming straight cars; at (150, -292.5) on seed 3, 81 s.
- At the end of the phase, by lines 375, 379 and 381. The window to clear was about a second (`left + ALL_RED < need`), and when one of the pair went, the other then saw it committed or in the crossing.
- No car ever waited inside the crossing: none of the 183 long stops was in a junction box. So ADR-0009's "clears at the end of the phase" never applied to a car still at the stop line.

**Fix** (`life.js`, renderer only):

- An oncoming car that is itself turning left no longer counts as oncoming traffic; the two pass in front of each other, as in the protected phase.
- Pull in and clear: with oncoming cars coming, the first car waiting to turn left drives to a wait point in the crossing (the furthest its nose stays clear of the oncoming ways, `A.wait`) and goes once they stop, at the latest in the all-red. One car at a time waits there.
- Where main streets meet each other or the ring road (`N.lead`, 12 crossings on seed 7), a 7 s protected left phase leads each street's green and runs straight into it, with no amber or all-red between (its lefts stay permitted). Oncoming straight and right cars there wait while a left turn from the arrow is still crossing their path. Cycle: 54 s, not the 64 s estimated above.
- Safety rules at lit crossings: a car does not enter while a left turn from the other street is still in the crossing or committed to it. It does not enter a way that a car from the same approach is committed to, or has not yet pulled clear of; where the boulevard ends at the ring road, both of its lanes turn left into one, and their bodies overlapped before this change. The room beyond is kept for cars already in the crossing headed the same way, so a waiting left-turner is never stranded in the box.
- Signal heads: main corners get a left head (over a main street's inner lane, or above the ring road's pole head). A protected left phase lights a green arrow (`signalGreen`), so its shape tells it from a permitted green. Nothing blinks.

**Measured** (`tests/js/traffic_metrics.mjs`; the before column is `main` at `355fff5`, by the same method):

| | Seed 7 before | after | Seed 3 before | after |
|---|---|---|---|---|
| Long stops (> 75 s) behind a waiting left-turner | 46 | 6 | 86 | 8 |
| All long stops | 56 | 6 | 127 | 16 |
| Over 150 s | 20 | 0 | 23 | 0 |
| Cars per hour per main-street, boulevard and avenue lane | 138.0 | 136.7 | 129.0 | 137.2 |
| Cars stopped 300 s or more | 0 | 0 | 0 | 0 |

`tests/js/left_turns.test.mjs` holds these thresholds (left-turn stops down at least 75%, all long stops at least halved, throughput within 5%). It also checks the following over the whole run:

- No straight or right car goes during a protected phase.
- No car enters a crossing while a left turn from the other street is in it.
- No turning car's body overlaps another's in a crossing.
- No car is stuck.

Frame time (`?bench=1000x625`, one aerial view, local v4 snapshots, 3 loads each; median of 120 frames): 61.3, 53.4 and 54.2 ms before; 53.6, 53.9 and 54.3 ms after. The browser pane was hidden while it ran, so these are indicative.

## Addendum (2026-11-15): the turn fallback, and arrows from the lane graph

This addendum records current behaviour. It does not change the accepted text above.

- **The turn fallback.** Where none of a lane's rule moves (`lanesMay`, or `turnsAt` at the interchange) exists at a crossing, and it is not the boulevard's outer lane merging where it narrows, the lane takes any turn that fits: a right into the cross street's outer lane, a left into its inner lane (`streets.js` `laneMoves`, moved there from `life.js`).
- **Where it applies today.** At (429, 0), the boulevard heading +x meets the ring road with no road straight on (the highway out is reached by the expressway). The middle lane, which may only go straight on by `lanesMay`, turns left and right. Two lanes therefore turn right into the ring road's single lane, and two lanes turn left.
- **Known issue.** This is to be replaced by an explicit rule in a later traffic PR. It is a suspected, unproven cause of junction overlaps.
- **Arrows.** The road arrows are now painted from the moves `laneMoves` gives each lane, the same moves the cars use, so paint and traffic cannot disagree. `tests/js/arrows.test.mjs` checks this on the frozen v3 fixtures. The middle lane at (429, 0) shows left and right, and the boulevard's outer lane at (150, 0) shows straight and right (it goes on into the avenue's outer lane, ADR-0011). Lanes left bare: one-lane streets, the roundabout's approaches, the interchange's split and merge points and ramps, lanes coming in from out of town, and blocks of 16 m or less.

## Amendment (2026-12-09): fair yields at crossings without lights, and no turning into an oncoming car's lane (exchange item 022, step 2)

Renderer only (`web/src/life.js` `mayGo`); no sim, snapshot or lane change. Both rules came up when the East Gate's checkpoint changed when cars arrive in town.

**The longest waiter goes first at a crossing without lights.** At a crossing without lights a car stops, looks and goes, one at a time. When several cars at their lines wait for room in the same lane out, the one that has waited longest now goes first. Before, whichever lane was handled first took the room each time it opened. On the v3 seed 7 fixture, the one-way's left turners at its T-junction with the north ring road (81|-429) waited behind the ring's straight-on cars for good: one left turner stood for 364 s, and six cars were stuck. That junction was also behind most of the long stops on both fixtures.

**No going into a crossing against an oncoming car turning into the same lane.** At lit crossings a car does not go in while an oncoming car already in the crossing is turning into its lane out. At (293, -80) a northbound permitted left, committed in the amber when approaching cars no longer hold it back, met the other way's right turn into the same one-lane street. The right turn had checked only for left turns from the crossing street.

**Re-pinned:** the left-turn origins (`tests/js/left_turns.test.mjs`, old and new there). On seed 7: long stops 12 to 11, those over 150 s 1 to 0, longest 222.2 to 105.9 s, throughput 87.7 to 88.0. On seed 3: long stops 28 to 13, over 150 s 1 to 0, longest 174.6 to 140.3 s, throughput 75.8 to 79.5. Stuck none and overlaps 0 on both. The guards against this ADR's baseline hold.

## Amendment (2026-12-10): smooth merges and in-town trips (exchange item 022, step 3)

Renderer only (`web/src/life.js`, `streets.js`, `city.js`, `interchange.js`); no sim, snapshot or lane change (the lane-moves fixture is unchanged).

**Merges.** At a free merge with two or more lanes in, a car decides before it starts braking for its wait line, so with a gap it goes through at speed. A gap is timed: a ramp gives way to a moving main-lane car within 25 m of its line only if that car reaches its line before the ramp car has cleared the merge. Only a ramp against a main lane gives way; two ramps take turns as they come. A car with another going first eases off to reach its line as that one clears (`slot`), slowing at most 4 m/s² (`EASE`), and only where the lane out takes a whole car and is moving. A car on the lane out still pulling away (over 2 m/s) counts as room; the car let go follows it. Safety is unchanged: a car goes only into an empty merge with room beyond.

**`SWEEP_HOLD` derived.** The inbound sweep's wait line now comes from the merge geometry like every other merge: 24.26 m to 15.70 m. The overlap at (293, -80) did not return (0 frames at every merge and crossing).

**In-town trips.** The ring road's bays are the only spots: every other street's kerb sits at its outer lane's edge. The cars in the bays at load (about half) are trip cars. Each waits 10 to 40 s, pulls out, drives 300 to 900 m and parks in the next free bay ahead on its lane; length and dwell come from the car's id and trip count, so nothing is stored (ADR-0002). A car pulls out only with 8.4 m clear ahead and every car behind at least `safeGap(v) = v²/10 + v/1.2 + 2` m back; the same check applies where a car comes back in from the haze. A car pulling into a bay may hold the car behind 2 s at most (measured 0 s). While most of its trip is ahead, a trip car on the ring turns off into town 4 times as readily (`OFF`). No trip cars until the ring road exists (seed 11: from tick 1296).

**Re-pinned:** the left-turn origins (`tests/js/left_turns.test.mjs`). On seed 7: long stops 11 to 5, behind lefts 7 to 5, longest 105.9 to 120.2 s, throughput 88.0 to 116.3. On seed 3: long stops 13 to 51, behind lefts 3 to 18, longest 140.3 to 137.8 s, throughput 79.5 to 107.4. Over 150 s 0, stuck none and overlaps 0 on both. The guards against this ADR's baseline hold; seed 3 is closer to its long-stop guard (51 of 63.5). The 120 target was not reached; the ring road's share of cars and the lights at 293|-80 are a later step.

## Amendment (2026-12-10, second): the ring road's flow, the lights past the inbound sweep, and priority crossings (exchange item 022, step 4)

Renderer only (`web/src/life.js`, `interchange.js`); no sim, snapshot or lane change (the lane-moves fixture is unchanged).

**The ring road's straight-on share.** A car picks its next move by weight (`moveWeight`): straight on 3, a turn 1, a lane's own share where it has one. On the ring road straight on now weighs 1.5. With 3 the ring gathered cars: streets that reach it must turn onto it, and its cars left it only about one time in five, so on the v3 seed 7 fixture 38 cars at load grew to 160 after 5 minutes, 86 of them standing, and its lit corners made most long stops.

**A crossing's own green without a protected phase.** Crossings without a protected left phase had a fixed 15 s green; they now take `N.split` like the others, defaulting to 15 s, so no other crossing changes. The lights just past the inbound sweep's merge (293|-80 on the v3 plan, set in `interchangeLanes` beside the median ramp crossing's split) give the main street 20 s: it carries the sweep's cars too, and its queue stood back through the merge onto the sweep.

**No two lanes into one at a priority crossing.** Under the median ramps (220|0), two one-way lanes could both commit a right turn into the same avenue lane in one step, since neither was yet in the crossing, and their cars overlapped. No car now goes in while a car from another lane, already let go, heads for the same lane out.

**Not taken:** the ring going first at its unlit crossings (side streets waited for gaps that rarely came; on seed 7, 99 long stops) and longer greens at 293|0 (they moved the queue onto the median ramp).

**Not a knife edge?** Partly: on seed 3, with the ring share and the 293|-80 green each a step either side (0.25, 5 s), throughput, stuck, over 150 s and overlaps hold at ring 1.75 / 20 s and ring 1.5 / 15 s, but fail at ring 1.25 / 20 s (12 stops over 150 s) and ring 1.5 / 25 s (throughput 117.3).

**Re-pinned:** the left-turn origins (`tests/js/left_turns.test.mjs`). On seed 7: throughput 116.3 to 137.0, long stops 5 to 5, behind lefts 5 to 4, longest 120.2 to 144.1 s. On seed 3: throughput 107.4 to 129.3, long stops 51 to 25, behind lefts 18 to 9, longest 137.8 to 107.3 s. Over 150 s 0, stuck none, overlaps 0 on both.

**Known limits.** On seed 3 the loop merge waits 34.7 s and the sweep's foot 22.5 s on average, within `ramp_ends`' own bounds (45 s mean, 150 s max); the interchange's waits now come from 293|-80, 293|0 and 81|0. Seed 3 is sensitive to the ring share and the 293|-80 green (two of four neighbours fail). On the seed 11 v8 snapshot at tick 4032 throughput rises from 105.3 to 119.4 but long stops from 17 to 51 (over 150 s 2 to 0, stuck none). Cars on different ways round the roundabout at 0|0 overlap, as on `origin/main` (5 and 21 pairs over 10 minutes); not fixed here.


## Amendment (2026-12-10, third): no overlaps on the roundabout (exchange item 024)

Renderer only (`web/src/life.js`); no sim, snapshot, lane or footprint change. The roundabout keeps its drawing and its two 32 s phases (straight on and right per axis).

**The cause.** Within one phase no two ways round the island come near each other; every overlap was between phases or within one lane. A car still on the island at the phase change, mostly one stopped at its exit because its lane out was full, was driven through by the next phase's cars: nothing kept a car off the island while another's way still crossed its own. And a right turner and a straight-on car from one lane went in a few metres apart, each following only cars on its own way, and met on the ring they share. On `origin/main` (1241323) that was 37 and 14 overlapping pair-frames at 0|0 over 10 minutes on the v3 seed 7 and seed 3 fixtures, and 8 on the seed 11 v8 snapshot at tick 4032.

**The fix.** Which ways round the island come near each other, and how far along its own way a car must be before it is clear of another's, is worked out once from the path geometry (`clearsAmong`, as at merges). A car goes onto the island only when no car on it, nor one let go at another lane's line, holds a way that still comes near its own. A car from its own lane on another way need only be a car's length and 3 m on, and on the island a car stays behind one from its own lane on another way until that one is off its way.

**Re-pinned:** the left-turn origins (`tests/js/left_turns.test.mjs`); its bounds are unchanged. On seed 7: throughput 137.0 to 132.4, long stops 5 to 16, behind lefts 4 to 11, longest 144.1 to 148.9 s. On seed 3: throughput 129.3 to 119.3, long stops 25 to 15, behind lefts 9 to 6, longest 107.3 to 118.1 s. Over 150 s 0, stuck none on both. The old numbers counted cars driving through each other at the phase change, so they were not a fair bar. On the seed 11 snapshot at tick 4032: throughput 119.4 to 118.0, long stops 51 to 37, over 150 s 0, stuck none. Overlaps 0 at 0|0 and elsewhere on all three.

**Known limits.** Seed 7's long stops are 16: three at 0|0, the rest at the edge crossings (0|-429, 0|429, 150|-429). A car stopped at a full exit holds the next phase back (keeping the room beyond for cars on the island, as at the signals, was tried and made seed 3 jam at z = 81: 27 waits over 150 s). The traffic measure is sensitive: greens of 40 and 48 s at 0|0 moved seed 7's long stops between 13 and 62, so one 10-minute window is a noisy judge.