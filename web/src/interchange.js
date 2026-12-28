// The highway comes into the city (ADR-0011). The boulevard's highway on the +x side no longer ramps down at the
// city edge: it runs on as an expressway on a viaduct above the boulevard, over the ring road and the outermost
// main street, to an interchange on the four blocks the sim keeps for it (road terrain round that crossing). Four
// one-lane ramps loop down to that main street and up from it: two sweeping right turns on the outer blocks, two
// 270-degree loops on the inner ones, each with a slip road to the cross street beyond it. Past the loops the
// inner lanes carry on west as two ramps in the avenue's median, down to the boulevard's inner lanes. The
// boulevard below carries on as it was. Decoration and ambient traffic only (ADR-0002); the land is the snapshot's.
import * as THREE from 'three';
import { monument } from './ix_monument.js';
import { palette } from './palette.js';
import { box, cyl, insideRing, part, REPEAT, rng, toRing } from './geometry.js';
import { streetLamp, tree } from './parts.js';
import { STREETS } from './world.js';
import { asphalt, hasZebra, kerbOf, lampPool, lanesMay, stopAt, zebraAt } from './streets.js';
import { IXDECK, parapetGeometry } from './parapets.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const HIGH = 7.8; // deck centre; its top at 8.4 m, its underside at 7.2 m, over signal arms (6.6 m) and lamps (6.9 m)
const TOP = HIGH + 0.6;
const WIDE = 30; // deck width, like the highways out of town
const SWEEP = 55; // right-turn ramp radius, to its lane's centre (the outer blocks)
const LOOP = 27; // loop radius (the inner blocks)
const STEP = 4; // metres between a ramp's points
const LANE = STREETS.boulevard.lanes.at(-1); // the expressway's outer lane, where ramps leave and join
const INNER = STREETS.boulevard.lanes[0]; // its inner lane, on west down the median ramps
const KERB = STREETS.street.lanes.at(-1); // the main street's outer lane
const NEAR = STREETS.local.lanes[0]; // a cross street's lane (two-way or one-way alike), from its centre line
const SLIP_DROP = 0.045; // m a slip's top lies under its ramp's where they overlap (over 3 cm: no seam; under 5 cm: its cars still sit on the ramp)
const NOTCH = STREETS.boulevard.lanes[1] + 1.625 + 0.15; // the expressway's half-width over each sweep's drop: its inner two lanes and 15 cm (plan notch)
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
// A landed ramp's height d m up from its landing point (the median ramps): a sag curve SAG m long from
// level into a straight GRADE, then a crest curve CREST m long into the deck's level, TOP. Below FILL it is drawn as
// solid fill between walls, with lowered parapets ending in a sloped terminal at the landing point.
const GRADE = 0.14, SAG = 14, CREST = 14, FILL = 2.5, LAND = 26; // LAND: the landing point, m east of the crossing at `west`
export function landing(d) {
  const top = landing.top;
  if (d <= 0) return 0;
  if (d < SAG) return (GRADE * d * d) / (2 * SAG);
  if (d < top - CREST) return GRADE * (d - SAG / 2);
  if (d < top) return TOP - (GRADE * (top - d) ** 2) / (2 * CREST);
  return TOP;
}
landing.top = TOP / GRADE + (SAG + CREST) / 2; // m from the landing point to the top
landing.at = (y) => y / GRADE + SAG / 2; // where it is y m up, on the straight grade
landing.fill = LAND + landing.at(FILL); // where a median ramp's fill ends, m east of the crossing at `west`

// Whether this city has the interchange: the sim keeps its land as road terrain (schema 4).
export const hasInterchange = (snap) => snap.tiles.some((t) => t.k === 'road');

// The plan, from the layout (city.js cityLayout), kept on it: the expressway along x over the boulevard (z = z0),
// from where the loops peel off (x0) out to the city edge; the main street it crosses at xs; `west`, the crossing
// where the median ramps meet the boulevard, and `mid`, the mid street they pass over (right in, right out);
// and every deck, each a list of lane-centre points [x, y, z] (y: deck top), widest half-width `half`:
// - ramps: the four to the main street, with the lane each leaves and joins (the expressway's inbound or outbound
//   lane at x, or the main street heading +z or -z at z);
// - median: the two in the avenue's median, down (inbound) and up;
// - slips: one off each ramp down onto the cross street beyond it, one onto each ramp up from it, where that
//   street has a lane the right way on its near side: the ramp, the point it leaves or joins (at), that street,
//   its lane (z), the way that lane runs (dir) and where the slip meets it (x).
export function plan(layout) {
  if (layout.ramps) return layout.ramps;
  const xs = layout.lines.at(-2).c, z0 = layout.lines[layout.lines.length >> 1].c, west = layout.lines.at(-3);
  const mid = layout.mids.find((l) => l.c > west.c && l.c < xs);
  // An arc round (cx, cz) from angle a0 to a1 (x = cos, z = sin), from height y0 to y1, eased at both ends.
  const arc = (cx, cz, r, a0, a1, y0, y1) => {
    const n = Math.ceil((Math.abs(a1 - a0) * r) / STEP), pts = [];
    for (let k = 0; k <= n; k++) {
      const f = k / n, a = a0 + (a1 - a0) * f;
      pts.push([cx + r * Math.cos(a), y0 + (y1 - y0) * ease(f), z0 + cz + r * Math.sin(a)]);
    }
    return pts;
  };
  const ramps = [
    // Down: inbound (-x) right onto the main street heading -z, and left, round a loop, onto it heading +z.
    { pts: arc(xs + KERB + SWEEP, -LANE - SWEEP, SWEEP, Math.PI / 2, Math.PI, TOP, 0), from: ['in', xs + KERB + SWEEP], to: [-1, -LANE - SWEEP] },
    { pts: arc(xs - KERB - LOOP, -LANE - LOOP, LOOP, Math.PI / 2, 2 * Math.PI, TOP, 0), from: ['in', xs - KERB - LOOP], to: [1, -LANE - LOOP], loop: true },
    // Up: from the main street heading +z, round a loop, onto the outbound lane (+x); and from it heading -z, right onto it.
    { pts: arc(xs - KERB - LOOP, LANE + LOOP, LOOP, 0, 1.5 * Math.PI, 0, TOP), from: [1, LANE + LOOP], to: ['out', xs - KERB - LOOP], loop: true },
    { pts: arc(xs + KERB + SWEEP, LANE + SWEEP, SWEEP, Math.PI, 1.5 * Math.PI, 0, TOP), from: [-1, LANE + SWEEP], to: ['out', xs + KERB + SWEEP] },
  ];
  // The sweeps land in the main street, their feet closing its sidewalk (sweepProfile); re-heighted before their slip
  // roads are built, so each slip lies level beside its sweep as before.
  const main = layout.lines.at(-2), swept = [0, 3].map((k) => sweepProfile(ramps[k], main));
  const x0 = xs - KERB - LOOP - 2; // the deck ends where the loops peel off
  // The median ramps, in the inner lane's line, so they run on as the boulevard's inner lanes: from the stop line at
  // `west` level along the road to a landing point LAND m east of that crossing, then up by one height function
  // (landing) to just inside the deck's end. land: the landing point, in m along the deck from its street end.
  const xa = x0 + 6, xw = west.c + stopAt(west) + 0.05, len = xa - xw, at = west.c + LAND - xw, top = landing.top, ds = new Set([0, at, at + landing.at(FILL)]);
  for (let d = len; d > at; d -= STEP) ds.add(d);
  for (const [a, b] of [[0, SAG], [top - CREST, top]]) for (let d = a; d <= b; d += 1) ds.add(at + d); // the vertical curves, a metre at a time
  console.assert(at + top <= len, 'interchange: the median ramps cannot land in their own lanes');
  const up = [...ds].sort((a, b) => a - b).map((d) => [xw + d, landing(d - at), z0 + INNER]); // from the street end
  const median = [{ pts: up.map(([x, y, z]) => [x, y, 2 * z0 - z]).reverse(), half: 1.75, land: at }, { pts: up, half: 1.75, land: at }];
  // Slip roads: [ramp, how far along it they part, turning radius]. Down: off the ramp, round to the right onto
  // the cross street's near lane heading +x. Up: off that street's near lane heading -x, round to the right onto
  // the ramp; built backward from the ramp (a left turn), then turned round.
  const cross = (side) => layout.mids.filter((l) => Math.sign(l.c - z0) === side).sort((a, b) => Math.abs(a.c - z0) - Math.abs(b.c - z0))[0];
  const slips = [[0, 0.3, 33], [1, 1 / 3, 20], [2, 0.567, 25], [3, 0.7, 33]].flatMap(([k, f, r]) => {
    const ramp = ramps[k], up = k > 1, side = up ? 1 : -1, l = cross(side), i = Math.round(f * (ramp.pts.length - 1));
    if (!l) return [];
    const p = ramp.pts[i], [a, b] = [ramp.pts[i - 1], ramp.pts[i + 1]], len = Math.hypot(b[0] - a[0], b[2] - a[2]), back = up ? -1 : 1;
    const z = l.c - side * NEAR, path = toLane([p[0], p[2]], [(back * (b[0] - a[0])) / len, (back * (b[2] - a[2])) / len], z, r, back);
    const x = path.at(-1)[0], kind = layout.kindAt(l, 'x', x), dir = -side;
    if (kind !== 'local' && !(kind === 'oneway' && l.flow.x === dir)) return []; // no lane that way there
    // Level with the ramp while it still lies across it (one deck, widening, as at a real fork), then down to the
    // street (or, built backward, up from it) over what is left.
    const beside = path.map((q) => nearest(ramp.pts, q)), apart = Math.max(1, beside.findIndex(([d]) => d > 4 + 2.4)), n = path.length - 1;
    const ys = beside[apart - 1][1], pts = path.map(([px, pz], j) => [px, j < apart ? beside[j][1] : ys * (1 - ease((j - apart + 1) / (n - apart + 1))), pz]);
    return [{ pts: up ? pts.reverse() : pts, half: 2.4, ramp, at: i, up, street: l, z, dir, x, apart }];
  });
  // The loops and the sweeps' slip roads land on their blocks before the street's sidewalk (landEnd).
  [0, 3].forEach((k, j) => landEnd(ramps[k], main, 0, slips.find((x) => x.ramp === ramps[k]), swept[j])); // the slip's fork index moves with the points put in before it
  for (const k of [1, 2]) {
    const r = ramps[k], fork = slips.find((s) => s.ramp === r);
    landEnd(r, main, 0, fork);
  }
  for (const k of [0, 3]) {
    const s = slips.find((x) => x.ramp === ramps[k]);
    if (s) landEnd(s, s.street, 2);
  }
  // How far each slip lies across its ramp, in m along it from the fork, in plan (topAt).
  for (const s of slips) {
    const pts = s.up ? [...s.pts].reverse() : s.pts;
    s.beside = pts.slice(1, s.apart).reduce((m, p, j) => m + flat(p, pts[j]), 0);
  }
  // The notch (exchange item 022): each sweep leaves the expressway in its outer lane and drops at once, inside the
  // expressway's footprint for its first 30 m (too short a run to the street to hold it level till clear: ADR-0011,
  // 2026-11-20). Over that stretch the expressway is cut back to its inner two lanes either side (NOTCH), from half
  // a metre short of the sweeps' top (b; top: the top itself) to just west of where the sweeps and their slips have
  // left its edge for good (a); the outer lane there is the sweep's own deck, and the cars for the loops keep to the
  // middle lane past it (interchangeLanes). b lies inside the sweep's first piece, so the notch's end opens across it.
  const sweeps = [ramps[0], ramps[3]], inside = (d, h) => d.pts.filter(([, , z]) => Math.abs(z - z0) - h < WIDE / 2 + 0.3).map(([x]) => x);
  const notch = { a: Math.floor(Math.min(...sweeps.flatMap((d) => inside(d, 4)), ...slips.filter((q) => sweeps.includes(q.ramp)).flatMap((q) => inside(q, q.half))) - 0.5),
    b: xs + KERB + SWEEP - 0.5, top: xs + KERB + SWEEP, half: NOTCH };
  return (layout.ramps = { xs, z0, x0, xa, west, mid, edge: layout.hi, notch, ramps, median, slips, decks: [...ramps, ...median, ...slips] });
}

