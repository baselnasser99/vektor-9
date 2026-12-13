// How streets end at the built edge (026 step 3), from the snapshot's extent alone (ADR-0002, ADR-0021). Decoration
// and kerbs only: lanes, moves and paths are unchanged, so cars still turn back in the last crossing (life.js).
// - Outer corners of the built area (one open block of the four at a crossing): the two kerbs curve round at RADIUS,
//   and the corner holds a small paved spot, a quarter ring round the curve: a kit tree in a planter, a kit lamp,
//   bollards and a bench.
// - Inner corners (three open blocks of four): the closed block's corner is rounded at RADIUS, the road's asphalt
//   filling the curve (openGround leaves out the corner square a crossing used to keep there).
// - A main street or the boulevard running into closed land goes on as a track of light gravel, one lane wide, broken
//   and fading out 40 to 80 m on (or on to a #119 yard's track beside it), behind a row of kit barriers with steady red
//   lamps at the kerb line; the ring road's gaps are closed by barriers at both ends with a track along the ring between
//   (buildTracks, with the desert).
// - A side street running into closed land (not the ring road; not a main street) ends in a turning head past its
//   mouth: a stem, an asphalt circle, a curved kerb, a paved rim, reflector posts round its far side and an end sign.
// Each is drawn from its corridor, crossing and side alone, so it stays put until its own land opens, and it moves
// out with the edge. None on the road in (the young link, the bridge, the East Gate) or the interchange's land.
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, cyl, part, rng } from './geometry.js';
import { kitPart, streetLamp, tree, worksRoles } from './parts.js';
import { STREETS } from './world.js';

const MAIN = new Set(['street', 'boulevard', 'avenue']);
const kerbOf = (l) => l.w / 2 - l.side; // streets.js kerbOf: the carriageway's half-width
const hash = (...v) => v.reduce((h, x) => Math.imul(h ^ (Math.round(x * 4) + 0x9e37), 0x85ebca6b) >>> 0, 0x3a11) >>> 0;
export const RADIUS = 6; // the kerb's radius at an outer or inner corner of the built area (m): street_ends.test.mjs keeps every car path clear of it
export const HEAD = 9; // a turning head's asphalt radius (m)
export const STEM = 4; // from the mouth's kerb line to the circle (m)
const SPOT = 10; // an outer corner's paved spot: a quarter ring this wide round the kerb's curve (m)
const RIM = 3; // a turning head's paved rim (m)
const CLEAR = 60; // no end within this of the road in or the interchange's road tiles (m)

// Every place a street meets the built edge, from the layout alone:
// ends: [{ l, axis, m, d, kind, type, v }]: corridor l, running along axis, stops at crossing m going d (+-1) because
//   the land beyond is closed. kind: l's kind on its open side; v: the mouth's kerb line along axis (m.c + d * kerbOf(m)).
//   type: 'main' (a main street or the boulevard), 'ring' (the ring road), 'side' (any other car street), 'corner' (an
//   edge street at an outer corner), 'walk', 'alley'.
// corners: [{ x, z, sx, sz, X, Z, type }]: the crossing of X (running along z) and Z (along x), with one open block of
//   the four ('outer') or three ('inner'); (sx, sz) points into the corner's quadrant beyond the kerbs (the closed land).
export function streetEnds(layout) {
  const { cross, openBlock } = layout, nb = cross.length - 1, ends = [], corners = [];
  const inMap = (a, b) => a >= 0 && b >= 0 && a < nb && b < nb;
  const near = (x, z) => (x > 0 && Math.abs(z) < CLEAR) || (layout.roadTiles ?? []).some(([u, v]) => Math.hypot(u - x, v - z) < CLEAR);
  for (const l of cross) for (const axis of ['x', 'z']) for (const m of cross) for (const d of [-1, 1]) {
    if (m === l) continue;
    const beyond = m.c + d * (m.w / 2 + 1), kind = layout.kindOf(l, axis, m.c - d * (m.w / 2 + 1));
    if (!kind || kind === 'none' || !layout.kindOf(l, axis, beyond) || layout.reached(l, axis, beyond) || !layout.reached(l, axis, m.c - d * (m.w / 2 + 1))) continue;
    const v = m.c + d * kerbOf(m);
    if (near(...(axis === 'x' ? [v, l.c] : [l.c, v]))) continue;
    const a = d > 0 ? m.j - 1 : m.j, shut = [l.j - 1, l.j].some((b) => { const [p, q] = axis === 'x' ? [a, b] : [b, a]; return inMap(p, q) && !openBlock(p, q); });
    const type = kind === 'walk' || kind === 'alley' ? kind : shut ? 'corner' : kind === 'ring' ? 'ring' : MAIN.has(kind) ? 'main' : 'side';
    ends.push({ l, axis, m, d, kind, type, v });
  }
  for (let i = 1; i < nb; i++) for (let j = 1; j < nb; j++) { // crossings inside the map
    const open = [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].map(([a, b]) => openBlock(a, b)), n = open.filter(Boolean).length;
    if (n !== 1 && n !== 3) continue; // none, all, or two (a straight edge, or a diagonal pair: left square)
    const k = open.indexOf(n === 1), toward = n === 1 ? -1 : 1; // the odd one out: the open block (outer), the closed one (inner)
    const [sx, sz] = [toward * (k % 2 ? 1 : -1), toward * (k > 1 ? 1 : -1)];
    if (near(cross[i].c, cross[j].c)) continue;
    corners.push({ x: cross[i].c, z: cross[j].c, sx, sz, X: cross[i], Z: cross[j], type: n === 1 ? 'outer' : 'inner' });
  }
  return { ends, corners };
}

