// The models are served as one .glb each, packed by gltfpack (tools/assets/gltfpack.py; ADR-0020): every one opens
// through GLTFLoader with the meshopt decoder as the page opens it, keeps the meshes, materials and triangles its
// source had (recorded in the manifests' "meshes"), and gives merge.js plain Float32 positions, normals and UVs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readGlb } from './harness.mjs';

const dir = join('web', 'assets', 'models'), read = (f) => JSON.parse(readFileSync(join(dir, f)));
const models = read('manifest.json');
const kits = readdirSync(dir).filter((d) => d.startsWith('kit-') || d === 'telecom_tower');
// Every packed model's recorded meshes: { 'kit-detail/dock': { meshName: [material, triangles] }, 'ix_gantry/ix_gantry': ... }
const meshes = { ...models.meshes, ...Object.fromEntries(kits.flatMap((k) => Object.entries(read(`${k}/manifest.json`).meshes).map(([part, m]) => [`${k}/${part}`, m]))) };

test('each packed model is in the manifests once, with the pinned gltfpack, and no .gltf or .bin of it is left', () => {
  const pin = { version: '1.3', sha256: 'a082a0db2332908133100332caeeddaa304afcf5e8094adc755ebdea8c720984', flags: '-c -vpf -vtf -vnf -vp 16 -vt 16 -vn 16 -kn -km -ke -kv -tr' };
  assert.deepEqual(models.gltfpack, pin);
  assert.deepEqual(Object.keys(models.files).map((f) => f.replace(/\.glb$/, '')).sort(), Object.keys(models.meshes).sort());
  for (const [f, { sha256 }] of Object.entries(models.files)) {
    assert.equal(createHash('sha256').update(readFileSync(join(dir, f))).digest('hex'), sha256, `${f} differs from manifest.json`);
    for (const ext of ['gltf', 'bin']) assert.ok(!existsSync(join(dir, f.replace(/glb$/, ext))), `${f}: a .${ext} left`);
  }
  for (const k of kits) assert.ok(!readdirSync(join(dir, k)).some((f) => /\.(gltf|bin)$/.test(f)), `${k}: a .gltf or .bin left`);
});

test('every packed model opens with the meshopt decoder: the same meshes, materials and triangles, Float32 attributes', async () => {
  for (const [name, want] of Object.entries(meshes)) {
    const got = {}, scene = (await readGlb(join(dir, `${name}.glb`))).scene;
    scene.traverse((m) => {
      if (!m.isMesh) return;
      const g = m.geometry;
      got[m.name] = [m.material.name, (g.index ? g.index.count : g.attributes.position.count) / 3];
      for (const a of ['position', 'normal', 'uv']) {
        if (!g.attributes[a]) continue;
        assert.ok(g.attributes[a].array instanceof Float32Array && !g.attributes[a].isInterleavedBufferAttribute, `${name} ${m.name} ${a}: a plain Float32Array`);
      }
    });
    assert.deepEqual(got, want, name);
  }
});