// A loop's or slip road's low end landed on its block (ADR-0011, amendment of 2026-11-19): level with the road from
// the landing point (where its drawn width has left the street's sidewalk) to the street, then up on one cubic into
// its own profile, joined in height and grade at one of its points where that stays within GRADE; from there up (so
// at a loop's slip-road fork, and where a slip lies beside its ramp) it is as before. Its points stay where they were
// (its lane is as long as before, to the millimetre: traffic depends on it), new ones on the straight pieces between
// them. Its lane crosses the block at road height (landCuts). across: the coordinate across that street (0: x, 2:
// z); fork: a loop's slip road, whose point index moves with the points put in before it. Returns false, leaving d
// as it was, where it cannot land within GRADE (or, for a slip, its whole length within GRADE_MAX).
const GRADE_MAX = 0.143;
// The point v m along polyline P (S its distances), and the normal of the 3 m chord centred on it (smooth, so offsets never step back).
function along(P, S, v) {
  const pt = (u) => {
    u = Math.max(0, Math.min(S.at(-1), u));
    let i = 1;
    while (i < P.length - 1 && S[i] < u) i++;
    const f = (u - S[i - 1]) / (S[i] - S[i - 1]);
    return P[i - 1].map((c, k) => c + (P[i][k] - c) * f);
  };
  const [a, b] = [pt(v - 1.5), pt(v + 1.5)], l = flat(a, b);
  return { p: pt(v), n: [-(b[2] - a[2]) / l, (b[0] - a[0]) / l] };
}
// A sweep's foot (ADR-0011, option B of the sweep study): it meets the main street's kerb lane at a slant,
// so it lands at road height in the street itself, at the landing point where its deck (drawn 1.8 m to the side
// there, widening from it) clears the kerb lane's cars, and its fill closes the sidewalk under it (walkers keep to
// the far side, people.js). One height function from that point up: a sag curve, a straight grade and a crest curve
// into the expressway's level at its top. Sets the heights of its points (so its slip road, built after, lies level
// beside it) and returns { sL, Y } for landEnd, which adds the points over the curve and the fill.
const SWEEP_CURVE = 10;
function sweepProfile(d, street) {
  const first = d.pts[0][1] < d.pts.at(-1)[1], pts = first ? d.pts : [...d.pts].reverse(), n = pts.length - 1, s = [0]; // from its street end
  for (let i = 1; i <= n; i++) s.push(s[i - 1] + flat(pts[i], pts[i - 1]));
  const side = Math.sign(pts[n][0] - street.c), clear = Math.abs(pts[0][0] - street.c) + 1; // the kerb lane's cars reach 0.95 m from its centre, its own end
  let sL = 0;
  for (let v = 0; v < s[n] / 2; v += 0.05) {
    const { p, n: m } = along(pts, s, v);
    if ([-1, 1].some((o) => side * (p[0] + m[0] * o * 1.8 - street.c) < clear)) sL = v + 0.05;
  }
  const top = s[n] - sL, g = TOP / (top - SWEEP_CURVE), c = SWEEP_CURVE;
  const Y = (v) => {
    const u = v - sL;
    if (u <= 0) return 0;
    if (u < c) return (g * u * u) / (2 * c);
    if (u < top - c) return g * (u - c / 2);
    return u < top ? TOP - (g * (top - u) ** 2) / (2 * c) : TOP;
  };
  console.assert(g <= GRADE_MAX, 'interchange: a sweep cannot land within its grade');
  pts.forEach((p, i) => { p[1] = Y(s[i]); });
  return { sL, Y };
}
function landEnd(d, street, across, fork, sweep) {
  const first = d.pts[0][1] < d.pts.at(-1)[1], pts = first ? d.pts : [...d.pts].reverse(), n = pts.length - 1, s = [0]; // from its street end
  for (let i = 1; i <= n; i++) s.push(s[i - 1] + flat(pts[i], pts[i - 1]));
  const side = Math.sign(pts[n][across] - street.c), w0 = sweep?.sL ?? 0, wide = (v) => Math.min(d.half ?? 4, 1.8 + 2.2 * Math.min(1, Math.max(0, v - w0) / 25)); // as decksDrawn
  // The landing point: past it the deck and both its edges are beyond the sidewalk's back edge (the sweep's: its own).
  let sL = sweep?.sL ?? 0;
  for (let v = 0; !sweep && v < s[n] / 2; v += 0.05) {
    const { p, n: m } = along(pts, s, v);
    if ([-1, 0, 1].some((o) => side * (p[across] + (across ? m[1] : m[0]) * o * wide(v) - street.c) < street.w / 2)) sL = v + 0.05;
  }
  // A fork's points stay as they are (and those beside a slip road's ramp, which it lies level with).
  const top = fork ? s[first ? fork.at : n - fork.at] - 8 : d.ramp ? s[n - pts.slice().reverse().findIndex((p) => nearest(d.ramp.pts, [p[0], p[2]])[0] > 6.4)] : s[n] - 20;
  const slope = (k) => (pts[k + 1][1] - pts[k - 1][1]) / (s[k + 1] - s[k - 1]), cubic = (l, y1, m1) => (t) => y1 * (3 * t * t - 2 * t ** 3) + m1 * l * (t ** 3 - t * t);
  const steepest = (l, y1, m1) => Math.max(...Array.from({ length: 101 }, (_, k) => k / 100).map((t) => Math.abs((y1 * 6 * t * (1 - t)) / l + m1 * (3 * t * t - 2 * t))));
  const above = (k) => pts.slice(k).every((p, i, A) => !i || Math.abs(p[1] - A[i - 1][1]) <= GRADE_MAX * flat(p, A[i - 1]));
  const J = sweep ? n + 1 : pts.findIndex((p, k) => k > 0 && k < n && s[k] > sL + 5 && s[k] <= top && steepest(s[k] - sL, p[1], slope(k)) <= GRADE && (!d.ramp || above(k)));
  if (J < 0) return false;
  const sJ = sweep ? s[n] : s[J], f = sweep ? null : cubic(sJ - sL, pts[J][1], slope(J)), ss = new Set([sL]);
  const Y = sweep ? sweep.Y : (v) => { // from the cubic below the join, as it was above it (along its straight pieces)
    if (v <= sL) return 0;
    if (v < sJ) return f((v - sL) / (sJ - sL));
    const k = s.findIndex((x) => x >= v);
    return pts[k - 1][1] + ((pts[k][1] - pts[k - 1][1]) * (v - s[k - 1])) / (s[k] - s[k - 1]);
  };
  const end = s[Math.min(n, pts.findIndex((p, k) => (sweep || k >= J) && p[1] >= FILL) + 1)]; // a point past where the fill ends
  for (let v = Math.ceil(sL); v < end; v += 1) ss.add(v); // a metre at a time, as the medians' curves, and on over the fill (its top stays flat to the centimetre)
  for (let v = 2; v < sL; v += 2) ss.add(v); // and every 2 m on to the street, level
  const out = pts.map((p, k) => [p, k, k < J ? Y(s[k]) : p[1]]);
  for (const v of ss) {
    if (v !== sL && s.some((x) => Math.abs(x - v) < 1)) continue; // none close to a point it had: the deck's inner edge would fold back there
    const k = s.findIndex((x) => x > v + 1e-6), g = (v - s[k - 1]) / (s[k] - s[k - 1]);
    if (g > 1e-6) out.push([pts[k - 1].map((c, j) => c + (pts[k][j] - c) * g), k - 1 + g, Y(v)]);
  }
  const P = out.sort((a, b) => a[1] - b[1]).map(([p, , y]) => [p[0], y, p[2]]), S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + flat(P[i], P[i - 1]));
  if (d.ramp && P.some((p, i) => i && Math.abs(p[1] - P[i - 1][1]) > GRADE_MAX * flat(p, P[i - 1]))) return false;
  const iL = P.findIndex((p, i) => i && p[1] > 0) - 1, jF = P.findIndex((p) => p[1] >= FILL), sF = jF < 0 ? S.at(-1) : S[jF];
  if (fork && first) fork.at += P.length - pts.length; // the new points all lie before it
  d.pts = first ? P : [...P].reverse();
  d.land = S[iL];
  const half = Math.abs(pts[0][across] - street.c), k0 = kerbOf(street) - half - 0.1; // a little inside the street lane's half-width: its edge leaves the kerb line at an angle, not along it
  const m = sweep ? 0.0125 : 0.05; // past the deck's edge: a sweep's kerbs stand within a centimetre of its fill's walls (their face 1 cm out)
  const cut = (v) => (v >= S[iL] ? wide(v) + m : k0 + ((wide(S[iL]) + m - k0) * v) / S[iL]); // narrowing to the street lane's width at the street
  d.landing = { at: (v) => along(P, S, v), cut, sL: S[iL], sJ, sF, main: !sweep && (street.kind.x === 'street' || street.kind.z === 'street'), closed: !!sweep, street, across };
  return true;
}

// Where a landed loop's or slip road's lane crosses the street's raised block at road height, as plan polygons [x, z]:
// notch, the cut through the block's paving (streets.js blocks), from the street up the whole fill, its width the
// deck's and 5 cm (so the fill's walls stand on the road; a sweep's 1.25 cm, below), narrowing to the street lane's at the street; verge, the
// same a metre wider, where the verge is left out (terrain.js verge), so beside the parapets only the paving (0.18 m)
// stands; crossing, the part from the street to its landing point, at road height (people.js ground: walkers on the
// loops' marked crossings). main: on the main street (marked; walkers cross it). A sweep's closed foot also has an
// apron (closure).
export function landCuts(layout) {
  const P = plan(layout);
  return (P.cuts ??= P.decks.filter((d) => d.landing).map((d) => {
    const { at, cut, sL, sF, main, closed, street, across } = d.landing;
    const band = (s1, more = 0, fill = []) => {
      const ss = [];
      for (let v = 0; v < s1; v += 0.5) ss.push(v);
      if (!fill.length) ss.push(s1);
      const side = (o) => [...ss.map((v) => { const { p, n } = at(v), w = o * (cut(v) + more); return [p[0] + n[0] * w, p[2] + n[1] * w]; }), ...fill.map((F) => F(o))];
      return [...side(1), ...side(-1).reverse()];
    };
    // A sweep's notch over its fill follows the deck's drawn edges, 1.25 cm out, so its kerbs stand within a centimetre of the walls' face (1 cm out).
    let fill = [];
    if (closed) {
      const D = decksDrawn(layout).find((x) => x.deck === d), up = D.pts[0][1] < D.pts.at(-1)[1], idx = D.pts.map((_, i) => (up ? i : D.pts.length - 1 - i));
      const last = idx.findIndex((i) => D.pts[i][1] >= FILL), s = Math.sign(normal(D.pts, idx[0])[0] * at(sL).n[0] + normal(D.pts, idx[0])[1] * at(sL).n[1]);
      fill = idx.slice(0, last + 1).map((i) => (o) => { const [nx, nz] = normal(D.pts, i), w = o * s * (D.half(i) + 0.0125); return [D.pts[i][0] + nx * w, D.pts[i][2] + nz * w]; });
    }
    const notch = band(closed ? sL : sF, 0, fill);
    return { notch, verge: band(sF, 1.05), crossing: band(sL), main, ...(closed ? closure(notch, street, across, Math.sign(at(0).p[across] - street.c), at(0).p[2 - across]) : {}) };
  }));
}
// Every plan polygon [x, z] the blocks' paving and kerbs (paving: streets.js blocks, people.js places) and the verge
// (verge: city.js, terrain.js verge) leave out: each landed end's cut and a sweep's closed sidewalk (landCuts), and
// where an unlanded slip road comes down low over a block (the sweeps' slips, onto a mid street): its drawn deck below
// LOW_SLIP, 1.25 cm out (so its parapets' fascia stands on the road), the verge a metre wider.
const LOW_SLIP = 0.6;
export function blockCuts(layout) {
  const P = plan(layout);
  if (P.blockCuts) return P.blockCuts;
  const paving = [], verge = [];
  for (const c of landCuts(layout)) {
    paving.push(c.notch, ...(c.apron ? [c.apron] : []));
    verge.push(...(c.apronVerge ? [c.cornerVerge, c.apronVerge] : []), c.verge); // the corner first: cut after the band, its seam corner was missed
  }
  for (const D of decksDrawn(layout)) {
    if (!P.slips.includes(D.deck) || D.deck.land !== undefined || D.pts.length < 2) continue;
    const up = D.pts[0][1] < D.pts.at(-1)[1], idx = D.pts.map((_, i) => (up ? i : D.pts.length - 1 - i)), last = idx.findIndex((i) => D.pts[i][1] >= LOW_SLIP);
    if (last < 1) continue;
    const band = (more) => { const side = (o) => idx.slice(0, last + 1).map((i) => { const [nx, nz] = normal(D.pts, i), w = o * (D.half(i) + more); return [D.pts[i][0] + nx * w, D.pts[i][2] + nz * w]; }); return [...side(1), ...side(-1).reverse()]; };
    paving.push(band(0.0125));
    verge.push(band(1.05));
  }
  return (P.blockCuts = { paving, verge });
}
// Where the city's ground slab (streets.js) is left out: under each landed deck from its landing point to where it is
// GROUND_GAP up, so its top and the ground never lie within that of each other (they showed as seams); the deck's top is the road there.
const GROUND_GAP = 0.03;
export function groundHoles(layout) {
  const P = plan(layout);
  return (P.holes ??= decksDrawn(layout).filter((D) => D.deck.land !== undefined && D.pts.length > 1).map((D) => {
    const up = D.pts[0][1] < D.pts.at(-1)[1], idx = D.pts.map((_, i) => (up ? i : D.pts.length - 1 - i)), last = idx.findIndex((i) => D.pts[i][1] >= GROUND_GAP);
    const side = (o) => idx.slice(0, last + 1).map((i) => { const [nx, nz] = normal(D.pts, i), w = o * D.half(i); return [D.pts[i][0] + nx * w, D.pts[i][2] + nz * w]; });
    return [...side(1), ...side(-1).reverse()];
  }));
}
// A sweep's closed sidewalk (ADR-0011, amendment of 2026-11-20, later): toward the street end, the whole stretch of it
// that its cut crosses, from the kerb to the sidewalk's back edge, is at road height, so the sidewalk ends square at
// its full width there, kerbed across its end (streets.js blocks), with no wedge of paving left beside the lane; it
// reaches as far as where the fill's inner wall leaves the kerb line, and past that the sidewalk is paved up to the
// wall, kerbed along the road. apron: that stretch, reaching a metre out into the road (so it cuts the kerb cleanly);
// apronVerge: a metre bigger, where the verge is left out (terrain.js verge); cornerVerge: the wedge of verge between the
// sidewalk's back edge and the fill's inner wall, from where they meet, CORNER m on, left out too, so that corner is
// paved up to the wall. u: the street end along the street.
const CORNER = 8;
function closure(notch, street, across, side, u) {
  const k = across ? 1 : 0, kerb = street.c + side * kerbOf(street), back = street.c + (side * street.w) / 2, us = [], wall = [];
  const inside = (a) => side * (a - kerb) >= 0 && side * (back - a) >= 0;
  notch.forEach((p, i) => {
    const q = notch[(i + 1) % notch.length];
    if (inside(p[k])) us.push(p[1 - k]);
    for (const a of [kerb, back]) {
      const t = (a - p[k]) / (q[k] - p[k]), v = p[1 - k] + (q[1 - k] - p[1 - k]) * t;
      if (t > 0 && t < 1) us.push(v);
      if (t > 0 && t < 1 && a === kerb) wall.push(v);
    }
  });
  const dir = Math.sign(us.reduce((m, v) => m + v, 0) / us.length - u), toFill = (A) => A.reduce((m, v) => (dir * v > dir * m ? v : m)), toStreet = (A) => A.reduce((m, v) => (dir * v < dir * m ? v : m));
  const [ua, ub] = [toStreet(us) - dir * 0.005, toFill(wall) - dir * 0.005]; // just past the cut's corner at the street end; just short of where the wall meets the kerb line
  const [u0, u1] = [Math.min(ua, ub), Math.max(ua, ub)];
  const rect = (a0, a1, b0, b1) => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([a, b]) => (k ? [b, a] : [a, b]));
  // Past it, the wedge between the sidewalk's back edge and the fill's inner wall, from where they meet, CORNER m on: paved, not verge.
  const hits = (a, v) => notch.flatMap((p, i) => { const q = notch[(i + 1) % notch.length], t = (v - p[a]) / (q[a] - p[a]); return t > 0 && t < 1 ? [[p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]] : []; });
  const c = hits(k, back).reduce((m, p) => (dir * p[1 - k] > dir * m[1 - k] ? p : m)), uc = c[1 - k] + dir * CORNER;
  const w = hits(1 - k, uc).filter((p) => side * (p[k] - back) > 0).reduce((m, p) => (Math.abs(p[k] - back) < Math.abs(m[k] - back) ? p : m));
  return { apron: rect(kerb - side, back, u0, u1), apronVerge: rect(kerb - side, back + side * 1.05, u0 - 1.05, u1 + 1.05), cornerVerge: [[back - side * 0.05, c[1 - k] - dir * 3], [back - side * 0.05, uc], [w[k], w[1 - k]], [back + side * 1.05, c[1 - k] - dir * 3]].map(([a, b]) => (k ? [b, a] : [a, b])) }; // from 3 m short of where they meet (no corner on a tile's edge), so the verge ends square there
}

