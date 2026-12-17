import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { instanceable } from '../../web/src/merge.js';
import { roof } from '../../web/src/roofs.js';
import { box } from '../../web/src/geometry.js';

const steel = new THREE.MeshStandardMaterial(), slab = new THREE.MeshStandardMaterial();
function tile(type, lit = true) {
  const g = new THREE.Group(), d = new THREE.Group();
  const kit = { steel: () => steel, concrete: () => slab, glow: () => new THREE.MeshBasicMaterial() };
  roof({ kit, g, d, seed: 1, H: 100, f: 8, lit, m: { steel, slab } }, type, 12, 10, 100, slab, false);
  return { main: g.children[0].children, detail: d.children[0].children };
}

test('one folded rim and six blades per cooler share geometry across the tile', () => {
  assert.doesNotMatch(readFileSync('web/src/roofs.js', 'utf8'), /reno|URLSearchParams/);
  const { detail } = tile('hvac');
  assert.equal(detail.length, 2 * 4 * 3);
  for (const [i, o] of detail.entries()) {
    assert.equal(o.geometry, detail[i % 2].geometry);
    assert.equal(o.geometry.index.count / 3, i % 2 ? 10 * 6 + 6 : 24);
    assert.ok(instanceable(o.material));
    assert.deepEqual(o.position, detail[i - i % 2].position);
  }
  assert.equal(tile('parapet').detail.filter((o) => o.geometry === detail[1].geometry).length, 2);
});

test('only twin masts widen and their two tips follow power', () => {
  for (const lit of [true, false]) {
    const { main, detail } = tile('crownTwin', lit);
    assert.equal(detail.length, 0);
    const poles = main.filter((o) => o.geometry.isCylinderGeometry || o.geometry.type === 'CylinderGeometry');
    assert.equal(poles.length, 2);
    for (const o of poles) {
      assert.equal(o.geometry.parameters.radiusBottom, 1.4);
      assert.equal(o.geometry.parameters.radiusTop, 0.36);
    }
    assert.equal(main.filter((o) => o.geometry === box(0.8, 0.8, 0.8, 0)).length, lit ? 2 : 0);
  }
  const single = tile('crownSpire').main.filter((o) => o.geometry.type === 'CylinderGeometry');
  assert.deepEqual(single.map((o) => o.geometry.parameters.radiusTop), [0.12]);
});
