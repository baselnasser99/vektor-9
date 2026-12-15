// The telecom tower's living glow and its hologram ad ring (landmarks.js rimMaterial, relayRing; exchange item 025):
// - the ring (band, emitters, fans) and the animated rim exist only once the tower is complete (stage 3), the plant
//   levels' bands sharing the rim's light;
// - both run on the shared clock alone (facade.js facadeTime), which stands still under reduced motion (no frame
//   loop), so they hold still, the ring on its first ad;
// - the ad changes by a slide, never a cut, every RING.hold seconds, and the band turns once in RING.turn seconds;
// - the ad list holds only invented names; no colour literal in the changed code.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RING, relayAt, telecomTower } from '../../web/src/landmarks.js';
import { facadeTime } from '../../web/src/facade.js';
import { CORPS, RELAY_ADS } from '../../web/src/world.js';
import { kitModel, readGlb } from './harness.mjs';

// A kit that records the roles the tower's model is given; its materials are named placeholders.
const recording = (scene) => {
  const mats = new Map(), seen = {}, empty = () => {
    const g = new THREE.Group(), find = g.getObjectByName.bind(g);
    g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
    return g;
  };
  const model = scene ? (_, roles) => {
    const g = scene.clone();
    g.traverse((o) => { if (o.isMesh) o.material = roles[o.material.name]; });
    return g;
  } : kitModel(empty), tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
  const kit = new Proxy({}, {
    get: (_, k) => (k === 'model' ? (name, roles) => (Object.assign(seen, roles), model(name, roles)) : k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a.join()}`)),
  });
  return { kit, roles: seen };
};
const build = (stage) => {
  const { kit, roles } = recording(), root = new THREE.Group();
  telecomTower(kit, root, 0, 0.4, 0, stage);
  const named = (n) => { let found = null; root.traverse((o) => { if (o.name === n) found = o; }); return found; };
  return { roles, named };
};
// The rim's shader as three.js would hand it over, compiled through its onBeforeCompile.
const compiled = (m) => {
  const s = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <emissivemap_fragment>' };
  m.onBeforeCompile(s);
  return s;
};

test('the ad ring and the living rim only on the complete tower (stage 3)', () => {
  for (const stage of [1, 2, 3]) {
    const { roles, named } = build(stage), done = stage === 3;
    for (const n of ['relayRing', 'relayEmitters', 'relayBeams']) assert.equal(Boolean(named(n)), done, `stage ${stage}: ${n}`);
    assert.equal(roles.rim.name === 'relayRim', done, `stage ${stage}: the rim's material`);
    if (done) assert.equal(roles.amber, roles.rim, 'the plant levels\' bands are the same red light');
    assert.ok(!roles.ad.emissiveMap?.image, `stage ${stage}: the curved display is a dark panel`);
  }
});

test('relay previews keep the selected base and strengthen the same crown in c and d', async () => {
  const scene = (await readGlb('web/assets/models/telecom_tower/telecom_tower.glb')).scene;
  for (const mode of [undefined, '0', 'b', 'c', 'd', 'other']) {
    const { kit, roles } = recording(scene), root = new THREE.Group();
    telecomTower(kit, root, 0, 0.4, 0, 3, mode);
    const strong = mode === 'c' || mode === 'd', clad = strong || mode === 'b';
    assert.equal(roles.concrete === roles.graphite, mode === 'b');
    for (const [name, material] of [['cladding', roles.panel], ['edging', roles.steel], ['legLight', roles.rim],
      ['gateLight', roles.rim], ['signGlow', roles.signGlow]]) {
      assert.equal(root.getObjectByName(name)?.material, clad ? material : undefined, name);
    }
    assert.equal(roles.halo === roles.signGlow, !strong);
    const rim = compiled(roles.rim);
    assert.equal(rim.uniforms.crownGain.value, strong ? 4.5 : 1);
    assert.match(rim.fragmentShader, /smoothstep\(190.0, 215.0, vRimW.y\)/);
    const cones = [];
    root.traverse((o) => { if (o.material?.uniforms?.reach) cones.push(o.material); });
    assert.equal(cones.length, 2);
    assert.equal(cones[0].uniforms.time, facadeTime);
    assert.equal(cones[0].uniforms.reach.value, strong ? 1 : 0);
    if (!strong) continue;
    const shaft = compiled(roles.concrete);
    assert.equal(roles.concrete.name, roles.graphite.name);
    assert.match(shaft.fragmentShader, /smoothstep\(22.0, 27.0, vShaft.y\)/);
    if (mode === 'c') {
      assert.match(shaft.fragmentShader, /pow\(1.0 - saturate.*3.0\) \* 0.35/);
    } else {
      assert.equal(shaft.uniforms.rTime, facadeTime);
      assert.match(shaft.fragmentShader, /line \* reactorPulse\(rTime\)/);
    }
  }
  for (const mode of ['b', 'c', 'd']) for (const stage of [1, 2]) {
    const { kit, roles } = recording();
    telecomTower(kit, new THREE.Group(), 0, 0.4, 0, stage, mode);
    assert.notEqual(roles.concrete, roles.graphite);
    assert.equal(compiled(roles.concrete).uniforms.shaftBase, undefined);
    assert.notEqual(roles.rim.name, 'relayRim');
  }
});