// The distance from q [x, z] to polyline pts ([x, y, z] points) and its height there: [d, y].
function nearest(pts, q) {
  let best = [Infinity, 0];
  for (let m = 1; m < pts.length; m++) {
    const [a, b] = [pts[m - 1], pts[m]], dx = b[0] - a[0], dz = b[2] - a[2];
    const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[2]) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(q[0] - a[0] - t * dx, q[1] - a[2] - t * dz);
    if (d < best[0]) best = [d, a[1] + (b[1] - a[1]) * t];
  }
  return best;
}

// From p [x, z] heading h (unit [x, z]): straight on, then round a circle of radius r turning right (turn 1) or
// left (-1) until heading along x, ending on the line z = zc; straight as far as that needs, or not at all and a
// tighter circle where it would need less than none. Points [x, z] about STEP apart.
function toLane(p, h, zc, r, turn) {
  const a0 = Math.atan2(-turn * h[0], turn * h[1]), q = Math.PI / 2; // the start, seen from the circle's centre
  const a1 = q + Math.PI * (turn > 0 ? Math.ceil((a0 - q) / Math.PI + 1e-9) : Math.floor((a0 - q) / Math.PI - 1e-9)); // heading along x
  const k = turn * h[0] + Math.sin(a1); // the end's z is p's + s * h.z + r * k
  let s = (zc - p[1] - r * k) / h[1];
  if (s < 0) [s, r] = [0, (zc - p[1]) / k];
  const pts = [];
  for (let d = 0; d < s; d += STEP) pts.push([p[0] + h[0] * d, p[1] + h[1] * d]);
  const c = [p[0] + h[0] * s - turn * h[1] * r, p[1] + h[1] * s + turn * h[0] * r], n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / STEP));
  for (let j = 0; j <= n; j++) {
    const a = a0 + ((a1 - a0) * j) / n;
    pts.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
  }
  return pts;
}

// The top of deck d at (x, z), across from its point p ([x, y, z], on its centre line): p's height, its top being level
// across, but for a slip while it lies across its ramp (plan: SLIP_DROP under it, from the fork until they part), where
// it follows the ramp's top, SLIP_DROP under it, so the two never cross (two level tops on a grade, at an angle to each
// other, would: the lines across the asphalt where a slip parts from a sweep).
export function topAt(d, p, x, z) {
  if (d.beside === undefined) return p[1]; // not a slip
  const pts = d.up ? [...d.pts].reverse() : d.pts; // from the fork
  let best = [Infinity, 0];
  for (let i = 1, run = 0; i < pts.length; run += flat(pts[i - 1], pts[i]), i++) {
    const [a, b] = [pts[i - 1], pts[i]], l = flat(a, b), t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[2] - a[2]) * (b[2] - a[2])) / (l * l || 1)));
    const e = Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[2] - a[2] - t * (b[2] - a[2]));
    if (e < best[0]) best = [e, run + t * l];
  }
  const drop = SLIP_DROP * Math.max(0, Math.min(1, 1 - (best[1] - d.beside) / 4)), w = Math.max(0, Math.min(1, (d.beside - best[1]) / 4)); // under its ramp while across it (the drop easing out over 4 m after); tilted with it but over the last 4 m there (in one metre the mesh would twist)
  if (!w) return p[1] - drop;
  const R = d.ramp.pts, c = across(R, p[0], p[2]), q = nearest2(R, p), toward = (x - p[0]) * (q[0] - p[0]) + (z - p[2]) * (q[1] - p[2]) > 0;
  const y = (toward ? across(R, x, z) : Math.min(c, nearest(R, [x, z])[0] < 4.1 ? across(R, x, z) : c)) - SLIP_DROP; // its half toward the ramp follows the ramp's top; the far half level, unless it is over the ramp and the ramp's top is lower there
  return p[1] - drop + w * (y - (p[1] - drop));
}
// The point [x, z] on polyline pts nearest p [x, y, z].
function nearest2(pts, p) {
  let best = [Infinity, null];
  for (let m = 1; m < pts.length; m++) {
    const [a, b] = [pts[m - 1], pts[m]], dx = b[0] - a[0], dz = b[2] - a[2], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / (dx * dx + dz * dz || 1)));
    const q = [a[0] + t * dx, a[2] + t * dz], e = Math.hypot(p[0] - q[0], p[2] - q[1]);
    if (e < best[0]) best = [e, q];
  }
  return best[1];
}
// The height of polyline R's top, level along each of its cross-sections (at its points, along their normals, as ribbon
// draws a deck), at (x, z), on or beside it: the cross-section through (x, z) found between two points (a quadratic).
function across(R, x, z) {
  let best = [Infinity, R[0][1]];
  for (let i = 1; i < R.length; i++) {
    const [a, b] = [R[i - 1], R[i]], [n0, n1] = [normal(R, i - 1), normal(R, i)], [dx, dz, nx, nz] = [b[0] - a[0], b[2] - a[2], n1[0] - n0[0], n1[1] - n0[1]], [px, pz] = [x - a[0], z - a[2]];
    const [c0, c1, c2] = [px * n0[1] - pz * n0[0], px * nz - dx * n0[1] - pz * nx + dz * n0[0], -dx * nz + dz * nx]; // (q - a - t (b - a)) x (n0 + t (n1 - n0)) = 0
    const ts = Math.abs(c2) < 1e-12 ? [-c0 / c1] : ((r) => (r < 0 ? [] : [(-c1 + Math.sqrt(r)) / (2 * c2), (-c1 - Math.sqrt(r)) / (2 * c2)]))(c1 * c1 - 4 * c2 * c0);
    for (const t of ts) {
      if (!(t >= -1e-9 && t <= 1 + 1e-9)) continue;
      const off = Math.hypot(px - t * dx, pz - t * dz);
      if (off < best[0]) best = [off, a[1] + (b[1] - a[1]) * t];
    }
  }
  return best[1];
}

// Whether (x, z) is under or on a deck below 6 m, where nothing may stand at street level (streets.js lamps).
export function onRamp(layout, x, z) {
  return plan(layout).decks.some(({ pts }) => pts.some(([px, py, pz]) => py < 6 && Math.hypot(px - x, pz - z) < 6));
}

// Where polyline pts ([x, y, z]: a deck's points, or a lane's along one, `lift` m above it) crosses a main
// street's sidewalk at street level: the low ends of the ramps, where people.js walkers cross them and life.js cars
// give way. Each crossing is { key, axis, c, u0, u1, a, b }: the sidewalk runs along `axis` with its middle at c,
// walkers are on the deck from u0 to u1 along it (anywhere across the sidewalk, measured along both of the deck's
// edges at the width buildInterchange draws it, plus half a metre), and cars along pts are on the sidewalk from a
// to b metres along them. The key is the same from a deck's points as from its lane's, so walkers and cars agree
// on it. Not inside a street crossing (no sidewalk there).
export function sidewalkCrossings(layout, pts, lift = 0) {
  const out = [], { lines, cross } = layout, at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
  const street = pts[0][1] - lift < 1 ? 0 : at.at(-1), half = at.map((v) => 1.8 + 2.2 * Math.min(1, Math.abs(v - street) / 25)); // as buildInterchange
  const edges = [-1, 1].map((s) => pts.map((p, i) => {
    const [nx, nz] = normal(pts, i);
    return [p[0] + s * nx * half[i], p[1], p[2] + s * nz * half[i]];
  }));
  // The stretches of polyline P inside the band |P[across] - c| < w / 2 at street level: [{ i, t0, t1 }] per run,
  // from segment i at t0 to its last segment's t1 (as [segment, t] pairs).
  const runs = (P, across, c, w) => {
    const found = [];
    let run = null;
    for (let i = 1; i < P.length; i++) {
      const [p, q] = [P[i - 1], P[i]], [v0, v1] = [p[across] - c, q[across] - c];
      let [t0, t1] = v0 === v1 ? (Math.abs(v0) < w / 2 ? [0, 1] : [1, 0]) : [(-w / 2 - v0) / (v1 - v0), (w / 2 - v0) / (v1 - v0)].sort((m, n) => m - n);
      [t0, t1] = [Math.max(0, t0), Math.min(1, t1)];
      if (t0 >= t1 || Math.max(p[1], q[1]) - lift > 2) {
        run = null;
        continue;
      }
      if (!run) found.push((run = { from: [i, t0] }));
      run.to = [i, t1];
      if (t1 < 1) run = null;
    }
    return found;
  };
  const point = (P, [i, t], k) => P[i - 1][k] + (P[i][k] - P[i - 1][k]) * t;
  for (const l of lines) for (const axis of ['x', 'z']) for (const s of [-1, 1]) {
    const c = l.c + s * (l.w / 2 - l.side / 2), across = axis === 'x' ? 2 : 0, along = 2 - across;
    for (const run of runs(pts, across, c, l.side)) {
      const us = [run.from, run.to].map((st) => point(pts, st, along)), mid = (us[0] + us[1]) / 2;
      if (cross.some((m) => Math.abs(mid - m.c) < m.w / 2 - m.side)) continue; // in a crossing: no sidewalk
      for (const E of edges) for (const r of runs(E, across, c, l.side)) { // the deck's edges where they cross the same band near it
        const ue = [r.from, r.to].map((st) => point(E, st, along));
        if (Math.min(...ue) < Math.max(...us) + 15 && Math.max(...ue) > Math.min(...us) - 15) us.push(...ue);
      }
      const [x, z] = [(point(pts, run.from, 0) + point(pts, run.to, 0)) / 2, (point(pts, run.from, 2) + point(pts, run.to, 2)) / 2];
      const a = at[run.from[0] - 1] + (at[run.from[0]] - at[run.from[0] - 1]) * run.from[1], b = at[run.to[0] - 1] + (at[run.to[0]] - at[run.to[0] - 1]) * run.to[1];
      out.push({ key: `ramp|${Math.round(x)}|${Math.round(z)}`, axis, c, u0: Math.min(...us) - 0.5, u1: Math.max(...us) + 0.5, a, b });
    }
  }
  return out;
}

// Lane rules where the median ramps meet the boulevard (at `west`) and under them (at `mid`, right in and right
// out: the median is closed): the moves lane k of a street of `kind`, along `axis` with centre line c, heading dir,
// may make at the crossing `at` along it; null where the usual rules hold (streets.js lanesMay). At `west` the
// inner lanes go straight on (to and from the median ramps) as well as left, and the avenue's inner lane, which
// would turn left across the ramp's, goes straight on only; at `mid` nothing turns left and the mid street turns right.
export function turnsAt(layout, axis, c, at, dir, k, kind) {
  const { z0, west, mid } = plan(layout);
  if (axis === 'z') return Math.abs(c - mid.c) < 1 && Math.abs(at - z0) < 1 ? ['right'] : null;
  if (Math.abs(c - z0) > 1 || k !== 0) return null;
  if (Math.abs(at - mid.c) < 1) return ['straight'];
  if (Math.abs(at - west.c) > 1) return null;
  return kind === 'avenue' ? ['straight'] : ['straight', 'left'];
}
// Whether street s's crossing with corridor l is the one under the median ramps (right in, right out).
export const underRamps = (layout, s, l) => {
  const { z0, mid } = plan(layout), [a, b] = s.axis === 'x' ? [s.c, l.c] : [l.c, s.c];
  return Math.abs(a - z0) < 1 && Math.abs(b - mid.c) < 1;
};

