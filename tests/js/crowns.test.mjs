// Skyline crowns (crowns.js, roofs.js crownStepped and the rest) on the frozen v4 seed 7 fixture, through the whole
// city (city.js buildCity) with a kit that records where each Blender model went: every crown within its height cap
// and its top's footprint; only ordinary towers of the four families crowned, never a landmark, an old-town tower or
// one with a crown-kind corporate sign; towers without one keep their own roof; no skybridge, billboard or corporate
// sign reaches a crown; nothing lit on a crown when its tower is dark, and a dark city crowns the same towers alike
// (a blackout moves no building); the proportions vary within each kind; no two crowns within two tiles share a
// kind; the same city twice, and each tile's crown from its place and the seed alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildCity, cityPlan } from '../../web/src/city.js';
import { CROWNS, crownKind } from '../../web/src/crowns.js';
import { crownCap } from '../../web/src/roofs.js';
import { BLOCK, F, TILE } from '../../web/src/world.js';
import { LOOK_STEP } from '../../web/src/facade.js';
import { fixture } from './harness.mjs';

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
let placed = [];
const model = (name) => { // an empty Blender model whose named parts appear when asked for; recorded by name
  const g = new THREE.Group(), find = g.getObjectByName.bind(g);
  g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
  placed.push([name, g]);
  return g;
};
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a[0]}`)) });
const quiet = (f) => {
  const info = console.info;
  console.info = () => {};
  try { return f(); } finally { console.info = info; }
};
function build(snap) {
  placed = [];
  const out = quiet(() => buildCity(kit, snap));
  return { ...out, placed };
}

const snap = fixture('sim-v4-seed7-t4032.json.gz'), { layout } = cityPlan(snap), n = snap.size;
const city = build(snap);
const at = (i) => [i % n, Math.floor(i / n)];
const world = (o) => new THREE.Box3().setFromObject(o);
// Every building on the map, from a crown's lot up to the city's root: tile -> building group.
const root = city.crowns.values().next().value.group.parent.parent.parent;
const buildings = new Map();
for (const lot of root.children) {
  const g = lot.children[0];
  if (lot.userData.building && g?.userData.family) buildings.set((lot.userData.building % LOOK_STEP) - 1, g); // facade.js: tile + 1 under the look and variant
}
const roofsOf = (g) => {
  const tops = [];
  g.traverse((o) => o.userData.roof && tops.push(o.userData.roof.type));
  return tops;
};

test('v4 seed 7: crowns on about a quarter of the eligible towers, every kind in use', () => {
  const kinds = new Map(CROWNS.map((k) => [k, 0]));
  for (const { type } of city.crowns.values()) kinds.set(type, kinds.get(type) + 1);
  assert.ok(city.crowns.size >= 100 && city.crowns.size <= 250, `${city.crowns.size} crowns`);
  for (const [k, count] of kinds) assert.ok(count >= 8, `${k}: ${count}`);
});

test('each kind varies: at least three distinct heights and footprint shares per kind', () => {
  for (const type of CROWNS) {
    const mine = [...city.crowns.values()].filter((c) => c.type === type);
    const hs = new Set(mine.map((c) => c.h.toFixed(2))), shares = new Set(mine.map((c) => c.share.toFixed(2)));
    assert.ok(hs.size >= 3 && shares.size >= 3, `${type}: ${hs.size} heights, ${shares.size} shares`);
    for (const c of mine) assert.ok(c.h >= 0.45 && c.h <= 1 && c.share >= 0.5 && c.share <= 0.9, `${type}: h ${c.h}, share ${c.share}`);
  }
});

test('no two crowned towers within two tiles share a kind, and no two tiles on the whole map would either', () => {
  const list = [...city.crowns].map(([i, c]) => [...at(i), c.type]);
  for (const [x, y, t] of list) for (const [u, v, k] of list) {
    if ((x !== u || y !== v) && Math.max(Math.abs(x - u), Math.abs(y - v)) <= 2) assert.notEqual(t, k, `(${x}, ${y}) and (${u}, ${v}) both ${t}`);
  }
  for (const seed of [3, 7, 11]) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { // whatever is built where: the kind is the place's
    const t = crownKind(x, y, seed).type;
    for (const [dx, dy] of [[1, 0], [2, 0], [-2, 1], [-1, 1], [0, 1], [1, 1], [2, 1], [-2, 2], [-1, 2], [0, 2], [1, 2], [2, 2]]) {
      if (x + dx >= 0 && x + dx < n && y + dy < n) assert.notEqual(t, crownKind(x + dx, y + dy, seed).type, `seed ${seed}: (${x}, ${y}) and (${x + dx}, ${y + dy})`);
    }
  }
});

test('every crown stays within its cap above the top floor and inside its top\'s footprint', () => {
  for (const [i, { group }] of city.crowns) {
    const H = snap.tiles[i].f * F, building = group.parent, [w, d] = group.userData.roof.args;
    building.updateWorldMatrix(true, true);
    const local = new THREE.Box3(), back = building.matrixWorld.clone().invert();
    group.traverse((m) => {
      if (!m.isMesh) return;
      // In the building's own frame, not through a world box: the market quarter's warp turns buildings a little.
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox.clone().applyMatrix4(back.clone().multiply(m.matrixWorld));
      if (b.max.y < H + 1 && /^(glow|warning):/.test(m.material.name)) return; // the roof's accent line down one corner (roofs.js accent), as before
      local.union(b);
    });
    assert.ok(local.max.y <= H + crownCap(H) + 1e-6, `tile ${i}: ${(local.max.y - H).toFixed(2)} m over the top floor, cap ${crownCap(H).toFixed(2)}`);
    assert.ok(local.min.y >= H - 1e-6, `tile ${i}: reaches ${(H - local.min.y).toFixed(2)} m below the roof line`);
    const [x, , z] = group.position.toArray(), slack = 0.4; // a lamp or rim on the parapet's edge
    assert.ok(local.min.x >= x - w / 2 - slack && local.max.x <= x + w / 2 + slack && local.min.z >= z - d / 2 - slack && local.max.z <= z + d / 2 + slack,
      `tile ${i}: crown outside its ${w.toFixed(1)} x ${d.toFixed(1)} top`);
    assert.ok(Math.abs(x) + w / 2 <= TILE / 2 && Math.abs(z) + d / 2 <= TILE / 2, `tile ${i}: top beyond its tile`);
  }
});

test('only ordinary towers of the four families are crowned; the others keep their own roofs', () => {
  const corpCrowns = city.placed.filter(([name]) => name === 'corp_crown').map(([, g]) => g.getWorldPosition(new THREE.Vector3()));
  for (const [i, { group, type }] of city.crowns) {
    const g = group.parent, [col, row] = at(i);
    assert.ok(['office', 'luxury', 'apartment', 'mega'].includes(g.userData.family), `tile ${i}: ${g.userData.family}`);
    assert.equal(g.userData.landmark, undefined, `tile ${i}: a ${g.userData.landmark} tower`);
    assert.ok(!layout.inTown(col, row), `tile ${i}: old town`);
    assert.deepEqual(roofsOf(g), [type], `tile ${i}: one top, the crown`);
    const c = world(group).getCenter(new THREE.Vector3());
    assert.ok(corpCrowns.every((p) => Math.hypot(p.x - c.x, p.z - c.z) > TILE / 2), `tile ${i}: carries a crown-kind corporate sign`);
  }
  let others = 0, landmarks = 0;
  for (const [, g] of buildings) {
    if ([...city.crowns.values()].some((c) => c.group.parent === g)) continue;
    others++;
    if (g.userData.landmark) landmarks++;
    for (const t of roofsOf(g)) assert.ok(!CROWNS.includes(t), `an uncrowned tower with a ${t} roof`);
  }
  assert.ok(others > 500 && landmarks >= 3, `${others} uncrowned, ${landmarks} landmarks`);
});

test('the centre is weighted: crowned towers sit nearer the middle than the eligible pool does', () => {
  const ring = (i) => Math.max(...at(i).map((v) => Math.abs(v + 0.5 - n / 2)));
  const mean = (list) => list.reduce((a, i) => a + ring(i), 0) / list.length;
  const pool = [...buildings].filter(([i, g]) => ['office', 'luxury', 'apartment', 'mega'].includes(g.userData.family) && snap.tiles[i].f >= 20).map(([i]) => i);
  assert.ok(mean([...city.crowns.keys()]) < mean(pool), `crowned ${mean([...city.crowns.keys()]).toFixed(1)} tiles out, pool ${mean(pool).toFixed(1)}`);
});

test('no skybridge, billboard or corporate sign reaches up into a crown', () => {
  const reach = { skybridge: 6, billboard: 13, corp_pylon: 18.5, corp_band: 5, corp_crown: 0.5 }; // how far above its origin each reaches
  const things = city.placed.flatMap(([name, g]) => {
    const key = Object.keys(reach).find((k) => name.startsWith(k));
    return key ? [[name, g.getWorldPosition(new THREE.Vector3()), reach[key]]] : [];
  });
  assert.ok(things.length > 20, `${things.length} recorded`);
  for (const [i, { group }] of city.crowns) {
    const b = world(group);
    for (const [name, p, up] of things) {
      const near = p.x > b.min.x - 8 && p.x < b.max.x + 8 && p.z > b.min.z - 8 && p.z < b.max.z + 8;
      assert.ok(!near || p.y + up < b.min.y, `tile ${i}: ${name} at ${p.y.toFixed(1)} reaches ${(p.y + up).toFixed(1)}, crown from ${b.min.y.toFixed(1)}`);
    }
  }
});

test('crown lights are dark when the tower is unpowered or in a blackout', () => {
  const dark = structuredClone(snap);
  for (const t of dark.tiles) t.on = false;
  const out = build(dark);
  const crowns = (m) => [...m].map(([i, c]) => [i, c.type, c.tint, c.h, c.share]);
  assert.deepEqual(crowns(out.crowns), crowns(city.crowns), 'the same towers and crowns, lit or not');
  for (const [i, { group }] of out.crowns) group.traverse((m) => {
    if (m.isMesh) assert.ok(!/^(glow|warning):/.test(m.material.name), `tile ${i}: ${m.material.name} on a dark crown`);
  });
  let lit = 0;
  for (const { group } of city.crowns.values()) group.traverse((m) => { if (m.isMesh && m.material.name.startsWith('glow:')) lit++; });
  assert.ok(lit > 500, `${lit} lit parts on the powered city`);
});

test('a blackout moves and turns no building (tiles.js podium and dress draw as if lit), so the corporate signs stay too', () => {
  const dark = structuredClone(snap);
  for (const t of dark.tiles) t.on = false;
  placed = [];
  const out = quiet(() => buildCity(kit, dark));
  const darkRoot = out.crowns.values().next().value.group.parent.parent.parent, place = new Map();
  for (const lot of darkRoot.children) if (lot.userData.building && lot.children[0]?.userData.family) place.set((lot.userData.building % LOOK_STEP) - 1, lot.children[0]);
  assert.equal(place.size, buildings.size);
  for (const [i, g] of buildings) {
    const d = place.get(i);
    assert.ok(d.position.distanceTo(g.position) < 1e-9 && Math.abs(d.rotation.y - g.rotation.y) < 1e-9, `tile ${i}: moved or turned in a blackout`);
  }
  const signs = (list) => list.filter(([name]) => name.startsWith('corp_')).map(([name, g]) => `${name} ${g.getWorldPosition(new THREE.Vector3()).toArray().map((v) => v.toFixed(2))}`);
  assert.deepEqual(signs(placed), signs(city.placed));
});

test('deterministic, and each tile\'s crown from its place and the seed alone', () => {
  const again = build(snap);
  const crowns = (m) => [...m].map(([i, c]) => [i, c.type, c.tint, c.h, c.share, c.u]);
  assert.deepEqual(crowns(again.crowns), crowns(city.crowns));
  for (const [i, { group, ...c }] of city.crowns) assert.deepEqual(c, crownKind(...at(i), snap.seed));
  const kinds = new Set(), lights = new Set();
  for (let k = 0; k < 400; k++) {
    const { type, tint } = crownKind(k % 20, Math.floor(k / 20), 3);
    kinds.add(type);
    lights.add(tint);
  }
  assert.equal(kinds.size, CROWNS.length);
  assert.equal(lights.size, 3);
  assert.notDeepEqual(crownKind(5, 5, 7), crownKind(5, 5, 8), 'the seed changes it');
});

test('the masterplan roles of the crowned towers (printed for the report)', () => {
  const roles = {}, kinds = {};
  for (const [i, { type }] of city.crowns) {
    const [col, row] = at(i), role = layout.plan.roles[Math.floor(row / BLOCK) * (n / BLOCK) + Math.floor(col / BLOCK)];
    roles[role] = (roles[role] ?? 0) + 1;
    kinds[type] = (kinds[type] ?? 0) + 1;
  }
  console.log(JSON.stringify({ crowns: city.crowns.size, kinds, roles }));
  assert.ok((roles.centre ?? 0) > (roles.frontier ?? 0));
});
