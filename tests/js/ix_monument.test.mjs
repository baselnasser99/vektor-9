import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fixture } from './harness.mjs';
import { cityPlan } from '../../web/src/city.js';
import { decksDrawn, loopCentre, plan } from '../../web/src/interchange.js';
import { ixMonument, monument } from '../../web/src/ix_monument.js';
import { mergeByMaterial } from '../../web/src/merge.js';

const material = () => new THREE.MeshStandardMaterial();
const kit = { steel: material, glow: material };
const { layout } = cityPlan(fixture('sim-v8-seed11-edge.json.gz').at(-1));
const { ramps, z0 } = plan(layout);
const ponds = ramps.filter((r) => r.loop).map((r) => loopCentre(r.pts));

test('the original monument remains the default', () => assert.equal(ixMonument, '0'));

// Bound the entire sculpture by a vertical cylinder. Each deck segment fits in
// a capsule of its larger end width, even where its end normals differ.
function clearance(x, z, radius) {
  let gap = Math.abs(z - z0) - 15 - radius; // full 30 m expressway including notches
  for (const { pts, half } of decksDrawn(layout)) {
    for (let i = 1; i < pts.length; i++) {
      const [u, , v] = pts[i - 1], dx = pts[i][0] - u, dz = pts[i][2] - v;
      const t = THREE.MathUtils.clamp(((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      gap = Math.min(gap, Math.hypot(x - u - t * dx, z - v - t * dz) - Math.max(half(i - 1), half(i)) - radius);
    }
  }
  return gap;
}

for (const option of ['a', 'c']) test(`ixmon=${option} stays inside the pond at its foot and clear of all decks`, () => {
  const prototype = monument(kit, option), root = new THREE.Group();
  assert.equal(ponds.length, 2);
  let radius = 0, height = 0, foot = 0;
  for (const { geometry } of prototype.children) {
    const { position, normal } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const r = Math.hypot(position.getX(i), position.getZ(i)), h = position.getY(i);
      assert.ok(Number.isFinite(r + h) && new THREE.Vector3().fromBufferAttribute(normal, i).lengthSq() > 0.9);
      radius = Math.max(radius, r);
      height = Math.max(height, h);
      if (h < 4) foot = Math.max(foot, r);
    }
  }
  assert.ok(foot <= 6.6 + 1e-5 && height >= 202 && height < 203);
  for (const [x, z] of ponds) {
    const gap = clearance(x, z, radius);
    assert.ok(gap > 3, `only ${gap} m to a deck`);
    const copy = prototype.clone();
    copy.position.set(x, 0.48, z);
    root.add(copy);
  }
  const merged = mergeByMaterial(root);
  const triangles = merged.children.reduce((sum, m) => sum + m.count * (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0);
  assert.ok(triangles <= 12000, `${triangles} triangles across both islands`);
  assert.equal(merged.children.length, 5);
  assert.ok(merged.children.every((m) => m.isInstancedMesh && m.count === 2));
});
