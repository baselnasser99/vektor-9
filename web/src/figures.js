// The people's figure kit (people.js places and drives them): a modular, low-poly human built in code from
// tapered boxes, short tubes and a small sphere for the head, at real scale (about 1.75 m, scaled per person).
// Every person is a shared body (legs, pelvis, neck, head, hands, a phone) plus one top (jacket, hoodie, long coat,
// corporate coat, suit, workwear, streetwear, patrol armour), one head (hair, cap, hood, helmet, hard hat) and a
// few accessories (backpack, messenger bag, mask, visor, earpiece, cybernetic arm). Each module is one instanced
// draw per level of detail, so the crowd costs a few dozen draws however many people there are.
//
// Animation is procedural and runs on the GPU: every vertex knows its bone (thigh, shin, upper arm, ...) and the
// vertex shader bends the limbs from a handful of numbers per person (walk phase and amount, device, talking,
// sitting, head turn), read from one float texture the CPU rewrites each frame. Colours come from the vertex's
// slot (skin, top, bottom, ...) and the person's colour indices, so outfits vary without new geometry.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { palette } from './palette.js';

// Joints of the rest pose, in metres (feet at 0, facing +z). The shader uses the same numbers.
const HX = 0.095, HY = 0.92, KY = 0.5, SX = 0.215, SY = 1.41, EY = 1.12, NY = 1.5, WY = 1.0;
const B = { pelvis: 0, torso: 1, head: 2, uarmL: 3, farmL: 4, uarmR: 5, farmR: 6, thighL: 7, shinL: 8, thighR: 9, shinR: 10, skirtL: 11, skirtR: 12 };
const S = { skin: 0, top: 1, bottom: 2, shoe: 3, accent: 4, hair: 5, gear: 6, glow: 7, screen: 8, strip: 9, trim: 10 };
export const TEXELS = 7; // per person in the data texture (people.js writes them)

// Colours a person can wear, by name; people.js packs indices into this list.
export const COLOURS = ['clothBlack', 'clothCharcoal', 'clothGraphite', 'clothSlate', 'clothNavy', 'clothOlive', 'clothBrown',
  'clothSand', 'clothBone', 'clothOxblood', 'clothTeal', 'clothRust', 'workOrange', 'workYellow', 'reflective', 'gearSteel',
  'skinLight', 'skinFair', 'skinTan', 'skinBrown', 'skinDeep', 'hairBlack', 'hairBrown', 'hairAsh', 'hairBleach', 'hairRed',
  'coldCyan', 'coreScarlet', 'agedAmber', 'glare', 'charcoal', 'gunmetal', 'deepRed', 'clothMarine', 'clothPine', 'clothGarnet',
  'clothBurgundy', 'clothLeather', 'clothEmber',
  'clothObsidian', 'clothGunmetal', 'clothSteelBlue', 'clothCrimson', 'clothTitanium',
  'cyberCyan', 'neonRed', 'badgeAmber', 'iceWhite', 'mutedViolet'];
export const ROLE = { civilian: 0, corporate: 1, industrial: 2, wealthy: 3, security: 4 };
export const colour = (name) => COLOURS.indexOf(name);

// Shapes, top at y = 0 for limbs (they hang from their joint).
function slab(w0, w1, h, d0, d1 = d0) { // box tapering from w0 x d0 at the bottom to w1 x d1 at the top
  const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5;
    p.setXYZ(i, p.getX(i) * (w0 + (w1 - w0) * t), (t - 0.5) * h, p.getZ(i) * (d0 + (d1 - d0) * t));
  }
  return g;
}
const tube = (r0, r1, len, sides) => new THREE.CylinderGeometry(r0, r1, len, sides, 1, false).translate(0, -len / 2, 0);
const ball = (r, q) => new THREE.SphereGeometry(r, q.ws, q.hs);

// One module at one level of detail: its parts merged, each vertex tagged with its bone and colour slot.
function build(name, q) {
  const def = MODULES[name][1];
  const parts = [];
  const P = (geo, bone, slot, x, y, z, o = {}) => {
    if (o.fine && !q.fine) return;
    if (o.s) geo.scale(...o.s);
    if (o.rz) geo.rotateZ(o.rz);
    if (o.rx) geo.rotateX(o.rx);
    geo.translate(x, y, z);
    geo.deleteAttribute('uv');
    geo.computeVertexNormals(); // after the taper and scale; boxes keep a vertex per face, so they stay faceted
    const n = geo.attributes.position.count;
    geo.setAttribute('aBone', new THREE.Float32BufferAttribute(o.joints ?? new Float32Array(n).fill(bone), 1));
    geo.setAttribute('aSlot', new THREE.Float32BufferAttribute(new Float32Array(n).fill(slot), 1));
    geo.setAttribute('aCut', new THREE.Uint8BufferAttribute(new Uint8Array(n).fill(o.cut ?? 0), 1));
    parts.push(geo);
  };
  if (q.blocks && patterns[name]) blockOutfit(P, q, name);
  else def(P, q);
  if (q.style) wardrobe(P, q, def);
  if (q.style && q.fine && (def === MODULES.hairShort[1] || def === MODULES.hairLong[1])) {
    P(profile(10, [[1.61, 0.16, 0.094, -0.065], [1.69, 0.222, 0.223, -0.012],
      [1.765, 0.163, 0.175, 0.012]]), B.head, S.hair, 0, 0, 0);
  }
  return parts.length ? mergeGeometries(parts) : null;
}

