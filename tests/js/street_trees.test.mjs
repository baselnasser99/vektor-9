// The tree kit (tools/blender/street_trees.py, web/assets/models/kit-trees; trees.js, parts.js tree): every tree stands
// where main's cone tree stood (tests/fixtures/tree-positions-main.json.gz, recorded from main before the kit on four
// frozen fixtures: x, z and height, less the corner trees at the built edge, ends.js; the foot's height is not compared, since the court's and the pocket squares' trees
// now stand in the kit's planter on the paving instead of on a concrete box), each species where it belongs, the
// models within budget, every tree in exactly one of near and far, and planter light lines dark in a blackout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { buildCity, cityPlan } from '../../web/src/city.js';
import { buildEnds } from '../../web/src/ends.js';
import { courtPlan, court } from '../../web/src/tiles.js';
import { rng } from '../../web/src/geometry.js';
import { HALF } from '../../web/src/world.js';
import { KIT_TREES, NEAR, PLANTER, SPECIES, treeField } from '../../web/src/trees.js';
import { KIT_SCENES, fixture, kitModel } from './harness.mjs';

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
const empty = () => {
  const g = new THREE.Group(), find = g.getObjectByName.bind(g);
  g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
  return g;
};
const model = kitModel(empty);
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a[0]}`)) });
const quiet = (f) => {
  const info = console.info;
  console.info = () => {};
  try { return f(); } finally { console.info = info; }
};

const base = () => fixture('sim-v4-seed7-t4032.json.gz');
const CASES = {
  'sim-v3-seed3-t288.json.gz': () => fixture('sim-v3-seed3-t288.json.gz'),
  'sim-v3-seed7-t288.json.gz': () => fixture('sim-v3-seed7-t288.json.gz'),
  'sim-v4-seed7-t4032.json.gz': base,
  'landmark-stages-seed11-v8.json.gz#5': () => {
    const s = fixture('landmark-stages-seed11-v8.json.gz')[5];
    return { ...base(), tick: s.tick, extent: s.extent, plan: s.plan };
  },
};
const MAIN = JSON.parse(gunzipSync(readFileSync('tests/fixtures/tree-positions-main.json.gz')));
const cities = new Map();
const city = (name) => cities.get(name) ?? cities.set(name, quiet(() => {
  const snap = CASES[name](), built = buildCity(kit, snap);
  return { snap, built, trees: built.city.userData.trees.userData.trees };
})).get(name);

for (const name of Object.keys(CASES)) {
  test(`${name}: every tree where main's stood, as tall, none added or lost`, () => {
    const key = (x, z, h) => `${x.toFixed(2)} ${z.toFixed(2)} ${h.toFixed(3)}`;
    // The corner spots at the built edge (ends.js, after the fixture was recorded) add one tree each: left out here.
    const ends = [];
    buildEnds(kit, cityPlan(city(name).snap).layout).traverse((o) => o.userData.tree && ends.push(key(o.position.x, o.position.z, o.userData.tree.h)));
    const ours = city(name).trees.map((t) => key(t.where.x, t.where.z, t.h)).filter((k) => !ends.includes(k)).sort();
    assert.equal(city(name).trees.length - ours.length, ends.length, 'every corner tree drawn once');
    const main = MAIN[name].map(([x, , z, h]) => key(x, z, h)).sort();
    assert.equal(ours.length, main.length, 'count');
    assert.deepEqual(ours, main);
  });
}

