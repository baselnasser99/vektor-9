// Empty lots' dressing (tiles.js lotPlan and emptyLot; ADR-0012, amendment 2026-11-28) on the frozen fixtures: the
// masterplan's roles and the lot plan are the same on every run; the frontier gets the mix and the rest park cars,
// the lots the parking cap frees becoming pocket parks; no more than PARKING_RUN parking lots join edge to edge;
// courts, food trucks, markets, billboards and yards only on lots with a street to face, yards only near industry;
// vacant ground at most a tenth of the frontier; neighbouring parks laid out differently; every prop of an open lot
// INSET m inside its tile and its ground on the tile, reaching the edge only where it joins the next open lot with no
// street between; nothing on a corridor (sidewalks included) or within a
// metre of a kerb, people standing included (visitors only at trucks and markets, at most VISIT_LOT a lot); in a
// blackout only trucks and markets lit, each by its own generator. Parking keeps origin/main's plaza and placement.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityPlan } from '../../web/src/city.js';
import { rng } from '../../web/src/geometry.js';
import { kerbOf } from '../../web/src/streets.js';
import { INSET, LOTS, PARKING_RUN, VISIT_LOT, emptyLot, lotPlan, lotSeed } from '../../web/src/tiles.js';
import { palette } from '../../web/src/palette.js';
import { BLOCK, TILE } from '../../web/src/world.js';
import { fixture, kitModel } from './harness.mjs';

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name })).get(name);
const model = kitModel(() => new THREE.Group());
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : (...a) => tag([String(k), ...a].join(':'))) });

// An open lot as buildCity makes it: drawn from its place, square on its tile (city.js).
const build = (snap, n, i, lot, lit = snap.tiles[i].on) => emptyLot(kit, lot, rng(lotSeed(i % n, Math.floor(i / n), snap.seed) ^ 1), lit);
const FEATURES = ['market', 'billboard', 'yard', 'court', 'trucks']; // each needs a street
const LIT = [...FEATURES, 'park'], GEN = ['trucks', 'market']; // GEN: lit off the grid by their own generator

