// Building families: which architecture a house tile gets, and one builder per family. The family comes from
// fixed rules on the tile's height, district and age (familyOf); the style seed only varies a building within its
// family, so neighbours of one family share a look without repeating. Every building is exactly floors x F tall
// to its roof (crowns, plant and antennas sit above, as before), so the snapshot's heights stay true.
// Small parts (balconies, rooftop plant, pipes, planters) go into the group's `detail` child, which the city
// merges per sector and only draws near the camera (city.js, merge.js).
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, cyl, part, prism, rng, signBoard } from './geometry.js';
import { pipe, warningLamp } from './parts.js';
import { dress, podium } from './tiles.js';
import { roof, roofType } from './roofs.js';
import { F, WARM, pick } from './world.js';

// The rules, first match wins. They only use what stays fixed for a building while it stands (its floors, the tick
// it was built, its seed, and terrain and districts that never change), so a building keeps its family as the city
// grows around it. near: the tile's fixed surroundings (city.js surroundings).
export function familyOf(t, near, glassy) {
  if (t.f <= 10 && near.industry) return 'industrial';
  if ((near.oldTown && t.f < 16) || (t.b < 1500 && t.f < 10)) return 'old'; // the first generation, five days in
  if (t.f >= 20 && (near.park || near.centre)) return 'luxury';
  if (t.f >= 16 && near.inner && t.s % 3 === 0) return 'mega';
  if (t.f >= 10 && glassy) return 'office';
  return 'apartment';
}

// Massing variants for offices and luxury towers (index 0: today's, which the style seed still varies). The other
// families keep today's massing.
export const MASSINGS = { office: ['today', 'slab', 'notched', 'core', 'twin'], luxury: ['today', 'offset', 'ell', 'turned', 'taper'] };
// A building's massing from its tile position and the map's seed alone (its own hash, so no other draw on the tile
// changes): kind + count x corner, the corner (0..3) being where an offset massing leans. 0 where `keep`.
export function massingVariant(col, row, mapSeed, family, keep = false) {
  const list = MASSINGS[family];
  if (keep || !list) return 0;
  const r = rng(Math.imul(col + 1, 2654435761) ^ Math.imul(row + 1, 40503) ^ Math.imul(mapSeed + 11, 2246822519));
  return Math.floor(r() * list.length) + list.length * Math.floor(r() * 4);
}

// Builds the tile's building. fw: footprint width; lit: false in a blackout.
// slot: col + 2 x row, which steps neighbours through their family's roof types (roofs.js).
// mass: its massing variant (massingVariant), for offices and luxury towers.
// plain: a landmark (signature, heavy or flagship tower), which keeps today's straight lines like its massing.
export function building(kit, t, rand, fw, family, slot, signature = false, mass = 0, plain = false, balconyStyle = null) {
  const g = new THREE.Group(), detail = new THREE.Group();
  detail.name = 'detail';
  g.add(detail);
  const c = { kit, g, d: detail, rand, lit: t.on, fw, f: t.f, H: t.f * F, s: t.s, seed: Math.floor(rand() * 6), warm: pick(rand, WARM),
    m: details(kit), roof: signature ? 'coreSignature' : roofType(family, t, slot), mass, family, balconyStyle, straight: plain };
  c.soft = (w, d) => soft(c, w, d); // roofs.js fits a roof inside a rounded top
  ({ apartment, office, old, luxury, industrial, mega })[family](c);
  g.userData.family = family; // for the skyline crowns (crowns.js)
  return g;
}

// ---- shared parts -------------------------------------------------------------------------------------------

// The only materials detail parts use, so each sector's details draw in four calls.
// steel is the same material pipe() uses for its flanges.
const details = (kit) => ({ steel: kit.steel(palette.charcoal, 0.4), slab: kit.concrete(palette.slate),
  green: kit.concrete(palette.teal), pipe: kit.mat('rusty_painted_metal', palette.gunmetal) });