// A corner's kerb lines: x = kx (the kerb along z) and z = kz (the kerb along x), on its quadrant's side.
const kerbLines = (c) => [c.x + c.sx * kerbOf(c.X), c.z + c.sz * kerbOf(c.Z)];

// The ground's kerbs (streets.js openGround) at the built edge: none across a turning head's mouth (but over the
// sidewalks' line either side); at an outer corner the two kerbs end RADIUS short of the corner, where the curve
// (buildEnds) takes over; at an inner corner the closed block's two kerbs start where its curve ends, run on to it
// where the corridor's own kerb stopped short (a sidewalk wider than RADIUS). Returns the kerbs to draw, [x0, x1, z0, z1].
export function endKerbs(layout, kerbs) {
  const { ends, corners } = streetEnds(layout), out = [];
  const heads = ends.filter((e) => e.type === 'side' || e.type === 'main'); // a turning head's mouth, or a track's (buildTracks)
  for (const r of kerbs) {
    const e = heads.find((h) => (h.axis === 'x' ? r[1] - r[0] < 1 && Math.abs((r[0] + r[1]) / 2 - h.v - h.d * 0.175) < 0.3 && r[2] < h.l.c && r[3] > h.l.c
      : r[3] - r[2] < 1 && Math.abs((r[2] + r[3]) / 2 - h.v - h.d * 0.175) < 0.3 && r[0] < h.l.c && r[1] > h.l.c));
    if (e) { // a turning head's or a track's mouth: keep the pieces past the carriageway
      const [a0, a1] = e.axis === 'x' ? [r[2], r[3]] : [r[0], r[1]], R = kerbOf(e.l);
      for (const [p, q] of [[a0, e.l.c - R], [e.l.c + R, a1]]) if (q - p > 0.05) out.push(e.axis === 'x' ? [r[0], r[1], p, q] : [p, q, r[2], r[3]]);
      continue;
    }
    const k = [...r];
    for (const c of corners) {
      const [kx, kz] = kerbLines(c), t = c.type === 'outer' ? -1 : 1; // the kerb ends RADIUS back toward the road (outer), or out along the closed block (inner)
      for (const [u, w, ku, kw, su, sw] of [[0, 2, kx, kz, c.sx, c.sz], [2, 0, kz, kx, c.sz, c.sx]]) {
        if (k[u + 1] - k[u] >= 1 || Math.abs((k[u] + k[u + 1]) / 2 - ku - su * 0.175) > 0.3) continue; // a kerb along this line
        const lo = Math.min(kw, kw + t * sw * RADIUS), hi = Math.max(kw, kw + t * sw * RADIUS); // the stretch the curve replaces
        if (k[w + 1] <= lo + 1e-6 || k[w] >= hi - 1e-6) continue;
        if (k[w] < lo - 1e-6 && k[w + 1] > hi + 1e-6) continue; // runs right through: not this corner's
        if (k[w] >= lo - 1e-6) k[w] = hi; else k[w + 1] = lo;
      }
    }
    if (k[1] - k[0] > 0.05 && k[3] - k[2] > 0.05) out.push(k);
  }
  for (const c of corners) { // an inner corner's kerbs from the curve's end to where the corridor's kerb starts
    if (c.type !== 'inner') continue;
    const [kx, kz] = kerbLines(c);
    for (const [L, ku, kw, su, sw, along] of [[c.Z, kx, kz, c.sx, c.sz, 'z'], [c.X, kz, kx, c.sz, c.sx, 'x']]) {
      const from = kw + sw * RADIUS, to = L.c + sw * (L.w / 2);
      if (sw * (to - from) < 0.05) continue;
      const [p, q] = [Math.min(ku, ku + su * 0.35), Math.max(ku, ku + su * 0.35)], [a, b] = [Math.min(from, to), Math.max(from, to)];
      out.push(along === 'z' ? [p, q, a, b] : [a, b, p, q]);
    }
  }
  return out;
}

