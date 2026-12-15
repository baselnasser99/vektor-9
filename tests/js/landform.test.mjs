// The land round the city (landform.js, exchange item 021, map A) and its one road in:
// - the landform is the same on every run, flat over the city's square, water on -x and -z, a cliff on +x and +z,
//   mesas and dry channels in the badlands, never down to the water there;
// - nothing of the old arrivals is left: no lane leaves town but on +x, and the desert's road surface beyond the
//   city's edge is all in the +x corridor (no causeway, no dirt track);
// - one road in, the bridge, at every stage: outside the map square no road surface but its deck; inside, the young
//   link (down its ramp, two lanes each way, at grade to the boulevard's last open crossing, its lanes joined there
//   and its surface starting where the open city's asphalt ends) only until the interchange carries cars, which is
//   exactly when the interchange is drawn; exactly one checkpoint, the East Gate on the bridge;
// - every lane out of town joined in town, every deck of a drawn interchange carrying a lane joined at both ends;
// - over a minute of traffic no car out of town but on the bridge, and every car on the link or the bridge on the
//   surface it drives on (within 5 cm), cars coming in only from the bridge's far end;
// - the roads rough and never metal, a faint sheen only in rain; bay ripples follow the motion preference.
// - the rain's volume is fixed over the map, whatever the camera or its target;
// - out past the rim no field of lit windows: lights only at the handful of outposts (and along the road).
// At every stage of the seed 11 v8 fixture (its extents and plans on the v4 seed 7 fixture's tiles) and on the whole
// city (the v4 fixture, no extent: the interchange open and carrying cars). Frozen fixtures (tests/fixtures).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import '../../web/src/stage.js'; // install the stage shader chunks before the harness creates a mock document
import { buildCity, cityPlan } from '../../web/src/city.js';
import { LINK, OUTPOSTS, REACH, buildDesert, linkRamp } from '../../web/src/desert.js';
import { HALF } from '../../web/src/gateway.js';
import { HIGH, plan } from '../../web/src/interchange.js';
import { RAIN, rain } from '../../web/src/atmosphere.js';
import { ROUGH, asphalt, openGround, wet } from '../../web/src/streets.js';
import { FLOOR, MESAS, SEA, gate as gate1, heightmap, heights } from '../../web/src/landform.js';
import { STREETS } from '../../web/src/world.js';
import { city, fixture, kitModel, on } from './harness.mjs';

const base = fixture('sim-v4-seed7-t4032.json.gz'), stages = fixture('landmark-stages-seed11-v8.json.gz');
const at = (tick) => ({ ...base, ...(({ tick: t, extent, plan }) => ({ tick: t, extent, plan }))(stages.find((s) => s.tick === tick)) });
const EDGE = city(base).layout.hi;
const quiet = (f) => {
  const info = console.info;
  console.info = () => {};
  try { return f(); } finally { console.info = info; }
};
const mats = new Map(), tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
const empty = () => {
  const g = new THREE.Group(), find = g.getObjectByName.bind(g);
  g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
  return g;
};
const model = kitModel(empty), kit = new Proxy({}, { get: (_, k) => (k === 'model' ? model : k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a[0]}`)) });
const ROAD_MAT = 'mat:aerial_asphalt_01'; // the roads' surface: the gate road's and the expressway's deck (the streets' asphalt)

test('the landform: the same twice, flat over the city, a bay on -x and -z, a cliff on +x and +z', () => {
  const a = heightmap(EDGE, 257, 2048), b = heightmap(EDGE, 257, 2048);
  assert.deepEqual(a, b);
  const h = heights(EDGE);
  for (const [x, z] of [[0, 0], [EDGE - 1, EDGE - 1], [-EDGE + 1, 30], [100, -EDGE + 1]]) assert.equal(h(x, z), 0, `${x}, ${z}`);
  for (const [x, z] of [[-1300, 0], [0, -1300], [-1100, -1100]]) assert.ok(h(x, z) < SEA - 3, `water at ${x}, ${z}: ${h(x, z).toFixed(1)}`);
  for (const [x, z] of [[1300, 300], [300, 1300], [1100, 1100]]) assert.ok(h(x, z) > SEA + 1 && h(x, z) < -12, `badlands at ${x}, ${z}: ${h(x, z).toFixed(1)}`);
  for (const [dx, dz] of [[0, 1], [1, 0]]) { // walking out on +z and +x away from the road: a drop of 20 m or more within 40 m
    let fall = 0;
    for (let r = EDGE; r < EDGE + 600; r += 4) fall = Math.max(fall, h((r * dx || 200), (r * dz || 200)) - h((r + 40) * dx || 200, (r + 40) * dz || 200));
    assert.ok(fall > 20, `a cliff on ${dx ? '+x' : '+z'} (${fall.toFixed(1)} m)`);
  }
});

test('the badlands: mesas standing out of them, channels cut into them, never below the water', () => {
  const h = heights(EDGE);
  for (const [x, z, r, top] of MESAS) assert.ok(h(x, z) - h(x + r + 90, z) > top * 0.6, `mesa at ${x}, ${z}: ${(h(x, z) - h(x + r + 90, z)).toFixed(1)} m`);
  let low = Infinity, bed = 0;
  for (let x = EDGE + 500; x < 2800; x += 7) for (let z = EDGE + 500; z < 2800; z += 7) {
    const y = h(x, z);
    low = Math.min(low, y);
    if (y < FLOOR - 0.5) bed++;
  }
  assert.ok(low > SEA + 0.5, `the badlands' lowest point ${low.toFixed(2)} m, over the water (${SEA})`);
  assert.ok(bed > 500, `dry channel beds under the floor (${bed} samples)`);
});

