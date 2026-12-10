// The shop light on the pavement (tiles.js podium; exchange item 020r): a lit shopfront casts a pool of its light on
// the pavement in front of it, an unlit one (a blackout) none, and the pools share the street lamps' pool material
// (streets.js lampPool), so the city's merge (merge.js) draws every pool, lamps' and shops', in one call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeByMaterial } from '../../web/src/merge.js';
import { lampPool } from '../../web/src/streets.js';
import { podium } from '../../web/src/tiles.js';
import './harness.mjs'; // the headless canvas the pool's texture is drawn on

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
const kit = new Proxy({}, { get: (_, k) => (k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a[0]}`)) });
const pools = (root) => {
  const found = [];
  root.traverse((o) => o.isMesh && o.material === lampPool() && found.push(o));
  return found;
};

test('a lit shopfront casts one pool of light on the pavement in front of it; an unlit one none', () => {
  for (const fw of [8, 10, 12]) {
    const lit = new THREE.Group(), dark = new THREE.Group();
    podium(kit, lit, () => 0.9, true, '#ffaa00', fw);
    podium(kit, dark, () => 0.9, false, '#ffaa00', fw);
    const [pool] = pools(lit);
    assert.equal(pools(lit).length, 1, `lit, ${fw} m front`);
    assert.equal(pools(dark).length, 0, `dark, ${fw} m front`);
    pool.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(pool);
    assert.ok(box.min.z > fw / 2 - 1.5 && box.max.z > fw / 2 + 3, `in front of the shop (its front at z ${fw / 2}): z ${box.min.z.toFixed(1)} to ${box.max.z.toFixed(1)}`);
    assert.ok(box.max.y - box.min.y < 0.01, 'flat on the ground');
  }
});

test('the shops\' pools merge with the street lamps\' into one draw call', () => {
  const root = new THREE.Group();
  for (let k = 0; k < 4; k++) {
    const g = new THREE.Group();
    podium(kit, g, () => 0.9, true, '#ffaa00', 10);
    g.position.set(k * 20, 0, 0);
    root.add(g);
  }
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(6, 20), lampPool());
  lamp.rotation.x = -Math.PI / 2;
  root.add(lamp);
  assert.equal(pools(root).length, 5);
  const merged = mergeByMaterial(root);
  assert.equal(pools(merged).length, 1, 'one mesh, one call, for every pool');
});