// The crossing cell's square in an inner corner's quadrant, past both kerb lines, which the ground leaves out
// (streets.js openGround): [x0, x1, z0, z1] for each inner corner.
export function innerNotches(layout) {
  return streetEnds(layout).corners.filter((c) => c.type === 'inner').map((c) => {
    const [kx, kz] = kerbLines(c), [ex, ez] = [c.x + c.sx * (c.X.w / 2), c.z + c.sz * (c.Z.w / 2)];
    return [Math.min(kx, ex), Math.max(kx, ex), Math.min(kz, ez), Math.max(kz, ez)];
  });
}

// A quarter of a circle round (cx, cz), radius r, from the direction (0, sz) to (sx, 0), in `steps` pieces.
const quarter = (cx, cz, r, sx, sz, steps = 10) => Array.from({ length: steps + 1 }, (_, k) => {
  const t = (k / steps) * (Math.PI / 2);
  return [cx + sx * r * Math.sin(t), cz + sz * r * Math.cos(t)];
});
// A flat shape in plan ([x, z] points) as a slab from y0 to y1, its texture in metres (every 4 m).
function plate(pts, y0, y1) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2).translate(0, y0, 0);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 4, uv.getY(i) / 4);
  return g;
}

// The corners and turning heads, into a group for the city (city.js buildCity, so the corner trees reach treeField).
// on(a, b): whether block (a, b) has power (city.js edgeTiles); every lamp, reflector and sign is dark without it.
export function buildEnds(kit, layout, on = () => true) {
  const root = new THREE.Group(), { ends, corners } = streetEnds(layout), nb = layout.cross.length - 1;
  const asphalt = kit.mat('aerial_asphalt_01', palette.gunmetal, 1.18), kerb = kit.kerb(palette.roseGrey), paving = kit.paving(palette.slate);
  const steel = kit.steel(palette.charcoal, 0.6), seat = kit.steel(palette.charcoal, 0.8), paint = kit.glow(palette.cream, 0.35); // streets.js's own: closure's bollards, a walk's benches, the road paint
  const power = (a, b) => (a >= 0 && b >= 0 && a < nb && b < nb ? on(a, b) : true);
  const kerbAlong = (pts, [ox, oz], out) => { // kerb pieces along an arc round (ox, oz), moved `out` m outward (the land's side)
    for (let k = 0; k + 1 < pts.length; k++) {
      const [[x0, z0], [x1, z1]] = [pts[k], pts[k + 1]], [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2], r = Math.hypot(mx - ox, mz - oz);
      const o = part(root, box(Math.hypot(x1 - x0, z1 - z0) + 0.06, 0.36, 0.35, 0), kerb, mx + ((mx - ox) / r) * out, 0.04, mz + ((mz - oz) / r) * out);
      o.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    }
  };
  const post = (x, z, lit) => { // a bollard with a reflective band (closure's)
    part(root, cyl(0.1, 0.1, 0.9, 8), steel, x, 0.63, z);
    part(root, cyl(0.105, 0.105, 0.08, 8), lit ? paint : steel, x, 1, z);
  };

  for (const c of corners) {
    const [kx, kz] = kerbLines(c);
    if (c.type === 'inner') { // asphalt into the curve, the kerb round it
      const [ox, oz] = [kx + c.sx * RADIUS, kz + c.sz * RADIUS], arc = quarter(ox, oz, RADIUS, -c.sx, -c.sz);
      part(root, plate([[kx, kz], ...arc], -0.1, 0), asphalt, 0, 0, 0);
      kerbAlong(arc, [ox, oz], -0.175);
      continue;
    }
    const lit = power(c.X.j - (c.sx > 0 ? 1 : 0), c.Z.j - (c.sz > 0 ? 1 : 0)), rand = rng(hash(c.x, c.z, 5));
    const [ox, oz] = [kx - c.sx * RADIUS, kz - c.sz * RADIUS], arc = quarter(ox, oz, RADIUS, c.sx, c.sz), s = 1 + SPOT / RADIUS;
    part(root, plate([...arc, ...arc.map(([x, z]) => [ox + (x - ox) * s, oz + (z - oz) * s]).reverse()], -0.12, 0.18), paving, 0, 0, 0); // the spot, its edge down into the desert
    kerbAlong(arc, [ox, oz], 0.175);
    const at = (r, t) => [ox + c.sx * r * Math.sin(t), oz + c.sz * r * Math.cos(t)]; // a point r from the curve's centre, t from the z kerb's side
    tree(kit, root, ...at(RADIUS + SPOT * 0.55, Math.PI / 4 + (rand() - 0.5) * 0.4), 6 + rand() * 1.5, undefined, rand() < 0.5 ? 'broad' : 'umbrella', true, lit);
    streetLamp(kit, root, ...at(RADIUS + 1.2, Math.PI / 4), Math.atan2(c.sz, -c.sx), lit);
    for (const t of [0.12, 0.3, 0.7, 0.88]) post(...at(RADIUS + 0.8, t * (Math.PI / 2)), lit);
    const [bx, bz] = at(RADIUS + SPOT * 0.55, Math.PI / 4 + (rand() < 0.5 ? -0.42 : 0.42)), bench = part(root, box(1.8, 0.45, 0.5, 1), seat, bx, 0.4 + 0.18, bz);
    bench.rotation.y = Math.atan2(c.sz, c.sx) + Math.PI / 4; // along the ring
  }

  for (const e of ends) {
    if (e.type !== 'side') continue;
    const at = (u, w) => (e.axis === 'x' ? [u, e.l.c + w] : [e.l.c + w, u]); // u along the street, w across it
    const a = e.d > 0 ? e.m.j - 1 : e.m.j, b = [e.l.j - 1, e.l.j].find((q) => (e.axis === 'x' ? layout.openBlock(a, q) : layout.openBlock(q, a)));
    const lit = e.axis === 'x' ? power(a, b) : power(b, a), R = kerbOf(e.l), cu = e.v + e.d * (STEM + HEAD - 1), [cx, cz] = at(cu, 0);
    // The stem and the circle, asphalt at road height (0.1 thick, as the ground's), the kerb and rim round both.
    const stem = part(root, box(...(e.axis === 'x' ? [STEM + 1, 0.1, 2 * R] : [2 * R, 0.1, STEM + 1]), 0), asphalt, ...((p) => [p[0], -0.05, p[1]])(at(e.v + (e.d * (STEM + 1)) / 2, 0)));
    stem.userData.end = true;
    part(root, cyl(HEAD, HEAD, 0.1, 40), asphalt, cx, -0.05, cz);
    const back = Math.atan2(...(e.axis === 'x' ? [0, -e.d] : [-e.d, 0])), open = Math.asin(Math.min(1, R / HEAD)), seg = 36; // back: toward the street, as an angle a with (cos a, -sin a)
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * 2 * Math.PI, a1 = ((k + 1) / seg) * 2 * Math.PI, mid = (a0 + a1) / 2;
      if (Math.abs(Math.atan2(Math.sin(mid - back), Math.cos(mid - back))) < open + 0.05) continue; // the stem comes in here
      for (const [r0, r1, h, y, mat] of [[HEAD, HEAD + 0.35, 0.36, 0.22, kerb], [HEAD + 0.35, HEAD + RIM, 0.3, 0.18, paving]]) {
        const o = part(root, box(r1 - r0, h, (a1 - a0) * r1 + 0.05, 0), mat, cx + (Math.cos(mid) * (r0 + r1)) / 2, y - h / 2, cz - (Math.sin(mid) * (r0 + r1)) / 2);
        o.rotation.y = mid;
      }
    }
    for (const s of [-1, 1]) part(root, box(...(e.axis === 'x' ? [STEM + 0.4, 0.36, 0.35] : [0.35, 0.36, STEM + 0.4]), 0), kerb, ...((p) => [p[0], 0.04, p[1]])(at(e.v + e.d * (STEM / 2 + 0.2), s * (R + 0.175))));
    for (let t = -2; t <= 2; t++) { // reflector posts round the far side, every 30 degrees
      const q = back + Math.PI + (t * Math.PI) / 6;
      post(cx + Math.cos(q) * (HEAD + 1.4), cz - Math.sin(q) * (HEAD + 1.4), lit);
    }
    // The end sign at the far side, facing the street: two posts, a dark board, a lit face in the city's red.
    const [sx, sz] = at(cu + e.d * (HEAD + 1.8), 0), face = e.axis === 'x' ? (e.d > 0 ? -Math.PI / 2 : Math.PI / 2) : e.d > 0 ? Math.PI : 0;
    for (const s of [-0.9, 0.9]) part(root, cyl(0.07, 0.07, 2.2, 8), steel, ...(e.axis === 'x' ? [sx, 1.1, sz + s] : [sx + s, 1.1, sz]));
    const board = part(root, box(2.4, 0.9, 0.12, 0), steel, sx, 2.2, sz);
    board.rotation.y = face;
    const sign = part(root, new THREE.PlaneGeometry(2.2, 0.7), lit ? kit.sign('GRID ENDS', palette.crimson) : steel, sx, 2.2, sz);
    sign.rotation.y = face;
    sign.translateZ(0.065);
  }
  return root;
}

