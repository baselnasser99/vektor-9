// Everything in the air from the vehicle kit (tools/blender/vehicles.py, web/assets/models/kit-vehicles): the flying
// cars and the airship within budget and size (the hauler about 5.5 m, the HQ's executive car no larger than the car
// its docks were drawn for), the whole kit small; air traffic (vehicles.js airTraffic) only over the open city, its
// loops inside the extent on seed 11's stage extents and on constructed ones, its count from the population and the
// cap; the airships (atmosphere.js) on the same paths as before (rng(61)), about 4 to 1; and reduced motion holding
// every air car and airship still.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { cityPlan } from '../../web/src/city.js';
import { rng } from '../../web/src/geometry.js';
import { AIRSHIP, airships } from '../../web/src/atmosphere.js';
import { AIR, AIR_LANES, KIT_VEHICLES, SWITCH, airCount, airLoops, airTraffic, loopAt } from '../../web/src/vehicles.js';
import { KIT_SCENES, fixture, kitModel } from './harness.mjs';

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
const empty = () => new THREE.Group();
const model = kitModel(empty);
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : (...a) => tag(`${String(k)}:${a[0]}`)) });
const triangles = (scene) => {
  let n = 0;
  scene.traverse((o) => { if (o.isMesh) n += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
  return n;
};
const size = (name) => new THREE.Box3().setFromObject(KIT_SCENES[`kit-vehicles/${name}`]).getSize(new THREE.Vector3());

test('flying cars at most 600 triangles near and 70 far, the airship 2,500 and 400; the whole kit at most 450 KB', () => {
  for (const name of [...AIR, 'exec']) {
    assert.ok(triangles(KIT_SCENES[`kit-vehicles/${name}`]) <= 600, name);
    assert.ok(triangles(KIT_SCENES[`kit-vehicles/${name}_far`]) <= 70, `${name}_far`);
  }
  assert.ok(triangles(KIT_SCENES['kit-vehicles/airship']) <= 2500);
  assert.ok(triangles(KIT_SCENES['kit-vehicles/airship_far']) <= 400);
  assert.equal(KIT_VEHICLES.length, 18);
  const dir = join('web', 'assets', 'models', 'kit-vehicles');
  const bytes = readdirSync(dir).reduce((s, f) => s + statSync(join(dir, f)).size, 0);
  assert.ok(bytes <= 450_000, `${bytes} B`);
});

test('the hauler is about 5.5 x 3.6 m (its light bars a few cm proud); the executive car no larger than the old one its docks fit (2.55 x 5.05 m)', () => {
  const h = size('hauler'), e = size('exec');
  assert.ok(h.z <= 5.6 && h.z >= 5.3 && h.x <= 3.65, `hauler ${h.x.toFixed(2)} x ${h.z.toFixed(2)}`);
  assert.ok(e.x <= 2.55 && e.z <= 5.05, `exec ${e.x.toFixed(2)} x ${e.z.toFixed(2)}`);
  for (const name of AIR) assert.ok(size(name).z <= size('hauler').z + 1e-6, `${name} longer than the hauler`);
});

test('the airship is about 4 to 1: 80 m long, 20 m across its middle', () => {
  const pts = [];
  KIT_SCENES['kit-vehicles/airship'].traverse((o) => {
    if (!o.isMesh || o.material.name !== 'body') return;
    const p = o.geometry.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) pts.push(v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).clone());
  });
  const mid = pts.filter((v) => Math.abs(v.x) < 1), d = 2 * Math.max(...mid.map((v) => Math.hypot(v.y, v.z)));
  const len = Math.max(...pts.map((v) => v.x)) - Math.min(...pts.map((v) => v.x));
  assert.ok(Math.abs(len - 80) < 1.5, `length ${len}`);
  assert.ok(len / d > 3.6 && len / d < 4.4, `ratio ${(len / d).toFixed(2)}`);
});

// Extents: seed 11's six stages (genesis to day 4.5) and two constructed ones on the v4 seed 7 tiles.
const base = () => fixture('sim-v4-seed7-t4032.json.gz');
const NB = 12;
const shaped = (open) => ({ ...base(), extent: Array.from({ length: NB * NB }, (_, i) => (open(i % NB, Math.floor(i / NB)) ? 0 : -1)) });
const CASES = [
  ...fixture('landmark-stages-seed11-v8.json.gz').map((s) => [`seed 11 tick ${s.tick}`, { ...base(), tick: s.tick, extent: s.extent, plan: s.plan }]),
  ['a 2 x 2 core', shaped((a, b) => a >= 5 && a <= 6 && b >= 5 && b <= 6)],
  ['a ragged city', shaped((a, b) => Math.abs(a - 5.5) + Math.abs(b - 5.5) < 4 + ((a * 7 + b * 3) % 3))],
  ['every block open', base()],
];

