// The texture maps (web/assets/textures) are exactly the files materials.js's MAP_FORMAT names, byte for byte as
// manifest.json lists them, so a re-encode (tools/assets/pack_textures.py) has to update the manifest on purpose.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { MAP_FORMAT } from '../../web/src/materials.js';

const dir = join('web', 'assets', 'textures');
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json')));
const named = Object.entries(MAP_FORMAT).flatMap(([set, maps]) => Object.entries(maps).map(([m, ext]) => `${set}/${m}.${ext}`));
const onDisk = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory())
  .flatMap((d) => readdirSync(join(dir, d.name)).map((f) => `${d.name}/${f}`));

test('every map MAP_FORMAT names is on disk with the SHA-256 the manifest lists, once', () => {
  assert.equal(new Set(named).size, named.length, 'no map listed twice');
  for (const f of named) {
    assert.ok(manifest.files[f], `${f} in the manifest`);
    assert.equal(createHash('sha256').update(readFileSync(join(dir, f))).digest('hex'), manifest.files[f].sha256, `${f} differs from manifest.json: re-encoded without updating it?`);
  }
});

test('no texture file that neither MAP_FORMAT nor the manifest knows; each WebP records its source JPG and the pinned encoder', () => {
  assert.deepEqual(onDisk.sort(), [...named].sort());
  assert.deepEqual(Object.keys(manifest.files).sort(), [...named].sort());
  assert.deepEqual(manifest.encoder, { gltfpack: '1.3', sha256: 'a082a0db2332908133100332caeeddaa304afcf5e8094adc755ebdea8c720984', flags: '-tw -tfy' });
  for (const f of named.filter((f) => f.endsWith('.webp'))) assert.match(manifest.files[f].source_jpg_sha256, /^[0-9a-f]{64}$/, f);
});
