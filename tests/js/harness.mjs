// Builds a seed's street plan, road graph and walking network in Node, without a GPU or a browser, for the
// regression tests. Buildings are not built: only what the cars and walkers use. Run the tests with
// `node --import ./tests/js/three-loader.mjs --test tests/js/` from the repo root (the loader maps 'three').
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

// textures.js draws on 2D canvases; here every canvas call is a no-op.
const ctx2d = new Proxy(function () {}, {
  get: (_, k) => (k === 'width' ? 1 : k === 'data' ? new Uint8ClampedArray(4) : ctx2d),
  apply: () => ctx2d,
  set: () => true,
});
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, getContext: () => ctx2d }) };
// three's FileLoader reports progress with the browser's ProgressEvent, which Node lacks.
globalThis.ProgressEvent ??= class extends Event { constructor(type, init) { super(type); Object.assign(this, init); } };

const THREE = await import('three');
const { cityPlan } = await import('../../web/src/city.js');
const { buildStreets } = await import('../../web/src/streets.js');
const { traffic } = await import('../../web/src/life.js');
const { network } = await import('../../web/src/people.js');

// A kit whose materials are all one placeholder and whose Blender models are empty groups, but for the kits' parts
// (KIT_SCENES below; the street cars need theirs to be built).
const mat = new THREE.MeshStandardMaterial();
mat.emissiveMap = new THREE.Texture();
const model = (name, roles) => {
  if (KIT_SCENES[name]) return kitModel(null)(name, roles);
  const g = new THREE.Group(), detail = new THREE.Group();
  detail.name = 'detail';
  g.add(detail);
  return g;
};
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : k === 'foldDetail' ? (g) => g : () => mat) });

// The detail, works, plant, lamp, tree and vehicle kits' parts (parts.js KIT_DETAIL, KIT_WORKS, KIT_PLANT, KIT_LAMPS; trees.js KIT_TREES;
// vehicles.js KIT_VEHICLES), read from web/assets/models (.glb, packed by gltfpack) with three's own loader and
// meshopt decoder, as the page reads them.
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
const { KIT_DETAIL, KIT_LAMPS, KIT_PLANT, KIT_WORKS } = await import('../../web/src/parts.js');
const { KIT_TREES } = await import('../../web/src/trees.js');
const { KIT_VEHICLES } = await import('../../web/src/vehicles.js');
// A .glb (tools/assets/gltfpack.py) through GLTFLoader with the meshopt decoder, as materials.js loadKit reads it. Texture
// references are dropped first (Node decodes no images; the CC0 models' maps are external files): names, meshes and
// materials stay as they are.
export async function readGlb(path) {
  const b = readFileSync(path), n = b.readUInt32LE(12), json = JSON.parse(b.subarray(20, 20 + n).toString('utf8'));
  for (const m of json.materials ?? []) for (const o of [m, m.pbrMetallicRoughness ?? {}]) for (const k of Object.keys(o)) if (k.endsWith('Texture')) delete o[k];
  delete json.textures; delete json.images; delete json.samplers;
  const text = Buffer.from(JSON.stringify(json).padEnd(Math.ceil(JSON.stringify(json).length / 4) * 4, ' '));
  const head = Buffer.alloc(20), rest = b.subarray(20 + n);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + text.length + rest.length, 8);
  head.writeUInt32LE(text.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  const glb = Buffer.concat([head, text, rest]);
  return new Promise((ok, fail) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length), '', ok, fail));
}
export const KIT_SCENES = Object.fromEntries(await Promise.all([...KIT_DETAIL, ...KIT_WORKS, ...KIT_PLANT, ...KIT_LAMPS, ...KIT_TREES, ...KIT_VEHICLES].map(async (name) => {
  return [name, (await readGlb(`web/assets/models/${name}.glb`)).scene];
})));

// kit.model (materials.js) for test kits: a detail kit part with roles[slot] on each mesh, throwing on a slot without a
// material as the real one does; any other model is empty (empty(): a group with its "detail" child).
export function kitModel(empty) {
  return (name, roles) => {
    if (!KIT_SCENES[name]) return empty();
    const g = KIT_SCENES[name].clone();
    g.traverse((o) => {
      if (!o.isMesh) return;
      const slot = o.material.name;
      o.material = roles[slot];
      if (!o.material) throw new Error(`${name}: no material for slot ${slot}`);
    });
    return g;
  };
}

// The snapshot for a seed: snapshots/004032.json for seed 7 if it is there, else a fresh one-day run of the sim, run
// once per seed for this process (its JSON text is kept and parsed afresh on every call, so no test sees another's
// changes).
const runs = new Map();
export function snapshot(seed) {
  const local = 'snapshots/004032.json';
  if (seed === 7 && existsSync(local)) {
    const snap = JSON.parse(readFileSync(local));
    if (snap.seed === 7) return snap;
  }
  if (!runs.has(seed)) runs.set(seed, JSON.stringify(series(seed, 288, 288).at(-1)));
  return JSON.parse(runs.get(seed));
}