// One volume of rooms from y0 to y1 with a roof cap (so windows never show on top). Returns the roof height.
function vol(c, w, d, y0, y1, wall, x = 0, z = 0, lip = 0.4, cap = palette.charcoal) {
  const r = soft(c, w, d);
  part(c.g, r ? prism(w, y1 - y0, d, r) : box(w, y1 - y0, d, 1), wall, x, (y0 + y1) / 2, z);
  part(c.g, r ? prism(w + lip, 0.6, d + lip, r + lip / 2) : box(w + lip, 0.6, d + lip, 1), c.kit.trim(cap), x, y1 + 0.3, z);
  bands(c, w, d, y0, y1, wall, x, z, r);
  return y1 + 0.6;
}

// Spandrel bands on a glass body (office and luxury curtain walls), every four floors in bright metal, following its
// radius r; near the camera only (detail).
function bands(c, w, d, y0, y1, wall, x, z, r) {
  if (!['office', 'luxury'].includes(wall.userData.facade) || y1 - y0 < 2 * F) return;
  const trim = c.kit.trim(palette.gunmetal);
  for (let y = y0 + 4 * F; y < y1 - F; y += 4 * F) part(c.d, r ? prism(w + 0.5, 0.35, d + 0.5, r + 0.25) : box(w + 0.5, 0.35, d + 0.5, 0), trim, x, y, z);
}

// Fewer corners: the corner radius of a tower's body (0: a box). Office, luxury and mega towers and apartment towers of
// 8 floors and up, by the tile's own seed (no draw from the building's generator, so nothing else changes): 4 in 10
// rounded corners, a fifth of the shorter side; 1 in 10 a larger radius; 1 in 10 round, or a stadium where the body
// is not square; the rest straight. The old town, industry, the HQ and the landmark towers keep straight lines, and so
// do massings built of boxes (c.straight). CURVED: the families that curve (tests empty it to build the city without).
export const CURVED = ['office', 'luxury', 'mega', 'apartment'];
export function soft(c, w, d) {
  if (!CURVED.includes(c.family) || c.f < 8 || c.straight) return 0;
  const k = (c.s >>> 3) % 10, m = Math.min(w, d);
  return k < 4 ? m * 0.2 : k === 4 ? m * 0.35 : k === 5 ? m / 2 : 0;
}

// A mechanical floor: one storey of louvres, set in a little from the rooms around it.
function mech(c, w, d, y, x = 0, z = 0) {
  const r = soft(c, w, d);
  part(c.g, r ? prism(w - 0.5, F, d - 0.5, Math.max(0.1, r - 0.25)) : box(w - 0.5, F, d - 0.5, 1), c.kit.mat('metal_grate_rusty', palette.gunmetal), x, y + F / 2, z);
}

// A body from y0 to y1 with a mechanical floor every `every` floors (none if 0). Returns the roof height.
function body(c, w, d, y0, y1, wall, every = 0, x = 0, z = 0) {
  if (!every) return vol(c, w, d, y0, y1, wall, x, z);
  let y = y0;
  while (y + (every + 1) * F < y1) {
    const r = soft(c, w, d);
    part(c.g, r ? prism(w, every * F, d, r) : box(w, every * F, d, 1), wall, x, y + (every * F) / 2, z);
    bands(c, w, d, y, y + every * F, wall, x, z, r);
    mech(c, w, d, y + every * F, x, z);
    y += (every + 1) * F;
  }
  return vol(c, w, d, y, y1, wall, x, z);
}

