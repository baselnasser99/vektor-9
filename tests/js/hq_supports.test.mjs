import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { instanceable } from '../../web/src/merge.js';
import { buildHQ } from '../../web/src/headquarters.js';
import { box } from '../../web/src/geometry.js';
import { kitModel } from './harness.mjs';

test('four terrace supports follow the second shaft and its power', () => {
  assert.doesNotMatch(readFileSync('web/src/headquarters.js', 'utf8'), /reno|URLSearchParams/);
  const model = kitModel(() => new THREE.Group());
  for (const [stage, lit] of [[1, true], [2, true], [3, false], [3, true]]) {
    const models = [], steel = new THREE.MeshStandardMaterial(), glow = new THREE.MeshBasicMaterial();
    const kit = new Proxy({
      model(name, roles) { models.push(name); return model(name, roles); },
      foldDetail: (g) => g, glow: () => glow,
    }, { get: (obj, k) => obj[k] ?? (() => steel) });
    const g = buildHQ(kit, {}, lit, stage);
    assert.equal(models.filter((m) => m.startsWith('hq_shaft_b')).length, stage === 1 ? 0 : 2);
    assert.equal(models.includes('hq_bridge'), stage === 3);
    for (const [geometry, per, lamp] of [
      [box(1.7, 1.6, 13.6, 1), 1], [box(0.66, 2.4, 13, 1), 2],
      [box(2.6, 2.6, 1.1, 1), 1], [box(0.28, 0.12, 10.4, 0), 1, true],
    ]) {
      const parts = g.children.filter((o) => o.geometry === geometry);
      for (const x of [-32, -16, 16, 32]) {
        assert.equal(parts.filter((o) => Math.abs(o.position.x - x) < 1).length, stage === 1 ? 0 : per);
      }
      for (const o of parts) {
        assert.ok(instanceable(o.material));
        assert.equal(o.material, lamp && lit && stage === 3 ? glow : steel);
      }
    }
  }
});
