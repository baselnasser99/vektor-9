// Massing variants (families.js MASSINGS, massingVariant): offices and luxury towers take one of five massings each
// from their tile's place and the map's seed. Built tile by tile on the frozen v4 seed 7 fixture with the generator
// sequence city.js gives each house (footprint, glass or concrete, then the building), every variant on every
// office and luxury tile: each keeps within today's footprint and height and about today's glass, and the walls
// city.js wallOf finds for signs, billboards and skybridges are clear of every part standing out in front.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityPlan, surroundings, wallOf } from '../../web/src/city.js';
import { MASSINGS, building, familyOf, massingVariant } from '../../web/src/families.js';
import { rng } from '../../web/src/geometry.js';
import { BLOCK, F, TALL } from '../../web/src/world.js';
import { fixture, kitModel } from './harness.mjs';

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
const empty = () => {
  const g = new THREE.Group(), find = g.getObjectByName.bind(g);
  g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
  return g;
};
const model = kitModel(empty);
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : k === 'foldDetail' ? (g) => g
  : k === 'windows' ? (seed, lit, concrete, kind) => tag(`windows:${seed}:${lit}:${concrete}:${kind}`) : (...a) => tag(`${String(k)}:${a[0]}`)) });

const snap = fixture('sim-v4-seed7-t4032.json.gz'), { layout } = cityPlan(snap), n = layout.n, near = surroundings(snap, layout);

// Every office and luxury house tile, as city.js sees it: { i, t, col, row, family, fw, town, build(mass) }.
const towers = snap.tiles.flatMap((t, i) => {
  if (t.k !== 'house') return [];
  const col = i % n, row = Math.floor(i / n), rand = rng(t.s);
  const fw = t.f < 6 ? 7.5 + rand() * 3 : t.f < TALL ? 9.5 + rand() * 3 : 11 + rand() * 1.5; // city.js footprint
  const sector = Math.floor(row / BLOCK) * (n / BLOCK) + Math.floor(col / BLOCK);
  const family = familyOf(t, near[i], !(((sector * 7 + snap.seed) % 2 === 0) !== (rand() < 0.25)));
  if (!MASSINGS[family]) return [];
  const state = rand(), build = (mass) => { // the same generator state each time
    const r = rng(t.s);
    r(); r();
    return building(kit, t, r, fw, family, col + 2 * row, false, mass, true); // straight: the curves have their own tests (tower_forms)
  };
  return state >= 0 ? [{ i, t, col, row, family, fw, town: layout.inTown(col, row), build }] : [];
});
const variants = (family) => [...Array(MASSINGS[family].length * 4).keys()];

const box = new THREE.Box3();
function measure(g) { // footprint bound, walls' top, glass area on vertical faces not inside another part
  g.updateWorldMatrix(true, true);
  const all = new THREE.Box3(), solids = [];
  let top = 0, glass = 0;
  g.traverse((m) => { if (m.isMesh && m.parent === g) solids.push([m, new THREE.Box3().setFromObject(m)]); });
  const hidden = (m, p) => solids.some(([o, b]) => o !== m && b.containsPoint(p));
  g.traverse((m) => {
    if (!m.isMesh) return;
    all.union(box.setFromObject(m));
    if (m.parent !== g || !m.material.name.startsWith('windows:') || m.material.name.endsWith(':shop')) return; // the rooms, not the roof's parts
    top = Math.max(top, box.max.y);
    const p = m.geometry.attributes.position, idx = m.geometry.index, s = m.scale, [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let k = 0; k < (idx ? idx.count : p.count); k += 3) {
      const at = (v, j) => v.fromBufferAttribute(p, idx ? idx.getX(k + j) : k + j).multiply(s);
      at(a, 0); at(b, 1); at(c, 2);
      const nrm = b.clone().sub(a).cross(c.clone().sub(a)), out = a.clone().add(b).add(c).divideScalar(3).add(m.position).addScaledVector(nrm.clone().normalize(), 0.05);
      if (Math.abs(nrm.y) < 0.5 * nrm.length() && !hidden(m, out)) glass += nrm.length() / 2;
    }
  });
  return { all, top, glass };
}

test('the fixture has enough offices and luxury towers to judge', () => {
  const count = (f) => towers.filter((t) => t.family === f).length;
  assert.ok(count('office') > 300 && count('luxury') > 200, `${count('office')} offices, ${count('luxury')} luxury`);
});

// Today's footprint bound: the lobby's cap, or where a halo crown (roofs.js crown: its lit rim 0.9 m past its top) reaches on
// today's widest office top (0.82 of the footprint).
const bound = ({ family, fw }) => Math.max((fw * (family === 'office' ? 0.92 : 0.95)) / 2 + 0.3, fw * 0.41 + 0.9) + 1e-6;

test('every variant keeps within today\'s footprint, reaches today\'s height and keeps today\'s glass within 10 %', () => {
  for (const tw of towers) {
    const today = measure(tw.build(0)), b = Math.max(bound(tw), ...['x', 'z'].flatMap((ax) => [-today.all.min[ax], today.all.max[ax]])); // or today's own reach (its lobby lamp)
    assert.ok(Math.abs(today.top - tw.t.f * F) < 1e-3, `tile ${tw.i}: today's walls reach H, not ${today.top}`);
    for (const v of variants(tw.family)) {
      const got = measure(tw.build(v)), kind = MASSINGS[tw.family][v % MASSINGS[tw.family].length];
      for (const ax of ['x', 'z']) {
        assert.ok(got.all.min[ax] >= -b && got.all.max[ax] <= b, `tile ${tw.i} ${kind}: ${got.all.min[ax].toFixed(2)} to ${got.all.max[ax].toFixed(2)} along ${ax}, bound ${b.toFixed(2)}`);
      }
      assert.ok(Math.abs(got.top - today.top) < 1e-3, `tile ${tw.i} ${kind}: walls reach ${got.top}, not ${today.top}`);
      const r = got.glass / today.glass - 1;
      assert.ok(Math.abs(r) <= 0.1, `tile ${tw.i} ${kind}: glass ${(r * 100).toFixed(1)} % from today's`);
    }
  }
});

