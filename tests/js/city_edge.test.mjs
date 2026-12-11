// The growing edge and the outskirts (edge.js, exchange item 026 step 2), on the v4 seed 7 fixture with a constructed
// extent (as city_extent.test.mjs). Grow only on edge blocks' empty lots, about one in three of them, and none on a
// full city; nothing on the interchange's land, the young link or the +x road's corridor; yards placed for one side
// stay put when a later block closes a side of another; containers at most two high; two builds the same; dark in a
// blackout; a triangle budget.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildEdge, edgeBlock, edgeTiles } from '../../web/src/edge.js';
import { HALF, TILE } from '../../web/src/world.js';
import { city, fixture, kitModel } from './harness.mjs';

const base = fixture('sim-v4-seed7-t4032.json.gz'), NB = base.size / 4;
const withOpen = (open, snap = base) => ({ ...snap, extent: Array.from({ length: NB * NB }, (_, i) => open(i % NB, Math.floor(i / NB))) });
const plaza = (a, b) => (a >= 5 && a <= 6 && b >= 5 && b <= 6 ? 0 : -1);
const grown = (a, b) => (plaza(a, b) === 0 ? 0 : (b === 5 && a >= 2 && a <= 4) || (a === 6 && b >= 2 && b <= 4) ? 100 + a + b : -1); // arms west and north
const mats = new Map(), tag = (n) => mats.get(n) ?? mats.set(n, Object.assign(new THREE.MeshStandardMaterial(), { name: n })).get(n);
const empty = () => {
  const g = new THREE.Group(), find = g.getObjectByName.bind(g);
  g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
  return g;
};
const model = kitModel(empty);
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? (name, roles) => Object.assign(model(name, roles), { name }) : k === 'warning' ? () => tag('warning') : (...a) => tag(`${String(k)}:${a[0]}`)) });
const quiet = (f) => {
  const info = console.info;
  console.info = () => {};
  try { return f(); } finally { console.info = info; }
};
const build = (snap, flags = ['grow', 'out']) => {
  const { layout } = quiet(() => city(snap)), set = new Set(flags), info = edgeTiles(snap, layout, set);
  const g = buildEdge(kit, layout, () => 0, info, set);
  g.updateMatrixWorld(true);
  const parts = g.children.map((o) => ({ name: o.name || 'stack', box: new THREE.Box3().setFromObject(o), o }));
  return { layout, info, g, parts };
};
const key = (p) => `${p.name} ${p.box.min.toArray().map((v) => v.toFixed(2))} ${p.box.max.toArray().map((v) => v.toFixed(2))}`;
const young = build(withOpen(grown));

test('grow: only on the edge blocks\' empty lots, none on a full city', () => {
  const { layout, info } = young;
  assert.ok(info.lots.length > 0);
  for (const [x, z] of info.lots) assert.ok(edgeBlock(layout, Math.floor(layout.tileAt(x) / HALF), Math.floor(layout.tileAt(z) / HALF)), `lot at ${x}, ${z}`);
  for (const snap of [base, withOpen(() => 0)]) assert.equal(build(snap, ['grow']).parts.length, 0);
});

test('grow: about one in three of the edge blocks\' empty lots is unfinished', () => {
  const snap = withOpen((a, b) => ((a + b) % 2 === 0 ? 0 : -1)), { layout } = quiet(() => city(snap)), info = edgeTiles(snap, layout), { n } = layout; // a checkerboard: every open block on the edge
  const lots = snap.tiles.filter((t, i) => t.k === 'lot' && layout.openTile(i % n, Math.floor(i / n)) && edgeBlock(layout, Math.floor((i % n) / HALF), Math.floor(Math.floor(i / n) / HALF)));
  const share = info.lots.length / lots.length;
  assert.ok(lots.length > 100 && share >= 0.25 && share <= 0.45, `${info.lots.length} of ${lots.length} (${(100 * share).toFixed(0)} %)`);
});

test('nothing on the interchange\'s land, the young link or the +x road\'s corridor', () => {
  const { layout, info, parts } = young, { from } = layout.gateRoad;
  for (const { name, box } of parts) {
    const c = box.getCenter(new THREE.Vector3()), at = `${name} at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`;
    assert.ok(!(c.x > 0 && Math.abs(c.z) < 40), `${at}: the +x road`);
    assert.ok(!(box.max.x > from - 4 && box.min.z < 9.25 + 2 && box.max.z > -9.25 - 2), `${at}: the young link`);
    for (const [x, z] of info.roads) assert.ok(box.max.x < x - TILE / 2 || box.min.x > x + TILE / 2 || box.max.z < z - TILE / 2 || box.min.z > z + TILE / 2, `${at}: the interchange's tile ${x}, ${z}`);
  }
});

test('out: yards stay put when a block opens later (one beside the north arm: it closes that side)', () => {
  const before = build(withOpen(grown), ['out']), far = [7, 3], after = build(withOpen((a, b) => (a === far[0] && b === far[1] ? 500 : grown(a, b))), ['out']);
  const { cross } = before.layout, cx = (cross[far[0]].c + cross[far[0] + 1].c) / 2, cz = (cross[far[1]].c + cross[far[1] + 1].c) / 2;
  const keep = new Set(after.parts.map(key)), mine = before.parts.filter(({ box }) => Math.hypot(box.getCenter(new THREE.Vector3()).x - cx, box.getCenter(new THREE.Vector3()).z - cz) > 250);
  assert.ok(mine.length > 20, `${mine.length} parts away from the new block`);
  for (const p of mine) assert.ok(keep.has(key(p)), key(p));
});

test('containers at most two high, as plain stacks; two builds the same', () => {
  const stacks = young.parts.filter((p) => p.name === 'stack' && p.o.material.name.startsWith('steel:'));
  assert.ok(stacks.length > 0 && young.parts.every((p) => p.name !== 'kit-works/container'));
  for (const { box } of stacks) assert.ok(box.max.y - box.min.y < 2 * 2.59 + 0.01);
  assert.deepEqual(build(withOpen(grown)).parts.map(key), young.parts.map(key));
});

test('dark in a blackout: no light anywhere when the city has no power', () => {
  const dark = build(withOpen(grown, { ...base, tiles: base.tiles.map((t) => ({ ...t, on: false })) }));
  const lit = [];
  dark.g.traverse((o) => { if (o.isMesh && (o.material.name.startsWith('glow:') || o.material.name === 'warning')) lit.push(o.material.name); });
  assert.deepEqual([...new Set(lit)], []);
  const on = [];
  young.g.traverse((o) => { if (o.isMesh && o.material.name.startsWith('glow:')) on.push(o); });
  assert.ok(on.length > 0, 'lights when powered');
});

test('budget: under 250k triangles for the young city\'s edge and outskirts', () => {
  let tris = 0;
  young.g.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  assert.ok(tris < 250000, `${Math.round(tris)} triangles`);
});