test('species by place (v4 seed 7): bare in parks and the interchange green, umbrella trees in planters on the court and the plaza, columnar always potted', () => {
  const { snap, built, trees } = city('sim-v4-seed7-t4032.json.gz'), { layout } = cityPlan(snap), { n, pos } = layout;
  const tileOf = ({ x, z }) => {
    const near = (v) => [...Array(n).keys()].reduce((a, b) => (Math.abs(pos(b) - v) < Math.abs(pos(a) - v) ? b : a), 0);
    return snap.tiles[near(z) * n + near(x)];
  };
  const { c } = built.hub, plaza = trees.filter((t) => t.kind === 'umbrella' && t.planter && Math.max(Math.abs(t.where.x - c), Math.abs(t.where.z - c)) < 60);
  assert.equal(plaza.length, 12, 'three umbrella trees in planters at each corner of the plaza');
  const parks = trees.filter((t) => tileOf(t.where).k === 'park' && !plaza.includes(t)); // the plaza stands on park tiles
  assert.ok(parks.length > 20, `${parks.length} park trees`);
  assert.ok(parks.every((t) => !t.planter && t.kind !== 'columnar'), 'park trees stand bare, broad or umbrella');
  assert.ok(parks.some((t) => t.kind === 'umbrella') && parks.some((t) => t.kind === 'broad'), 'both in the parks');
  const green = trees.filter((t) => tileOf(t.where).k === 'road' && !t.planter);
  assert.ok(green.length > 10 && green.every((t) => t.kind === 'broad'), `${green.length} bare broad trees on the interchange green`);
  const columnar = trees.filter((t) => t.kind === 'columnar');
  assert.ok(columnar.length > 0 && columnar.every((t) => t.planter), 'columnar trees, all potted (the walks)');
  assert.ok(trees.filter((t) => t.kind === 'broad' && t.planter).length > 100, 'broad street trees in planters');
});

test('the HQ court (v4 seed 7): umbrella trees in planters, their light lines dark in a blackout', () => {
  const snap = base(), { layout, hq } = cityPlan(snap), { n } = layout, plan = courtPlan(snap, layout, hq);
  const marks = (lit) => {
    const root = new THREE.Group();
    for (const i of plan.keys()) {
      const rand = rng(snap.tiles[i].s);
      rand();
      root.add(court(kit, rand, lit, (i % n + 1) % HALF === 0, plan.get(i)));
    }
    return root;
  };
  for (const lit of [true, false]) {
    const field = treeField(kit, marks(lit)), all = field.userData.trees;
    assert.ok(all.length > 20, `${all.length} court trees`);
    assert.ok(all.every((t) => t.kind === 'umbrella' && t.planter), 'umbrella trees in planters');
    const near = all[0].where.clone().setY(10);
    field.userData.lod(near);
    const { near: potted } = field.userData.meshes.find((m) => m.kind === 'umbrella');
    assert.ok(potted.count > 0);
    const on = [...potted.geometry.attributes.aLit.array.slice(0, potted.count)];
    assert.ok(on.every((v) => v === (lit ? 1 : 0)), `light lines ${lit ? 'lit' : 'dark'}: ${on.join('')}`);
  }
});

test('budgets: a near tree with its planter at most 450 triangles, far at most 60; at most 8 tree draw calls', () => {
  const tris = (name) => {
    let t = 0;
    KIT_SCENES[`kit-trees/${name}`].traverse((o) => { if (o.isMesh) t += o.geometry.index.count / 3; });
    return t;
  };
  assert.equal(KIT_TREES.length, 9);
  for (const s of SPECIES) {
    assert.ok(tris(s) + tris(PLANTER[s]) <= 450, `${s} near with planter: ${tris(s) + tris(PLANTER[s])}`);
    assert.ok(tris(`${s}_far`) <= 60, `${s} far: ${tris(`${s}_far`)}`);
  }
  const meshes = city('sim-v4-seed7-t4032.json.gz').built.city.userData.trees.children;
  // per species near in a planter and far (6), and near bare only for the species that stand in grass (broad, umbrella)
  assert.ok(meshes.length <= 8, `${meshes.length} tree meshes`);
  assert.ok(meshes.every((m) => m.isInstancedMesh), 'instanced');
});

test('after every swap each tree is in exactly one of near (potted or bare) and far, near within NEAR m', () => {
  const field = city('sim-v4-seed7-t4032.json.gz').built.city.userData.trees;
  for (const cam of [[0, 30, 0], [300, 5, -200], [-400, 60, 400], [1500, 450, 1300], [0, 30, 0]].map((p) => new THREE.Vector3(...p))) {
    field.userData.lod(cam);
    for (const { kind, near, bare, far } of field.userData.meshes) {
      const trees = field.userData.trees.filter((t) => t.kind === kind), inNear = trees.filter((t) => t.where.distanceTo(cam) < NEAR);
      const count = (m) => (m && m.visible ? m.count : 0);
      assert.equal(count(near) + count(bare) + count(far), trees.length, `${kind} at ${cam.toArray()}`);
      assert.equal(count(near), inNear.filter((t) => t.planter).length, `${kind} near potted`);
      assert.equal(count(bare), inNear.filter((t) => !t.planter).length, `${kind} near bare`);
    }
  }
});
