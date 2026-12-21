// Street level: a grid of street corridors between blocks of HALF x HALF tiles (cityLayout in city.js): a boulevard
// through the middle, main streets, local streets (the ring road, the narrow lines and every inner sector's mid
// street), pedestrian walks, the old town's market lanes and the outer sectors' service alleys (STREETS in world.js).
// Raised blocks of paving with kerbs and rounded corners sized by the streets that meet there, road markings,
// crossings, sodium lamps, and the traffic lanes cars drive in. Long flat parts are slabs cut into short pieces, so
// the city's warp bends them.
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, cutRing, cyl, insideRing, part, REPEAT, ring, rng, slab, toRing } from './geometry.js';
import { telecomTower } from './landmarks.js';
import { streetLamp, tree } from './parts.js';
import { radialTexture } from './textures.js';
import { CAFES, CARS, FOOD, HUB, STREETS, TILE, WARM, WIDE, pick } from './world.js';
import { blockCuts, groundHoles, interchangeLanes, landing, onRamp, plan, rampMarkings, underRamps } from './interchange.js';
import { LINK, REACH, outOfTown } from './desert.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { endKerbs, innerNotches } from './ends.js';

// The roads' asphalt, every driving surface (the streets, the interchange's decks, the bridge and the young link): rough,
// not a mirror, and no metal (its texture's roughness, 0.74 to 0.80, times ROUGH: 0.87 to 0.95); main.js gives it a
// faint sheen in rain (wet).
export const ROUGH = 1.18;
export function asphalt(kit) {
  const m = kit.mat('aerial_asphalt_01', palette.gunmetal, ROUGH);
  m.metalness = 0;
  return m;
}
export const wet = (kit, rain) => { asphalt(kit).roughness = ROUGH * (1 - 0.25 * rain); }; // rain 0..1: at 0.9, 0.67 to 0.73

// Every corridor, once per axis: centre c, width w, sidewalk side, kind, the axis it runs along and its corridor.
const corridors = (cross) => cross.flatMap((l) => ['x', 'z'].map((axis) => ({ c: l.c, w: l.w, side: l.side, kind: l.kind[axis], axis, line: l })));

// Whether the planned interchange would carry cars (interchange.js interchangeLanes): once the city reaches every
// street it joins. city.js cityPlan draws it only then, so every drawn road is in the road graph (021, round 3).
export function carriesInterchange(layout) {
  const { lines, cross, lo, hi } = layout, ctx = { layout, lines, cross, lo, hi, hub: lines[lines.length >> 1].c };
  return interchangeLanes(roadNet(ctx, corridors(cross)), layout, REACH, true);
}

export function buildStreets(kit, layout, root) {
  const { lines, cross, lo, hi } = layout, rand = rng(31);
  ground(root, layout, asphalt(kit), kit.kerb(palette.roseGrey));
  const hub = lines[lines.length >> 1];
  const ctx = { kit, root, layout, lines, cross, lo, hi, rand, hub: hub.c, paint: kit.glow(palette.cream, 0.35), lampsAt: [], benches: [], food: [], bays: [], slots: [] }; // road paint glows faintly
  blocks(ctx, hub);
  const streets = corridors(cross);
  perimeter(ctx);
  for (const s of streets) {
    if (s.kind === 'alley') {
      alley(ctx, s);
      continue;
    }
    const segs = segments(ctx, s);
    for (const g of segs) {
      if (g.kind === 'walk') walk(ctx, s, g);
      else if (g.kind === 'none') { // paved over, kerb to kerb of the streets at its ends
        const [a, b] = [g.a + kerbOf(g.l0), g.b - kerbOf(g.l1)];
        lay(ctx, s, b - a, 0.18, 2 * kerbOf(s), kit.paving(palette.slate), (a + b) / 2, 0, 0.09);
        if (!layout.cut(s.line, s.axis, (a + b) / 2)) for (const f of [0.3, 0.7]) tree(kit, root, ...spot(s, a + f * (b - a), 0), 5.5, undefined, 'broad'); // a built-over stretch (T-junctions): a pocket square
      }
      else if (stub(ctx, s, g)) closure(ctx, s, g);
      else road(ctx, g.kind === s.kind ? s : { ...s, kind: g.kind }, g); // the boulevard's avenue stretches
    }
    crossings(ctx, s, segs);
    lamps(ctx, s, segs);
  }
  for (const s of streets) if (s.kind === 'street' || s.kind === 'boulevard') kerbside(ctx, s); // after every lamp: shelters keep clear of them
  plaza(ctx, hub);
  const roads = laneMoves(outOfTown(roadNet(ctx, streets), hi, layout)); // the whole graph, with the interchange's lanes
  roads.bays = ctx.bays; // the ring road's bays: life.js trips parks cars in them
  if (layout.gateRoad) junction(ctx, layout.gateRoad);
  const arrows = ctx.slots.flatMap((A) => paintArrow(ctx, roads, A));
  return { roads, arrows, lines: lines.map((l) => l.c), lo, hi, lamps: ctx.lampsAt, benches: ctx.benches, food: ctx.food,
    hub: { c: hub.c, r: ISLAND + 1.2, w: hub.w / 2, out: RING_OUT } }; // life.js traffic: the roundabout
}

// A box laid along street s: `len` along it, `wide` across it, centred `v` along and `off` across the centre line.
function lay(ctx, s, len, h, wide, mat, v, off, y, seg = 0) {
  const [w, d] = s.axis === 'x' ? [len, wide] : [wide, len];
  const geo = Math.max(w, d) > 12 ? slab(w, h, d) : box(w, h, d, seg);
  return s.axis === 'x' ? part(ctx.root, geo, mat, v, y, s.c + off) : part(ctx.root, geo, mat, s.c + off, y, v);
}
const spot = (s, v, off) => (s.axis === 'x' ? [v, s.c + off] : [s.c + off, v]);
const lift = ([x, z], y) => [x, y, z];

// The city's ground: one asphalt slab out to the ring road's outer kerb line, 0.1 m thick, its top at road height,
// in 8 m cells. Under a landed deck's first centimetres (interchange.js groundHoles) the slab's top is left out, the
// cells round each hole filled again flat around it, so the deck's top is the only surface there.
function ground(root, layout, asphalt, kerbMat) {
  const { lo, hi } = layout, holes = layout.expressway ? groundHoles(layout) : [];
  // With an extent, only its open cells, each a slab of its own (openGround), and the kerbs where streets meet closed land.
  const open = layout.extent && openGround(layout);
  const base = open ? mergeGeometries(open.cells.map(([x0, x1, z0, z1]) => slab(x1 - x0, 0.1, z1 - z0, 8).clone().translate((x0 + x1) / 2, 0, (z0 + z1) / 2)), false)
    : slab(hi - lo, 0.1, hi - lo, 8);
  if (open) for (const r of endKerbs(layout, open.kerbs)) part(root, slab(r[1] - r[0], 0.36, r[3] - r[2], 8), kerbMat, (r[0] + r[1]) / 2, 0.04, (r[2] + r[3]) / 2).userData.kerb = r; // -0.14 to 0.22
  if (!holes.length) return part(root, base, asphalt, 0, -0.05, 0);
  const h = (hi - lo) / 2, cs = (hi - lo) / Math.ceil((hi - lo) / 8), snap = (v, f) => -h + f((v + h) / cs) * cs;
  let rects = holes.map((P) => ({ r: [snap(Math.min(...P.map((p) => p[0])), Math.floor), snap(Math.max(...P.map((p) => p[0])), Math.ceil), snap(Math.min(...P.map((p) => p[1])), Math.floor), snap(Math.max(...P.map((p) => p[1])), Math.ceil)], holes: [P] }));
  for (let merged = true; merged;) { // holes whose cells overlap share one patch
    merged = false;
    for (let i = 0; i < rects.length && !merged; i++) for (let j = i + 1; j < rects.length && !merged; j++) {
      const [a, b] = [rects[i].r, rects[j].r];
      if (a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3]) {
        rects[i] = { r: [Math.min(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3])], holes: [...rects[i].holes, ...rects[j].holes] };
        rects = rects.filter((_, k) => k !== j);
        merged = true;
      }
    }
  }
  const g = base.clone(), p = g.attributes.position, idx = g.index.array, keep = []; // a copy: slab() geometry is shared
  for (let t = 0; t < idx.length; t += 3) {
    const v = [idx[t], idx[t + 1], idx[t + 2]], x = v.reduce((s, k) => s + p.getX(k), 0) / 3, z = v.reduce((s, k) => s + p.getZ(k), 0) / 3;
    if (!(v.every((k) => p.getY(k) > 0.049) && rects.some(({ r }) => x > r[0] && x < r[1] && z > r[2] && z < r[3]))) keep.push(...v);
  }
  g.setIndex(keep);
  g.clearGroups();
  part(root, g, asphalt, 0, -0.05, 0);
  for (const { r, holes: H } of rects) {
    const shape = new THREE.Shape([[r[0], r[2]], [r[1], r[2]], [r[1], r[3]], [r[0], r[3]]].map(([x, z]) => new THREE.Vector2(x, -z)));
    shape.holes = H.map((P) => new THREE.Path(P.map(([x, z]) => new THREE.Vector2(x, -z))));
    const patch = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), q = patch.attributes.position, uv = patch.attributes.uv;
    for (let i = 0; i < q.count; i++) uv.setXY(i, q.getX(i) / REPEAT, q.getZ(i) / REPEAT); // as the slab's top
    part(root, patch, asphalt, 0, 0, 0);
  }
}