// Each wall wallOf finds is clear: no part of the building at least 1 m across (today's corner columns are 0.7 m
// and stand proud of the mechanical floors) stands more than 0.4 m in front of it over its span and heights.
// Heights and widths as the consumers ask.
test('signs, billboards and skybridges find only clear walls on every variant', () => {
  const asks = [[4.6, 3.2], [1.5, 7.3], [6.6, 5.8], [5.4, 18], [8.6, 4], [9.4, 6.6]]; // [wide, tall]
  let found = 0, kinds = new Set();
  for (const tw of towers) for (const v of variants(tw.family)) {
    if (v >= MASSINGS[tw.family].length * 2) continue; // two corners are enough here
    const g = tw.build(v), H = tw.t.f * F;
    g.updateWorldMatrix(true, true);
    const parts = [];
    g.traverse((m) => { if (m.isMesh && m.parent === g) parts.push(new THREE.Box3().setFromObject(m)); });
    for (const [wide, tall] of asks) for (const y0 of [8, H * 0.4, H - tall - 0.6]) {
      if (y0 < 7 || y0 + tall > H) continue;
      for (const axis of ['x', 'z']) for (const dir of [-1, 1]) {
        const wall = wallOf(g, axis, dir, y0, y0 + tall, wide);
        if (!wall) continue;
        found++;
        kinds.add(MASSINGS[tw.family][v % MASSINGS[tw.family].length]);
        const side = axis === 'x' ? 'z' : 'x';
        const blocking = parts.filter((b) => b.max[side] - b.min[side] >= 1 && b.min.y < y0 + tall && b.max.y > y0 && b.min[side] < wall.hi - 0.05 && b.max[side] > wall.lo + 0.05
          && (dir > 0 ? b.max[axis] - wall.front : wall.front - b.min[axis]) > 0.4);
        assert.equal(blocking.length, 0, `tile ${tw.i} variant ${v}: a part stands in front of the ${dir > 0 ? '+' : '-'}${axis} wall at ${y0.toFixed(1)} m`);
      }
    }
  }
  assert.equal(kinds.size, 9, `walls found on ${[...kinds]}`); // both todays' and all eight new massings (today is one kind)
  assert.ok(found > 10000, `${found} walls checked`);
});

test('a tile\'s massing comes from its place and the map\'s seed alone, and is the same every time', () => {
  for (const tw of towers.slice(0, 120)) {
    const v = massingVariant(tw.col, tw.row, snap.seed, tw.family);
    assert.equal(v, massingVariant(tw.col, tw.row, snap.seed, tw.family));
    const a = tw.build(v), b = tw.build(v);
    assert.equal(a.userData.massing, b.userData.massing);
    const pos = (g) => { const out = []; g.traverse((m) => m.isMesh && out.push(m.position.toArray().join())); return out.join(';'); };
    assert.equal(pos(a), pos(b), `tile ${tw.i}: same parts in the same places`);
  }
  const other = structuredClone(snap);
  other.tiles[5].f = (other.tiles[5].f ?? 0) + 7; // another tile changes: massingVariant takes no tile at all
  assert.equal(massingVariant(10, 12, other.seed, 'office'), massingVariant(10, 12, snap.seed, 'office'));
});

test('other families, kept towers and the old town keep today\'s massing', () => {
  for (const family of ['apartment', 'old', 'industrial', 'mega']) assert.equal(massingVariant(3, 4, snap.seed, family), 0);
  assert.equal(massingVariant(3, 4, snap.seed, 'office', true), 0);
  assert.equal(massingVariant(3, 4, snap.seed, 'luxury', true), 0);
  const t = { f: 18, s: 12345, on: true, b: 3000 };
  for (const family of ['apartment', 'old', 'industrial', 'mega']) {
    const pos = (mass) => { const out = []; building(kit, t, rng(7), 12, family, 3, false, mass).traverse((m) => m.isMesh && out.push(m.position.toArray().join())); return out.join(';'); };
    assert.equal(pos(7), pos(0), `${family} ignores the massing`);
  }
});

// The neighbouring same-massing share per family on the fixture (4-neighbours of the same family, outside the old
// town): the reason for the variants. Today's office massings repeat in about 29 % of such pairs, luxury in 49 %.
test('neighbouring towers of a family share a massing in under a quarter of pairs', () => {
  const label = new Map(towers.map((tw) => [tw.i, [tw.family, tw.build(tw.town ? 0 : massingVariant(tw.col, tw.row, snap.seed, tw.family)).userData.massing]]));
  for (const family of ['office', 'luxury']) {
    let pairs = 0, same = 0;
    for (const [i, [f, m]] of label) {
      if (f !== family) continue;
      for (const j of [i + 1, i + n]) {
        if ((j === i + 1 && (i + 1) % n === 0) || label.get(j)?.[0] !== family) continue;
        pairs++;
        if (label.get(j)[1] === m) same++;
      }
    }
    assert.ok(pairs > 50 && same / pairs < 0.25, `${family}: ${same} of ${pairs} pairs share a massing`);
  }
});
