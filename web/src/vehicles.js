// Vehicles from the vehicle kit (tools/blender/vehicles.py, web/assets/models/kit-vehicles), one design language:
// four street car types (taxi, private, van, compact), all on the 1.9 x 4.4 m footprint, for life.js traffic (moving
// and parked); three flying car types (air taxi, flyer, hauler) for airTraffic below; the HQ's executive car
// (aircars.js) and the airship (atmosphere.js) load their own. fleet draws cars instanced, one material for every
// part (materials.js vehicles), each type in a near and a far mesh holding only the cars it draws. Ambient,
// browser-only (ADR-0002); no new palette entries; steady lights, nothing flashes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { palette } from './palette.js';
import { HALF } from './world.js';

export const STREET = ['taxi', 'private', 'van', 'compact'];
export const AIR = ['air_taxi', 'flyer', 'hauler'];
export const KIT_VEHICLES = [...STREET, ...AIR, 'exec', 'airship'].flatMap((n) => [n, `${n}_far`]).map((n) => `kit-vehicles/${n}`);
// aPart, as materials.js vehicles reads it.
export const SLOT = { body: 0, glass: 1, trim: 2, tyre: 3, head: 4, tail: 5, sign: 6, hover: 7 };
export const NEAR = 140; // metres from the camera within which a street car is drawn in full
export const NEAR_AIR = 220; // and a flying car
// The air loops (airTraffic): the turn's radius, the heights, one car per so many residents and the cap.
export const AIR_LANES = Object.freeze({ turn: 14, low: 70, step: 20, per: 700, cap: 220, shortest: 120 });
// The haulers' company mark (world.js BRANDS: ORVEX, drone freight) on both flanks of the pod, in the model's frame.
export const MARK = Object.freeze({ text: 'ORVEX', w: 1.2, h: 0.24, x: 1.03, y: 1.35, z: -1.77 });
export const EYE = new THREE.Vector3(1e9, 0, 0); // the camera, copied in by main.js each frame (and before the first)

const hash = (a, b = 0) => {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

// A car's paint from its drawn colour: cream reads near white on the satin paint, so a car drawn cream is painted
// slate, the nearest kept tone (the draw itself is unchanged).
export const paint = (color) => (color === palette.cream ? palette.slate : color);

// Owner's preview switches (exchange item 038a): ?taxi=3|6|8 (one moving car in N a taxi), ?paint=0|1|2 (private
// paints: 0 the drawn colour, 1 dark tones, 2 those and a few lighter), ?air=1|0.75|0.6 (air density). The defaults
// are the proposed values. shortcut: read once at load, removed when the owner has chosen the defaults.
const query = new URLSearchParams(globalThis.location?.search ?? '');
const choice = (k, ok, d) => (query.get(k) && ok.includes(Number(query.get(k))) ? Number(query.get(k)) : d); // absent or empty: d
export const SWITCH = Object.freeze({ taxi: choice('taxi', [3, 6, 8], 6), paint: choice('paint', [0, 1, 2], 1), air: choice('air', [1, 0.75, 0.6], 0.75) });
// Private paints, existing palette entries only; set 2 adds the lighter tones to about 1 car in 8, none lighter than
// weatheredTitanium. Set 0 keeps the drawn colour (a demoted taxi takes one of today's other moving colours).
const DARK = [palette.charcoal, palette.gunmetal, palette.graphite, palette.navy, palette.deepRed, palette.facadeTeal];
export const PAINTS = Object.freeze({ 0: [palette.charcoal, palette.slate, palette.gunmetal], 1: DARK, 2: [...DARK, palette.weatheredTitanium, palette.oliveGrey, palette.slate] });
const LIGHT = 1 / 8;
// A street car's colour from its drawn colour and its key k (moving: its id; parked: its position key). A sodium draw
// stays a taxi with probability 3 / taxi (sodium is 2 draws in 6 on the move, so 1 car in `taxi`); every other car
// takes a private paint. Hashes only: no draw is added, so traffic is unchanged.
export function carPaint(drawn, k, taxi = SWITCH.taxi, set = SWITCH.paint) {
  const c = paint(drawn), pick = (list, h) => list[Math.min(list.length - 1, Math.floor(h * list.length))];
  if (c === palette.sodium && hash(k, 5) < 3 / taxi) return c;
  if (set === 0) return c === palette.sodium ? pick(PAINTS[0], hash(k, 7)) : c;
  if (set === 2 && hash(k, 9) < LIGHT) return pick(PAINTS[2].slice(DARK.length), hash(k, 7));
  return pick(DARK, hash(k, 7));
}

// A street car's type: a taxi is a car painted the taxi colour (sodium), so the colour draw (life.js MOVING,
// world.js CAR_COLORS) is unchanged and no draw is added; the others by a hash of the car, vans only where wide.
export function streetType(color, k, wide = false) {
  if (color === palette.sodium) return 'taxi';
  const h = hash(k, 3);
  return wide && h < 0.3 ? 'van' : h < 0.62 ? 'private' : h < 0.9 ? 'compact' : 'van';
}

// One kit model merged into one geometry, aPart from each mesh's slot; y: lifted (the street cars' origin is 0.65 m
// over the road in life.js, the kit's on it).
function merged(kit, name, y = 0) {
  const roles = Object.fromEntries(Object.keys(SLOT).map((slot) => [slot, { slot }]));
  const g = kit.model(`kit-vehicles/${name}`, roles), parts = [];
  g.updateMatrixWorld(true);
  g.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld).translate(0, y, 0);
    geo.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(SLOT[o.material.slot]), 1));
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'aPart'].includes(k)) geo.deleteAttribute(k);
    parts.push(geo.index ? geo.toNonIndexed() : geo);
  });
  return mergeGeometries(parts);
}

