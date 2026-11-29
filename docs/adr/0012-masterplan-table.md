# ADR-0012: A masterplan table derived from the snapshot

**Status:** Accepted (2026-11-11) for its first step only: the table is computed, nothing reads it yet.

## Context
The urban audit (2026-11-11) found that most of the city's coherence problems have one cause: the renderer dresses
every sector the same way, whatever the sector is for. The frontier of empty lots is drawn as fully lit parking,
the headquarters has no relationship with its streets, and districts outside the old town don't read. Fixing each
finding where it lives would spread district logic across five files as special cases. Moving districts into the
simulation would need a schema change and new rules for something the simulation doesn't need to know (as with
streets in ADR-0009 and the headquarters in ADR-0007).

## Decision
- **One module, `web/src/masterplan.js`,** computes once per load what each of the 36 sectors is for, from the
  snapshot, the street layout and the headquarters' site. It has no randomness and stores nothing. It never hides,
  moves or changes a tile (ADR-0002).
- **Where it runs:** `cityPlan` in `city.js` builds the layout, picks the headquarters' site, sets the campus's cut,
  then calls `masterplan` and keeps the result as `layout.plan`. `buildCity` and the headless test harness both use
  `cityPlan`, so the tests see the same plan as the page.
- **What it returns:** `{ roles, matches, approach, hq }`.
  - `roles[s]`: sector s's role, numbered row by row from the north-west (as `hq.sector` and the sim's events).
  - `matches[s]`: every role whose rule sector s meets, in precedence order. `roles[s]` is the first.
  - `approach`: a description of the stretch behind the headquarters (below), or null with no headquarters.
  - `hq`: the site it was given, or null.
- **Roles and precedence.** A sector takes the first role whose rule it meets. All rules count whole tiles of the
  sector's 64, so there are no ties.

  | # | Role | Rule | Changes while the city runs? |
  |---|---|---|---|
  | 1 | old | in the old town's quarter (`layout.town`) | no |
  | 2 | corporate | the headquarters' sector | yes, with the site |
  | 3 | centre | holds tiles of the tower's plaza (sectors 14, 15, 20, 21) | no |
  | 4 | gateway | holds interchange land (`road`; sectors 16, 17, 22, 23 on every seed) | no |
  | 5 | industry | 8 or more `rail` and `works` tiles | no |
  | 6 | park | 16 or more `park` tiles off the tower's plaza | no |
  | 7 | frontier | more than half its buildable tiles are empty lots (building sites count as built) | yes, as lots fill |
  | 8 | residential | everything else | yes |

  - The old town comes first because it is already a district, with its own warp. The headquarters is never
    placed in it.
  - Corporate comes next so the headquarters' sector is always corporate. On every seed checked it is one of the
    centre sectors.
  - The fixed roles come before frontier, so a sector with a fixed role never changes role as the city grows.
  - Industry always exists: the railway's 16 tiles span at most two sectors.
  - A park sector needs a quarter of its tiles to be park. With an eighth, a sector of empty lots with a corner of
    park read as a park.
- **Seed 7 at tick 4032:** old 7, 8, 13, 14; corporate 15; centre 20, 21; gateway 16, 17, 22, 23; industry 1;
  park 19; frontier 2, 3, 4, 5 and 30 (the audit's frontier); the other 18 residential. Two sectors meet more than
  one rule: 14 (old over centre) and 15 (corporate over centre).
- **The approach, described only.** `approach` is the other half of the mid street the campus cuts, in the campus's
  sector, from the campus's back to the next main corridor: `{ j, axis, v0, v1, kind, closable }`. `kind` is what the
  streets draw there today. `closable` says whether building it over would leave the sector's middle crossing a
  straight run of the crossing mid street, rather than a dead end. Nothing applies it: the streets stay as they are.
  A stretch that is built over (`none`) is not a promenade or an entrance. A real approach to the headquarters needs
  its own design: walkers' access, the building's entrances, vehicle access and the traffic network around it.
- **Self-checks at load:** every sector has exactly one known role, and the headquarters' sector is corporate.

## Unresolved: where the headquarters stands
The headquarters' site is still chosen from each snapshot by `hqSite` (ADR-0007), unchanged. Its ranking adds up
the floors of the site's tiles, and floors change every tick. So the headquarters can move between two sites that
both still qualify. Measured, sampling every hour of a two-week run: 7 moves on seed 7 (the last at tick 156), 8 on
seed 3 (as late as tick 3588), 12 on seed 2. On seed 7 it moved to (115, -80.5) when the interchange land arrived
with schema 4, where the default view sees it end-on.

Keeping it in one place for the life of the city is a separate decision, to be made before the masterplan's next
step. The alternatives to compare:
- **A fixed order of sites, no floors:** the nearest qualifying site in a fixed order. Measured, this cuts the moves
  to 1 to 3 per seed, each because a market or power plant took a tile of the old site. It reduces moves but does
  not stop them, and it would turn seed 2's headquarters to face another street.
- **Land reserved for it in the simulation,** like the interchange's: permanent, but a schema change (and the kind
  of sim building type ADR-0007 turned down). Not without explicit approval.
