// 051 (`?ixdeck=a`, prototype): the interchange's deck sides (a lip and a dark recessed line on every fascia, steel
// trim on the cut corners) and its underpass (tapered pier heads on bearings, warm lights under the expressway).
// Off, the built interchange and the bridge out of town are exactly what main builds (hash of every buffer).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { cityPlan } from '../../web/src/city.js';
import { duneHeight, highways } from '../../web/src/desert.js';
import { BEARING, TRIM, barriers, buildInterchange, heightOn, outlines, plan } from '../../web/src/interchange.js';
import { parapetGeometry } from '../../web/src/parapets.js';
import { fixture, kitModel } from './harness.mjs';

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name })).get(name);
const empty = () => {
  const g = new THREE.Group(), find = g.getObjectByName.bind(g);
  g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
  return g;
};
const model = kitModel(empty);
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : k === 'foldDetail' ? (g) => g : (...a) => tag([String(k), ...a].join(':'))) });
const snap = fixture('sim-v8-seed11-edge.json.gz').at(-1);

export function build(deck) {
  const { layout } = cityPlan(snap), root = new THREE.Group(), bridge = new THREE.Group();
  buildInterchange(kit, root, layout, snap, deck);
  highways(kit, bridge, layout.hi, duneHeight(layout.hi), null, deck);
  for (const r of [root, bridge]) r.updateMatrixWorld(true);
  return { layout, root, bridge };
}
const hash = (root) => {
  const h = createHash('sha256');
  root.traverse((m) => {
    if (!m.isMesh) return;
    h.update(`${m.material.name}|${m.material.type}|${m.matrixWorld.elements.map((v) => v.toFixed(5))}`);
    for (const [k, a] of Object.entries(m.geometry.attributes)) h.update(k).update(Buffer.from(a.array.buffer, a.array.byteOffset, a.array.byteLength));
    if (m.geometry.index) h.update(Buffer.from(m.geometry.index.array.buffer));
    if (m.isInstancedMesh) h.update(Buffer.from(m.instanceMatrix.array.buffer));
  });
  return h.digest('hex');
};

const MAIN = ['af2fdc42900919a4e200e7e94de88746ee78c7fb4fb1287bb5bc5e61214ddeca', 'f724924b576bf29c35d20b6ad7856223bd2d1a2f982268045ac364b0cb1229c0']; // main at ab014d6
test('off, the interchange and the bridge are built exactly as on main', () => {
  const { root, bridge } = build('0');
  assert.deepEqual([hash(root), hash(bridge)], MAIN);
});

const off = build('0'), on = build('a'), { layout } = on, P = plan(layout);
// The meshes a builds that off does not: by material, place and size.
const key = (m) => `${m.material.name}|${m.matrixWorld.elements.map((v) => v.toFixed(4))}|${m.geometry.attributes.position.count}`;
const added = (() => {
  const have = new Map();
  off.root.traverse((m) => m.isMesh && have.set(key(m), (have.get(key(m)) ?? 0) + 1));
  const out = [];
  on.root.traverse((m) => {
    if (!m.isMesh) return;
    const n = have.get(key(m)) ?? 0;
    if (n) have.set(key(m), n - 1); else out.push(m);
  });
  return out;
})();
const world = (m) => {
  const p = m.geometry.attributes.position, v = [];
  for (let i = 0; i < p.count; i++) v.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
  return v;
};
const triangles = function* (m) {
  const v = world(m), I = m.geometry.index?.array;
  for (let t = 0; t < (I ? I.length : v.length); t += 3) yield [0, 1, 2].map((k) => v[I ? I[t + k] : t + k]);
};
const area = ([a, b, c]) => new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).length() / 2;
const isParapet = (m) => m.material.name.endsWith(':parapet');

test('a: no degenerate triangle and finite positions in the interchange and the bridge', () => {
  for (const r of [on.root, on.bridge]) r.traverse((m) => {
    if (!m.isMesh) return;
    for (const t of triangles(m)) {
      assert.ok(t.every((p) => Number.isFinite(p.x + p.y + p.z)), `${m.material.name}: not finite`);
      assert.ok(area(t) >= 1e-8, `${m.material.name}: a degenerate triangle at ${t[0].toArray().map((v) => v.toFixed(3))}`);
    }
  });
});

