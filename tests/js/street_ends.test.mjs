// Street ends at the built edge (ends.js, 026 step 3), on seed 11's frozen snapshots at ticks 288, 864 and 1440
// (sim v8, schema 7): which ends and corners there are; that no car's lane or move path comes near an outer corner's
// curve or a turning head; which ground kerbs give way to them; that turning heads stand only on ordinary side streets;
// that opening a block elsewhere moves none of them; and that a blackout darkens them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HEAD, RADIUS, STEM, buildEnds, innerNotches, streetEnds } from '../../web/src/ends.js';
import { buildStreets, kerbOf, openGround } from '../../web/src/streets.js';
import { city, fixture, kitModel } from './harness.mjs';

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
const empty = () => { // an empty Blender model whose named parts appear when asked for (mesh_geometry.test.mjs)
  const g = new THREE.Group(), find = g.getObjectByName.bind(g);
  g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
  return g;
};
const model = kitModel(empty), kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a[0]}`)) });
const snaps = fixture('sim-v8-seed11-edge.json.gz');
const count = (a, k) => Object.fromEntries(Object.entries(a.reduce((o, e) => ((o[e[k]] = (o[e[k]] ?? 0) + 1), o), {})).sort());
const HALFCAR = 0.95, MARGIN = 0.3;

const EXPECT = {
  288: [{ corner: 8, main: 3, side: 3, walk: 5 }, { inner: 3, outer: 7 }],
  864: [{ alley: 2, corner: 12, main: 2, side: 10, walk: 5 }, { inner: 5, outer: 9 }],
  1440: [{ alley: 4, main: 1, ring: 22, side: 7, walk: 2 }, { inner: 20, outer: 4 }],
};

for (const snap of snaps) {
  const name = `seed 11 tick ${snap.tick}`;
  let built;
  const setup = () => built ?? (built = (() => {
    const c = city(snap), { ends, corners } = streetEnds(c.layout), root = new THREE.Group();
    buildStreets(kit, c.layout, root);
    root.updateMatrixWorld(true);
    const kerbs = [];
    root.traverse((m) => m.userData.kerb && kerbs.push(m.userData.kerb));
    return { ...c, ends, corners, kerbs };
  })());

  test(`${name}: the ends and corners at the built edge`, () => {
    const { ends, corners } = setup();
    assert.deepEqual([count(ends, 'type'), count(corners, 'type')], EXPECT[snap.tick]);
  });

  test(`${name}: no lane or move path within a car's half-width and a margin of an outer corner's curve or a turning head`, () => {
    const { roads, ends, corners } = setup();
    const pts = roads.links.flatMap((L) => [L.edge, ...(L.moves ?? []).map((m) => m.edge)]).filter(Boolean).flatMap((E) => E.pts);
    assert.ok(pts.length > 1000);
    for (const c of corners.filter((k) => k.type === 'outer')) {
      const ox = c.x + c.sx * (kerbOf(c.X) - RADIUS), oz = c.z + c.sz * (kerbOf(c.Z) - RADIUS);
      for (const [x, , z] of pts) {
        const u = c.sx * (x - ox), w = c.sz * (z - oz);
        if (u > 0 && w > 0) assert.ok(Math.hypot(u, w) < RADIUS - HALFCAR - MARGIN, `corner ${c.x}, ${c.z}: a path at ${x.toFixed(2)}, ${z.toFixed(2)}`);
      }
    }
    for (const e of ends.filter((k) => k.type === 'side')) for (const [x, , z] of pts) {
      const [a, w] = e.axis === 'x' ? [x, z - e.l.c] : [z, x - e.l.c];
      if (Math.abs(w) < kerbOf(e.l) + HEAD + 3) assert.ok(e.d * (a - e.v) < -HALFCAR, `head at ${e.l.c} -> ${e.v}: a path at ${x.toFixed(2)}, ${z.toFixed(2)}`);
    }
  });

  test(`${name}: kerbs give way only at turning heads' mouths and round the corners, by exactly the radius`, () => {
    const { ends, corners, kerbs, layout } = setup();
    const across = (e) => kerbs.filter((r) => (e.axis === 'x' ? r[1] - r[0] < 1 && Math.abs((r[0] + r[1]) / 2 - e.v) < 0.5 && r[2] < e.l.c + kerbOf(e.l) && r[3] > e.l.c - kerbOf(e.l)
      : r[3] - r[2] < 1 && Math.abs((r[2] + r[3]) / 2 - e.v) < 0.5 && r[0] < e.l.c + kerbOf(e.l) && r[1] > e.l.c - kerbOf(e.l)));
    for (const e of ends) {
      if (e.type === 'side') assert.equal(across(e).length, 0, `a kerb across the head at ${e.l.c} -> ${e.v}`);
      if (e.type === 'main') assert.ok(across(e).length > 0, `no kerb across the ${e.type} end at ${e.l.c} -> ${e.v}`);
    }
    for (const c of corners) {
      const [kx, kz] = [c.x + c.sx * kerbOf(c.X), c.z + c.sz * kerbOf(c.Z)], t = c.type === 'outer' ? -1 : 1;
      for (const [u, w, ku, kw, su, sw] of [[0, 2, kx, kz, c.sx, c.sz], [2, 0, kz, kx, c.sz, c.sx]]) {
        const on = kerbs.filter((r) => r[u + 1] - r[u] < 1 && Math.abs((r[u] + r[u + 1]) / 2 - ku - su * 0.175) < 0.3);
        const end = kw + t * sw * RADIUS, lo = Math.min(kw, end), hi = Math.max(kw, end);
        assert.ok(!on.some((r) => r[w] < hi - 1e-6 && r[w + 1] > lo + 1e-6), `${c.type} corner ${c.x}, ${c.z}: a straight kerb inside the curve`);
        assert.ok(on.some((r) => Math.abs(r[w] - end) < 1e-6 || Math.abs(r[w + 1] - end) < 1e-6), `${c.type} corner ${c.x}, ${c.z}: no kerb ends ${RADIUS} m along`);
      }
    }
    const { cells } = openGround(layout); // an inner corner's square past the kerb lines is not asphalt
    for (const [x0, x1, z0, z1] of innerNotches(layout)) {
      const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
      assert.ok(!cells.some((r) => x > r[0] && x < r[1] && z > r[2] && z < r[3]), `asphalt in the notch at ${x}, ${z}`);
    }
  });

  test(`${name}: turning heads only on side streets, none on the ring road or near the road in and the interchange`, () => {
    const { ends, layout } = setup(), g = buildEnds(kit, layout);
    const stems = g.children.filter((m) => m.userData.end).map((m) => [m.position.x, m.position.z]);
    const sides = ends.filter((e) => e.type === 'side');
    assert.equal(stems.length, sides.length);
    for (const e of sides) {
      assert.ok(stems.some(([x, z]) => Math.hypot(x - (e.axis === 'x' ? e.v + (e.d * (STEM + 1)) / 2 : e.l.c), z - (e.axis === 'x' ? e.l.c : e.v + (e.d * (STEM + 1)) / 2)) < 0.01));
      assert.notEqual(e.kind, 'ring');
    }
    for (const e of ends) {
      const [x, z] = e.axis === 'x' ? [e.v, e.l.c] : [e.l.c, e.v];
      assert.ok(!(x > 0 && Math.abs(z) < 60) && !layout.roadTiles.some(([u, v]) => Math.hypot(u - x, v - z) < 60), `an end at ${x}, ${z}`);
    }
  });

  test(`${name}: a blackout darkens every lamp, reflector and sign`, () => {
    const { layout } = setup();
    const lit = (on) => {
      const g = buildEnds(kit, layout, () => on), names = new Set(), trees = [];
      g.traverse((o) => { if (o.isMesh) names.add(o.material.name); if (o.userData.tree) trees.push(o.userData.tree.lit); });
      return { glow: [...names].filter((n) => /^(glow|sign|warning)/.test(n)), trees };
    };
    const [on, off] = [lit(true), lit(false)];
    if (setupHas(setup())) assert.ok(on.glow.length > 0);
    assert.deepEqual(off.glow, []);
    assert.ok(off.trees.every((l) => l === false));
  });
}
const setupHas = ({ ends, corners }) => ends.some((e) => e.type === 'side') || corners.some((c) => c.type === 'outer');

