// The East Gate (gateway.js, built by desert.js highways) on the v4 seed 7 fixture, on the expressway's deck: one
// checkpoint with all its parts, standing outside the city's edge on the deck; no part inside any of the expressway's
// lanes' envelope (its 3.25 m width, from the deck up to ENVELOPE) where a car can be; the lane paint lying on the
// deck from the city's edge to the horizon (021 round 2: it started at the gate, the stretch nearer the city was
// bare); a parapet along both edges of the deck the whole way; the same build twice. (Before 021 there was one at each
// of the three at-grade arrivals.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { duneHeight, highways, REACH } from '../../web/src/desert.js';
import { HALF, LANE } from '../../web/src/gateway.js';
import { city, fixture, kitModel } from './harness.mjs';

const ENVELOPE = 3.2; // m over the deck: a car is under 1.6 m; the gantry's signs hang 3.45 m up (ix_gantry)
const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
// The real interchange gantry, read as the harness reads the detail kit.
const path = 'web/assets/models/ix_gantry/ix_gantry.gltf', loader = new THREE.LoadingManager();
loader.setURLModifier((url) => (url.endsWith('.bin') ? `data:application/octet-stream;base64,${readFileSync(url).toString('base64')}` : url));
const gantry = (await new Promise((ok, fail) => new GLTFLoader(loader).parse(readFileSync(path, 'utf8'), 'web/assets/models/ix_gantry/', ok, fail))).scene;
const detail = kitModel(() => new THREE.Group());
const model = (name, roles) => {
  if (name !== 'ix_gantry') return detail(name, roles);
  const g = gantry.clone();
  g.traverse((o) => o.isMesh && (o.material = roles[o.material.name] ?? assert.fail(`ix_gantry: no material for ${o.material.name}`)));
  return g;
};
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : (...a) => tag([String(k), ...a].join(':'))) });

const snap = fixture('sim-v4-seed7-t4032.json.gz');
const { layout, roads } = city(snap);
const EDGE = layout.hi;
const build = () => {
  const root = new THREE.Group(), frames = [highways(kit, root, EDGE, duneHeight(EDGE))];
  root.updateMatrixWorld(true);
  return { root, frames };
};
const { root, frames } = build();
const isPaint = (m) => /^glow:.*:0\.35(:far)?$/.test(m.material.name); // the roads' paint out of town (gateway.js gateMats)
const isPool = (m) => m.material.type === 'MeshBasicMaterial';
// Across and along an arrival's axis: [lateral, outward distance from the centre].
const frame = (A, v) => (A.axis === 'z' ? [v.x, A.sign * v.z] : [v.z, A.sign * v.x]);

test('gateways: the East Gate, a full checkpoint on the expressway outside the city', () => {
  assert.ok(layout.expressway, 'v4 seed 7 has the expressway');
  assert.deepEqual(frames.map((A) => A.id), ['x+']);
  for (const A of frames) {
    const count = {};
    A.group.traverse((o) => o.userData.gate && (count[o.userData.gate] = (count[o.userData.gate] ?? 0) + 1));
    // Four booths (the median's, one on each inbound booth island, the outbound shoulder's), the outbound side's two raised
    // arms (the inbound ones move: life.js draws them).
    assert.deepEqual({ gantry: count.gantry, canopy: count.canopy, booth: count.booth, barrier: count.barrier, lamp: count.lamp, island: count.island },
      { gantry: 1, canopy: 1, booth: 4, barrier: 2, lamp: 4, island: 2 }, A.id);
    assert.ok(count.bollard >= 16, `${A.id}: ${count.bollard} bollards`); // along the median and the outbound shoulder
    const box = new THREE.Box3().setFromObject(A.group), lo = frame(A, box.min), hi = frame(A, box.max);
    const out = Math.min(lo[1], hi[1]), across = Math.max(Math.abs(lo[0]), Math.abs(hi[0]));
    assert.ok(out > EDGE, `${A.id}: everything past the city's edge (${out.toFixed(1)} > ${EDGE}), off the sim's grid`);
    assert.ok(across <= HALF + 1e-6, `${A.id}: everything on the deck (${across.toFixed(2)} m from the centre line)`);
  }
});