export const TRACK = [3.5, 4]; // a track's width (m), before its ragged edges
export const FADE = [40, 80]; // how far a main street's track runs on before it fades out (m), unless a yard's gate is further
// Where tracks and barriers go: for each main-street end, its track out; for each ring-road gap, a track along the ring
// from one end to the other (or fading out, where the ring runs on closed to the map's corner). Each:
// { e, from, to (along e's axis, from its mouth), yard (the yard beside it, edge.js), ends: [the ends barred] }.
export function trackPlan(layout, yards = []) {
  const { ends } = streetEnds(layout), out = [];
  for (const e of ends) {
    const rand = rng(hash(e.l.c, e.m.c, e.d, e.axis === 'x' ? 1 : 2));
    if (e.type === 'main') {
      const yard = yards.find((y) => y.axis === e.axis && Math.abs(y.line - e.l.c) < 1 && y.d === e.d && Math.abs(y.from - e.v) < 30);
      const len = FADE[0] + rand() * (FADE[1] - FADE[0]), reach = yard ? Math.min(Math.max(len, Math.abs(yard.gate - e.v) + 3), 160) : len;
      out.push({ e, from: e.v, to: e.v + e.d * reach, yard, ends: [e], fade: true });
    } else if (e.type === 'ring' && e.d > 0) {
      const far = ends.filter((f) => f.type === 'ring' && f.d < 0 && f.axis === e.axis && Math.abs(f.l.c - e.l.c) < 1 && f.v > e.v).sort((p, q) => p.v - q.v)[0];
      out.push(far ? { e, from: e.v, to: far.v, ends: [e, far], fade: false } : { e, from: e.v, to: e.v + FADE[1], ends: [e], fade: true });
    } else if (e.type === 'ring' && !ends.some((f) => f.type === 'ring' && f.d > 0 && f.axis === e.axis && Math.abs(f.l.c - e.l.c) < 1 && f.v < e.v)) {
      out.push({ e, from: e.v, to: e.v - FADE[1], ends: [e], fade: true }); // closed from the map's corner to here
    }
  }
  return out;
}

