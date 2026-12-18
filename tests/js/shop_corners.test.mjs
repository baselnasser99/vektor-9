import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { readGlb } from './harness.mjs';
import { shopfronts } from '../../web/src/city.js';
import { storefront, podium, PODIUM_ROUND } from '../../web/src/tiles.js';
import { mergeByMaterial } from '../../web/src/merge.js';
import { rng } from '../../web/src/geometry.js';

const models = {};
for (const name of ['shop_frame', 'shop_stalls', 'shop_counter', 'shop_arcade', 'storefront', 'storefront_l'])
  models[name] = (await readGlb(`web/assets/models/${name}/${name}.glb`)).scene;
const material = new THREE.MeshStandardMaterial();
const kit = new Proxy({
  model: (name) => Object.assign(models[name].clone(), { name }),
  foldDetail: (g) => g,
}, { get: (o, k) => o[k] ?? (() => material) });

test('podium portals leave the end bays clear before the curve', () => {
  let count = 0;
  for (let width = 7.5; width <= 12.5; width += 0.25) {
    const g = new THREE.Group(), flat = width * (1 - 2 * PODIUM_ROUND);
    podium(kit, g, rng(3), true, 0, width);
    const entry = g.getObjectByName('shop entry');
    if (!entry) continue;
    count++;
    const b = new THREE.Box3().setFromObject(entry);
    assert.ok(Math.max(-b.min.x, b.max.x) < flat / 2 - flat / Math.round(flat / 1.6));
  }
  assert.ok(count > 0);
});

test('corner entries stay off the return and cloned signs clear the steelwork', () => {
  const seen = new Set();
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) for (let s = 0; s < 40; s++) {
    const lot = new THREE.Group();
    shopfronts(kit, lot, { k: 'house', on: !!(s % 2), s }, rng(s), dx, dz);
    storefront(kit, lot, rng(s), true, dx, dz);
    lot.updateMatrixWorld(true);
    lot.traverse((o) => {
      if (o.name === 'shop entry') {
        const b = new THREE.Box3().setFromObject(o);
        const axis = Math.abs(b.min.x) > 6 || b.max.x > 6 ? 'z' : 'x';
        assert.ok(Math.max(-b.min[axis], b.max[axis]) < 3.7);
        seen.add(o.name);
      }
      if (!models[o.name] || seen.has(o.name)) return;
      seen.add(o.name);
      // Evaluate the actual packed panels in model space before lot rotation.
      const model = o.clone();
      model.position.setScalar(0);
      model.rotation.set(0, 0, 0);
      model.scale.setScalar(1);
      model.updateMatrixWorld(true);
      const bounds = (name) => new THREE.Box3().setFromObject(model.getObjectByName(name));
      const blade = o.name === 'shop_frame';
      const panel = bounds(o.name === 'shop_counter' ? 'glow_amber' : 'sign');
      // Sample both sides of the blade, or the front of a wall sign.
      for (const s of blade ? [-1, 1] : [0]) {
        const normal = new THREE.Vector3(s, 0, blade ? 0 : 1);
        for (let i = 1; i < 30; i++) for (let j = 1; j < 15; j++) {
          const point = panel.min.clone().lerp(panel.max, i / 30);
          point.y = panel.min.y + (panel.max.y - panel.min.y) * j / 15;
          if (blade) point.x = s < 0 ? panel.min.x : panel.max.x;
          else point.z = panel.max.z;
          const ray = new THREE.Raycaster(point.addScaledVector(normal, 2), normal.clone().negate(), 0, 1.998);
          const [hit] = ray.intersectObject(model, true);
          assert.ok(!hit, `${o.name} blocked by ${hit?.object.name}`);
        }
      }
    });
  }
  assert.equal(seen.size, 7);
});

// Compare the full models with the shared placements used during city construction.
// Distinct materials catch a reused shop's word, glazing or blackout state.
test('sharing shop parts preserves the baked buffers, materials and detail groups', () => {
  const materials = new Map(), mat = (name) => {
    if (!materials.has(name)) materials.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name }));
    return materials.get(name);
  };
  const shops = {
    model(name, roles) {
      const g = models[name].clone();
      g.traverse((o) => {
        if (o.isMesh) o.material = roles[o.material.name] ?? mat(o.material.name);
      });
      return g;
    },
    foldDetail: (g) => g,
    industrial: (lit) => ({ dark: mat('dark'), lamp: mat('lamp' + lit) }),
    windows: (style, lit) => mat('window' + style + lit),
    sign: (word, color) => mat(word + color),
    steel: (color) => mat('steel' + color),
    glow: (color) => mat('glow' + color),
    glass: (color) => mat('glass' + color),
  };
  function build(cache) {
    const root = new THREE.Group();
    for (let s = 0; s < 80; s++) {
      const lot = new THREE.Group();
      lot.userData.rigid = true;
      lot.userData.building = s + 1;
      lot.position.set(15 * s, 0, 10);
      shopfronts(shops, lot, { k: 'house', on: s % 3 !== 0, s }, rng(s), s % 2 ? 1 : -1, s % 4 < 2 ? -1 : 1, cache);
      lot.traverse((o) => {
        if (o.name === 'detail') o.userData.lod = s % 4;
        if (o.userData.strip) o.userData.strip.sector = s % 4;
      });
      root.add(lot);
    }
    const city = mergeByMaterial(root);
    return [city, ...city.userData.lods].map((g) => [g.userData.lod, g.children.map((m) => [
      m.material.name, m.geometry.index.array, ...Object.values(m.geometry.attributes).map((a) => a.array),
      m.instanceMatrix?.array,
    ])]);
  }
  const cache = new Map();
  assert.deepEqual(build(cache), build());
  assert.equal(cache.size, 8);
});
