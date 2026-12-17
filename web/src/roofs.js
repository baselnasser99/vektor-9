// Rooftops for the building families (families.js): what sits on a building's roof, from its family and height.
// Each family has four roof types it can use; which one a building gets steps through that list by tile position
// (col + 2 x row), so no two neighbouring buildings of one family share a roof type, and stays fixed while the
// building stands. The seed only sizes and places the parts. Roofs are flat and modern: parapets, plant rooms,
// stepped crowns, cooling units, masts, terraces and utility gear, in the facade's own materials; the only sloped
// roof is a flat-topped mansard on the odd old building. Small parts go to the near-camera detail layer (c.d).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { palette } from './palette.js';
import { box, cyl, part, prism, rng } from './geometry.js';
import { F } from './world.js';
import { warningLamp } from './parts.js';
import { commSpire, reactorRoof } from './rooftech.js';

const AVIATION = 24; // floors from which a tower carries red aviation lamps on two roof corners

// Roof types per family; tall buildings (16+ floors) use the second list.
const CHOICES = {
  apartment: [['parapet', 'hvac', 'terrace', 'utility'], ['penthouse', 'terrace', 'hvac', 'antenna']],
  office: [['penthouse', 'hvac', 'parapet', 'antenna'], ['stepped', 'penthouse', 'crown', 'antenna']],
  old: [['parapet', 'utility', 'parapet', 'hvac'], ['parapet', 'utility', 'hvac', 'utility']],
  luxury: [['terrace', 'stepped', 'crown', 'penthouse'], ['terrace', 'stepped', 'crown', 'penthouse']],
  industrial: [['utility', 'hvac', 'utility', 'parapet'], ['utility', 'hvac', 'utility', 'parapet']],
  mega: [['antenna', 'penthouse', 'crown', 'hvac'], ['antenna', 'penthouse', 'crown', 'hvac']],
};
const OFFSET = { apartment: 0, office: 1, old: 2, luxury: 3, industrial: 1, mega: 2 }; // so families do not line up

// The roof type for a building: its family's list, stepped by tile position. A historic old building (one in nine,
// 4 to 12 floors) gets a mansard instead, and some towers an energy reactor (reactorType).
export function roofType(family, t, slot) {
  if (family === 'old' && t.f >= 4 && t.f <= 12 && t.s % 9 === 0) return 'mansard';
  const core = reactorType(family, t);
  if (core) return core;
  const list = CHOICES[family][t.f >= 16 ? 1 : 0];
  return list[(slot + OFFSET[family]) % list.length];
}

// Energy reactors (rooftech.js) on towers of 8+ floors, picked by a hash of the tile so nothing else about the
// building changes: about 70% keep an ordinary dark crown, 20% an integrated mid-size reactor, 8% a larger
// industrial one and 2% a landmark one (22+ floors; else industrial). A quarter of the industrial halls carry the
// industrial kind; old buildings never. Roofs too small for a kind get a smaller one, or none (rooftech.js).
const REACTOR = { none: 0.7, mid: 0.2, industrial: 0.08 }; // the rest: landmark
function reactorType(family, t) {
  const u = rng(t.s * 131 + 17)();
  if (family === 'industrial') return u < 0.25 ? 'coreIndustrial' : null;
  if (family === 'old' || t.f < 8 || u < REACTOR.none) return null;
  if (u < REACTOR.none + REACTOR.mid) return 'coreMid';
  if (u < REACTOR.none + REACTOR.mid + REACTOR.industrial || t.f < 22) return 'coreIndustrial';
  return 'coreLandmark';
}

