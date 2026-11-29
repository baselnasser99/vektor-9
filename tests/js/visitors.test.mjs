// Visitors at the food-truck lots and night markets (people.js visitorPlan; ADR-0012, amendment 2026-11-28) on the
// frozen fixtures: groups come only from truck and market lots, every one of them lit (by the grid or its generator),
// at most VISIT_LOT a lot; the plan keeps within VISIT's sector and city caps, takes every lot's first group before any
// lot's second, is the same on every run, and is empty with ?crowd=off. Where they stand is checked with the lots
// (lot_dressing.test.mjs: clear of every corridor and a metre past each kerb).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityPlan } from '../../web/src/city.js';
import { rng } from '../../web/src/geometry.js';
import { VISIT, visitorPlan } from '../../web/src/people.js';
import { VISIT_LOT, emptyLot, lotPlan, lotSeed } from '../../web/src/tiles.js';
import { BLOCK } from '../../web/src/world.js';
import { fixture, kitModel } from './harness.mjs';

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name })).get(name);
const model = kitModel(() => new THREE.Group());
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : (...a) => tag([String(k), ...a].join(':'))) });

for (const file of ['sim-v4-seed7-t4032.json.gz', 'sim-v3-seed3-t288.json.gz']) describe(`visitors (${file})`, () => {
  const snap = fixture(file), { layout, hq } = cityPlan(snap), { n, pos } = layout, S = n / BLOCK, plan = lotPlan(snap, layout, hq);
  const groups = [], lit = new Map(); // as buildCity gathers them: city order, positions in the world
  for (const [i, lot] of plan) {
    const col = i % n, row = Math.floor(i / n), g = emptyLot(kit, lot, rng(lotSeed(col, row, snap.seed) ^ 1), snap.tiles[i].on);
    let glows = false;
    g.traverse((m) => (glows ||= m.isMesh && (m.material.type === 'MeshBasicMaterial' || /^(glow|sign):/.test(m.material.name))));
    lit.set(i, glows);
    for (const [x, z, count] of g.userData.visitors ?? []) groups.push({ sector: Math.floor(row / BLOCK) * S + Math.floor(col / BLOCK), tile: i, x: pos(col) + x, z: pos(row) + z, count });
  }

  test('groups only at lit truck lots and markets, at most VISIT_LOT a lot, 2 to 5 people each', () => {
    const per = new Map();
    for (const g of groups) {
      assert.ok(['trucks', 'market'].includes(plan.get(g.tile).kind), `${g.tile}: visitors at a ${plan.get(g.tile).kind}`);
      assert.ok(lit.get(g.tile), `${g.tile}: visitors at a dark lot`);
      assert.ok(g.count >= 2 && g.count <= 5, `${g.tile}: a group of ${g.count}`);
      per.set(g.tile, (per.get(g.tile) ?? 0) + 1);
    }
    assert.ok(Math.max(0, ...per.values()) <= VISIT_LOT);
    for (const [i, lot] of plan) if (['trucks', 'market'].includes(lot.kind)) assert.ok(lit.get(i), `${i}: a dark ${lot.kind}`);
  });

  test('the plan keeps the sector and city caps, takes first groups first, and is the same on every run', () => {
    const out = visitorPlan(groups), bySector = new Map();
    for (const g of out) bySector.set(g.sector, (bySector.get(g.sector) ?? 0) + g.count);
    assert.ok(Math.max(0, ...bySector.values()) <= VISIT.sector, JSON.stringify([...bySector]));
    assert.ok(out.reduce((a, g) => a + g.count, 0) <= VISIT.city);
    assert.deepEqual(visitorPlan(groups), out);
    const firsts = new Set(groups.filter((g, k) => groups.findIndex((o) => o.tile === g.tile) === k)); // each lot's first group
    const lots = new Set(out.map((g) => g.tile));
    for (const g of firsts) if (!out.includes(g)) for (const o of out) assert.ok(firsts.has(o) || !lots.has(g.tile), `${g.tile}'s first group left out for a later one`);
    if (groups.length) assert.ok(out.length > 0);
  });

  test('none with ?crowd=off', () => assert.deepEqual(visitorPlan(groups, 'off'), []));
});