// Both sides of a limb pair: s = 1 is the person's left (+x), -1 the right.
const SIDES = [[1, B.thighL, B.shinL, B.uarmL, B.farmL, B.skirtL], [-1, B.thighR, B.shinR, B.uarmR, B.farmR, B.skirtR]];
const sleeves = (P, q, r, slot = S.top) => {
  for (const [s, , , ua, fa] of SIDES) {
    if (q.style && !q.blocks) {
      P(tube(r * 0.88, r * 0.87, 0.012, q.n), fa, S.trim, s * SX, 0.91, 0);
      P(tube(r * 1.17, r * 1.16, 0.105, 8), ua, S.accent, s * SX, 1.406, 0);
    }
    const paint = q.blocks ? { cut: CUT.sleeve } : {};
    // One bevel across the cap of the sleeve. The rig widens this same
    // shoulder for work suits and raises its outer edge for city security.
    const upper = q.blocks ? profile(8, [
      [-0.31, r * 1.7, r * 1.8], [-0.16, r * 2, r * 2.1], [-0.13, r * 2.12, r * 2.3],
      [-0.014, r * 2.12, r * 2.3], [0.023, r * 1.52, r * 1.68],
    ], true) : limb(q, r, r * 0.88, 0.31);
    P(upper, ua, slot, s * SX, SY + 0.03, 0, paint);
    P(limb(q, r * 0.86, r * 0.72, 0.27), fa, slot, s * SX, EY + 0.01, 0, paint);
  }
};
// Sections are [height, width, depth, forward offset]. Eight corners give
// four broad faces and four short chamfers on the box-shaped profiles.
const chamfer = [0.68, 1, 1, 0.68, -0.68, -1, -1, -0.68];
function profile(n, rings, bevel = false) {
  const xyz = [], indices = [];
  rings.forEach(([y, w, d, z = 0], j) => {
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * i / n;
      const u = bevel ? chamfer[i] : Math.sin(a);
      const v = bevel ? chamfer[(i + 2) % 8] : Math.cos(a);
      xyz.push(w * u / 2, y, z + d * v / 2);
      const k = j * n + i, next = j * n + (i + 1) % n;
      if (j) indices.push(k - n, next - n, k, k, next - n, next);
    }
  });
  const t = (rings.length - 1) * n;
  for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, t, t + i, t + i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setIndex(indices);
  return g;
}

// Optional pieces stay inside the same instanced module. The vertex shader
// selects a cut per person without splitting a draw by outfit or body type.
const CUT = {
  bun: 1, tie: 2, brim: 3, hair: 4, sleeve: 5, boot: 6, pack: 7, trouser: 8, metal: 9,
  jacket: 10, hoodie: 11, longcoat: 12, corpcoat: 13, suit: 14, workwear: 15, street: 16, armor: 17, lens: 18, collar: 19, glove: 20,
};
function wardrobe(P, q, def) {
  if (!q.blocks) return;
  const n = q.fine ? 8 : 5;
  if (def === MODULES.cap[1]) {
    P(tube(0.055, 0.205, 0.104, 10), B.head, S.gear, 0, 1.787, 0, { cut: CUT.brim });
  }
  if ([MODULES.hairShort, MODULES.hairLong, MODULES.cap].some((m) => def === m[1])) {
    P(ball(0.073, { ws: 7, hs: 4 }), B.head, S.hair, 0, 1.735, -0.098, { cut: CUT.bun });
    P(profile(n, [[1.415, 0.064, 0.084, -0.21], [1.59, 0.103, 0.106, -0.155], [1.693, 0.077, 0.1, -0.098]]),
      B.head, S.hair, 0, 0, 0, { cut: CUT.tie });
  }
  if ([MODULES.hood, MODULES.helmet, MODULES.hardhat, MODULES.patrolHelmet].some((m) => def === m[1])) {
    for (const s of [-1, 1]) P(tube(0.029, 0.014, 0.15, 5), B.head, S.hair, s * 0.083, 1.64, 0.043, { cut: CUT.hair });
  }
}

function limb(q, r, end, length) {
  if (!q.style || !q.fine) return tube(r, end, length, q.n);
  return profile(8, [[-length, end * 1.8, end * 1.9], [-length * 0.38, r * 2, r * 2.18],
    [-0.045, r * 2.08, r * 2.1], [0, r * 1.45, r * 1.5]]);
}

// One tapered box, open underneath. The intermediate rows let the waist
// follow the torso while the bottom corners follow the two thigh pivots.
const patterns = {
  // shoulder width, depth, sleeve radius, hem height, collar height
  jacket:   [0.42, 0.25, 0.060, 0.89, 0.105],
  hoodie:   [0.41, 0.26, 0.064, 0.88, 0],
  longcoat: [0.42, 0.26, 0.062, 0.44, 0.095],
  corpcoat: [0.43, 0.25, 0.058, 0.40, 0.095],
  suit:     [0.43, 0.24, 0.057, 0.86, 0.08],
  workwear: [0.43, 0.27, 0.064, 0.89, 0.07],
  street:   [0.41, 0.25, 0.062, 0.58, 0.09],
  armor:    [0.42, 0.26, 0.061, 0.89, 0.10],
};

function blockOutfit(P, q, name) {
  const [width, depth, radius, hem, collar] = patterns[name];
  const g = new THREE.BoxGeometry(1, 1, 1, 1, 3, 1);
  const p = g.attributes.position;
  const joints = new Float32Array(p.count);
  const rows = [[0.97, 0.39, 0.27], [1.09, width - 0.07, depth - 0.02], [1.47, width, depth]];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), row = Math.round((p.getY(i) + 0.5) * 3);
    const bottom = name === 'street' && x < 0 ? 0.88 : hem;
    const [y, w, d] = row ? rows[row - 1] : [bottom, bottom < 0.8 ? 0.46 : 0.398, 0.30];
    p.setXYZ(i, x * w, y, z * d);
    joints[i] = row >= 2 ? B.torso : row === 1 ? B.pelvis : x > 0 ? B.skirtL : B.skirtR;
  }
  // A bottom face would cut across the trousers during a stride.
  const bottom = g.groups[3];
  g.setIndex(Array.from(g.index.array).filter((_, i) => i < bottom.start || i >= bottom.start + bottom.count));
  g.clearGroups();
  P(g, B.torso, S.top, 0, 0, 0, { cut: CUT[name], joints });
  if (collar) {
    const w = name === 'corpcoat' ? 0.26 : 0.28;
    P(slab(w, w - 0.025, collar, 0.205, 0.19), B.torso, name === 'suit' ? S.accent : S.gear,
      0, 1.45 + collar / 2, -0.008, { cut: CUT.collar });
  } else {
    P(slab(0.24, 0.29, 0.15, 0.10, 0.12), B.torso, S.top, 0, 1.47, -0.13);
  }
  sleeves(P, q, radius);
}

// Original and distant figures keep their existing geometry.
function torso(P, q, w0, w1, d0, d1) {
  const shell = slab(w0, w1, 0.52, d0, d1).translate(0, 1.24, 0);
  P(shell, B.torso, S.top, 0, 0, 0);
  if (!q.style) return;
  P(tube(0.155, 0.216, 0.123, 10), B.torso, S.gear, 0, 1.571, 0, { s: [1, 1, 0.79] });
  P(tube(0.164, 0.177, 0.011, 10), B.torso, S.trim, 0, 1.557, 0, { s: [1, 1, 0.8] });
}