// Builds the roof on a top volume w x d whose roof is at height y, centred at (x, z). wall: the facade material, for
// parts that are more building; glass: whether that facade is a curtain wall; below: how far the top volume's walls
// reach down from the roof (a reactor's ribs and conduits stay on them). Returns whether the middle of the roof is
// left free (for a billboard).
export function roof(c, type, w, d, y, wall, glass, x = 0, z = 0, below = 0) {
  // On a rounded top (families.js soft, radius k), the roof's parts stand on the rectangle inside its curve, so none
  // overhangs; its choices (reactor kind, accent) still go by the full top, so a curve changes no other choice.
  const args = [w, d, y, wall, glass, x, z, below], k = c.soft?.(w, d) ?? 0, full = [w, d];
  [w, d] = [w - 0.7 * k, d - 0.7 * k]; // its corners a little inside the arc, so a coping's lip stays on it
  const g = new THREE.Group(), small = new THREE.Group();
  g.position.set(x, y, z);
  small.position.set(x, y, z);
  c.g.add(g);
  c.d.add(small);
  const r = { ...c, g, d: small, w, d2: d, full, radius: k, wall, glass, below, edge: glass ? c.kit.trim(palette.charcoal) : c.kit.concrete(palette.gunmetal) };
  if (c.f >= AVIATION) for (const s of [-1, 1]) lamp(r, s * (w / 2 - 0.3), 1.2, s * (d / 2 - 0.3));
  accent(r, y);
  const free = ROOFS[type](r);
  // So a skyline crown (crowns.js) can take this roof's place later, built from the same call.
  g.userData.roof = { c, type, args, free, detail: small };
  return free;
}

// Architectural light on a few lit buildings of 10+ floors, picked by a hash of the building (not the seeded
// random, so nothing else about the building changes): about one in eight gets a thin strip round its roof edge,
// most crimson, now and then magenta or cyan; the crimson ones of 28 floors or more also get a light line up one
// corner.
// The strips use materials the city already has (the warning lamp's crimson, the mega towers' cyan seams), so
// they merge into existing draw calls; magenta adds one.
function accent(r, y) {
  if (!r.lit || r.f < 10) return;
  const h = Math.abs(Math.sin(r.H * 12.9898 + r.full[0] * 78.233 + r.full[1] * 3.71) * 43758.5453) % 1;
  if (h > 0.125) return;
  const glow = h < 0.08 ? r.kit.warning() : h < 0.1 ? r.kit.glow(palette.neonMagenta, 1.2) : r.kit.glow(palette.neonCyan, 1.6);
  for (const s of [-1, 1]) {
    part(r.g, box(r.w, 0.16, 0.14, 0), glow, 0, 0.1, s * (r.d2 / 2 + 0.05));
    part(r.g, box(0.14, 0.16, r.d2, 0), glow, s * (r.w / 2 + 0.05), 0.1, 0);
  }
  if (r.f >= 28 && h < 0.08) part(r.g, box(0.22, y * 0.45, 0.22, 0), glow, r.w / 2 + 0.08, -y * 0.225, r.d2 / 2 + 0.08);
}

// ---- parts -------------------------------------------------------------------------------------------------------

// A warning lamp on lit buildings only, on machinery, masts and tall corners; s m across (0.35 m since exchange item
// 038a, 0.7 before), lowered so its bottom stays where the 0.7 m lamp's was, on its mount.
export const ROOF_LAMP = 0.35;
export function lamp(r, x, y, z, s = ROOF_LAMP) {
  if (r.lit) warningLamp(r.kit, r.g, x, y - (0.7 - s) / 2, z, s);
}

// A parapet: a low wall round the roof edge, in the facade's edge material.
function parapet(r, h = 1, w = r.w, d = r.d2) {
  for (const s of [-1, 1]) {
    part(r.g, box(w, h, 0.3, 0), r.edge, 0, h / 2, s * (d / 2 - 0.15));
    part(r.g, box(0.3, h, d - 0.6, 0), r.edge, s * (w / 2 - 0.15), h / 2, 0);
  }
}

// A thin glowing seam round a w x d edge at height y (no plate: a lit plate reads as a bright platform from above).
function rim(r, w, d, y, mat) {
  for (const s of [-1, 1]) {
    part(r.g, box(w, 0.12, 0.1, 0), mat, 0, y, s * (d / 2));
    part(r.g, box(0.1, 0.12, d, 0), mat, s * (w / 2), y, 0);
  }
}