// The structure, into root: the expressway deck from its inner end out over the city edge (the highway beyond,
// desert.js, carries on at its height), on single piers with caps in the boulevard's median, with a barrier down
// the middle with a faint glowing strip, edge and lane lines, and two sign gantries; every other deck as a
// continuous band following its curve and climb, on slim piers (the median ramps on shared ones); parapets along
// every deck edge, open only where it joins something a car drives onto (barriers). Then the land round the ramps.
export function buildInterchange(kit, root, layout, snap, deck = IXDECK) { // deck: 051's prototype, 'a', or '0' (parapets.js IXDECK)
  const { x0, z0, edge, median } = plan(layout);
  const pier = kit.concrete(palette.slate), strip = kit.glow(palette.cream, 0.35), bearing = kit.steel(palette.graphite, 0.45);
  const surface = asphalt(kit); // every driving surface: the streets' asphalt (streets.js)
  const len = edge - x0, mid = (x0 + edge) / 2;
  // The deck: built like every other deck (ribbon), so its asphalt lies and catches the light as theirs does where
  // they meet (as a box its top read as a different surface beside the ramps); its inner end closed by a thin slab
  // (the outer end runs on into the highway out of town, desert.js).
  // Over the notches (plan) its inner two lanes either side only, their ends closed by thin slabs (one mesh with it).
  const { notch } = plan(layout), N = notch.half;
  part(root, mergeGeometries([...[[x0, notch.a, WIDE / 2], [notch.a, notch.b, N], [notch.b, edge, WIDE / 2]].map(([a, b, h]) => ribbon([[a, TOP, z0], [b, TOP, z0]], () => 0, () => h, -1.2, 1.2)),
    ...[-1, 1].flatMap((s) => [[notch.a, -0.025], [notch.b, 0.025]].map(([x, o]) => box(0.05, 1.19, WIDE / 2 - N, 0).clone().translate(x + o, HIGH - 0.005, z0 + (s * (WIDE / 2 + N)) / 2)))]), surface);
  part(root, box(0.05, 1.19, WIDE, 0), surface, x0 + 0.025, HIGH - 0.005, z0);
  // The barrier down the middle, end to end; the parapets along every deck edge are drawn below (barriers).
  part(root, box(len, 0.9, 0.7, 0), pier, mid, TOP + 0.45, z0);
  part(root, box(len, 0.06, 0.12, 0), strip, mid, TOP + 0.93, z0);
  const lanes = STREETS.boulevard.lanes;
  // The inner lanes go on down the median ramps and the outer ones round the loops, so the middle ones end in
  // hatching over the last stretch, between solid lines.
  const GORE = 40, [d0, d1] = lanes.slice(1).map((l, k) => (l + lanes[k]) / 2), w = d1 - d0;
  for (const s of [-1, 1]) {
    for (const [a, b] of [[x0, notch.a], [notch.b, edge]]) part(root, box(b - a, 0.02, 0.15, 0), strip, (a + b) / 2, TOP + 0.01, z0 + s * (LANE + 1.5)); // the edge line, off the notches
    for (const d of [d0, d1]) {
      // Dashes 6 m every 18 m, in step with the bridge's beyond the edge (gateway.js lanePaint: DASH, PERIOD); the
      // outer lane's none over the notches, where the parapet stands.
      for (let x = edge - 18 * Math.floor((edge - x0 - GORE) / 18); x < edge - 6; x += 18) {
        if (d === d1 && x + 6 > notch.a - 1 && x < notch.b + 1) continue;
        part(root, box(6, 0.02, 0.15, 0), strip, x + 3, TOP + 0.01, z0 + s * d);
      }
      part(root, box(GORE, 0.02, 0.15, 0), strip, x0 + GORE / 2, TOP + 0.01, z0 + s * d);
    }
    for (let x = x0 + 2 + w / 2; x < x0 + GORE - w / 2; x += 4) {
      part(root, box(0.3, 0.02, w * Math.SQRT2, 0), strip, x, TOP + 0.01, z0 + s * (d0 + w / 2)).rotation.y = (s * Math.PI) / 4;
    }
  }
  // Piers in the median, clear of every street crossing the boulevard (and its zebras and stop lines).
  const crossing = (x) => layout.cross.some((l) => Math.abs(x - l.c) < l.w / 2 + 8);
  for (let x = x0 + 6; x < edge; x += 26) {
    if (crossing(x)) continue;
    if (deck === 'a') { // a tapered head on four bearings, its underside rising from the old cap's to the tips
      part(root, box(2.2, HIGH - 1.38, 2.2, 0), pier, x, (HIGH - 1.38) / 2, z0);
      part(root, head(2.6, 2.6, 3, 15, HIGH - 1.4, HIGH - 0.94), pier, x, 0, z0);
      part(root, box(3, 0.15, 15, 0), pier, x, HIGH - 0.875, z0);
      for (const dz of [-6.3, -3, 3, 6.3]) part(root, box(0.7, PAD, 0.7, 0), bearing, x, HIGH - 0.605 - PAD / 2, z0 + dz);
      continue;
    }
    part(root, box(2.2, HIGH - 0.6, 2.2, 0), pier, x, (HIGH - 0.6) / 2, z0);
    part(root, box(3, 0.8, 16, 0), pier, x, HIGH - 1, z0);
  }
  // The median ramps share piers, every 24 m above the fill: one between them, its cap under both (they have one
  // height function, so they stand at one height).
  for (let x = plan(layout).xa - 12; x > layout.lines.at(-3).c; x -= 24) {
    const [y, y1] = median.map((M) => nearest(M.pts, [x, M.pts[0][2]])[1]);
    console.assert(Math.abs(y - y1) < 0.01, 'interchange: the median ramps differ in height at a shared pier');
    if (x > x0 || y < FILL) continue;
    part(root, box(1.6, y - 1.2, 1.6, 0), pier, x, (y - 1.2) / 2, z0);
    if (deck === 'a') { // a head from the old cap's underside, a bearing under each ramp
      part(root, head(1.9, 2, 2.4, 9, y - 1.23, y - 0.78), pier, x, 0, z0);
      for (const s of [-1, 1]) part(root, box(0.5, 0.155, 0.6, 0), bearing, x, y - 0.7125, z0 + s * INNER);
      continue;
    }
    part(root, box(2.4, 0.6, 9.6, 0), pier, x, y - 0.93, z0);
  }
  gantries(kit, root, layout);
  // Every other deck, as drawn (decksDrawn), on slim piers. Where it lies on another deck at its level or under the
  // expressway's, its top is a few centimetres under that deck's (no flicker; a slip road under its ramp); elsewhere
  // its top is its own height. The place where it passes onto or off another deck is found exactly and added as a
  // point, its top there at its own height, so the change is at the other deck's edge, not up to 4 m before it; a
  // dark steel expansion joint lies across it there, standing a little proud of both surfaces so the step between
  // them (a few centimetres) and the change of structure read as one deliberate strip. Another lies across each
  // deck's low end, where it meets the street.
  const shapes = outlines(layout), seam = kit.steel(palette.graphite, 0.45);
  const joint = ([x, y, z], [tx, tz], wide, top) => { // across the way [tx, tz], from 3 cm under y up to 1.2 cm over top
    const h = Math.max(y, top) + 0.012 - (Math.min(y, top) - 0.03);
    part(root, box(0.25, h, wide, 0), seam, x, Math.max(y, top) + 0.012 - h / 2, z).rotation.y = Math.atan2(-tz, tx);
  };
  for (const { deck: d, pts: raw, half: rawHalf } of decksDrawn(layout)) {
    if (raw.length < 2) continue;
    // The top of the deck p lies on (the expressway's, or another at its level), or null.
    const kin = (e) => e === d || e.ramp === d || d.ramp === e; // a slip and its own ramp: the slip already lies SLIP_DROP under it (plan)
    const below = (p) => (onExpressway(layout, p) ? TOP : shapes.some((S) => !kin(S.D.deck) && Math.abs((heightOn(S, p) ?? Infinity) - p[1]) < 0.3) ? p[1] : null);
    const on = (p) => below(p) !== null;
    const pts = [], halves = [], under = [];
    raw.forEach((p, i) => {
      const a = raw[i - 1];
      if (a && on(a) !== on(p)) {
        let lo = 0, hi = 1;
        for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (on(a.map((v, j) => v + (p[j] - v) * m)) === on(a)) lo = m; else hi = m; }
        const q = a.map((v, j) => v + (p[j] - v) * hi), w = rawHalf(i - 1) + (rawHalf(i) - rawHalf(i - 1)) * hi, l = Math.hypot(p[0] - a[0], p[2] - a[2]);
        const other = below(on(a) ? a : p);
        if (Math.abs(other - q[1]) < 0.3) joint(q, [(p[0] - a[0]) / l, (p[2] - a[2]) / l], 2 * w, other); // not where a sweep ramp drops out from under the expressway
        pts.push(q);
        halves.push(w);
        under.push(false);
      }
      pts.push(p);
      halves.push(rawHalf(i));
      under.push(on(p));
    });
    const half = (i) => halves[i], dy = (i) => (under[i] ? (d.ramp !== undefined ? -0.66 : -0.63) : -0.6);
    const [e, f] = raw[0][1] < raw.at(-1)[1] ? [0, 1] : [raw.length - 1, raw.length - 2], l = Math.hypot(raw[f][0] - raw[e][0], raw[f][2] - raw[e][2]);
    if (d.land === undefined) {
      const stand = (p, x, z) => topAt(d, p, x, z);
      if (d.ramp) { // a slip: a point every metre and its top in six strips across, as it may follow its ramp's curved top (topAt); then its sides and underside
        const [Q, H, Y] = [[pts[0]], [half(0)], [dy(0)]];
        for (let i = 1; i < pts.length; i++) {
          const m = Math.ceil(flat(pts[i - 1], pts[i]));
          for (let k = 1; k <= m; k++) { Q.push(pts[i - 1].map((v, j) => v + ((pts[i][j] - v) * k) / m)); H.push(half(i - 1) + ((half(i) - half(i - 1)) * k) / m); Y.push(k < m ? dy(i - 1) : dy(i)); }
        }
        part(root, mergeGeometries([...[-5, -3, -1, 1, 3, 5].map((k) => ribbon(Q, (i) => (k * H[i]) / 6, (i) => H[i] / 6, (i) => Y[i] + 0.6, 0, 1, 0, stand)), ribbon(Q, () => 0, (i) => H[i], (i) => Y[i], 0.6, 4, 1, stand)]), surface);
      } else part(root, ribbon(pts, () => 0, half, dy, 0.6, 4, 0, stand), surface);
      joint(raw[e], [(raw[f][0] - raw[e][0]) / l, (raw[f][2] - raw[e][2]) / l], 2 * rawHalf(e), raw[e][1]); // its low end, at the street
    } else { // a landed ramp (one slab, so one mesh): the deck down to FILL, then the top alone down to the landing point, closed by the walls
      const up = pts[0][1] < pts.at(-1)[1], fill = (p) => p[1] < FILL + 1e-6, k = up ? pts.findLastIndex(fill) : pts.findIndex(fill);
      const [a, b] = [pts.slice(0, k + 1), pts.slice(k)], N = pts.map((_, i) => normal(pts, i)), top = (P, o, y = () => 0) => mergeGeometries([-5, -3, -1, 1, 3, 5].map((k) => ribbon(P, (i) => (k * halves[o + i]) / 6, (i) => halves[o + i] / 6, y, 0, 1, 0, undefined, N.slice(o, o + P.length)))); // its top in six strips across: on a curve one strip's quads bow up to 5 cm off flat
      const deck = (P, o) => mergeGeometries([top(P, o, (i) => dy(o + i) + 0.6), ribbon(P, () => 0, (i) => halves[o + i], (i) => dy(o + i), 0.6, 4, 1, undefined, N.slice(o, o + P.length))]); // and the slab's sides and underside (both with the whole deck's normals: the two pieces meet without a wedge between them)
      part(root, mergeGeometries(up ? [top(a, 0), deck(b, k)] : [deck(a, 0), top(b, k)]), surface); // its first point first
      // A headwall under the deck's end over the fill, from the ground to its underside, flush with the slab's end.
      const [p, q] = [pts[k], pts[up ? k + 1 : k - 1]], t = [(q[0] - p[0]) / flat(p, q), (q[2] - p[2]) / flat(p, q)], hw = p[1] - 0.6;
      part(root, box(0.3, hw, 2 * halves[k], 0), kit.concrete(palette.weatheredConcrete), p[0] - t[0] * 0.15, hw / 2, p[2] - t[1] * 0.15).rotation.y = Math.atan2(-t[1], t[0]);
    }
    if (median.includes(d)) continue;
    pts.forEach((p, i) => {
      const [x, y, z] = p;
      if (!(i % 6 === 3 && y > 2.5 && !onExpressway(layout, p))) return;
      if (deck !== 'a') return void part(root, box(1.4, y - 0.6, 1.4, 0), pier, x, (y - 0.6) / 2, z);
      // A head flaring across the deck, two bearings under it; the column stops in the head.
      const [nx, nz] = normal(pts, i), turn = Math.atan2(nx, nz);
      part(root, box(1.4, y - 1.2, 1.4, 0), pier, x, (y - 1.2) / 2, z).rotation.y = turn;
      part(root, head(1.4, 1.4, 1.6, 3, y - 1.22, y - 0.78), pier, x, 0, z).rotation.y = turn;
      for (const s of [-1, 1]) part(root, box(0.4, 0.155, 0.4, 0), bearing, x + s * 0.9 * nx, y - 0.7125, z + s * 0.9 * nz).rotation.y = turn;
    });
  }
  // The ramps' paint (rampMarkings), in the streets' paint, 1.2 cm over the deck.
  const { lines: painted, hatch, road, taper } = rampMarkings(layout), up = (L) => L.map(([x, y, z]) => [x, y + 0.012, z]);
  for (const L of [...painted, ...road, ...taper]) part(root, ribbon(up(L), () => 0, () => 0.075, 0, 0, 1), strip);
  for (const L of hatch) part(root, ribbon(up(L), () => 0, () => 0.15, 0, 0, 1), strip);
  // A marked crossing where a landed loop crosses the main street's sidewalk at road height: bars across the walkers'
  // way, 0.5 m wide every metre, where the sidewalk and its cut meet (landCuts).
  const main = layout.lines.at(-2), [u0, u1] = [main.c - main.w / 2, main.c - kerbOf(main)], bars = [];
  for (const { crossing, main: marked } of landCuts(layout)) {
    if (!marked) continue; // the slips' cuts (nobody walks the mid streets) and the sweeps' closed feet
    const zs = crossing.map((p) => p[1]);
    for (let z = Math.ceil(Math.min(...zs)) + 0.5; z < Math.max(...zs); z += 1) {
      const xs = []; // where the bar's centre line crosses the crossing's outline, within the sidewalk
      crossing.forEach((p, i) => { const q = crossing[(i + 1) % crossing.length]; if ((p[1] <= z) !== (q[1] <= z)) xs.push(p[0] + ((z - p[1]) * (q[0] - p[0])) / (q[1] - p[1])); });
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const [a, b] = [Math.max(u0 + 0.3, xs[k] + 0.3), Math.min(u1 - 0.3, xs[k + 1] - 0.3)];
        if (b - a > 0.3) bars.push(box(b - a, 0.02, 0.5, 0).clone().translate((a + b) / 2, 0.01, z));
      }
    }
  }
  if (bars.length) part(root, mergeGeometries(bars), strip);
  // Parapets along every deck edge (barriers, drawn by parapets.js), the concrete shaded by vertex colours.
  const parapets = parapetGeometry(barriers(layout), deck), cast = kit.concrete(palette.weatheredConcrete).clone();
  cast.vertexColors = true;
  cast.name += ':parapet';
  part(root, parapets.concrete, cast);
  part(root, parapets.steel, kit.steel(palette.wornGunmetal, 0.5));
  part(root, parapets.lamps, kit.glow(palette.agedAmber, 0.5));
  if (deck === 'a') {
    cutEnds(kit, root, layout);
    underLights(kit, root, layout, snap);
  }
  park(kit, root, layout, snap);
  yard(kit, root, layout);
}

