// The power plant from the Blender plant kit (tools/blender/plant_kit.py, parts.js KIT_PLANT, plant.js powerPlant;
// ADR-0023): every seed keeps the layout, mirror, operator and heights the code-built plant gave it
// (tests/fixtures/plant-seeds-main.json, recorded from plant.js at 1d0bfc9); a blackout leaves no light; the operator's
// sign stays clear of every glow; dark cladding bodies and no bright metal; the red glows breathe with the reactor on
// the shared clock alone (still under reduced motion); a plant and the kit stay within their budgets. The kit's files against its manifest
// are kit_manifest.test.mjs's, its geometry mesh_geometry.test.mjs's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { plantRoles, powerPlant } from '../../web/src/plant.js';
import { rng } from '../../web/src/geometry.js';
import { palette } from '../../web/src/palette.js';
import { facadeTime } from '../../web/src/facade.js';
import { loadKit } from '../../web/src/materials.js';
import { kitModel } from './harness.mjs';

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name })).get(name);
const model = kitModel(() => new THREE.Group());
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : (...a) => tag(`${String(k)}:${a[0]}`)) });
const lights = (g) => {
  const out = new Set();
  g.traverse((m) => m.isMesh && /^(breathe|glow|sign|warning):/.test(m.material.name) && out.add(m.material.name.split(':')[0]));
  return out;
};
const tris = (g) => {
  let n = 0;
  g.traverse((m) => { if (m.isMesh) n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; });
  return n;
};
const BUDGET = { far: 6000, near: 7000, bytes: 600_000 };

test('every seed keeps the code-built plant\'s layout, mirror, operator, draws and heights', () => {
  const { plants } = JSON.parse(readFileSync('tests/fixtures/plant-seeds-main.json', 'utf8'));
  assert.equal(plants.length, 300);
  for (const p of plants) {
    const base = rng(p.seed);
    let draws = 0, operator;
    const g = powerPlant(kit, () => (draws++, base()), true);
    g.traverse((m) => { if (m.isMesh && m.material.name.startsWith('sign:')) operator = m.material.name.slice(5); });
    const { layout, mirrored, heights } = g.userData;
    assert.deepEqual({ layout, mirrored, operator, draws }, { layout: p.layout, mirrored: p.mirrored, operator: p.operator, draws: p.draws }, `seed ${p.seed}`);
    assert.ok(Object.keys(heights).length >= 3, `seed ${p.seed}`);
    for (const [k, v] of Object.entries(heights)) assert.ok(Math.abs(v - p.heights[k]) < 1e-3, `seed ${p.seed} ${k}: ${v} against ${p.heights[k]}`);
  }
});

test('lit: glows, the sign and red lamps; dark: no light at all, in every layout and mirror', () => {
  const seen = new Set();
  for (let s = 0; s < 60; s++) {
    const g = powerPlant(kit, rng(s), true);
    seen.add(`${g.userData.layout} ${g.userData.mirrored}`);
    assert.deepEqual([...lights(g)].sort(), ['breathe', 'glow', 'sign', 'warning'], `seed ${s}`);
    assert.deepEqual([...lights(powerPlant(kit, rng(s), false))], [], `seed ${s}`);
  }
  assert.equal(seen.size, 6);
});

test('triangles per plant within budget: always drawn, and close up with the detail group', () => {
  const out = {};
  for (let s = 0; s < 60; s++) {
    const g = powerPlant(kit, rng(s), true), { layout } = g.userData, near = tris(g), far = near - tris(g.getObjectByName('detail'));
    out[layout] = { far: Math.max(far, out[layout]?.far ?? 0), near: Math.max(near, out[layout]?.near ?? 0) };
  }
  for (const [layout, { far, near }] of Object.entries(out)) {
    assert.ok(far <= BUDGET.far, `${layout}: ${far} triangles always drawn`);
    assert.ok(near <= BUDGET.near, `${layout}: ${near} triangles close up`);
  }
});

test('the plant kit downloads within budget', () => {
  const dir = 'web/assets/models/kit-plant';
  const bytes = readdirSync(dir).filter((f) => f !== 'manifest.json').reduce((n, f) => n + statSync(`${dir}/${f}`).size, 0);
  assert.ok(bytes <= BUDGET.bytes, `${bytes} bytes`);
});

test('dark bodies and no bright metal: shells, stacks and dome in gunmetal cladding, pipes and insulators in gunmetal', () => {
  for (let s = 0; s < 60; s++) for (const lit of [true, false]) {
    powerPlant(kit, rng(s), lit).traverse((m) => {
      if (!m.isMesh) return;
      const n = m.material.name;
      assert.ok(!n.startsWith('trim:') && n !== `cladding:${palette.weatheredTitanium}`, `seed ${s}: ${n}`);
    });
  }
  const { roles } = plantRoles(kit);
  assert.equal(roles.shell.name, `cladding:${palette.gunmetal}`);
  assert.equal(roles.trim.name, `steel:${palette.gunmetal}`);
});

// The real kit's materials (no textures in Node: each loads as an empty one), and a shader as three.js would hand it over.
const realKit = async () => {
  const load = THREE.TextureLoader.prototype.loadAsync;
  THREE.TextureLoader.prototype.loadAsync = async () => new THREE.Texture();
  try { return await loadKit({ capabilities: { getMaxAnisotropy: () => 1 } }); } finally { THREE.TextureLoader.prototype.loadAsync = load; }
};
const compiled = (m) => {
  const s = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <emissivemap_fragment>' };
  m.onBeforeCompile(s);
  return s;
};

test('the red glows breathe with the reactor on the shared clock alone, so they hold still under reduced motion', async () => {
  const { roles } = plantRoles(await realKit(), true);
  for (const slot of ['throat', 'rim', 'amber']) {
    const s = compiled(roles[slot]);
    assert.deepEqual(Object.keys(s.uniforms), ['bTime'], slot);
    assert.equal(s.uniforms.bTime, facadeTime, `${slot}: the shared clock, which never advances with reduced motion`);
    assert.match(s.fragmentShader, /reactorPulse\(bTime\)/, `${slot}: the telecom tower's reactor breath`);
    assert.ok(new THREE.Color(roles[slot].emissive).r > new THREE.Color(roles[slot].emissive).g * 2, `${slot}: red`);
  }
});