// Balconies on a face (+z, or -z with side -1), in `stacks` columns, one per floor from y0 to y1.
function balconies(c, w, d, y0, y1, stacks, side = 1, x = 0, z = 0) {
  const { slab, steel: rail } = c.m, bw = Math.min(2.6, w / stacks - 0.6);
  for (let s = 0; s < stacks; s++) {
    const bx = x + (s - (stacks - 1) / 2) * (w / stacks);
    if (Math.abs(bx - x) + bw / 2 > w / 2 - soft(c, w, d)) continue; // never past a rounded corner
    if (c.balconyStyle === 'a' || c.balconyStyle === 'b') {
      const count = Math.ceil((y1 - 0.5 - y0) / F) - 1;
      if (count < 1) continue;
      // One upright stack per profile. The sector merge supplies the remaining
      // floors, so none of the individual panels needs a scene node per floor.
      const repeatY = { count, step: F }, y = y0 + F;
      part(c.d, box(bw, 0.18, 1.1, 0), slab, bx, y, z + side * (d / 2 + 0.55)).userData.repeatY = repeatY;
      const cube = box(1, 1, 1, 0);
      const panel = (u, v, depth, width, height, thickness) => {
        const mesh = part(c.d, cube, rail, bx + u, y + v, z + side * (d / 2 + depth));
        mesh.scale.set(width, height, thickness);
        mesh.userData.repeatY = repeatY;
      };
      const bold = c.balconyStyle === 'b', end = (c.s + s) % 2 ? 1 : -1;
      const h = bold ? 0.46 : 0.68;
      panel(0, 0.09 + h / 2, 1.04, bw, h, 0.08);
      panel(0, 1.065, 1.04, bw, 0.09, 0.14);
      for (const dir of [-1, 1]) {
        const height = bold && dir === end ? 1.58 : 1.02;
        panel(dir * (bw / 2 - 0.05), 0.09 + height / 2, 0.5, 0.1, height, 1);
      }
      if (bold) {
        // Wrap one corner, leaving the middle open to the apartment light.
        panel(end * (bw / 2 - 0.28), 0.785, 1.04, 0.56, 0.47, 0.08);
        panel(end * (bw / 2 - 0.28), 1.39, 1.04, 0.56, 0.56, 0.08);
      }
      continue;
    }
    for (let y = y0 + F; y < y1 - 0.5; y += F) {
      part(c.d, box(bw, 0.18, 1.1, 0), slab, bx, y, z + side * (d / 2 + 0.55));
      part(c.d, box(bw, 0.9, 0.06, 0), rail, bx, y + 0.5, z + side * (d / 2 + 1.08));
    }
  }
}

// A terrace on a setback roof: planters along its edge and a glass rail, on the ±z edges (`sides`), or the ±x
// edges if `turn`, of a w x d roof centred at (x, z).
function terrace(c, w, d, y, inner, x = 0, z = 0, sides = [-1, 1], turn = false) {
  if (soft(c, w, d)) return; // no planters overhanging a rounded tier
  const { slab: planter, green, steel: rail } = c.m;
  const [a, b] = turn ? [d, w] : [w, d], at = (v, geo, m, h) => part(c.d, geo, m, x + (turn ? v : 0), y + h, z + (turn ? 0 : v));
  const long = (l, h, t) => (turn ? box(t, h, l, 0) : box(l, h, t, 0));
  for (const side of sides) {
    at(side * (b / 2 - 0.6), long(a - 1, 0.6, 0.8), planter, 0.3);
    at(side * (b / 2 - 0.6), long(a - 1.2, 0.4, 0.6), green, 0.8);
    at(side * (b / 2 - 0.05), long(a, 0.08, 0.08), rail, 1.1); // rail
  }
  if (inner) part(c.d, box(inner, 0.08, inner, 0), planter, x, y + 0.04, z); // decking
}

// Rooms in several boxes [w, d, x, z, proud] from y0 to y1, side by side (never overlapping), each under its own
// flat cap without a lip so no two caps overlap. proud: the box stands out in front of a wider one behind it, so
// city.js wallOf does not take the wall behind as clear. Returns the roof height.
function rooms(c, rects, y0, y1, wall, cap = palette.charcoal) {
  for (const [w, d, x, z, proud] of rects) {
    const m = part(c.g, box(w, y1 - y0, d, 1), wall, x, (y0 + y1) / 2, z);
    if (proud) m.userData.proud = true;
    part(c.g, box(w, 0.6, d, 1), c.kit.trim(cap), x, y1 + 0.3, z);
  }
  return y1 + 0.6;
}

// Bay windows: a column of rooms standing out from a face, the full height of a body.
function bay(c, w, y0, y1, wall, x, z, side = 1) {
  part(c.g, box(w, y1 - y0 - 0.6, 1.2, 1), wall, x, (y0 + y1) / 2, z + side * 0.6);
}