const CASES = [['v4 seed 7', 'sim-v4-seed7-t4032.json.gz', [4, 5, 30]], ['v3 seed 3', 'sim-v3-seed3-t288.json.gz', null]];
for (const [name, file, frontier] of CASES) describe(`lot dressing (${name})`, () => {
  const snap = fixture(file), { layout, hq } = cityPlan(snap), { n, pos } = layout, S = n / BLOCK;
  const plan = lotPlan(snap, layout, hq), roleOf = (i) => layout.plan.roles[Math.floor(Math.floor(i / n) / BLOCK) * S + Math.floor((i % n) / BLOCK)];
  // Every open lot, plus a yard drawn on the first street-facing lot (no frontier lot of these seeds is near industry).
  const open = [...plan].filter(([, l]) => l.kind !== 'parking'), street = open.find(([, l]) => l.front);
  const drawn = [...open, [street[0], { ...street[1], kind: 'yard' }]];

  test('roles and the plan are the same on every run, and follow the role table', () => {
    const again = cityPlan(snap);
    assert.deepEqual(again.layout.plan.roles, layout.plan.roles);
    assert.deepEqual([...lotPlan(snap, again.layout, again.hq)], [...plan]);
    if (frontier) assert.deepEqual(layout.plan.roles.flatMap((r, s) => (r === 'frontier' ? [s] : [])), frontier);
    const kinds = {};
    for (const [i, { kind }] of plan) {
      const mix = LOTS[roleOf(i)], rows = mix ? Object.values(mix).flatMap((r) => (Array.isArray(r) ? r.map(([k]) => k) : [])) : [];
      assert.ok(['parking', 'park', ...rows].includes(kind), `${i}: ${kind} in a ${roleOf(i)} sector`);
      if (mix) kinds[kind] = (kinds[kind] ?? 0) + 1;
    }
    if (frontier) assert.deepEqual(Object.keys(kinds).sort(), ['billboard', 'court', 'market', 'park', 'parking', 'trucks', 'vacant'], JSON.stringify(kinds));
    const all = Object.values(kinds).reduce((a, b) => a + b, 0);
    for (const [i, l] of plan) for (const [dc, dr] of [[1, 0], [0, 1]]) { // neighbouring parks never share a layout
      const o = plan.get(i + dr * n + dc);
      if (l.kind === 'park' && o?.kind === 'park' && (i % n) + dc < n) assert.notEqual(o.layout, l.layout, `${i}: parks alike`);
    }
    assert.ok((kinds.vacant ?? 0) <= 0.1 * all, `vacant ${kinds.vacant} of ${all}`);
    assert.equal(plan.size, snap.tiles.filter((t, i) => t.k === 'lot' && !hq?.tiles.has(i)).length);
  });

  test('activity keeps to the streets: courts, trucks, markets, billboards and yards face one; yards only near industry', () => {
    const near = (i) => snap.tiles.some((t, j) => ['works', 'rail'].includes(t.k) && Math.max(Math.abs((j % n) - (i % n)), Math.abs(Math.floor(j / n) - Math.floor(i / n))) <= 2);
    for (const [i, { kind, front }] of plan) {
      if (FEATURES.includes(kind)) assert.ok(front, `${i}: a ${kind} with no street`);
      if (kind === 'yard') assert.ok(near(i), `${i}: a yard far from industry`);
    }
  });

  test('a billboard shows its lit face to its street', () => {
    const normal = new THREE.Vector3(), q = new THREE.Quaternion();
    for (const [i, lot] of plan) {
      if (lot.kind !== 'billboard') continue;
      const g = build(snap, n, i, lot, true), faces = [];
      g.updateMatrixWorld(true);
      g.traverse((m) => m.isMesh && m.material.name.startsWith('corp:') && faces.push(m));
      assert.equal(faces.length, 2, `${i}: two faces`);
      const street = faces.find((m) => normal.set(0, 0, 1).applyQuaternion(m.getWorldQuaternion(q)).dot({ x: lot.front[0], y: 0, z: lot.front[1] }) > 0.99);
      assert.ok(street, `${i}: no face looks at its street`);
      const p = street.getWorldPosition(new THREE.Vector3()); // and it stands in front of the frame, toward the street
      assert.ok(p.x * lot.front[0] + p.z * lot.front[1] > 3.6, `${i}: the street face is behind its frame`);
    }
  });

  test(`no more than ${PARKING_RUN} parking lots edge to edge`, () => {
    const seen = new Set(), parking = (i) => plan.get(i)?.kind === 'parking';
    for (const [i] of plan) {
      if (!parking(i) || seen.has(i)) continue;
      const group = [i];
      seen.add(i);
      for (let k = 0; k < group.length; k++) {
        const j = group[k], [c, r] = [j % n, Math.floor(j / n)];
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const m = (r + dr) * n + c + dc;
          if (c + dc >= 0 && c + dc < n && r + dr >= 0 && r + dr < n && parking(m) && !seen.has(m)) seen.add(m), group.push(m);
        }
      }
      assert.ok(group.length <= PARKING_RUN, `parking group of ${group.length} at ${i}`);
    }
  });

  test(`open lots: props ${INSET} m inside the tile, ground joined only to abutting open lots, nothing on a corridor or by a kerb`, () => {
    const h = TILE / 2 - INSET + 1e-6, T = TILE / 2 + 1e-6, bad = [], box = new THREE.Box3();
    const clear = (i, what, x0, x1, z0, z1) => {
      for (const l of layout.cross) { // the whole corridor (sidewalks too) and a metre past each kerb stay clear
        const [a, b] = [l.c - Math.max(l.w / 2, kerbOf(l) + 1), l.c + Math.max(l.w / 2, kerbOf(l) + 1)];
        if ((x1 > a && x0 < b) || (z1 > a && z0 < b)) bad.push(`${i} ${what} on corridor ${l.c}`);
      }
    };
    for (const [i, lot] of drawn) {
      const g = build(snap, n, i, lot), cx = pos(i % n), cz = pos(Math.floor(i / n));
      lot.joins.forEach((j, s) => { // a joined side abuts the next tile: no corridor between
        const [dx, dz] = [[-1, 0], [1, 0], [0, -1], [0, 1]][s];
        if (j && Math.abs(pos(i % n + dx) - cx) + Math.abs(pos(Math.floor(i / n) + dz) - cz) !== TILE) bad.push(`${i} joined across a street`);
      });
      g.updateMatrixWorld(true);
      g.traverse((m) => {
        if (!m.isMesh) return;
        box.setFromObject(m);
        const lim = m.name === 'ground' ? [lot.joins[0] ? T : h, lot.joins[1] ? T : h, lot.joins[2] ? T : h, lot.joins[3] ? T : h] : [h, h, h, h];
        if (box.min.x < -lim[0] || box.max.x > lim[1] || box.min.z < -lim[2] || box.max.z > lim[3]) bad.push(`${i} ${lot.kind} ${m.name || m.material.name}`);
        clear(i, `${lot.kind} ${m.material.name}`, cx + box.min.x, cx + box.max.x, cz + box.min.z, cz + box.max.z);
      });
      const groups = [...(g.userData.standing ?? []), ...(g.userData.visitors ?? [])];
      if ((g.userData.visitors ?? []).length > VISIT_LOT || (g.userData.visitors?.length && !GEN.includes(lot.kind))) bad.push(`${i} visitors on a ${lot.kind}`);
      for (const [x, z, count] of groups) { // a group stands within about a metre of its spot (people.js courtGroup)
        const r = 0.8 + count * 0.07;
        if (Math.abs(x) + r > h || Math.abs(z) + r > h) bad.push(`${i} people off the pitch`);
        clear(i, 'people', cx + x - r, cx + x + r, cz + z - r, cz + z + r);
      }
    }
    assert.deepEqual([...new Set(bad)].slice(0, 10), []);
  });

  test('off the grid only trucks and markets light up, on their own generator; on the grid every lit use does', () => {
    const lights = (on) => {
      const out = new Map();
      for (const [i, lot] of drawn) build(snap, n, i, lot, on).traverse((m) => {
        if (m.isMesh && (m.material.type === 'MeshBasicMaterial' || /^(glow|sign|corp):/.test(m.material.name))) out.set(lot.kind, [...(out.get(lot.kind) ?? []), i]);
        if (m.name === 'generator') out.set('generator', [...(out.get('generator') ?? []), i]);
      });
      return out;
    };
    const on = lights(true), off = lights(false);
    for (const kind of LIT) assert.ok(on.has(kind), `${kind} lights up on the grid`);
    assert.ok(!on.has('generator'), 'a generator on a powered lot');
    assert.deepEqual([...off.keys()].filter((k) => k !== 'generator').sort(), GEN.filter((k) => drawn.some(([, l]) => l.kind === k)).sort());
    for (const [i, lot] of drawn) if (GEN.includes(lot.kind)) { // every one lit, and with a generator
      assert.ok(off.get(lot.kind).includes(i), `${i}: a dark ${lot.kind} off the grid`);
      assert.ok(off.get('generator').includes(i), `${i}: a ${lot.kind} lit with no generator`);
    }
  });

  test('food trucks: two to four, each a cab with windows, a lit hatch over a counter and a lit name on the roof', () => {
    for (const [i, lot] of plan) {
      if (lot.kind !== 'trucks') continue;
      const trucks = [];
      build(snap, n, i, lot).traverse((m) => m.name === 'truck' && trucks.push(m));
      assert.ok(trucks.length >= 2 && trucks.length <= 4, `${i}: ${trucks.length} trucks`);
      for (const t of trucks) {
        const mats = [];
        t.traverse((m) => m.isMesh && mats.push(m.material.name));
        assert.ok(mats.some((m) => m.startsWith('sign:')), `${i}: a truck with no name`);
        assert.ok(mats.filter((m) => m.startsWith(`steel:${palette.graphite}:`)).length >= 3, `${i}: a truck with no windows`);
        assert.ok(mats.filter((m) => m.startsWith(`steel:${palette.armorWhite}:`) || m.startsWith(`steel:${palette.deepRed}:`)).length >= 2, `${i}: a truck with no counter`);
      }
    }
  });
});