// Every vertex of the parapet's concrete on the line across the run at p (cross c), as rounded [along c, up] pairs.
const sectionAt = (geometry, p, c) => {
  const pos = geometry.attributes.position, l = Math.hypot(...c), [cx, cz] = c.map((v) => v / l), out = new Set();
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - p[0], dz = pos.getZ(i) - p[2];
    if (Math.abs(dx * cz - dz * cx) < 1e-4) out.add(`${(dx * cx + dz * cz).toFixed(3)},${(pos.getY(i) - p[1]).toFixed(3)}`);
  }
  return [...out].sort();
};
test('a: the profile meets itself where runs join and across the map edge onto the bridge', () => {
  const runs = barriers(layout), geo = runs.map((r) => parapetGeometry([r], 'a', runs).concrete);
  let joins = 0;
  runs.forEach((A, a) => [0, A.pts.length - 1].forEach((i, e) => {
    if (A.caps[e]) return;
    const p = A.pts[i], b = runs.findIndex((B, k) => k !== a && [B.pts[0], B.pts.at(-1)].some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 1e-6));
    if (b < 0) return; // an open end that runs on onto the bridge
    // Where a ramp's 0.6 m slab meets the expressway's 1.2 m one, their fascias' feet differ (as on main): above the lip's top they agree.
    const same = runs[b].depth === A.depth, keep = (pts) => pts.filter((q) => { const [o, y] = q.split(',').map(Number); return (same || y >= -0.341) && !(o > 0.3 && y <= 1e-3); }); // and the inner foot, buried in the deck (it rests on a fill's top on one side, as on main)
    const sa = sectionAt(geo[a], p, A.cross[i]), fill = [A, runs[b]].some((R) => Array.isArray(R.depth) && ![0.6, 1.2].includes(R.depth[R.pts[0] === p || Math.hypot(R.pts[0][0] - p[0], R.pts[0][2] - p[2]) < 1e-6 ? 0 : R.pts.length - 1]));
    if (fill) { // a run over a fill (no lip; its barrier stepped down, as on main): both meet with the plain face
      const out = Math.hypot(...A.cross[i]) * 0.0101;
      for (const q of [...sa, ...sectionAt(geo[b], p, A.cross[i])]) assert.ok(+q.split(',')[0] >= -out, `a lip at the join at ${p.map((v) => v.toFixed(2))}`);
      joins++;
      return;
    }
    assert.ok(sa.length >= 12, `a section of ${sa.length} points at ${p}`);
    assert.deepEqual(keep(sectionAt(geo[b], p, A.cross[i])), keep(sa), `the join at ${p.map((v) => v.toFixed(2))}`);
    joins++;
  }));
  assert.ok(joins > 30, `${joins} joins`);
  const concrete = (r) => { let g; r.traverse((m) => { if (m.isMesh && isParapet(m)) g = m.geometry; }); return g; };
  for (const s of [-1, 1]) {
    // Below the deck's top (the lip, the line and the foot). Above it the interchange's barrier ends capped at the edge
    // in this young city and the bridge's runs on at full height, as on main.
    const low = (pts) => pts.filter((q) => +q.split(',')[1] < 0);
    const at = [P.edge, 8.4, P.z0 + s * 15], here = low(sectionAt(concrete(on.root), at, [0, -s])), there = low(sectionAt(concrete(on.bridge), at, [0, -s]));
    assert.ok(here.length >= 5, `${here.length} points at the edge`);
    assert.deepEqual(there, here, `the map edge, side ${s}`);
  }
});

test('a: the lip stands out at most 0.1 m (the bridge, a straight deck)', () => {
  let most = 0;
  on.bridge.traverse((m) => { if (m.isMesh && isParapet(m)) for (const v of world(m)) most = Math.max(most, Math.abs(v.z)); });
  assert.ok(most - 15 <= 0.1 + 1e-6 && most - 15 > 0.08, `out ${(most - 15).toFixed(3)} m`);
});

// The decks but the expressway, each as a test: the volume from 0.6 m under its top to 1.2 m over it (its parapets).
const inDeck = (v) => outlines(layout).some((S) => { const h = heightOn(S, [v.x, 0, v.z]); return h !== null && v.y > h - 0.62 && v.y < h + 1.25; });
const under = (v) => v.x > P.x0 - 0.2 && v.x < P.edge && Math.abs(v.z - P.z0) < 15.2 && v.y < 8.4;
test('a: the trims and bearings stay at 7 m or more under the expressway and out of every other deck', () => {
  const steel = added.filter((m) => m.material.name.startsWith('steel:'));
  assert.ok(steel.length >= 6, `${steel.length} new steel parts`);
  let lowest = Infinity;
  for (const m of steel) for (const v of world(m)) {
    if (under(v)) lowest = Math.min(lowest, v.y);
    assert.ok(!inDeck(v), `${m.material.name} at ${v.toArray().map((x) => x.toFixed(2))} inside a deck`);
  }
  assert.ok(lowest >= 7 && TRIM.low >= 7 && BEARING.low >= 7, `lowest ${lowest}`);
});