test('gateways: no part inside an expressway lane where a car drives', () => {
  const lanes = roads.links.filter((L) => L.out && Math.abs(L.c) < 1);
  let checked = 0, nearest = Infinity, lowest = Infinity;
  for (const A of frames) {
    const mine = lanes.filter((L) => L.axis === A.axis && Math.sign(L.from + L.to) === A.sign);
    assert.ok(mine.length >= 4, `${A.id}: the expressway's lanes (${mine.length})`);
    A.group.traverse((m) => {
      if (!m.isMesh || isPaint(m) || isPool(m)) return; // flat on the deck
      // Triangle by triangle: one Blender mesh holds parts far apart (the gantry's two legs).
      const P = m.geometry.attributes.position, I = m.geometry.index, n = I ? I.count : P.count, v = new THREE.Vector3();
      for (let t = 0; t < n; t += 3) {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, u0 = Infinity, u1 = -Infinity;
        for (let k = 0; k < 3; k++) {
          v.fromBufferAttribute(P, I ? I.getX(t + k) : t + k).applyMatrix4(m.matrixWorld);
          const [x] = frame(A, v), u = A.axis === 'x' ? v.x : v.z; // across; along the road (where the lanes change, at the checkpoint)
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, v.y - A.y);
          u0 = Math.min(u0, u);
          u1 = Math.max(u1, u);
        }
        for (const L of mine) {
          if (u1 < Math.min(L.from, L.to) || u0 > Math.max(L.from, L.to)) continue; // not along this lane's stretch
          checked++;
          const gap = Math.max(x0 - (L.at + LANE), L.at - LANE - x1); // L.at: the lane's line across the causeway
          if (gap < 0 && y0 < ENVELOPE) assert.fail(`${A.id}: ${m.parent.userData.gate ?? m.material.name} in the lane at ${L.at} (${x0.toFixed(2)}..${x1.toFixed(2)}, from ${y0.toFixed(2)} m up)`);
          if (gap < 0) lowest = Math.min(lowest, y0);
          else if (y0 < ENVELOPE) nearest = Math.min(nearest, gap);
        }
      }
    });
  }
  assert.ok(checked > 1000);
  console.log(`gateways: nearest part beside a lane ${nearest.toFixed(2)} m, lowest part over one ${lowest.toFixed(2)} m above the deck`);
});

test('gateways: the lane paint lies on the deck', () => {
  let n = 0, first = Infinity, last = 0;
  root.traverse((m) => {
    if (!m.isMesh || !isPaint(m)) return;
    n++;
    const v = new THREE.Vector3(), P = m.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
      const A = frames.find((F) => (F.axis === 'z' ? Math.abs(v.x) <= HALF && F.sign * v.z >= EDGE - 1e-6 : Math.abs(v.z) <= HALF && F.sign * v.x >= EDGE - 1e-6));
      assert.ok(A, `deck paint at ${v.x.toFixed(1)}, ${v.z.toFixed(1)} on the deck`);
      const [, out] = frame(A, v);
      assert.ok(v.y > A.y - 1e-6 && v.y < A.y + 0.04, `deck paint ${(v.y - A.y).toFixed(3)} m over the deck`);
      assert.ok(out >= EDGE - 1e-6 && out <= REACH, `deck paint within the deck (${out.toFixed(1)})`);
      [first, last] = [Math.min(first, out), Math.max(last, out)];
    }
  });
  assert.ok(n > 100, `${n} paint pieces`);
  assert.ok(first < EDGE + 5 && last > REACH - 15, `paint from the city's edge to the deck's end (${first.toFixed(1)} to ${last.toFixed(1)})`);
});

test('gateways: a parapet along both edges of the deck, from the city to its end', () => {
  const rails = [];
  root.traverse((m) => m.isMesh && m.material.name.endsWith(':parapet') && rails.push(m));
  assert.equal(rails.length, 1, 'one parapet mesh (both edges)');
  const v = new THREE.Vector3(), P = rails[0].geometry.attributes.position, reach = { '1': [Infinity, 0], '-1': [Infinity, 0] };
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(rails[0].matrixWorld);
    const side = Math.sign(v.z);
    assert.ok(Math.abs(v.z) > HALF - 0.6 && Math.abs(v.z) <= HALF + 0.02, `on the deck's edge (${v.z.toFixed(2)})`);
    reach[side] = [Math.min(reach[side][0], v.x), Math.max(reach[side][1], v.x)];
  }
  for (const [side, [a, b]] of Object.entries(reach)) assert.ok(a <= EDGE + 0.01 && b >= REACH - 0.01, `side ${side}: ${a.toFixed(1)} to ${b.toFixed(1)}`);
});

test('gateways: the same build twice', () => {
  const sig = (r) => {
    const out = [];
    r.traverse((m) => m.isMesh && out.push(`${m.material.name}|${m.geometry.attributes.position.count}|${m.matrixWorld.elements.map((e) => e.toFixed(4)).join(',')}`));
    return out;
  };
  assert.deepEqual(sig(build().root), sig(root));
});