test('both run on the shared clock alone: still when it stands still (reduced motion), the ring on its first ad', () => {
  const { roles, named } = build(3), ring = named('relayRing').material, was = facadeTime.value;
  assert.equal(compiled(roles.rim).uniforms.rTime, facadeTime, 'the rim reads the shared clock');
  assert.match(compiled(roles.rim).fragmentShader, /reactorPulse\(rTime\)/, 'and breathes with the reactor');
  try {
    facadeTime.value = 0;
    ring.onBeforeRender();
    const first = ring.map.offset.clone();
    ring.onBeforeRender();
    assert.deepEqual(ring.map.offset.toArray(), first.toArray(), 'no change while the clock stands still');
    assert.deepEqual(relayAt(0), { ad: 0, e: 0, k: 0, turn: 0 }, 'on the first ad, unturned');
    assert.equal(RELAY_ADS[0][0], 'V9 RELAY');
    facadeTime.value = 25;
    ring.onBeforeRender();
    assert.notDeepEqual(ring.map.offset.toArray(), first.toArray(), 'it moves when the clock does');
  } finally {
    facadeTime.value = was;
  }
});

test('the ad slides on every RING.hold seconds (never a cut) and the band turns once in RING.turn seconds', () => {
  assert.ok(RING.hold >= 8 && RING.hold <= 12 && RING.turn >= 40 && RING.turn <= 60, `hold ${RING.hold} s, turn ${RING.turn} s`);
  const n = RELAY_ADS.length;
  let prev = relayAt(0), most = 0, slides = 0;
  for (let t = 0.01; t <= 120; t += 0.01) {
    const now = relayAt(t), d = Math.abs(((now.ad - prev.ad + n / 2 + n) % n) - n / 2);
    most = Math.max(most, d);
    if (prev.e === 0 && now.e > 0) slides++;
    prev = now;
  }
  assert.ok(most < 0.03, `the largest step between frames 10 ms apart: ${most.toFixed(3)} of an ad`);
  assert.equal(slides, 12, 'twelve slides in two minutes');
  assert.ok(Math.abs(relayAt(RING.turn / 2).turn - 0.5) < 1e-9, 'half a turn in half the time');
});

test('the ads are invented: five, distinct, the operator among them, no city corporation and no real brand', () => {
  const names = RELAY_ADS.map(([name]) => name), corps = new Set(CORPS.map(([name]) => name));
  const real = /\b(VERIZON|VODAFONE|ORANGE|T-MOBILE|SPRINT|NOKIA|SAMSUNG|APPLE|GOOGLE|SONY|INTEL|AT&T|HUAWEI|ERICSSON|COCA|PEPSI|NIKE)\b/;
  assert.equal(names.length, 5);
  assert.equal(new Set(names).size, names.length, 'distinct');
  assert.ok(names.includes('V9 RELAY'));
  for (const [name, line] of RELAY_ADS) {
    assert.ok(!corps.has(name), `${name}: not a city corporation`);
    assert.doesNotMatch(`${name} ${line}`, real, `${name}: no real brand`);
  }
});

test('no colour literal in the changed code (palette.js only)', () => {
  const literal = /0x[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,6}\b|rgba?\(\s*\d/;
  const fn = (file, from, to) => { const s = readFileSync(file, 'utf8'), a = s.indexOf(from); return s.slice(a, s.indexOf(to, a + from.length)); };
  for (const [file, part] of [['web/src/landmarks.js', readFileSync('web/src/landmarks.js', 'utf8')], ['web/src/world.js', fn('web/src/world.js', 'export const RELAY_ADS', 'export const ADS')],
    ['web/src/textures.js', fn('web/src/textures.js', 'export const reelTexture', 'export const textTexture')]]) {
    assert.doesNotMatch(part, literal, file);
  }
});

// The band is light, not an object: nothing of the tower may stand in it. Every triangle of the complete tower's model
// (web/assets/models/telecom_tower) is cut at heights through the band; none may come within CLEAR m of its radius.
test('the ring clears the tower: no part of the model within half a metre of the band', async () => {
  const CLEAR = 0.5, y0 = RING.y - RING.h / 2, y1 = RING.y + RING.h / 2, meshes = [];
  (await readGlb('web/assets/models/telecom_tower/telecom_tower.glb')).scene.traverse((m) => m.isMesh && meshes.push(m));
  let nearest = Infinity, where = '';
  for (const mesh of meshes) {
    // Each mesh's own vertices, without node transforms, as the glTF stores them.
    const P = mesh.geometry.attributes.position.array, I = mesh.geometry.index?.array ?? [...Array(P.length / 3).keys()];
    for (let t = 0; t < I.length; t += 3) {
      const v = [0, 1, 2].map((k) => P.slice(3 * I[t + k], 3 * I[t + k] + 3));
      for (let y = y0; y <= y1 + 1e-9; y += 0.1) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
        const [A, B] = [v[a], v[b]];
        if ((A[1] - y) * (B[1] - y) > 0 || A[1] === B[1]) continue;
        const s = (y - A[1]) / (B[1] - A[1]), r = Math.hypot(A[0] + s * (B[0] - A[0]), A[2] + s * (B[2] - A[2]));
        if (Math.abs(r - RING.r) < nearest) [nearest, where] = [Math.abs(r - RING.r), `${mesh.name} at ${y.toFixed(1)} m, radius ${r.toFixed(2)} m`];
      }
    }
  }
  assert.ok(nearest >= CLEAR, `closest: ${where}, ${nearest.toFixed(2)} m from the band`);
});