// Instanced vehicles of several types, each in a near and a far mesh (one draw each, one material for every part).
// list: [{ type, color }]. put(v, matrix, near, lit) records where a vehicle is and which version it shows; flush()
// packs each mesh with only the vehicles it draws (count), so a hidden copy costs nothing.
export function fleet(kit, types, list, y = 0) {
  const material = kit.vehicles();
  const sets = types.map((type) => {
    const vs = list.filter((v) => v.type === type), n = Math.max(1, vs.length);
    const make = (name) => {
      const geo = merged(kit, name, y);
      geo.setAttribute('aLit', new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1));
      const m = new THREE.InstancedMesh(geo, material, n);
      m.frustumCulled = false; // they move; their bounds would be where they started
      m.name = `vehicle:${name}`;
      m.count = 0;
      return m;
    };
    for (const v of vs) {
      v.tint = new THREE.Color(v.color);
      if (v.type === 'taxi') v.tint.multiplyScalar(1.35); // the satin paint reads the sodium tone as brown: lift it back to yellow
      v.m = null;
    }
    return { vs, near: make(type), far: make(`${type}_far`), dirty: true };
  });
  const byType = new Map(types.map((t, k) => [t, sets[k]]));
  return {
    meshes: sets.flatMap((s) => [s.near, s.far]),
    put(v, matrix, near, lit = true) {
      (v.m ??= new THREE.Matrix4()).copy(matrix);
      v.near = near;
      v.lit = lit;
      byType.get(v.type).dirty = true;
    },
    flush() {
      for (const s of sets) {
        if (!s.dirty) continue;
        s.dirty = false;
        const at = { near: 0, far: 0 };
        for (const v of s.vs) {
          if (!v.m) continue;
          const which = v.near ? 'near' : 'far', m = s[which], i = at[which]++;
          m.setMatrixAt(i, v.m);
          m.setColorAt(i, v.tint);
          m.geometry.attributes.aLit.array[i] = v.lit ? 1 : 0;
        }
        for (const which of ['near', 'far']) {
          const m = s[which];
          m.count = at[which];
          m.instanceMatrix.needsUpdate = m.geometry.attributes.aLit.needsUpdate = true;
          if (m.instanceColor) m.instanceColor.needsUpdate = true;
        }
      }
    },
  };
}
export const isNear = (p, near = NEAR) => p.distanceToSquared(EYE) < near * near;

