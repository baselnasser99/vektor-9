// Rounded, round and oval towers (families.js soft, geometry.js prism, tiles.js podium) on the frozen v4 seed 7
// fixture, through the whole city (city.js buildCity), built twice: with the curves, and with them switched off
// (CURVED emptied), which is the city as it was before them. The curve is the tile's own hash, never a draw from a
// shared generator, so every other choice is the same both ways: each lot's family, facade variant and lighting
// identity, massing, roof and crown, every sign, ad and Blender model placed, and every glowing part (the podium's
// top strip gains triangles following the curve, never a mesh). About 60 % of the eligible towers curve; the old
// town, industry and the HQ none. prism itself: outward, finite, cached, at its extremes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildCity } from '../../web/src/city.js';
import { CURVED } from '../../web/src/families.js';
import { prism } from '../../web/src/geometry.js';
import { PODIUM_ROUND } from '../../web/src/tiles.js';
import { LOOK_STEP } from '../../web/src/facade.js';
import { F } from '../../web/src/world.js';
import { fixture } from './harness.mjs';

const mats = new Map();
const GLOWS = /^(glow|warning|sign|corp|billboard|poster|message|projection|beam|core|conduit):/;
// Glowing materials glow, as the real kit's do (landmarks.js clearRoof keeps every light on a heavy tower's roof).
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial({ emissive: GLOWS.test(name) ? 0xffffff : 0 }),
  { name, emissiveMap: new THREE.Texture() })).get(name);