// ---- the six families ---------------------------------------------------------------------------------------

// 1. Apartment towers: a slab, an L or twin towers on a shop podium; balconies, bay windows, the family's roofs
// and the street's signs and billboards (tiles.js dress).
function apartment(c) {
  const { kit, fw, f, H, seed, lit } = c, wall = (s) => kit.windows(s, lit, true);
  let y = 0;
  if (f >= 8) { podium(kit, c.g, c.rand, lit, c.warm, fw); y = 2 * F; }
  const top = H, shape = f < 8 ? 0 : seed % 3; // 0 slab, 1 L, 2 twin
  let roofY, free;
  if (shape === 2) { // twin towers on a shared core
    const tw = fw * 0.42;
    for (const s of [-1, 1]) {
      roofY = vol(c, tw, fw * 0.7, y, top, wall(seed), s * fw * 0.26, 0);
      roof(c, c.roof, tw, fw * 0.7, roofY, wall(seed), false, s * fw * 0.26, 0, roofY - y);
    }
    vol(c, fw * 0.3, fw * 0.4, y, top - F, wall((seed + 1) % 6));
    balconies(c, tw, fw * 0.7, y, top, 1, 1, -fw * 0.26);
    balconies(c, tw, fw * 0.7, y, top, 1, -1, fw * 0.26);
    free = false;
  } else {
    const d = shape === 1 ? fw * 0.55 : fw * 0.68, z = shape === 1 ? -fw * 0.2 : 0;
    roofY = vol(c, fw * 0.86, d, y, top, wall(seed), 0, z);
    if (shape === 1) vol(c, fw * 0.4, fw * 0.5, y, top - 2 * F, wall((seed + 2) % 6), fw * 0.23, fw * 0.22); // the L's wing
    balconies(c, fw * 0.86, d, y, top, 2, -1, 0, z);
    if (shape === 0) balconies(c, fw * 0.86, d, y, top, 2, 1);
    if (f >= 8 && seed % 2 && fw * 0.2 + 1.2 <= fw * 0.43 - soft(c, fw * 0.86, d)) bay(c, 2.4, y, top, wall(seed), -fw * 0.2, z + d / 2); // not past a rounded corner
    free = roof(c, c.roof, fw * 0.86, d, roofY, wall(seed), false, 0, z, roofY - y);
  }
  const bz = soft(c, 1, 1) ? (shape === 2 ? 0 : shape === 1 ? -fw * 0.2 : 0) : undefined; // on a rounded body, mid-face
  dress({ kit, g: c.g, rand: c.rand, lit, warm: c.warm, H, y, w: fw * 0.86, tall: f >= 20, bz }, f, roofY, free);
}