// A frozen snapshot from tests/fixtures (gzipped JSON). A test that asserts one seed's specific outcome reads one of
// these, not a fresh run of the sim, so a new simulation version does not change what it tests.
export function fixture(name) {
  return JSON.parse(gunzipSync(readFileSync(join('tests', 'fixtures', name))));
}

// The local history of a seed in `dir`: the snapshots of every `every`-th tick from 0 to `ticks`, or null unless every
// one of them is there and belongs to that seed (a folder may hold only 004032.json, or another seed's run).
export function localSeries(seed, ticks, every, dir = 'snapshots') {
  const files = Array.from({ length: ticks / every + 1 }, (_, k) => join(dir, `${String(k * every).padStart(6, '0')}.json`));
  if (!files.every((f) => existsSync(f))) return null;
  const snaps = files.map((f) => JSON.parse(readFileSync(f)));
  return snaps.every((s) => s.seed === seed) ? snaps : null;
}

// A fresh run of the sim for a seed: the snapshots of every `every`-th tick from 0 to `ticks`. The tests that use it
// check the whole street plan, so the city extent (schema 7, ADR-0021) is dropped: every block open, as on a snapshot
// without one. city_extent.test.mjs tests the extent itself.
export function series(seed, ticks, every) {
  const out = mkdtempSync(join(tmpdir(), `v9-seed${seed}-`));
  try {
    execFileSync('uv', ['run', 'python', '-m', 'sim', '--ticks', String(ticks), '--seed', String(seed), '--out', out], { stdio: 'ignore' });
    return readdirSync(out).sort().filter((_, k) => k % every === 0).map((f) => {
      const { extent, ...snap } = JSON.parse(readFileSync(join(out, f)));
      return snap;
    });
  } finally {
    rmSync(out, { recursive: true, force: true }); // each run is ~0.1 GB, so never leave one in Temp
  }
}

const still = (x, z, out) => {
  out[0] = out[1] = 0;
  return out;
};

// Everything the circulation tests need for a snapshot: the layout as buildCity sets it up (city.js cityPlan: the
// HQ's cut, the masterplan), the streets, the road graph with the interchange's lanes, the walking network, and
// running traffic with a manual clock: run(seconds) steps it at 0.1 s, calling each(t) after every step.
// adjust(layout, hq), if given, changes the layout before the streets are built (a test trying a street change).
export function city(snap, adjust) {
  const { layout, hq } = cityPlan(snap);
  adjust?.(layout, hq);
  const streets = buildStreets(kit, layout, new THREE.Group());
  const roads = streets.roads; // carried out of town, with the interchange's lanes and each lane's moves
  const net = network(layout);
  const frame = [];
  const cars = traffic(kit, roads, (f) => frame.push(f), still, streets.hub, []);
  const run = (seconds, each) => {
    for (let k = 0; k < seconds * 10; k++) {
      for (const f of frame) f(0.1, 0, 0.1);
      each?.(cars.userData.clock());
    }
  };
  return { layout, streets, roads, net, run, trips: cars.userData.trips };
}

// The point d along a lane's polyline E, as [x, z].
export function on(E, d) {
  d = Math.max(0, Math.min(E.len, d));
  let i = 1;
  while (i < E.cum.length - 1 && E.cum[i] < d) i++;
  const f = (d - E.cum[i - 1]) / Math.max(1e-9, E.cum[i] - E.cum[i - 1]), a = E.pts[i - 1], b = E.pts[i];
  return [a[0] + (b[0] - a[0]) * f, a[2] + (b[2] - a[2]) * f];
}
// A car's body on lane E at d: a 4.4 x 1.9 m rectangle along its path (axles 1.4 m either side, as life.js places it).
export function body(E, d) {
  const r = on(E, d - 1.4), f = on(E, d + 1.4), l = Math.hypot(f[0] - r[0], f[1] - r[1]) || 1, u = [(f[0] - r[0]) / l, (f[1] - r[1]) / l];
  return { c: [(r[0] + f[0]) / 2, (r[1] + f[1]) / 2], u, v: [-u[1], u[0]] };
}
export const overlap = (A, B) => [A.u, A.v, B.u, B.v].every((ax) => {
  const ext = (R) => 2.2 * Math.abs(R.u[0] * ax[0] + R.u[1] * ax[1]) + 0.95 * Math.abs(R.v[0] * ax[0] + R.v[1] * ax[1]);
  return Math.abs((A.c[0] - B.c[0]) * ax[0] + (A.c[1] - B.c[1]) * ax[1]) < ext(A) + ext(B);
});