let placed = [];
const model = (name) => { // an empty Blender model whose named parts appear when asked for; recorded by name
  const g = new THREE.Group(), find = g.getObjectByName.bind(g);
  g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
  placed.push([name, g]);
  return g;
};
// A new kit per build: rooftech.js keeps its model templates per kit.
const newKit = () => new Proxy({}, { get: (_, k) => (k === 'model' ? model : k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a[0]}`)) });
const quiet = (f) => {
  const info = console.info;
  console.info = () => {};
  try { return f(); } finally { console.info = info; }
};
const SIGNS = /^(sign|corp|billboard|poster|message|projection):/;

const snap = fixture('sim-v4-seed7-t4032.json.gz');
function build() {
  placed = [];
  const city = quiet(() => buildCity(newKit(), snap)), root = city.crowns.values().next().value.group.parent.parent.parent;
  const lots = new Map(), glows = new Map();
  for (const lot of root.children) {
    const g = lot.children[0];
    if (!lot.userData.building || !g?.userData.family) continue;
    const tile = (lot.userData.building % LOOK_STEP) - 1, signs = [], tops = [], bodies = [];
    g.traverse((o) => {
      if (o.userData.roof) tops.push(o.userData.roof.type);
      if (!o.isMesh) return;
      if (SIGNS.test(o.material.name)) signs.push(o.material.name);
      if (o.geometry.userData.radius !== undefined && o.material.name.startsWith('windows:')) bodies.push(o);
    });
    lots.set(tile, { g, id: lot.userData.building, family: g.userData.family, massing: g.userData.massing, tops: tops.sort(), signs: signs.sort(), bodies });
  }
  root.traverse((o) => {
    if (!o.isMesh || !GLOWS.test(o.material.name)) return;
    const [n, tris] = glows.get(o.material.name) ?? [0, 0];
    glows.set(o.material.name, [n + 1, tris + (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3]);
  });
  return { city, root, lots, glows, placed: placed.map(([name]) => name) };
}

const was = [...CURVED];
CURVED.splice(0);
const straight = build();
CURVED.push(...was);
const curved = build();

test('prism: outward, finite and cached at its extremes (round, stadium, small radius, a box\'s corner)', () => {
  for (const [w, d, r] of [[10, 10, 5], [14, 8, 4], [12, 9, 0.1], [12, 9, 2.4]]) {
    const g = prism(w, 7, d, r);
    assert.equal(prism(w, 7, d, r), g, 'cached');
    const p = g.attributes.position.array, idx = g.index.array, before = Float32Array.from(p);
    assert.ok(p.every(Number.isFinite) && g.attributes.normal.array.every(Number.isFinite), `${w} x ${d} r ${r}: not finite`);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
    for (let k = 0; k < idx.length; k += 3) {
      a.fromArray(p, idx[k] * 3); b.fromArray(p, idx[k + 1] * 3); c.fromArray(p, idx[k + 2] * 3);
      n.subVectors(b, a).cross(m.subVectors(c, a));
      if (n.lengthSq() < 1e-12) continue; // the cap fan's seam
      m.addVectors(a, b).add(c).divideScalar(3); // from the middle out
      assert.ok(n.dot(m) > 0, `${w} x ${d} r ${r}: triangle ${k / 3} faces in`);
    }
    g.computeBoundingBox();
    const s = g.boundingBox.getSize(new THREE.Vector3());
    assert.ok(Math.abs(s.x - w) < 1e-4 && Math.abs(s.y - 7) < 1e-4 && Math.abs(s.z - d) < 1e-4, `${w} x ${d}: ${s.toArray()}`);
    prism(w, 7, d, r);
    assert.deepEqual(Array.from(p), Array.from(before), 'unchanged across calls');
  }
});

test('every other choice is the same with and without the curves', () => {
  assert.deepEqual([...curved.lots.keys()].sort(), [...straight.lots.keys()].sort(), 'the same lots');
  for (const [tile, a] of straight.lots) {
    const b = curved.lots.get(tile);
    for (const k of ['id', 'family', 'massing']) assert.equal(b[k], a[k], `tile ${tile}: ${k}`);
    assert.deepEqual(b.tops, a.tops, `tile ${tile}: roof or crown`);
    assert.deepEqual(b.signs, a.signs, `tile ${tile}: signs`);
  }
  assert.deepEqual([...curved.city.crowns].map(([i, c]) => [i, c.type, c.tint]), [...straight.city.crowns].map(([i, c]) => [i, c.type, c.tint]), 'crowns');
  assert.deepEqual(curved.placed, straight.placed, 'Blender models placed');
});

test('the same glowing meshes and materials; only rings that follow a curve gain triangles', () => {
  assert.deepEqual([...curved.glows.keys()].sort(), [...straight.glows.keys()].sort(), 'glowing materials');
  for (const [name, [n, tris]] of straight.glows) {
    const [m, t] = curved.glows.get(name);
    assert.equal(m, n, `${name}: meshes`);
    assert.ok(t >= tris, `${name}: ${tris} -> ${t} triangles`);
  }
});

test('about 60 % of the eligible towers curve; the old town, industry, the HQ and every landmark none', () => {
  const bent = (l) => l.bodies.some((m) => m.geometry.userData.radius > 0);
  for (const l of curved.lots.values()) if (!CURVED.includes(l.family)) assert.ok(!bent(l), `a curved ${l.family} building`);
  for (const f of CURVED) {
    const eligible = [...curved.lots].filter(([i, l]) => l.family === f && snap.tiles[i].f >= 8), n = eligible.filter(([, l]) => bent(l)).length;
    assert.ok(n >= 0.5 * eligible.length && n <= 0.7 * eligible.length, `${f}: ${n} of ${eligible.length} curved`);
  }
  let others = 0; // the HQ, the landmarks, plants and every other lot that is not one of the families' buildings
  for (const lot of curved.root.children) {
    if (lot.userData.building && lot.children[0]?.userData.family) continue;
    lot.traverse((o) => { if (o.isMesh && o.geometry.userData.radius > 0) others++; });
  }
  assert.equal(others, 0, 'rounded parts outside the families\' buildings');
});

// The signed distance (m) from (x, z) out of a w x d rectangle with corners rounded by r, centred at (cx, cz).
const out = (x, z, cx, cz, w, d, r) => {
  const qx = Math.abs(x - cx) - (w / 2 - r), qz = Math.abs(z - cz) - (d / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
};
const corners = (b) => [[b.min.x, b.min.z], [b.min.x, b.max.z], [b.max.x, b.min.z], [b.max.x, b.max.z]];
function points(g, m) { // m's vertices over the ground [x, z], in building g's own frame
  const to = g.matrixWorld.clone().invert().multiply(m.matrixWorld), p = m.geometry.attributes.position, v = new THREE.Vector3(), out = [];
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(to); out.push([v.x, v.z]); }
  return out;
}
function local(g, m) { // m's box in building g's own frame
  if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
  return m.geometry.boundingBox.clone().applyMatrix4(g.matrixWorld.clone().invert().multiply(m.matrixWorld));
}

// The worst overhang of one lot's roof parts (those standing on its tops, not reaching down the walls) past each top's
// outline, rounded by its radius (0 on the straight build): tile -> metres.
function overhang(city, rounded) {
  const worst = new Map();
  for (const [tile, { g }] of city.lots) {
    g.updateWorldMatrix(true, true);
    g.traverse((o) => {
      const roof = o.userData.roof;
      if (!roof) return;
      const [w, d, y, , , x, z] = roof.args, r = rounded ? roof.c.soft(w, d) : 0;
      if (rounded && !r) return;
      const halo = roof.type === 'crown' && roof.c.seed % 3 === 1 ? 0.8 : 0; // roofs.js crown: a halo overhangs its top by design
      for (const part of [o, roof.detail]) part.traverse((m) => {
        if (!m.isMesh) return;
        const b = local(g, m);
        if (b.min.y < y - 0.1) return; // what reaches down the top floors (a reactor's ribs and conduits, an accent line) is on the walls
        const past = Math.max(...points(g, m).map(([px, pz]) => out(px, pz, x, z, w, d, r))) - halo;
        worst.set(tile, Math.max(worst.get(tile) ?? -Infinity, past));
      });
    });
  }
  return worst;
}

// Some roofs already overhang a narrow top on main (a fallback plant room on a reactor's tile, up to 0.8 m): a curve
// adds no more than half a metre to what the same roof overhangs on its square top.
test('on a rounded top, roof parts and crowns stay within half a metre of the curve, past what they did square', () => {
  const was = overhang(straight, false), now = overhang(curved, true), bad = [];
  for (const [tile, past] of now) if (past > 0.5 + Math.max(0, was.get(tile) ?? 0)) bad.push(`${tile}: ${past.toFixed(2)} m (square ${(was.get(tile) ?? 0).toFixed(2)})`);
  assert.ok(now.size > 500, `${now.size} rounded tops`);
  assert.deepEqual(bad, [], 'past the curve');
});

// Balconies, bay windows, banners, columns and the rest hang on a body's faces: one whose back is within 0.15 m of a
// rounded body's face plane, along that face, may stand at most 0.45 m off the wall anywhere along its back (a flat
// banner on a round face touches at its middle).
test('balconies, bays, banners and columns never stand past a curve', () => {
  let checked = 0;
  const bad = new Map();
  for (const [tile, { g, family, bodies }] of curved.lots) {
    g.updateWorldMatrix(true, true);
    const round = bodies.filter((m) => m.geometry.userData.radius > 0).map((m) => {
      const b = local(g, m);
      return { b, r: m.geometry.userData.radius, cx: (b.min.x + b.max.x) / 2, cz: (b.min.z + b.max.z) / 2, w: b.max.x - b.min.x, d: b.max.z - b.min.z };
    });
    if (!round.length) continue;
    g.traverse((m) => {
      if (!m.isMesh || m.geometry.userData.radius !== undefined || /^windows:/.test(m.material.name)) return;
      if (family === 'mega' && m.material.name === 'steel:1975091') return; // its exoskeleton's braces span between its columns, off the face by design
      const bounds = local(g, m), run = m.userData.repeatY;
      for (let floor = 0; floor < (run?.count ?? 1); floor++) {
        const b = run ? bounds.clone().translate(new THREE.Vector3(0, floor * run.step, 0)) : bounds;
        for (const s of round) {
          if (b.min.y >= s.b.max.y - 0.1 || b.max.y <= s.b.min.y + 0.1) continue;
          // each face: [its axis, which side, the back's coordinate along it, the back edge's two ends]
          for (const [axis, side] of [['x', 1], ['x', -1], ['z', 1], ['z', -1]]) {
            const face = side > 0 ? s.b.max[axis] : s.b.min[axis], back = side > 0 ? b.min[axis] : b.max[axis];
            if ((back - face) * side < -0.05 || (back - face) * side > 0.15) continue;
            const along = axis === 'x' ? 'z' : 'x';
            if (b.max[along] <= s.b.min[along] || b.min[along] >= s.b.max[along]) continue;
            checked++;
            const ends = [b.min[along], b.max[along]].map((v) => (axis === 'x' ? [back, v] : [v, back]));
            const past = Math.max(...ends.map(([px, pz]) => out(px, pz, s.cx, s.cz, s.w, s.d, s.r)));
            const k = `${family} ${m.material.name} ${(b.max.x - b.min.x).toFixed(1)}x${(b.max.y - b.min.y).toFixed(1)}x${(b.max.z - b.min.z).toFixed(1)}`;
            if (past > 0.45) bad.set(k, [...(bad.get(k) ?? []), `${tile}: ${past.toFixed(2)}`]);
          }
        }
      }
    });
  }
  assert.ok(checked > 1000, `${checked} parts on rounded faces`);
  assert.deepEqual([...bad].map(([k, v]) => `${k} (${v.length}x, e.g. ${v[0]} m)`), [], 'past a curve');
});