// Shared folded steel lip and swept rotor. Both sit on the dark top plate.
function fanParts(radius) {
  const lip = new THREE.LatheGeometry([
    new THREE.Vector2(radius, 0), new THREE.Vector2(radius * 0.91, 0.16),
    new THREE.Vector2(radius * 0.79, 0.16), new THREE.Vector2(radius * 0.76, 0),
  ], 10);
  const vertices = [];
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    for (const [r, angle] of [[0, a], [0.72, a + 0.7], [0.64, a]]) {
      vertices.push(radius * r * Math.cos(angle), 0.025, radius * r * Math.sin(angle));
    }
  }
  const rotor = new THREE.BufferGeometry();
  rotor.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  rotor.setAttribute('uv', new THREE.Float32BufferAttribute(vertices.filter((_, i) => i % 3 !== 1), 2));
  rotor.computeVertexNormals();
  rotor.setIndex(Array.from({ length: 18 }, (_, i) => i));
  const trim = mergeGeometries([lip.translate(0.16, 1.16, 0), rotor.translate(0.16, 1.16, 0)]);
  const shell = mergeGeometries([
    box(1.86, 1.04, 1.46, 0).clone().translate(0, 0.52, 0),
    box(2, 0.12, 1.6, 0).clone().translate(0, 1.1, 0),
  ]);
  return { shell, trim };
}

const fan = fanParts(0.69);

// Packaged cooling units with a fan on top, in a row along x from x0, n of them.
function coolers(r, n, x0, z, step = 2.4) {
  const { steel, slab } = r.m;
  for (let k = 0; k < n; k++) {
    const x = x0 + k * step;
    part(r.d, fan.shell, steel, x, 0, z);
    part(r.d, fan.trim, slab, x, 0, z).rotation.y = (r.seed + k) % 2 ? 0 : Math.PI;
  }
}

// A box of plant h tall standing at height oy: solid below, louvres above, a cap.
function plantRoom(r, pw, pd, h, ox = 0, oz = 0, oy = 0) {
  const { kit } = r;
  part(r.g, box(pw, h * 0.45, pd, 0), r.glass ? kit.steel(palette.gunmetal, 0.6) : kit.concrete(palette.slate), ox, oy + h * 0.225, oz);
  part(r.g, box(pw - 0.2, h * 0.55, pd - 0.2, 0), kit.mat('metal_grate_rusty', palette.gunmetal), ox, oy + h * 0.725, oz);
  part(r.g, box(pw + 0.3, 0.3, pd + 0.3, 0), kit.steel(palette.charcoal), ox, oy + h + 0.15, oz);
}

// A box w x d at the bottom narrowing to k of that at the top, h tall: a mansard's slopes with a flat top.
function frustum(w, d, h, k) {
  const geo = new THREE.BoxGeometry(w, h, d), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
  geo.computeVertexNormals();
  return geo;
}

// A wedge w x d, h tall on its +z edge and low on its -z edge, its base at y 0.
function wedge(w, d, h, low) {
  const geo = new THREE.BoxGeometry(w, h, d), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) > 0 ? (p.getZ(i) > 0 ? h : low) : 0);
  geo.computeVertexNormals();
  return geo;
}

// Skyline crowns (crowns.js picks the towers and their parameters): up to 15 m or 12% of the wall height above the
// top floor, whichever is less. Their light is one of three glows the city already draws (stepped roofs' seam, mega
// seams, the industrial kit's amber), the tower's own for every kind, so they merge into existing draw calls; dark
// when the tower is (r.lit). Static: nothing moves.
export const crownCap = (H) => Math.min(15, 0.12 * H);
const LIGHTS = [[palette.coreBlood, 1.4], [palette.neonCyan, 1.6], [palette.agedAmber, 1]];
// r.crown: { tint, h, share, u } (crowns.js crownKind): its height as a share of the room under the cap, its
// footprint as a share of the top (kept inside the parapet), and four uniforms each kind reads its own way.
function crownOf(r) {
  const { kit } = r, p = r.crown ?? { tint: 0, h: 1, share: 0.8, u: [0.5, 0.5, 0.5, 0.5] };
  parapet(r, 0.8); // the aviation lamps' perch, as on the ordinary roofs; everything else stays inside it
  const room = r.H + crownCap(r.H) - r.g.position.y - 0.1;
  return { ...p, a: Math.max(Math.min(room, 3), room * p.h), W: Math.min(r.w * p.share, r.w - 1.6), D: Math.min(r.d2 * p.share, r.d2 - 1.6),
    glow: r.lit && kit.glow(...LIGHTS[p.tint]), frame: kit.steel(palette.gunmetal, 0.4), dark: kit.steel(palette.charcoal, 0.5) };
}
// A mast from y0 to y1 (radius rb at the foot, rt at the top) with a lit tip of size t, at (x, z).
function mast(r, { frame, glow }, x, z, y0, y1, rb, rt, t) {
  part(r.g, cyl(rt, rb, y1 - y0 - t, 6), frame, x, (y0 + y1 - t) / 2, z);
  if (glow) part(r.g, box(t, t, t, 0), glow, x, y1 - t / 2, z);
}

