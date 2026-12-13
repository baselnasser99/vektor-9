// The detail, works, plant, lamp, tree and vehicle kits' files (web/assets/models/kit-detail, kit-works, kit-plant, kit-lamps, kit-trees, kit-vehicles) and the telecom tower's three stages
// (web/assets/models/telecom_tower) are exactly the ones their manifests list, byte for byte, so a regeneration in
// Blender (tools/blender/detail_*.py, works_*.py, plant_kit.py, street_lamp.py, street_trees.py, vehicles.py, telecom_tower.py headless) has to update manifest.json on
// purpose, with the Blender version and the gltfpack (tools/assets/gltfpack.py) that made them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { KIT_DETAIL, KIT_LAMPS, KIT_PLANT, KIT_WORKS } from '../../web/src/parts.js';
import { towerModel } from '../../web/src/landmarks.js';
import { KIT_TREES } from '../../web/src/trees.js';
import { KIT_VEHICLES } from '../../web/src/vehicles.js';

const dirs = ['kit-detail', 'telecom_tower', 'kit-works', 'kit-plant', 'kit-lamps', 'kit-trees', 'kit-vehicles'].map((d) => join('web', 'assets', 'models', d));
const manifestOf = (dir) => JSON.parse(readFileSync(join(dir, 'manifest.json')));
const PIN = { version: '1.3', sha256: 'a082a0db2332908133100332caeeddaa304afcf5e8094adc755ebdea8c720984', flags: '-c -vpf -vtf -vnf -vp 16 -vt 16 -vn 16 -kn -km -ke -kv -tr' };
const sha = (dir, f) => createHash('sha256').update(readFileSync(join(dir, f))).digest('hex');

test('every kit-detail, kit-works, kit-plant, kit-lamps, kit-trees, kit-vehicles and telecom tower file matches its SHA-256 in the manifest, and the manifest lists every file', () => {
  for (const dir of dirs) {
    const manifest = manifestOf(dir), files = readdirSync(dir).filter((f) => f !== 'manifest.json').sort();
    assert.deepEqual(files, Object.keys(manifest.sha256).sort(), dir);
    for (const f of files) assert.equal(sha(dir, f), manifest.sha256[f], `${dir}/${f} differs from manifest.json: regenerated without updating it?`);
  }
});

test('the manifests name the Blender build and cover every part and tower stage the renderer loads', () => {
  const [detail, tower, works, plant, lamps, trees, vehicles] = dirs.map(manifestOf);
  for (const m of [detail, tower, works, plant, lamps, trees, vehicles]) {
    assert.equal(m.blender, '5.2.5 LTS');
    assert.deepEqual(m.gltfpack, PIN);
  }
  for (const name of KIT_DETAIL) assert.ok(detail.sha256[`${name.split('/')[1]}.glb`], `${name}.glb`);
  for (const name of KIT_WORKS) assert.ok(works.sha256[`${name.split('/')[1]}.glb`], `${name}.glb`);
  for (const name of KIT_PLANT) assert.ok(plant.sha256[`${name.split('/')[1]}.glb`], `${name}.glb`);
  for (const name of KIT_LAMPS) assert.ok(lamps.sha256[`${name.split('/')[1]}.glb`], `${name}.glb`);
  for (const name of KIT_TREES) assert.ok(trees.sha256[`${name.split('/')[1]}.glb`], `${name}.glb`);
  for (const name of KIT_VEHICLES) assert.ok(vehicles.sha256[`${name.split('/')[1]}.glb`], `${name}.glb`);
  for (const stage of [1, 2, 3]) assert.ok(tower.sha256[`${towerModel(stage).split('/').at(-1)}.glb`], `stage ${stage} .glb`);
});
