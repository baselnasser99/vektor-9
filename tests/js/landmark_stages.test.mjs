// Landmarks under construction (ADR-0022): the stage of the telecom tower and the headquarters from one snapshot,
// - at the ticks of seed 11, sim v8 where they switch (a frozen fixture: tick, extent and plan only);
// - complete without an extent (older snapshots and fixtures look as before) or without a planned HQ site;
// - what the HQ stacks at each stage, and that its eye, hovercars and people (main.js, from buildCity's `hq`) wait
//   until it is complete, on the v4 seed 7 fixture's tiles with the seed 11 fixture's tick, extent and plan;
// - which tower model each stage draws and main.js loads (one, never more), and its crane until complete.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildCity } from '../../web/src/city.js';
import { buildHQ } from '../../web/src/headquarters.js';
import { landmarkStage } from '../../web/src/stages.js';
import { telecomTower, towerModel } from '../../web/src/landmarks.js';
import { fixture, kitModel } from './harness.mjs';

const stages = fixture('landmark-stages-seed11-v8.json.gz'), at = (tick) => stages.find((s) => s.tick === tick);
const base = fixture('sim-v4-seed7-t4032.json.gz');

test('seed 11 v8: the tower is built by tick 576, the HQ from when its site opens (720) to 1296', () => {
  const want = { 0: [1, 0], 288: [2, 0], 719: [3, 0], 720: [3, 1], 1008: [3, 2], 1296: [3, 3] };
  for (const s of stages) assert.deepEqual(landmarkStage(s), { tower: want[s.tick][0], hq: want[s.tick][1] }, `tick ${s.tick}`);
});

test('no extent means complete; so does no planned HQ site', () => {
  assert.deepEqual(landmarkStage(base), { tower: 3, hq: 3 }, 'the v4 fixture');
  assert.deepEqual(landmarkStage({ tick: 0, plan: at(0).plan }), { tower: 3, hq: 3 }, 'a plan but no extent');
  assert.deepEqual(landmarkStage({ tick: 0, extent: at(0).extent }).hq, 3, 'an extent but no plan');
});

// A kit that records which models are stacked (the detail kit's parts as the harness has them), with named stand-in
// materials.
const recording = () => {
  const models = [], slots = new Map(), mats = new Map(), empty = () => { // a group that makes any named child asked for (as kit models have)
    const g = new THREE.Group(), find = g.getObjectByName.bind(g);
    g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
    return g;
  };
  const model = kitModel(empty), tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
  const kit = new Proxy({}, {
    get: (_, k) => (k === 'model' ? (name, roles) => (models.push(name), slots.set(name, roles), model(name, roles)) : k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a[0]}`)),
  });
  return { kit, models, slots };
};

test('the HQ stacks the bases and first shafts, then up through the hangars with the plaza, then everything', () => {
  const site = { x: 0, z: 0, heading: 0 }, kinds = (models) => [...new Set(models.filter((m) => m.startsWith('hq_')).map((m) => m.replace(/_[lr]$/, '')))].sort();
  const want = {
    1: ['hq_base', 'hq_shaft_a'],
    2: ['hq_base', 'hq_hangar', 'hq_link', 'hq_plaza', 'hq_shaft_a', 'hq_shaft_b'],
    3: ['hq_base', 'hq_bridge', 'hq_hangar', 'hq_link', 'hq_plaza', 'hq_roof', 'hq_shaft_a', 'hq_shaft_b'],
  };
  for (const stage of [1, 2, 3]) {
    const { kit, models } = recording(), g = buildHQ(kit, site, true, stage);
    assert.deepEqual(kinds(models), want[stage], `stage ${stage}`);
    const cranes = models.filter((m) => m === 'kit-works/crane_head').length; // the works kit's crane (parts.js towerCrane)
    assert.equal(cranes, stage < 3 ? 2 : 0, `stage ${stage}: a crane per tower until complete`);
  }
});

test('the HQ in use (its eye, hovercars and people) only once complete; drawn from stage 1', () => {
  const quiet = (f) => {
    const info = console.info;
    console.info = () => {};
    try { return f(); } finally { console.info = info; }
  };
  for (const [tick, stage] of [[719, 0], [720, 1], [1008, 2], [1296, 3]]) {
    const { kit, models } = recording(), { extent, plan } = at(tick);
    const built = quiet(() => buildCity(kit, { ...base, tick, extent, plan }));
    assert.equal(built.stages.hq, stage, `tick ${tick}`);
    assert.equal(!!built.hq, stage === 3, `tick ${tick}: the HQ in use`);
    assert.equal(models.some((m) => m.startsWith('hq_base')), stage > 0, `tick ${tick}: the HQ drawn`);
  }
});

test('the tower draws one model per stage, the one main.js loads: the frame, the shell, then the complete tower', () => {
  const quiet = (f) => {
    const info = console.info;
    console.info = () => {};
    try { return f(); } finally { console.info = info; }
  };
  const want = { 0: 'telecom_tower/telecom_tower_s1', 288: 'telecom_tower/telecom_tower_s2', 719: 'telecom_tower' };
  for (const [tick, name] of Object.entries(want)) {
    const { kit, models } = recording(), { extent, plan } = at(Number(tick)), snap = { ...base, tick: Number(tick), extent, plan };
    quiet(() => buildCity(kit, snap));
    assert.deepEqual(models.filter((m) => m.startsWith('telecom_tower')), [name], `tick ${tick}: drawn`);
    assert.equal(towerModel(landmarkStage(snap).tower), name, `tick ${tick}: loaded`);
  }
  const main = readFileSync('web/src/main.js', 'utf8');
  assert.match(main, /towerModel\(landmarkStage\(snap\)\.tower\)/, 'main.js loads the stage model');
  assert.doesNotMatch(main, /'telecom_tower/, 'and no tower model by name');
});

test('a crane stands by the tower in stages 1 and 2, none once complete', () => {
  for (const stage of [1, 2, 3]) {
    const { kit, slots } = recording(), root = new THREE.Group();
    telecomTower(kit, root, 0, 0.4, 0, stage);
    const roles = slots.get(towerModel(stage));
    if (stage < 3) {
      assert.match(roles.concrete.name, /^concrete:/);
      const shader = { fragmentShader: '#include <emissivemap_fragment>' };
      roles.concrete.onBeforeCompile(shader);
      assert.match(shader.fragmentShader, /pow\(1.0 - saturate.*3.0\) \* 0.35/);
      for (const slot of ['interior', 'amber', 'white', 'cyan']) assert.equal(roles[slot], roles.rim);
      assert.match(roles.rim.name, /^steel:/);
      assert.equal(roles.legLight, undefined);
      assert.equal(roles.gateLight, undefined);
    } else {
      assert.equal(roles.concrete.name, roles.graphite.name);
      assert.equal(roles.gateLight.name, 'relayRim');
    }
    assert.equal(Boolean(root.getObjectByName('relayRing')), stage === 3);
    let cranes = 0;
    root.traverse((o) => { if (o.name === 'crane') cranes++; });
    assert.equal(cranes, stage < 3 ? 1 : 0, `stage ${stage}`);
  }
});
