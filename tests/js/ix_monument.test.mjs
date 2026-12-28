import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fixture } from './harness.mjs';
import { cityPlan } from '../../web/src/city.js';
import { decksDrawn, loopCentre, plan } from '../../web/src/interchange.js';
import { monument } from '../../web/src/ix_monument.js';
import { mergeByMaterial } from '../../web/src/merge.js';
import { palette } from '../../web/src/palette.js';

const material = (color) => Object.assign(new THREE.MeshStandardMaterial(), { userData: { color } });
const kit = { steel: material, glow: material };
const { layout } = cityPlan(fixture('sim-v8-seed11-edge.json.gz').at(-1));
const { ramps, z0 } = plan(layout);
const ponds = ramps.filter((r) => r.loop).map((r) => loopCentre(r.pts));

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

const prototype = monument(kit);

test('the landmark stays inside the pond at its foot and clear of all decks', () => {
  const root = new THREE.Group();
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

// Both corners of a row across a red line lie at the same depth (z); the wing lines sit well off the centre
// line and high above the red band on the base.
test('the outer red lines are about 0.65 m wide and no triangle is degenerate', () => {
  const widths = [];
  for (const { geometry, material } of prototype.children) {
    const p = geometry.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
      const area = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).length() / 2;
      assert.ok(area > 1e-4, `a degenerate triangle (${area} m2) at ${a.toArray()}`);
      if (material.userData.color !== palette.coreCrimson || [a, b, c].some((v) => Math.abs(v.x) < 2.5 || v.y < 10)) continue;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) if (Math.abs(u.z - v.z) < 1e-5) widths.push(Math.abs(u.x - v.x));
    }
  }
  assert.ok(widths.length > 0);
  for (const w of widths) assert.ok(Math.abs(w - 0.65) < 0.01, `a wing line ${w} m wide`);
});
