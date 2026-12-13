// Reusable parts in metres: girders, railings, pipes, cables, LED edges, lamps, drone pads, antennas, tanks.
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, cyl, part, ring } from './geometry.js';
import { treeMarker } from './trees.js';

// The detail kit (tools/blender/detail_*.py, web/assets/models/kit-detail): parts plant.js and market.js place on
// every plant and hall, and tiles.js on the HQ's court, drawn for the whole city as one instanced mesh per part and material (merge.js).
// (tower_base and stack_head stay in the folder, no longer placed: the plant kit replaced them, ADR-0023.)
export const KIT_DETAIL = ['stall', 'shutter', 'transformer', 'dock', 'kiosk'].map((n) => `kit-detail/${n}`);
// The works kit (tools/blender/works_*.py, web/assets/models/kit-works): what building sites, the HQ's and the telecom
// tower's construction stages are dressed with (and later the city's growing edge and outskirts): the crane, scaffold,
// formwork, hoarding, cabins, fences, containers, work lights, clutter and road barriers (ends.js). Instanced like the detail kit.
export const KIT_WORKS = ['crane_mast', 'crane_head', 'scaffold_bay', 'scaffold_net', 'formwork', 'hoarding', 'cabin', 'cabin_stair', 'fence',
  'fence_gate', 'container', 'light_mast', 'pallets', 'rebar', 'rubble', 'barrier'].map((n) => `kit-works/${n}`);
// The plant kit (tools/blender/plant_kit.py, web/assets/models/kit-plant; ADR-0023): each large part and its near piece,
// placed by plant.js and baked with the lot (not instanced).
export const KIT_PLANT = ['cooling_tower', 'cooling_cells', 'stack_flanged', 'stack_twin', 'turbine_hall', 'storage_tank', 'containment']
  .flatMap((n) => [n, `${n}_near`]).concat(['switchgear', 'pipe_rack']).map((n) => `kit-plant/${n}`);
// The works kit's slots in palette materials (the parts' lit slots are their own: lamps, windows, the hoarding's band);
// lit false (a blackout) darkens every light.
export const worksRoles = (kit, lit = true) => ({
  frame: kit.steel(palette.warningYellow, 0.6), tube: kit.steel(palette.sodium, 0.6), board: kit.steel(palette.hazardPaint, 0.9),
  ballast: kit.concrete(palette.slate), panel: kit.steel(palette.facadeRust, 0.8), printed: kit.steel(palette.charcoal),
  body: kit.steel(palette.gunmetal, 0.7), trim: kit.steel(palette.graphite, 0.6), rubble: kit.concrete(palette.weatheredConcrete),
  mesh: kit.veil(palette.charcoal, 0.5), net: kit.veil(palette.slate, 0.6), // grey, so it reads against a raw core
  band: lit ? kit.glow(palette.sodium, 2) : kit.steel(palette.charcoal, 0.6),
  lit: lit ? kit.glow(palette.warmWindow, 1) : kit.steel(palette.charcoal, 0.6),
});

// One detail kit part in parent: kit.model with a material for each of its slots (roles), marked for instancing, at
// (x, y, z), turned about the vertical and scaled (never mirrored or flat: an instance cannot flip its faces).
export function kitPart(kit, parent, name, roles, x, y, z, turn = 0, sx = 1, sy = 1, sz = 1) {
  const o = kit.model(name.includes('/') ? name : `kit-detail/${name}`, roles); // a bare name: the detail kit's
  o.userData.instanced = true;
  o.position.set(x, y, z);
  o.rotation.y = turn;
  o.scale.set(sx, sy, sz);
  parent.add(o);
  return o;
}

// A small steady crimson warning lamp (kit.warning), s metres across, on machinery, masts, frames and corners.
export const warningLamp = (kit, parent, x, y, z, s = 0.6) => part(parent, box(s, s, s, 0), kit.warning(), x, y, z);

