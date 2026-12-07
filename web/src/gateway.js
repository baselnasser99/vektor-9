// City gateways: a checkpoint on each at-grade highway arrival (desert.js highways), on the causeway's level deck
// just past the top of its ramp from the ring road, and the causeway's lane paint from the foot of the ramp out.
// Decoration only (ADR-0002): cars pass at speed (nothing here is in the road graph), every part stands clear of the
// lanes, and nothing is random, so every load and seed builds the same. The +x arrival off the expressway has none.
// Each checkpoint is built in its own frame: local z runs outward from the ramp's top (z = 0) along the causeway,
// local x across it with the inbound lanes on +x (traffic keeps right), y up from the deck's top.
// Draw calls: everything reuses the desert's own materials but the paint, the two gantry messages, the barrier
// white and red, and the lamp pools (6 in all; the desert is merged per material, desert.js).
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, cyl, part, slab } from './geometry.js';
import { streetLamp } from './parts.js';
import { lampPool } from './streets.js';
import { STREETS } from './world.js';

export const PAINT = 700; // metres of paint along the deck past the ramp's top; fogged out from view 14 well before
export const HALF = 15; // the deck's half-width (desert.js WIDE / 2)
export const LANE = 1.625; // a lane's half-width (3.25 m lanes, world.js)
const { lanes, edge: EDGE, median: MEDIAN } = STREETS.boulevard; // the causeways carry the boulevard's lanes
const INNER = MEDIAN / 2 + 0.35; // the median's lines, as on the boulevard (streets.js road)
const DIVIDERS = lanes.slice(1).map((l, k) => (l + lanes[k]) / 2); // 5.0 and 8.25
// Inbound and outbound faces of the gantry (invented names).
export const MESSAGES = { in: ['VEKTOR-9', 'CITY LIMIT'], out: ['OUTLANDS', 'NO SERVICES'] };
export const CANOPY = { z0: 18, z1: 30, under: 5.8 }; // over the booths, on columns in the median and on the shoulders
export const GANTRY = 40, BOOTH = 24, BARRIER = 28, LAMPS = [12, 36];

// The frame of each at-grade arrival: its axis and side, where the deck starts (the ramp's top), its height, and the
// rotation that turns local +z outward.
export function arrivals(edge, ramp, deck, expressway) {
  return [['z', 1], ['z', -1], ['x', 1], ['x', -1]]
    .filter(([ax, sign]) => !(expressway && ax === 'x' && sign > 0))
    .map(([axis, sign]) => ({ id: `${axis}${sign > 0 ? '+' : '-'}`, axis, sign, start: edge + ramp, y: deck, turn: axis === 'z' ? (sign > 0 ? 0 : Math.PI) : (sign > 0 ? Math.PI / 2 : -Math.PI / 2) }));
}

// Lane paint along local z from a to b in frame g (y: the surface's top): edge lines, the median's two lines and
// dashed dividers, 3 m every 10 m, in the city's paint (streets.js road).
export function lanePaint(g, paint, a, b, y) {
  const len = b - a, mid = (a + b) / 2;
  for (const s of [-1, 1]) {
    for (const x of [EDGE, INNER]) part(g, slab(0.15, 0.02, len), paint, s * x, y + 0.01, mid);
    for (const x of DIVIDERS) for (let z = a + 3.5; z + 3 < b; z += 10) part(g, box(0.15, 0.02, 3, 0), paint, s * x, y + 0.01, z + 1.5);
  }
}