// The city's ground on a snapshot with an extent (ADR-0021): the open part of the city, cut along corridors and
// blocks. Across the city either way, corridor j (band 2j) and block j (band 2j + 1); a cell (one band each way) is
// open if a block it touches is. A stretch of corridor with a closed block on one side ends at that side's kerb line,
// where a kerb stands, from below the desert ground (desert.js patch, 0.12 m under the asphalt's top) to 0.22 m:
// the street finished, the desert beyond. The ring road's outer side is the perimeter's. Returns { cells, kerbs }: rectangles [x0, x1, z0, z1].
export function openGround(layout) {
  const { cross, openBlock } = layout, nb = cross.length - 1, cells = [], kerbs = [];
  const bands = Array.from({ length: 2 * nb + 1 }, (_, i) => {
    const l = cross[i >> 1], m = cross[(i >> 1) + 1];
    return i % 2 ? { u0: l.c + l.w / 2, u1: m.c - m.w / 2, b: [i >> 1] } : { u0: l.c - l.w / 2, u1: l.c + l.w / 2, b: [(i >> 1) - 1, i >> 1], l };
  });
  const shut = (a, b) => a >= 0 && b >= 0 && a < nb && b < nb && !openBlock(a, b); // a closed block inside the city
  for (const X of bands) for (const Z of bands) {
    if (!X.b.some((a) => Z.b.some((b) => openBlock(a, b)))) continue;
    const r = [X.u0, X.u1, Z.u0, Z.u1];
    // Each side of a corridor band C: cut back to C's kerb line where the land past it is closed: beside a block band,
    // that block; across a crossing, the stretch of the other street beyond it (both blocks beside that stretch).
    // This cell's kerbs then run only along what is left of it (a crossing cut back on two sides: to the corner).
    const first = kerbs.length;
    for (const [C, S, axis] of [[X, Z, 'x'], [Z, X, 'z']]) {
      if (!C.l) continue;
      C.b.forEach((b, side) => {
        if (!S.b.every((o) => (axis === 'x' ? shut(b, o) : shut(o, b)))) return;
        const k = C.l.c + (side ? 1 : -1) * kerbOf(C.l), [p, q] = [Math.min(k, k + (side ? 0.35 : -0.35)), Math.max(k, k + (side ? 0.35 : -0.35))];
        r[axis === 'x' ? (side ? 1 : 0) : side ? 3 : 2] = k;
        kerbs.push(axis === 'x' ? [p, q, S.u0, S.u1] : [S.u0, S.u1, p, q]);
      });
    }
    for (const kb of kerbs.slice(first)) {
      if (kb[1] - kb[0] < 1) [kb[2], kb[3]] = [Math.max(kb[2], r[2]), Math.min(kb[3], r[3])];
      else [kb[0], kb[1]] = [Math.max(kb[0], r[0]), Math.min(kb[1], r[1])];
    }
    cells.push(r);
  }
  // An inner corner of the built area (ends.js): the crossing's square past both kerb lines in the closed block's
  // quadrant is left out, so the closed block's corner is square at the kerb lines (and rounded by ends.js).
  const notches = innerNotches(layout), less = (r, n) => { // rectangle r less the corner rectangle n inside it
    if (!(n[0] < r[1] && n[1] > r[0] && n[2] < r[3] && n[3] > r[2])) return [r];
    const zs = n[2] > r[2] + 1e-6 ? [r[0], r[1], r[2], n[2]] : [r[0], r[1], n[3], r[3]], xs = n[0] > r[0] + 1e-6 ? [r[0], n[0], n[2], n[3]] : [n[1], r[1], n[2], n[3]];
    return [zs, xs].filter((q) => q[1] - q[0] > 1e-6 && q[3] - q[2] > 1e-6);
  };
  return { cells: cells.flatMap((r) => notches.reduce((rs, n) => rs.flatMap((q) => less(q, n)), [r])), kerbs };
}

// Stretches of a boundary street between the main streets crossing it, as [from, to] along it (the perimeter).
const stretches = ({ lines }, pad = () => 0) =>
  lines.slice(1).map((l, k) => [lines[k].c + lines[k].w / 2 + pad(lines[k]), l.c - l.w / 2 - pad(l)]);
// Whether v along street s is inside the tower's roundabout (the boulevards meet there), padded by pad.
const inRing = (ctx, s, v, pad = 0) => Math.abs(s.c - ctx.hub) < 1 && Math.abs(v - ctx.hub) < RING_OUT + pad;

// The crossings along street s: every corridor across it that is a street on at least one side of s (an alley
// only meets it; a corridor stopped at the headquarters' campus on both sides is not there). Each: the corridor l
// and what it is either side of s ([-1 side, +1 side]). Segments: the stretches of s between them, each with its
// kind there (s itself may be a market lane in the old town, or paved over at the campus): { a, b, l0, l1, kind },
// a and b at the crossing corridors' centres. Both are worked out once per street and kept on it.
function crossingsOf(ctx, s) {
  if (s.xs) return s.xs;
  const across = s.axis === 'x' ? 'z' : 'x', reach = s.w / 2 + 1;
  return (s.xs = ctx.cross.flatMap((l) => {
    if (l.kind[across] === 'alley') return [];
    const sides = [-1, 1].map((d) => ctx.layout.kindAt(l, across, s.c + d * reach));
    return sides.some((k) => k && k !== 'none') ? [{ l, sides }] : [];
  }));
}
function segments(ctx, s) {
  if (s.segs) return s.segs;
  const xs = crossingsOf(ctx, s);
  return (s.segs = xs.slice(1).map((x, k) => {
    const a = xs[k].l.c, b = x.l.c;
    const open = ctx.layout.reached(s.line, s.axis, a + xs[k].l.w / 2, b - x.l.w / 2); // it touches an open block (ADR-0021)
    return { a, b, l0: xs[k].l, l1: x.l, kind: open ? ctx.layout.kindOf(s.line, s.axis, (a + b) / 2) : null };
  }).filter((g) => g.kind));
}
const carries = (kind) => CARS.has(kind);
// Whether segment g of street s is a stub (city.js layout.stub): drawn car-free (closure), though its lanes are built
// (laneMoves drops them, as every dead end's).
const stub = (ctx, s, g) => carries(g.kind) && ctx.layout.stub(s.line, s.axis, (g.a + g.b) / 2);

// Where things sit along a street, measured from the centre line of the street l it crosses: l's kerb, the zebra
// (in line with l's sidewalk, so walkers keep straight on across), the stop line just behind it, and where the
// lane paint ends. people.js and life.js use the same numbers. A crossing is only as big as the two carriageways.
export const ZEBRA_W = 3;
export const kerbOf = (l) => l.w / 2 - l.side;
export const zebraAt = (l) => kerbOf(l) + l.side / 2 + 0.5;
export const stopAt = (l) => zebraAt(l) + ZEBRA_W / 2 + 1.2; // the stop line's centre (0.45 m wide)
// Whether street s (corridor `line`, running along `axis`) has a zebra across it on side `side` (-1 or +1 along
// it) of corridor l, which crosses it (ADR-0010). Where two main lines meet (the boulevard is one), all four arms
// or all but one (walkers cross there, people.js network). Across a mid street beside a main street, about three in
// five; across a main street beside a mid street, or where two mid streets meet, rarely.
export function hasZebra(layout, axis, line, l, side) {
  if (layout.expressway && axis === 'x' && underRamps(layout, { axis, c: line.c }, l)) return false; // under the median ramps, no lights: nobody crosses the avenue there
  const [jx, jz] = axis === 'x' ? [l.j, line.j] : [line.j, l.j], arm = (axis === 'x' ? 0 : 2) + (side > 0 ? 1 : 0);
  const draw = layout.chance(jx, jz, arm + 2);
  if (!line.mid && !l.mid) return layout.chance(jx, jz, 0) > 0.55 || Math.floor(layout.chance(jx, jz, 1) * 4) !== arm;
  if (line.mid && !l.mid) return draw < 0.6;
  return draw < (l.mid ? 0.1 : 0.12);
}
const SOLID = 15; // lane dividers turn solid this far before a stop line
const round = (ctx, s, l) => Math.abs(s.c - ctx.hub) < 1 && Math.abs(l.c - ctx.hub) < 1; // the tower's roundabout
const ends = (ctx, s, l) => (round(ctx, s, l) ? RING_OUT + 0.8 : stopAt(l) + 0.4); // where lane paint stops, from l's centre

// Roadway markings on one segment g of street s, the same on every block so a street reads the same block after
// block: solid edge lines where the traffic lanes end (the ring road keeps bays between them and the kerb), lane
// dividers dashed along the block and solid on the approach, a double centre line (main streets), a dashed one
// (local) or the boulevard's median. Nothing is painted inside a crossing.
function road(ctx, s, g) {
  const { paint } = ctx, { lanes, edge, median } = STREETS[s.kind], R = kerbOf(s), inner = median / 2;
  const dividers = lanes.length === 1 || s.kind === 'oneway' ? [0] : lanes.slice(1).flatMap((l, k) => [-(l + lanes[k]) / 2, (l + lanes[k]) / 2]);
  const a = g.a + ends(ctx, s, g.l0), b = g.b - ends(ctx, s, g.l1);
  if (b <= a) return;
  const len = b - a, mid = (a + b) / 2, near = Math.min(SOLID, len / 2);
  // Where a landed ramp's lane crosses an edge line it is left out (interchange.js rampMarkings: a taper joins it there).
  const gaps = ctx.layout.expressway ? rampMarkings(ctx.layout).gaps.filter((g) => g.axis === s.axis && Math.abs(g.c - s.c) < 1) : [];
  for (const side of [-1, 1]) {
    const off = side * (edge === R ? R - 0.45 : edge), pieces = gaps.filter((g) => Math.abs(g.off - off) < 0.01).reduce((P, g) => P.flatMap(([u, v]) => [[u, Math.min(v, g.a)], [Math.max(u, g.b), v]].filter(([x, y]) => y - x > 0.01)), [[a, b]]);
    for (const [u, v] of pieces) lay(ctx, s, v - u, 0.02, 0.15, paint, (u + v) / 2, off, 0.01); // edge lines
    if (inner) lay(ctx, s, len, 0.02, 0.15, paint, mid, side * (inner + 0.35), 0.01);
  }
  for (const off of dividers) {
    for (const v of [a + near / 2, b - near / 2]) lay(ctx, s, near, 0.02, 0.15, paint, v, off, 0.01);
    for (let v = a + near + 3.5; v + 3 < b - near - 3; v += 10) lay(ctx, s, 3, 0.02, 0.15, paint, v + 1.5, off, 0.01);
  }
  if (s.kind === 'street') for (const off of [-0.3, 0.3]) lay(ctx, s, len, 0.02, 0.12, paint, mid, off, 0.01);
  if (inner) medianStrip(ctx, s, inner, g.l0, g.l1);
  block(ctx, s, a, b, g.l0, g.l1);
  drains(ctx, s, a, b);
}

// Drain grates in the gutter by each kerb every 30 m and a manhole cover in the kerbside lane every 60 m, along a car
// segment from a to b, none in a crossing, a T-junction's mouth or the roundabout or where a ramp comes down. userData.drain for the tests.
function drains(ctx, s, a, b) {
  const { kit, root, layout } = ctx, grate = kit.mat('metal_grate_rusty', palette.gunmetal), cover = kit.steel(palette.graphite, 0.7);
  const gut = kerbOf(s) - 0.35, lane = Math.max(...STREETS[s.kind].lanes.map(Math.abs)), x = s.axis === 'x';
  const clear = (v, off) => !ctx.cross.some((l) => Math.abs(v - l.c) < l.w / 2 + 1) // out of every crossing and T-junction's mouth
    && !inRing(ctx, s, v, 4) && !(layout.expressway && onRamp(layout, ...spot(s, v, off)));
  for (let v = a + 7, k = 0; v < b - 3; v += 30, k++) {
    for (const side of [-1, 1]) if (clear(v, side * gut)) part(root, box(x ? 0.9 : 0.45, 0.03, x ? 0.45 : 0.9, 0), grate, ...lift(spot(s, v, side * gut), 0.06)).userData.drain = 'grate';
    if (k % 2 === 0 && v + 11 < b - 3 && clear(v + 11, lane)) part(root, cyl(0.38, 0.38, 0.03, 14), cover, ...lift(spot(s, v + 11, lane), 0.06)).userData.drain = 'manhole';
  }
}