// Whether p [x, y, z] is on the expressway's deck, in plan (not over its notches: plan).
const inNotch = ({ notch: { a, b } }, x) => x > a && x < b;
const onExpressway = (layout, [x, , z]) => {
  const P = plan(layout), d = Math.abs(z - P.z0);
  return x > P.x0 && x < P.edge && d < WIDE / 2 && !(inNotch(P, x) && d > P.notch.half);
};
// Whether p [x, y, z] is within a street's corridor, out to reach(l) from its centre line (its kerb, or its
// sidewalk's back edge).
const inStreet = (layout, [x, , z], reach) => layout.cross.some((l) => Math.abs(x - l.c) < reach(l) || Math.abs(z - l.c) < reach(l));

// Every deck but the expressway's, as buildInterchange draws it: [{ deck, pts, half }], half(i) its half-width at
// point i. Each narrows to one lane's width where it meets a road at its level, so it runs into that lane; it is
// left out over the carriageway it comes down to (the street's own asphalt is the road there) and raised a little
// over the sidewalk it crosses, like a driveway, so the paving does not show through it.
export function decksDrawn(layout) {
  const P = plan(layout);
  return (P.drawn ??= P.decks.map((d) => {
    const along = [0];
    for (let i = 1; i < d.pts.length; i++) along.push(along[i - 1] + Math.hypot(d.pts[i][0] - d.pts[i - 1][0], d.pts[i][2] - d.pts[i - 1][2]));
    const low = (i) => (d.pts[0][1] < 1 ? along[i] : along.at(-1) - along[i]); // from its street end
    // A landed ramp is drawn down to its landing point, at its own height (the road past it is the street's).
    const keep = d.pts.flatMap((p, i) => ((d.land !== undefined ? low(i) < d.land - 1e-6 : p[1] < 0.6 && inStreet(layout, p, kerbOf)) ? [] : [i]));
    const pts = keep.map((i) => (d.land === undefined && inStreet(layout, d.pts[i], (l) => l.w / 2) ? [d.pts[i][0], Math.max(d.pts[i][1], 0.26), d.pts[i][2]] : d.pts[i]));
    const w0 = d.landing?.closed ? d.land : 0; // a sweep widens from its landing point, clear of the kerb lane (sweepProfile)
    const halves = keep.map((i) => Math.min(d.half ?? 4, 1.8 + 2.2 * Math.min(1, Math.max(0, low(i) - w0) / 25)));
    // Over a notch (plan) it is drawn narrower where it would reach in over the notch's edge, so it never lies inside
    // the expressway's slab: near a sweep's top, one lane wide with half a metre either side of its cars.
    pts.forEach((p, j) => {
      const nz = Math.abs(normal(pts, j)[1]), room = (Math.abs(p[2] - P.z0) - NOTCH) / (nz || 1);
      if (p[0] >= P.notch.a && p[0] <= P.notch.top + 0.01 && room > 0) halves[j] = Math.min(halves[j], room);
    });
    return { deck: d, pts, half: (i) => halves[i] };
  }));
}

// The paint on every deck but the expressway's (which has its own): a solid edge line each side of its lane, 0.3 m
// inside the deck's edge and at most 2 m from its centre (a ramp is one lane; where it is wider, a shoulder), and
// hatching in the gore where a slip road parts from or joins its ramp, between the two lanes' edge lines until the
// decks part. Lines stop where a deck lies on the expressway or on another deck's lane at its level, and at a
// street's corridor. Each as polylines [x, y, z] on the deck's top: { lines, hatch, road, taper, gaps } (hatch: two-point
// stripes; road: the inbound median ramp's lines on the road; taper and gaps: below).
const PAINT = 0.3, LANE_HALF = 2; // m: a line's inset from the deck edge; the most a line lies from the lane's centre
export function rampMarkings(layout) {
  const P = plan(layout);
  if (P.markings) return P.markings;
  const drawn = decksDrawn(layout), lines = [], hatch = [], road = [];
  const W = (D, i) => Math.min(D.half(i) - PAINT, LANE_HALF);
  // A deck as drawn, resampled every metre: [{ p, w, n }] (its point, its line offset, its normal).
  const fine = (D) => D.pts.flatMap((b, i) => {
    if (!i) return [];
    const a = D.pts[i - 1], m = Math.max(1, Math.ceil(flat(a, b))), [na, nb] = [normal(D.pts, i - 1), normal(D.pts, i)];
    return Array.from({ length: m + (i === D.pts.length - 1 ? 1 : 0) }, (_, k) => {
      const t = k / m, n = [na[0] + (nb[0] - na[0]) * t, na[1] + (nb[1] - na[1]) * t], l = Math.hypot(...n);
      return { p: a.map((v, j) => v + (b[j] - v) * t), w: W(D, i - 1) + (W(D, i) - W(D, i - 1)) * t, h: D.half(i - 1) + (D.half(i) - D.half(i - 1)) * t, n: [n[0] / l, n[1] / l] };
    });
  });
  const samples = new Map(drawn.filter((D) => D.pts.length > 1).map((D) => [D, fine(D)]));
  // Whether q lies in another deck's lane at its level (within that deck's lines).
  const inLane = (q, self) => [...samples].some(([D, S]) => D !== self && S.some((s) => flat(s.p, q) < s.w - 0.05 && Math.abs(s.p[1] - q[1]) < 0.3));
  const bare = (q) => onExpressway(layout, q) || (q[1] < 1.5 && inStreet(layout, q, (l) => l.w / 2)); // a street's corridor at its level, as the parapets
  for (const [D, S] of samples) for (const side of [-1, 1]) {
    let run = [];
    const end = () => { if (run.length > 1) lines.push(run); run = []; };
    const land = D.deck.land !== undefined, cut = land ? (q) => onExpressway(layout, q) : bare; // a landed ramp's lines run on down to the road
    for (const { p, w, n } of S) {
      const q = [p[0] + side * n[0] * w, 0, p[2] + side * n[1] * w];
      q[1] = topAt(D.deck, p, q[0], q[2]);
      if (cut(p) || cut(q) || inLane(q, D)) end();
      else run.push(q);
    }
    if (land && P.median.includes(D.deck) && run.length) { // the inbound median ramp's go on past the landing point along its lane as lane lines on the road, to the stop line (the outbound one's run here ends up the deck)
      const first = D.deck.pts[0][1] < D.deck.pts.at(-1)[1], a = first ? D.pts[0] : D.pts.at(-1), b = first ? D.deck.pts[0] : D.deck.pts.at(-1); // its landing point, its street end
      const l = flat(a, b) - 0.175, last = flat(run[0], a) < flat(run.at(-1), a) ? run[0] : run.at(-1); // to the stop line's far edge (its centre 5 cm short of b, 0.45 m wide)
      road.push([last, [last[0] + ((b[0] - a[0]) / flat(a, b)) * l, 0, last[2] + ((b[2] - a[2]) / flat(a, b)) * l]]);
    }
    end();
  }
  // The gore: along each slip, where its lane's edge toward the ramp lies outside the ramp's lane and the two decks
  // still touch, a stripe every 2 m from that edge to the ramp's edge line, slanted back along the slip's way.
  for (const s of P.slips) {
    const D = drawn.find((x) => x.deck === s), R = drawn.find((x) => x.deck === s.ramp), S = samples.get(D), RS = samples.get(R);
    if (!S || !RS) continue;
    let last = -Infinity;
    S.forEach(({ p, w, h, n }, k) => {
      const r = RS.reduce((b, x) => (flat(x.p, p) < flat(b.p, p) ? x : b)), d = flat(r.p, p);
      if (d > r.h + h || Math.abs(r.p[1] - p[1]) > 0.3 || k - last < 2) return; // apart, or not due
      const toward = Math.sign((r.p[0] - p[0]) * n[0] + (r.p[2] - p[2]) * n[1]) || 1;
      const a = [p[0] + toward * n[0] * w, 0, p[2] + toward * n[1] * w], away = -toward;
      a[1] = topAt(s, p, a[0], a[2]);
      const b = [r.p[0] + away * r.n[0] * r.w, r.p[1], r.p[2] + away * r.n[1] * r.w];
      if (flat(a, r.p) < r.w + 0.2 || flat(b, p) < w + 0.2) return; // the lanes still overlap: no gore yet
      const back = S[Math.max(0, k - 2)].p, along = [(p[0] - back[0]) / 2, (p[2] - back[2]) / 2];
      hatch.push([a, [b[0] - along[0] * 1.5, b[1], b[2] - along[1] * 1.5]]);
      last = k;
    });
  }
  // Where a ramp's lane meets the main street's kerb lane (the loops and the sweeps): a taper along the lane's kerb
  // side, from the ramp's kerb-side line at its landing point (a sweep, over its closed foot) or from the kerb (a loop,
  // past its marked crossing), narrowing to the street's edge line at the street end and joining it there end to end;
  // that edge line is left out where it lies within 10 cm of the ramp's cut (gaps, for streets.js road), so it ends
  // clear of the lane and the fill.
  const taper = [], gaps = [], cuts = landCuts(layout), landed = P.decks.filter((d) => d.landing);
  for (const d of P.ramps) {
    if (!d.landing) continue;
    const { at, sL, street, across, closed } = d.landing, k = across ? 1 : 0, p0 = at(0).p, side = Math.sign(p0[across] - street.c), R = kerbOf(street);
    const { edge } = STREETS.street, line = edge === R ? R - 0.45 : edge, w0 = line - Math.abs(p0[across] - street.c); // the street's edge line (streets.js road), from the lane's centre
    const D = drawn.find((x) => x.deck === d), i0 = d.pts[0][1] < d.pts.at(-1)[1] ? 0 : D.pts.length - 1, wL = W(D, i0), o = Math.sign(at(0).n[k] * side); // its line at the landing point; the kerb side
    const T = [], n = Math.ceil(sL / 0.5);
    for (let j = 0; j <= n; j++) {
      const v = (sL * j) / n, { p, n: m } = at(v), w = w0 + ((wL - w0) * v) / sL, q = [p[0] + o * m[0] * w, 0, p[2] + o * m[1] * w];
      if (!closed && side * (q[across] - street.c) > R - 0.075) break; // a loop's: on the road only, up to the kerb
      T.push(q);
    }
    if (closed) { // a sweep's ends on its kerb-side line's end
      const ends = lines.flatMap((L) => [L[0], L.at(-1)]).filter((p) => p[1] < 0.05), e = ends.reduce((b, p) => (flat(p, T.at(-1)) < flat(b, T.at(-1)) ? p : b));
      if (flat(e, T.at(-1)) < 0.3) T[T.length - 1] = [e[0], 0, e[2]];
    }
    const notch = cuts[landed.indexOf(d)].notch, u0 = p0[2 - across], dir = Math.sign(at(sL).p[2 - across] - u0), c = street.c + side * line;
    T[0] = k ? [u0, 0, c] : [c, 0, u0]; // on the edge line, square across the street from the lane's end (the normal there leans a little)
    if (T.length > 1) taper.push(T);
    let u1 = u0;
    for (let t = 0; t < 40; t += 0.05) {
      const q = k ? [u0 + dir * t, c] : [c, u0 + dir * t];
      if (insideRing(notch, ...q) || toRing(notch, ...q) < 0.075 + 0.1) u1 = u0 + dir * t;
    }
    gaps.push({ axis: across ? 'x' : 'z', c: street.c, off: side * line, a: Math.min(u0, u1), b: Math.max(u0, u1) });
  }
  return (P.markings = { lines, hatch, road, taper, gaps });
}

// Each deck's outline, for barriers and the deck seams: every deck as drawn (decksDrawn) with its two edges, L and
// R, as polylines [x, y, z] (y its top).
export function outlines(layout) {
  const P = plan(layout);
  return (P.outlines ??= decksDrawn(layout).filter((D) => D.pts.length > 1).map((D) => {
    const side = (s) => D.pts.map((p, i) => { const [nx, nz] = normal(D.pts, i), o = s * D.half(i); return [p[0] + nx * o, p[1], p[2] + nz * o]; });
    return deckOutline(D, side(-1), side(1));
  }));
}