// 2. Offices: a double-height glass lobby, a curtain wall framed by corner columns, a mechanical floor every
// dozen storeys, a setback for the tall ones, and the family's roofs. Or one of four other massings (MASSINGS):
// a rectangular slab, a square with notched corners, a square with a solid service core on one face, or twin slabs
// on a shared podium. Each keeps within today's footprint and about today's glass area.
function office(c) {
  const { kit, fw, f, H, seed, lit } = c, glass = kit.windows(seed, lit, false), frame = kit.trim(palette.gunmetal);
  const lobby = 2 * F, w = fw * (seed % 2 ? 0.82 : 0.76), kind = MASSINGS.office[c.mass % MASSINGS.office.length];
  const columns = (cw, y0, y1, cd = cw, x = 0) => {
    if (soft(c, cw, cd)) return; // a rounded body has no corners to stand on
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) part(c.g, box(0.7, y1 - y0, 0.7, 1), frame, x + sx * cw / 2, (y0 + y1) / 2, sz * cd / 2);
  };
  const base = kind === 'twin' ? 3 * F : lobby; // twin slabs share a podium a storey higher
  const split = f >= 18 && seed % 3 !== 0 ? lobby + (H - lobby) * 0.7 : H; // today's setback for the tall ones
  const ws = w * (split < H ? 0.94 : 1); // the notched and twin massings: about today's glass, setback or not
  vol(c, fw * 0.92, fw * 0.92, 0, base, kit.windows(3, lit, true, 'shop'), 0, 0, 0.6);
  if (lit && seed % 2) warningLamp(kit, c.g, fw * 0.46 + 0.05, 2.4, fw * 0.3, 0.3); // security panel at the lobby
  // now and then a narrow red corporate sign up one corner: on the +x face at x, z, from height top down; on a rounded
  // body (radius r) in the middle of that face instead (z = mid), where it is straight, or touches a round one
  const corner = (x, z, top, r = 0, mid = 0) => {
    if (!lit || seed !== 4 || f < 14) return;
    if (r) z = mid;
    const h = Math.min(12, (top - lobby) * 0.35);
    signBoard(c.g, 1.1, h, 0.3, kit.steel(palette.graphite, 0.6), kit.sign(['ODRYN', 'VX9', 'SEIRA'][f % 3], palette.crimson, true), x + 0.5, top - F - h / 2, z, Math.PI / 2, true);
  };
  if (kind === 'slab') {
    const a = fw * 0.82, b = fw * (seed % 2 ? 0.68 : 0.62), roofY = vol(c, a, b, lobby, H, glass); // one unbroken curtain wall
    columns(a, lobby, H, b);
    corner(a / 2, b / 2 - 1, H, soft(c, a, b));
    roof(c, c.roof, a, b, roofY, glass, true, 0, 0, roofY - lobby);
  } else if (kind === 'notched') { // a square with a notch cut from each corner: a middle bar and two shorter ones
    c.straight = true; // its bars are boxes (rooms), so its roof keeps its corners too
    const n = ws * 0.12, roofY = rooms(c, [[ws, ws - 2 * n, 0, 0], [ws - 2 * n, n, 0, (ws - n) / 2, true], [ws - 2 * n, n, 0, -(ws - n) / 2, true]], lobby, H, glass);
    corner(ws / 2, ws / 2 - n - 1, H);
    roof(c, c.roof, ws, ws - 2 * n, roofY, glass, true, 0, 0, roofY - lobby);
  } else if (kind === 'core') { // the service core, solid concrete, stands on the -x face and rises past the roof
    c.straight = true; // the core needs a straight face to stand against
    const bw = w - fw * 0.07, cd = Math.min(fw * 0.82 - bw, fw * 0.14), cw = w * 0.3, x0 = -(bw + cd) / 2, bx = x0 + cd + bw / 2;
    const roofY = vol(c, bw, w, lobby, H, glass, bx); // unbroken glass: the core carries the plant
    columns(bw, lobby, H, w, bx);
    rooms(c, [[cd, cw, x0 + cd / 2, 0, true]], lobby, H + 2 * F, kit.concrete(palette.slate));
    corner(bx + bw / 2, w / 2 - 1, H);
    roof(c, c.roof, bw, w, roofY, glass, true, bx, 0, roofY - lobby);
  } else if (kind === 'twin') { // two slabs, long side along x, either side of a gap along z
    const a = fw * 0.32, b = ws - fw * 0.3, x = fw * 0.07 + a / 2;
    for (const s of [-1, 1]) {
      const roofY = body(c, b, a, base, H, glass, 12, 0, s * x);
      roof(c, 'parapet', b, a, roofY, glass, true, 0, s * x, roofY - base); // tops too narrow for a reactor or most plant
    }
    corner(b / 2, x + a / 2 - 1, H, soft(c, b, a), x);
  } else {
    let roofY = body(c, w, w, lobby, split, glass, 12);
    columns(w, lobby, split);
    corner(w / 2, w / 2 - 1, split, soft(c, w, w));
    let top = w, from = lobby;
    if (split < H) {
      top = w * 0.78;
      from = roofY;
      roofY = body(c, top, top, roofY, H, glass);
      columns(top, split + 0.6, H);
    }
    roof(c, c.roof, top, top, roofY, glass, true, 0, 0, roofY - from);
  }
  c.g.userData.massing = kind === 'today' ? `today-${seed % 2 ? 82 : 76}${split < H ? '-set' : ''}` : kind;
}

