// The checkpoint on the city's one road in, on +x: the East Gate on the bridge where the plateau ends, at every stage
// (landform.js gate; eastGate: gantry, canopy, four booths, inbound booth islands; cars stop at the inbound booths
// for their check: desert.js checkpointLanes, life.js, which draws the arms that lift for them). Lane paint and reflectors along the bridge and the young
// link (desert.js): lanePaint, reflectors.
// Decoration only (ADR-0002): cars pass at speed (nothing here is in the road graph; its behaviour is item 022),
// every part stands clear of the lanes, and nothing is random, so every load and seed builds the same.
// Built in its own frame: local z runs outward along the road from the gate (z = 0), local x across it with the
// inbound lanes on +x (traffic keeps right), y up from the road's top.
// Draw calls: everything reuses the desert's own materials but the paint, the two gantry messages, the barrier
// white and red, and the lamp pools (6 in all; the desert is merged per material, desert.js).
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, cyl, part, slab } from './geometry.js';
import { streetLamp } from './parts.js';
import { lampPool } from './streets.js';
import { STREETS } from './world.js';
import { gate } from './landform.js';

export const HALF = 15; // the deck's half-width (desert.js WIDE / 2)
export const LANE = 1.625; // a lane's half-width (3.25 m lanes, world.js)
const { lanes, edge: EDGE, median: MEDIAN } = STREETS.boulevard; // the causeways carry the boulevard's lanes
const INNER = MEDIAN / 2 + 0.35; // the median's lines, as on the boulevard (streets.js road)
const DIVIDERS = lanes.slice(1).map((l, k) => (l + lanes[k]) / 2); // 5.0 and 8.25
// Inbound and outbound faces of the gantry (invented names).
export const MESSAGES = { in: ['VEKTOR-9', 'CITY LIMIT'], out: ['OUTLANDS', 'NO SERVICES'] };
export const CANOPY = { z0: 18, z1: 30, under: 5.8 }; // over the booths, on columns in the median and on the shoulders
export const GANTRY = 40, BOOTH = 24, BARRIER = 28, LAMPS = [12, 36];
// The inbound booth lanes under the canopy (exchange item 022, step 2), across the deck from its centre line (local
// +x, the inbound side): three, the deck's inbound lanes' count, each 3.25 m, on two booth islands (ISLANDS, 1.05 m
// wide) and the median, clear of the canopy's columns, each with its booth on its left, the driver's side. A car stops with its nose on its booth's
// stop line (STOP, along local z), an arm 2 m on (ARM, life.js lifts it); the road graph: desert.js checkpointLanes.
export const BOOTHS = [3.55, 7.9, 12.25], ISLANDS = [5.725, 10.075], ISLAND = [12, 34, 1.05], STOP = 22.5, ARM = 20.5;

// The East Gate's frame: on +x at the gate (landform.js), y the road's top there, turned so local +z runs outward.
export const gateFrame = (edge, y) => ({ id: 'x+', axis: 'x', sign: 1, start: gate(edge), y, turn: Math.PI / 2 });

// Lane paint along local z from a to b in frame g (y: the surface's top) for n lanes each way (the boulevard's, from
// the median out): edge lines, the median's two lines and dashed dividers, DASH m every GAP + DASH m, as a highway's
// (fewer, longer dashes than the streets' so they read as lines far off), at fixed places along the road: phase,
// where z = 0 lies along it (so pieces laid one after another carry one rhythm). quiet: [z0, z1], where the inbound
// side's dividers are left out (the checkpoint's booth lanes run there). In the paint out of town (gateMats).
export const DASH = 6, PERIOD = 18;
export function lanePaint(g, paint, a, b, y, n = lanes.length, phase = 0, quiet = null) {
  const len = b - a, mid = (a + b) / 2;
  for (const s of [-1, 1]) {
    for (const x of [lanes[n - 1] + LANE, INNER]) part(g, slab(0.15, 0.02, len), paint, s * x, y + 0.01, mid);
    for (const x of DIVIDERS.slice(0, n - 1)) for (let k = Math.floor((a + phase) / PERIOD); k * PERIOD - phase < b; k++) {
      const z0 = Math.max(a, k * PERIOD - phase), z1 = Math.min(b, k * PERIOD - phase + DASH);
      if (s > 0 && quiet && z1 > quiet[0] && z0 < quiet[1]) continue;
      if (z1 - z0 > 0.2) part(g, box(0.15, 0.02, Math.round((z1 - z0) * 100) / 100, 0), paint, s * x, y + 0.01, (z0 + z1) / 2);
    }
  }
}