const belt = (P, q) => {
  const band = slab(0.335, 0.335, 0.045, 0.225);
  P(band, B.pelvis, S.accent, 0, 0.97, 0, { fine: true });
};
const skirt = (P, q, len, flare, slot = S.top, only = 0) => {
  for (const [s, , , , , sk] of SIDES) if (!only || only === s) {
    const panel = slab(0.165 + flare, 0.165, len, 0.25 + flare, 0.24);
    P(panel, sk, slot, s * 0.085, 0.96 - len / 2, 0);
  }
};

// The modules. kind: 'body' (everyone), 'top', 'head' or 'extra'.
export const MODULES = {
  body: ['body', (P, q) => {
    const trouser = q.blocks ? { cut: CUT.trouser } : {};
    for (const [s, th, sh, , fa] of SIDES) {
      P(limb(q, 0.08, 0.062, 0.44), th, S.bottom, s * HX, HY + 0.02, 0, trouser);
      const lower = q.blocks ? profile(8, [
        [0.08, 0.092, 0.105], [0.34, 0.116, 0.126], [0.405, 0.118, 0.13],
        [0.426, 0.12, 0.14], [0.51, 0.12, 0.14],
      ], true) : limb(q, 0.06, 0.046, 0.43);
      P(lower, sh, S.bottom, s * HX, q.blocks ? 0 : KY + 0.01, 0, trouser);
      if (q.blocks) {
        P(profile(8, [[0, 0.145, 0.295, 0.045], [0.043, 0.148, 0.30, 0.045],
          [0.09, 0.139, 0.27, 0.045], [0.125, 0.134, 0.16], [0.21, 0.145, 0.15]], true), sh, S.shoe, s * HX, 0, 0, { cut: CUT.boot });
        P(profile(8, [[-0.064, 0.062, 0.07], [-0.047, 0.08, 0.086], [0.035, 0.078, 0.089],
          [0.065, 0.065, 0.068]], true), fa, S.skin, s * SX, EY - 0.32, 0.005, { cut: CUT.glove });
        P(ball(0.018, { ws: 5, hs: 3 }), fa, S.skin, s * (SX - 0.024), EY - 0.31, 0.029, { s: [1, 1.6, 1], fine: true, cut: CUT.glove });
        continue;
      }
      P(slab(0.105, 0.09, 0.085, 0.27, 0.2), sh, S.shoe, s * HX, 0.043, 0.04);
      P(slab(0.07, 0.06, 0.1, 0.035, 0.03), fa, S.skin, s * SX, EY - 0.32, 0.005);
    }
    P(slab(0.32, 0.31, 0.2, 0.21), B.pelvis, S.bottom, 0, 0.94, 0);
    P(tube(0.047, 0.052, 0.13, q.n), B.head, S.skin, 0, 1.58, 0);
    if (q.style && q.fine) {
      P(profile(12, [[1.526, 0.09, 0.1, 0.032], [1.56, 0.153, 0.16, 0.02],
        [1.63, 0.19, 0.202], [1.697, 0.185, 0.19], [1.737, 0.115, 0.135]]), B.head, S.skin, 0, 0, 0);
      for (const s of [-1, 1]) {
        P(ball(0.019, { ws: 5, hs: 3 }), B.head, S.skin, s * 0.091, 1.614, 0, { s: [0.68, 1.54, 1] });
        P(slab(0.033, 0.03, 0.009, 0.01), B.head, S.hair, s * 0.039, 1.646, 0.092);
      }
    } else P(ball(0.1, q), B.head, S.skin, 0, 1.635, 0.005, { s: [0.9, 1.12, 1] });
    P(slab(0.028, 0.026, 0.045, 0.03), B.head, S.skin, 0, 1.625, 0.1, { fine: true }); // nose
    P(slab(0.066, 0.066, 0.13, 0.013), B.farmR, S.screen, -SX, EY - 0.34, 0.045); // phone, shown only in use
  }],
  // Tops.
  jacket: ['top', (P, q) => {
    torso(P, q, 0.34, 0.42, 0.23, 0.25);
    P(slab(0.27, 0.25, 0.075, 0.19, 0.17), B.torso, S.top, 0, 1.5, -0.005);
    P(slab(0.36, 0.35, 0.06, 0.25, 0.25), B.torso, S.top, 0, 0.99, 0, { fine: true }); // hem band
    sleeves(P, q, 0.06);
    belt(P, q);
  }],
  hoodie: ['top', (P, q) => {
    torso(P, q, 0.35, 0.41, 0.24, 0.26);
    P(slab(0.25, 0.29, 0.15, 0.1, 0.12), B.torso, S.top, 0, 1.47, -0.13); // the hood, down
    P(slab(0.21, 0.2, 0.11, 0.02), B.torso, S.accent, 0, 1.08, 0.13, { fine: true }); // front pocket
    sleeves(P, q, 0.064);
  }],
  longcoat: ['top', (P, q) => {
    torso(P, q, 0.35, 0.42, 0.24, 0.26);
    P(slab(0.31, 0.29, 0.11, 0.21, 0.2), B.torso, S.top, 0, 1.5, -0.01); // turned-up collar
    skirt(P, q, 0.52, 0.04);
    sleeves(P, q, 0.062);
    belt(P, q);
  }],
  corpcoat: ['top', (P, q) => {
    torso(P, q, 0.34, 0.43, 0.23, 0.25);
    P(slab(0.2, 0.22, 0.17, 0.17, 0.18), B.torso, S.top, 0, 1.53, -0.005); // high collar
    for (const s of [1, -1]) P(slab(0.13, 0.11, 0.05, 0.15, 0.14), B.torso, S.top, s * 0.19, 1.48, 0); // squared shoulders
    P(slab(0.012, 0.012, 0.4, 0.012), B.torso, S.glow, 0.045, 1.2, 0.128); // a thin lit seam down the placket
    skirt(P, q, 0.56, 0.015);
    sleeves(P, q, 0.058);
  }],
  suit: ['top', (P, q) => {
    torso(P, q, 0.33, 0.45, 0.22, 0.24);
    P(slab(0.21, 0.21, 0.1, 0.17, 0.17), B.torso, S.accent, 0, 1.52, 0); // band collar
    for (const s of [1, -1]) P(slab(0.03, 0.03, 0.32, 0.01), B.torso, S.accent, s * 0.06, 1.28, 0.118, { rz: s * 0.25, fine: true }); // lapels
    P(slab(0.02, 0.02, 0.02, 0.01), B.torso, S.glow, 0.11, 1.38, 0.122, { fine: true }); // a small lit pin
    P(slab(0.35, 0.34, 0.12, 0.25, 0.24), B.pelvis, S.top, 0, 0.96, 0); // the jacket's skirt over the hips
    sleeves(P, q, 0.057);
  }],
  workwear: ['top', (P, q) => {
    torso(P, q, 0.36, 0.43, 0.25, 0.27);
    for (const y of [1.12, 1.3]) P(slab(0.37, 0.4, 0.035, 0.26, 0.265), B.torso, S.strip, 0, y, 0); // reflective bands
    P(slab(0.36, 0.36, 0.07, 0.25), B.pelvis, S.gear, 0, 0.97, 0); // tool belt
    for (const s of [1, -1]) P(slab(0.07, 0.07, 0.1, 0.07), B.pelvis, S.gear, s * 0.17, 0.92, 0.06, { fine: true }); // pouches
    for (const [s, , sh] of SIDES) P(tube(0.064, 0.062, 0.04, q.n), sh, S.strip, s * HX, 0.32, 0); // shin strips
    sleeves(P, q, 0.064);
  }],
  street: ['top', (P, q) => { // asymmetric: one long panel down the left side, a patch on the right shoulder
    torso(P, q, 0.34, 0.41, 0.23, 0.25);
    skirt(P, q, 0.38, 0.02, S.top, 1);
    P(slab(0.1, 0.1, 0.12, 0.14), B.torso, S.accent, -0.17, 1.38, 0, { fine: true });
    P(slab(0.3, 0.27, 0.07, 0.2, 0.18), B.torso, S.accent, 0, 1.5, -0.01);
    sleeves(P, q, 0.062);
    P(tube(0.066, 0.064, 0.05, q.n), B.farmR, S.accent, -SX, EY - 0.1, 0, { fine: true }); // a band on one sleeve
  }],
  armor: ['top', (P, q) => { // security patrol: dark uniform, plates, a lit strip across the chest
    torso(P, q, 0.37, 0.45, 0.26, 0.28);
    P(slab(0.3, 0.34, 0.26, 0.06), B.torso, S.gear, 0, 1.27, 0.13);
    P(slab(0.3, 0.3, 0.02, 0.01), B.torso, S.glow, 0, 1.34, 0.163);
    for (const s of [1, -1]) P(slab(0.15, 0.13, 0.07, 0.17, 0.15), B.torso, S.gear, s * 0.21, 1.46, 0);
    P(slab(0.36, 0.36, 0.08, 0.25), B.pelvis, S.gear, 0, 0.97, 0);
    for (const [s, , sh] of SIDES) P(slab(0.1, 0.09, 0.12, 0.07), sh, S.gear, s * HX, 0.44, 0.05);
    sleeves(P, q, 0.064);
  }],
  // Heads.
  hairShort: ['head', (P, q) => P(ball(0.106, q), B.head, S.hair, 0, 1.668, -0.014, { s: [0.95, 0.8, 1.04] })],
  hairLong: ['head', (P, q) => {
    P(ball(0.108, q), B.head, S.hair, 0, 1.666, -0.014, { s: [0.97, 0.82, 1.05] });
    P(slab(0.2, 0.18, 0.25, 0.07), B.head, S.hair, 0, 1.56, -0.075);
  }],
  cap: ['head', (P, q) => {
    P(ball(0.106, q), B.head, S.hair, 0, 1.66, -0.014, { s: [0.95, 0.75, 1.04] });
    P(ball(0.11, q), B.head, S.gear, 0, 1.7, -0.005, { s: [1, 0.55, 1.05] });
    P(slab(0.15, 0.15, 0.018, 0.11), B.head, S.gear, 0, 1.692, 0.1);
  }],
  hood: ['head', (P, q) => { // up: a dark shape round the head, the face just showing
    P(ball(0.13, q), B.head, S.top, 0, 1.648, q.blocks ? -0.069 : -0.035, { s: [1, 1.07, 1.04] });
    P(slab(0.33, 0.25, 0.12, 0.25, 0.2), B.torso, S.top, 0, 1.5, -0.015);
  }],
  helmet: ['head', (P, q) => { // courier: smoked visor, a small lit tail light
    P(ball(0.126, q), B.head, S.gear, 0, 1.676, -0.012, { s: [1, 0.9, 1.1] });
    if (q.blocks) P(slab(0.17, 0.19, 0.052, 0.037), B.head, S.accent, 0, 1.642, 0.114, { cut: CUT.lens });
    else P(slab(0.18, 0.18, 0.045, 0.035), B.head, S.accent, 0, 1.645, 0.105);
    P(slab(0.045, 0.045, 0.02, 0.02), B.head, S.glow, 0, 1.7, -0.142, { fine: true });
  }],
  hardhat: ['head', (P, q) => {
    P(ball(0.106, q), B.head, S.hair, 0, 1.66, -0.014, { s: [0.95, 0.75, 1.04] });
    P(ball(0.122, q), B.head, S.accent, 0, 1.712, 0, { s: [1.02, 0.7, 1.1] });
    P(slab(0.27, 0.27, 0.016, 0.3), B.head, S.accent, 0, 1.69, 0.01);
  }],
  patrolHelmet: ['head', (P, q) => {
    if (q.blocks) {
      P(slab(0.21, 0.18, 0.08, 0.22), B.head, S.gear, 0, 1.715, -0.008);
      P(slab(0.18, 0.18, 0.019, 0.035), B.head, S.glow, 0, 1.648, 0.103);
      return;
    }
    P(ball(0.128, q), B.head, S.gear, 0, 1.675, -0.012, { s: [1, 0.92, 1.1] });
    P(slab(0.19, 0.19, 0.045, 0.035), B.head, S.glow, 0, 1.648, 0.108);
  }],
  // Extras.
  backpack: ['extra', (P, q) => { // delivery box with a reflective band and a status light
    if (q.blocks) {
      P(slab(0.32, 0.30, 0.42, 0.20, 0.17), B.torso, S.gear, 0, 1.2, -0.22, { cut: CUT.pack });
      return;
    }
    P(slab(0.32, 0.3, 0.42, 0.2, 0.17), B.torso, S.gear, 0, 1.2, -0.22);
    P(slab(0.33, 0.33, 0.035, 0.21), B.torso, S.strip, 0, 1.1, -0.22);
    P(slab(0.16, 0.16, 0.02, 0.01), B.torso, S.glow, 0, 1.36, -0.315, { fine: true });
  }],
  messenger: ['extra', (P, q) => {
    if (q.blocks) {
      P(slab(0.21, 0.23, 0.175, 0.095), B.pelvis, S.gear, 0.092, 0.93, 0.158, { rz: 0.14, cut: CUT.pack });
      return;
    }
    P(slab(0.3, 0.3, 0.24, 0.09), B.pelvis, S.gear, 0.06, 0.93, -0.17);
    P(slab(0.05, 0.05, 0.64, 0.02), B.torso, S.gear, 0, 1.24, 0.127, { rz: 0.72 });
  }],
  mask: ['extra', (P, q) => P(slab(0.13, 0.12, 0.075, 0.06, 0.05), B.head, S.gear, 0, 1.588, q.blocks ? 0.098 : 0.086)],
  visor: ['extra', (P) => P(slab(0.19, 0.19, 0.028, 0.04), B.head, S.glow, 0, 1.655, 0.094)],
  earpiece: ['extra', (P, q) => {
    if (q.blocks) P(slab(0.017, 0.017, 0.027, 0.056), B.head, S.glow, 0.093, 1.64, 0.042, { fine: true });
    else P(slab(0.015, 0.015, 0.035, 0.025), B.head, S.glow, 0.096, 1.64, 0.01, { fine: true });
  }],
  cyberarm: ['extra', (P, q) => { // the left arm replaced: steel segments with lit seams
    if (q.blocks) {
      P(tube(0.066, 0.058, 0.31, q.n), B.uarmL, S.gear, SX, SY + 0.03, 0, { cut: CUT.metal });
      P(tube(0.058, 0.046, 0.28, q.n), B.farmL, S.gear, SX, EY, 0, { cut: CUT.metal });
      return;
    }
    P(tube(0.064, 0.056, 0.31, q.n), B.uarmL, S.gear, SX, SY + 0.03, 0);
    P(ball(0.05, q), B.farmL, S.glow, SX, EY, 0, { fine: true });
    P(tube(0.056, 0.044, 0.27, q.n), B.farmL, S.gear, SX, EY - 0.01, 0);
    P(slab(0.012, 0.012, 0.22, 0.012), B.farmL, S.glow, SX + 0.052, EY - 0.15, 0);
    P(slab(0.078, 0.066, 0.11, 0.045, 0.04), B.farmL, S.gear, SX, EY - 0.32, 0.005);
  }],
};
export const NAMES = Object.keys(MODULES);

