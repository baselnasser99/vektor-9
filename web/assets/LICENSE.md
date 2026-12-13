# Third-party assets

Everything in this folder except `models/telecom_tower/` comes from [Poly Haven](https://polyhaven.com) and is released under **CC0** (public domain). Downloaded 2026-11-03 at 1k resolution, unmodified except as noted below.

## Textures (`textures/<name>/`: `diff` color, `nor` OpenGL normal, `arm` AO/roughness/metalness)

Stored as WebP where `web/src/materials.js` `MAP_FORMAT` says so (every map except `aerial_asphalt_01` `diff` and `nor` and `metal_grate_rusty` `arm`): re-encoded from the Poly Haven 1k JPGs by `tools/assets/pack_textures.py` with gltfpack 1.3 (meshoptimizer, MIT; libwebp, BSD-3), same size and content; source JPG hashes in `textures/manifest.json`. The JPG maps are the downloads, unmodified.

- `rusty_corrugated_iron`
- `rusty_painted_metal`
- `box_profile_metal_sheet`
- `metal_grate_rusty`
- `aerial_asphalt_01`
- `blue_metal_plate` (downloaded 2026-12-11; `nor` and `arm` only, the colour map not used or committed): the metal panel walls' relief and roughness
- `factory_wall` (downloaded 2026-12-11; `nor` and `arm` only, the colour map not used or committed): the plant's ribbed cladding
- `concrete_tiles` (downloaded 2026-12-11; `nor` and `arm` only, the colour map not used or committed): the sidewalk paving's slab relief and roughness

## Models (`models/<name>/`, glTF)

- `modular_industrial_pipes_01`
- `modular_airduct_circular_01`
- `modular_fire_escape`
- `utility_box_01`

`modular_airduct_circular_01` and `modular_fire_escape` are stored as one `.glb` each, packed by gltfpack 1.3 (EXT_meshopt_compression, float attributes; `tools/assets/pack_models.py`): the geometry re-encoded, not changed; their texture files unmodified. The other two are not used by any page and stay as downloaded.

## Our own

Every model of our own is stored as one `.glb` packed by gltfpack 1.3 (EXT_meshopt_compression, float attributes) after its export: the geometry re-encoded, not changed (hashes and flags in the `manifest.json` files).

- `models/telecom_tower`: the city's telecom tower, an original design built by `tools/blender/telecom_tower.py`.
- `models/kit-detail`: the detail kit for plants and market halls (stall, shutter, transformer, tower base, dock, stack head), original designs built by `tools/blender/detail_*.py`.

## Code (`web/vendor/`)

- `three/`: three.js r170, MIT (`three/LICENSE`). `addons/postprocessing/SMAAPass.js` and `addons/shaders/SMAAShader.js` added 2026-12-12 from the same release, unmodified.
- `three/addons/libs/meshopt_decoder.module.js`: from three.js r170 (meshoptimizer's decoder, MIT), added 2026-12-13, unmodified.
- `n8ao/`: N8AO 2.1.1, CC0 1.0 (`n8ao/LICENSE`; notes in `n8ao/NOTES.md`). `n8ao/postprocessing-stub.js` is our own.
