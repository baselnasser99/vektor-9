import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { instanceable } from '../../web/src/merge.js';
import { building } from '../../web/src/families.js';
import { palette } from '../../web/src/palette.js';
import { rng } from '../../web/src/geometry.js';
import { kitModel } from './harness.mjs';

const model = kitModel(() => new THREE.Group());
const material = new THREE.MeshStandardMaterial({ emissiveMap: new THREE.Texture() });
const slate = new THREE.MeshStandardMaterial(), frame = new THREE.MeshStandardMaterial();
const kit = new Proxy({
  model, foldDetail: (g) => g,
  trim: (color) => color === palette.slate ? slate : color === palette.gunmetal ? frame : material,
}, { get: (obj, k) => obj[k] ?? (() => material) });

test('stepped posts at all four corners of each mega layer only', () => {
  assert.doesNotMatch(readFileSync('web/src/families.js', 'utf8'), /URLSearchParams|2095086396/);
  for (const family of ['mega', 'office', 'luxury', 'apartment', 'industrial', 'old']) {
    for (const seed of [0, 1]) {
      const rand = rng(7), t = { f: family === 'industrial' || family === 'old' ? 8 : 22, s: 12, on: !!seed };
      let first = true;
      const g = building(kit, t, () => {
        if (!first) return rand();
        first = false;
        return (seed + 0.5) / 6;
      }, 14, family, 1);
      const layers = family === 'mega' ? 3 + seed : 0;
      for (const [size, mat] of [[1.24, slate], [0.92, frame]]) {
        const posts = g.children.filter((o) => {
          const p = o.geometry?.parameters;
          return p?.width === size && p.depth === size;
        });
        assert.equal(posts.length, 4 * layers, family);
        const levels = new Set(posts.map((o) => o.position.y));
        assert.equal(levels.size, layers);
        for (const y of levels) {
          const corners = posts.filter((o) => o.position.y === y);
          assert.equal(new Set(corners.map(({ position: p }) => Math.sign(p.x) + ',' + Math.sign(p.z))).size, 4);
          for (const o of corners) {
            assert.equal(o.geometry, corners[0].geometry);
            assert.equal(o.material, mat);
            assert.ok(instanceable(o.material));
          }
        }
      }
    }
  }
});