// Levels of detail: sides on the tubes, segments on the heads, and whether the small parts are drawn.
const LODS = [{ n: 7, ws: 9, hs: 6, fine: true }, { n: 5, ws: 6, hs: 4, fine: false }, { n: 4, ws: 5, hs: 3, fine: false }];

// The shader: poses every vertex from the person's numbers. Angles in radians; forward is +z.
const VERTEX_HEAD = /* glsl */ `
uniform highp sampler2D uPeople; uniform float uTime, uFar; uniform vec3 uCols[${COLOURS.length}];
attribute float aPerson, aBone, aSlot, aCut;
varying vec3 vCol; varying vec3 vEmit; varying float vFinish; varying vec4 vPattern; varying vec3 vAccent, vGear; varying vec4 vTrim; varying vec2 vKit;
vec3 rx(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c); }
vec3 ry(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); }
vec3 rz(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
vec3 pedP;`;
const POSE = /* glsl */ `
  int row = int(aPerson);
  vec4 p0 = texelFetch(uPeople, ivec2(0, row), 0), p1 = texelFetch(uPeople, ivec2(1, row), 0);
  vec4 p2 = texelFetch(uPeople, ivec2(2, row), 0), p3 = texelFetch(uPeople, ivec2(3, row), 0);
  vec4 p4 = texelFetch(uPeople, ivec2(4, row), 0), p5 = texelFetch(uPeople, ivec2(5, row), 0), p6 = texelFetch(uPeople, ivec2(6, row), 0);
  float ph = p1.x, walk = p1.y, dev = p2.y, talk = p2.z, sit = p2.w, seed = fract(p4.x);
  bool styled = p4.x >= 1.0, woman = styled && seed < 0.5;
  float hair = fract(seed * 23.0);
  int cut = int(aCut);
  bool garment = cut >= ${CUT.jacket} && cut <= ${CUT.armor};
  bool showPart = cut == 0 || cut >= ${CUT.sleeve} ||
    (cut == ${CUT.bun} && woman && hair < 0.33) ||
    (cut == ${CUT.tie} && woman && hair >= 0.33 && hair < 0.67) ||
    (cut == ${CUT.brim} && hair > 0.67) || (cut == ${CUT.hair} && woman);
  // Seated postures, blended: forward (elbows on knees), back (leaning on the hands), the left leg crossed over
  // the right, and a bouncing right leg; none of them is upright with the hands on the thighs.
  float fwd = p5.x, back = p5.y, cross = p5.z, tap = p5.w;
  // Eating (a hand to the mouth every few seconds, the other holding the bowl near) and working at a counter (both
  // hands busy in front, never quite in step).
  float eat = p6.x, work = p6.y;
  int b = int(aBone + 0.5), sl = int(aSlot + 0.5);
  float side = (b == 3 || b == 4 || b == 7 || b == 8 || b == 11) ? 1.0 : -1.0;
  float t = uTime + seed * 61.0, sn = sin(ph);
  // Gait: thighs swing opposite, knees bend in the swing, arms counter-swing; each person's amplitudes differ.
  float th = (0.4 + 0.12 * fract(seed * 7.31)) * walk * sn * side;
  float kn = walk * (0.1 + 0.7 * max(0.0, cos(ph) * side));
  // Seated: thighs level, shins down, knees a little apart; a crossed left leg rides up over the right knee and
  // swings in front of it; a tapping right leg bounces at the knee.
  float lift = side > 0.0 ? cross * 0.28 : 0.0, spread = side * (0.09 + 0.08 * fract(seed * 9.1));
  spread = mix(spread, -0.32, side > 0.0 ? cross : 0.0) * sit;
  th = mix(th, 1.5 + lift, sit);
  kn = mix(kn, 1.5 - lift * 0.9 + (side < 0.0 ? tap * 0.08 * sin(t * 8.5) : 0.0), sit);
  // Duck below the taxi roof. The thigh and shin bend in opposite
  // directions, keeping the soles down without changing body scale.
  float crouch = p6.w;
  th = mix(th, 1.18, crouch);
  kn = mix(kn, 2.14, crouch);
  float ua = -th * (0.55 + 0.35 * fract(seed * 3.7)) * (1.0 - sit), eb = 0.16 + 0.28 * walk + 0.15 * fract(seed * 5.3);
  float ab = 0.07 + 0.02 * walk;
  // Idle hands drift a little. Seated, the hands rest on the thighs, or the forearms on the knees with the hands
  // loosely together, or on the bench behind.
  ua += (1.0 - walk) * 0.04 * sin(t * 0.7 + side);
  float sua = mix(mix(0.18, 0.02, fwd), -0.32, back), seb = mix(mix(1.05, 1.05, fwd), 0.3, back);
  float sab = mix(mix(-0.13, -0.24, fwd), 0.36, back);
  ua = mix(ua, sua + 0.03 * sin(t * 0.5 + side), sit); eb = mix(eb, seb, sit); ab = mix(ab, sab, sit);
  if (side < 0.0) { // the right arm holds the phone, and talks
    float g = 0.5 + 0.5 * sin(t * 0.83);
    ua = mix(ua, 0.32 + 0.18 * sin(t * 1.9), talk * g); eb = mix(eb, 1.0 + 0.45 * sin(t * 2.6), talk * g);
    ua = mix(ua, 0.38, dev); eb = mix(eb, 1.45, dev);
  } else {
    float g = 0.5 + 0.5 * sin(t * 0.61 + 2.0);
    eb = mix(eb, 0.7 + 0.3 * sin(t * 2.1), talk * g * 0.6);
    ua = mix(ua, 0.2, dev * 0.6); eb = mix(eb, 0.9, dev * 0.6);
  }
  float bite = fract(t * 0.19 + seed), mouth = smoothstep(0.0, 0.07, bite) * (1.0 - smoothstep(0.2, 0.28, bite));
  if (side < 0.0) { ua = mix(ua, mix(0.4, 0.55, mouth), eat); eb = mix(eb, mix(1.3, 2.3, mouth), eat); ab = mix(ab, -0.3, eat * mouth); }
  else { ua = mix(ua, 0.32, eat); eb = mix(eb, 1.35, eat); }
  ua = mix(ua, 0.34 + 0.08 * sin(t * 2.3 + side * 1.7), work); eb = mix(eb, 1.2 + 0.18 * sin(t * 3.1 + side * 2.4), work);
  float twist = 0.07 * walk * sn, lean = 0.05 * walk + p4.y + 0.012 * sin(t * 1.4) + 0.05 * dev + sit * (0.02 + 0.42 * fwd - 0.16 * back);
  if (side < 0.0) {
    ua = mix(ua, 2.35 + 0.1 * sin(t * 4.0), p6.z);
    eb = mix(eb, 0.65, p6.z);
  }
  lean += 0.62 * crouch;
  ua = mix(ua, 0.48, crouch);
  eb = mix(eb, 0.92, crouch);
  float hy = p2.x + talk * 0.12 * sin(t * 0.9), hp = p4.z + 0.4 * dev + 0.18 * eat * (1.0 - mouth) + 0.28 * work + talk * 0.05 * sin(t * 1.7) - sit * (0.32 * fwd - 0.12 * back) * (1.0 - dev);
  vec3 P = position, N = normal;
  if (woman) {
    // Fit waist, shoulders, jaw and pelvis separately. Preserve the rig pivots.
    float waist = 1.0 - smoothstep(0.0, 0.26, abs(P.y - 1.09));
    if (b == 1) P.x *= 0.94 - 0.135 * waist;
    if (b == 0) P.x *= garment ? 1.02 : 1.08;
    if (b >= 3 && b <= 6) P.x -= side * 0.021;
    if (b == 2) P.x *= 0.84 + 0.14 * smoothstep(1.52, 1.66, P.y);
    lean -= 0.026 * (1.0 - max(sit, crouch));
  }
  int job = int(mod(floor(p4.w), 8.0));
  bool worker = job == ${ROLE.industrial}, guard = job == ${ROLE.security};
  bool rich = job == ${ROLE.wealthy}, coat = job == ${ROLE.corporate} || rich;
  if (cut == ${CUT.collar} && coat) {
    // A high back, cut down at the chin, with a wider flare on evening coats.
    if (P.y > 1.47) {
      P.y = P.z < 0.0 ? (rich ? 1.625 : 1.60) : 1.525;
      P.x *= rich ? 1.34 : 1.08;
    }
    P.z -= 0.025;
  }
  if (cut == ${CUT.sleeve} && (worker || guard) && P.y > 1.30) {
    float cap = smoothstep(1.30, 1.36, P.y);
    P.z *= 1.0 + 0.34 * cap;
    P.y += cap * (guard ? 0.058 : 0.03);
    if (guard) P.y += cap * (side * position.x - ${SX}) * 0.26;
  }
  if (cut == ${CUT.trouser}) {
    float ease = worker ? 1.14 : guard ? 1.04 : 0.91;
    if ((b == 8 || b == 10) && P.y > 0.41 && (worker || guard)) {
      ease += worker ? 0.19 : 0.08;
      if (P.z > 0.0) P.z += worker ? 0.035 : 0.017;
    }
    P.x = side * ${HX} + (P.x - side * ${HX}) * ease;
    P.z *= ease;
  }
  if (cut == ${CUT.glove} && (worker || guard || fract(seed * 31.0) < 0.25)) sl = 6;
  // Lift the front bag clear of the lap when sitting or ducking into a taxi.
  if (cut == ${CUT.pack} && b == 0) {
    P.y += 0.18 * max(sit, crouch);
    P.z += 0.065 * max(sit, crouch);
  }
  if (cut == ${CUT.boot} && P.y > 0.16) {
    P.y = (job == ${ROLE.civilian} ? 0.345 : worker ? 0.25 : 0.21) + 0.055 * fract(seed * 43.0);
  }
  if (garment && b >= 11) {
    P.x = sign(P.x) * (rich ? 0.245 : coat ? 0.218 : worker ? 0.212 : 0.193);
    P.y = rich ? 0.34 : coat ? 0.49 : worker ? 0.86 : guard ? 0.887 : woman ? 0.935 : 0.915;
    if (rich) P.z *= 1.12;
  }
  float patternY = P.y;
  // Measure across the fitted block before posing it. Normalizing each
  // row independently would kink the seam along triangle diagonals.
  float fittedX = P.x;
  if (styled && b >= 11) {
    float fold = max(sit, crouch);
    P.y = 0.96 + (P.y - 0.96) * (1.0 - 0.35 * fold);
    P.z = max(P.z, -0.15 + 0.108 * fold);
  }
  if (b >= 11) P.y = 0.96 + (P.y - 0.96) * mix(garment ? 0.90 : 0.68, 1.06, fract(seed * 13.7));
  if (sl == 8) P = mix(vec3(-${SX}, ${EY - 0.32}, 0.03), P, dev); // the phone, folded into the hand when not in use
  if (sl == 8) P.z -= 0.018 * dev; // seat the screen against the palm before the forearm rotates
  if (b == 4 || b == 6) { vec3 e = vec3(side * ${SX}, ${EY}, 0.0); P = e + rx(P - e, -eb); N = rx(N, -eb); }
  if (b >= 3 && b <= 6) { vec3 s = vec3(side * ${SX}, ${SY}, 0.0); P = s + rz(rx(P - s, -ua), side * ab); N = rz(rx(N, -ua), side * ab); }
  if (b == 8 || b == 10) { vec3 k = vec3(side * ${HX}, ${KY}, 0.0); P = k + rx(P - k, kn); N = rx(N, kn); }
  if (b >= 7 && b <= 10) { vec3 h = vec3(side * ${HX}, ${HY}, 0.0); P = h + ry(rx(P - h, -th), spread); N = ry(rx(N, -th), spread); }
  // Coat tails swing about half as far as the thighs, and lie along the lap when seated.
  if (b >= 11) { vec3 h = vec3(side * 0.08, ${HY + 0.04}, 0.0); float a = styled ? -th : -th * mix(0.6, 0.97, sit) - 0.04;
    // Keep a short jacket close to the hip. The front and back of a long
    // block clear opposite thighs without twisting a flat face through them.
    if (garment) {
      float fold = max(sit, crouch);
      a = -mix(sign(P.z) * abs(th), th, fold) * smoothstep(0.0, 0.11, 0.96 - P.y);
    }
    float turn = styled ? spread : 0.0;
    P = h + ry(rx(P - h, a), turn); N = ry(rx(N, a), turn); }
  if (b == 2) { vec3 n = vec3(0.0, ${NY}, 0.0); P = n + ry(rx(P - n, hp), hy); N = ry(rx(N, hp), hy); }
  if (b >= 1 && b <= 6) { vec3 w = vec3(0.0, ${WY}, 0.0); P = w + ry(rx(P - w, lean), twist); N = ry(rx(N, lean), twist); }
  // The body bobs twice a stride and shifts its weight; sitting lowers the hips onto the seat.
  P += vec3((0.012 * walk * sn + (1.0 - walk) * (1.0 - sit) * 0.015 * sin(t * 0.31)), walk * 0.03 * (cos(2.0 * ph) * 0.5 + 0.5) - sit * 0.391, -sit * 0.05);
  P.y -= 0.46 * crouch;
  // Fading in and out (spawning, and beyond the crowd's distance), by shrinking to the feet: far off it is a pixel.
  float fade = p3.w * (1.0 - smoothstep(uFar * 0.82, uFar, distance(p0.xyz, cameraPosition)));
  vec3 size = vec3(p1.w, p1.z, p1.w);
  size *= vec3(1.24, 1.06, 1.24);
  // Preserve the seated hip height, shoe plane and reach to the table.
  size.yz = mix(size.yz, vec2(1.0), sit);
  size.x = mix(size.x, min(size.x, 1.24), sit);
  size.z = mix(size.z, 1.0, work);
  P = ry(P * size * fade, p0.w) + p0.xyz;
  N = ry(normalize(N / size), p0.w);
  pedP = showPart ? P : p0.xyz;
  vec3 objectNormal = N;
  // Colour: indices packed two or three to a float.
  float A = p3.x, Bc = p3.y, C = p3.z;
  int iTop = int(mod(A, 64.0)), iBot = int(A / 64.0), iAcc = int(mod(Bc, 64.0)), iSkin = int(Bc / 64.0);
  int iHair = int(mod(C, 64.0)), iGear = int(mod(floor(C / 64.0), 64.0)), iGlow = int(C / 4096.0);
  vCol = sl == 0 ? uCols[iSkin] : sl == 1 ? uCols[iTop] : sl == 2 ? uCols[iBot] : sl == 3 ? uCols[styled ? ${colour('clothObsidian')} : ${colour('clothBlack')}]
    : sl == 4 ? uCols[iAcc] : sl == 5 ? uCols[iHair] : sl == 6 ? uCols[iGear] : sl == 9 ? uCols[${colour('reflective')}] : vec3(0.02);
  // Stable per-person finish and piping, independent of devices and their lights.
  float finish = fract(seed * 17.0), light = styled ? fract(p4.w) : p4.w;
  // Rest-space coordinates keep the painted details attached through bends.
  vPattern = vec4(position, aCut);
  if (garment) vPattern.xy = vec2(fittedX, patternY);
  vKit = vec2(floor(p4.w), fract(seed * 13.0));
  if (cut == ${CUT.lens}) vCol = uCols[${colour('clothObsidian')}];
  vAccent = uCols[iAcc];
  vGear = uCols[iGear];
  vTrim = vec4(light > 0.0 ? uCols[iGlow] : vGear, light);
  vFinish = 0.78;
  if (styled && (sl == 1 || sl == 4)) {
    vFinish = mod(vKit.x, 8.0) == ${ROLE.wealthy}.0 ? 0.36 : finish < 0.63 ? 0.86 : 0.52;
  }
  // A little of the street's light bounced back off them (the lamps and shopfronts are not real lights), so
  // dark clothes still read as people at night; lit parts glow.
  vEmit = sl == 7 ? uCols[iGlow] * light * (styled ? 0.74 : 1.6) : sl == 8 ? uCols[styled ? iGlow : ${colour('coldCyan')}] * dev * 0.9
    : sl == 9 ? uCols[${colour('reflective')}] * 0.14 : vCol * 0.22;
  // Let the dyed fabric carry the bounced light. A constant white lift
  // overwhelms the blue and red channels of dark cloth at street distance.
  if (styled && sl >= 1 && sl <= 6 && sl != 5) {
    // Cool bounce on upward-facing cloth, leaving the crimson key light intact.
    vEmit += uCols[${colour('clothSteelBlue')}] * (0.045 + 0.105 * max(0.0, N.y));
  }
  if (sl == 10) {
    vCol = vTrim.rgb;
    vEmit = vCol * vTrim.a;
  } else if (styled && (sl == 1 || sl == 4)) vEmit += vCol * (sl == 1 ? 0.72 : 0.62);
  else if (styled && sl == 6) vEmit += vCol * 0.46;
  else if (sl == 1 || sl == 6) vEmit += vCol * 1.4 + uCols[${colour('reflective')}] * 0.045;
  else if (sl >= 7) vEmit *= 2.0;`;

