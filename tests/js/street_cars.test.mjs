// The street cars from the vehicle kit (tools/blender/vehicles.py, web/assets/models/kit-vehicles; vehicles.js, life.js
// traffic): every model on the old car's 1.9 x 4.4 m footprint and within budget, the kit small, the cars typed and
// painted from their colour draw and a hash (a taxi is sodium, 1 moving car in 6; private paints from
// existing palette entries; nothing painted cream), and the fleet packed: every car, moving
// and parked, drawn exactly once, near or far by its distance from the camera. That traffic itself is unchanged is
// the trips, left-turn and ring tests' (the same draws in the same order).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { buildCity } from '../../web/src/city.js';
import { traffic } from '../../web/src/life.js';
import { palette } from '../../web/src/palette.js';
import { EYE, KIT_VEHICLES, NEAR, MIX, PAINTS, STREET, carPaint, paint, streetType } from '../../web/src/vehicles.js';
import { CAR_COLORS } from '../../web/src/world.js';
import { KIT_SCENES, fixture, kitModel } from './harness.mjs';

const mats = new Map();
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
const empty = () => {
  const g = new THREE.Group(), find = g.getObjectByName.bind(g);
  g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
  return g;
};
const model = kitModel(empty);
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a[0]}`)) });
const quiet = (f) => {
  const info = console.info;
  console.info = () => {};
  try { return f(); } finally { console.info = info; }
};
const triangles = (scene) => {
  let n = 0;
  scene.traverse((o) => { if (o.isMesh) n += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
  return n;
};

test('every street car, near and far, fits the old car\'s 1.9 x 4.4 m footprint; near at most 600 triangles, far 80', () => {
  const names = STREET.flatMap((n) => [n, `${n}_far`]).map((n) => `kit-vehicles/${n}`);
  assert.ok(names.every((n) => KIT_VEHICLES.includes(n)));
  for (const name of names) {
    const scene = KIT_SCENES[name], box = new THREE.Box3().setFromObject(scene), size = box.getSize(new THREE.Vector3());
    assert.ok(size.x <= 1.9 + 1e-3 && size.z <= 4.4 + 1e-3, `${name}: ${size.x.toFixed(3)} x ${size.z.toFixed(3)} m`);
    const slots = new Set();
    scene.traverse((o) => { if (o.isMesh) slots.add(o.material.name); });
    for (const slot of slots) assert.ok(['body', 'glass', 'trim', 'tyre', 'head', 'tail', 'sign'].includes(slot), slot);
    for (const slot of ['body', 'glass', 'tyre', 'head', 'tail']) assert.ok(slots.has(slot), name);
    assert.equal(slots.has('sign'), name.startsWith('kit-vehicles/taxi'));
    assert.ok(box.min.y >= -1e-3 && box.min.y <= 1e-3, `${name} wheel contact`);
    assert.ok(triangles(scene) <= (name.endsWith('_far') ? 80 : 600), `${name}: ${triangles(scene)} triangles`);
  }
});

test('wide roads allow freight and crossovers, narrow roads and parking do not', () => {
  assert.ok(STREET.length <= 6);
  const wide = new Set();
  for (let k = -512; k <= 512; k++) {
    const narrow = streetType(palette.charcoal, k);
    assert.ok(narrow === 'private' || narrow === 'compact', narrow);
    wide.add(streetType(palette.charcoal, k, true));
  }
  assert.ok(wide.has('van') && wide.has('crossover'));
});

test('the street cars stay small: at most 150 KB of the vehicle kit', () => {
  const dir = join('web', 'assets', 'models', 'kit-vehicles');
  const bytes = readdirSync(dir).filter((f) => STREET.includes(f.replace(/(_far)?\.glb$/, ''))).reduce((s, f) => s + statSync(join(dir, f)).size, 0);
  assert.ok(bytes > 50_000, `${bytes} B: the street files were found`);
  assert.ok(bytes <= 150_000, `${bytes} B`);
});

const PALETTE = new Set(Object.values(palette));
test('a car is a taxi only if painted sodium, and only a sodium draw can be; every paint an existing palette entry, never cream; every type is reachable', () => {
  assert.equal(paint(palette.cream), palette.slate);
  for (const c of [palette.charcoal, palette.slate, palette.sodium, palette.gunmetal]) assert.equal(paint(c), c);
  for (const set of [1, 2]) for (const c of PAINTS[set]) assert.ok(c !== palette.sodium && c !== palette.cream && PALETTE.has(c));
  const seen = new Set();
  for (const N of [3, 6, 8]) for (const set of [0, 1, 2]) for (let k = 0; k < 400; k++) for (const drawn of [...CAR_COLORS, palette.sodium]) {
    const color = carPaint(drawn, k, N, set), t = streetType(color, k, k % 2 === 0);
    assert.ok(PALETTE.has(color) && color !== palette.cream, `${color.toString(16)}`);
    assert.equal(t === 'taxi', color === palette.sodium);
    if (drawn !== palette.sodium) assert.notEqual(color, palette.sodium);
    if (set === 0 && drawn !== palette.sodium) assert.equal(color, paint(drawn)); // set 0: the drawn colour, as today
    if (set > 0 && color !== palette.sodium) assert.ok(PAINTS[set].includes(color));
    if (N === 3 && drawn === palette.sodium) assert.equal(color, palette.sodium); // 3 in 3 kept: today's share
    seen.add(t);
  }
  assert.deepEqual([...seen].sort(), [...STREET].sort());
});

test('the chosen mix: one taxi in 6, private paints from set 2, air density 0.75', () => {
  assert.deepEqual({ ...MIX }, { taxi: 6, paint: 2, air: 0.75 });
});

test('on the fixture, one moving car in N is a taxi (within 0.03), parked taxis follow 3 / N, and the lighter paints stay near 1 car in 8', () => {
  const snap = fixture('sim-v4-seed7-t4032.json.gz'), built = quiet(() => buildCity(kit, snap));
  const g = quiet(() => traffic(kit, built.roads, () => {}, built.warp, built.hub, built.parked)), { cars, parked } = g.userData.fleet;
  assert.ok(cars.length > 300 && parked.length > 300, `${cars.length} moving, ${parked.length} parked`);
  assert.ok(cars.every((c) => c.color === carPaint(c.drawn, c.id)) && parked.every((p) => p.color === carPaint(p.drawn, p.key)), 'the defaults are used');
  const taxis = (list, N, key) => list.filter((v) => carPaint(v.drawn, v[key], N) === palette.sodium).length / list.length;
  const parked3 = taxis(parked, 3, 'key');
  for (const N of [3, 6, 8]) {
    const share = taxis(cars, N, 'id');
    assert.ok(Math.abs(share - 1 / N) <= 0.03, `taxi ${N}: ${share.toFixed(3)} moving`);
    assert.ok(Math.abs(taxis(parked, N, 'key') - (parked3 * 3) / N) <= 0.03, `taxi ${N}: parked`);
  }
  const light = PAINTS[2].slice(PAINTS[1].length), lit = cars.filter((c) => light.includes(carPaint(c.drawn, c.id, 6, 2))).length / cars.length;
  assert.ok(lit > 0 && lit <= 1 / 8 + 0.03, `${lit.toFixed(3)} lighter`);
  for (const c of cars) assert.ok(!light.includes(carPaint(c.drawn, c.id, 6, 1)));
});

test('the fleet draws every car once, moving and parked, near within NEAR m of the camera and far beyond; no body is cream', () => {
  const snap = fixture('sim-v4-seed7-t4032.json.gz'), built = quiet(() => buildCity(kit, snap)), frames = [];
  EYE.set(0, 1e5, 0); // far from everything
  const g = quiet(() => traffic(kit, built.roads, (f) => frames.push(f), built.warp, built.hub, built.parked));
  const meshes = g.children.filter((o) => o.name?.startsWith('vehicle:'));
  assert.equal(meshes.length, STREET.length * 2);
  assert.equal(new Set(meshes.map((m) => m.material)).size, 1);
  const step = () => { for (const f of frames) f(0.1, 0, 0.1); };
  step();
  const drawn = () => meshes.reduce((s, m) => s + m.count, 0);
  const cars = meshes.filter((m) => !m.name.endsWith('_far')).reduce((s, m) => s + m.instanceMatrix.count, 0);
  assert.equal(drawn(), cars, 'every car in exactly one of near and far');
  const dark = meshes.reduce((n, m) => n + m.geometry.attributes.aLit.array.subarray(0, m.count).filter((v) => v === 0).length, 0);
  assert.ok(dark >= built.parked.length, 'parked cars have their lights off');
  assert.ok(cars > built.parked.length && built.parked.length > 0);
  assert.equal(meshes.filter((m) => !m.name.endsWith('_far')).reduce((s, m) => s + m.count, 0), 0, 'all far from 100 km up');
  // The camera down among them: the near meshes fill, and the total stays the same.
  const at = new THREE.Vector3(), p = new THREE.Vector3();
  const first = new THREE.Matrix4();
  meshes.find((m) => m.name.endsWith('_far') && m.count).getMatrixAt(0, first);
  first.decompose(p, new THREE.Quaternion(), new THREE.Vector3());
  EYE.copy(at.copy(p).add(new THREE.Vector3(0, 20, 0)));
  step();
  step();
  assert.equal(drawn(), cars);
  const near = meshes.filter((m) => !m.name.endsWith('_far')).reduce((s, m) => s + m.count, 0);
  assert.ok(near > 0 && near < cars, `${near} near of ${cars}`);
  const cream = new THREE.Color(palette.cream), c = new THREE.Color();
  for (const m of meshes) for (let i = 0; i < m.count; i++) {
    m.getColorAt(i, c);
    assert.ok(c.r !== cream.r || c.g !== cream.g || c.b !== cream.b, `${m.name} #${i} painted cream`);
  }
  assert.ok(NEAR > 0);
});
