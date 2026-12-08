# ADR-0022: Landmarks under construction

**Status:** Proposed (2026-12-08)

## Context
Since the city extent (ADR-0021) the city grows from a few blocks round the plaza, but the two landmarks stand finished from the moment they appear: the telecom tower complete at genesis, the IKARO headquarters (ADR-0007) complete on the first snapshot in which its whole site is open. A landmark that has always been there undercuts the young city. The owner asked for both to be seen being built (decisions of 2026-12-07; design note in the exchange, item 018).

## Decision
- **Renderer only.** Nothing is added to the simulation or the snapshot (ADR-0003): the stage is a pure function of the one snapshot drawn, `landmarkStage(snap)` (`web/src/stages.js`), returning `{ tower, hq }`.
- **Triggers by age in ticks.** The tower's age is the snapshot's `tick` (it stands from genesis); the headquarters' is its site's, `tick` minus the latest opening tick in `extent` of the blocks under the plan's `hq` site. Ages only grow, so a landmark never un-builds between two later snapshots, and every age reaches completion (a trigger on the count of city stages would never complete a landmark whose site opens in the last stage, and on a slow seed could keep the tower in scaffolding for days; a trigger on population flickers, and one snapshot cannot hold hysteresis).
- **Stages.**

  | landmark | 1 | 2 | 3 (complete) |
  |---|---|---|---|
  | telecom tower | frame, from genesis | shell, from tick 288 | from tick 576 |
  | headquarters | podium and cores, once its whole site is open | shell, at site age 288 | at site age 576 |

  `hq` is 0 while its site is not wholly open (it is not drawn, as before). No `extent` (schemas 4 to 6, older fixtures) means both complete, as before; so does a snapshot with no planned `hq` site.
- **Headquarters stages from its existing modules** (`buildHQ`): stage 1 the bases and first shafts, a raw concrete core rising from each to 76 m in a climbing formwork, a crane per tower, a hoarding round the site with site cabins in place of the plaza; stage 2 the stack through the hangar level, its top module wrapped in scaffold, a crane on each top, the plaza laid; stage 3 today's campus. Until complete the modules stand unlit, and there is no eye, no hovercars and no HQ people. The site, `hqCut`, the court and the masterplan are the same at every stage. The works are code-built stand-ins in a building site's materials (`tiles.js` `construction`, which shares the crane, `parts.js` `towerCrane`) until a Blender works kit replaces them.
- **The tower's stage models** (frame and shell) come later, from `tools/blender/telecom_tower.py` with a stage switch; until then the tower is drawn complete at every stage, though `landmarkStage` already returns its stage.
- **Ambient, allowed by the snapshot (ADR-0002).** Cranes, scaffold and work lights are decoration, never stored; they stand only because the snapshot, through the age, says the landmark is being built. Lights are steady; a blackout darkens them as it does every lit part; construction reads by shape (cranes, scaffold, bare concrete, hoarding), not by colour alone. Any crane motion added later stops under reduced motion.

## Alternatives considered
- **Construction state in the simulation:** exact, but a schema change for something the renderer can derive from data the snapshot already has.
- **Count of city stages** and **population thresholds**: rejected above.
- **Longer durations:** the owner chose two days for each landmark.

## Consequences
- **The genesis caveat.** The tower is complete from tick 576 (day 2). If the live city's genesis is set more than two days in the past, no visitor ever sees the tower being built; choosing the genesis seed and time (exchange item 015) must take that into account.
- The switch between stages is instant, at the tick the age crosses a threshold; visitors see it as a different state on their next load.
- On seed 11, simulation version 8: the tower is a frame to tick 287, a shell to 575 and complete from 576; the headquarters is absent to 719, at stage 1 from 720, stage 2 from 1008 and complete from 1296.
