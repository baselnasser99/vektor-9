// The desert (desert.js): its ground sampled in world space (worldSurface, not a clone of kit.concrete that dropped it
// and repeated every 20 m), and its rocks in outcrops in the land's tones, never single near-black boulders, kept clear
// of the bridge, the young link, the outposts, the interchange site and the edge's yards and tracks. On the seed 7 v4
// fixture with a constructed extent (as city_edge.test.mjs), so the yards and closed blocks are there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildCity, cityPlan } from '../../web/src/city.js';
import { OUTPOSTS, ROCK_TONES, buildDesert, onFootprint } from '../../web/src/desert.js';
import { palette } from '../../web/src/palette.js';
import { fixture, kitModel } from './harness.mjs';

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
const empty = () => {
  const g = new THREE.Group(), find = g.getObjectByName.bind(g);
  g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
  return g;
};
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? kitModel(empty) : k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a[0]}`)) });
const quiet = (f) => {
  const info = console.info;
  console.info = () => {};
  try { return f(); } finally { console.info = info; }
};
const base = fixture('sim-v4-seed7-t4032.json.gz'), NB = base.size / 4;
const snap = { ...base, extent: Array.from({ length: NB * NB }, (_, i) => ((i % NB) + Math.floor(i / NB) < NB ? 0 : -1)) }; // a diagonal half open
const make = () => quiet(() => {
  const built = buildCity(kit, snap), { layout } = cityPlan(snap);
  layout.gateRoad = built.gateRoad;
  return { desert: buildDesert(kit, built.edge, built.lines, () => {}, layout, undefined, built.edgeInfo), edge: built.edge };
});
const { desert, edge } = make();
const stones = desert.userData.stones;

test('the ground is sampled in world space, with its bands (worldSurface), not a clone without it', () => {
  let ground = null;
  desert.traverse((m) => { if (m.isMesh && m.material.vertexColors && m.material.customProgramCacheKey().includes(':world')) ground = m.material; });
  assert.ok(ground, 'no world-space ground');
  assert.ok(Object.hasOwn(ground, 'onBeforeCompile'), 'the ground has no onBeforeCompile of its own');
  const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  ground.onBeforeCompile(shader, {});
  assert.match(shader.fragmentShader, /sShade\(map, sY/, 'top faces from the world plan');
  assert.match(shader.fragmentShader, /float dune = /, 'the dune bands');
  assert.equal(shader.uniforms.sLand.value, 1, 'the dune bands drawn (a uniform: one program with the concrete, materials.js)');
  assert.equal(shader.uniforms.sTile.value.x, 70, 'tiles five times the concrete\'s (14 m)');
});

test('no near-black boulders: rocks only in the land tones, every rock in an outcrop of two or more', () => {
  const tones = new Set(ROCK_TONES.map((c) => `concrete:${palette[c]}`)), outcrops = new Map();
  const rocks = stones.filter((s) => s.kind === 'rock');
  assert.ok(rocks.length > 1500, `${rocks.length} rocks`);
  for (const s of rocks) {
    assert.ok(tones.has(s.material), `a rock in ${s.material}`);
    outcrops.set(s.outcrop, (outcrops.get(s.outcrop) ?? 0) + 1);
  }
  assert.ok([...outcrops.values()].every((n) => n >= 2), 'an outcrop of one rock');
  for (const s of stones.filter((v) => v.kind === 'scrub')) assert.equal(s.material, `concrete:${palette.wornGunmetal}`);
  const used = new Set();
  desert.traverse((m) => m.isMesh && used.add(m.material.name));
  assert.ok(!used.has(`concrete:${palette.charcoal}`), 'charcoal concrete in the desert');
  console.info(`desert: ${rocks.length} rocks in ${outcrops.size} outcrops, ${stones.length - rocks.length} scrub`);
});

test('no rock or scrub on the bridge, the young link, an outpost, the interchange site or the edge\'s yards', () => {
  const cells = desert.userData.keepClear;
  assert.ok(onFootprint(cells, edge + 200, 0, 0), 'the bridge is not in the footprint');
  for (const [, x, z] of OUTPOSTS) assert.ok(onFootprint(cells, x, z, 1), `the outpost at ${x}, ${z} is not in the footprint`);
  for (const s of stones) {
    assert.ok(!onFootprint(cells, s.x, s.z, s.r), `a ${s.kind} at ${s.x.toFixed(1)}, ${s.z.toFixed(1)} on a footprint`);
    if (Math.abs(s.x) > edge || Math.abs(s.z) > edge) assert.ok(!(s.x > 0 && Math.abs(s.z) < 40), 'on the +x road\'s corridor');
  }
});

test('two builds place the same rocks', () => {
  assert.deepEqual(make().desert.userData.stones, stones);
});