// The checkpoint in frame g (see above). m: the materials. Inbound, the booth lanes on their islands; the arms there
// and their lamps move, so life.js draws them (checkpoints). Outbound, a shoulder booth and raised arms.
function checkpoint(kit, g, m) {
  // Gantry over the carriageway, the interchange's Blender gantry squeezed onto the deck (legs at +-14.5 m): the
  // inbound face (+z, its `panel` over the inbound lanes) welcomes, the outbound one warns.
  const { z0, z1, under } = CANOPY;
  const gantry = kit.model('ix_gantry', { graphite: m.steel, steel: m.steel, olive: m.slate, hazard: m.red, glow_amber: m.light,
    glow_cyan: m.light, panel: kit.message(MESSAGES.in), panel_b: kit.message(MESSAGES.out) });
  gantry.position.z = GANTRY;
  gantry.scale.x = 0.94;
  gantry.userData.gate = 'gantry';
  g.add(gantry);

  // Canopy over the booth lanes: a slab on six columns, lit strips across its underside, pools on the deck below.
  const deep = z1 - z0;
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

  // Booths (the court's kiosk, ADR-0020), baked here rather than instanced: one in the median, one on each inbound
  // booth island, one on the outbound shoulder, their service slots toward the lanes they serve. No sign, no door on
  // the lane side, no boom (the arms stand apart). The islands: raised kerbs either side of the middle booth lane.
  const roles = { base: m.slate, frame: m.steel, panel: m.steel, glass: m.steel, canopy: m.slate, door_l: m.steel, door_r: m.steel,
    lit: m.light, lamp: m.light, boom: m.white, stripe: m.red, sign: m.steel };
  const [i0, i1, iw] = ISLAND;
  for (const x of ISLANDS) part(g, box(iw, 0.18, i1 - i0, 0), m.slate, x, 0.09, (i0 + i1) / 2).userData.gate = 'island';
  for (const [x, turn] of [[0, Math.PI / 2], ...ISLANDS.map((x) => [x, Math.PI / 2]), [-(HALF - 1.7), Math.PI / 2]]) {
    const k = kit.model('kit-detail/kiosk', roles);
    for (const slot of ['sign', 'boom', 'stripe', 'door_l']) k.getObjectByName(slot)?.removeFromParent();
    k.position.set(x, x > 0 ? 0.18 : 0, BOOTH); // on its island
    if (x > 0) k.scale.z = (ISLAND[2] - 0.01) / 2.3; // narrowed to its island (the kiosk is 2.3 m deep): an attendant's booth
    k.rotation.y = turn;
    k.userData.gate = 'booth';
    g.add(k);
  }

  // Outbound, raised barriers: a post and an arm standing straight up, white with red bands, at the shoulder and by
  // the median.
  for (const x of [-(HALF - 2.8), -1.1]) {
    const b = new THREE.Group();
    b.position.set(x, 0, BARRIER);
    b.userData.gate = 'barrier';
    g.add(b);
    part(b, box(0.35, 1.0, 0.35, 0), m.steel, 0, 0.5, 0);
    for (let k = 0; k < 4; k++) part(b, box(0.12, 0.8, 0.12, 0), k % 2 ? m.red : m.white, 0, 1.0 + 0.4 + k * 0.8, 0);
  }

  // Bollards along the median and the outbound shoulder's lane edge, clear of the booths, columns and barriers.
  const keep = (z) => Math.abs(z - BOOTH) > 2 && Math.abs(z - BARRIER) > 0.8 && Math.abs(z - (z0 + 1)) > 0.8 && Math.abs(z - (z1 - 1)) > 0.8;
  const post = cyl(0.12, 0.12, 0.9, 8), band = cyl(0.13, 0.13, 0.12, 8);
  for (let z = 12; z <= 36; z += 2) {
    if (!keep(z)) continue;
    for (const x of [0, -(EDGE + 0.5)]) {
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

// Reflector posts on both edges of a road (half: its half-width) every 25 m along local z from a to b in frame g (y:
// the surface's top), a short post with a small amber lens, but where lamps stand (every 150 m from the frame's
// start, at 25: skip).
export function reflectors(g, m, a, b, y = 0, skip = (z) => z % 150 === 25, half = HALF) {
  const post = box(0.15, 0.9, 0.15, 0), lens = box(0.04, 0.12, 0.08, 0);
  for (let z = a; z <= b; z += 25) for (const s of [-1, 1]) {
    if (skip(z)) continue;
    const x = s * (half - 0.3);
    part(g, post, m.steel, x, y + 0.45, z);
    part(g, lens, m.light, x - s * 0.095, y + 0.75, z).castShadow = false;
  }
}

// The checkpoint's and the roads' materials out of town, from the desert's own. paint: the city's road paint (streets.js),
// fading with distance from the camera to a fifth from 250 m to 900 m, so lines thinner than a pixel far off read as
// a faint glow rather than shimmering (its own material: one more draw call).
export const gateMats = (kit) => ({ steel: kit.steel(palette.charcoal, 0.6), slate: kit.concrete(palette.slate), deck: kit.concrete(palette.gunmetal),
  light: kit.glow(palette.sodium, 8), white: kit.steel(palette.armorWhite, 0.6), red: kit.steel(palette.deepRed, 0.7),
  paint: farPaint(kit.glow(palette.cream, 0.35)), pool: lampPool() });
export const FADE = [250, 900, 0.2];
const farPaint = (paint) => (paint.userData.far ??= Object.assign(paint.clone(), { name: `${paint.name}:far`, userData: {},
  onBeforeCompile: (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance *= mix(1.0, ${FADE[2].toFixed(2)}, smoothstep(${FADE[0].toFixed(1)}, ${FADE[1].toFixed(1)}, length(vViewPosition)));`);
  }, customProgramCacheKey: () => 'paint-far' }));

// A checkpoint group into root at (x, y, 0), local +z out along +x.
function place(root, x, y, id) {
  const g = new THREE.Group();
  g.position.set(x, y, 0);
  g.rotation.y = Math.PI / 2;
  g.userData.checkpoint = id;
  root.add(g);
  return g;
}

// The East Gate into root, on the deck at height y (its top). Returns its frame with its group.
export function eastGate(kit, root, edge, y) {
  const A = gateFrame(edge, y), g = place(root, A.start, A.y, 'east');
  g.userData.arrival = A.id;
  checkpoint(kit, g, gateMats(kit));
  return { ...A, group: g };
}