// No second surface for a band, strap or plate. Each region changes the
// standard material's dye, bounce and roughness on the same face.
const titanium = new THREE.Color(palette.clothTitanium).toArray().join(', ');
const PAINT = /* glsl */ `
  totalEmissiveRadiance = vEmit;
  int pattern = int(vPattern.w + 0.5), role = int(mod(vKit.x, 8.0));
  float x = vPattern.x, y = vPattern.y, z = vPattern.z;
  bool front = z > 0.09, bag = vKit.x >= 8.0;
  bool staff = role == ${ROLE.corporate}, crew = role == ${ROLE.industrial};
  bool formal = role == ${ROLE.wealthy}, patrol = role == ${ROLE.security};
  const int PANEL = 1, LIGHT = 2, HARDWARE = 3, METAL = 4;
  int region = 0;
  if (pattern == ${CUT.lens}) {
    if (abs(y - 1.648) < 0.005) region = LIGHT;
  } else if (pattern >= ${CUT.jacket} && pattern <= ${CUT.armor}) {
    float slope = staff || patrol ? 0.0 : (vKit.y < 0.5 ? 0.16 : -0.16);
    float edge = y - 1.292 - x * slope;
    if (edge > 0.0) region = PANEL;
    if (abs(edge) < 0.024) region = LIGHT;
    if (edge < -0.024 && z < -0.09 && x < 0.0 && y > 0.99) region = PANEL;
    if (front && (formal || staff)) {
      // The opening widens below the belt. Above it the dark inner shirt
      // shows between the two contrasting lapels.
      float opening = 0.024 + max(0.0, 0.98 - y) * (formal ? 0.19 : 0.12);
      float facing = abs(x) - opening - max(0.0, y - 1.12) * 0.22;
      if (y < 0.965 && facing < 0.0) discard;
      if (facing < 0.0) region = 0;
      else if (facing < (formal ? 0.045 : 0.026) && region != LIGHT) region = PANEL;
    }
    if (abs(y - 0.987) < (crew || vKit.y > 0.68 ? 0.021 : 0.012))
      region = front && abs(x) < (vKit.y > 0.68 ? 0.046 : 0.024) ? METAL : HARDWARE;
    if (crew && y > 1.10 && y < 1.18) region = PANEL;
    if (front && bag && abs(x + 0.59 * (y - 1.22)) < 0.022) region = HARDWARE;
    if (front && (staff || crew || patrol) && abs(x - 0.118) < 0.032 && abs(y - 1.228) < 0.023)
      region = x > 0.129 ? METAL : HARDWARE;
  } else if (pattern == ${CUT.sleeve}) {
    float edge = y - 1.292 - x * (staff || patrol ? 0.0 : vKit.y < 0.5 ? 0.16 : -0.16);
    if (edge > -0.15) region = PANEL;
    if ((patrol || crew) && y > 1.395) region = HARDWARE;
    // Continue the chest stripe down the outer seam of each sleeve.
    if (abs(edge) < 0.024 || (edge < 0.0 && abs(x) > 0.245 && abs(z) < 0.025)) region = LIGHT;
  } else if (pattern == ${CUT.trouser}) {
    if (abs(y - 0.46) < 0.042 && z > 0.035) region = crew ? PANEL : HARDWARE;
  } else if (pattern == ${CUT.boot}) {
    if (y > 0.16) region = PANEL;
  } else if (pattern == ${CUT.pack}) {
    if (abs(y - 1.11) < 0.037 || y < 0.95) region = PANEL;
  }

  if (region == LIGHT && vTrim.a == 0.0) region = 0;
  if (region != 0) {
    diffuseColor.rgb = region == PANEL ? vAccent : region == LIGHT ? vTrim.rgb : region == HARDWARE ? vGear : vec3(${titanium});
    totalEmissiveRadiance = diffuseColor.rgb * (region == PANEL ? 0.82 : region == LIGHT ? vTrim.a : region == METAL ? 0.18 : 0.54);
    roughnessFactor = region == PANEL ? 0.66 : region == HARDWARE ? 0.49 : 0.37;
  }`;