// Cache the quads in crossing order so a point query needs no temporary arrays.
export function deckOutline(D, L, R) {
  const corners = L.concat(R), x = corners.map((p) => p[0]), z = corners.map((p) => p[2]);
  const quads = L.slice(1).map((p, i) => [L[i], p, R[i + 1], R[i]]);
  return { D, L, R, quads, x0: Math.min(...x), x1: Math.max(...x), z0: Math.min(...z), z1: Math.max(...z) };
}

// The height of outline S's deck at q [x, y, z] if q is on it in plan, else null.
export function heightOn(S, q) {
  if (q[0] < S.x0 || q[0] > S.x1 || q[2] < S.z0 || q[2] > S.z1) return null;
  const { D, quads } = S;
  for (let i = 0; i < quads.length; i++) {
    const poly = quads[i];
    let inside = false;
    for (let a = 0, b = 3; a < 4; b = a++) {
      const [xa, , za] = poly[a], [xb, , zb] = poly[b];
      if (za > q[2] !== zb > q[2] && q[0] < ((xb - xa) * (q[2] - za)) / (zb - za) + xa) inside = !inside;
    }
    if (!inside) continue;
    const a = D.pts[i], b = D.pts[i + 1], dx = b[0] - a[0], dz = b[2] - a[2];
    const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[2] - a[2]) * dz) / (dx * dx + dz * dz || 1)));
    return a[1] + (b[1] - a[1]) * t;
  }
  return null;
}
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
// Where segment a-b crosses segment c-d in plan, as a fraction along a-b, or null.
function crossing(a, b, c, d) {
  const rx = b[0] - a[0], rz = b[2] - a[2], sx = d[0] - c[0], sz = d[2] - c[2], den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * sz - (c[2] - a[2]) * sx) / den, u = ((c[0] - a[0]) * rz - (c[2] - a[2]) * rx) / den;
  return t > 1e-9 && t < 1 - 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? t : null;
}
// The inward normal of segment a-b: whichever of its two normals is on the side of ref, [x, z].
function inward(a, b, ref) {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, n = [-dz / l, dx / l];
  return n[0] * ref[0] + n[1] * ref[1] < 0 ? [-n[0], -n[1]] : n;
}
// Where two inward normals meet at a corner: the vector to the corner of the two lines a metre inward, at most 2.5 m
// long (at a sharp nose, where two decks part, the parapets merge), or null where the two turn right back.
const mitre = (m, n) => {
  const s = Math.hypot(m[0] + n[0], m[1] + n[1]), f = Math.min(2.5, Math.sqrt(2 / Math.max(1e-9, 1 + m[0] * n[0] + m[1] * n[1])));
  return s < 1e-3 ? null : [((m[0] + n[0]) / s) * f, ((m[1] + n[1]) / s) * f];
};

// The parapets (parapets.js draws them): runs { pts, cross, caps, depth } along every deck edge, on the edge itself: both
// sides of the expressway and across its inner end, and both sides of every other deck as drawn. An edge is open
// only where it joins something a car drives onto: another deck within 1.2 m of its height, the expressway's deck
// (under which a ramp's edges are hidden), or a street at its level (a ramp's low end, below 1.5 m in a street's
// corridor). Each edge is cut exactly where it crosses another deck's outline or a street corridor's side, and
// every metre between, so where an edge runs into another deck its run ends on the same point as the run of that
// deck's edge coming out of it. Such ends are joined: at one height (the higher), their cross vectors mitred.
// Every other end is an opening and is capped: where the expressway's outer end carries on as the highway out of
// town (desert.js), where a ramp comes down into a street, and where the two sweep ramps come out from under the
// expressway (they drop while still under it, so their edges and its own cross there a step apart in height).
// cross[i] is the inward normal at point i, mitred where the run bends. Runs keep a point every 3 m or so.
// tests/js/barriers.test.mjs checks the joins, the caps and the coverage.
export function barriers(layout) {
  const P = plan(layout);
  if (P.barriers) return P.barriers;
  const { x0, z0, edge, notch: { a: nA, b: nB, half: N } } = P, H = WIDE / 2, shapes = outlines(layout);
  // The expressway's outline: its south side west to east, in at each notch (plan), then its north side back.
  const south = [[x0, -H], [nA, -H], [nA, -N], [nB, -N], [nB, -H], [edge, -H]], at = ([x, z]) => [x, TOP, z0 + z];
  const box = [...south, ...south.map(([x, z]) => [x, -z]).reverse()].map(at);
  const bounds = (S) => { // an outline's sides and ends, as segments
    const ring = S ? [...S.L, ...[...S.R].reverse(), S.L[0]] : [...box, box[0]];
    return ring.slice(1).map((p, i) => [ring[i], p]);
  };
  const outer = (s) => { // each straight piece of one side (s 1: south, -1: north), with the way inward onto the deck
    const pts = south.map(([x, z]) => [x, s * z]);
    return pts.slice(1).map((b, i) => {
      const a = pts[i], ref = a[0] === b[0] ? [a[0] === nA ? -1 : 1, 0] : [0, s];
      return { line: [at(a), at(b)], ref: () => ref, self: null };
    });
  };
  const walls = new Map([[null, bounds(null)], ...shapes.map((S) => [S, bounds(S)])]);
  const sides = layout.cross.flatMap((l) => [-1, 1].flatMap((s) => [['x', l.c + (s * l.w) / 2], ['z', l.c + (s * l.w) / 2]]));
  const open = (self, q) => (self ? openingAt(layout, self.D.deck, q) !== null : shapes.some((S) => Math.abs((heightOn(S, q) ?? Infinity) - TOP) < 1.2));
  // Every edge: its line, the way inward at each of its points, and whose edge it is (null: the expressway's).
  const edges = [
    ...outer(1), ...outer(-1),
    { line: [at([x0, -H]), at([x0, H])], ref: () => [1, 0], self: null },
    ...shapes.flatMap((S) => ['L', 'R'].map((k) => ({ line: S[k], ref: (i) => [S.D.pts[i][0] - S[k][i][0], S.D.pts[i][2] - S[k][i][2]], self: S }))),
  ];
  const runs = [];
  for (const { line, ref, self } of edges) {
    let run = null;
    const close = () => {
      if (run && run.pts.length > 1) runs.push(run);
      run = null;
    };
    for (let k = 1; k < line.length; k++) {
      const [a, b] = [line[k - 1], line[k]], n = Math.max(1, Math.ceil(flat(a, b))), ts = new Set([0, 1]);
      for (let j = 1; j < n; j++) ts.add(j / n);
      for (const [S, segs] of walls) if (S !== self) for (const [c, d] of segs) { const t = crossing(a, b, c, d); if (t !== null) ts.add(t); }
      for (const [axis, v] of sides) { // a street corridor's sides, where the deck is low enough to meet the street
        const [pa, pb] = axis === 'x' ? [a[0], b[0]] : [a[2], b[2]], t = (v - pa) / (pb - pa);
        if (t > 1e-9 && t < 1 - 1e-9 && Math.min(a[1], b[1]) < 1.5) ts.add(t);
      }
      const t = [...ts].sort((p, q) => p - q), at = (f) => a.map((v, j) => v + (b[j] - v) * f);
      const r0 = ref(k - 1), r1 = ref(k), dir = [r0[0] + r1[0], r0[1] + r1[1]];
      for (let m = 1; m < t.length; m++) {
        if (t[m] - t[m - 1] < 1e-9) continue;
        if (open(self, at((t[m - 1] + t[m]) / 2))) { close(); continue; }
        run ??= { pts: [at(t[m - 1])], refs: [dir], corner: [t[m - 1] === 0], depth: self ? 0.6 : 1.2, land: self?.D.deck.land !== undefined ? self.D : null }; // its deck's thickness: a ramp's, the expressway's
        run.pts.push(at(t[m]));
        run.refs.push(dir);
        run.corner.push(t[m] === 1);
      }
    }
    close();
  }
  // A point every 3 m or so, the ends and the edge's own corners kept; then the inward normals, mitred.
  for (const run of runs) {
    const keep = [0];
    let since = 0;
    for (let i = 1; i < run.pts.length; i++) {
      since += flat(run.pts[i], run.pts[i - 1]);
      if (since >= (run.land && run.pts[i][1] < FILL + 0.5 ? 0.9 : 2.9) || run.corner[i] || i === run.pts.length - 1) { keep.push(i); since = 0; } // over a fill, every metre: it follows the landing curve
    }
    const pts = keep.map((i) => run.pts[i]), refs = keep.map((i) => run.refs[i]);
    run.normals = pts.slice(1).map((p, i) => inward(pts[i], p, refs[i + 1]));
    run.pts = pts;
    run.cross = pts.map((_, i) => (i === 0 ? run.normals[0] : i === pts.length - 1 ? run.normals.at(-1) : mitre(run.normals[i - 1], run.normals[i]) ?? run.normals[i]));
    run.caps = [true, true];
    delete run.refs;
    delete run.corner;
  }
  // Join the ends that meet: on the same point in plan (2 cm), within 30 cm in height (the parapet's foot reaches 35 cm into the deck).
  const ends = runs.flatMap((run) => [0, 1].map((e) => ({ run, e, i: e ? run.pts.length - 1 : 0 })));
  const normalAt = ({ run, e }) => (e ? run.normals.at(-1) : run.normals[0]);
  for (const A of ends) {
    if (!A.run.caps[A.e]) continue;
    const p = A.run.pts[A.i];
    const B = ends.find((B) => B.run !== A.run && B.run.caps[B.e] && flat(p, B.run.pts[B.i]) < 0.02 && Math.abs(p[1] - B.run.pts[B.i][1]) < 0.3);
    const m = B && mitre(normalAt(A), normalAt(B));
    if (!m) continue;
    const q = B.run.pts[B.i], meet = [(p[0] + q[0]) / 2, Math.max(p[1], q[1]), (p[2] + q[2]) / 2];
    for (const { run, i } of [A, B]) { // the lower one raised to the meeting height, eased in over its last 3 m
      const raise = meet[1] - run.pts[i][1], step = i ? -1 : 1;
      for (let j = i, d = 0; j >= 0 && j < run.pts.length && d < 3; d += flat(run.pts[j], run.pts[j + step] ?? run.pts[j]), j += step) {
        run.pts[j] = [run.pts[j][0], run.pts[j][1] + raise * (1 - d / 3), run.pts[j][2]];
      }
    }
    A.run.pts[A.i] = B.run.pts[B.i] = meet;
    A.run.cross[A.i] = B.run.cross[B.i] = m;
    A.run.caps[A.e] = B.run.caps[B.e] = false;
  }
  // Along a landed ramp: over the fill the outer face runs down to the ground as its retaining wall and the barrier
  // is 0.8 m high, its rail with it; over its last TERMINAL m it slopes down to the deck at the landing point, where the rail stops.
  const TERMINAL = 6;
  for (const run of runs) {
    const land = run.land;
    delete run.normals;
    delete run.land;
    if (!land) continue;
    // Over the fill each point stands on the highest deck top under its section (its foot reaches 0.56 m in along
    // cross, further at a mitred nose): where a slip road parts, its deck lies a little above the fill beside it.
    // In place, so a joined end's partner run stays on the same point.
    // Between points too (its cross is mitred from the outline, not the deck's own section, so on a steep curve its
    // foot lands a little further along, higher): both ends are raised by the most it is short anywhere between.
    const short = (p, c, y) => Math.max(0, ...[0.25, 0.5, 0.75, 1].flatMap((f) => shapes.map((S) => heightOn(S, [p[0] + c[0] * 0.56 * f, 0, p[2] + c[1] * 0.56 * f])))
      .filter((h) => h !== null && h < y + 0.3).map((h) => h - y));
    const raise = run.pts.map((p, i) => (p[1] > FILL + 0.3 ? 0 : short(p, run.cross[i], p[1])));
    for (let i = 1; i < run.pts.length; i++) {
      const [a, b] = [run.pts[i - 1], run.pts[i]];
      if (Math.min(a[1], b[1]) > FILL + 0.3) continue;
      for (const t of [0.25, 0.5, 0.75]) {
        const p = a.map((v, k) => v + (b[k] - v) * t), c = [0, 1].map((k) => run.cross[i - 1][k] + (run.cross[i][k] - run.cross[i - 1][k]) * t), r = short(p, c, p[1]);
        raise[i - 1] = Math.max(raise[i - 1], r);
        raise[i] = Math.max(raise[i], r);
      }
    }
    run.pts.forEach((p, i) => { p[1] += raise[i]; });
    run.depth = run.pts.map((p) => (p[1] <= FILL + 1e-3 ? p[1] : 0.6)); // over the fill down to the road (a loop's or slip's in its cut, landCuts)
    run.foot = run.pts.map((p) => (p[1] <= FILL + 0.3 ? 0 : 0.35)); // and its foot on the fill's top, not down into it (just past it too, so it never dips)
    // The terminal: by how far along its deck from the landing point (so runs joined on the way agree, and a run ending at a fork up the deck keeps its height).
    const D = land, up = D.pts[0][1] < D.pts.at(-1)[1], cum = D.pts.reduce((c, q, i) => [...c, i ? c[i - 1] + flat(q, D.pts[i - 1]) : 0], []);
    const fromLanding = (q) => { const k = D.pts.reduce((b, r, i) => (flat(r, q) < flat(D.pts[b], q) ? i : b), 0); return up ? cum[k] : cum.at(-1) - cum[k]; };
    run.lift = run.pts.map((p) => (p[1] <= FILL + 1e-3 ? 0.8 / 0.9 : 1) * Math.min(1, fromLanding(p) / TERMINAL));
  }
  return (P.barriers = runs);
}