// One checkpoint in frame g (see above). m: the materials.
function checkpoint(kit, g, m) {
  // Gantry over the carriageway, the interchange's Blender gantry squeezed onto the deck (legs at +-14.5 m): the
  // inbound face (+z, its `panel` over the inbound lanes) welcomes, the outbound one warns.
  const gantry = kit.model('ix_gantry', { graphite: m.steel, steel: m.steel, olive: m.slate, hazard: m.red, glow_amber: m.light,
    glow_cyan: m.light, panel: kit.message(MESSAGES.in), panel_b: kit.message(MESSAGES.out) });
  gantry.position.z = GANTRY;
  gantry.scale.x = 0.94;
  gantry.userData.gate = 'gantry';
  g.add(gantry);

  // Canopy over the booth lanes: a slab on six columns, lit strips across its underside, pools on the deck below.
  const { z0, z1, under } = CANOPY, deep = z1 - z0;
  const canopy = new THREE.Group();
  canopy.userData.gate = 'canopy';
  g.add(canopy);
  part(canopy, box(2 * HALF - 0.8, 0.6, deep, 0), m.deck, 0, under + 0.3, (z0 + z1) / 2);
  for (const s of [-1, 1]) { // fascias, a lit line along each one's foot so the canopy reads at night
    const z = s > 0 ? z1 + 0.1 : z0 - 0.1;
    part(canopy, box(2 * HALF - 0.6, 0.9, 0.2, 0), m.steel, 0, under + 0.35, z);
    part(canopy, box(2 * HALF - 0.8, 0.08, 0.04, 0), m.light, 0, under - 0.05, z + s * 0.12).castShadow = false;
  }
  for (const x of [-(HALF - 0.8), 0, HALF - 0.8]) for (const z of [z0 + 1, z1 - 1]) part(canopy, box(0.5, under, 0.5, 0), m.slate, x, under / 2, z);
  for (let z = z0 + 2; z <= z1 - 2; z += 2) part(canopy, box(2 * HALF - 2, 0.04, 0.15, 0), m.light, 0, under - 0.02, z).castShadow = false;
  for (const x of [-6.6, 6.6]) part(canopy, new THREE.CircleGeometry(6, 20), m.pool, x, 0.04, (z0 + z1) / 2).rotation.x = -Math.PI / 2;

  // Booths (the court's kiosk, ADR-0020), baked here rather than instanced: one in the median, one on each shoulder,
  // their service slots facing the lanes. No sign, no door on the lane side, no boom (the barriers stand apart).
  const roles = { base: m.slate, frame: m.steel, panel: m.steel, glass: m.steel, canopy: m.slate, door_l: m.steel, door_r: m.steel,
    lit: m.light, lamp: m.light, boom: m.white, stripe: m.red, sign: m.steel };
  for (const [x, turn] of [[0, Math.PI / 2], [HALF - 1.7, -Math.PI / 2], [-(HALF - 1.7), Math.PI / 2]]) {
    const k = kit.model('kit-detail/kiosk', roles);
    for (const slot of ['sign', 'boom', 'stripe', 'door_l']) k.getObjectByName(slot)?.removeFromParent();
    k.position.set(x, 0, BOOTH);
    k.rotation.y = turn;
    k.userData.gate = 'booth';
    g.add(k);
  }

  // Raised barriers: a post and an arm standing straight up, white with red bands, at the shoulders and either side
  // of the median.
  for (const x of [-(HALF - 2.8), -1.1, 1.1, HALF - 2.8]) {
    const b = new THREE.Group();
    b.position.set(x, 0, BARRIER);
    b.userData.gate = 'barrier';
    g.add(b);
    part(b, box(0.35, 1.0, 0.35, 0), m.steel, 0, 0.5, 0);
    for (let k = 0; k < 4; k++) part(b, box(0.12, 0.8, 0.12, 0), k % 2 ? m.red : m.white, 0, 1.0 + 0.4 + k * 0.8, 0);
  }

  // Bollards along the median and the shoulders' lane edges, clear of the booths, columns and barriers.
  const keep = (z) => Math.abs(z - BOOTH) > 2 && Math.abs(z - BARRIER) > 0.8 && Math.abs(z - (z0 + 1)) > 0.8 && Math.abs(z - (z1 - 1)) > 0.8;
  const post = cyl(0.12, 0.12, 0.9, 8), band = cyl(0.13, 0.13, 0.12, 8);
  for (let z = 12; z <= 36; z += 2) {
    if (!keep(z)) continue;
    for (const x of [0, -(EDGE + 0.5), EDGE + 0.5]) {
      const b = new THREE.Group();
      b.position.set(x, 0, z);
      b.userData.gate = 'bollard';
      g.add(b);
      part(b, post, m.steel, 0, 0.45, 0);
      part(b, band, m.white, 0, 0.72, 0);
    }
  }

  // Lamps on the shoulders before and after the canopy, arms in over the lanes, each with its pool.
  for (const z of LAMPS) for (const s of [-1, 1]) {
    const l = new THREE.Group();
    l.userData.gate = 'lamp';
    g.add(l);
    const head = streetLamp(kit, l, s * (HALF - 0.4), z, s > 0 ? Math.PI : 0);
    // The pool shifted in from under the head so it stays on the deck (6 m across: the street lamps' size).
    part(l, new THREE.CircleGeometry(6, 20), m.pool, Math.sign(head.x) * (HALF - 6), 0.04, head.z).rotation.x = -Math.PI / 2;
  }
}

// Reflector posts on both deck edges every 25 m along the painted stretch: a short post with a small amber lens.
function reflectors(g, m) {
  const post = box(0.15, 0.9, 0.15, 0), lens = box(0.04, 0.12, 0.08, 0);
  for (let z = 50; z <= PAINT; z += 25) for (const s of [-1, 1]) {
    if (z % 150 === 25) continue; // the causeway's own lamps stand there (desert.js highways)
    const x = s * (HALF - 0.3);
    part(g, post, m.steel, x, 0.45, z);
    part(g, lens, m.light, x - s * 0.095, 0.75, z).castShadow = false;
  }
}

// Every at-grade arrival's checkpoint and paint into root; ramps[id] is the ramp mesh of arrival id ('z+', 'x-', ...,
// desert.js), painted in its own frame. Returns the frames, each with its group (for the tests).
export function gateways(kit, root, edge, ramp, deck, expressway, ramps = {}, open = () => true) {
  const m = { steel: kit.steel(palette.charcoal, 0.6), slate: kit.concrete(palette.slate), deck: kit.concrete(palette.gunmetal),
    light: kit.glow(palette.sodium, 8), white: kit.steel(palette.armorWhite, 0.6), red: kit.steel(palette.deepRed, 0.7),
    paint: kit.glow(palette.cream, 0.35), pool: lampPool() };
  return arrivals(edge, ramp, deck, expressway).filter((A) => open(A.axis, A.sign)).map((A) => {
    const g = new THREE.Group(), [x, z] = A.axis === 'z' ? [0, A.sign * A.start] : [A.sign * A.start, 0];
    g.position.set(x, A.y, z);
    g.rotation.y = A.turn;
    g.userData.arrival = A.id;
    root.add(g);
    checkpoint(kit, g, m);
    lanePaint(g, m.paint, 0, PAINT, 0);
    reflectors(g, m);
    if (ramps[A.id]) { // the ramp: its own frame has z along the climb for the z causeways, x for the x ones
      const r = new THREE.Group();
      r.rotation.y = A.axis === 'z' ? 0 : Math.PI / 2;
      ramps[A.id].add(r);
      lanePaint(r, m.paint, -ramp / 2 - 0.5, ramp / 2 + 0.5, 0.6);
    }
    return { ...A, group: g };
  });
}