test('opening a block elsewhere moves no corner or turning head', () => {
  const snap = snaps[1], { layout } = city(snap), nb = layout.cross.length - 1;
  // A closed block with no open block within two of it: opening it touches nothing drawn now.
  let pick = null;
  for (let a = 0; a < nb && !pick; a++) for (let b = 0; b < nb && !pick; b++) {
    let clear = true;
    for (let i = a - 2; i <= a + 2; i++) for (let j = b - 2; j <= b + 2; j++) if (layout.openBlock(i, j) && i >= 0 && j >= 0 && i < nb && j < nb) clear = false;
    if (clear && !layout.openBlock(a, b)) pick = [a, b];
  }
  assert.ok(pick, 'a lone closed block');
  const later = { ...snap, extent: snap.extent.map((v, i) => (i === pick[1] * nb + pick[0] ? snap.tick : v)) };
  const where = (s) => {
    const { layout: L } = city(s), g = buildEnds(kit, L), out = new Set();
    const [cx, cz] = [(L.cross[pick[0]].c + L.cross[pick[0] + 1].c) / 2, (L.cross[pick[1]].c + L.cross[pick[1] + 1].c) / 2];
    g.traverse((o) => { if (o.isMesh || o.userData.tree) { const p = o.getWorldPosition(new THREE.Vector3()); if (Math.hypot(p.x - cx, p.z - cz) > 200) out.add(`${o.material?.name ?? 'tree'} ${p.x.toFixed(3)} ${p.z.toFixed(3)}`); } });
    return out;
  };
  const [before, after] = [where(snap), where(later)];
  assert.ok(before.size > 50);
  assert.deepEqual([...before].filter((k) => !after.has(k)), []);
  assert.deepEqual([...after].filter((k) => !before.has(k)), []);
});
