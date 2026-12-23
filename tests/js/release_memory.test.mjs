// Memory after the city is built (040c). city.js buildCity's release() empties the tree of parts as built before the
// merge (the closures it hands out share the context that holds it), and what main.js goes on to use still works.
// merge.js drops the CPU copy of each merged buffer once uploaded (a WebGL upload is simulated here by calling the
// attributes' upload callbacks): the bounds are there first, and geometry that is read later keeps its array.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildCityAsync } from '../../web/src/city.js';
import { buildDesert } from '../../web/src/desert.js';
import { mergeByMaterial } from '../../web/src/merge.js';
import { fixture, kitModel } from './harness.mjs';

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
const empty = () => {
  const g = new THREE.Group(), find = g.getObjectByName.bind(g);
  g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
  return g;
};
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? kitModel(empty) : k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a[0]}`)) });
const quiet = (f) => {
  const info = console.info;
  console.info = () => {};
  try { return f(); } finally { console.info = info; }
};
const upload = (root) => root.traverse((o) => {
  if (!o.geometry) return;
  for (const a of [...Object.values(o.geometry.attributes), o.geometry.index].filter(Boolean)) a.onUploadCallback();
});

test('the page build yields, reports ordered progress and releases only the unmerged parts', async () => {
  const snap = fixture('sim-v8-seed11-edge.json.gz').at(-1);
  const stages = [];
  let last = -1, yielded = false;
  queueMicrotask(() => { yielded = true; });
  const built = await buildCityAsync(kit, snap, (fraction, stage) => {
    if (last < 0) assert.equal(fraction, 0);
    else assert.ok(yielded);
    assert.ok(fraction > last && fraction <= 1);
    if (stage !== stages.at(-1)) stages.push(stage);
    last = fraction;
  });
  assert.equal(last, 1);
  assert.deepEqual(stages, ['streets', 'interchange', 'lots', 'parks', 'signs and crowns', 'merge', 'trees', 'done']);
  let root = built.crowns.values().next().value.group;
  while (root.parent) root = root.parent;
  assert.ok(root.children.length > 1000, `${root.children.length} lots and parts before`);
  const meshes = built.city.children.length, lods = built.details.map((d) => d.group.children.length);
  built.release();
  let left = 0;
  root.traverse((o) => { if (o !== root) left++; });
  assert.equal(left, 0, 'nothing left under the tree as built');
  assert.equal(root.children.length, 0);
  // What main.js takes from buildCity, after the release.
  assert.equal(built.city.children.length, meshes, 'the merged city is untouched');
  assert.deepEqual(built.details.map((d) => d.group.children.length), lods, 'and so are the detail groups');
  assert.ok(built.city.children.filter((m) => m.isMesh).every((m) => m.geometry.attributes.position.count > 0));
  assert.deepEqual(built.warp(10, 20, [1, 1]), [0, 0]);
  const desert = quiet(() => buildDesert(kit, built.edge, built.lines, () => {}, null, built.warp, built.edgeInfo));
  assert.ok(desert.children.length > 0, 'the desert builds from edge, lines, warp and edgeInfo');
  assert.ok(built.roads.nodes.length > 0 && built.roads.links.length > 0, 'the road graph for traffic');
  assert.ok(built.benches.length + built.lamps.length + built.food.length > 0, 'the people plan');
});

test('merged buffers drop their arrays on upload, after their bounds; geometry read later keeps its own', () => {
  const root = new THREE.Group(), steel = tag('steel:test'), shared = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 3; i++) root.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 1), steel)).children.at(-1).position.set(i * 3, 0, 0);
  const kitParts = new THREE.Group(); // detail kit parts: instanced, their geometry shared with the kit (parts.js kitPart)
  kitParts.userData.instanced = kitParts.userData.rigid = true;
  for (let i = 0; i < 2; i++) kitParts.add(new THREE.Mesh(shared, steel)).children.at(-1).position.set(0, i * 2, 5);
  root.add(kitParts);
  const merged = mergeByMaterial(root);
  const baked = merged.children.find((m) => !m.isInstancedMesh), instanced = merged.children.find((m) => m.isInstancedMesh);
  assert.ok(baked.geometry.boundingSphere && baked.geometry.boundingBox, 'bounds before upload');
  const box = new THREE.Box3().setFromObject(merged); // atmosphere.js rain reads the city's box this way
  upload(merged);
  assert.equal(baked.geometry.attributes.position.array, null, 'the merged copy is gone');
  assert.equal(baked.geometry.index.array, null);
  assert.equal(baked.geometry.index.count, 36 * 3, 'counts stay (stage.js bench reads them)');
  assert.ok(new THREE.Box3().setFromObject(merged).equals(box), 'the city box is unchanged after upload');
  // Kept: geometry that is not a merged buffer (the kit's shared part, its instances; trees, cars, water, the sky).
  assert.ok(instanced.geometry === shared && shared.attributes.position.array.length > 0, 'the kit part keeps its array');
  assert.ok(instanced.instanceMatrix.array.length > 0, 'instance matrices are kept (updated later)');
});
