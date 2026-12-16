// The city extent in the renderer (ADR-0021, schema 7): on the v4 seed 7 fixture with a constructed `extent`,
// - the open-street rule: a corridor is open along a block span if a block beside it there is open;
// - no lamp, lit crossing, parked car or car lane on closed land, and no car there over a minute of traffic;
// - walkers: every corner left in the walking network, and every route between them, is on open land; at genesis
//   there is none (walkers use only sector corners, and the four inside the start are the roundabout's);
// - an extent with every block open builds the same streets, lanes and walking network as none;
// - drawn: nothing of the city over a closed block; the interchange, rail, headquarters and causeways only with their
//   blocks; the one road in (021): the expressway's deck on +x only with the interchange, no other causeway; the
//   desert never above -0.12 m under the open city, its ground sound.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildCity, cityPlan } from '../../web/src/city.js';
import { buildDesert } from '../../web/src/desert.js';
import { gate } from '../../web/src/landform.js';
import { openGround } from '../../web/src/streets.js';
import { palette } from '../../web/src/palette.js';
import { city, fixture, kitModel, on } from './harness.mjs';

const base = fixture('sim-v4-seed7-t4032.json.gz');
const NB = base.size / 4; // blocks a side
const withOpen = (open) => ({ ...base, extent: Array.from({ length: NB * NB }, (_, i) => (open(i % NB, Math.floor(i / NB)) ? 0 : -1)) });

const plaza = (a, b) => a >= 5 && a <= 6 && b >= 5 && b <= 6; // the 2 x 2 round the plaza, open from genesis (ADR-0021)
const CASES = {
  genesis: plaza,
  ragged: (a, b) => plaza(a, b) || (b === 5 && a <= 6) || (a === 6 && b >= 3 && b <= 9) || (a === 7 && b === 8), // out to the west ring road, an arm south
  most: (a, b) => !(a >= 8 && b >= 8), // all but a 4 x 4 corner
};

// Whether (x, z) is on open land: inside an open block or one of the corridors bounding it.
const openLand = (layout) => (x, z) => {
  const { cross } = layout, span = (v) => cross.flatMap((l, a) => (a < NB && cross[a + 1].c + cross[a + 1].w / 2 >= v && l.c - l.w / 2 <= v ? [a] : []));
  return span(x).some((a) => span(z).some((b) => layout.openBlock(a, b)));
};
const inTown = (layout, x, z) => Math.max(Math.abs(x), Math.abs(z)) <= layout.hi;

test('the open-street rule on a constructed extent: one open block', () => {
  const { layout } = city(withOpen((a, b) => a === 3 && b === 4));
  const { cross } = layout, mid = (a) => (cross[a].c + cross[a + 1].c) / 2;
  assert.ok(layout.reached(cross[3], 'z', mid(4)) && layout.reached(cross[4], 'z', mid(4)), 'its west and east streets, beside it');
  assert.ok(layout.reached(cross[4], 'x', mid(3)) && layout.reached(cross[5], 'x', mid(3)), 'its north and south streets');
  assert.ok(!layout.reached(cross[3], 'z', mid(5)) && !layout.reached(cross[5], 'z', mid(4)), 'past it, and one corridor over');
  assert.ok(layout.reached(cross[4], 'x', cross[3].c), 'inside the crossing at its corner');
  assert.equal(layout.kindAt(cross[2], 'z', mid(4)), null, 'kindAt: nothing on closed land');
  assert.notEqual(layout.kindOf(cross[2], 'z', mid(4)), null, 'kindOf: the street that will come');
});