// A tower crane on `parent` (building sites, tiles.js; landmarks under construction, headquarters.js) from the works
// kit: a lattice mast `mast` high standing at (x, y, z), stacked from 6 m sections (stretched a little to fit), and
// its head on top, the jib reaching 30 m toward -x, the ballast and the cab, warning lamps at the jib's tip and the
// apex (dark in a blackout: lit). s scales everything but the mast's height (1 is a building site's crane).
export function towerCrane(kit, parent, x, y, z, mast, s = 1, lit = true) {
  const roles = { ...worksRoles(kit), lit: lit ? kit.warning() : kit.steel(palette.charcoal, 0.6) };
  const n = Math.max(1, Math.round(mast / (6 * s))), k = mast / (n * 6);
  for (let i = 0; i < n; i++) kitPart(kit, parent, 'kit-works/crane_mast', roles, x, y + i * 6 * k, z, 0, s, k, s);
  kitPart(kit, parent, 'kit-works/crane_head', roles, x, y + mast, z, 0, s, s, s);
}

// Steel lattice girder along x: four chords, verticals and X bracing in each bay.
// seg: box detail (see geometry.js box); the city passes 1.
export function truss(kit, length, height, width, seg = 3) {
  const g = new THREE.Group(), steel = kit.steel(palette.gunmetal, 0.6);
  const bays = Math.max(1, Math.round(length / height));
  const bay = length / bays, diag = Math.hypot(bay, height), angle = Math.atan2(height, bay);
  for (const y of [0, height]) for (const z of [-width / 2, width / 2]) part(g, box(length, 0.22, 0.22, seg), steel, 0, y, z);
  for (let b = 0; b <= bays; b++) {
    const x = -length / 2 + b * bay;
    for (const z of [-width / 2, width / 2]) part(g, box(0.18, height, 0.18, seg), steel, x, height / 2, z);
    if (b === bays) continue;
    for (const z of [-width / 2, width / 2]) for (const s of [1, -1]) {
      part(g, box(diag, 0.12, 0.12, seg), steel, x + bay / 2, height / 2, z).rotation.z = s * angle;
    }
  }
  return g;
}

export function railing(kit, length, seg = 3) {
  const g = new THREE.Group(), steel = kit.steel(palette.charcoal);
  part(g, box(length, 0.06, 0.06, seg), steel, 0, 1.05, 0);
  part(g, box(length, 0.05, 0.05, seg), steel, 0, 0.55, 0);
  for (let x = -length / 2; x <= length / 2 + 0.01; x += 1.5) part(g, box(0.06, 1.1, 0.06, seg), steel, x, 0.55, 0);
  return g;
}

// Pipe through a list of points, with a flange and joint at every bend; seg is segments around.
export function pipe(kit, parent, points, r, mat, seg = 12) {
  const flange = kit.steel(palette.charcoal, 0.4), up = new THREE.Vector3(0, 1, 0);
  points = points.map((p) => new THREE.Vector3(...p));
  points.forEach((p, i) => {
    part(parent, new THREE.SphereGeometry(r * 1.05, seg, Math.ceil((seg * 2) / 3)), mat, p.x, p.y, p.z);
    if (i === 0) return;
    const a = points[i - 1], dir = p.clone().sub(a), len = dir.length();
    const tube = part(parent, cyl(r, r, len, seg), mat, ...a.clone().add(p).multiplyScalar(0.5).toArray());
    tube.quaternion.setFromUnitVectors(up, dir.normalize());
    for (const t of [0.12, 0.88]) {
      const f = part(parent, cyl(r * 1.35, r * 1.35, 0.12, seg), flange, ...a.clone().lerp(p, t).toArray());
      f.quaternion.copy(tube.quaternion);
    }
  });
}

// Sagging cable between two points.
export function cable(kit, parent, a, b, sag = 1.5) {
  const [pa, pb] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const mid = pa.clone().lerp(pb, 0.5);
  mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(pa, mid, pb);
  part(parent, new THREE.TubeGeometry(curve, 16, 0.04, 4), kit.steel(palette.deepNavy, 0.8));
}

