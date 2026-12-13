// The landmark heights the simulation's clearance rule uses (sim/rules.py TOWER_FLOORS and HQ_FLOORS, ADR-0015) are
// the renderer's: each model's top in metres, from its glTF bounds where the renderer places it, over the renderer's
// floor height F, to the nearest floor. Python never reads the models, so this test keeps the two in step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { readGlb } from './harness.mjs';
import { F } from '../../web/src/world.js';
import { HQ } from '../../web/src/headquarters.js';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const rule = (name) => Number(read('sim/rules.py').match(new RegExp(`^${name} = (\\d+)`, 'm'))[1]);

// The highest point of a model, in its own frame: every mesh's bounds through its node transforms (the .glb as the page reads it).
const scenes = Object.fromEntries(await Promise.all(['telecom_tower', 'hq_roof_l', 'hq_roof_r'].map(async (n) => [n, (await readGlb(`web/assets/models/${n}/${n}.glb`)).scene])));
const top = (name) => new THREE.Box3().setFromObject(scenes[name]).max.y;

test('the floor height is the one the landmark floors were converted with', () => {
  assert.equal(F, 3.5);
});

test("TOWER_FLOORS is the telecom tower's top, where streets.js stands it", () => {
  const base = Number(read('web/src/streets.js').match(/telecomTower\(kit, root, c, ([\d.]+), c[,)]/)[1]);
  assert.equal(Math.round((base + top('telecom_tower')) / F), rule('TOWER_FLOORS'));
});

test("HQ_FLOORS is the headquarters' roof, on top of its stack", () => {
  const foot = HQ.stack.find(([kind]) => kind === 'roof')[1];
  const roof = foot + Math.max(top('hq_roof_l'), top('hq_roof_r'));
  assert.equal(Math.round(roof / F), rule('HQ_FLOORS'));
});