// At each crossing along street s: a stop line across the incoming lanes of every segment cars drive on (traffic
// keeps right, so cars heading +v use the `right` half), and a zebra across s in line with each of the crossing
// street's sidewalks wherever s carries cars on that side.
function crossings(ctx, s, segs) {
  const { paint, lo, hi } = ctx, R = kerbOf(s), right = s.axis === 'x' ? 1 : -1;
  for (const g of segs) {
    if (!carries(g.kind) || stub(ctx, s, g)) continue; // a stub: no stop line, no zebra
    const { edge } = STREETS[g.kind];
    for (const [l, dir] of [[g.l1, 1], [g.l0, -1]]) { // dir: the way the cars approaching l on this segment drive
      const stop = l.c - dir * (round(ctx, s, l) ? RING_OUT + 0.3 : stopAt(l)), flow = s.line.flow?.[s.axis], inner = medianHalf(ctx, s, g.kind, l);
      if (ctx.layout.expressway && WIDE.has(g.kind) && underRamps(ctx.layout, s, l)) { /* the avenue has priority there: no stop line */ }
      else if (g.kind === 'oneway') { if (dir === flow && stop > lo && stop < hi) lay(ctx, s, 0.45, 0.02, 2 * edge - 0.3, paint, stop, 0, 0.01); } // all its lanes come in
      else if (stop > lo && stop < hi) lay(ctx, s, 0.45, 0.02, edge - inner - 0.3, paint, stop, dir * right * (inner + 0.15 + (edge - inner - 0.3) / 2), 0.01);
      const at = l.c - dir * zebraAt(l);
      if (round(ctx, s, l) || inRing(ctx, s, at) || at < lo || at > hi) continue; // none on the outside of the city: no one walks there
      if (!hasZebra(ctx.layout, s.axis, s.line, l, -dir)) continue;
      for (let off = -R + 0.6; off < R; off += 1.2) {
        if (Math.abs(off) < inner + 0.2) continue; // the median is a refuge, not paint
        lay(ctx, s, ZEBRA_W, 0.02, 0.6, paint, at, off, 0.01).userData.whole = true; // kept a rectangle in the old town (city.js settleProps)
      }
    }
  }
}

// Along each block of a street (between the lane paint's ends a and b at crossings l0 and l1), the parts that
// depend on its kind. Approaches: on main streets and the boulevard an arrow in each lane, painted straight on the
// road (since 2026-11-15 there is no darker wear band under it). The ring road: bays between the traffic lanes and
// the kerb, in runs of three 6 m bays marked off with short lines, then a kerb build-out with a tree; about half the
// bays hold a parked car facing the traffic. The boulevard: small cold-white studs set into the road along each
// zebra's edges, lit, so its crossings read from far off.
const BAY = 6;
function block(ctx, s, a, b, l0, l1) {
  const { kit, paint, rand, root } = ctx, { lanes, edge, median } = STREETS[s.kind], R = kerbOf(s), right = s.axis === 'x' ? 1 : -1;
  const big = WIDE.has(s.kind) || s.kind === 'street' || s.kind === 'oneway';
  for (const [end, dir, l] of [[b, 1, l1], [a, -1, l0]]) { // dir: the way the cars approaching this end drive
    if (end < ctx.lo + 1 || end > ctx.hi - 1 || (s.kind === 'oneway' && dir !== s.line.flow[s.axis])) continue; // one way: arrows show which
    lanes.forEach((off) => {
      const o = dir * right * off;
      if (big && !round(ctx, s, l) && b - a > 16) ctx.slots.push({ s, l, v: end - dir * 7, o, dir }); // painted once the lanes' moves are known
    });
  }
  if (s.kind === 'ring') {
    const curb = kit.kerb(palette.roseGrey), paving = kit.paving(palette.slate), mid = (edge + R) / 2;
    for (const side of [-1, 1]) {
      let v = a + 4;
      while (v + 3 * BAY + 5 < b - 4) {
        for (let k = 0; k <= 3; k++) lay(ctx, s, 0.12, 0.02, R - edge, paint, v + k * BAY, side * mid, 0.01);
        for (let k = 0; k < 3; k++) { // every bay, for the cars that park and drive (life.js trips); about half hold one at first
          const taken = rand() >= 0.5, along = v + (k + 0.5) * BAY, [x, z] = spot(s, along, side * mid);
          ctx.bays.push({ x, z, axis: s.axis, c: s.c, along, dir: side * right, taken }); // dir: its side's traffic, which a car in it faces
        }
        const bo = v + 3 * BAY + 2.5; // the build-out: paving out to the bays' edge, kerbed, with a tree
        lay(ctx, s, 5, 0.18, R - edge, paving, bo, side * mid, 0.09);
        lay(ctx, s, 5, 0.22, 0.35, curb, bo, side * (edge + 0.175), 0.11);
        tree(kit, root, ...spot(s, bo, side * mid), 5.5, undefined, 'broad');
        v += 3 * BAY + 5;
      }
    }
  }
  if (s.kind === 'boulevard') {
    const stud = kit.glow(palette.coldWhite, 1.6);
    for (const [l, dir] of [[l0, 1], [l1, -1]]) {
      if (round(ctx, s, l) || !hasZebra(ctx.layout, s.axis, s.line, l, dir)) continue;
      for (const e of [-1, 1]) {
        const v = l.c + dir * (zebraAt(l) + e * (ZEBRA_W / 2 + 0.2));
        for (let off = -R + 0.8; off < R; off += 1.6) if (Math.abs(off) > median / 2 + 0.3) lay(ctx, s, 0.18, 0.03, 0.18, stud, v, off, 0.015);
      }
    }
  }
}

// Which ways lane k (0 innermost) of n on a street of `kind` may go at a crossing (life.js turns follow the same
// rule): on the boulevard and its avenue the inner lane turns left only, the outer goes straight or right, any
// between straight on; on other streets the inner lane goes straight or left, the outer straight or right; one-lane
// streets anywhere.
export const lanesMay = (kind, k, n) => {
  if (n === 1) return ['straight', 'left', 'right'];
  if (WIDE.has(kind)) return k === 0 ? ['left'] : k === n - 1 ? ['straight', 'right'] : ['straight'];
  return k === 0 ? ['straight', 'left'] : ['straight', 'right'];
};
// The moves each lane into a crossing really has, on the whole road graph (roadNet, carried out of town by desert.js
// outOfTown): I.moves, [{ move, out }] per lane I. Cars drive these (life.js paths) and the arrows are painted from
// them (paintArrow), so the two cannot disagree. Dead-end lanes are dropped first. A lane takes the moves its rules
// allow (I.may where a crossing has its own, interchange.js turnsAt, else lanesMay) into the lane they lead to; with
// none, the outer lane where the boulevard narrows merges straight on; with still none, it takes any turn that fits
// (ADR-0016 addendum 2026-11-15). Returns roads.
const heading = (L) => (L.axis === 'x' ? [L.dir, 0] : [0, L.dir]);
const moveOf = (I, O) => {
  const [ix, iz] = heading(I), [ox, oz] = heading(O), cross = ix * oz - iz * ox;
  if (cross === 0) return ix === ox && iz === oz ? 'straight' : null; // never a u-turn
  return cross > 0 ? 'right' : 'left';
};
// A u-turn, only where lane I's street runs on into closed land (I.back, roadNet; ADR-0021): back along the same
// corridor the other way, the edge of the open city's network.
const turnsBack = (I, O) => I.back && O.axis === I.axis && Math.abs(O.c - I.c) < 1 && O.dir === -I.dir;
// Straight on into the same lane; where a crossing has its own lane rules (I.may, interchange.js turnsAt) into the
// lane in the same place across the road, as the number of lanes changes there.
const fits = (I, O, m) => (m === 'straight' ? (I.may ? Math.abs(O.off - I.off) < 0.1 : O.k === I.k) : m === 'right' ? O.k === O.n - 1 : O.k === 0);
export function laneMoves(roads) {
  const { nodes, links } = roads;
  // A street that stops short (at a walk, or at the headquarters' campus) is a dead end: its lanes carry no
  // traffic either way, and neither do lanes that only lead into one.
  for (let dead = [null]; dead.length;) {
    dead = links.filter((L) => L.end && !L.end.outs.some((O) => L.end.type === 'free' || moveOf(L, O) || turnsBack(L, O)));
    const gone = new Set(dead.flatMap((L) => [L, ...links.filter((O) => O.start === L.end && O.end === L.start && O.axis === L.axis)]));
    for (const L of gone) {
      links.splice(links.indexOf(L), 1);
      L.start?.outs.splice(L.start.outs.indexOf(L), 1);
      L.end?.ins.splice(L.end.ins.indexOf(L), 1);
    }
  }
  for (const N of nodes) for (const I of N.ins) {
    if (N.type === 'free') { // the interchange: on along the road or onto a ramp, no stopping (onto: only those, desert.js checkpointLanes)
      I.moves = N.outs.filter((O) => !I.onto || I.onto.includes(O)).map((O) => ({ move: O.ramp ? 'right' : 'straight', out: O }));
      continue;
    }
    const options = N.outs.map((O) => ({ O, m: moveOf(I, O) })).filter(({ m }) => m && !(N.type === 'round' && m === 'left') && (!I.may || I.may.includes(m)));
    let ok = options.filter(({ O, m }) => (I.may ?? lanesMay(I.kind, I.k, I.n)).includes(m) && fits(I, O, m));
    if (!ok.length) ok = options.filter(({ O, m }) => m === 'straight' && O.k === Math.min(I.k, O.n - 1)); // where the boulevard narrows, its outer lane merges
    if (!ok.length) ok = options.filter(({ O, m }) => m !== 'straight' && fits(I, O, m)); // shortcut: any turn that fits, until a later traffic PR gives an explicit rule (ADR-0016 addendum)
    I.moves = ok.map(({ O, m }) => ({ move: m, out: O }));
    // At the edge of the open city the inner lane, and any lane with nowhere else to go, turns back into the inner
    // lane the other way: round the island at the roundabout (its lights' 'right'), elsewhere across the oncoming
    // lanes like a left, under the same lights and giving way the same.
    const back = N.outs.find((O) => turnsBack(I, O) && O.k === 0);
    if (back && (I.k === 0 || !I.moves.length)) I.moves.push({ move: N.type === 'round' ? 'right' : 'left', out: back, back: true });
  }
  return roads;
}