// LED strips on the four vertical edges of a w x d volume, and around its top.
export function edgeLights(kit, parent, w, h, d, x, y0, z, color = palette.sodium) {
  const led = kit.glow(color, 1.1);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) part(parent, box(0.1, h, 0.1, 1), led, x + (sx * w) / 2, y0 + h / 2, z + (sz * d) / 2);
  for (const sz of [-1, 1]) part(parent, box(w, 0.1, 0.1, 1), led, x, y0 + h, z + (sz * d) / 2);
  for (const sx of [-1, 1]) part(parent, box(0.1, 0.1, d, 1), led, x + (sx * w) / 2, y0 + h, z);
}

// The street lamp kit (tools/blender/street_lamp.py, web/assets/models/kit-lamps): a blade head and a ring head.
export const KIT_LAMPS = ['lamp_blade', 'lamp_ring'].map((n) => `kit-lamps/${n}`);
// Street lamp from the lamp kit, the blade or the ring by place, its body in charcoal steel and its LED in sodium (dark
// in a blackout: lit false); returns the head position for an optional real light and its pool. Instanced (merge.js);
// the group itself is not rigid, so the old town's warp settles it whole with the street (city.js settleProps).
export const lampVariant = (x, z) => KIT_LAMPS[(Math.round(x) * 7 + Math.round(z) * 13) & 1];
export const LAMP_HEAD = [1.7, 6.4, 0]; // the light's point, in the lamp's own frame (x along its arm)
export function streetLamp(kit, parent, x, z, facing = 0, lit = true) {
  const g = new THREE.Group(), pole = kit.steel(palette.charcoal, 0.6);
  kitPart(kit, g, lampVariant(x, z), { graphite: pole, lamp: lit ? kit.glow(palette.sodium, 8) : pole }, 0, 0, 0).userData.rigid = true;
  g.position.set(x, 0, z);
  g.rotation.y = facing;
  parent.add(g);
  return new THREE.Vector3(...LAMP_HEAD).applyAxisAngle(new THREE.Vector3(0, 1, 0), facing).add(g.position);
}

// Tree from the tree kit (trees.js), `h` metres tall: a marker treeField draws. leaf: its leaves' tone (palette.teal
// for a bright one); kind: broad, columnar or umbrella; planter: in its own planter (paved places) or bare (grass);
// lit false: the planter's light line dark (a blackout).
export function tree(kit, parent, x, z, h = 6, leaf = palette.teal, kind = 'broad', planter = true, lit = true) {
  treeMarker(parent, x, z, h, leaf, kind, planter, lit);
}

export function dronePad(kit, parent, r, x, y, z) {
  part(parent, cyl(r, r, 0.25, 32), kit.steel(palette.charcoal, 0.7), x, y + 0.12, z);
  ring(parent, r * 0.8, 0.07, kit.glow(palette.neonCyan, 3), x, y + 0.27, z, 40, 8);
  for (const s of [-1, 1]) part(parent, box(0.18, 0.04, r * 0.9), kit.glow(palette.neonOrange, 2), x + s * r * 0.25, y + 0.27, z);
  part(parent, box(r * 0.5, 0.04, 0.18), kit.glow(palette.neonOrange, 2), x, y + 0.27, z);
}

export function antennaArray(kit, parent, x, y, z) {
  const steel = kit.steel(palette.gunmetal, 0.35);
  part(parent, box(0.15, 7, 0.15), steel, x, y + 3.5, z);
  for (const [h, w] of [[3, 2.2], [4.6, 1.6], [6, 1]]) part(parent, box(w, 0.08, 0.08), steel, x, y + h, z);
  const dish = part(parent, new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 4), kit.steel(palette.slate, 0.35), x + 1.4, y + 1.2, z);
  dish.rotation.z = -0.9;
  part(parent, new THREE.SphereGeometry(0.15, 8, 6), kit.warning(), x, y + 7.1, z);
}

export function waterTank(kit) {
  const g = new THREE.Group(), legs = kit.steel(palette.gunmetal, 0.6);
  for (const [x, z] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) part(g, box(0.15, 1.6, 0.15), legs, x, 0.8, z);
  part(g, cyl(1.3, 1.3, 2.2), kit.mat('box_profile_metal_sheet', palette.gunmetal), 0, 2.7, 0);
  part(g, cyl(0.2, 1.4, 0.6), kit.steel(palette.charcoal), 0, 4.1, 0);
  return g;
}