// 051 a: a pier head, a frustum from w0 x d0 (along x, z) at y0 to w1 x d1 at y1, flat-shaded, for part() at (x, 0, z).
const PAD = 0.2; // m: the expressway's bearings, from 5 mm into its head to 5 mm under its underside
function head(w0, d0, w1, d1, y0, y1) {
  const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0;
    p.setXYZ(i, p.getX(i) * (top ? w1 : w0), top ? y1 : y0, p.getZ(i) * (top ? d1 : d0));
  }
  g.computeVertexNormals();
  return g;
}
// Whether no deck but the expressway lies at x, z within a metre of the expressway's underside or above it.
const clearUnder = (layout, x, z) => outlines(layout).every((S) => { const y = heightOn(S, [x, 0, z]); return y === null || y < HIGH - 1.6 || y - 0.6 > TOP; });

// 051 a: low warm fixtures on the expressway's underside where a street and its zebras across the boulevard pass under
// it, each a dark housing with a sodium lens and a warm pool on the road (the street lamps' pool), two lanes out
// either side of the median; dark with their block's power.
export const FIXTURE = { low: HIGH - 0.115, high: HIGH - 0.005 }; // its lens's underside, its housing's top
let underPools; // the street lamps' pool, fainter: the crossing reads, it does not shine (one more draw, the same program)
export function underLights(kit, root, layout, snap) {
  const { x0, z0, edge } = plan(layout), { n, tileAt } = layout, housing = kit.steel(palette.graphite, 0.45), lens = kit.glow(palette.sodium, 8);
  const pools = (underPools ??= Object.assign(lampPool().clone(), { opacity: 0.13 }));
  const blvd = layout.cross.find((l) => Math.abs(l.c - z0) < 0.01), spots = [];
  for (const l of layout.cross) {
    if (l.c < x0 + 2 || l.c > edge - 2) continue;
    spots.push(...[-7.5, 7.5].map((dz) => [l.c, dz])); // over the junction
    for (const side of [-1, 1]) if (blvd && hasZebra(layout, 'x', blvd, l, side)) spots.push(...[-10, -5, 5, 10].map((dz) => [l.c + side * zebraAt(l), dz]));
  }
  for (const [x, dz] of spots) {
    const z = z0 + dz;
    if (!onExpressway(layout, [x, 0, z]) || !clearUnder(layout, x, z)) continue;
    const lit = !!snap.tiles[tileAt(z) * n + tileAt(x)]?.on;
    part(root, box(1.1, 0.1, 0.36, 0), housing, x, FIXTURE.high - 0.05, z);
    part(root, box(0.9, 0.012, 0.22, 0), lit ? lens : housing, x, FIXTURE.low + 0.006, z);
    if (lit) part(root, new THREE.CircleGeometry(3, 20), pools, x, 0.04, z).rotation.x = -Math.PI / 2;
  }
}

// 051 a: the expressway's cuts finished as built. A dark steel angle down each outside corner of its inner end and of
// the notches' cuts, from under its underside to over the barrier, round the fascia's lip; and under each cut end a
// dark bearing strip set in under the slab, wherever no other deck lies under it.
export const TRIM = { out: 0.11, in: 0.05, low: HIGH - 0.62, high: TOP + 0.92 }; // m past the edge, in over the deck; its bottom and top
export const BEARING = { set: 0.15, wide: 0.25, low: HIGH - 0.72, high: HIGH - 0.605 }; // in from the end, across; bottom, top
export function cutEnds(kit, root, layout) {
  const { x0, z0, notch: { a: nA, b: nB, half: N } } = plan(layout), H = WIDE / 2, steel = kit.steel(palette.graphite, 0.45);
  const w = TRIM.out + TRIM.in, h = TRIM.high - TRIM.low, c = (TRIM.out - TRIM.in) / 2;
  for (const s of [-1, 1]) for (const [x, sx] of [[x0, -1], [nA, 1], [nB, -1]]) part(root, box(w, h, w, 0), steel, x + sx * c, TRIM.low + h / 2, z0 + s * (H + c));
  const clear = (x, z) => clearUnder(layout, x, z);
  const bh = BEARING.high - BEARING.low;
  for (const [x, inward, spans] of [[x0, 1, [[-H, H]]], [nA, -1, [[-H, -N], [N, H]]], [nB, 1, [[-H, -N], [N, H]]]]) {
    const bx = x + inward * (BEARING.set + BEARING.wide / 2);
    for (const [za, zb] of spans) {
      let from = null;
      for (let z = za + 0.3; z <= zb - 0.3 + 1e-6; z += 0.25) {
        const ok = clear(bx, z0 + z) && clear(bx - BEARING.wide / 2, z0 + z) && clear(bx + BEARING.wide / 2, z0 + z), last = z + 0.25 > zb - 0.3 + 1e-6;
        if (ok && from === null) from = z;
        if (from !== null && (!ok || last)) {
          const to = ok ? z : z - 0.25;
          if (to - from > 0.5) part(root, box(BEARING.wide, bh, to - from, 0), steel, bx, BEARING.low + bh / 2, z0 + (from + to) / 2);
          from = null;
        }
      }
    }
  }
}

// Why deck d's edge is open at q [x, y, z] (barriers): 'expressway' (it runs onto the expressway's deck), 'street' (an
// unlanded ramp's low end at a street at its level), 'deck' (another deck within 1.2 m of its height: a fork, a join),
// or null where it carries a parapet.
export function openingAt(layout, d, q) {
  const P = plan(layout);
  if (onExpressway(layout, q) || (inNotch(P, q[0]) && Math.abs(q[2] - P.z0) < P.notch.half + 0.15)) return 'expressway'; // along a notch's edge: the expressway's parapet
  if (d.land === undefined && q[1] < 1.5 && inStreet(layout, q, (l) => l.w / 2)) return 'street';
  return outlines(layout).some((S) => S.D.deck !== d && Math.abs((heightOn(S, q) ?? Infinity) - q[1]) < 1.2) ? 'deck' : null;
}

// Two sign gantries over the expressway (Blender, tools/blender/interchange_props.py), one ahead of each pair of
// ramps; amber messages for each way (invented).
const SIGNS = [[['CENTRE', 'KEEP LEFT'], ['RING RD', 'EXIT']], [['MAIN ST', 'EXIT'], ['HIGHWAY', 'EAST']]];
function gantries(kit, root, layout) {
  const { xs, z0 } = plan(layout), base = kit.industrial();
  [xs + 22.5, xs + 112.5].forEach((x, k) => {
    const g = kit.foldDetail(kit.model('ix_gantry', { ...base, panel: kit.message(SIGNS[k][0]), panel_b: kit.message(SIGNS[k][1]) }), [base.dark]);
    g.rotation.y = Math.PI / 2; // spanning the deck: its +z face (the inbound signs) toward +x
    g.position.set(x, TOP, z0);
    root.add(g);
  });
}

// The two inner blocks, inside the loops: a small park. A dark pond with a faintly glowing cold rim and the
// interchange's landmark on an island in it (three swept blades, built in code), a paved
// path round it and two out to the mid street's sidewalk, passing under the loop where it is high, benches facing
// the water, two lamps, and trees as tall as fit under the decks above them (a metre under), down to shrubs, none
// on a path, a deck's low end or under the expressway; on the outer blocks too, round the service yard (yard).
// Both teals, the bright one sparingly, as on the walks.
// Seeded from each tile, so it is the same on every load.
const POND = 9, RING = POND + 3.5;
function park(kit, root, layout, snap) {
  const { xs, x0, z0, edge, mid, ramps, decks } = plan(layout), { n, pos } = layout;
  const water = kit.steel(palette.deepNavy, 0.15), rim = kit.glow(palette.coldCyan, 0.5), paving = kit.concrete(palette.roseGrey), seat = kit.steel(palette.charcoal, 0.8);
  const ponds = ramps.filter((r) => r.loop).map((r) => loopCentre(r.pts)), paths = [], westEdge = mid.c + mid.w / 2;
  const walk = (a, b) => { // a paved path from a to b ([x, z])
    paths.push([a, b]);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    part(root, box(l, 0.06, 2, 0), paving, (a[0] + b[0]) / 2, 0.45, (a[1] + b[1]) / 2).rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  const prototype = monument(kit); // one build, cloned onto both islands
  for (const [x, z] of ponds) {
    part(root, cyl(POND + 0.35, POND + 0.35, 0.06, 40), rim, x, 0.44, z);
    part(root, cyl(POND, POND, 0.08, 40), water, x, 0.46, z);
    const blades = prototype.clone();
    blades.position.set(x, 0.48, z); // on its island in the pond
    blades.rotation.y = Math.PI / 2 + (z < z0 ? 0 : Math.PI); // the taller blade on the same side seen from the expressway
    root.add(blades);
    const around = (a) => [x + RING * Math.cos(a), z + RING * Math.sin(a)];
    for (let k = 0; k < 24; k++) walk(around((k * Math.PI) / 12), around(((k + 1.05) * Math.PI) / 12));
    for (const dz of [-14, 14]) walk(around(Math.atan2(dz, westEdge - x)), [westEdge, z + dz]); // out west, under the loop's high side
    for (let k = 0; k < 4; k++) { // benches on the pond's side of the path, facing it
      const a = Math.PI / 4 + (k * Math.PI) / 2, r = RING - 1.6;
      part(root, box(1.8, 0.45, 0.55, 1), seat, x + r * Math.cos(a), 0.65, z + r * Math.sin(a)).rotation.y = -a + Math.PI / 2;
    }
    for (const a of [0.15 * Math.PI, 1.15 * Math.PI]) streetLamp(kit, root, x + (RING + 1.6) * Math.cos(a), z + (RING + 1.6) * Math.sin(a), -a + Math.PI);
  }
  const offPath = (x, z) => paths.every(([a, b]) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz) > 2.2;
  });
  // On the outer blocks, clear of the service yard in the corner and of the sound walls along the edges (yard below).
  const east = layout.mids.find((l) => l.c > xs), side = layout.mids.find((l) => l.c > z0), [ex, ez] = [east ? east.c - east.w / 2 : Infinity, side ? side.c - side.w / 2 - z0 : Infinity];
  const outside = (x, z) => x < xs || (x < ex - 3 && Math.abs(z - z0) < ez - 3 && !(x > ex - 20 && Math.abs(z - z0) > ez - 31));
  const room = (x, z, h) => outside(x, z) && !ponds.some(([px, pz]) => Math.hypot(x - px, z - pz) < POND + 2) && offPath(x, z)
    && !(x > x0 - 4 && x < edge && Math.abs(z - z0) < WIDE / 2 + 4 && h > HIGH - 1.5)
    && decks.every(({ pts }) => pts.every(([px, py, pz]) => Math.hypot(px - x, pz - z) > 5.5 || py - 1.2 > h));
  snap.tiles.forEach((t, i) => {
    if (t.k !== 'road') return;
    const rand = rng(t.s * 3 + 11), [cx, cz] = [pos(i % n), pos(Math.floor(i / n))];
    for (let k = 0; k < 4; k++) {
      const x = cx + (rand() - 0.5) * 12, z = cz + (rand() - 0.5) * 12, tall = 3 + rand() * 6, bright = rand() < 0.2;
      for (const h of [tall, tall * 0.6, 2.4]) { // as tall as it fits, down to a shrub
        if (!room(x, z, h)) continue;
        tree(kit, root, x, z, h, bright ? palette.teal : palette.mistTeal, 'broad', false); // bare in the grass
        break;
      }
    }
  });
}

// The two outer blocks, inside the sweeps: a highway service yard in the corner the slip road leaves free (a
// paved apron, a depot shed with roller doors, a stock of spare barriers and cable drums; Blender,
// tools/blender/interchange_props.py), and sound walls along the blocks' outer edges toward the neighbours, open
// wherever a deck passes low, and at the yard's gate.
function yard(kit, root, layout) {
  const { xs, z0, decks } = plan(layout), base = kit.industrial(), roles = { ...base, concrete: kit.concrete(palette.slate), yellow: base.hazard };
  const east = layout.mids.find((l) => l.c > xs), apron = kit.concrete(palette.gunmetal);
  if (!east) return;
  const x1 = east.c - east.w / 2; // the blocks' east edge
  const blocked = (x, z) => decks.some(({ pts, half = 4 }) => pts.some(([px, py, pz]) => py < 5 && Math.hypot(px - x, pz - z) < half + 1.2));
  const model = (name, x, z, face) => {
    const g = kit.foldDetail(kit.model(name, roles), [base.dark]);
    g.rotation.y = face;
    g.position.set(x, 0.42, z);
    root.add(g);
  };
  for (const side of [-1, 1]) {
    const l = layout.mids.filter((m) => Math.sign(m.c - z0) === side).sort((a, b) => Math.abs(a.c - z0) - Math.abs(b.c - z0))[0];
    if (!l) continue;
    const z1 = l.c - side * (l.w / 2); // the block's edge on the cross street
    const yx = x1 - 9, yz = z1 - side * 15, gate = x1 - 6.5; // the yard: 17 x 29 m in the corner
    part(root, box(16, 0.06, 28, 0), apron, yx, 0.45, yz);
    model('ix_depot', x1 - 6, z1 - side * 21, -Math.PI / 2); // its doors toward the yard (-x)
    model('ix_stock', x1 - 12, z1 - side * 6, side > 0 ? Math.PI : 0);
    // Sound walls in 6 m panels along the cross street's edge and the east edge, clear of decks and the gate.
    const runs = [[[xs + STREETS.street.w / 2 + 1, z1 - side * 0.6], [x1 - 0.6, z1 - side * 0.6]], [[x1 - 0.6, z1 - side * 0.6], [x1 - 0.6, z0 + side * (WIDE / 2 + 3)]]];
    for (const [a, b] of runs) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      for (let s = 3; s + 3 <= L; s += 6) {
        const x = a[0] + u[0] * s, z = a[1] + u[1] * s;
        if (blocked(x - u[0] * 3, z - u[1] * 3) || blocked(x + u[0] * 3, z + u[1] * 3) || blocked(x, z) || (Math.abs(z - z1) < 1 && Math.abs(x - gate) < 4)) continue;
        model('ix_wall', x, z, Math.atan2(u[0], u[1]) - Math.PI / 2 + (side > 0 ? Math.PI : 0));
      }
    }
  }
}