- **Anything else that keeps the renderer from hiding tiles the snapshot doesn't let it hide (ADR-0002).**

Until then, the corporate role follows wherever `hqSite` puts the headquarters.

## Follow-ups, not part of this step
- **A second layout in `main.js`.** `cityPlan` is the shared start for `buildCity` and the headless tests. The page
  also builds a layout of its own with `cityLayout`, without the headquarters' cut or the masterplan, and passes it
  to the desert, the traffic leaving town, the walkers and the district glows. The walkers' network reads `kindAt`
  from it, so in the page it doesn't know about the campus's cut, while in the tests (through `cityPlan`) it does.
  The page and its tests should share one layout. Fixing that is its own change, checked in the browser, since it
  can change where walkers go.
- **Frontier turning residential.** When a builder starts dressing sectors by role, a sector that fills up will
  switch from frontier to residential dressing between two snapshots: its empty lots, lamps and signals would all
  change look at once. That switch needs a deliberate visual treatment (for example, dressing by the lot rather
  than only by the sector, or a middle stage), designed with the step that first reads the role.

## Alternatives considered
- **Fixing each finding where it lives:** the smallest changes, but district logic ends up as special cases in
  `tiles.js`, `streets.js`, `terrain.js`, `life.js` and `city.js`.
- **Districts in the simulation:** they'd need a schema change and new rules. A sim-side system would fill the same
  table if the simulation ever gets zoning.

## Consequences
- Nothing in the city looks or behaves differently. A headless fingerprint of `buildCity`'s meshes, parked cars,
  lamps, benches and roads is byte-identical before and after on seeds 7 (ticks 0 and 4032), 3, 11 and 2.
- Later steps switch builders over to the table one at a time, each in its own change: frontier dressing (empty
  lots, lamps, signals), the headquarters' surroundings, parks drawn as connected areas.
- The frontier and residential roles change between snapshots as the sim builds. A builder that reads them must
  treat them as dressing only, so a sector changes look only when the snapshot it is drawn from does. Every load
  reads one snapshot, so nothing changes while someone watches.
- The tests (`tests/js/masterplan.test.mjs`) check one role per sector, precedence, the fixed roles, the
  headquarters with and without a site, determinism with no randomness, that computing the plan changes no street,
  that roles change between ticks only where corporate or frontier did, and that a closable approach, if built
  over, leaves no new dead end and passes the lane and walking self-checks. The existing self-checks don't catch a
  dead end (a stub just carries no cars), so the tests look for one directly.
- **Rollback:** revert the change. Nothing reads the table, and no simulation or snapshot change is involved.

## Amendment (2026-11-28): the first reader, empty lots by role
**Status:** Proposed, prototype. The roles and their rules are unchanged; the frontier rule (more than half the
buildable tiles empty lots) picks sectors 4, 5 and 30 on v4 seed 7 at tick 4032, and 29 to 35 on v4 seed 3.

- `tiles.js` `lotPlan(snap, layout, hq)`, called once in `buildCity`, gives each empty lot a use from a table keyed by
  its sector's role and its busiest frontage (`LOTS`). A role without a row parks cars; a new role's dressing is one
  more row. Frontage ranks a walk 3, a main street, the boulevard or the ring road 2, a local street 1, none 0.

  | Frontier lot | parking | market | food trucks | court | billboard | yard | vacant | pocket park |
  |---|---|---|---|---|---|---|---|---|
  | any (first draw) | 0.20 | | | | | | | |
  | on a walk | | 0.50 | 0.30 | 0.15 | | | | the rest |
  | on a main street or the ring road | | 0.20 | 0.30 | 0.25 | 0.12 | 0.10 | | the rest |
  | on a local street | | | 0.25 | 0.45 | | 0.15 | 0.05 | the rest |
  | no street | | | | | | | 0.06 | the rest |

  Shares in the street rows are of the lots that are not parking. Any other role: parking.