for (const [name, open] of Object.entries(CASES)) {
  const { layout, streets, roads, net, run } = city(withOpen(open)), ok = openLand(layout);

  test(`${name}: lamps, lit crossings, parked cars and lanes only on open land`, () => {
    assert.ok(streets.lamps.length > 0, 'some lamps');
    for (const [x, z] of streets.lamps) assert.ok(ok(x, z), `lamp at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    for (const N of roads.nodes) if (N.type === 'signal') assert.ok(ok(N.x, N.z), `signal at ${N.key}`);
    for (const { x, z } of streets.roads.bays) assert.ok(ok(x, z), `ring-road bay at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    assert.ok(roads.links.length > 0, 'some lanes');
    for (const L of roads.links) if (!L.gate) for (const p of L.edge?.pts ?? []) if (inTown(layout, p[0], p[2])) assert.ok(ok(p[0], p[2]), `lane along ${L.axis} at ${L.at}`); // the gate road crosses closed land (021)
  });

  test(`${name}: no car on closed land over a minute of traffic`, () => {
    const edges = roads.links.flatMap((L) => [L.edge, ...(L.moves ?? []).map((mv) => mv.edge)]);
    let cars = 0;
    run(60, () => {
      for (const E of edges) for (const c of E.cars) {
        const [x, z] = on(E, c.d);
        cars++;
        if (inTown(layout, x, z) && !(E.link ?? E.from)?.gate && !E.next?.link?.gate) assert.ok(ok(x, z), `car at ${x.toFixed(1)}, ${z.toFixed(1)}`); // but on the gate road (021)
      }
    });
    assert.ok(cars > 0, 'cars drove');
  });

  test(`${name}: walkers' corners and routes only on open land, all of them connected`, () => {
    const kept = [...Array(net.N).keys()].filter((id) => !net.removed.has(id));
    if (name === 'genesis') return assert.equal(kept.length, 0, 'no corners yet');
    assert.ok(kept.length >= 4, 'some corners');
    const p = { lane: 2.4, jit: 0, back: 0, speed: 1.3 };
    for (const a of kept) {
      assert.ok(ok(...net.node(a, 2.4)), `corner ${a}`);
      for (const e of net.adj[a]) for (const q of e.path(p)) assert.ok(ok(q[0], q[1]), `a step from corner ${a} to ${e.to}`);
      for (const b of kept) assert.ok(net.dist[a * net.N + b] < Infinity, `${a} reaches ${b}`);
    }
    for (let id = 0; id < net.N; id++) if (net.removed.has(id)) assert.equal(net.adj[id].length, 0, `nothing leaves left-out corner ${id}`);
  });
}

test('every block open builds what no extent builds', () => {
  const none = city(base), all = city(withOpen(() => true));
  assert.equal(all.roads.links.length, none.roads.links.length);
  assert.equal(all.roads.nodes.length, none.roads.nodes.length);
  assert.deepEqual(all.streets.lamps, none.streets.lamps);
  assert.deepEqual(all.streets.roads.bays, none.streets.roads.bays);
  assert.deepEqual([...all.net.dist], [...none.net.dist]);
});

// Round 2: what is drawn. The whole city as buildCity merges it and the desert, through a kit whose materials carry
// their names (as mesh_geometry.test.mjs), on the genesis extent (interchange, rail and headquarters closed) and on
// the one with all but a corner open (all three open).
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
const points = function* (root) { // every vertex in the world, with its mesh
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  for (const m of meshes(root)) {
    const p = m.geometry.attributes.position, inst = m.isInstancedMesh ? m.count : 1, im = new THREE.Matrix4();
    for (let k = 0; k < inst; k++) {
      if (m.isInstancedMesh) m.getMatrixAt(k, im);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        if (m.isInstancedMesh) v.applyMatrix4(im);
        yield [v.applyMatrix4(m.matrixWorld), m];
      }
    }
  }
};
const meshes = (root) => {
  const out = [];
  root.traverse((o) => o.isMesh && out.push(o));
  return out;
};

