// The detail and works kits' files (web/assets/models/kit-detail, kit-works) and the telecom tower's three stages
// (web/assets/models/telecom_tower) are exactly the ones their manifests list, byte for byte, so a regeneration in
// Blender (tools/blender/detail_*.py, works_*.py, telecom_tower.py headless) has to update manifest.json on
// purpose, with the Blender version that made them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { KIT_DETAIL, KIT_WORKS } from '../../web/src/parts.js';
import { towerModel } from '../../web/src/landmarks.js';

const dirs = ['kit-detail', 'telecom_tower', 'kit-works'].map((d) => join('web', 'assets', 'models', d));
const manifestOf = (dir) => JSON.parse(readFileSync(join(dir, 'manifest.json')));
const sha = (dir, f) => createHash('sha256').update(readFileSync(join(dir, f))).digest('hex');

test('every kit-detail, kit-works and telecom tower file matches its SHA-256 in the manifest, and the manifest lists every file', () => {
  for (const dir of dirs) {
    const manifest = manifestOf(dir), files = readdirSync(dir).filter((f) => f !== 'manifest.json').sort();
    assert.deepEqual(files, Object.keys(manifest.sha256).sort(), dir);
    for (const f of files) assert.equal(sha(dir, f), manifest.sha256[f], `${dir}/${f} differs from manifest.json: regenerated without updating it?`);
  }
});

test('the manifests name the Blender build and cover every part and tower stage the renderer loads', () => {
  const [detail, tower, works] = dirs.map(manifestOf);
  for (const m of [detail, tower, works]) assert.equal(m.blender, '5.2.5 LTS');
  for (const name of KIT_DETAIL) for (const ext of ['gltf', 'bin']) assert.ok(detail.sha256[`${name.split('/')[1]}.${ext}`], `${name}.${ext}`);
  for (const name of KIT_WORKS) for (const ext of ['gltf', 'bin']) assert.ok(works.sha256[`${name.split('/')[1]}.${ext}`], `${name}.${ext}`);
  for (const stage of [1, 2, 3]) for (const ext of ['gltf', 'bin']) assert.ok(tower.sha256[`${towerModel(stage).split('/').at(-1)}.${ext}`], `stage ${stage} .${ext}`);
});
