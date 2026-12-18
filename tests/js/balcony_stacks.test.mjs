import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { building } from '../../web/src/families.js';
import { box, rng } from '../../web/src/geometry.js';
import { INSTANCE_AT, mergeByMaterial } from '../../web/src/merge.js';
import { F } from '../../web/src/world.js';
import { kitModel } from './harness.mjs';

const material = new THREE.MeshStandardMaterial({ emissiveMap: new THREE.Texture() });
const kit = new Proxy({
  model: kitModel(() => new THREE.Group()), foldDetail: (g) => g,
}, { get: (obj, key) => obj[key] ?? (() => material) });

test('balcony profiles stay in the sector with positive scales and no global lamps', () => {
  for (const style of ['0', 'a', 'b']) {
    const rand = rng(7);
    let first = true;
    const lot = building(kit, { f: 22, s: 60, on: true }, () => {
      if (!first) return rand();
      first = false;
      return 0.05; // slab with two stacks on each side
    }, 12, 'apartment', 1, false, 0, false, style);
    const detail = lot.getObjectByName('detail');
    const stacks = detail.children.filter((o) => o.userData.repeatY);
    const panels = style === 'b' ? 6 : 4;
    assert.equal(stacks.length, style === '0' ? 0 : 4 * (1 + panels));
    if (style === '0') continue;
    assert.ok(stacks.every((o) => o.userData.repeatY.count === 19 && o.userData.repeatY.step === F));
    assert.ok(stacks.every((o) => Math.min(...o.scale.toArray()) > 0));
    const root = new THREE.Group();
    detail.userData.lod = 7;
    detail.userData.rigid = true;
    root.add(detail);
    const merged = mergeByMaterial(root);
    assert.equal(merged.children.length, 0);
    const [sector] = merged.userData.lods;
    assert.equal(sector.userData.lod, 7);
    const rails = sector.children.find((m) => m.isInstancedMesh && m.geometry === box(1, 1, 1, 0));
    assert.equal(rails.count, 4 * panels * 19);
  }
});

test('stack pitch is independent of panel scale above and below the instance threshold', () => {
  for (const count of [INSTANCE_AT - 1, INSTANCE_AT]) {
    const root = new THREE.Group(), group = new THREE.Group();
    group.position.set(1, 2, 3);
    group.rotation.y = Math.PI / 2;
    group.userData.lod = 1;
    group.userData.rigid = true;
    const panel = new THREE.Mesh(box(1, 1, 1, 0), material);
    panel.scale.set(2, 0.1, 0.2);
    panel.position.set(0, 1, 2);
    panel.userData.repeatY = { count, step: F };
    root.add(group.add(panel));
    const [sector] = mergeByMaterial(root).userData.lods, [mesh] = sector.children;
    assert.equal(!!mesh.isInstancedMesh, count === INSTANCE_AT);
    const bounds = new THREE.Box3().setFromObject(mesh);
    assert.ok(Math.abs(bounds.min.y - 2.95) < 1e-5);
    assert.ok(Math.abs(bounds.max.y - (3.05 + (count - 1) * F)) < 1e-5);
    assert.ok(Math.abs(bounds.getCenter(new THREE.Vector3()).x - 3) < 1e-5);
  }
});