// The tracks and their barriers, into a group for the desert (desert.js buildDesert; height: the land's). on(a, b):
// block (a, b)'s power, for the barriers' lamps. yards: edge.js buildEdge's (root.userData.yards).
export function buildTracks(kit, layout, height, on = () => true, yards = []) {
  const root = new THREE.Group(), nb = layout.cross.length - 1;
  const gravel = kit.concrete(palette.nightSand), clod = kit.concrete(palette.slate);
  const works = worksRoles(kit), stones = { ...works, rubble: clod };
  const barrier = (lit) => ({ body: kit.concrete(palette.blackenedConcrete), band: kit.glow(palette.cream, 0.35), frame: kit.steel(palette.charcoal, 0.6),
    lamp: lit ? kit.warning() : kit.steel(palette.charcoal, 0.6) });
  const land = (x, z) => height(x, z) - 0.12; // the desert's top (desert.js patch)
  const power = (e) => { // the open block beside the end's approach
    const a = e.d > 0 ? e.m.j - 1 : e.m.j, b = [e.l.j - 1, e.l.j].find((q) => (e.axis === 'x' ? layout.openBlock(a, q) : layout.openBlock(q, a)));
    const [p, q] = e.axis === 'x' ? [a, b] : [b, a];
    return p >= 0 && q >= 0 && p < nb && q < nb ? on(p, q) : true;
  };
  for (const t of trackPlan(layout, yards)) {
    const { e } = t, rand = rng(hash(e.l.c, e.v, e.axis === 'x' ? 3 : 4)), dir = Math.sign(t.to - t.from), len = Math.abs(t.to - t.from);
    const at = (u, w) => (e.axis === 'x' ? [u, e.l.c + w] : [e.l.c + w, u]);
    const wide = TRACK[0] + rand() * (TRACK[1] - TRACK[0]);
    for (let u = 1; u < len - 1; u += 5) { // pieces 5 m long, ragged and broken, thinning as it fades
      const f = t.fade ? u / len : 0.3, gap = rand(), w = wide * (0.88 + rand() * 0.12) * (1 - 0.3 * f * f), shift = (rand() - 0.5) * 0.6, l = 4.2 + rand() * 1.4;
      if (gap < 0.12 + 0.5 * f * f) continue;
      const [x, z] = at(t.from + dir * (u + 2.5), shift);
      part(root, box(...(e.axis === 'x' ? [l, 0.04, w] : [w, 0.04, l]), 0), gravel, x, land(x, z) + 0.02, z);
      if (rand() < 0.45) { // a clod of darker ground bitten out of one edge
        const s = rand() < 0.5 ? -1 : 1, [cx, cz] = at(t.from + dir * (u + 1 + rand() * 3), shift + s * (w / 2 - 0.2));
        part(root, box(...(e.axis === 'x' ? [0.8 + rand(), 0.04, 0.7] : [0.7, 0.04, 0.8 + rand()]), 0), clod, cx, land(cx, cz) + 0.025, cz);
      }
      if (rand() < 0.35) { // a few stones by the track
        const [sx, sz] = at(t.from + dir * (u + rand() * 5), (rand() < 0.5 ? -1 : 1) * (w / 2 + 0.4 + rand() * 1.5));
        kitPart(kit, root, 'kit-works/rubble', stones, sx, land(sx, sz) + 0.02, sz, rand() * 6, 0.25 + rand() * 0.2, 0.25 + rand() * 0.2, 0.25 + rand() * 0.2);
      }
    }
    if (t.yard) { // on to the yard's own track, across beside its gate
      const u = Math.abs(t.yard.gate - e.v) - 1.5, w0 = 0, w1 = t.yard.off - e.l.c, span = Math.abs(w1 - w0);
      for (let w = 1; w < span; w += 4) {
        const [x, z] = at(e.v + e.d * u, Math.sign(w1) * (w + 1.5));
        part(root, box(...(e.axis === 'x' ? [wide, 0.04, 3.6] : [3.6, 0.04, wide]), 0), gravel, x, land(x, z) + 0.02, z);
      }
    }
    for (const b of t.ends) { // a row of barriers across the carriageway at the kerb line
      const R = b.l.w / 2 - b.l.side, n = Math.max(2, Math.round((2 * R) / 2.1)), roles = barrier(power(b));
      for (let k = 0; k < n; k++) {
        const [x, z] = (b.axis === 'x' ? (u, w) => [u, b.l.c + w] : (u, w) => [b.l.c + w, u])(b.v + b.d * 0.8, -R + (k + 0.5) * ((2 * R) / n));
        const y = b.type === 'ring' ? 0 : land(x, z); // on the crossing's asphalt (the ring's), or the land just past the kerb line
        kitPart(kit, root, 'kit-works/barrier', roles, x, y, z, b.axis === 'x' ? Math.PI / 2 : 0).userData.barrier = b;
      }
    }
  }
  return root;
}