for (const [name, open, drawn] of [['genesis', CASES.genesis, false], ['most', CASES.most, true]]) {
  const snap = withOpen(open);
  const built = quiet(() => buildCity(kit, snap)), { layout } = cityPlan(snap);
  layout.gateRoad = built.gateRoad; // as main.js hands it over
  const desert = buildDesert(kit, built.edge, built.lines, () => {}, layout);
  const { cross } = layout, WARP = 10; // the market quarter's warp moves points up to some 9.5 m
  const inClosedBlock = (x, z) => cross.slice(0, -1).some((l, a) => x > l.c + l.w / 2 + WARP && x < cross[a + 1].c - cross[a + 1].w / 2 - WARP
    && cross.slice(0, -1).some((m, b) => z > m.c + m.w / 2 + WARP && z < cross[b + 1].c - cross[b + 1].w / 2 - WARP && !layout.openBlock(a, b)));

  test(`${name}: nothing of the city over a closed block`, () => {
    let seen = 0;
    for (const [p, m] of points(built.city)) {
      seen++;
      if (inClosedBlock(p.x, p.z)) assert.fail(`${m.material.name} at ${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)}`);
    }
    assert.ok(seen > 0);
  });

  test(`${name}: the interchange, the rail and the headquarters ${drawn ? 'stand' : 'do not stand'} with their blocks`, () => {
    assert.equal(layout.planned, true, 'this fixture plans an interchange');
    assert.equal(layout.expressway, drawn, 'the interchange');
    assert.equal(!!built.rail, drawn, 'the trains');
    assert.equal(!!built.hq, drawn, 'the headquarters');
    const ix = built.roads.links.filter((L) => L.ramp || L.start?.key.startsWith('ix|') || L.end?.key.startsWith('ix|'));
    assert.equal(ix.length > 0, drawn, 'the expressway and ramp lanes');
  });

  test(`${name}: one road in: the bridge's deck on +x at every stage, no causeway anywhere else`, () => {
    const decks = { 'z+': 0, 'z-': 0, 'x+': 0, 'x-': 0 }, edge = built.edge;
    for (const [p, m] of points(desert)) { // the old causeways stood 6 m up, the expressway's deck stands 7.8 m up
      if ([palette.charcoal, palette.nightSand].some((c) => m.material.name === `concrete:${c}`)) continue; // not the boulders (a big one stands 6 m)
      const [major, minor, ax] = Math.abs(p.x) > Math.abs(p.z) ? [p.x, p.z, 'x'] : [p.z, p.x, 'z'];
      // short of the East Gate, whose canopy stands about as high
      // the deck's height (7.2 to 8.4 m, its parapet to 9.6), over the lamps' heads (under 7 m)
      if (Math.abs(minor) < 14 && Math.abs(major) > edge + 80 && Math.abs(major) < gate(edge) - 15 && p.y > 7.1 && p.y < 9.7) decks[`${ax}${major > 0 ? '+' : '-'}`]++;
    }
    for (const [id, count] of Object.entries(decks)) assert.equal(count > 0, id === 'x+', `deck ${id}`);
  });

  test(`${name}: the desert never rises into the open city, and its ground is sound`, () => {
    const ground = meshes(desert).filter((m) => m.material.vertexColors && !m.material.name.endsWith(':parapet'));
    assert.ok(ground.length > 0);
    const { cells } = openGround(layout), n = new THREE.Vector3();
    for (const m of ground) {
      const p = m.geometry.attributes.position, nm = m.geometry.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
        assert.ok(Number.isFinite(x + y + z) && Math.abs(n.fromBufferAttribute(nm, i).length() - 1) < 0.01, `vertex ${i}`); // normals in bytes (merge.js)
        if (cells.some(([x0, x1, z0, z1]) => x >= x0 - 1e-6 && x <= x1 + 1e-6 && z >= z0 - 1e-6 && z <= z1 + 1e-6)) assert.ok(y <= -0.12 + 1e-6, `ground at ${x}, ${y}, ${z} under the asphalt`);
      }
    }
  });
}