// The arrow for slot A (block: an approach lane on a main street, the boulevard or a one-way street, 7 m short of
// its crossing), from the moves of the lane under it. None where that lane was dropped (a dead end). Returns the
// arrow painted, as [{ key, axis, dir, at, moves }], or [] (the arrow test reads these).
function paintArrow(ctx, roads, { s, l, v, o, dir }) {
  const key = s.axis === 'x' ? `${Math.round(l.c)}|${Math.round(s.c)}` : `${Math.round(s.c)}|${Math.round(l.c)}`;
  const I = roads.nodes.find((N) => N.key === key)?.ins.find((L) => L.axis === s.axis && L.dir === dir && Math.abs(L.at - (s.c + o)) < 0.05);
  const moves = [...new Set((I?.moves ?? []).filter((m) => !m.back).map((m) => m.move))]; // no arrow for a u-turn
  if (!moves.length) return [];
  arrow(ctx, s, v, o, dir, moves);
  return [{ key, axis: s.axis, dir, at: I.at, moves }];
}

// An arrow painted in a lane at v along street s, offset off, pointing dir (+1 or -1 along s), one for each of its
// moves: filled, stretched along the lane (6.3 m by 2.5 m at most) so it still reads from a driver's low view, as
// road arrows are. One shaft 0.3 m wide; a solid head straight ahead; each turn a branch curving smoothly off the
// shaft at the same point, 55 degrees out, with its own solid head, clear of the straight one. One flat mesh per
// set of moves (arrowGlyph), laid on the road.
function arrow(ctx, s, v, off, dir, moves) {
  const [x, z] = spot(s, v, off), turn = s.axis === 'x' ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : dir > 0 ? 0 : Math.PI;
  part(ctx.root, arrowGlyph(moves), ctx.paint, x, 0.021, z).rotation.y = turn;
}
// The glyph for a set of moves, cached: triangles in a frame with +z along the lane (the way cars drive) and +x to
// the drivers' left, so the mesh's rotation alone lays it in any lane. Painted width W; a turn branch leaves the
// shaft at U0, curving on radius R through A.
const glyphs = new Map(), W = 0.3, U0 = -0.5, R = 1.15, A = 0.96;
function arrowGlyph(moves) {
  const key = ['straight', 'left', 'right'].filter((m) => moves.includes(m)).join();
  if (glyphs.has(key)) return glyphs.get(key);
  const pos = [], tri = (...q) => { // q: three [along, right] points; wound to face up
    const p = q.map(([u, c]) => [-c, u]), up = (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]) - (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]);
    for (const [px, pz] of up > 0 ? p : [p[0], p[2], p[1]]) pos.push(px, 0, pz);
  };
  const quad = (a, b, c, d) => (tri(a, b, c), tri(a, c, d));
  const straight = moves.includes('straight'), h = W / 2;
  quad([-3.6, -h], [straight ? 1.3 : U0 + h, -h], [straight ? 1.3 : U0 + h, h], [-3.6, h]);
  if (straight) tri([1.25, -0.5], [2.7, 0], [1.25, 0.5]);
  for (const [m, w] of [['left', -1], ['right', 1]]) {
    if (!moves.includes(m)) continue;
    const at = (f) => { // the branch's centre line at angle f round its curve: [point, heading, across]
      const t = [Math.cos(f), w * Math.sin(f)];
      return [[U0 + R * Math.sin(f), w * R * (1 - Math.cos(f))], t, [-t[1], t[0]]];
    };
    const edge = (f, e) => { const [p, , n] = at(f); return [p[0] + e * n[0], p[1] + e * n[1]]; };
    for (let k = 0; k < 6; k++) quad(edge((A * k) / 6, -h), edge((A * (k + 1)) / 6, -h), edge((A * (k + 1)) / 6, h), edge((A * k) / 6, h));
    const [p, t, n] = at(A), b = [p[0] - 0.05 * t[0], p[1] - 0.05 * t[1]]; // the head's base just back over the branch's end
    tri([b[0] - 0.42 * n[0], b[1] - 0.42 * n[1]], [b[0] + 0.9 * t[0], b[1] + 0.9 * t[1]], [b[0] + 0.42 * n[0], b[1] + 0.42 * n[1]]);
  }
  const g = new THREE.BufferGeometry(), count = pos.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [0, 1, 0]).flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.filter((_, i) => i % 3 !== 1).map((q) => q / REPEAT), 2));
  glyphs.set(key, g);
  return g;
}

// Kerbside on main streets and the boulevard: a shuttle stop on each side of most blocks, set at the kerb so the
// walkway behind it stays clear (walkers keep 1.9 m or more in from the kerb, people.js), sliding along to keep
// clear of lamps; the two sides' stops are staggered. A slim steel frame, a back panel of dark glass, a roof with a
// lit cold-cyan edge, a bench, and a small amber display with the line and the next shuttle.
function kerbside(ctx, s) {
  const { kit, root, lampsAt } = ctx, R = kerbOf(s), r = rng(Math.round(s.c * 3 + (s.axis === 'x' ? 11 : 17)) >>> 0);
  const steel = kit.steel(palette.charcoal, 0.6), glass = kit.veil(palette.smokedGlass, 0.55), edge = kit.glow(palette.neonCyan, 1.2);
  for (const g of segments(ctx, s)) {
    const a = g.a + stopAt(g.l0) + 4, b = g.b - stopAt(g.l1) - 4;
    if (!carries(g.kind) || b - a < 24 || r() < 0.4) continue;
    for (const side of [-1, 1]) {
      if (r() < 0.3) continue;
      let v = (a + b) / 2 + side * 6;
      while (lampsAt.some(([x, z]) => Math.hypot(x - spot(s, v, side * R)[0], z - spot(s, v, side * R)[1]) < 5)) v += 2;
      if (v > b || (ctx.layout.expressway && onRamp(ctx.layout, ...spot(s, v, side * R)))) continue;
      const grp = new THREE.Group(), [x, z] = spot(s, v, side * (R + 1)), line = pick(r, [3, 7, 9]); // few lines, few display textures
      grp.position.set(x, 0.18, z);
      grp.rotation.y = s.axis === 'z' ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : side > 0 ? Math.PI : 0; // open to the street (+z)
      root.add(grp);
      for (const px of [-1.6, 1.6]) part(grp, box(0.08, 2.5, 0.08, 0), steel, px, 1.25, -0.5);
      part(grp, box(3.4, 0.08, 1.5, 1), steel, 0, 2.55, 0.1);
      part(grp, box(3.4, 0.04, 0.04, 0), edge, 0, 2.5, 0.85);
      part(grp, box(3.2, 1.9, 0.04, 0), glass, 0, 1.25, -0.52);
      part(grp, box(2.2, 0.06, 0.4, 1), steel, 0, 0.45, -0.25);
      part(grp, new THREE.PlaneGeometry(0.9, 0.34), kit.display([`LINE ${line}`, `${pick(r, [2, 5])} MIN`], 240, 90), 1.1, 2.15, 0.15);
    }
  }
}

// The boulevard's median between crossings l0 and l1: a kerbed, planted strip running up to each zebra with a
// rounded nose, the zebra crossing it at grade between two pairs of bollards (a refuge for people waiting halfway),
// and a few slim dark-leaved trees: the median should read as landscaping, not a forest. Short of each stop line
// it narrows to a nose half a metre wide, leaving the inner lane as a left-turn lane (lanesMay). Where the
// expressway's median ramps run in the avenue's median (interchange.js), no trees under them; it stays narrow
// (medianHalf) between them until they lift off its level, and runs on unbroken across the crossing under them.
function medianStrip(ctx, s, inner, l0, l1) {
  const { kit, root, layout } = ctx, curb = kit.kerb(palette.roseGrey), bed = kit.concrete(palette.oliveGrey), steel = kit.steel(palette.charcoal, 0.6);
  const ix = layout.expressway && s.kind === 'avenue' && medianHalf(ctx, s, s.kind, l0) !== inner, shut = (l) => layout.expressway && underRamps(layout, s, l);
  const end = (l) => (shut(l) ? 0 : round(ctx, s, l) ? RING_OUT + 2 : zebraAt(l) + ZEBRA_W / 2 + 0.3);
  const strip = (a, b, r, roundA, roundB) => { // from a to b, r either side, rounded at either end
    const [u, v] = [roundA ? a + r : a, roundB ? b - r : b];
    if (v - u < 0.5) return;
    lay(ctx, s, v - u, 0.25, 2 * r, curb, (u + v) / 2, 0, 0.12);
    lay(ctx, s, v - u, 0.04, 2 * r - 0.7, bed, (u + v) / 2, 0, 0.26);
    for (const [on, c] of [[roundA, u], [roundB, v]]) {
      if (!on) continue;
      part(root, cyl(r, r, 0.25, 16), curb, ...lift(spot(s, c, 0), 0.12));
      part(root, cyl(r - 0.35, r - 0.35, 0.04, 16), bed, ...lift(spot(s, c, 0), 0.26));
    }
  };
  const a = l0.c + end(l0), b = l1.c - end(l1), lifted = ix ? l0.c + Math.ceil(landing.fill) : a; // where the median ramps' fill ends (its walls never stand in the wide strip)
  if (ix) strip(a, lifted + 0.3, medianHalf(ctx, s, s.kind, l0), true, false); // into the wide strip's nose
  strip(lifted, b, inner, !shut(l0), !shut(l1));
  const bare = (v) => layout.expressway && Math.abs(s.c - plan(layout).z0) < 1 && v > plan(layout).west.c && v < plan(layout).x0; // under the median ramps
  for (let v = a + 10; v < b - 8; v += s.kind === 'avenue' ? 14 : 28) if (!bare(v)) tree(kit, root, ...spot(s, v, 0), 6, palette.mistTeal, 'broad'); // the avenue's wide median: a closer row
  for (const [l, dir] of [[l0, 1], [l1, -1]]) { // the zebras at this stretch's two ends
    if (round(ctx, s, l) || !hasZebra(ctx.layout, s.axis, s.line, l, dir)) continue;
    const r = medianHalf(ctx, s, s.kind, l);
    for (const off of [-r + 0.3, r - 0.3]) for (const e of [-1, 1]) {
      const v = l.c + dir * (zebraAt(l) + e * (ZEBRA_W / 2 + 0.15));
      part(root, cyl(0.1, 0.1, 0.9, 8), steel, ...lift(spot(s, v, off), 0.45));
      part(root, cyl(0.105, 0.105, 0.08, 8), ctx.paint, ...lift(spot(s, v, off), 0.82)); // a reflective band
    }
  }
}
// Half the median's width on a stretch of `kind` of street s next to its crossing with l: as STREETS has it, but
// where the median ramps come down beside it at the crossing they meet the boulevard at, a narrow strip between them.
function medianHalf(ctx, s, kind, l) {
  const { layout } = ctx, half = STREETS[kind].median / 2;
  if (!layout.expressway || kind !== 'avenue' || s.axis !== 'x') return half;
  const { z0, west } = plan(layout);
  return Math.abs(s.c - z0) < 1 && Math.abs(l.c - west.c) < 1 ? 1.5 : half;
}