// 3. Older buildings: one simple block of brick or weathered concrete with small deep windows, a heavy cornice,
// a fire escape down one side, a chimney, and the family's roofs (now and then a mansard).
function old(c) {
  const { kit, fw, f, H, seed, lit } = c, wall = kit.windows(seed, lit, true, 'old'), d = fw * (0.72 + (seed % 3) * 0.1);
  part(c.g, box(fw * 0.9, H, d, 1), wall, 0, H / 2, 0);
  part(c.g, box(fw * 0.9 + 1, 0.8, d + 1, 1), kit.concrete(palette.roseGrey), 0, H + 0.4, 0); // cornice
  if (f >= 3) { // fire escape: a landing per floor and a ladder, on the -z face
    const { steel } = c.m, x = (seed % 2 ? 1 : -1) * fw * 0.2;
    for (let y = F; y < H - 0.5; y += F) part(c.d, box(3, 0.1, 1.2, 0), steel, x, y, -d / 2 - 0.6);
    part(c.d, box(0.4, H - F, 0.08, 0), steel, x + 1.3, (H + F) / 2, -d / 2 - 1.15);
  }
  roof(c, c.roof, fw * 0.9, d, H + 0.8, wall, false);
  if (c.roof !== 'mansard') part(c.g, box(1, 2.4, 1, 0), kit.concrete(palette.brick), -fw * 0.3, H + 2, d * 0.25); // chimney
}

// 4. Luxury towers: a glass lobby, two or three tiers stepping back with planted terraces, tall glass, and the
// family's roofs (terraces, stepped tops, distinctive crowns). Or one of four other massings (MASSINGS): the same
// tiers leaning to one corner, slender L tiers, rectangular tiers each turned 90 degrees on the one below, or a
// tapered top. Each keeps within today's footprint and about today's glass area.
function luxury(c) {
  const { kit, fw, H, seed, lit } = c, glass = kit.windows(seed, lit, false, 'luxury'), lobby = 2 * F;
  const n = MASSINGS.luxury.length, kind = MASSINGS.luxury[c.mass % n], [sx, sz] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][Math.floor(c.mass / n)];
  vol(c, fw * 0.95, fw * 0.95, 0, lobby, kit.windows(3, lit, true, 'shop'), 0, 0, 0.6, palette.gunmetal);
  const level = (y, frac, last) => (last ? H : Math.min(H - F, y + Math.max(1, Math.round(((H - lobby) * frac) / F)) * F));
  c.g.userData.massing = kind === 'today' ? `today-${seed % 2 ? 3 : 2}` : kind;
  if (kind === 'turned') { // [frac, w, d]: each tier's long side across the one below's
    const tiers = seed % 2 ? [[0.55, 0.86, 0.7], [0.27, 0.56, 0.84], [0.18, 0.7, 0.36]] : [[0.65, 0.86, 0.66], [0.35, 0.52, 0.84]];
    let y = lobby, from = lobby, w = 0, d = 0;
    tiers.forEach(([frac, tw, td], k) => {
      const y1 = level(y, frac, k === tiers.length - 1);
      if (k) terrace(c, w, d, y, 0, 0, 0, [-1, 1], w > d); // planters on the edges the tier above leaves free
      [w, d, from] = [fw * tw, fw * td, y];
      y = vol(c, w, d, y, Math.max(y1, y + F), glass, 0, 0, 0.3, palette.gunmetal);
    });
    roof(c, c.roof, w, d, y, glass, true, 0, 0, y - from);
    return;
  }
  if (kind === 'taper') { // a body to about half its height, then up to five steps narrowing to a slim top
    let w = fw * 0.86, from = lobby, y = vol(c, w, w, lobby, level(lobby, 0.58, false), glass, 0, 0, 0.3, palette.gunmetal);
    const steps = Math.max(1, Math.min(5, Math.floor((H - y) / (F + 0.6))));
    for (let k = 0; k < steps; k++) { // each step at least a storey, the last ending at H
      const y1 = k === steps - 1 ? H : Math.min(H - (steps - 1 - k) * (F + 0.6), y + Math.max(1, Math.round((H - y) / (steps - k) / F)) * F);
      [w, from] = [fw * (0.8 - (0.34 * k) / Math.max(1, steps - 1)), y];
      y = vol(c, w, w, y, Math.max(y1, y + F), glass, 0, 0, 0.3, palette.gunmetal);
    }
    roof(c, c.roof, w, w, y, glass, true, 0, 0, y - from);
    return;
  }
  const tiers = seed % 2 ? [[0.55, 0.88], [0.27, 0.72], [0.18, 0.56]] : [[0.65, 0.86], [0.35, 0.64]];
  if (kind === 'ell') { // each tier an L: a bar along its -z side and an arm up its -x side, outer faces flush
    c.straight = true; // L tiers are boxes (rooms)
    let y = lobby, from = lobby, s = 0, o = 0;
    tiers.forEach(([frac, scale], k) => {
      const y1 = level(y, frac, k === tiers.length - 1);
      [s, from] = [fw * scale, y];
      const t = s * 0.5;
      o = Math.max(0, fw * 0.84 - s) / 2; // pushed toward the -x, -z corner
      y = rooms(c, [[s, t, -o, -o - (s - t) / 2], [t, s - t, -o - (s - t) / 2, -o + t / 2, true]], y, Math.max(y1, y + F), glass, palette.gunmetal);
    });
    roof(c, c.roof, s, s * 0.5, y, glass, true, -o, -o - s / 4, y - from);
    return;
  }
  // today's, or offset: the upper tiers flush with the first on the corner's two faces
  const lean = kind === 'offset';
  let y = lobby, w = fw * 0.88, from = lobby, x = 0, z = 0;
  tiers.forEach(([frac, scale], k) => {
    const nw = fw * scale, y1 = level(y, frac, k === tiers.length - 1);
    const [nx, nz] = lean ? [(sx * Math.max(0, fw * 0.84 - nw)) / 2, (sz * Math.max(0, fw * 0.84 - nw)) / 2] : [0, 0];
    if (y > lobby) terrace(c, w, w, y, lean ? 0 : w - 1.5, x, z, lean ? [-sz] : [-1, 1]);
    [w, x, z, from] = [nw, nx, nz, y];
    y = vol(c, w, w, y, Math.max(y1, y + F), glass, x, z, 0.3, palette.gunmetal);
  });
  roof(c, c.roof, w, w, y, glass, true, x, z, y - from);
}

