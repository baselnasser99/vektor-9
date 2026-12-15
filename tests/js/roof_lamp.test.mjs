// Roof warning lamps (roofs.js lamp): ?rooflamp=0.7|0.45|0.35 sets their size (default 0.35, exchange item 038a);
// a smaller lamp is lowered so its bottom face stays where the 0.7 m lamp's was, seated on its mount.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ROOF_LAMP, lamp } from '../../web/src/roofs.js';

const bounds = (s) => {
  const g = new THREE.Group();
  lamp({ lit: true, g, kit: { warning: () => new THREE.MeshStandardMaterial() } }, 2, 1.2, -3, s);
  return new THREE.Box3().setFromObject(g);
};

test('the roof lamp defaults to 0.35 m and every size sits where the 0.7 m lamp did', () => {
  assert.equal(ROOF_LAMP, 0.35);
  const old = bounds(0.7);
  for (const s of [0.7, 0.45, 0.35, undefined]) {
    const b = bounds(s), size = b.getSize(new THREE.Vector3()), want = s ?? 0.35;
    for (const v of ['x', 'y', 'z']) assert.ok(Math.abs(size[v] - want) < 1e-6, `${s}: ${v} ${size[v]}`);
    assert.ok(Math.abs(b.min.y - old.min.y) < 1e-6, `${s}: bottom ${b.min.y} against ${old.min.y}`);
    assert.ok(Math.abs(b.getCenter(new THREE.Vector3()).x - 2) < 1e-6);
  }
  const unlit = new THREE.Group();
  lamp({ lit: false, g: unlit, kit: {} }, 0, 0, 0);
  assert.equal(unlit.children.length, 0);
});
