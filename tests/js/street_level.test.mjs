// Street level (exchange item 033, PR 4): the street lamps from the lamp kit (tools/blender/street_lamp.py, parts.js
// streetLamp, KIT_LAMPS), both variants with today's light point (so its light and pool stay where they were) and
// dark in a blackout; the podium's shop glass set back behind its frame on every front width; the plain shop strips'
// canopies within their tile's length and clear of the carriageway on the narrowest sidewalk they face. The kit's files
// against its manifest are kit_manifest.test.mjs's, its geometry mesh_geometry.test.mjs's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { KIT_LAMPS, LAMP_HEAD, lampVariant, streetLamp } from '../../web/src/parts.js';
import { PODIUM_GLASS, PODIUM_ROUND, podium } from '../../web/src/tiles.js';
import { STRIP_CANOPY, shopfronts } from '../../web/src/city.js';
import { rng } from '../../web/src/geometry.js';
import { palette } from '../../web/src/palette.js';
import { STREETS, TILE } from '../../web/src/world.js';
import { kitModel } from './harness.mjs';

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name })).get(name);
const model = kitModel(() => new THREE.Group());
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a.join(':')}`)) });
const meshes = (g, test) => {
  const out = [];
  g.updateMatrixWorld(true);
  g.traverse((m) => m.isMesh && test(m.material.name) && out.push(new THREE.Box3().setFromObject(m)));
  return out;
};

test('both lamp variants: today\'s light point (so its light and pool), the LED under it, dark in a blackout', () => {
  const at = Object.fromEntries(KIT_LAMPS.map((v) => [v, null]));
  for (let x = 0; x < 6; x++) at[lampVariant(x, 0)] ??= x;
  for (const [variant, x] of Object.entries(at)) {
    assert.notEqual(x, null, `${variant} is placed somewhere`);
    for (const facing of [0, Math.PI / 2, 2.1]) {
      const g = new THREE.Group(), head = streetLamp(kit, g, x, 0, facing);
      // today's lamp (before the kit): its head 1.7 m along the arm, 6.4 m up
      const today = new THREE.Vector3(1.7, 6.4, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), facing).add(new THREE.Vector3(x, 0, 0));
      assert.ok(head.distanceTo(today) < 1e-9, `${variant}: the light at ${head.toArray()}`);
      const led = meshes(g, (n) => n.startsWith('glow:'));
      assert.equal(led.length, 1, variant);
      const c = led[0].getCenter(new THREE.Vector3());
      assert.ok(Math.hypot(c.x - head.x, c.z - head.z) < 0.15 && c.y > LAMP_HEAD[1] && c.y < LAMP_HEAD[1] + 0.4, `${variant}: the LED at ${c.toArray()}`);
      assert.equal(led[0].min.y > 6, true);
    }
    const dark = new THREE.Group();
    streetLamp(kit, dark, x, 0, 0, false);
    assert.deepEqual(meshes(dark, (n) => n.startsWith('glow:')), [], `${variant}: dark in a blackout`);
  }
});

test('the podium\'s shop glass sits back behind its frame on every front width, lit or dark', () => {
  const glass = (n) => n === `glow:${palette.sodium}:1.28` || n === `glass:${palette.charcoal}`, frame = `steel:${palette.graphite}:0.4`;
  for (const fw of [7.5, 9, 10.5, 11.25, 12.5]) for (const lit of [true, false]) {
    const g = new THREE.Group(), front = fw / 2, flat = fw - 2 * fw * PODIUM_ROUND;
    podium(kit, g, rng(3), lit, palette.sodium, fw);
    const [pane] = meshes(g, glass), frames = meshes(g, (n) => n === frame);
    assert.ok(Math.abs(pane.max.z - (front - PODIUM_GLASS + 0.05)) < 1e-6, `${fw}: the glass's face at ${pane.max.z}`);
    const ahead = frames.filter((b) => b.max.z > pane.max.z + 0.05);
    assert.ok(ahead.length >= 4, `${fw}: head, sill and both jambs stand proud of the glass`);
    assert.ok(frames.filter((b) => b.max.z - b.min.z < 0.1).length >= Math.round(flat / 1.6) - 1, `${fw}: a mullion about every 1.6 m`);
  }
});

test('plain shop strips: the canopy within the tile\'s length and clear of the carriageway', () => {
  const side = Math.min(...Object.values(STREETS).map((s) => s.side).filter((s) => s > 0)); // the narrowest sidewalk
  let seen = 0;
  for (let s = 0; s < 80; s++) for (const on of [true, false]) {
    const g = new THREE.Group();
    shopfronts(kit, g, { k: 'res', on, s }, rng(s), 1, 1);
    for (const b of meshes(g, (n) => n === `steel:${palette.graphite}:0.5`)) { // the canopies and their fascias
      seen++;
      const out = Math.max(b.max.x, b.max.z), length = Math.max(b.max.x - b.min.x, b.max.z - b.min.z);
      assert.ok(length <= TILE, `seed ${s}: ${length} m long`);
      assert.ok(out <= TILE / 2 + side - 0.5, `seed ${s}: out to ${out} m, the kerb at ${TILE / 2 + side}`);
      assert.ok(out >= TILE / 2 - 0.3 + STRIP_CANOPY - 0.05, `seed ${s}: the canopy ${STRIP_CANOPY} m deep`);
    }
  }
  assert.ok(seen > 20, `${seen} canopy parts`);
});