// 5. Industrial: a hall with high strip windows, a sawtooth roof on low halls (the family's utility roofs on the
// rest), external pipes up a face and over the roof, an exposed steel frame and sometimes a stack.
function industrial(c) {
  const { kit, fw, f, H, seed, lit, rand } = c, wall = kit.windows(seed, lit, true, 'industrial');
  const w = fw * 0.94, d = fw * 0.78, steel = kit.steel(palette.slate, 0.5), pipes = c.m.pipe;
  part(c.g, box(w, H, d, 1), wall, 0, H / 2, 0);
  if (f <= 3) { // sawtooth roof
    for (let k = 0; k < 3; k++) {
      part(c.g, box(w / 3 + 0.2, 0.25, d, 0), kit.mat('box_profile_metal_sheet', palette.gunmetal), -w / 3 + k * (w / 3), H + 1.2, 0).rotation.z = 0.55;
      if (lit) part(c.g, box(0.1, 1.4, d - 1, 0), kit.glow(palette.warmWindow, 0.8), -w / 3 + k * (w / 3) + 1.6, H + 1, 0);
    }
  } else {
    part(c.g, box(w + 0.3, 0.5, d + 0.3, 1), kit.steel(palette.charcoal), 0, H + 0.25, 0);
    roof(c, c.roof, w, d, H + 0.5, wall, false, 0, 0, H + 0.5);
  }
  // Exposed frame on the +z face: columns and one brace per bay.
  for (let k = 0; k <= 3; k++) part(c.g, box(0.45, H, 0.45, 0), steel, -w / 2 + (k * w) / 3, H / 2, d / 2 + 0.3);
  for (let k = 0; k < 3; k++) {
    const len = Math.hypot(w / 3, H);
    part(c.d, box(len, 0.2, 0.2, 0), c.m.steel, -w / 2 + (k + 0.5) * (w / 3), H / 2, d / 2 + 0.3).rotation.z = Math.atan2(H, w / 3) * (k % 2 ? 1 : -1);
  }
  // Indicator lamps along the frame on lit halls of every other seed: a working section.
  if (lit && seed % 2) for (let k = 0; k <= 3; k++) warningLamp(kit, c.g, -w / 2 + (k * w) / 3, H - 0.6, d / 2 + 0.6);
  // Pipes up the -x face and across the roof.
  for (const [z, r] of [[-d * 0.25, 0.3], [d * 0.1, 0.2]]) pipe(kit, c.d, [[-w / 2 - 0.5, 0.4, z], [-w / 2 - 0.5, H + 1, z], [w * 0.2, H + 1, z]], r, pipes, 8);
  if (seed % 3 === 0) {
    part(c.g, cyl(0.6, 0.9, H + 12, 10), kit.concrete(palette.slate), w * 0.35, (H + 12) / 2, -d * 0.3);
    if (lit) part(c.g, new THREE.SphereGeometry(0.3, 8, 6), kit.warning(), w * 0.35, H + 12.3, -d * 0.3);
  }
}