const ROADS = [...stages.map(({ tick }) => [String(tick), at(tick)]), ['none (whole city)', base]];
const TOP = HIGH + 0.6; // the bridge's deck
// The road surfaces' heights under (x, z), from above: the desert's (the bridge, the ramp, the young link).
const surfaces = (desert) => {
  const meshes = [];
  desert.traverse((m) => { if (m.isMesh && m.material.name === ROAD_MAT) meshes.push(m); });
  const ray = new THREE.Raycaster();
  return (x, z) => {
    ray.set(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0));
    return ray.intersectObjects(meshes, false).map((h) => h.point.y);
  };
};
for (const [tick, snap] of ROADS) {
  const built = quiet(() => buildCity(kit, snap)), { layout } = cityPlan(snap);
  layout.gateRoad = built.gateRoad; // as main.js hands it over
  const desert = buildDesert(kit, built.edge, built.lines, () => {}, layout), out = built.roads.links.filter((L) => L.out);
  desert.updateMatrixWorld(true); // the bay stands at sea level (its own transform), for the rays below
  // The young link's lanes at the open city (on from the East Gate's checkpoint, and out to the haze), and whether
  // the interchange carries cars (its lanes come in from the haze). The checkpoint's own lanes: out 'gate'.
  const gate = out.filter((L) => L.gate && L.out !== 'source'), carried = out.some((L) => L.out === 'source' && !L.gate);
  const ramp = built.gateRoad && linkRamp(built.edge, built.gateRoad.from);

  test(`tick ${tick}: one road in, the bridge (${carried ? 'into the interchange' : 'down to the young link'}), and nothing else leaves town`, () => {
    assert.ok(out.length > 0, 'some lanes out of town: never a city without a road in');
    assert.equal(built.expressway, carried, 'the interchange drawn exactly when it carries cars');
    for (const L of out) assert.ok(L.axis === 'x' && Math.abs(L.c) < 1 && (L.out === 'gate' || (L.out === 'sink' ? L.to : L.from) === REACH), `lane out ${L.axis} ${L.c} ${L.out}`);
    for (const L of out.filter((L) => L.out === 'source')) assert.ok(L.dir < 0, "cars come in only from the bridge's far end");
    assert.equal(gate.length, carried ? 0 : 4, 'the young link: two lanes each way, until the interchange carries cars');
    assert.equal(built.gateRoad === undefined, carried, 'gateRoad only with the young link');
    // Outside the map square the only road surface is the bridge's deck; inside it, the young link only until the
    // interchange carries cars (and never beside the deck: the ramp joins the deck's end).
    let beyond = 0, link = 0;
    desert.traverse((m) => {
      if (!m.isMesh || m.material.name !== ROAD_MAT) return;
      const P = m.geometry.attributes.position;
      for (let i = 0; i < P.count; i++) {
        const [x, y, z] = [P.getX(i), P.getY(i), P.getZ(i)];
        if (Math.max(Math.abs(x), Math.abs(z)) < built.edge - 1e-3) { // on the edge: the deck's end
          link++;
          assert.ok(!carried && x >= built.gateRoad.from - 0.06 && Math.abs(z) <= LINK + 1e-3, `young link surface at ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`);
          continue;
        }
        beyond++;
        assert.ok(x > 0 && Math.abs(z) <= HALF + 1e-3 && y > HIGH - 0.61 && y < TOP + 1e-3, `road surface out of town at ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}: not the bridge's deck`);
      }
    });
    assert.ok(beyond > 0, 'the bridge');
    assert.equal(link > 0, !carried, 'the young link inside the map only until the interchange carries cars');
  });

  test(`tick ${tick}: exactly one checkpoint, the East Gate on the bridge`, () => {
    assert.deepEqual(desert.userData.checkpoints, ['east']);
    const ys = surfaces(desert)(gate1(built.edge) + 20, 0);
    assert.ok(ys.some((y) => Math.abs(y - TOP) < 0.01), 'on the deck');
  });

  test(`tick ${tick}: every road out of town connected at both ends in the lane graph`, () => {
    for (const L of out) {
      if (L.out === 'gate') { // the checkpoint's: joined at both ends
        assert.ok(L.start && L.end, `checkpoint lane at ${L.at}: joined at both ends`);
        continue;
      }
      const town = L.out === 'sink' ? L.start : L.end; // its end in town (or the checkpoint's split); the far end is the horizon (REACH)
      assert.ok(town, `lane out (k ${L.k}, ${L.out}) joined in town`);
      if (L.out === 'source') assert.ok(L.moves?.length > 0, `lane in (k ${L.k}) leads on`);
      else assert.ok(built.roads.links.some((I) => (I.moves ?? []).some((mv) => mv.out === L)), `lane out (k ${L.k}) reached`);
    }
    // Inside the map: the interchange's every deck carries a lane (drawn only once it carries cars), every lane on
    // it starting and ending at a node.
    if (carried) {
      const lanes = built.roads.links.filter((L) => L.pts);
      for (const [k, d] of plan(layout).decks.entries()) for (const p of d.pts) {
        const near = lanes.some((L) => L.pts.some((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < 0.5 && Math.abs(q[1] - 0.65 - p[1]) < 0.05));
        assert.ok(near, `deck ${k} at ${p.map((v) => v.toFixed(1))}: no lane`);
      }
      for (const L of lanes) assert.ok(L.start && L.end, 'a ramp lane joined at both ends');
    }
  });

  if (!carried) test(`tick ${tick}: the young link meets the open city at its last open crossing: lanes joined, no desert between`, () => {
    const { roads } = built, R = gate.find((L) => L.out === 'sink').start, { from, stop } = built.gateRoad;
    for (const L of gate) assert.equal(L.out === 'sink' ? L.start : L.end, R, 'every link lane at one node');
    // The node is a crossing of the open city: the boulevard comes in to it, and another street crosses it.
    const city = (L) => !L.out && L.axis === 'x';
    assert.ok(R.ins.some((L) => city(L) && L.dir > 0) && R.outs.some((L) => city(L) && L.dir < 0), "the boulevard's lanes on, at the node");
    assert.ok([...R.ins, ...R.outs].some((L) => L.axis === 'z'), 'a street across it');
    const into = (L, move) => roads.links.some((I) => I.end === R && (I.moves ?? []).some((mv) => mv.out === L && (!move || mv.move === move)));
    for (const L of gate.filter((L) => L.out === 'gate')) assert.ok(L.moves?.length > 0, `link lane in (k ${L.k}) has moves`);
    for (const L of gate.filter((L) => L.out === 'sink')) assert.ok(into(L), `link lane out (k ${L.k}) reached`);
    assert.ok(gate.some((L) => L.out === 'sink' && into(L, 'straight')), 'the boulevard straight on into the link');
    // The open city's asphalt reaches the link's start, across the boulevard's whole carriageway.
    const cells = openGround(layout).cells.filter(([, x1, z0, z1]) => Math.abs(x1 - from) < 0.01 && z0 <= -11.5 && z1 >= 11.5);
    assert.ok(cells.length > 0, `open ground up to x ${from.toFixed(2)}`);
    assert.ok(stop > R.x && stop < R.x + 12, 'the stop line just out of the crossing, across the lanes coming in');
    // Its surface where the ramp's profile says, across the lanes, with nothing standing through it (lamps and paint over it aside).
    const on = surfaces(desert), all = [], ray = new THREE.Raycaster();
    desert.traverse((m) => m.isMesh && all.push(m));
    for (let x = from + 0.5; x < ramp.top; x += 3) for (const z of [0, -4, 4, -8, 8]) {
      const ys = on(x, z);
      assert.ok(ys.some((y) => Math.abs(y - ramp.y(x)) < 0.05), `the link's surface at ${x.toFixed(1)}, ${z}: ${ys.map((y) => y.toFixed(2))} (ramp ${ramp.y(x).toFixed(2)})`);
      ray.set(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0));
      const hits = ray.intersectObjects(all, false), top = hits.find((h) => !/^(glow|steel):/.test(h.object.material.name));
      assert.equal(top?.object.material.name, ROAD_MAT, `on top at ${x.toFixed(1)}, ${z}: ${hits.slice(0, 4).map((h) => `${h.object.name}/${h.object.material.name}@${h.point.y.toFixed(3)}`)}`);
    }
    assert.ok(ramp.top <= built.edge + 1e-9 && ramp.foot >= from - 1e-9, 'the ramp down inside the map, past the open city');
    assert.ok(ramp.grade < 0.143, `the ramp's grade ${(100 * ramp.grade).toFixed(1)} %`);
  });

  test(`tick ${tick}: out past the rim, lights only at the outposts and along the road`, () => {
    const spots = new Set();
    desert.traverse((m) => {
      if (!m.isMesh || !m.material.name.startsWith('glow:')) return;
      const P = m.geometry.attributes.position;
      for (let i = 0; i < P.count; i++) {
        const [x, z] = [P.getX(i), P.getZ(i)];
        if (Math.max(Math.abs(x), Math.abs(z)) < built.edge + 500 || (x > 0 && Math.abs(z) < 40)) continue;
        spots.add(`${Math.round(x / 60)},${Math.round(z / 60)}`);
      }
    });
    assert.ok(spots.size <= 2 * OUTPOSTS.length, `${spots.size} lit spots out past the rim (${OUTPOSTS.length} outposts)`);
  });

  test(`tick ${tick}: over a minute of traffic, cars out of town only on the bridge, every one on the surface it drives on`, () => {
    const { roads, run } = city(snap), edges = roads.links.flatMap((L) => [L.edge, ...(L.moves ?? []).map((mv) => mv.edge)]), under = surfaces(desert);
    const lanes = new Set(roads.links.filter((L) => L.out));
    let cars = 0, outside = 0, checked = 0, step = 0;
    run(60, () => {
      if (step++ % 10) return; // once a second
      for (const E of edges) for (const c of E.cars) {
        const [x, z] = on(E, c.d);
        cars++;
        if (Math.max(Math.abs(x), Math.abs(z)) > EDGE + 1) {
          outside++;
          assert.ok(x > 0 && x <= REACH + 1 && Math.abs(z) < HALF, `car out of town at ${x.toFixed(1)}, ${z.toFixed(1)}`);
        }
        if (!lanes.has(E.link) || x < (built.gateRoad?.from ?? EDGE) + 1) continue; // in town: at grade, or on the interchange (its own tests)
        let i = 1;
        while (i < E.cum.length - 1 && E.cum[i] < c.d) i++;
        const f = (c.d - E.cum[i - 1]) / (E.cum[i] - E.cum[i - 1]), y = E.pts[i - 1][1] + (E.pts[i][1] - E.pts[i - 1][1]) * f - 0.65;
        const ys = under(x, z);
        checked++;
        assert.ok(ys.some((s) => Math.abs(s - y) < 0.05), `car at ${x.toFixed(1)}, ${z.toFixed(1)} on ${y.toFixed(2)}: surfaces ${ys.map((s) => s.toFixed(2))}`);
      }
    });
    assert.ok(cars > 0 && outside > 0 && checked > 0, `cars drove (${cars}), some out of town (${outside}), checked on their road (${checked})`);
  });
}