// Air traffic over the open city: a lane pair over each main street, along its longest unbroken run with open blocks
// on both sides (the extent), 70 to 130 m up; each pair a closed loop, out along one side and back along the other,
// turning on an arc inside the run's ends instead of wrapping over the desert. One car per AIR_LANES.per residents
// up to the cap, mostly air taxis; the cars on a loop keep one speed and their spacing, so they never meet. Reduced
// motion: held still. Returns a group; userData.loops (axis, c, from, to, y, len, v, cars) and userData.at(L, s)
// for the tests.
export function airLoops(layout) {
  const { cross, n } = layout, nb = n / HALF, R = AIR_LANES.turn, loops = [];
  cross.forEach((l, i) => {
    if (!['boulevard', 'avenue', 'street'].includes(l.kind.x) || i === 0 || i === cross.length - 1) return;
    for (const axis of ['x', 'z']) {
      const open = (a) => (axis === 'x' ? layout.openBlock(a, i - 1) && layout.openBlock(a, i) : layout.openBlock(i - 1, a) && layout.openBlock(i, a));
      let best = null;
      for (let a = 0; a < nb; a++) {
        if (!open(a)) continue;
        let b = a;
        while (b + 1 < nb && open(b + 1)) b++;
        if (!best || b - a > best[1] - best[0]) best = [a, b];
        a = b;
      }
      if (!best) continue;
      const from = cross[best[0]].c + R, to = cross[best[1] + 1].c - R;
      if (to - from < AIR_LANES.shortest) continue;
      loops.push({ axis, c: l.c, from, to, y: AIR_LANES.low + AIR_LANES.step * ((i + (axis === 'x' ? 0 : 1)) % 4), len: 2 * (to - from) + 2 * Math.PI * R });
    }
  });
  return loops;
}
// Where along its loop s puts a car: the outward run on the lane's +across side, the far turn, the run back, the near
// turn; [along the axis, across it from the street's centre line, heading turned from +along].
export function loopAt(L, s) {
  const R = AIR_LANES.turn, run = L.to - L.from, half = Math.PI * R;
  s = ((s % L.len) + L.len) % L.len;
  if (s < run) return [L.from + s, R, 0];
  if ((s -= run) < half) { const a = s / R; return [L.to + R * Math.sin(a), R * Math.cos(a), a]; }
  if ((s -= half) < run) return [L.to - s, -R, Math.PI];
  const a = (s - run) / R;
  return [L.from - R * Math.sin(a), -R * Math.cos(a), Math.PI + a];
}
// One air car per AIR_LANES.per / s residents, at most round(AIR_LANES.cap * s); s the ?air= switch.
export const airCount = (snap, loops, s = SWITCH.air) => (loops.length ? Math.min(Math.round(AIR_LANES.cap * s), Math.round(snap.tiles.reduce((n, t) => n + (t.p ?? 0), 0) / (AIR_LANES.per / s))) : 0);

export function airTraffic(kit, snap, layout, onFrame, still) {
  const loops = airLoops(layout), count = airCount(snap, loops), cars = [];
  loops.forEach((L, k) => { L.v = 20 + 10 * hash(k, 7); L.cars = []; });
  for (let k = 0; k < count; k++) {
    const L = loops[k % loops.length], h = hash(k, 11);
    const v = { L, type: h < 0.6 ? 'air_taxi' : h < 0.85 ? 'flyer' : 'hauler', y: (hash(k, 13) - 0.5) * 6 };
    // air taxis dark with their lit sodium sign; the rest charcoal, gunmetal or deep navy
    v.color = v.type === 'air_taxi' ? palette.charcoal : [palette.charcoal, palette.gunmetal, palette.deepNavy][Math.floor(hash(k, 17) * 3)];
    L.cars.push(v);
    cars.push(v);
  }
  for (const L of loops) L.cars.forEach((v, j) => { v.s = ((j + hash(j, 19) * 0.3) / L.cars.length) * L.len; });
  const markGeo = mergeGeometries([-1, 1].map((s) => new THREE.PlaneGeometry(MARK.w, MARK.h).rotateY((s * Math.PI) / 2).translate(s * MARK.x, MARK.y, MARK.z)));
  const marks = new THREE.InstancedMesh(markGeo, kit.sign(MARK.text, palette.coldWhite), Math.max(1, cars.filter((v) => v.type === 'hauler').length));
  marks.frustumCulled = false;
  marks.count = 0;
  marks.name = 'vehicle:mark';
  const f = fleet(kit, AIR, cars), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const place = () => {
    let n = 0;
    for (const v of cars) {
      const [u, w, turn] = loopAt(v.L, v.s), L = v.L;
      p.set(L.axis === 'x' ? u : L.c + w, L.y + v.y, L.axis === 'x' ? L.c + w : u);
      q.setFromAxisAngle(up, L.axis === 'x' ? Math.PI / 2 + turn : -turn); // the model's +z along the way it goes
      m.compose(p, q, one);
      const near = isNear(p, NEAR_AIR);
      f.put(v, m, near);
      if (near && v.type === 'hauler') marks.setMatrixAt(n++, m);
    }
    marks.count = n;
    marks.instanceMatrix.needsUpdate = true;
    f.flush();
  };
  place();
  if (!still) onFrame((dt) => {
    for (const L of loops) for (const v of L.cars) v.s += L.v * dt;
    place();
  });
  const g = new THREE.Group();
  g.add(...f.meshes, marks);
  g.userData.loops = loops;
  return g;
}
