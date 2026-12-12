// Contact shading (stage.js AO, composerPlan): N8AO on three's composer by default, SMAA after the output pass and no
// multisampling; ?ao=0 keeps the passes and samples as before. The vendored library is pinned with its licence, and every
// import it and the composer need resolves through the pages' import maps. Node has no WebGL: the plan the composer
// builds from is checked, and the source that builds it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AO, composerPlan } from '../../web/src/stage.js';

test('with AO: N8AO, bloom, output, SMAA, no multisampling; without (?ao=0): render, copy, bloom, output at 4 samples', () => {
  assert.deepEqual(composerPlan(true), { samples: 0, passes: ['N8AOPass', 'UnrealBloomPass', 'OutputPass', 'SMAAPass'] });
  assert.deepEqual(composerPlan(false), { samples: 4, passes: ['RenderPass', 'ShaderPass', 'UnrealBloomPass', 'OutputPass'] });
  const src = readFileSync('web/src/stage.js', 'utf8');
  assert.match(src, /composer\.renderTarget2\.samples = plan\.samples;\s*for \(const pass of plan\.passes\) composer\.addPass\(make\[pass\]\(\)\);/, 'the composer is built from its plan');
  assert.match(src, /query\.get\('ao'\) !== '0'/, 'on unless ?ao=0');
  assert.match(src, /halfRes: true/, 'half resolution');
  assert.ok(AO.radius >= 2 && AO.radius <= 4 && AO.intensity > 0 && AO.intensity <= 5, JSON.stringify(AO));
});

test('N8AO 2.1.1 is vendored with its CC0 licence; SMAA comes from the pinned three', () => {
  assert.match(readFileSync('web/vendor/n8ao/NOTES.md', 'utf8'), /`n8ao` 2\.1\.1/);
  assert.match(readFileSync('web/vendor/n8ao/LICENSE', 'utf8'), /CC0 1\.0 Universal/);
  assert.match(readFileSync('web/vendor/three/three.module.js', 'utf8'), /const REVISION = '170'/);
  for (const f of ['postprocessing/SMAAPass.js', 'shaders/SMAAShader.js']) assert.ok(existsSync(join('web/vendor/three/addons', f)), f);
  const notes = readFileSync('web/assets/LICENSE.md', 'utf8');
  assert.match(notes, /N8AO 2\.1\.1, CC0 1\.0/);
  assert.match(notes, /SMAAPass\.js/);
});

test('every import N8AO and the composer need resolves through the import maps of both pages', () => {
  const lib = readFileSync('web/vendor/n8ao/N8AO.js', 'utf8');
  const wanted = [...new Set([...lib.matchAll(/from\s*"([^"]+)"/g)].map((m) => m[1])), 'n8ao', 'three/addons/postprocessing/SMAAPass.js'];
  assert.deepEqual(wanted.slice(0, 3).sort(), ['postprocessing', 'three', 'three/examples/jsm/postprocessing/Pass.js']);
  for (const page of ['web/index.html', 'web/sample.html']) {
    const { imports } = JSON.parse(readFileSync(page, 'utf8').match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
    for (const spec of wanted) {
      const key = imports[spec] ? spec : Object.keys(imports).filter((k) => k.endsWith('/') && spec.startsWith(k)).sort((a, b) => b.length - a.length)[0];
      assert.ok(key, `${page}: ${spec} is not in the import map`);
      const file = join('web', imports[key] + spec.slice(key.length));
      assert.ok(existsSync(file), `${page}: ${spec} -> ${file} missing`);
    }
  }
  assert.match(readFileSync('web/vendor/n8ao/postprocessing-stub.js', 'utf8'), /export class Pass \{\}/);
});