// The horizontal normal of polyline pts at point i (to the right of travel, seen with +z down).
function normal(pts, i) {
  const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz);
  return [dz / l, -dx / l];
}
// A band along polyline pts: shifted off(k) across at point k, half(k) either side of that, from dy to dy + h above
// each point (dy a number, or dy(k) per point); top, both sides and bottom (or the top alone: faces 1), each face
// with its own vertices (crisp edges), UVs in metres (the top's in plan).
function ribbon(pts, off, half, dy, h, faces = 4, from = 0, stand = (p) => p[1], normals = null) { // stand(p, x, z): the height it stands on there (p[1], or a slip's beside its ramp: topAt); normals: per point, for a piece of a longer line (so pieces meet)
  const lift = typeof dy === 'function' ? dy : () => dy;
  const pos = [], uv = [], index = [], ring = [[-1, h], [1, h], [1, 0], [-1, 0]]; // left top, right top, right bottom, left bottom
  let run = 0;
  for (let f = from; f < faces; f++) {
    const base = pos.length / 3;
    pts.forEach((p, i) => {
      if (i) run += f === 0 ? Math.hypot(p[0] - pts[i - 1][0], p[2] - pts[i - 1][2]) : 0;
      const [nx, nz] = normals ? normals[i] : normal(pts, i), u = (f === 0 ? run : i * 4) / REPEAT;
      for (const [s, y] of [ring[f], ring[(f + 1) % 4]]) {
        const o = off(i) + s * half(i);
        pos.push(p[0] + nx * o, stand(p, p[0] + nx * o, p[2] + nz * o) + lift(i) + y, p[2] + nz * o);
        if (f === 0) uv.push((p[0] + nx * o) / REPEAT, (p[2] + nz * o) / REPEAT); // the top projected on the ground, as box and slab do: the asphalt's relief lies the same way on every deck and street
        else uv.push(u, (o + y) / REPEAT);
      }
    });
    for (let i = 0; i < pts.length - 1; i++) {
      const [p, q, P, Q] = [base + 2 * i, base + 2 * i + 1, base + 2 * i + 2, base + 2 * i + 3];
      index.push(p, P, q, q, P, Q);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
// The centre of the circle an arc's points lie on (from its ends and middle).
export function loopCentre(pts) {
  const [a, b, c] = [pts[0], pts[pts.length >> 1], pts.at(-1)];
  const d = 2 * (a[0] * (b[2] - c[2]) + b[0] * (c[2] - a[2]) + c[0] * (a[2] - b[2])), s = (p) => p[0] ** 2 + p[2] ** 2;
  return [(s(a) * (b[2] - c[2]) + s(b) * (c[2] - a[2]) + s(c) * (a[2] - b[2])) / d, (s(a) * (c[0] - b[0]) + s(b) * (a[0] - c[0]) + s(c) * (b[0] - a[0])) / d];
}

// The traffic (life.js), after desert.js outOfTown. The highway's three lanes each way on the +x side, out of town,
// meet the expressway at the city edge: coming in, the outer lane carries cars to the four ramps down and the inner
// one to the median ramp; going out, both fan out to all three. Inbound, the outer lane splits for the right-turn
// ramp and ends in the loop; outbound, it starts at the other loop and takes in the other right turn. On the main
// street the ramps split off and join its outer lanes, and the slip roads off the cross streets' near lanes. The
// median ramps run between the expressway's inner lanes and the boulevard's at `west`, whose lanes there follow
// turnsAt and go straight on lane by lane by their place across the road (so the avenue's lanes keep their line),
// and the crossing at `mid` gives priority to the avenue. Every split and merge is a 'free' node: at a split cars go
// on without stopping, waiting only for room ahead; at a merge they take turns, a ramp or slip waiting for a gap
// (life.js merging). Each ramp also gives way to walkers where its low end crosses a sidewalk (walks).
export function interchangeLanes(roads, layout, reach, dry = false) { // dry: only whether it would carry cars
  const { links, nodes } = roads, { xs, z0, xa, edge, notch, ramps, median, slips, west, mid } = plan(layout), lanes = STREETS.boulevard.lanes;
  const node = (x, z) => {
    const N = { key: `ix|${Math.round(x)}|${Math.round(z)}`, x, z, kinds: {}, walk: false, type: 'free', ins: [], outs: [] };
    nodes.push(N);
    return N;
  };
  const wire = (L) => {
    links.push(L);
    L.start?.outs.push(L);
    L.end?.ins.push(L);
    return L;
  };
  // A straight lane along x at z0 + dir * off (driving on the right), on the expressway or the highway beyond.
  const lane = (k, dir, from, to, extra) => wire({ axis: 'x', c: z0, w: WIDE, side: 0, kind: 'boulevard', off: lanes[k], at: z0 + dir * lanes[k],
    k, n: lanes.length, dir, mid: false, y: TOP + 0.65, from, to, start: null, end: null, ...extra });
  const outer = lanes.length - 1;
  // Splits straight lane L at v along it into two joined by a free node; returns the node.
  const cut = (L, v) => {
    const N = L.axis === 'x' ? node(v, L.at) : node(L.at, v), after = { ...L, from: v + L.dir, start: N, through: false };
    Object.assign(L, { to: v - L.dir, end: N, out: L.out === 'sink' ? undefined : L.out });
    if (after.end) after.end.ins.splice(after.end.ins.indexOf(L), 1, after);
    links.push(after);
    N.ins.push(L);
    N.outs.push(after);
    return N;
  };
  const [rIn, rLoopIn, rLoopOut, rOut] = ramps;
  // The main street's outer lanes, where the ramps meet them, and the boulevard's crossings at `west` and `mid`.
  const street = (dir, v) => links.find((L) => L.axis === 'z' && Math.abs(L.c - xs) < 1 && L.dir === dir && L.k === L.n - 1
    && Math.min(L.from, L.to) < v && v < Math.max(L.from, L.to));
  const W = nodes.find((N) => N.key === `${Math.round(west.c)}|${Math.round(z0)}`), M = nodes.find((N) => N.key === `${Math.round(mid.c)}|${Math.round(z0)}`);
  const like = (dir) => links.find((L) => L.axis === 'x' && Math.abs(L.c - z0) < 1 && L.dir === dir && (dir < 0 ? L.end : L.start) === W);
  const slipLane = (s) => links.find((O) => O.axis === 'x' && Math.abs(O.c - s.street.c) < 1 && O.dir === s.dir && Math.abs(O.at - s.z) < 0.5
    && Math.min(O.from, O.to) < s.x && s.x < Math.max(O.from, O.to));
  // Until the city has reached every street the interchange joins (ADR-0021), the expressway carries no cars: its
  // ramps would lead onto closed land. Always true without an extent.
  if (!W || !M || !like(-1) || !like(1) || [[-1, rIn.to[1]], [1, rLoopIn.to[1]], [1, rLoopOut.from[1]], [-1, rOut.from[1]]].some(([d, v]) => !street(d, v + z0))
    || slips.some((p) => !slipLane(p))) return dry ? false : roads;
  if (dry) return true;
  // Inbound: the outer lane from the haze to the edge; there (inEdge) half its cars keep to it, the right turn's exit
  // lane, to its top (split), and half, for the loop, move over to the middle lane past the notch (plan) and back
  // into the outer lane after it (back), on to the loop at its end.
  const inEdge = node(edge + 40, z0 - LANE), split = node(rIn.from[1], z0 - LANE), back = node(notch.a - 12, z0 - LANE), end = node(rLoopIn.from[1], z0 - LANE);
  lane(outer, -1, reach, edge + 60, { out: 'source', end: inEdge }); // one lane in for the ramps: what they can take
  lane(outer, -1, edge + 20, split.x + 1, { start: inEdge, end: split, share: 3 });
  lane(1, -1, edge + 20, back.x + 12, { start: inEdge, end: back, share: 3 });
  lane(outer, -1, back.x - 12, end.x + 1, { start: back, end });
  // Outbound: from the loop in the outer lane, over to the middle lane before the notch (back) and on in it to the
  // edge; the right turn comes up to the outer lane at its top (join), and both fan out to three lanes into the haze.
  const begin = node(rLoopOut.to[1], z0 + LANE), up2 = node(notch.a - 12, z0 + LANE), join = node(rOut.to[1], z0 + LANE), outEdge = node(edge + 40, z0 + LANE);
  lane(outer, 1, begin.x + 1, up2.x - 12, { start: begin, end: up2 });
  lane(1, 1, up2.x + 12, edge + 20, { start: up2, end: outEdge });
  lane(outer, 1, join.x + 1, edge + 20, { start: join, end: outEdge });
  for (let k = 0; k < lanes.length; k++) lane(k, 1, edge + 60, reach, { out: 'sink', start: outEdge });
  // The inner lanes and the median ramps, to and from the boulevard at `west`.
  const down = node(xa, z0 - INNER), up = node(xa, z0 + INNER);
  lane(0, -1, reach, xa + 1, { out: 'source', end: down });
  wire({ ...like(-1), kind: 'boulevard', k: 0, n: lanes.length, off: INNER, at: z0 - INNER, from: xa, start: down, y: 0.65, pts: median[0].pts.map(([x, y, z]) => [x, y + 0.65, z]) });
  const climb = like(1);
  wire({ ...climb, kind: 'boulevard', k: 0, n: lanes.length, off: INNER, at: z0 + INNER, to: xa, end: up, y: 0.65, reach: undefined, zebra: null,
    pts: median[1].pts.map(([x, y, z]) => [x, y + 0.65, z]) });
  lane(0, 1, xa + 1, edge + 20, { start: up, end: outEdge });
  for (const L of W.ins) L.may = turnsAt(layout, L.axis, L.c, west.c, L.dir, L.k, L.kind) ?? lanesMay(L.kind, L.k, L.n);
  // Its lights (life.js control, exchange item 022): the inbound median ramp comes down to them in one lane carrying
  // half the highway's traffic in, straight on and left. With the usual split (15 s, then a 7 s left arrow) a car
  // waiting there for the arrow held every car behind it through the whole green, and the queue stood back up the
  // ramp's whole length. So the boulevard gets twice the usual green and no arrow: its lefts go in that green, giving
  // way (each pulls to its wait point in the crossing, so the lane behind it goes on). The street across keeps the usual.
  W.split = { x: [30, 0] };
  // Under the median ramps: no lights (the decks are too low for signal arms), the avenue has priority.
  M.type = 'priority';
  for (const L of M.ins) L.may = turnsAt(layout, L.axis, L.c, L.axis === 'x' ? mid.c : z0, L.dir, L.k, L.kind) ?? lanesMay(L.kind, L.k, L.n);
  // The main street's outer lanes, cut where the ramps meet them; each ramp cut where its slip road parts or joins.
  const ends = [[rIn, split, cut(street(-1, rIn.to[1] + z0), rIn.to[1] + z0)], [rLoopIn, end, cut(street(1, rLoopIn.to[1] + z0), rLoopIn.to[1] + z0)],
    [rLoopOut, cut(street(1, rLoopOut.from[1] + z0), rLoopOut.from[1] + z0), begin], [rOut, cut(street(-1, rOut.from[1] + z0), rOut.from[1] + z0), join]];
  const ramp = (pts, start, endN, extra) => wire({ kind: 'boulevard', k: 0, n: 1, dir: 1, y: 0, from: 0, to: 1, start, end: endN, ramp: true,
    pts: pts.map(([x, y, z]) => [x, y + 0.65, z]), walks: sidewalkCrossings(layout, pts), ...extra }); // walks: where it gives way to walkers
  for (const [r, start, endN] of ends) {
    const s = slips.find((p) => p.ramp === r), share = r === rIn ? 3 : undefined; // inbound, half go right and half round the loop
    // A sweep whose foot closes the sidewalk (sweepProfile) has no walkers to give way to. Its wait at its merge into
    // the main street comes from the merge alone (life.js hold: 15.70 m on the inbound sweep; pinned at 24.26 m until
    // exchange item 022, step 3).
    const shut = r.landing?.closed ? { walks: [] } : {};
    if (!s) {
      ramp(r.pts, start, endN, { share, ...shut });
      continue;
    }
    // The ramp's pieces end at point k - 1 and start at k, and the slip starts (down) or ends (up) at `at`, one of
    // the two: every connector through the node is a point's gap long. A zero-long one, cars could never leave.
    const N = node(r.pts[s.at][0], r.pts[s.at][2]), k = s.up ? s.at + 1 : s.at;
    ramp(r.pts.slice(0, k), start, N, { share, ...shut });
    ramp(r.pts.slice(k), N, endN, { share: s.up ? undefined : 2, ...shut }); // two in three stay on the ramp down
    const L = slipLane(s);
    console.assert(L, `interchange: no lane on the cross street at ${s.street.c} for a slip road`);
    if (!L) continue;
    const S = cut(L, s.x);
    if (s.up) ramp(s.pts, S, N, { share: 1 }); // a quarter of the street's cars there take it
    else ramp(s.pts, N, S, { share: 1 });
  }
  // The lights just past the inbound sweep's merge (293|-80 on the v3 plan, life.js control; exchange item 022, step
  // 4): the main street there carries the sweep's cars too, and its queue stood back through the merge onto the sweep.
  // It gets 20 s of green, the street across the usual 15.
  const below = ends[0][2].outs[0]?.end;
  if (below?.type === 'signal') below.split = { z: [20, 7] };
  return roads;
}
