// The ground's city glow follows the built city, never past its full strength (desert.js builtDistance, glowShare,
// ground colour; exchange item 026). Until 2026-12-10 it followed the map square's edge, and inside it the glow's
// share passed 1 and overshot into hard orange: a young city sat on an orange square the size of the map.
// - The share is at most 0.35, the most at the built edge, and falls off with distance from it.
// - The distance follows the extent: 0 on every open block, more on every closed one, at seed 11's stage ticks (the
//   frozen fixture: 288, 719, 1296) and with every block open (as at seed 11's tick 4032).
// - Without an extent it is the square distance past the map edge, as before.
// - Built ground: no vertex colour past its palette's full strength (the overshoot made channels above 1), with an
//   extent and without one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityPlan } from '../../web/src/city.js';
import { palette } from '../../web/src/palette.js';
import { LAND, buildDesert, builtDistance, glowShare } from '../../web/src/desert.js';
import { fixture, kitModel } from './harness.mjs';

const base = fixture('sim-v4-seed7-t4032.json.gz'), stages = fixture('landmark-stages-seed11-v8.json.gz');
const at = (tick) => ({ ...base, ...(({ tick: t, extent, plan }) => ({ tick: t, extent, plan }))(stages.find((s) => s.tick === tick)) });
const full = { ...at(1296), extent: Array(144).fill(0) }; // every block open, as seed 11's tick 4032 has
const mats = new Map(), tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
const empty = () => {
  const g = new THREE.Group(), find = g.getObjectByName.bind(g);
  g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
  return g;
};
const model = kitModel(empty), kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a[0]}`)) });

test('the glow\'s share: at most 0.35, the most at the edge, falling off with distance', () => {
  for (const fall of [260, 500]) {
    let prev = Infinity;
    for (let d = 0; d <= 2000; d += 5) {
      const s = glowShare(d, fall);
      assert.ok(s <= 0.35 + 1e-12 && s >= 0, `${s} at ${d} m`);
      assert.ok(s <= prev + 1e-12, `rises at ${d} m`);
      prev = s;
    }
    assert.equal(glowShare(0, fall), 0.35);
    assert.equal(glowShare(fall, fall), 0);
  }
});

test('the distance follows the extent: 0 on open blocks, more on closed ones, rounded round the corners', () => {
  for (const [name, snap] of [['tick 288', at(288)], ['tick 719', at(719)], ['tick 1296', at(1296)], ['all open', full]]) {
    const { layout } = cityPlan(snap), dist = builtDistance(layout, layout.hi), { cross } = layout, nb = cross.length - 1;
    let open = 0;
    for (let a = 0; a < nb; a++) for (let b = 0; b < nb; b++) {
      const [x, z] = [(cross[a].c + cross[a + 1].c) / 2, (cross[b].c + cross[b + 1].c) / 2], d = dist(x, z);
      if (snap.extent[b * nb + a] >= 0) { open++; assert.equal(d, 0, `${name}: open block ${a}, ${b}`); }
      else assert.ok(d > 0, `${name}: closed block ${a}, ${b}`);
    }
    assert.ok(open > 0, `${name}: some block open`);
    // Out from the built land's corner along its diagonal: the distance grows, the glow fades, and the corner is
    // round (Euclidean), so the diagonal reads farther than the square distance would.
    const [x0, z0] = [Math.min(...layout.cross.map((l) => l.c)), Math.min(...layout.cross.map((l) => l.c))];
    if (name === 'all open') {
      const near = dist(x0 - 30, z0 - 30), far = dist(x0 - 200, z0 - 200);
      assert.ok(near < far && glowShare(near) > glowShare(far), 'fades outward');
      assert.ok(dist(x0 - 100, z0 - 100) > 100, 'round at the corner (more than the square distance)');
    }
  }
});

test('without an extent: the square distance past the map edge, as before', () => {
  const { layout } = cityPlan(base), edge = layout.hi, dist = builtDistance(layout, edge);
  assert.equal(layout.extent, null);
  assert.ok(dist.square);
  assert.equal(dist(0, 0), 0);
  assert.equal(dist(edge - 1, 0), 0);
  assert.equal(dist(edge + 100, -50), 100);
  assert.equal(dist(edge + 100, edge + 100), 100);
});

test('built ground has no colour past full strength (the overshoot), with an extent and without', () => {
  for (const [name, snap] of [['young (tick 288)', at(288)], ['no extent', base]]) {
    const { layout } = cityPlan(snap), info = console.info;
    console.info = () => {};
    let desert;
    try { desert = buildDesert(kit, layout.hi, [], () => {}, layout); } finally { console.info = info; }
    let n = 0, most = 0;
    desert.traverse((m) => {
      const col = m.isMesh && m.material.vertexColors && m.material.name === `ground:${palette.glare}` && m.geometry.attributes.color; // the ground (desert.js ground)
      if (!col) return;
      for (let i = 0; i < col.array.length; i++) most = Math.max(most, col.array[i]);
      n += col.count;
    });
    assert.ok(n > 1000, `${name}: ${n} coloured vertices`);
    assert.ok(most <= LAND + 1e-6, `${name}: a channel at ${most.toFixed(3)}, past ${LAND} (full strength times LAND)`);
  }
});