test('air loops fly only over open blocks: every point of every loop over an open block, inside the extent', () => {
  for (const [name, snap] of CASES) {
    const { layout } = cityPlan(snap), { cross } = layout, loops = airLoops(layout);
    const blocks = (v) => cross.slice(0, -1).map((l, a) => a).filter((a) => cross[a].c - 0.01 <= v && v <= cross[a + 1].c + 0.01);
    for (const L of loops) {
      for (let s = 0; s < L.len; s += 2) {
        const [u, w] = loopAt(L, s), [x, z] = L.axis === 'x' ? [u, L.c + w] : [L.c + w, u];
        const ok = blocks(x).some((a) => blocks(z).some((b) => layout.openBlock(a, b)));
        assert.ok(ok, `${name}: loop ${L.axis}@${L.c} at (${x.toFixed(1)}, ${z.toFixed(1)}) over a closed block`);
      }
      assert.ok(L.y >= 70 && L.y <= 130, `${name}: height ${L.y}`);
      assert.ok(L.to - L.from >= AIR_LANES.shortest);
    }
    if (name === 'every block open') assert.equal(loops.length, 6);
  }
});

test('the number of air cars follows the population, one per 700 / s residents, up to round(220 * s); s defaults to 0.75', () => {
  assert.equal(SWITCH.air, 0.75);
  for (const s of [1, 0.75, 0.6]) {
    for (const [name, snap] of CASES) {
      const loops = airLoops(cityPlan(snap).layout), pop = snap.tiles.reduce((n, t) => n + (t.p ?? 0), 0);
      assert.equal(airCount(snap, loops, s), loops.length ? Math.min(Math.round(220 * s), Math.round(pop / (700 / s))) : 0, `${name} at ${s}`);
    }
    const snap = base(), scaled = (k) => ({ ...snap, tiles: snap.tiles.map((t) => ({ ...t, p: (t.p ?? 0) * k })) });
    const loops = airLoops(cityPlan(snap).layout), n = airCount(snap, loops, s);
    assert.ok(n > 0 && n < Math.round(AIR_LANES.cap * s), `${n} at ${s}`);
    assert.equal(airCount(scaled(3), loops, s), Math.round(220 * s)); // the cap holds
    assert.ok(airCount(scaled(0.5), loops, s) < n); // fewer people, fewer cars
  }
  const snap = base(), loops = airLoops(cityPlan(snap).layout);
  assert.equal(airCount(snap, loops), airCount(snap, loops, 0.75));
});

test('air traffic: every car drawn once, the hauler marks only on near haulers; reduced motion registers no motion', () => {
  const snap = base(), { layout } = cityPlan(snap), frames = [];
  const g = airTraffic(kit, snap, layout, (f) => frames.push(f), false);
  const meshes = g.children.filter((o) => o.name?.startsWith('vehicle:') && o.name !== 'vehicle:mark');
  assert.equal(meshes.reduce((s, m) => s + m.count, 0), airCount(snap, airLoops(layout)));
  assert.equal(frames.length, 1);
  const first = meshes.filter((m) => m.count).map((m) => new THREE.Matrix4().fromArray(m.instanceMatrix.array, 0));
  frames[0](1);
  assert.ok(meshes.filter((m) => m.count).some((m, k) => !new THREE.Matrix4().fromArray(m.instanceMatrix.array, 0).equals(first[k])), 'a second on, the cars have moved');
  const marks = g.children.find((o) => o.name === 'vehicle:mark');
  const nearHaulers = meshes.find((m) => m.name === 'vehicle:hauler').count;
  assert.equal(marks.count, nearHaulers);
  const still = [];
  airTraffic(kit, snap, layout, (f) => still.push(f), true);
  airships(kit, 400, (f) => still.push(f), true);
  assert.equal(still.length, 0, 'nothing in the air moves under reduced motion');
});

test('the airships fly the same paths as before: the same rng(61) draws in the same order', () => {
  const half = 437, frames = [], ships = airships(kit, half, (f) => frames.push(f), false), rand = rng(61);
  assert.equal(ships.length, AIRSHIP.count);
  for (const g of ships) {
    rand(); // the brand
    const r = half * (0.5 + rand() * 0.5), y = 240 + rand() * 80, a = rand() * Math.PI * 2;
    rand(); // the speed
    assert.ok(g.position.distanceTo(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)) < 1e-6);
    assert.ok(Math.abs(g.rotation.y + a) < 1e-9);
  }
  assert.equal(frames.length, 1);
});
