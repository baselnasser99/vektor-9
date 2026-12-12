# ADR-0023: Power plants from a Blender kit

**Status:** Accepted (2026-12-12)

Supersedes the "built in code" decision of [ADR-0018](0018-power-plants-built-in-code.md) for the plant's large parts; its layouts, generator, operators and blackout stay.

## Context
ADR-0018 replaced the single SECTOR 07 model with plants built in code. That fixed three problems: every plant was the same building, its lights stayed on in a blackout, and it cost about 19,000 triangles and 1 MB. Later rounds gave the code-built plant panels (#116, #123), but its parts were still lathes, boxes and cylinders, and from close up it read as the same few shapes with panels on them (owner, 2026-12-12). A hyperboloid with ribs and a column-ring inlet, a lattice frame round twin flues, or a hall with a roof monitor, an annex and a recessed window band take many small members. Those are awkward and costly to keep in code, and modelling them is what the Blender kits (ADR-0020) are for.

## Decision
- **A kit of parts, assembled in code.** `tools/blender/plant_kit.py` exports nine parts to `web/assets/models/kit-plant/`: a cooling tower, a bank of fan cells, a flanged stack, a twin-flue stack in a lattice frame, a turbine hall, a switchgear bay, a pipe rack, a tank and a domed containment. Every large part also has a `_near` piece holding its rails, ribs and ladders. The rules are ADR-0020's: the pinned Blender 5.2.5 LTS, byte-identical reruns and a manifest, slot names only, and lit slots apart.
- **Variety stays in code.** `plant.js` keeps the three layouts (tower, twin, reactor), mirrored or not. It also keeps the plant's own generator, with the same draws in the same order as the code-built plant, so every tile keeps its layout, mirror, operator and heights; `tests/fixtures/plant-seeds-main.json` freezes them for 300 seeds. Each layout places and scales the parts: the tower to each height and radius, the hall to each width, height and depth. The gate, the door, the operator's sign, the transformers (detail kit), the yard and the pipes between parts stay in code.
- **Blackout stays.** `plantRoles` fills every slot from `palette.js`. The lit slots (amber, ice, throat, rim, red) and the gate's lamps become dark steel when the tile is dark.
- **Cost stays low.** Parts are not instanced: each part is baked with its lot into the city's merged meshes, which share the palette materials (cladding, steel, concrete, glow) with the rest of the city, so the kit adds no draw call of its own. The near pieces go into the plant's `detail` group, drawn only near the camera, so the distant version of every part is its silhouette alone.
- **Colours by role, in the city's tones.** The hall is slate panel cladding under a charcoal-clad roof; shells, stacks, the twin flue, the dome and the pipes are gunmetal cladding; frames, rails and bands are slate steel; pipes and insulators are gunmetal steel, with no bright metal. Red light at the throat, the rims, the containment's rings and the hall's windows breathes with the telecom tower's reactor (`kit.breathe`, `REACTOR_PULSE`), still under reduced motion. No new colours.
- The detail kit's `tower_base` and `stack_head` are no longer placed. Their files stay in `kit-detail`, unloaded.

## Alternatives considered
- **More shapes in code:** more code for every rib and rail, and still awkward for lattices and lathes with profiles.
- **Whole plants in Blender again (ADR-0018's SECTOR 07):** one building everywhere, plus a second set of materials for blackouts.
- **Instanced kit parts (like the works kit):** measured in the prototype, with every part and slot its own city-wide draw call: +66 to +79 draw calls.

## Consequences
- At most about 4,600 triangles a plant always drawn and 6,300 close up (the code-built plant: 6,100 to 7,600 with its detail). Files: about 454 KB of glTF (83 KB gzip).
- Draw calls and frame time within noise of the code-built plant (numbers in the PR).
- Changing a part means editing `plant_kit.py`, rerunning it in Blender 5.2.5 LTS and copying the printed hashes into the manifest (`kit_manifest.test.mjs` fails until they agree).
- `plant_kit.test.mjs` checks the frozen per-seed plants, blackouts and the triangle and byte budgets; `mesh_geometry.test.mjs` checks every kit part as exported.