// A reactor roof of that kind, or the fallback roof type where the roof is too small for any; never free.
const reactor = (r, kind, fallback) => (reactorRoof(r, kind) ? false : ROOFS[fallback](r));

// ---- the roof types ----------------------------------------------------------------------------------------------

const ROOFS = {
  // Flat roof behind a parapet, a few units and a hatch.
  parapet(r) {
    parapet(r);
    coolers(r, 1 + (r.seed % 2), -r.w / 4, -r.d2 / 4);
    part(r.d, box(1, 0.8, 1, 0), r.m.steel, r.w / 4, 0.4, r.d2 / 4); // roof hatch
    return true;
  },
  // A mechanical penthouse set to one side, louvred, with exhaust fans on top.
  penthouse(r) {
    parapet(r, 0.8);
    const pw = r.w * 0.55, pd = r.d2 * 0.5, side = r.seed % 2 ? 1 : -1, h = 1.6 * F;
    plantRoom(r, pw, pd, h, side * (r.w - pw) * 0.25, -side * (r.d2 - pd) * 0.2);
    if (r.seed % 2 === 0) lamp(r, side * (r.w - pw) * 0.25 + pw / 2, h + 0.45, -side * (r.d2 - pd) * 0.2 + pd / 2); // fan plant
    for (const k of [-1, 1]) part(r.d, cyl(0.6, 0.6, 0.8, 6), r.m.steel, side * (r.w - pw) * 0.25 + k * pw * 0.25, h + 0.7, 0);
    return false;
  },
  // Two or three storeys stepping in, in the facade's own material, a plant room on the last.
  stepped(r) {
    let w = r.w, d = r.d2, y = 0;
    for (let k = 0; k < 2 + (r.seed % 2); k++) {
      w *= 0.76;
      d *= 0.76;
      part(r.g, box(w, F, d, 1), r.wall, 0, y + F / 2, 0);
      part(r.g, box(w + 0.3, 0.4, d + 0.3, 1), r.kit.steel(palette.charcoal), 0, y + F + 0.2, 0);
      y += F + 0.4;
    }
    plantRoom(r, w * 0.6, d * 0.6, F, 0, 0, y);
    if (r.lit) rim(r, w + 0.35, d + 0.35, y - 0.05, r.kit.glow(palette.coreBlood, 1.4)); // a thin lit seam round the last step
    return false;
  },
  // A field of cooling units in rows, behind a low parapet.
  hvac(r) {
    parapet(r, 0.7);
    const rows = Math.max(1, Math.floor((r.d2 - 2) / 2.6)), per = Math.max(1, Math.floor((r.w - 2) / 2.4));
    for (let k = 0; k < rows; k++) coolers(r, per, -(per - 1) * 1.2, -(rows - 1) * 1.3 + k * 2.6);
    if (r.seed % 3 === 0) lamp(r, -(per - 1) * 1.2 - 0.8, 1.35, -(rows - 1) * 1.3 - 0.6); // a unit's fault light
    return false;
  },
  // A communications spire (rooftech.js) beside an equipment shelter.
  antenna(r) {
    parapet(r, 0.8);
    const { kit } = r, h = 5 + (r.seed % 3) * 2.5, side = r.seed % 2 ? 1 : -1, mx = side * r.w * 0.2;
    part(r.g, box(r.w * 0.4, 2.6, r.d2 * 0.35, 0), kit.steel(palette.gunmetal, 0.6), -mx, 1.3, 0); // shelter
    commSpire(kit, r.lit, r.g, mx, 0, r.d2 * 0.2, h + 2, rng(r.s * 37 + 5));
    return false;
  },
  // A planted terrace: glass rail, planters along two sides, a glazed pavilion and a pergola.
  terrace(r) {
    const { kit } = r, { steel, slab, green } = r.m;
    for (const s of [-1, 1]) {
      part(r.d, box(r.w - 0.4, 0.08, 0.08, 0), steel, 0, 1.1, s * (r.d2 / 2 - 0.1));
      part(r.d, box(r.w * 0.7, 0.5, 0.7, 0), slab, 0, 0.25, s * (r.d2 / 2 - 0.7));
      part(r.d, box(r.w * 0.7 - 0.2, 0.35, 0.5, 0), green, 0, 0.67, s * (r.d2 / 2 - 0.7));
    }
    parapet(r, 0.4);
    const pw = r.w * 0.38, side = r.seed % 2 ? 1 : -1;
    part(r.g, box(pw, F * 0.9, r.d2 * 0.4, 0), kit.windows(r.seed, r.lit, false, 'luxury'), side * r.w * 0.22, F * 0.45, 0);
    part(r.g, box(pw + 0.4, 0.3, r.d2 * 0.4 + 0.4, 0), kit.steel(palette.charcoal), side * r.w * 0.22, F * 0.9 + 0.15, 0);
    for (let k = 0; k < 4; k++) part(r.d, box(0.15, 0.15, r.d2 * 0.35, 0), steel, -side * r.w * 0.2 + (k - 1.5) * 0.9, 2.6, 0); // pergola
    return false;
  },
  // Utility roof: water tanks on a steel frame, a cooling tower, ducts.
  utility(r) {
    parapet(r, 0.8);
    const { steel, slab } = r.m, side = r.seed % 2 ? 1 : -1;
    for (const k of [-1, 1]) {
      for (const [lx, lz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) part(r.d, box(0.15, 1.6, 0.15, 0), steel, side * r.w * 0.22 + lx, 0.8, k * r.d2 * 0.22 + lz);
    }
    for (const k of [-1, 1]) part(r.g, cyl(1.2, 1.2, 2.2, 8), r.kit.concrete(palette.gunmetal), side * r.w * 0.22, 2.7, k * r.d2 * 0.22);
    part(r.g, cyl(1.5, 2.1, 3.4, 10), r.kit.concrete(palette.slate), -side * r.w * 0.22, 1.7, 0); // cooling tower
    if (r.seed % 2) lamp(r, -side * r.w * 0.22 + 1.45, 3.5, 0);
    part(r.d, box(r.w * 0.4, 0.7, 0.7, 0), slab, 0, 0.35, r.d2 * 0.35); // duct
    return false;
  },
  // A distinctive crown, rare: a ring of tall fins, a halo roof floating on posts, or a top sliced at an angle.
  crown(r) {
    const { kit } = r, frame = kit.steel(palette.gunmetal, 0.4), accent = r.lit && kit.glow(palette.coreBlood, 1.4);
    const kind = r.seed % 3;
    if (kind === 0) { // fins
      const h = 2 * F, n = Math.max(3, Math.round(r.w / 1.5));
      for (let k = 0; k < n; k++) {
        const v = -r.w / 2 + (k + 0.5) * (r.w / n);
        for (const s of [-1, 1]) part(r.g, box(0.25, h, 0.9, 0), frame, v, h / 2, s * (r.d2 / 2 - 0.45));
      }
      plantRoom(r, r.w * 0.5, r.d2 * 0.5, F, 0, 0);
      if (accent) rim(r, r.w, r.d2, h, accent);
    } else if (kind === 1) { // halo roof on posts
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) part(r.g, box(0.5, 2 * F, 0.5, 0), frame, sx * r.w * 0.35, F, sz * r.d2 * 0.35);
      const k = r.radius, [fw, fd] = r.full; // on a rounded top the halo follows the curve, its lit edge the straight runs
      part(r.g, k ? prism(fw + 1.6, 0.5, fd + 1.6, k + 0.8) : box(r.w + 1.6, 0.5, r.d2 + 1.6, 1), frame, 0, 2 * F + 0.25, 0);
      plantRoom(r, r.w * 0.45, r.d2 * 0.45, F, 0, 0);
      if (accent && k) for (const s of [-1, 1]) {
        part(r.g, box(Math.max(0.1, fw - 2 * k), 0.12, 0.1, 0), accent, 0, 2 * F, s * (fd + 1.7) / 2);
        part(r.g, box(0.1, 0.12, Math.max(0.1, fd - 2 * k), 0), accent, s * (fw + 1.7) / 2, 2 * F, 0);
      } else if (accent) rim(r, r.w + 1.7, r.d2 + 1.7, 2 * F, accent);
    } else { // sliced: the top storeys cut at an angle, a glazed slope
      const h = 2 * F;
      part(r.g, box(r.w, h * 0.5, r.d2, 1), r.wall, 0, h * 0.25, 0);
      const slope = part(r.g, box(r.w, 0.4, Math.hypot(r.d2, h * 0.5), 0), kit.steel(palette.charcoal, 0.5), 0, h * 0.75, 0);
      slope.rotation.x = Math.atan2(h * 0.5, r.d2);
      if (accent) part(r.g, box(r.w + 0.1, 0.12, 0.12, 0), accent, 0, h * 0.5, r.d2 / 2);
    }
    return false;
  },
  // Energy reactors (rooftech.js), built into the top; ordinary plant where the roof is too small for one.
  coreMid: (r) => reactor(r, 'mid', 'hvac'),
  coreIndustrial: (r) => reactor(r, 'industrial', 'utility'),
  coreLandmark: (r) => reactor(r, 'landmark', 'hvac'),
  coreSignature: (r) => reactor(r, 'signature', 'hvac'), // the three signature towers (city.js)
  // Skyline crowns. Stepped: two to four storeys of the facade stepping in, a dark cap on each, a lit band under each.
  crownStepped(r) {
    const { a, W, D, glow, dark, u } = crownOf(r), n = Math.max(1, Math.min(2 + Math.floor(u[0] * 3), Math.floor(a / 2.4))), th = a / n;
    for (let j = 0; j < n; j++) {
      const f = 1 - ((0.25 + 0.25 * u[1]) * j) / Math.max(1, n - 1), [w, d] = [W * f, D * f];
      part(r.g, box(w, th - 0.3, d, 1), r.wall, 0, j * th + (th - 0.3) / 2, 0);
      part(r.g, box(w + 0.2, 0.3, d + 0.2, 1), dark, 0, j * th + th - 0.15, 0);
      if (glow) rim(r, w + 0.3, d + 0.3, j * th + th - 0.45, glow);
    }
    return false;
  },
  // Sloped: a dark top rising from one face to the other (either way), lit along its ridge and its sloping edges.
  crownSlope(r) {
    const { a, W, D, glow, dark, u } = crownOf(r), low = a * (0.15 + 0.35 * u[0]), s = u[1] < 0.5 ? 1 : -1;
    part(r.g, wedge(W, D, a, low), dark, 0, 0, 0).rotation.y = s < 0 ? Math.PI : 0;
    if (!glow) return false;
    part(r.g, box(W + 0.3, 0.25, 0.25, 0), glow, 0, a - 0.125, s * (D / 2 + 0.05));
    const tilt = Math.atan2(a - low, D), len = Math.hypot(D, a - low);
    for (const x of [-1, 1]) part(r.g, box(0.25, 0.25, len, 0), glow, x * (W / 2 + 0.08), (a + low) / 2, 0).rotation.x = -tilt * s;
    return false;
  },
  // Spire: one mast on a plant plinth, its thickness and the plinth's height and size its own, a lit tip and seam.
  crownSpire(r) {
    const k = crownOf(r), { a, W, D, glow, dark, u } = k, ph = 1 + 2 * u[0], ps = 0.35 + 0.3 * u[1];
    part(r.g, box(W * ps, ph, D * ps, 0), dark, 0, ph / 2, 0);
    mast(r, k, 0, 0, ph, a, 0.45 + 0.6 * u[2], 0.12, 1);
    if (glow) rim(r, W * ps + 0.3, D * ps + 0.3, ph - 0.3, glow);
    return false;
  },
  // Twin masts on a long plinth, one shorter, each with a lit tip.
  crownTwin(r) {
    const k = crownOf(r), { a, W, D, u } = k, ph = 1.2, along = u[0] < 0.5, [l, t] = along ? [W, D * 0.4] : [W * 0.4, D];
    part(r.g, box(l, ph, t, 0), k.dark, 0, ph / 2, 0);
    for (const [s, top] of [[-1, a], [1, ph + 1.5 + (a - ph - 1.5) * (0.55 + 0.3 * u[1])]]) {
      const x = along ? s * W * 0.32 : 0, z = along ? 0 : s * D * 0.32;
      const radius = Math.min(l / 2 - Math.abs(x), t / 2 - Math.abs(z), 1.4);
      mast(r, k, x, z, ph, top, radius, Math.min(radius, 0.36), 0.8);
    }
    return false;
  },
  // Antenna cluster: three to five thin masts of different heights on a plinth, each with a small lit tip.
  crownCluster(r) {
    const k = crownOf(r), { a, W, D, u } = k, ph = 1.4, m = 3 + Math.floor(u[0] * 3), rad = Math.min(W, D) * 0.2;
    part(r.g, box(W * 0.6, ph, D * 0.6, 0), k.dark, 0, ph / 2, 0);
    for (let j = 0; j < m; j++) {
      const ang = u[1] * 6.283 + (j * 6.283) / m, f = 0.5 + 0.5 * ((u[2] + j * 0.618) % 1);
      mast(r, k, Math.cos(ang) * rad, Math.sin(ang) * rad, ph, j === 0 ? a : ph + 1.5 + (a - ph - 1.5) * f, 0.2, 0.06, 0.5);
    }
    return false;
  },
  // Open frame: an exoskeleton of four posts and one to three rings of beams, lit nodes where they meet.
  crownFrame(r) {
    const { a, W, D, glow, frame, dark, u } = crownOf(r), [px, pz] = [W / 2 - 0.25, D / 2 - 0.25], rings = 1 + Math.floor(u[0] * 3);
    part(r.g, box(W * 0.45, 1.4, D * 0.45, 0), dark, 0, 0.7, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) part(r.g, box(0.45, a - 0.15, 0.45, 0), frame, sx * px, (a - 0.15) / 2, sz * pz);
    for (let j = 1; j <= rings; j++) {
      const y = Math.max(2, (a - 0.65) * (j / rings));
      for (const s of [-1, 1]) {
        part(r.g, box(W - 0.9, 0.4, 0.4, 0), frame, 0, y, s * pz);
        part(r.g, box(0.4, 0.4, D - 0.9, 0), frame, s * px, y, 0);
        if (glow) for (const t of [-1, 1]) part(r.g, box(0.8, 0.8, 0.8, 0), glow, s * px, y, t * pz);
      }
    }
    return false;
  },
  // Lantern: a dark box lit through three to seven slats a face (their width its own) or by horizontal bands, under a
  // flat, stepped or sloped cap (from above it reads as a roof, not a bright platform), on a plinth.
  crownLantern(r) {
    const { a, W, D, glow, frame, dark, u } = crownOf(r), cap = Math.floor(u[3] * 3), ch = [0.5, 0.9, 1.4][cap];
    const h = a - 0.8 - ch, [lw, ld] = [W * 0.6, D * 0.6], y = 0.8 + h / 2;
    part(r.g, box(W * 0.75, 0.8, D * 0.75, 0), dark, 0, 0.4, 0);
    part(r.g, box(lw, h, ld, 0), frame, 0, y, 0);
    if (glow && u[2] < 0.35) { // bands
      const n = 3 + Math.floor(u[0] * 3);
      for (let j = 0; j < n; j++) rim(r, lw + 0.3, ld + 0.3, 0.8 + (h * (j + 0.5)) / n, glow);
    } else if (glow) {
      const n = 3 + Math.floor(u[0] * 5);
      for (const [len, other, along] of [[lw, ld, true], [ld, lw, false]]) {
        const sw = Math.min(0.2 + 0.3 * u[1], (0.4 * len) / n); // at most 40% of the face lit, so the slats never merge into a slab
        for (let j = 0; j < n; j++) {
          const v = -len / 2 + (j + 0.5) * (len / n);
          for (const s of [-1, 1]) part(r.g, along ? box(sw, h - 0.6, 0.1, 0) : box(0.1, h - 0.6, sw, 0), glow, along ? v : s * (other / 2 + 0.05), y, along ? s * (other / 2 + 0.05) : v);
        }
      }
    }
    const top = 0.8 + h;
    if (cap === 2) part(r.g, wedge(W * 0.75, D * 0.75, ch, 0.4), dark, 0, top, 0);
    else {
      part(r.g, box(W * 0.75, 0.5, D * 0.75, 0), dark, 0, top + 0.25, 0);
      if (cap === 1) part(r.g, box(W * 0.45, 0.4, D * 0.45, 0), dark, 0, top + 0.7, 0);
    }
    return false;
  },
  // Stepped pyramid: four to six dark steps narrowing to a point, a lit ridge round every step's edge.
  crownPyramid(r) {
    const { a, W, D, glow, dark, frame, u } = crownOf(r), m = 4 + Math.floor(u[0] * 3), sh = a / m, mat = u[1] < 0.5 ? dark : frame;
    for (let j = 0; j < m; j++) {
      const f = 1 - (0.85 * j) / m, [w, d] = [W * f, D * f];
      part(r.g, box(w, sh, d, 0), mat, 0, j * sh + sh / 2, 0);
      if (glow) rim(r, w + 0.25, d + 0.25, j * sh + sh - 0.1, glow);
    }
    return false;
  },
  // Ring deck: an open platform on four posts round a core, a lit rim round its edge, a small pavilion on top.
  crownDeck(r) {
    const { a, W, D, glow, frame, dark, u } = crownOf(r), dy = Math.max(2, a * (0.5 + 0.25 * u[0])), [px, pz] = [W / 2 - 0.4, D / 2 - 0.4];
    part(r.g, box(W * 0.3, dy, D * 0.3, 0), dark, 0, dy / 2, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) part(r.g, box(0.4, dy, 0.4, 0), frame, sx * px, dy / 2, sz * pz);
    part(r.g, box(W, 0.4, D, 0), dark, 0, dy + 0.2, 0);
    if (glow) rim(r, W + 0.3, D + 0.3, dy + 0.2, glow);
    const ph = Math.min(2.6, a - dy - 0.4);
    if (ph > 0.6) part(r.g, box(W * (0.3 + 0.2 * u[1]), ph, D * (0.3 + 0.2 * u[1]), 0), frame, 0, dy + 0.4 + ph / 2, 0);
    return false;
  },
  // Mansard: steep slate sides to a flat top, with dormers; the one sloped roof, on historic old buildings.
  mansard(r) {
    const { kit } = r, h = 1.4 * F, slate = kit.steel(palette.gunmetal, 0.7);
    part(r.g, frustum(r.w, r.d2, h, 0.6), slate, 0, h / 2, 0);
    for (const s of [-1, 1]) for (const k of [-1, 1]) part(r.g, box(1.2, 1.5, 1, 0), kit.windows(r.seed, r.lit, true, 'old'), k * r.w * 0.22, h * 0.4, s * r.d2 * 0.36);
    part(r.g, box(r.w * 0.6, 0.3, r.d2 * 0.6, 0), kit.steel(palette.charcoal), 0, h + 0.15, 0);
    return false;
  },
};