test('the rain: a fixed volume over the map, whatever the camera or its target', () => {
  const span = 874, drops = rain(1, span, new THREE.Mesh(new THREE.BoxGeometry(10, 200, 10))), u = drops.material.uniforms, w = span + 2 * RAIN.margin;
  assert.ok(!('uFocus' in u), 'no focus');
  assert.equal(u.uSize.value.x, w, 'the map and a margin across');
  const seen = [];
  for (const [x, y, z] of [[1500, 450, 1300], [0, 20, 0], [900, 40, 60]]) {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(x, y, z);
    drops.onBeforeRender(null, null, camera);
    seen.push(JSON.stringify(Object.fromEntries(Object.entries(u).filter(([k]) => k !== 'uNear' && k !== 'uFall').map(([k, v]) => [k, v.value]))));
  }
  assert.equal(new Set(seen).size, 1, 'nothing but the fade distance follows the camera');
  const P = drops.geometry.attributes.position;
  for (let i = 0; i < P.count; i += 97) assert.ok(P.getX(i) >= 0 && P.getX(i) <= w && P.getZ(i) >= 0 && P.getZ(i) <= w);
});

test('materials: the roads rough and not metal, a faint sheen only in rain', () => {
  const made = new Map(), fake = { mat: (name, color, r) => made.get(name) ?? made.set(name, new THREE.MeshStandardMaterial({ metalness: 1, roughness: r })).get(name) };
  // aerial_asphalt_01's roughness channel (arm.webp, green), 5th and 95th percentiles and mean, measured.
  const [p5, p95, mean] = [0.745, 0.804, 0.776], road = asphalt(fake);
  assert.equal(road.metalness, 0, 'no metal');
  assert.ok(road.roughness * p5 >= 0.85 && road.roughness * p95 <= 0.95, `dry: ${(road.roughness * p5).toFixed(2)} to ${(road.roughness * p95).toFixed(2)}`);
  wet(fake, 0.9);
  assert.ok(road.roughness * mean >= 0.65 && road.roughness * mean < 0.9 * ROUGH * mean, `in rain 0.9: ${(road.roughness * mean).toFixed(2)}`);
  wet(fake, 0);
  assert.equal(road.roughness, ROUGH, 'dry again');
});

