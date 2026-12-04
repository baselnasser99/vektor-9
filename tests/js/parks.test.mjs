// Parks drawn per connected set of park tiles (parks.js parkPlan), on frozen fixtures: every park tile in exactly
// one park; the lawn covering each tile edge to edge and nothing else; paths, lamps, trees, squares and the pond on
// the park's own tiles, paths reaching its street edges; crossings only on the corridors between its pieces; the
// same plan on every run; the empty lots (the frontier's pocket parks, tiles.js) left out of it; and its visitors on
// lit squares and by lit ponds, within PARK_VISIT's caps (people.js visitorPlan), none with ?crowd=off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityPlan } from '../../web/src/city.js';
import { parkPlan } from '../../web/src/parks.js';
import { PARK_VISIT, visitorPlan } from '../../web/src/people.js';
import { BLOCK, HALF, HUB, TILE } from '../../web/src/world.js';
import { fixture } from './harness.mjs';

const CASES = [['v4 seed 7', fixture('sim-v4-seed7-t4032.json.gz')], ['v3 seed 3', fixture('sim-v3-seed3-t288.json.gz')]];
const h = TILE / 2, E = 1e-6;

for (const [name, snap] of CASES) {
  const { layout, hq } = cityPlan(snap), { n, pos, tileAt } = layout, plan = parkPlan(snap, layout, hq?.tiles);
  const tileOf = (x, z) => tileAt(z) * n + tileAt(x);
  const on = (set, x, z) => set.has(tileOf(x, z)) && Math.abs(x - pos(tileAt(x))) <= h + E && Math.abs(z - pos(tileAt(z))) <= h + E;

  test(`${name}: every park tile in exactly one park`, () => {
    const plaza = (i) => Math.abs((i % n) + 0.5 - n / 2) < HUB && Math.abs(Math.floor(i / n) + 0.5 - n / 2) < HUB;
    const expected = snap.tiles.flatMap((t, i) => (t.k === 'park' && !plaza(i) && !hq?.tiles.has(i) ? [i] : []));
    const seen = plan.areas.flatMap((a) => a.tiles);
    assert.deepEqual([...seen].sort((a, b) => a - b), expected);
    assert.equal(new Set(seen).size, seen.length);
    assert.ok(plan.areas.length > 0);
  });

  test(`${name}: the lawn covers each tile edge to edge, and only park tiles`, () => {
    for (const a of plan.areas) {
      const set = new Set(a.tiles);
      for (const i of a.tiles) { // the tile's whole square lies in one rectangle: no gap at any shared edge
        const [x, z] = [pos(i % n), pos(Math.floor(i / n))];
        assert.ok(a.ground.some(([x0, z0, x1, z1]) => x0 <= x - h + E && x1 >= x + h - E && z0 <= z - h + E && z1 >= z + h - E), `tile ${i} not covered`);
      }
      for (const [x0, z0, x1, z1] of a.ground) for (let x = x0 + 1; x < x1; x += 2) for (let z = z0 + 1; z < z1; z += 2) assert.ok(on(set, x, z), `lawn off the park at ${x}, ${z}`);
    }
  });

  test(`${name}: paths, lamps, trees, squares and pond stay on the park; paths reach its street edges`, () => {
    for (const a of plan.areas) {
      const set = new Set(a.tiles);
      for (const [p, q] of a.paths) for (let k = 0; k <= 20; k++) {
        const x = p[0] + ((q[0] - p[0]) * k) / 20, z = p[1] + ((q[1] - p[1]) * k) / 20;
        assert.ok(on(set, x, z), `path off the park at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
      for (const [x, z] of [...a.lamps, ...a.trees, ...a.squares, ...a.visitors, ...(a.pond ? [a.pond] : [])]) assert.ok(on(set, x, z), `off the park at ${x}, ${z}`);
      // An end on a tile's edge at a block's edge: there the sidewalk begins.
      const edge = ([x, z]) => {
        const c = tileAt(x), r = tileAt(z), dx = Math.abs(x - pos(c)), dz = Math.abs(z - pos(r));
        const atBlock = (v, t, d) => Math.abs(d - h) < E && Math.floor((t + Math.sign(v - pos(t))) / HALF) !== Math.floor(t / HALF);
        return atBlock(x, c, dx) || atBlock(z, r, dz);
      };
      assert.ok(a.paths.some(([p, q]) => edge(p) || edge(q)), `park ${a.number}: no path reaches a street`);
    }
  });

  test(`${name}: crossings only on the corridors between a park's pieces`, () => {
    for (const a of plan.areas) for (const { axis, c, v, R } of a.crossings) {
      const l = layout.cross.find((m) => Math.abs(m.c - c) < E);
      assert.ok(l, 'a crossing off every corridor');
      const [x, z] = axis === 'x' ? [v, c] : [c, v];
      assert.ok(!on(new Set(snap.tiles.keys()), x, z), `crossing on a tile at ${x}, ${z}`); // in the corridor, not on a lot
      assert.ok(R <= l.w / 2);
      const near = a.tiles.filter((i) => Math.abs((axis === 'x' ? pos(Math.floor(i / n)) : pos(i % n)) - c) < l.w / 2 + TILE);
      assert.ok(near.length >= 2, 'a crossing away from its park');
    }
  });

  test(`${name}: the same plan every run, and no empty lot in it`, () => {
    assert.deepEqual(parkPlan(snap, cityPlan(snap).layout, hq?.tiles), plan);
    for (const a of plan.areas) for (const i of a.tiles) assert.equal(snap.tiles[i].k, 'park');
  });

  test(`${name}: visitors on lit squares and by lit ponds, within the park caps; none with crowd off`, () => {
    const groups = plan.areas.flatMap((a) => a.visitors.map(([x, z, count, , tile]) => {
      assert.equal(tile, tileOf(x, z));
      assert.ok(snap.tiles[tile].on, `visitors on a dark tile at ${x}, ${z}`);
      assert.ok(count >= 2 && count <= 5);
      assert.ok(a.squares.some(([sx, sz]) => Math.max(Math.abs(x - sx), Math.abs(z - sz)) < 3) || (a.pond && Math.hypot(x - a.pond[0], z - a.pond[1]) < 7), `visitors away from a square or pond at ${x}, ${z}`);
      return { sector: Math.floor(tileAt(z) / BLOCK) * (n / BLOCK) + Math.floor(tileAt(x) / BLOCK), tile, x, z, count };
    }));
    assert.ok(groups.length > 0);
    const out = visitorPlan(groups, null, PARK_VISIT), bySector = new Map();
    for (const g of out) bySector.set(g.sector, (bySector.get(g.sector) ?? 0) + g.count);
    assert.ok(Math.max(...bySector.values()) <= PARK_VISIT.sector && out.reduce((s, g) => s + g.count, 0) <= PARK_VISIT.city);
    assert.deepEqual(visitorPlan(groups, 'off', PARK_VISIT), []);
  });
}