// 6. Megastructures: layered sections stepping in and out off-centre, lit seams between them, an exoskeleton up
// one face, mixed homes and offices, the family's roofs and billboards; the city links neighbouring ones with
// skybridges.
function mega(c) {
  const { kit, fw, f, H, seed, lit } = c, frame = kit.trim(palette.gunmetal), seam = kit.glow(seed % 2 ? palette.neonCyan : c.warm, 1.6);
  const trim = kit.trim(palette.slate);
  podium(kit, c.g, c.rand, lit, c.warm, fw);
  const layers = 3 + (seed % 2), base = 2 * F, per = Math.max(2, Math.floor((f - 2) / layers));
  let y = base, top, from = base;
  for (let k = 0; k < layers; k++) {
    const y1 = k === layers - 1 ? H : y + per * F, scale = [0.9, 0.76, 0.86, 0.7][(k + seed) % 4];
    const ox = ((k + seed) % 3 - 1) * 0.8, w = fw * scale, d = fw * (scale - 0.06);
    const wall = kit.windows((seed + k) % 6, lit, k % 2 === 0, k % 2 ? 'office' : 'residential');
    top = { w, d, ox, wall, glass: k % 2 === 1 };
    from = y;
    y = vol(c, w, d, y, y1, wall, ox, 0, 0.6);
    const r = soft(c, w, d);
    const h = y - from - 0.8, mid = from + h / 2 + 0.25;
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const x = ox + side * (w / 2 - 0.48), z = end * (d / 2 - 0.48);
        part(c.g, box(1.24, h, 1.24, 0), trim, x, mid, z);
        part(c.g, box(0.92, h, 0.92, 0), frame, x + side * 0.27, mid, z + end * 0.27);
      }
    }
    if (lit && k < layers - 1) part(c.g, r ? prism(w + 0.7, 0.18, d + 0.7, r + 0.35) : box(w + 0.7, 0.18, d + 0.7, 0), seam, ox, y - 0.25, 0);
  }
  // Exoskeleton: two columns up the +x face, braced at every layer.
  for (const z of [-fw * 0.3, fw * 0.3]) part(c.g, box(0.8, H - base, 0.8, 0), frame, fw * 0.47, (H + base) / 2, z);
  for (let yy = base + per * F; yy < H; yy += per * F) part(c.d, box(0.4, 0.4, fw * 0.6, 0), c.m.steel, fw * 0.47, yy, 0);
  const free = roof(c, c.roof, top.w, top.d, y, top.wall, top.glass, top.ox, 0, y - from);
  dress({ kit, g: c.g, rand: c.rand, lit, warm: c.warm, H, y: base, w: fw * 0.86, tall: true, bz: soft(c, 1, 1) ? 0 : undefined }, f, y, free);
}