test('bay uses the shared environment and registers a ripple clock only with motion', () => {
  for (const still of [true, false]) {
    const updates = [];
    const desert = quiet(() => buildDesert(kit, EDGE, [], (fn) => updates.push(fn), cityPlan(base).layout, undefined, null, still));
    const sea = desert.getObjectByName('bay');
    assert.equal(sea.position.y, SEA);
    assert.equal(sea.geometry.index.count, 6);
    const water = sea.material;
    assert.ok(water.isMeshStandardMaterial);
    assert.equal(water.roughness, 0.24);
    assert.equal(water.metalness, 0.28);
    assert.equal(water.envMap, null);
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    water.onBeforeCompile(shader);
    assert.ok(shader.uniforms.shallow.value.isDataTexture);
    assert.match(shader.fragmentShader, /reflectedLight\.indirectSpecular/);
    assert.match(shader.fragmentShader, /sin\(.*tide/);
    assert.match(shader.fragmentShader, /fwidth\(fine\)/);
    assert.doesNotMatch(shader.fragmentShader, /float grain/);
    assert.equal(shader.uniforms.tide.value, 0);
    assert.equal(updates.length, still ? 0 : 1);
    for (const fn of updates) fn(0.016, 3);
    assert.equal(shader.uniforms.tide.value, still ? 0 : 3);
  }
});

test('the second directional light compresses only its own specular term', () => {
  const loop = THREE.ShaderChunk.lights_fragment_begin;
  const chunk = loop.slice(loop.indexOf('getDirectionalLightInfo('), loop.indexOf('#pragma unroll_loop_end', loop.indexOf('getDirectionalLightInfo(')));
  assert.match(chunk, /UNROLLED_LOOP_INDEX == 1[\s\S]*beforeFill = reflectedLight\.directSpecular;[\s\S]*RE_Direct\(/);
  assert.match(chunk, /vec3 fill = reflectedLight\.directSpecular - beforeFill;/);
  assert.match(chunk, /reflectedLight\.directSpecular = beforeFill \+ fill \/ \(1\.0 \+ peak \/ 0\.045\);/);
  assert.doesNotMatch(chunk, /directDiffuse\s*=/);
});
