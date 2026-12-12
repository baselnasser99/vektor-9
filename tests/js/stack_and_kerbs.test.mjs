// Panelled plant stacks and shells, sidewalk paving, kerb stones and drains (exchange item 033): the cladding's UVs are
// in metres (round and up), so its 1.6 m by 2.4 m panels keep their size on every stack and shell; paving and kerb
// stones are only on the raised sidewalks and kerbs; drain grates and manholes lie on the road along car streets,
// clear of every crossing, ramp and the bridge, and never under paving. The plant's lights in a blackout are
// plant.test.mjs's; the new parts' geometry is checked in mesh_geometry.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { clad, powerPlant } from '../../web/src/plant.js';
import { buildStreets } from '../../web/src/streets.js';
import { onRamp } from '../../web/src/interchange.js';
import { cyl, rng } from '../../web/src/geometry.js';
import { palette } from '../../web/src/palette.js';
import { city, fixture, kitModel } from './harness.mjs';

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
const empty = () => { // an empty Blender model whose named parts appear when asked for (the tower on the plaza)
  const g = new THREE.Group(), find = g.getObjectByName.bind(g);
  g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
  return g;
};
const model = kitModel(empty);
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a[0]}`)) });

// The UV span round the ring of vertices at height y (u at the seam's two ends: 0 and the full way round).
const span = (geo, y) => {
  const p = geo.attributes.position, uv = geo.attributes.uv, us = [];
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - y) < 1e-4 && Math.hypot(p.getX(i), p.getZ(i)) > 1e-3) us.push(uv.getX(i));
  return Math.max(...us) - Math.min(...us);
};

test('clad: a tapered stack\'s UVs run 2 pi r round at each end and its height up', () => {
  const [r, h] = [0.9, 32], g = clad(cyl(r * 0.7, r, h, 20));
  assert.ok(Math.abs(span(g, -h / 2) - 2 * Math.PI * r) < 1e-3, `bottom ${span(g, -h / 2)}`);
  assert.ok(Math.abs(span(g, h / 2) - 2 * Math.PI * r * 0.7) < 1e-3, `top ${span(g, h / 2)}`);
  const v = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < v.count; i++) assert.equal(v.getY(i), p.getY(i));
});

test('every layout: stacks and shells in the cladding, their UVs in metres', () => {
  const clad = `cladding:${palette.weatheredTitanium}`, seen = new Set();
  for (let s = 0; seen.size < 3 && s < 200; s++) {
    const g = powerPlant(kit, rng(s), true), { layout } = g.userData;
    if (seen.has(layout)) continue;
    seen.add(layout);
    let round = 0;
    g.traverse((m) => {
      if (!m.isMesh || m.material.name !== clad || m.parent.name === 'detail') return;
      const geo = m.geometry, p = geo.attributes.position;
      geo.computeBoundingBox();
      const { min, max } = geo.boundingBox, R = Math.max(-min.x, max.x, -min.z, max.z);
      if (max.y - min.y < 5 || R < 0.5) return; // the gantry's posts and beam
      round++;
      let r0 = 0; // the radius at the lowest ring
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - min.y) < 1e-4) r0 = Math.max(r0, Math.hypot(p.getX(i), p.getZ(i)));
      assert.ok(Math.abs(span(geo, min.y) - 2 * Math.PI * r0) < 0.01, `${layout}: ${span(geo, min.y)} round, 2 pi r is ${2 * Math.PI * r0}`);
    });
    assert.ok(round >= 2, `${layout}: ${round} clad stacks and shells`);
  }
  assert.equal(seen.size, 3);
});

for (const name of ['sim-v3-seed7-t288.json.gz', 'sim-v4-seed7-t4032.json.gz']) {
  const { layout } = city(fixture(name)), root = new THREE.Group();
  buildStreets(kit, layout, root);
  root.updateMatrixWorld(true);
  const box = (m) => new THREE.Box3().setFromObject(m);
  const named = (re) => root.children.filter((m) => m.isMesh && re.test(m.material.name));

  test(`${name}: paving only on raised sidewalks, kerb stones only as kerbs`, () => {
    const paving = named(/^paving:/), kerbs = named(/^kerb:/);
    assert.ok(paving.length > 50 && kerbs.length > 50, `${paving.length} paving, ${kerbs.length} kerbs`);
    const top = (m) => box(m).max.y;
    // sidewalks top out at 0.18 m, the tower's island at 0.4 m; kerbs at 0.22 m, the median's at 0.245 m
    const off = (ys) => (y) => ys.every((t) => Math.abs(y - t) > 0.005);
    assert.deepEqual(paving.map(top).filter(off([0.18, 0.4])).slice(0, 5), []);
    assert.deepEqual(kerbs.map(top).filter(off([0.22, 0.245])).slice(0, 5), []);
    assert.deepEqual([...new Set(named(/^concrete:/).filter((m) => [palette.slate, palette.roseGrey].some((c) => m.material.name === `concrete:${c}`)).map((m) => m.material.name))], [],
      'sidewalks and kerbs still in plain concrete');
  });

  test(`${name}: drains and manholes on the road, clear of crossings, ramps and the bridge, never under paving`, () => {
    const drains = root.children.filter((m) => m.userData.drain), { cross, lo, hi } = layout;
    assert.ok(drains.filter((m) => m.userData.drain === 'grate').length > 40 && drains.some((m) => m.userData.drain === 'manhole'), `${drains.length} drains`);
    const over = [...named(/^(paving|kerb):/)], ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), wrong = [];
    for (const m of drains) {
      const { x, y, z } = m.position, at = `${m.userData.drain} at ${x.toFixed(1)}, ${z.toFixed(1)}`;
      if (x < lo || x > hi || z < lo || z > hi) wrong.push(`${at}: outside the city (the bridge)`);
      if (cross.some((a) => Math.abs(x - a.c) < a.w / 2) && cross.some((b) => Math.abs(z - b.c) < b.w / 2)) wrong.push(`${at}: in a crossing`);
      if (layout.expressway && onRamp(layout, x, z)) wrong.push(`${at}: where a ramp comes down`);
      if (y > 0.1) wrong.push(`${at}: ${y} above the road`);
      ray.set(new THREE.Vector3(x, 5, z), down);
      const hit = ray.intersectObjects(over, false)[0];
      if (hit && hit.point.y > y) wrong.push(`${at}: under ${hit.object.material.name}`);
    }
    assert.deepEqual(wrong.slice(0, 8), []);
  });
}