// One material for every module and level: a standard lit surface, posed and coloured by the shader above.
function material(data, time, far) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.05 });
  const cols = { value: COLOURS.map((name) => new THREE.Color(palette[name])) };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uPeople: { value: data }, uTime: time, uFar: far, uCols: cols });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`)
      .replace('#include <beginnormal_vertex>', POSE)
      .replace('#include <begin_vertex>', 'vec3 transformed = pedP;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCol; varying vec3 vEmit; varying float vFinish; varying vec4 vPattern; varying vec3 vAccent, vGear; varying vec4 vTrim; varying vec2 vKit;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vFinish;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vCol;')
      .replace('#include <emissivemap_fragment>', PAINT);
  };
  m.customProgramCacheKey = () => 'people';
  return m;
}

// Every module at every level, as instanced meshes drawing the people listed in their aPerson attribute.
// Returns { group, meshes: [module][lod] -> { mesh, ids, count } }, the data texture and the shared uniforms.
export function figures(capacity) {
  const data = new THREE.DataTexture(new Float32Array(TEXELS * 4 * capacity), TEXELS, capacity, THREE.RGBAFormat, THREE.FloatType);
  data.magFilter = data.minFilter = THREE.NearestFilter;
  const time = { value: 0 }, far = { value: 450 }, mat = material(data, time, far), group = new THREE.Group();
  const preview = new URLSearchParams(globalThis.location?.search).get('fig');
  const style = preview === 'a' ? preview : null;
  // Face normals come from the final posed triangles. The open coat
  // fronts expose the inside of the back panel through the split.
  if (style) {
    mat.flatShading = true;
    mat.side = THREE.DoubleSide;
  }
  const levels = LODS.map((q) => ({ ...q, style, blocks: style && q.n > 4 }));
  const meshes = NAMES.map((name) => levels.map((q) => {
    const geo = build(name, q);
    if (!geo) return null;
    const g = new THREE.InstancedBufferGeometry();
    g.index = geo.index;
    for (const k of ['position', 'normal', 'aBone', 'aSlot', 'aCut']) g.setAttribute(k, geo.attributes[k]);
    const ids = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    ids.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPerson', ids);
    g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false; // people.js culls each person itself
    mesh.visible = false;
    group.add(mesh);
    return { mesh, ids, count: 0 };
  }));
  return { group, meshes, data, time, far };
}