- The draw is keyed on the tile's column, row and the seed (`lotSeed`), so a lot keeps its use while it stays empty
  and its sector keeps its role. A building that replaces a lot takes all of its dressing.
- Everywhere, no more than 2 parking lots join edge to edge (4-neighbour, across streets too). Lots are taken in row
  order; one that would join a larger group becomes a pocket park. A lot can change use when a neighbouring lot is
  built on, since the cap reads its neighbours.
- A work yard needs works or rail within two tiles, or it is a pocket park.
- Parking is drawn exactly as before (the plaza, pushed toward its street, askew in the old town). Every other use is
  drawn square on its tile, every prop at least 1 m inside its edges (`INSET`), so nothing stands on a sidewalk or
  within a metre of a kerb. Only its ground reaches the tile's edge, and only where it meets another open lot with no
  street between. The ground is earth, its tint a blend in world space (one material, vertex colours), so open land
  reads as one piece.
- Pocket park, in one of four layouts picked by place so no two neighbours match: a walk between trees with a play
  corner (sand, a slide, a climbing frame); a ring of trees round a lawn with benches; a small paved square with
  planters and benches; or raised garden beds with trees behind. Each has a lamp with its pool. Sports court: a painted court with generic lines, a mesh cage at the ends or all round, two hoops or two
  small goals, two floodlights with pools, people at the side. Food trucks: two to four code-built trucks, each with a cab
  and windows, a band along its side, a lit hatch over a serving counter and its invented name lit on the roof; tables
  and benches, static strings of bulbs on poles, people. Night market: four to six of the detail kit's
  stalls (ADR-0020) round a lit aisle under strings of bulbs, people. Billboard: the roof billboard's frame and ads on
  posts, its lit face to its street. Vacant: earth and low scrub, no debris. Work yard: as before (fence, hut,
  containers two or three high, a truck or pipes, slabs, floodlights). Code-built from palette colours, merged per
  material with the city; people through `g.userData.standing` (people.js). No real lights; nothing flashes.
- A lot draws its grid lights only when the snapshot powers its tile (`on`). In a blackout, or outside every plant's
  service area, every court floodlight, park lamp, billboard and yard light is dark.
- **Generator light, a deliberate exception (owner decision, 2026-11-28).** Food trucks and night markets carry their
  own generator: on a tile the grid does not serve they stay lit, a blackout included, with a generator box and
  exhaust stack in a corner. Their light reads as off the grid: `generatorAmber` (warmer and dimmer than sodium),
  smaller and fainter pools, and the hatches, bulbs and stall lamps in the same tone. On a powered tile they use the
  grid's light and have no generator. This is consistent with ADR-0002: the snapshot's power flag describes grid
  service, not every light source, and the renderer still draws only uses the snapshot leaves room for (an empty lot).
- **Visitors (owner decision, 2026-11-28).** Every truck lot and market holds up to `VISIT_LOT` (3) groups of 2 to 5
  people (`g.userData.visitors`). `people.js` `visitorPlan` brings them out whoever lives in the sector, within
  `VISIT`: 45 people a sector and 180 in the city at density 1, each lot's first group before any lot's second. They
  come out while their sector is active, scale with the crowd panel's density, and none with `?crowd=off`. Courts
  and parks keep the residents' groups (`standing`).
- No cranes or building-site props on empty lots: the snapshot decides where building happens (ADR-0002).
- No change to lanes, signals, junctions or the ring road's bays.
- Open points:
  - Courts, billboards and parks stay dark off the grid; on v4 seed 7 most frontier courts and every billboard are.
  - People at courts and parks still follow the sector's residents, so the frontier's courts and parks stay mostly empty.
  - A frontier sector turning residential switches its lots from the frontier mix to parking and pocket parks in one
    snapshot; the ground's seams also change when a neighbour is built on. Lamps and signals are not dressed by role
    yet (both in `streets.js`).
- Tests: `tests/js/lot_dressing.test.mjs`, `tests/js/visitors.test.mjs`.