// Pedestrian street on segment g: the roadway paved over between crossings, with trees, planters and benches down
// the middle, and on most long stretches a food street (food below) in place of them for a while. On a main line
// (a walk) people sit and buy there (people.js); the old town's market lanes are scenery for now.
function walk(ctx, s, g, pave) {
  const { kit, rand } = ctx, roadway = 2 * kerbOf(s), own = !s.line.mid;
  const paving = kit.paving(palette.roseGrey), planter = kit.concrete(palette.gunmetal), bench = kit.steel(palette.charcoal, 0.8);
  const a = g.a + g.l0.w / 2, b = g.b - g.l1.w / 2, [p0, p1] = pave ?? [a, b]; // pave: the paving's own extent (a stub's, closure)
  lay(ctx, s, p1 - p0, 0.18, roadway, paving, (p0 + p1) / 2, 0, 0.09);
  const [f0, f1] = food(ctx, s, a, b, own);
  for (let v = a + 6; v < b - 4; v += 12) {
    // Every choice is drawn even where the food street is, so the rest of the planting stays as it was.
    const side = rand() < 0.5 ? -1 : 1, isTree = rand() < 0.6, h = isTree ? 5 + rand() * 2 : 0, seat = rand() < 0.5;
    if (v + 4 > f0 && v - 2 < f1) continue;
    if (isTree) tree(kit, ctx.root, ...spot(s, v, side * 2), h, undefined, 'columnar');
    else lay(ctx, s, 2.4, 0.6, 1.2, planter, v, side * 2, 0.48, 1);
    if (seat) {
      lay(ctx, s, 1.8, 0.45, 0.5, bench, v + 3, -side * 2.2, 0.4, 1);
      if (own) ctx.benches.push([...spot(s, v + 3, -side * 2.2), s.axis, -side]); // people.js seats people here, facing away from the trees
    }
  }
}

// A stub (city.js layout.stub) on segment g of street s: a car-free continuation of the walk it meets, paved and
// planted as a walk (its own draws, so the rest of the city's stay as they were), the paving running on across the
// crossing with the walk (and on to a walk's paving beyond it) and back to the car street's kerb line. There a kerb
// runs straight across its mouth between the blocks' square corners (blocks), with bollards just behind it, so from
// the car street it reads as a pedestrian entrance. No road paint, stop line or zebra (crossings).
function closure(ctx, s, g) {
  const { kit, root, layout } = ctx, R = kerbOf(s), across = s.axis === 'x' ? 'z' : 'x';
  const [lw, lc, d] = carries(g.l0.kind[across]) ? [g.l1, g.l0, 1] : [g.l0, g.l1, -1]; // the walk's end, the car end; d: toward the walk
  const vw = lw.c - d * kerbOf(lw), vc = lc.c + d * kerbOf(lc), paving = kit.paving(palette.roseGrey); // the walk's near kerb line; the car street's
  walk({ ...ctx, rand: rng((Math.round(s.c * 3 + g.a * 7) >>> 0) + (s.axis === 'x' ? 1 : 2)) }, s, g, [Math.min(vw, vc), Math.max(vw, vc)]);
  lay(ctx, s, 2 * kerbOf(lw), 0.18, s.w, paving, lw.c, 0, 0.09); // the crossing with the walk, out to the walk's own paving either side
  const far = lw.c + d * kerbOf(lw), beyond = layout.kindAt(s.line, s.axis, lw.c + d * (lw.w / 2 + 1)) === 'walk' ? lw.c + d * (lw.w / 2) : far;
  if (beyond !== far) lay(ctx, s, lw.w / 2 - kerbOf(lw), 0.18, 2 * R, paving, (far + beyond) / 2, 0, 0.09); // on to a walk beyond (a market lane's paving)
  const steel = kit.steel(palette.charcoal, 0.6);
  lay(ctx, s, 0.35, 0.22, 2 * R, kit.kerb(palette.roseGrey), vc + d * 0.175, 0, 0.11); // the kerb across the mouth, in line with the blocks'
  for (let off = -R + 0.65; off < R - 0.3; off += 1.3) {
    part(root, cyl(0.1, 0.1, 0.9, 8), steel, ...lift(spot(s, vc + d * 1.1, off), 0.63));
    part(root, cyl(0.105, 0.105, 0.08, 8), ctx.paint, ...lift(spot(s, vc + d * 1.1, off), 1)); // a reflective band
  }
}

// A food street on a walk's stretch from a to b, on about three in four of the long ones: two or three stalls down
// one side, facing the middle, each a different kind (stall below), and a cafe terrace down the other: small
// round tables, each under its own hexagonal parasol with a lit rim, and a neon totem with the cafe's name. Warm
// light pools on the paving under every stall and table. Returns the part of the stretch it takes, [from, to]
// ([Infinity, -Infinity] if none). ctx.food gets every stall and stool (people.js puts vendors, customers and
// diners there).
function food(ctx, s, a, b, own = true) {
  const r = rng(Math.round(s.c * 7 + a * 13 + 5) >>> 0);
  if (b - a < 46 || r() < 0.25) return [Infinity, -Infinity];
  const len = 34, from = a + 6 + r() * (b - a - len - 12), side = r() < 0.5 ? -1 : 1;
  const { kit, root } = ctx, m = {
    steel: kit.steel(palette.gunmetal, 0.6), dark: kit.steel(palette.charcoal, 0.7), cream: kit.steel(palette.cream, 0.5),
    bulbs: kit.glow(palette.warmWindow, 2.2), lantern: kit.glow(palette.neonRed, 1.1) };
  const face = (toward) => (s.axis === 'z' ? (toward > 0 ? Math.PI / 2 : -Math.PI / 2) : toward > 0 ? 0 : Math.PI);
  const group = (v, off, toward) => { // a frame on the paving whose +z faces across the street, toward side `toward`
    const g = new THREE.Group(), [x, z] = spot(s, v, off);
    g.position.set(x, 0.18, z);
    g.rotation.y = face(toward);
    root.add(g);
    g.updateMatrixWorld(true);
    return g;
  };
  const kinds = ['noodle', 'cart', 'grill', 'drinks'].sort(() => r() - 0.5), stalls = 2 + (r() < 0.5 ? 1 : 0);
  for (let k = 0; k < stalls; k++) {
    const v = from + 4 + (k * (len - 8)) / (stalls - 1), g = group(v, side * 2.8, -side), color = pick(r, WARM);
    const vent = stall(kit, g, kinds[k], color, r, m);
    pool(g, 2.4, color, 0, 0.6);
    const [x, z] = spot(s, v, side * 2.8);
    if (own) ctx.food.push({ kind: 'stall', x, z, heading: face(-side), along: s.axis, line: s.c,
      steam: vent && new THREE.Vector3(...vent).applyMatrix4(g.matrixWorld).toArray() });
  }
  // The terrace.
  const tint = pick(r, [palette.neonCyan, palette.sodium, palette.neonPink]), rim = kit.glow(tint, 1.4);
  const totem = group(from + (r() < 0.5 ? 1 : len - 1), -side * 2.4, side);
  part(totem, box(0.3, 2.8, 0.7, 1), m.dark, 0, 1.4, 0);
  part(totem, new THREE.PlaneGeometry(0.55, 2.3), kit.sign(pick(r, CAFES), tint, true), 0, 1.5, 0.16);
  part(totem, box(0.32, 0.05, 0.72), rim, 0, 2.82, 0);
  const tables = 3 + (r() < 0.5 ? 1 : 0);
  for (let k = 0; k < tables; k++) {
    const v = from + 5 + (k * (len - 10)) / (tables - 1), g = group(v, -side * 2.4, side);
    part(g, cyl(0.42, 0.42, 0.04, 16), m.dark, 0, 0.76, 0);
    part(g, cyl(0.05, 0.05, 0.74, 6), m.steel, 0, 0.38, 0);
    part(g, cyl(0.24, 0.26, 0.03, 12), m.steel, 0, 0.015, 0);
    part(g, cyl(0.05, 0.05, 0.09, 8), rim, 0, 0.83, 0); // a small lamp on each table
    part(g, cyl(0.03, 0.03, 1.55, 6), m.steel, 0, 1.6, 0); // the parasol: pole, hexagonal top, lit rim, bulbs
    part(g, cyl(0.12, 1.25, 0.28, 6), m.dark, 0, 2.48, 0);
    ring(g, 1.22, 0.025, rim, 0, 2.34, 0, 6, 4).rotation.z = Math.PI / 6; // its corners under the parasol's
    for (let c = 0; c < 6; c++) part(g, box(0.06, 0.06, 0.06, 0), m.bulbs, Math.cos(c * Math.PI / 3) * 1.1, 2.26, Math.sin(c * Math.PI / 3) * 1.1);
    pool(g, 1.8, palette.sodium, 0, 0);
    const seats = 2 + Math.floor(r() * 3), turn = r() * Math.PI, [tx, tz] = spot(s, v, -side * 2.4);
    for (let n = 0; n < seats; n++) {
      const ang = turn + (n * Math.PI * 2) / seats, sx = Math.sin(ang) * 0.75, sz = Math.cos(ang) * 0.75;
      part(g, cyl(0.17, 0.17, 0.05, 12), m.dark, sx, 0.42, sz);
      part(g, cyl(0.03, 0.04, 0.4, 6), m.steel, sx, 0.2, sz);
      part(g, cyl(0.07, 0.05, 0.05, 10), m.cream, sx * 0.55, 0.8, sz * 0.55); // a bowl in front of each seat
      const w = new THREE.Vector3(sx, 0, sz).applyMatrix4(g.matrixWorld);
      if (own) ctx.food.push({ kind: 'stool', x: w.x, z: w.z, heading: Math.atan2(tx - w.x, tz - w.z), table: [tx, tz], along: s.axis, line: s.c });
    }
  }
  return [from, from + len];
}

