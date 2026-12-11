// The interchange's land as a building site (interchangeSite.js), on the v4 seed 7 fixture with a constructed extent
// (as city_extent.test.mjs): with only the plaza's blocks open the interchange is planned but carries no cars, and its
// land is a site; with its blocks open it is drawn and the site is gone (and with no extent at all). The site stands
// inside the city, short of the East Gate; at ground level (under 10 m: a crane's jib swings over) nothing of it is on
// a street corridor; nothing comes within 2 m of the young link; cranes, cabins and light masts stand off every planned
// carriageway, ramp and slip (only the pier works, and the hoarding round the land, stand on them). Two builds place
// the same parts. Its lights follow the power: dark in a blackout, lit when powered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { interchangeSite, LINK } from '../../web/src/interchangeSite.js';
import { plan } from '../../web/src/interchange.js';
import { city, fixture, kitModel } from './harness.mjs';

const base = fixture('sim-v4-seed7-t4032.json.gz'), NB = base.size / 4;
const withOpen = (open, snap = base) => ({ ...snap, extent: Array.from({ length: NB * NB }, (_, i) => (open(i % NB, Math.floor(i / NB)) ? 0 : -1)) });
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
const site = (snap) => {
  const { layout } = quiet(() => city(snap)); // the layout with the young link (gateRoad), as main.js hands it over
  const g = interchangeSite(kit, layout, () => 0);
  g.updateMatrixWorld(true);
  return { layout, g, parts: g.children.map((o) => ({ name: o.name.replace('kit-works/', ''), box: new THREE.Box3().setFromObject(o) })) };
};
const young = site(withOpen((a, b) => a >= 5 && a <= 6 && b >= 5 && b <= 6)); // the plaza's 2 x 2, open from genesis

test('a site while the interchange is planned but carries no cars; none once it is drawn, or with no extent', () => {
  assert.ok(young.layout.planned && !young.layout.expressway);
  const n = (name) => young.parts.filter((p) => p.name === name).length;
  assert.ok(n('hoarding') > 100 && n('formwork') >= 4 && n('cabin') >= 2 && n('light_mast') >= 1, JSON.stringify(Object.groupBy(young.parts, (p) => p.name), (k, v) => (Array.isArray(v) ? v.length : v)));
  const cranes = young.parts.filter((p) => p.name === 'crane_head');
  assert.ok(cranes.length >= 1 && cranes.length <= 3, `${cranes.length} cranes`);
  for (const [name, snap] of [['drawn', withOpen((a, b) => !(a >= 8 && b >= 8))], ['no extent', base]]) {
    const { layout, parts } = site(snap);
    assert.ok(layout.planned && layout.expressway, name);
    assert.equal(parts.length, 0, name);
  }
});

test('inside the city, off the street corridors at ground level, 2 m clear of the young link', () => {
  const { layout, parts } = young, { from } = layout.gateRoad;
  for (const { name, box } of parts) {
    const at = `${name} at ${box.min.x.toFixed(1)}..${box.max.x.toFixed(1)}, ${box.min.z.toFixed(1)}..${box.max.z.toFixed(1)}`;
    assert.ok(box.max.x < layout.hi && Math.max(-box.min.z, box.max.z) < layout.hi, `${at}: past the city's edge`);
    if (box.max.x > from - 2) assert.ok(box.min.z > LINK + 2 || box.max.z < -LINK - 2, `${at}: on the young link`);
    if (box.min.y > 10) continue; // a crane's jib, overhead
    for (const l of layout.cross) for (const ax of ['x', 'z']) assert.ok(box.max[ax] < l.c - l.w / 2 + 0.05 || box.min[ax] > l.c + l.w / 2 - 0.05, `${at}: on the corridor at ${ax} = ${l.c}`);
  }
});

test('cranes, cabins and light masts off every planned carriageway, ramp and slip', () => {
  const P = plan(young.layout), decks = [{ pts: [[P.x0, 0, P.z0], [young.layout.hi, 0, P.z0]], half: 15 }, ...P.decks]; // the expressway, 30 m wide
  const off = ([x, z], a, b) => {
    const [dx, dz] = [b[0] - a[0], b[2] - a[2]], l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / l)) : 0;
    return Math.hypot(x - a[0] - t * dx, z - a[2] - t * dz);
  };
  let seen = 0;
  for (const { name, box } of young.parts) {
    if (!['crane_mast', 'cabin', 'light_mast'].includes(name)) continue;
    seen++;
    const c = box.getCenter(new THREE.Vector3()), r = Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2;
    for (const D of decks) for (let i = 1; i < D.pts.length; i++) assert.ok(off([c.x, c.z], D.pts[i - 1], D.pts[i]) > (D.half ?? 4) + r, `${name} at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`);
  }
  assert.ok(seen > 0);
});

test('two builds place the same parts', () => {
  const again = site(withOpen((a, b) => a >= 5 && a <= 6 && b >= 5 && b <= 6)), key = (p) => `${p.name} ${p.box.min.toArray().map((v) => v.toFixed(3))} ${p.box.max.toArray().map((v) => v.toFixed(3))}`;
  assert.deepEqual(again.parts.map(key), young.parts.map(key));
});

test('dark in a blackout, lit when powered', () => {
  const lights = (g) => {
    const out = new Set();
    g.traverse((o) => { if (o.isMesh && (o.material.name.startsWith('glow:') || o.material.name === 'warning')) out.add(o.material.name); });
    return [...out];
  };
  const off = { ...base, tiles: base.tiles.map((t) => ({ ...t, on: false })) };
  assert.deepEqual(lights(site(withOpen((a, b) => a >= 5 && a <= 6 && b >= 5 && b <= 6, off)).g), []);
  assert.ok(lights(young.g).length > 0);
});