// A warm pool of light on the paving, radius rad, in frame g (one additive material a colour, shared).
const pools = new Map();
function pool(g, rad, color, x, z) {
  if (!pools.has(color)) pools.set(color, new THREE.MeshBasicMaterial({ map: radialTexture(128), color, transparent: true,
    opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
  part(g, new THREE.CircleGeometry(rad, 20), pools.get(color), x, 0.03, z).rotation.x = -Math.PI / 2;
}

// One food stall of `kind` in frame g (+z toward its customers; they stand 1.35 m out and sit on two stools 0.95 m
// out, the vendor 0.6 m behind the front): a noodle counter with its kitchen unit and canopy, a noodle cart on
// wheels under a small roof, a skewer grill of glowing coals under a smoke hood with a flue, or a drinks kiosk with
// a lit fridge and a neon ring. Every kind has a lit name, a menu screen (a live amber display), a blade sign on a
// pole beside it, warm bulbs and two stools. Returns where its steam rises from, in g (null: none).
function stall(kit, g, kind, color, r, m) {
  const light = kit.glow(color, 1.6), name = pick(r, FOOD[kind]), menu = pick(r, {
    noodle: [['NOODLES', '6 CR'], ['DUMPLINGS', '9 CR'], ['HOT SOUP', '5 CR']], cart: [['BUNS', '3 CR'], ['ODEN', '5 CR']],
    grill: [['SKEWERS', '4 CR'], ['VAT MEAT', '7 CR']], drinks: [['ICE TEA', '2 CR'], ['SODA', '2 CR'], ['KOFI', '3 CR']] }[kind]);
  const bulbs = (y, z, w) => {
    part(g, box(w, 0.012, 0.012), m.dark, 0, y + 0.03, z);
    for (let i = 0; i < 8; i++) part(g, box(0.07, 0.07, 0.07, 0), m.bulbs, -w / 2 + (i + 0.5) * (w / 8), y - 0.07 * Math.sin(((i + 0.5) / 8) * Math.PI), z);
  };
  const front = (w, h, d, y = 0) => { // a counter: body, top and a lit edge
    part(g, box(w, h, d, 1), m.steel, 0, y + h / 2, 0);
    part(g, box(w + 0.15, 0.05, d + 0.15), m.dark, 0, y + h + 0.02, 0.05);
    part(g, box(w, 0.05, 0.02), light, 0, y + h - 0.15, d / 2 + 0.01);
  };
  let vent = null;
  if (kind === 'noodle') {
    front(2.4, 0.95, 0.8);
    part(g, box(2.4, 2.3, 0.45, 1), m.dark, 0, 1.15, -0.95); // the vendor stands between
    part(g, new THREE.PlaneGeometry(1.4, 0.5), kit.display(menu, 280, 100), 0, 1.75, -0.72);
    for (const x of [-1.2, 1.2]) part(g, box(0.06, 1.6, 0.06), m.dark, x, 1.8, 0.45);
    part(g, box(2.9, 0.08, 2.1, 1), m.dark, 0, 2.62, -0.2);
    part(g, box(2.9, 0.06, 0.04), light, 0, 2.58, 0.85);
    part(g, new THREE.PlaneGeometry(2.1, 0.5), kit.sign(name, color), 0, 2.95, 0.86);
    for (const x of [-1.05, 1.05]) part(g, cyl(0.12, 0.12, 0.3, 10), m.lantern, x, 2.28, 0.7);
    bulbs(2.47, 0.88, 2.7);
    part(g, cyl(0.2, 0.18, 0.28, 14), m.steel, -0.6, 1.13, -0.15);
    vent = [-0.6, 1.3, -0.15];
  } else if (kind === 'cart') {
    front(1.9, 0.7, 0.85, 0.32);
    for (const x of [-0.7, 0.7]) for (const z of [-0.38, 0.38]) part(g, cyl(0.22, 0.22, 0.08, 14), m.dark, x, 0.22, z).rotation.x = Math.PI / 2;
    part(g, box(0.05, 0.05, 0.9), m.steel, 1.15, 0.9, 0); // the push bar
    for (const x of [-0.9, 0.9]) part(g, box(0.05, 1.3, 0.05), m.dark, x, 1.7, -0.35);
    const roof = part(g, box(2.3, 0.06, 1.5, 1), m.dark, 0, 2.38, 0);
    roof.rotation.x = -0.12; // a slight pitch toward the customers
    part(g, box(2.3, 0.05, 0.04), light, 0, 2.27, 0.73);
    part(g, new THREE.PlaneGeometry(1.7, 0.42), kit.sign(name, color), 0, 2.65, 0.6);
    part(g, new THREE.PlaneGeometry(0.9, 0.34), kit.display(menu, 240, 90), 0, 0.7, 0.44);
    bulbs(2.2, 0.74, 2.1);
    part(g, cyl(0.17, 0.15, 0.24, 14), m.steel, -0.45, 1.18, 0);
    part(g, cyl(0.12, 0.12, 0.3, 10), m.lantern, 0.95, 2.0, 0.6);
    vent = [-0.45, 1.32, 0];
  } else if (kind === 'grill') {
    front(2.4, 0.95, 0.8);
    part(g, box(1.6, 0.06, 0.5), kit.glow(palette.neonOrange, 2.2), 0, 1.0, -0.05); // the coals
    for (let i = 0; i < 9; i++) part(g, box(0.02, 0.02, 0.52), m.dark, -0.72 + i * 0.18, 1.05, -0.05);
    for (let i = 0; i < 6; i++) part(g, box(0.5, 0.015, 0.015), m.cream, -0.5 + i * 0.2, 1.08, -0.05).rotation.y = Math.PI / 2;
    part(g, box(2.4, 1.6, 0.45, 1), m.dark, 0, 0.8, -0.95);
    part(g, box(2.1, 0.55, 1.0, 1), m.steel, 0, 2.25, -0.15); // the hood
    part(g, cyl(0.12, 0.12, 1.4, 10), m.dark, 0.6, 3.2, -0.3); // its flue
    part(g, box(2.1, 0.05, 0.04), light, 0, 1.97, 0.36);
    for (const x of [-1.0, 1.0]) part(g, box(0.06, 1.0, 0.06), m.dark, x, 1.5, 0.3);
    part(g, new THREE.PlaneGeometry(1.8, 0.42), kit.sign(name, color), 0, 2.27, 0.36);
    part(g, new THREE.PlaneGeometry(1.2, 0.4), kit.display(menu, 260, 90), 0, 1.25, -0.72);
    bulbs(1.92, 0.42, 2.0);
    vent = [0, 1.4, -0.05];
  } else {
    front(2.4, 1.05, 0.7);
    part(g, box(2.2, 2.1, 0.5, 1), m.dark, 0, 1.05, -0.95);
    part(g, new THREE.PlaneGeometry(1.8, 1.4), kit.glow(palette.coldCyan, 0.9), 0, 1.25, -0.69); // the fridge's glass
    for (let i = 0; i < 4; i++) part(g, box(1.8, 0.03, 0.06), m.dark, 0, 0.7 + i * 0.37, -0.68);
    for (let i = 0; i < 5; i++) part(g, cyl(0.04, 0.035, 0.18, 8), kit.glow(pick(r, [palette.neonCyan, palette.neonPink, palette.sodium]), 1.2), -0.7 + i * 0.35, 0.95 + (i % 2) * 0.37, -0.75);
    part(g, box(2.7, 0.1, 1.9, 1), m.dark, 0, 2.5, -0.2);
    part(g, box(2.7, 0.05, 0.04), light, 0, 2.46, 0.75);
    ring(g, 0.42, 0.04, kit.glow(palette.neonCyan, 2), 0, 3.0, 0.3).rotation.x = 0; // standing, facing the street
    part(g, new THREE.PlaneGeometry(1.6, 0.4), kit.sign(name, color), -0.1, 2.8, 0.76);
    part(g, new THREE.PlaneGeometry(1.0, 0.36), kit.display(menu, 240, 90), 0, 0.75, 0.37);
    for (const x of [-0.6, -0.3, 0.5]) part(g, cyl(0.04, 0.035, 0.12, 8), m.cream, x, 1.13, 0.1);
    bulbs(2.35, 0.78, 2.5);
  }
  // The blade sign on its pole beside the stall, lit both ways along the street.
  part(g, box(0.06, 3.4, 0.06), m.dark, 1.5, 1.7, 0.55);
  for (const t of [-1, 1]) part(g, new THREE.PlaneGeometry(0.42, 1.5), kit.sign(name, color, true), 1.5 + t * 0.03, 2.55, 0.8).rotation.y = (t * Math.PI) / 2;
  part(g, new THREE.PlaneGeometry(1.5, 0.38), kit.holo(pick(r, ['OPEN 24H', 'HOT', 'FRESH VAT', 'SPICY', 'TAKE AWAY']), pick(r, [palette.neonCyan, palette.neonPink])), 0, 3.6, 0.2);
  for (const x of [-0.55, 0.55]) {
    part(g, cyl(0.17, 0.17, 0.05, 12), m.dark, x, 0.42, 0.95);
    part(g, cyl(0.03, 0.04, 0.4, 6), m.steel, x, 0.2, 0.95);
  }
  return vent;
}

// Where the boulevards meet: the tower's plaza. A big roundabout circles the tower's island (life.js traffic, hub);
// the corners of the four sectors round it, HUB tiles each way (park terrain in the sim, sim/rules.py HUB_PLAZA),
// are paved squares outside the ring road, kerbed along it, with trees. The tower and its hub stand on the island.
const ISLAND = 26;
const RING_OUT = ISLAND + 1.2 + STREETS.boulevard.lanes.at(-1) + 2.1; // the ring road's outer kerb
function plaza({ kit, root, paint, layout }, hub) {
  const { c, w } = hub, lanes = STREETS.boulevard.lanes, R = RING_OUT, near = kerbOf(hub), far = w / 2 + HUB * TILE;
  for (let k = 1; k < lanes.length; k++) { // dashed rings between the circling lanes
    const r = ISLAND + 1.2 + (lanes[k - 1] + lanes[k]) / 2;
    for (let a = 0; a < Math.PI * 2; a += 3 / r) {
      part(root, box(0.15, 0.02, 1.5, 0), paint, c + Math.cos(a) * r, 0.01, c + Math.sin(a) * r).rotation.y = -a;
    }
  }
  const paving = kit.paving(palette.slate), curb = kit.kerb(palette.roseGrey);
  part(root, cyl(ISLAND, ISLAND + 0.3, 0.4, 64), paving, c, 0.2, c);
  // One corner square outside the ring: x and z from `near` (the sectors' paving edge) to `far`, less the ring's disc.
  const knee = Math.sqrt(R * R - near * near), t0 = Math.atan2(knee, near), t1 = Math.atan2(near, knee);
  const arc = Array.from({ length: 13 }, (_, k) => t0 + ((t1 - t0) * k) / 12).map((t) => [Math.cos(t) * R, Math.sin(t) * R]);
  const corner = [[far, far], [near, far], ...arc, [far, near]];
  for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    // Shape y is -z: rotateX(-90 deg) lays the shape flat and turns the extrusion upwards.
    const shape = new THREE.Shape(corner.map(([x, z]) => new THREE.Vector2(sx * x, -sz * z)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / REPEAT, uv.getY(i) / REPEAT); // metres, as everywhere
    part(root, geo, paving, c, 0, c);
    for (let k = 0; k < arc.length - 1; k++) { // kerb along the ring
      const [[x0, z0], [x1, z1]] = [arc[k], arc[k + 1]].map(([x, z]) => [sx * x, sz * z]);
      const kerb = part(root, box(Math.hypot(x1 - x0, z1 - z0) + 0.1, 0.22, 0.35, 0), curb, c + (x0 + x1) / 2, 0.11, c + (z0 + z1) / 2);
      kerb.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    }
    for (const [x, z] of [[far - 6, far - 6], [far - 6, far - 16], [far - 16, far - 6]]) tree(kit, root, c + sx * x, c + sz * z, 7, undefined, 'umbrella');
  }
  telecomTower(kit, root, c, 0.4, c, layout.towerStage); // its stage (city.js; none: complete)
}

// Blocks: between every two corridors each way, a raised slab of paving out to the kerbs (the sidewalks are its
// edges), kerbed all round. Each corner is rounded by the smaller radius of the two streets that meet there
// (STREETS r: wide enough for a car turning out of the outer lane), or kept nearly square beside a service alley.
// The four blocks at the central crossing give up a corner to the tower's plaza (plaza() paves it). The outline
// is cut into short edges so the old town's warp bends it with the streets.
function blocks(ctx, hub) {
  const { kit, root, cross } = ctx, paving = kit.paving(palette.slate), curb = kit.kerb(palette.roseGrey);
  const cuts = ctx.layout.expressway ? blockCuts(ctx.layout).paving : [];
  const nearby = kerbCuts(cuts);
  const reach = hub.w / 2 + HUB * TILE;
  const radius = (x, z) => Math.min(STREETS[x.kind.z].r, STREETS[z.kind.x].r); // x runs along z, z along x
  for (let j = 0; j + 1 < cross.length; j++) for (let k = 0; k + 1 < cross.length; k++) {
    if (!ctx.layout.openBlock(j, k)) continue; // closed land: the desert's (openGround)
    const [X0, X1, Z0, Z1] = [cross[j], cross[j + 1], cross[k], cross[k + 1]];
    const [x0, x1, z0, z1] = [X0.c + kerbOf(X0), X1.c - kerbOf(X1), Z0.c + kerbOf(Z0), Z1.c - kerbOf(Z1)];
    // Corners counter-clockwise seen from above (x right, z down the page), each with its radius.
    // A corner beside a stub (city.js layout.stub), or where one meets its walk, is square: the stub is paved as part
    // of the walk, and the kerb runs straight across its mouth at the car end (closure).
    const { stub: st } = ctx.layout, xm = (X0.c + X1.c) / 2, zm = (Z0.c + Z1.c) / 2;
    const meets = (l, axis, m) => !CARS.has(m.kind[axis === 'x' ? 'z' : 'x']) && [-1, 1].some((d) => st(l, axis, m.c + d * (m.w / 2 + 1)));
    const corner = (X, Z) => (st(X, 'z', zm) || st(Z, 'x', xm) || meets(X, 'z', Z) || meets(Z, 'x', X) ? 0 : radius(X, Z));
    let pts = [[x0, z0, corner(X0, Z0)], [x1, z0, corner(X1, Z0)], [x1, z1, corner(X1, Z1)], [x0, z1, corner(X0, Z1)]];
    const sx = Math.sign((x0 + x1) / 2 - hub.c), sz = Math.sign((z0 + z1) / 2 - hub.c);
    if ([X0, X1].includes(hub) && [Z0, Z1].includes(hub)) { // a plaza block: its corner at the crossing is the plaza's
      const [kx, kz] = [hub.c + sx * reach, hub.c + sz * reach], at = pts.findIndex(([x, z]) => Math.abs(x - hub.c) < hub.w && Math.abs(z - hub.c) < hub.w);
      const [cx, cz] = pts[at], before = pts[(at + 3) % 4];
      // Walk round the notch: along the edge from the previous corner to the plaza, in to its far corner, out again.
      const viaX = before[0] === cx; // the previous corner shares this corner's x: that edge runs along z
      const notch = viaX ? [[cx, kz, 0], [kx, kz, 0], [kx, cz, 0]] : [[kx, cz, 0], [kx, kz, 0], [cx, kz, 0]];
      pts = [...pts.slice(0, at), ...notch, ...pts.slice(at + 1)];
    }
    // Cut where a landed ramp's lane crosses the sidewalk at road height, a sweep's closed sidewalk, and under a slip road low over the block (interchange.js blockCuts).
    for (const ring of cuts.reduce((rings, c) => rings.flatMap((r) => cutRing(r, c)), [outline(pts)])) slabOutline(kit, root, ring, paving, curb, nearby);
  }
}

// The outline of a polygon (corners [x, z, r]) with each corner rounded to its radius, as points every few metres.
function outline(corners) {
  const n = corners.length, out = [];
  for (let i = 0; i < n; i++) {
    const [px, pz, r] = corners[i], [ax, az] = corners[(i + n - 1) % n], [bx, bz] = corners[(i + 1) % n];
    const d1 = norm(px - ax, pz - az), d2 = norm(bx - px, bz - pz);
    const convex = d1[0] * d2[1] - d1[1] * d2[0] > 0;
    if (!r || !convex) {
      out.push([px, pz]);
      continue;
    }
    const cx = px - d1[0] * r + d2[0] * r, cz = pz - d1[1] * r + d2[1] * r; // the arc's centre
    for (let k = 0; k <= 4; k++) {
      const t = (k / 4) * (Math.PI / 2);
      out.push([cx + r * (-d2[0] * Math.cos(t) + d1[0] * Math.sin(t)), cz + r * (-d2[1] * Math.cos(t) + d1[1] * Math.sin(t))]);
    }
  }
  const fine = []; // long edges cut into pieces, so the warp can bend them
  out.forEach(([x, z], i) => {
    const [nx, nz] = out[(i + 1) % out.length], steps = Math.max(1, Math.ceil(Math.hypot(nx - x, nz - z) / 8));
    for (let k = 0; k < steps; k++) fine.push([x + ((nx - x) * k) / steps, z + ((nz - z) * k) / steps]);
  });
  return fine;
}
const norm = (x, z) => {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
};

// Paving inside an outline (0.18 m, textured in metres) and a kerb along it (0.35 m wide, standing 0.04 m proud).
// cuts: plan polygons [x, z] the kerb must stay out of (interchange.js blockCuts): a kerb piece reaching into one is
// cut back to its outline (its plan shape less the cut, extruded).
function slabOutline(kit, root, pts, paving, curb, nearby) {
  const shape = (ring) => ring.map(([x, z]) => new THREE.Vector2(x, -z)); // shape y is -z: rotateX(-90 deg) lays it flat
  const geo = (s, depth) => {
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / REPEAT, uv.getY(i) / REPEAT); // metres, as everywhere
    return g;
  };
  part(root, geo(new THREE.Shape(shape(pts)), 0.18), paving, 0, 0, 0);
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % pts.length], len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.01) continue;
    const [nx, nz] = norm(-(z1 - z0), x1 - x0); // inward for a counter-clockwise ring (x right, z down the page)
    const [tx, tz] = norm(x1 - x0, z1 - z0), q = [[-0.02, 0], [len + 0.02, 0], [len + 0.02, 0.35], [-0.02, 0.35]].map(([u, w]) => [x0 + tx * u + nx * w, z0 + tz * u + nz * w]);
    const cuts = nearby(x0, z0, x1, z1);
    const own = cuts.filter((c) => toRing(c, x0, z0) < 1e-6 && toRing(c, x1, z1) < 1e-6);
    const reach = (r) => cuts.filter((c) => !own.includes(c) && (r.some(([x, z]) => insideRing(c, x, z)) || cutRing(r, c)[0] !== r));
    if (own.length && !reach([[0, 0.005], [len, 0.005], [len, 0.35], [0, 0.35]].map(([u, w]) => [x0 + tx * u + nx * w, z0 + tz * u + nz * w])).length) { // along a cut's own edge: no overlap at its ends, just off the edge
      part(root, box(len, 0.22, 0.345, 0), curb, (x0 + x1) / 2 + nx * 0.1775, 0.11, (z0 + z1) / 2 + nz * 0.1775).rotation.y = -Math.atan2(z1 - z0, x1 - x0);
      continue;
    }
    const into = own.length ? reach(q) : cuts.filter((c) => q.some(([x, z]) => insideRing(c, x, z)) || cutRing(q, c)[0] !== q); // along a cut's edge and into another one (two cuts overlapping): cut back to that one
    if (into.length) { // across a cut's edge: cut back to it
      for (const r of into.reduce((rs, c) => rs.flatMap((k) => cutRing(k, c)), [q])) if (!into.some((c) => insideRing(c, ...r.reduce((m, p) => [m[0] + p[0] / r.length, m[1] + p[1] / r.length], [0, 0])))) part(root, geo(new THREE.Shape(shape(r)), 0.22), curb, 0, 0, 0);
      continue;
    }
    const kerb = part(root, box(len + 0.04, 0.22, 0.35, 0), curb, (x0 + x1) / 2 + nx * 0.175, 0.11, (z0 + z1) / 2 + nz * 0.175);
    kerb.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
  }
}

// Expand each cut once by more than the kerb width (0.35) plus its end overlap (0.02).
// Keep the original polygon order because each subtraction acts on the previous result.
export function kerbCuts(cuts) {
  const boxes = cuts.map((ring) => {
    const x = ring.map((p) => p[0]), z = ring.map((p) => p[1]);
    return { left: Math.min(...x) - 0.4, right: Math.max(...x) + 0.4, top: Math.min(...z) - 0.4, bottom: Math.max(...z) + 0.4 };
  });
  return (x0, z0, x1, z1) => cuts.filter((_, i) => {
    const b = boxes[i];
    return Math.max(x0, x1) >= b.left && Math.min(x0, x1) <= b.right && Math.max(z0, z1) >= b.top && Math.min(z0, z1) <= b.bottom;
  });
}

// A service alley (the outer sectors' mid streets): the asphalt between two blocks, with dumpsters and the odd
// planter along its edges, between the streets that cross it.
function alley(ctx, s) {
  const { kit, root, rand } = ctx, steel = kit.steel(palette.gunmetal, 0.8), planter = kit.concrete(palette.gunmetal), shrub = kit.concrete(palette.teal);
  const xs = crossingsOf(ctx, s);
  xs.slice(1).forEach((x, k) => {
    const a = xs[k].l.c + xs[k].l.w / 2 + 3, b = x.l.c - x.l.w / 2 - 3, open = ctx.layout.reached(s.line, s.axis, a, b);
    for (let n = 0; n < 3 && b > a; n++) {
      const v = a + rand() * (b - a), side = rand() < 0.5 ? -1 : 1, bin = rand() < 0.7;
      if (!open) continue; // drawn all the same, so open alleys keep their places
      const item = bin ? lay(ctx, s, 1.9, 1.3, 1.2, steel, v, side * 2.2, 0.65, 0) : lay(ctx, s, 1.4, 0.6, 1.4, planter, v, side * 2.2, 0.3, 1);
      if (!bin) part(root, box(1.1, 0.25, 1.1, 1), shrub, item.position.x, 0.72, item.position.z);
    }
  });
}

// The city's outer edge: the ring road's outer sidewalk, raised and kerbed like the blocks', open only where a
// main street carries on out of town (as a dirt track or a highway). The outer lamps of the ring road stand on it.
function perimeter(ctx) {
  const { kit, lo, hi } = ctx, paving = kit.paving(palette.slate), curb = kit.kerb(palette.roseGrey);
  for (const axis of ['x', 'z']) {
    const W = ctx.lines[0].side, runs = stretches(ctx, (l) => -l.side), last = runs.length - 1; // gaps the width of each crossing roadway
    runs[0][0] = lo + W; // out to the corners, where the kerbs meet
    runs[last][1] = hi - W;
    const corner = axis === 'x' ? W : 0; // the x runs also pave the corner squares
    for (const [c, side] of [[lo, 1], [hi, -1]]) {
      const ring = side > 0 ? 0 : ctx.cross.length - 2, mids = ctx.cross.filter((l) => l.mid); // the blocks along this side
      runs.forEach(([a, b], k) => {
        // Each sector's run is two blocks either side of its mid street; only the open ones get their sidewalk (ADR-0021).
        const open = [2 * k, 2 * k + 1].map((m) => (axis === 'x' ? ctx.layout.openBlock(m, ring) : ctx.layout.openBlock(ring, m)));
        if (!open[0] && !open[1]) return;
        const [u, v] = [open[0] ? a : mids[k].c, open[1] ? b : mids[k].c];
        lay(ctx, { axis, c }, v - u, 0.22, 0.35, curb, (u + v) / 2, side * (W - 0.175), 0.11);
        const [a0, b0] = [k === 0 && open[0] ? u - corner : u, k === last && open[1] ? v + corner : v];
        lay(ctx, { axis, c }, b0 - a0, 0.18, W, paving, (a0 + b0) / 2, side * (W / 2), 0.09);
      });
    }
  }
}

// Sodium lamps along each segment, arms over the street, with a soft pool of light under each: about every 40 m on
// both kerbs of main streets and the boulevard, staggered from kerb to kerb on narrower ones.
let lampPools = null; // one material for every lamp's pool (the HQ's court's too, tiles.js), so they all merge into one draw call
// Where the young link meets the open city (roadNet openGate): the kerb across the boulevard's end at its last open
// crossing taken away, so the asphalt runs straight on onto the link (desert.js youngLink), and a stop line across
// the link's two lanes coming in, as on any arm of a crossing (crossings).
function junction(ctx, { from, stop }) {
  const s = { axis: 'x', c: ctx.hub }, { median } = STREETS.boulevard, edge = LINK - 1, inner = median / 2, half = STREETS.boulevard.w / 2;
  for (const m of [...ctx.root.children]) {
    const r = m.userData.kerb;
    if (r && r[0] < from + 1 && r[1] > from - 1 && r[2] >= s.c - half - 0.01 && r[3] <= s.c + half + 0.01) m.removeFromParent();
  }
  lay(ctx, s, 0.45, 0.02, edge - inner - 0.3, ctx.paint, stop, -(inner + 0.15 + (edge - inner - 0.3) / 2), 0.01); // cars in drive -x, on -z
}

export const lampPool = () => (lampPools ??= new THREE.MeshBasicMaterial({ map: radialTexture(128), color: palette.sodium, transparent: true, opacity: 0.29,
  blending: THREE.AdditiveBlending, depthWrite: false }));
function lamps(ctx, s, segs) {
  const { kit, root } = ctx, pools = lampPool();
  const kerb = kerbOf(s) + 0.6, both = s.kind === 'street' || s.kind === 'boulevard';
  let flip = 1;
  for (const g of segs) {
    if (g.kind === 'none') continue;
    const a = g.a + g.l0.w / 2 + 4, b = g.b - g.l1.w / 2 - 4, count = Math.max(1, Math.round((b - a) / 40));
    for (let k = 0; k < count; k++) {
      const v = a + ((k + 0.5) * (b - a)) / count;
      if (inRing(ctx, s, v, 4)) continue;
      for (const side of both ? [-1, 1] : [(flip = -flip)]) {
        const [x, z] = spot(s, v, side * kerb);
        if (ctx.layout.expressway && onRamp(ctx.layout, x, z)) continue; // a ramp comes down here
        const facing = s.axis === 'z' ? (side > 0 ? Math.PI : 0) : side > 0 ? Math.PI / 2 : -Math.PI / 2;
        const p = streetLamp(kit, root, x, z, facing);
        ctx.lampsAt.push([x, z]); // so street props (city.js) keep clear
        part(root, new THREE.CircleGeometry(6, 20), pools, p.x, 0.25, p.z).rotation.x = -Math.PI / 2;
      }
    }
  }
}

// The road graph the cars drive (life.js traffic): a node at every crossing where a car lane starts or ends, and
// a link for every lane of every segment cars drive on, in each direction, from just past one crossing's far zebra
// to its stop line at the next. Driving on the right (seen from above, +x traffic keeps to +z and +z traffic to -x).
// Nodes: { key, x, z (unwarped), kinds: { x, z } of the car streets meeting there, walk (a walk crosses: lights for
// walkers), type }: 'round' (the tower's roundabout), 'signal' (a main street or the boulevard meets another
// street, or a walk crosses), 'yield' (local streets only: no lights, cars take turns), and in/out links. Links:
// { axis, c, at (offset line), off, k (0 innermost), n, kind, dir, from, to (along), start, end (nodes; null out of
// town), reach (the stop's distance from the end node's centre), zebra (its zebra's, null at the roundabout),
// mid, out ('sink' or 'source': leaves or enters town, desert.js outOfTown carries it to the edge of the world) }.
function roadNet(ctx, streets) {
  const nodes = new Map(), links = [], hubC = ctx.hub;
  let gate = null;
  const node = (x, z) => {
    const key = `${Math.round(x)}|${Math.round(z)}`;
    if (!nodes.has(key)) nodes.set(key, { key, x, z, kinds: {}, walk: false, ins: [], outs: [] });
    return nodes.get(key);
  };
  const reachOf = (s, l) => (round(ctx, s, l) ? RING_OUT + 0.55 : stopAt(l) + 0.05);
  // Whether street s runs on past crossing l (heading dir) as a car street on closed land (ADR-0021): its lanes there turn back.
  const closedOn = (s, l, dir) => {
    const v = l.c + dir * (l.w / 2 + 1);
    return !!ctx.layout.extent && carries(ctx.layout.kindOf(s.line, s.axis, v)) && !ctx.layout.reached(s.line, s.axis, v);
  };
  for (const s of streets) {
    if (!carries(s.kind)) continue;
    const right = s.axis === 'x' ? 1 : -1, at = (v) => (s.axis === 'x' ? [v, s.c] : [s.c, v]);
    const add = (o) => {
      links.push(o);
      o.start?.outs.push(o);
      o.end?.ins.push(o);
    };
    const lane = (k, dir, extra, kind = s.kind) => {
      const { lanes } = STREETS[kind]; // per stretch: the boulevard's avenue stretches have fewer lanes
      return { axis: s.axis, c: s.c, w: s.w, side: s.side, kind, off: lanes[k], at: s.c + dir * right * lanes[k], k, n: lanes.length, dir,
        mid: s.line.mid, y: 0.65, ...extra };
    };
    for (const g of segments(ctx, s)) {
      if (!carries(g.kind)) continue;
      const A = node(...at(g.a)), B = node(...at(g.b));
      for (const N of [A, B]) N.kinds[s.axis] = N.kinds[s.axis] === 'boulevard' ? 'boulevard' : g.kind; // where it narrows, the boulevard's lights
      for (let k = 0; k < STREETS[g.kind].lanes.length; k++) for (const dir of g.kind === 'oneway' ? [s.line.flow[s.axis]] : [1, -1]) {
        const [n0, n1, l0, l1, a, b] = dir > 0 ? [A, B, g.l0, g.l1, g.a, g.b] : [B, A, g.l1, g.l0, g.b, g.a];
        add(lane(k, dir, { from: a + dir * reachOf(s, l0), to: b - dir * reachOf(s, l1), start: n0, end: n1, reach: reachOf(s, l1),
          zebra: round(ctx, s, l1) || !hasZebra(ctx.layout, s.axis, s.line, l1, -dir) ? null : zebraAt(l1), ...(closedOn(s, l1, dir) && { back: true }) }, g.kind));
      }
    }
    // The one road in (021, landform.js): no street leaves town but the boulevard on +x, where it leaves the open city.
    // Once the interchange carries cars it is the way in (interchange.js interchangeLanes); until then the young link
    // is: the bridge's two inner lanes each way, down its ramp and on at grade to the boulevard's last open crossing
    // (gate links; desert.js youngLink draws it from layout.gateRoad, outOfTown gives them the ramp's heights).
    // desert.js outOfTown opens it (openGate) when the interchange carries no cars, so the city always has a road in.
    if (s.axis === 'x' && Math.abs(s.c - hubC) < 1) {
      const last = segments(ctx, s).filter((g) => carries(g.kind) && g.b > hubC).reduce((a, g) => (!a || g.b > a.b ? g : a), null);
      if (last) gate = () => {
        const R = node(...at(last.b)), reach = reachOf(s, last.l1), tag = { gate: true, every: 2 }; // every: its ramp's curves, closely (life.js)
        // from: where the open city's asphalt along the boulevard ends (openGround: the crossing street's far kerb line,
        // or past a stretch of it open on one side), the edge without an extent; stop: the stop line.
        let from = ctx.layout.extent ? last.b : ctx.hi;
        if (ctx.layout.extent) for (const cells = openGround(ctx.layout).cells, wide = STREETS[last.kind].edge; ;) {
          const next = cells.find(([x0, x1, z0, z1]) => x0 <= from + 0.01 && x1 > from + 0.01 && z0 <= s.c - wide && z1 >= s.c + wide);
          if (!next) break;
          from = next[1];
        }
        ctx.layout.gateRoad = { from, stop: last.b + stopAt(last.l1), kind: last.kind };
        for (const L of R.ins) if (L.axis === 'x' && L.dir > 0 && Math.abs(L.c - s.c) < 1) delete L.back; // the street goes on now
        for (let k = 0; k < 2; k++) { // the boulevard's inner two lanes each way, as on the bridge
          add({ ...lane(k, 1, { ...tag, from: last.b + reach, to: last.b + reach + 1, start: R, end: null, out: 'sink' }, 'boulevard'), n: 2 });
          add({ ...lane(k, -1, { ...tag, from: last.b + reach + 1, to: last.b + reach, start: null, end: R, reach, zebra: null, out: 'source' }, 'boulevard'), n: 2 });
        }
      };
    }
  }
  for (const s of streets) { // walks crossing a car street (pedestrian streets and market lanes): walkers get lights there
    if (s.kind === 'alley') continue;
    for (const g of segments(ctx, s)) {
      if (g.kind !== 'walk') continue;
      for (const v of [g.a, g.b]) {
        const N = nodes.get(`${Math.round(s.axis === 'x' ? v : s.c)}|${Math.round(s.axis === 'x' ? s.c : v)}`);
        if (N) N.walk = true;
      }
    }
  }
  for (const N of nodes.values()) {
    const big = [N.kinds.x, N.kinds.z].some((k) => k === 'street' || WIDE.has(k));
    N.type = Math.abs(N.x - hubC) < 1 && Math.abs(N.z - hubC) < 1 ? 'round' : big || N.walk ? 'signal' : 'yield';
  }
  return { nodes: [...nodes.values()], links, openGate: gate };
}
