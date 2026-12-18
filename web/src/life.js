// Ambient life generated in the browser (ADR-0002): traffic on the city's streets. Never simulated or stored.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { taxiDoors } from './doors.js';
import { palette } from './palette.js';
import { box, cyl, part, rng } from './geometry.js';
import { CAR_COLORS, WIDE, pick } from './world.js';
import { ZEBRA_W, laneMoves } from './streets.js';
import { EYE, STREET, carPaint, fleet, isNear, streetType } from './vehicles.js';

const MOVING = [...CAR_COLORS, palette.sodium]; // taxis are commoner on the move than parked
const CAR = 4.4; // car length
const AMBER = 3; // the last seconds of each go phase
const ALL_RED = 2; // every approach red at the end of each phase, so the crossing clears
const CLEAR = 2.3; // m between two lanes' centre lines where cars side by side clear each other (cars are 1.9 m wide)
const GAP = 25; // m: a ramp waits while a moving car on the main lane is this much closer to its own wait (unless it clears the merge first)
const PATIENCE = 4; // s a ramp or slip waits for that gap before it zips in
const FRESH = 0.6; // s a walker's step on a crossing stays fresh for the cars giving way (as at zebras)
const YIELD = 5; // s a car gives way to walkers at a ramp crossing before the next ones let it go
const LIFT = 1.2; // s an arm at the East Gate's booths takes to lift or lower (no flashing: a steady sweep)
// A move's weight when a car picks its next one (traffic choose): a lane's own share where it has one (the ramps),
// else straight on 3 and a turn 1; straight on along the ring road RING_STRAIGHT, since with 3 the ring gathered cars
// (38 at load to 160 after 5 minutes on the v3 seed 7 fixture, 86 standing; exchange item 022, step 4).
export const RING_STRAIGHT = 1.5;
export const moveWeight = (L, mv) => mv.out.share ?? (mv.move === 'straight' ? (L.kind === 'ring' ? RING_STRAIGHT : 3) : 1);
const PICK = 40; // m short of the booth lanes where a car picks the one with the shortest queue
const EASE = 4; // m/s/s at most a car eases off to slot into a merge
const PULL = 10; // m along its lane over which a car pulls out of a bay or into one (life.js trips)
const SEEK = 60; // m: a car done with its trip takes a free bay no further ahead on its lane than this
// Exchange item 022, step 3: a car in a ring-road bay waits its dwell, pulls out, drives a trip of so many metres and
// parks again in the next free bay on its lane; both from its own number and how many trips it has made, so the same
// car makes the same trip at the same time (ADR-0002: ambient, nothing stored).
const hash = (id, n, k) => fract(Math.sin(id * 12.9898 + n * 78.233 + k * 37.719) * 43758.5453);
export const tripLength = (c) => 300 + 600 * hash(c.id, c.trips, 1);
export const dwellTime = (c) => 10 + 30 * hash(c.id, c.trips, 2);
// The gap a car moving at v needs behind a car that pulls in ahead of it from a stand (it pulls away at 5 m/s/s, as
// tick lets cars) for it never to brake: what it closes before their speeds meet, the room tick keeps at its speed,
// and the 2 m cars keep between them.
export const safeGap = (v) => (v * v) / 10 + v / 1.2 + 2;
// The East Gate's check (exchange item 022, step 2): 3 to 8 s, from the car's own number and how often it has been
// checked, so the same car on the same visit always takes as long, and the booths never keep step.
export const checkTime = (c) => 3 + 5 * fract(Math.sin(c.id * 12.9898 + (c.visits ?? 0) * 78.233) * 43758.5453);
const fract = (v) => v - Math.floor(v);

// One controller per lit crossing (streets.js roadNet nodes of type 'signal' and 'round'), shared by its cars,
// signal heads and walkers. Phases run in turn, each green, then AMBER, then ALL_RED: each street straight on and
// right with left turns permitted (they give way to oncoming cars); where the boulevard meets another street, a
// protected left phase follows each street's own; where main streets meet each other or the ring road (ADR-0016),
// a protected left phase leads each street's own and runs straight into it (no amber or all-red: its lefts go on,
// permitted, and oncoming cars wait for the ones still turning); at the roundabout no left turns (the ring does
// that); a walk crossing a car street gets a phase of its own for walkers. Each crossing's offset is its own, so
// neighbours do not all change together. Opposing approaches always share a phase; crossing streets never go
// together.
const set = (...m) => new Set(m);
const span = (p) => p.green + (p.flows ? 0 : AMBER + ALL_RED);
function control(N) {
  const kinds = [N.kinds.x, N.kinds.z], prot = N.type === 'signal' && kinds.some((k) => WIDE.has(k));
  const lead = N.type === 'signal' && kinds.includes('street') && kinds.every((k) => k === 'street' || k === 'ring');
  N.lead = lead;
  N.phases = ['x', 'z'].flatMap((axis) => {
    if (!N.kinds[axis]) return [{ axis, moves: set(), green: 12 }]; // walkers cross the car street
    if (N.type === 'round') return [{ axis, moves: set('straight', 'right'), green: 32 }];
    const [go, turn] = N.split?.[axis] ?? [15, 7]; // a crossing's own green and left arrow, 0: lefts go in the green, giving way (interchange.js, where the median ramps meet the boulevard)
    const arrow = { axis, moves: set('left'), green: turn, left: true };
    if (prot) return turn ? [{ axis, moves: set('straight', 'right'), green: go }, arrow] : [{ axis, moves: set('straight', 'right', 'left'), green: go }];
    return [...(lead ? [{ ...arrow, flows: true }] : []), { axis, moves: set('straight', 'right', 'left'), green: go }];
  });
  N.cycle = N.phases.reduce((sum, p) => sum + span(p), 0);
  N.offset = N.cycle * fract(Math.sin(N.x * 12.9898 + N.z * 78.233) * 43758.5453);
}
// The phase running at N at time t, and how far into it; kept on N for the rest of that frame (cars, heads and
// walkers all ask).
export function phaseAt(N, t) {
  if (N.at === t) return N.now;
  let u = (t + N.offset) % N.cycle, now = { phase: N.phases[0], into: 0 };
  for (const phase of N.phases) {
    if (u < span(phase)) {
      now = { phase, into: u };
      break;
    }
    u -= span(phase);
  }
  N.at = t;
  return (N.now = now);
}
// Seconds of green and amber left for `move` from the street along `axis` at N (<= 0: red).
function goLeft(N, axis, move, t) {
  const { phase, into } = phaseAt(N, t);
  return phase.axis === axis && phase.moves.has(move) ? phase.green + (phase.flows ? 0 : AMBER) - into : 0;
}
const registry = new Map(); // node key -> node, for walkLight
export const zebraUse = new Map(); // `${node key}|${axis}` -> the lights' time a walker was last on that zebra (people.js)
const rampWalks = new Map(); // a ramp crossing's key (interchange.js sidewalkCrossings) -> [[lane, crossing]], for rampClear
const rampWaits = new Map(); // a ramp crossing's key -> the lights' time a car last stood at it, held by walkers alone

// Whether walkers may step onto the ramp crossing `key` at time t (people.js): no car's body on it, nor in the node
// just before it, and no car that walkers have held there for YIELD seconds. Cars short of it stop while walkers
// are on it (traffic, giveWay).
export function rampClear(key, t) {
  if (t - (rampWaits.get(key) ?? -1e9) < FRESH) return false;
  return (rampWalks.get(key) ?? []).every(([L, w]) => L.edge.cars.every((c) => c.d + CAR / 2 < w.a - 0.5 || c.d - CAR / 2 > w.b + 0.5)
    && [...(L.start?.box ?? [])].every((c) => c.edge.next !== L.edge));
}

// The road graph as paths cars follow: every lane link a polyline (warped with the street, at its road height),
// and at each crossing a connector for every move a car in that lane may make (I.moves): straight on, a right turn
// from the outer lane into the cross street's outer lane, a left turn from the inner lane into its inner lane, both
// smooth curves through the crossing; at the roundabout, round the island on the car's own ring. Lane rules
// (streets.js lanesMay, applied by laneMoves) say which lane may go where. Dead-end lanes are dropped first.
function paths(roads, warp, hub) {
  const { nodes, links } = roads, shift = [0, 0];
  const lineOf = (L, along) => (L.axis === 'x' ? [along, L.at] : [L.at, along]);
  const pt = (x, z, y) => {
    warp(x, z, shift);
    return [x + shift[0], y, z + shift[1]];
  };
  const edge = (pts, extra) => { // a polyline with its running length
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
    return { pts, cum, len: cum.at(-1), cars: [], ...extra };
  };
  const heightAt = (L, along) => (L.lift ? L.lift(along) : L.y);
  for (const L of links) {
    if (L.pts) { // a ramp (interchange.js): its own points
      L.edge = edge(L.pts.map(([x, y, z]) => pt(x, z, y)), { link: L });
      continue;
    }
    const n = Math.max(1, Math.ceil(Math.abs(L.to - L.from) / (L.every ?? 8))), pts = []; // every: a lane over a ramp's curves (the young link's) samples them closer
    for (let k = 0; k <= n; k++) {
      const along = L.from + ((L.to - L.from) * k) / n;
      pts.push(pt(...lineOf(L, along), heightAt(L, along)));
    }
    L.edge = edge(pts, { link: L });
  }
  // Connectors through each crossing.
  const heading = (L) => (L.axis === 'x' ? [L.dir, 0] : [0, L.dir]);
  const curve = (N, I, O, m, back) => {
    const a = lineOf(I, I.to), b = lineOf(O, O.from), y0 = heightAt(I, I.to), y1 = heightAt(O, O.from), pts = [];
    if (back && N.type !== 'round') { // a u-turn at the edge of the open city (streets.js laneMoves): on into the crossing, round, back
      const r = Math.abs(I.at - O.at) / 2, mid = (I.at + O.at) / 2, c = I.to + I.dir * Math.max(r, (I.reach ?? 2 * r) - r);
      const p = (along, lat, y) => pt(...(I.axis === 'x' ? [along, lat] : [lat, along]), y);
      pts.push(pt(...a, y0));
      for (let k = 0; k <= 12; k++) {
        const t = (k / 12) * Math.PI;
        pts.push(p(c + I.dir * r * Math.sin(t), mid + (I.at - mid) * Math.cos(t), y0 + ((y1 - y0) * k) / 12));
      }
      pts.push(pt(...b, y1));
      return pts;
    }
    if (N.type === 'round') {
      // Round the island: in to the car's ring, along it the way it is heading, out on the exit's ring.
      const c = hub.c, ring = (L, along) => [lineOf(L, along)[0] - c, lineOf(L, along)[1] - c];
      const onRing = (L, sign) => { // where L's lane meets its ring, before (-1) or after (+1) the centre
        const side = L.at - c, rho = hub.r + Math.abs(side), u = sign * L.dir * Math.sqrt(Math.max(0, rho * rho - side * side));
        return { p: ring(L, c + u), rho };
      };
      const e = onRing(I, -1), x = onRing(O, 1), a0 = Math.atan2(e.p[1], e.p[0]);
      let a1 = Math.atan2(x.p[1], x.p[0]);
      const [hx, hz] = heading(I), ccw = -Math.sin(a0) * hx + Math.cos(a0) * hz > 0; // increasing angle along its heading
      if (ccw) while (a1 <= a0) a1 += 2 * Math.PI;
      else while (a1 >= a0) a1 -= 2 * Math.PI;
      pts.push(pt(...a, y0));
      const steps = Math.max(4, Math.ceil((Math.abs(a1 - a0) * e.rho) / 3));
      for (let k = 0; k <= steps; k++) {
        const f = k / steps, ang = a0 + (a1 - a0) * f, r = e.rho + (x.rho - e.rho) * f;
        pts.push(pt(c + Math.cos(ang) * r, c + Math.sin(ang) * r, y0));
      }
      pts.push(pt(...b, y1));
      return pts;
    }
    if (m === 'straight') {
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
      for (let k = 0; k <= n; k++) pts.push(pt(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, y0 + ((y1 - y0) * k) / n));
      return pts;
    }
    const K = I.axis === 'x' ? [O.at, I.at] : [I.at, O.at]; // where the two lanes' lines meet: the curve's control point
    for (let k = 0; k <= 12; k++) {
      const f = k / 12, g = 1 - f;
      pts.push(pt(g * g * a[0] + 2 * g * f * K[0] + f * f * b[0], g * g * a[1] + 2 * g * f * K[1] + f * f * b[1], y0 + (y1 - y0) * f));
    }
    return pts;
  };
  laneMoves(roads); // dead-end lanes dropped, and each lane's moves (streets.js, which paints its arrows from them)
  for (const N of nodes) for (const I of N.ins) for (const mv of I.moves) {
    mv.edge = edge(N.type === 'free' ? [I.edge.pts.at(-1), mv.out.edge.pts[0]] : curve(N, I, mv.out, mv.move, mv.back), { node: N, from: I, next: mv.out.edge });
  }
  // Merges (a free node with two lanes in), where the two lanes run into one: where each lane's cars wait their turn
  // (L.hold, metres short of the node), far enough back that a car's nose there clears the other lane by a car's
  // width and a little; and if that would leave it standing on a sidewalk it crosses (L.walks), short of that.
  const near = (E, x, z) => { // distance from (x, z) to polyline E
    let best = Infinity;
    for (let i = 1; i < E.pts.length; i++) {
      const [a, b] = [E.pts[i - 1], E.pts[i]], dx = b[0] - a[0], dz = b[2] - a[2];
      const f = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / Math.max(1e-9, dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - a[0] - f * dx, z - a[2] - f * dz));
    }
    return best;
  };
  const on = (E, d) => { // the point d along polyline E, as [x, z]
    let i = 1;
    while (i < E.cum.length - 1 && E.cum[i] < d) i++;
    const f = Math.max(0, Math.min(1, (d - E.cum[i - 1]) / Math.max(1e-9, E.cum[i] - E.cum[i - 1]))), a = E.pts[i - 1], b = E.pts[i];
    return [a[0] + (b[0] - a[0]) * f, a[2] + (b[2] - a[2]) * f];
  };
  // Ways through that come within CLEAR of each other: for each pair, how far along its own way a car must be before
  // its body is clear of the other's path (Infinity: not until it has left the way).
  const clearsAmong = (ways) => {
    for (const A of ways) {
      A.clears = new Map();
      for (const B of ways) {
        let last = -1;
        if (B !== A) for (let d = 0; d <= A.len; d += 0.5) if (near(B, ...on(A, d)) < CLEAR) last = d;
        if (last >= 0) A.clears.set(B, last + CAR / 2 >= A.len ? Infinity : last + CAR / 2);
      }
    }
  };
  // At lit crossings: ways from one approach that come near each other (out of one lane they start along each other;
  // where the boulevard ends, both its lanes turn into one), so a car waits until one ahead on another is clear; and
  // a permitted left's wait point (A.wait, where its centre stands), the furthest a car can pull into the crossing
  // with its nose still clear of the oncoming lanes' ways, to clear when they stop.
  for (const N of nodes) {
    if (N.type !== 'signal') continue;
    for (const I of N.ins) {
      if (I === N.ins.find((J) => J.axis === I.axis && J.dir === I.dir)) clearsAmong(N.ins.filter((J) => J.axis === I.axis && J.dir === I.dir).flatMap((J) => J.moves.map((mv) => mv.edge)));
      const oncoming = N.ins.filter((O) => O.axis === I.axis && O.dir !== I.dir).flatMap((O) => O.moves.filter((mv) => mv.move !== 'left').map((mv) => mv.edge));
      for (const { move, edge: A } of I.moves) {
        if (move !== 'left') continue;
        let d = 0;
        while (d + 0.5 <= A.len && !oncoming.some((B) => near(B, ...on(A, d + 0.5 + CAR / 2)) < CLEAR)) d += 0.5;
        if (d >= 1) A.wait = d;
      }
    }
  }
  for (const N of nodes) {
    if (N.type !== 'free' || N.ins.length < 2) continue;
    for (const I of N.ins) {
      const others = N.ins.filter((O) => O !== I).map((O) => O.edge), E = I.edge;
      let nose = E.len; // where its nose may stand
      while (nose > CAR && others.some((O) => near(O, ...on(E, nose)) < CLEAR)) nose -= 0.5;
      for (const w of I.walks ?? []) if (nose > w.a - 0.5 && nose - CAR < w.b + 0.5) nose = w.a - 1;
      I.hold = Math.max(0, E.len - nose - 0.3);
    }
    // Ways joining, crossing, or one lane in splitting apart (where two lanes in widen into more lanes out).
    clearsAmong(N.ins.flatMap((I) => I.moves.map((m) => m.edge)));
  }
  // The roundabout: which ways round the island come near each other, for its entry check (mayGo) and so cars from
  // one lane on different ways follow each other while they share it (tick; exchange item 024).
  for (const N of nodes) if (N.type === 'round') clearsAmong(N.ins.flatMap((I) => I.moves.map((m) => m.edge)));
  // Self-checks: every lane into a crossing has somewhere to go, and no way through one is zero long (a car can never
  // get past the end of one), or cars would queue there for good.
  const zero = links.flatMap((L) => (L.moves ?? []).filter((mv) => mv.edge.len < 0.5).map(() => L));
  console.assert(!zero.length, `traffic: ${zero.length} zero-length ways through crossings: ${zero.map((L) => L.end.key).join(', ')}`);
  const stuck = links.filter((L) => L.end && !L.moves.length);
  console.assert(!stuck.length, `traffic: ${stuck.length} lanes end with nowhere to go: ${stuck.map((L) => `${L.kind} along ${L.axis} at ${L.at.toFixed(1)} into ${L.end.key} (${L.end.type})`).join('; ')}`);
}

// The point d along polyline E (past its end: on along nxt, or held at the end), into out.
function sample(E, d, out, nxt) {
  if (d > E.len && nxt) return sample(nxt, d - E.len, out, nxt.next);
  d = Math.max(0, Math.min(E.len, d));
  let lo = 0, i = E.cum.length - 1; // binary search: lanes out of town have hundreds of points
  while (i - lo > 1) {
    const m = (lo + i) >> 1;
    if (E.cum[m] < d) lo = m;
    else i = m;
  }
  const f = (d - E.cum[i - 1]) / Math.max(1e-6, E.cum[i] - E.cum[i - 1]), a = E.pts[i - 1], b = E.pts[i];
  out[0] = a[0] + (b[0] - a[0]) * f;
  out[1] = a[1] + (b[1] - a[1]) * f;
  out[2] = a[2] + (b[2] - a[2]) * f;
  return out;
}

// Cars with head- and taillights on the road graph (streets.js roadNet, carried out of town by desert.js
// outOfTown), along its paths (paths above). Each car follows the one ahead on its path, chooses its next move as it
// enters a link, and at the stop
// line waits for its phase (with left turns giving way to oncoming cars), for room beyond the crossing, and for
// walkers on the zebra it turns across. At crossings without lights (local streets) a car stops, then goes when
// the crossing is clear, one at a time. Cars leaving town drive on into the haze and come back in on another road.
// Physics is none: speed eases toward a target set by the gap ahead.
// One passenger request per outer lane. Like zebraUse, scoped to the current city.
let kerbLanes = [];
export function taxiStand(axis, kerb, sign, along) {
  for (const L of kerbLanes) {
    if (L.axis !== axis || Math.abs(L.at + sign * 1.625 - kerb) > 0.01) continue;
    const d = (along - L.from) * L.dir + 0.65; // rear passenger door
    if (d > 15 && d < L.edge.len - 13) return { L, d, sign };
  }
  return null;
}

export function traffic(kit, roads, onFrame, warp, hub, parked = []) {
  const { nodes, links } = roads, rand = rng(77);
  registry.clear();
  zebraUse.clear(); // walkers' marks are on this traffic's clock, which starts again here
  for (const N of nodes) {
    registry.set(N.key, N);
    N.box = new Set(); // cars on its connectors now
    N.holder = null; // at a crossing without lights: the one car allowed in
    if (!['yield', 'free', 'priority', 'booth'].includes(N.type)) control(N);
    if (N.type === 'booth') Object.assign(N, { arm: 0, lift: null }); // its arm down, no car let go
  }
  paths(roads, warp, hub);
  kerbLanes = links.filter((L) => (L.kind === 'street' || WIDE.has(L.kind)) &&
    !L.pts && !L.out && !L.walks?.length && L.k === L.n - 1 &&
    Math.abs(L.to - L.from) > 30);
  let indicator, active = 0;
  const lamp = new THREE.Matrix4();
  function service(c, E, room) {
    const request = E.link.request;
    if (!c.ride && (request?.ready || request?.drop) && active < 3 && !request.car && !c.cleared &&
        request.d - c.d > 10 && request.d - c.d < 22 && room > request.d - c.d + 3) {
      request.car = c;
      c.ride = request;
      active++;
    }
    const r = c.ride;
    if (!r) return room;
    const gap = r.d - c.d;
    if (gap < -8 || (r.cancel && !r.arrived)) {
      active--;
      c.ride = null;
      return room;
    }
    if (!r.arrived && gap < 0.12) {
      r.arrived = t;
      c.d = r.d;
    }
    if (r.arrived && (r.cancel || r.done || (r.drop && t - r.arrived > 7))) {
      r.signal ??= Math.max(t, r.arrived + 2.8);
      if (t > r.signal + 1.2) return room;
    }
    return Math.min(room, r.arrived ? 0 : gap);
  }
  const booths = nodes.filter((N) => N.type === 'booth'); // the East Gate's (desert.js checkpointLanes)
  rampWalks.clear();
  rampWaits.clear();
  for (const L of links) for (const w of L.walks ?? []) rampWalks.set(w.key, [...(rampWalks.get(w.key) ?? []), [L, w]]);
  const sources = links.filter((L) => L.out === 'source' || L.through);
  // A car's next move into a lane, by weight (moveWeight). A car on a trip (trips below) with most of it
  // still to drive leaves the ring road for the town OFF times as readily, so its trip is in town, not round the ring.
  const OFF = 4;
  const choose = (L, c) => {
    if (!L.moves?.length) return null;
    const away = c?.trips && L.kind === 'ring' && c.driven < tripLength(c);
    const w = L.moves.map((mv) => moveWeight(L, mv) * (away && mv.out.kind !== 'ring' ? OFF : 1)), total = w.reduce((a, b) => a + b, 0);
    let r = rand() * total;
    return L.moves.find((mv, i) => (r -= w[i]) < 0) ?? L.moves[0];
  };
  // Cars: about one every so many metres of lane, by street kind, thinner out of town. TOWN: in town, a little closer
  // than that since 021 (one road in, so far fewer cars come in from outside): the most the crossings take with no
  // left turn meeting the crossing street and long stops still at ADR-0016's bounds (left_turns.test.mjs).
  const EVERY = { boulevard: 90, avenue: 100, street: 115, ring: 150, lane: 170, local: 170, oneway: 150 }, TOWN = 0.8;
  const cars = [];
  for (const L of links) {
    const n = Math.floor(L.edge.len / (EVERY[L.kind] * (L.out ? 1.6 : TOWN)) + rand());
    for (let k = 0; k < n; k++) {
      const d = L.edge.len * (1 - (k + 0.5 + rand() * 0.3) / Math.max(n, 1)); // front first, spread back along it
      const car = { id: cars.length, edge: L.edge, link: L, d, v: 0, speed: 9 + rand() * 7, choice: choose(L), cleared: false, stopped: 0, placed: -1 };
      L.edge.cars.push(car);
      cars.push(car);
    }
  }
  // The ring road's bays (streets.js block): each by its lane, d along it, and the way out to it from the lane's
  // centre line. The cars in them at first make trips (trips below); the rest are free.
  const spots = [];
  for (const b of roads.bays ?? []) {
    const L = links.find((l) => l.kind === 'ring' && l.axis === b.axis && Math.abs(l.c - b.c) < 0.5 && l.dir === b.dir && !l.out && (b.along - l.from) * l.dir > PULL && (l.to - b.along) * l.dir > CAR);
    if (!L) continue;
    const d = (b.along - L.from) * L.dir, [x, , z] = sample(L.edge, d, [0, 0, 0]);
    const S = { L, d, n: [b.x - x, b.z - z], car: null };
    (L.spots ??= []).push(S);
    spots.push(S);
    if (!b.taken) continue;
    const car = { id: cars.length, edge: L.edge, link: L, d, v: 0, speed: 9 + rand() * 7, choice: null, cleared: false, stopped: 0, placed: -1, trips: 0, spot: S, state: 'parked' };
    car.until = hash(car.id, 0, 3) * dwellTime(car); // out of step with each other
    S.car = car;
    cars.push(car);
  }
  for (const L of links) L.spots?.sort((a, b) => a.d - b.d);
  const trippers = cars.filter((c) => c.spot);
  console.info(`traffic: ${cars.length} cars on ${links.length} lanes, ${nodes.filter((N) => N.type === 'signal').length} lit crossings, ${nodes.filter((N) => N.type === 'yield').length} without lights`);
  // The vehicle kit's four types (vehicles.js), moving and parked in one fleet: each car's colour from the same draw
  // as ever; a sodium draw kept as a taxi or repainted (carPaint) and the type from that colour (a taxi is sodium),
  // by hashes of the car, so no draw is added and traffic is unchanged.
  cars.forEach((c) => {
    c.drawn = pick(rand, MOVING);
    c.color = carPaint(c.drawn, c.id);
    c.type = streetType(c.color, c.id, WIDE.has(c.link?.kind));
  });
  const parkedKit = parkedList(parked), kitCars = fleet(kit, STREET, [...cars, ...parkedKit], -0.65), meshes = kitCars.meshes;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const here = [0, 0, 0], ahead = [0, 0, 0];
  const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
  // How far out of its lane toward its bay a car stands at d along it (0 in the lane, 1 in the bay): easing out over
  // PULL m from its bay, easing in over the PULL m before it.
  const outward = (c, d) => (c.state === 'parked' ? 1 : c.state === 'out' ? 1 - smooth((d - c.spot.d) / PULL) : c.state === 'in' || c.state === 'glide' ? smooth((d - c.spot.d + PULL) / PULL) : 0);
  const shift = (c, d, out) => {
    const f = outward(c, d);
    out[0] += c.spot.n[0] * f;
    out[2] += c.spot.n[1] * f;
  };
  const pull = (r, d, out) => {
    out[r.L.axis === 'x' ? 2 : 0] += r.sign * 0.52 * smooth((8 - Math.abs(d - r.d)) / 6);
  };
  const place = () => {
    if (indicator) indicator.count = 0;
    cars.forEach((c, i) => {
      const blink = c.ride?.arrived && Math.floor(t * 3) % 2;
      const key = c.d + c.edge.len * 1e3;
      const near = c.at ? isNear(c.at) : true;
      if (!blink && c.placed === key && c.near === near) return; // waiting, on the same side of the swap: it holds
      c.near = near;
      c.placed = key;
      // Rear and front axles both on the path, so the car turns with the street and through the curves; a link runs
      // on into the car's chosen connector.
      const nxt = c.edge.link ? c.choice?.edge : c.edge.next;
      sample(c.edge, c.d - 1.4, here, nxt);
      sample(c.edge, c.d + 1.4, ahead, nxt);
      if (c.state && c.state !== 'driving') {
        shift(c, c.d - 1.4, here);
        shift(c, c.d + 1.4, ahead);
      }
      if (c.ride) {
        pull(c.ride, c.d - 1.4, here);
        pull(c.ride, c.d + 1.4, ahead);
      }
      p.set((here[0] + ahead[0]) / 2, (here[1] + ahead[1]) / 2, (here[2] + ahead[2]) / 2);
      q.setFromAxisAngle(up, Math.atan2(ahead[0] - here[0], ahead[2] - here[2]));
      m.compose(p, q, one);
      (c.at ??= new THREE.Vector3()).copy(p);
      if (blink && indicator) {
        lamp.makeTranslation(p.x - (c.link.axis === 'x' ? 2.21 * c.link.dir : 0.78 * c.ride.sign),
          p.y + 0.1, p.z - (c.link.axis === 'z' ? 2.21 * c.link.dir : 0.78 * c.ride.sign));
        indicator.setMatrixAt(indicator.count++, lamp);
      }
      kitCars.put(c, m, c.near, c.state !== 'parked'); // parked: its lights off
    });
    if (indicator) indicator.instanceMatrix.needsUpdate = true;
    kitCars.flush();
  };
  // The plazas' parked cars, in the same meshes: near or far, checked once the camera has moved 4 m.
  const seen = new THREE.Vector3(Infinity, 0, 0);
  const parkedLod = () => {
    if (seen.distanceToSquared(EYE) < 16) return;
    seen.copy(EYE);
    for (const v of parkedKit) {
      const near = isNear(v.at);
      if (near === v.near) continue;
      v.near = near;
      kitCars.put(v, v.matrix, near, false);
    }
    kitCars.flush();
  };
  // At a merge (interchange.js), into lane O from lane L: one car at a time, the first let go first, so two never
  // meet where their lanes run into one; and a ramp or slip road also waits for a gap in the other lane's moving
  // cars, which go on without slowing, for PATIENCE seconds at most: past that (a queue creeping through the merge
  // never leaves a gap) it zips in, and the other lane's next car waits at its own line, so neither starves. Patience
  // and turn order only decide who goes first, never whether it is safe: a car goes only into an empty merge, with
  // room in the lane out, and the other lane's cars, never let go while it is, always stop at their own line, which
  // clears its path (L.hold). Where two lanes widen into more (the interchange's east end), ways to different lanes
  // out cross or split apart: a way that comes near this car's (clears) counts like one into the same lane out.
  // A gap is a moving car on the other lane that reaches its own wait line no sooner than this car has cleared the
  // merge for it (clearing, below), so neither has to stop (exchange item 022, step 3; before it, 25 m of road).
  const merging = (c, L, O, N) => {
    const mine = c.choice.edge;
    for (const b of N.box) if (b.edge.next === O.edge || b.d < (b.edge.clears?.get(mine) ?? -1)) return false;
    for (const I of N.ins) {
      const f = I === L ? null : I.edge.cars[0];
      if (!f?.choice || (f.choice.out !== O && !f.choice.edge.clears?.has(mine))) continue;
      if (f.cleared) return false;
      const toLine = I.edge.len - f.d - CAR / 2 - 0.3 - (I.hold ?? 0); // its nose to its own wait line
      if (f.stopped > c.stopped && toLine < 1) return false; // both waiting: the one there longer first
      if (L.ramp && !I.ramp && c.stopped < PATIENCE && f.v > 1 && toLine < GAP && toLine / f.v < clearing(c, L.edge)) return false; // a ramp gives way to the main lane; two ramps, first come first
    }
    return true;
  };
  // Seconds until car c, on lane E into a merge, leaves the merge free behind it: on through its way and a car's
  // length and room into the lane out (mayGo's room beyond), at its pace or a slow one's from a stand.
  const clearing = (c, E) => (E.len - c.d + c.choice.edge.len + CAR + 4) / Math.max(c.v, 3) + (c.v < 3 ? 1 : 0);
  // Smooth merging: a car short of its wait line at a merge, with a car on another lane in that goes first (one let
  // go, or a ramp's gap closing), eases off to reach its line as that one clears the merge, rather than drive up to
  // the line and stop there, slowing EASE m/s/s at most (its wait line still stops it if it must). Only where the lane
  // out takes a car whole and is moving: a merge just short of lights (the inbound sweep's foot, 6.5 m before
  // 293|-80) is part of their queue, and easing off there only loses green. Returns room, less if it eases off.
  const slot = (c, L, N, dist, room, dt) => {
    const O = c.choice?.out, last = O?.edge.cars.at(-1);
    if (dist < 1 || !O || O.edge.len < 2 * CAR || (last && last.v < 1)) return room;
    const mine = c.choice.edge;
    let T = 0;
    for (const b of N.box) if (b.edge.next === O.edge || b.d < (b.edge.clears?.get(mine) ?? -1)) T = Math.max(T, (b.edge.len - b.d + CAR + 4) / Math.max(b.v, 3));
    for (const I of N.ins) {
      const f = I === L ? null : I.edge.cars[0];
      if (!f?.choice || (f.choice.out !== O && !f.choice.edge.clears?.has(mine))) continue;
      const toLine = I.edge.len - f.d - CAR / 2 - 0.3 - (I.hold ?? 0), eta = toLine / Math.max(f.v, 0.5);
      const first = f.cleared || (f.v > 1 && (L.ramp && !I.ramp ? toLine < GAP && eta < clearing(c, L.edge) : !L.ramp && I.ramp ? false : eta < dist / Math.max(c.v, 0.5)));
      if (first) T = Math.max(T, clearing(f, I.edge));
    }
    return T ? Math.min(room, Math.max(dist / T, c.v - EASE * dt) / 1.2) : room; // speed follows room * 1.2 (tick)
  };
  // Walkers on a ramp's crossing (interchange.js sidewalkCrossings, people.js): a car short of it, on that ramp or
  // on the lane into it, stops a metre before it. room: how far the car may go; returns it, less if it must stop.
  // A car held there by walkers alone for YIELD seconds is marked waiting (rampWaits), and walkers not yet on the
  // crossing let it go first (rampClear), so a steady stream of them never stops the ramp for good.
  const giveWay = (c, E, room) => {
    for (const [R, from] of [[E.link, 0], [c.choice?.out, E.len + (c.choice?.edge.len ?? 0)]]) {
      for (const w of R?.walks ?? []) {
        if (t - (zebraUse.get(w.key) ?? -1e9) > FRESH) continue;
        const gap = from + w.a - 1 - (c.d + CAR / 2); // its nose to a metre short of the crossing
        if (gap <= -0.5) continue; // already on it: it drives on off it
        if (gap < 1 && room > gap + 1 && c.stopped > YIELD) rampWaits.set(w.key, t);
        room = Math.min(room, Math.max(0, gap));
      }
    }
    return room;
  };
  // Whether car c, at the stop line of link L, may go into the crossing now on its chosen move.
  const mayGo = (c, L, dist, t) => {
    const mv = c.choice, N = L.end;
    if (!mv) return false;
    const last = mv.out.edge.cars.at(-1), inBox = mv.edge.cars.at(-1);
    // At a lit crossing the room beyond is kept for cars already in it headed the same way (one waiting to turn left).
    const ahead = N.type === 'signal' ? [...N.box].filter((b) => b.choice.out === mv.out).length * (CAR + 2) : 0;
    // Into a merge, a car on the lane out still pulling away counts as room: the car let go follows it (tick looks
    // through the merge's short way to it), as a queue moves off together at a green.
    const leaving = N.type === 'free' && last && last.v > 2 && last.d > CAR / 2 + 1;
    if ((last && last.d < CAR + 4 + ahead && !leaving) || (inBox && inBox.d < CAR + 3)) return false; // no room beyond: never block the crossing
    if (N.type === 'free') return N.ins.length < 2 || merging(c, L, mv.out, N); // a split goes on; a merge takes turns
    if (N.type === 'booth') { // the East Gate: stopped on its line for its check (checkTime), then once its arm is up
      if (dist > 0.6 || c.v > 0.3) return false;
      c.checkFrom ??= t;
      if (t - c.checkFrom < checkTime(c) || (N.lift && N.lift !== c)) return false;
      N.lift = c;
      return N.arm >= 1;
    }
    if (mv.move !== 'straight' && t - (zebraUse.get(`${N.key}|${mv.out.axis}`) ?? -1e9) < 0.6) return false; // walkers on the zebra it turns across
    if (N.type === 'priority') { // under the median ramps: the avenue goes on; the side street waits for a gap in it
      // Never with a car from another lane let go into the same lane out (two one-way lanes turning right together
      // into one avenue lane overlapped at 220|0; exchange item 022, step 4).
      if (N.ins.some((O) => O !== L && O.edge.cars[0]?.cleared && O.edge.cars[0].choice?.out === mv.out)) return false;
      if (WIDE.has(L.kind)) return true;
      // Only the lanes it turns into matter, and only cars still coming: a queue standing there lets it in.
      return [...N.box].every((b) => b.edge.next.link.dir !== mv.out.dir) && N.ins.every((O) => O.dir !== mv.out.dir || O.axis === L.axis || O.edge.cars.every((f) => f.v < 1 || O.edge.len - f.d > 30));
    }
    if (N.type === 'yield') {
      if (c.stopped < 0.8 || N.holder || N.box.size) return false; // stop, look, one at a time
      // Of cars at their lines waiting for room in the same lane out, the one waiting longest goes first: else a lane
      // that always loses the race for the room as it opens starves (81|-429 on the v3 seed 7 fixture: 6 min).
      if (N.ins.some((O) => { const f = O === L ? null : O.edge.cars[0]; return f?.choice?.out === mv.out && f.stopped > c.stopped && O.edge.len - f.d - CAR / 2 - 0.3 - (O.hold ?? 0) < 1; })) return false;
      N.holder = c;
      return true;
    }
    // Never into a crossing a left turn from the other street is still clearing or committed to, nor onto a way that
    // a car from the same approach is committed to or has not yet pulled clear of; and where the left arrow runs
    // straight into the green (N.lead), straight on or right not while an oncoming car turns left across it (one
    // waiting at its wait point stands clear).
    if (N.type === 'signal') {
      for (const b of N.box) {
        if ((b.edge.from.axis !== L.axis && b.choice.move === 'left') || (b.edge.from.axis === L.axis && b.edge.from.dir === L.dir && b.d < (b.edge.clears?.get(mv.edge) ?? -1))) return false;
        if (N.lead && mv.move !== 'left' && b.edge.from.dir !== L.dir && b.choice.move === 'left' && !b.held) return false;
        // Nor while an oncoming car in it turns into the same lane out (a left and the other way's right into one lane:
        // 293|-80 on the v3 seed 7 fixture, its left committed in the amber).
        if (b.edge.from.axis === L.axis && b.edge.from.dir !== L.dir && b.choice.out === mv.out) return false;
      }
      for (const I of N.ins) {
        const f = I.edge.cars[0];
        if (f?.cleared && (I.axis !== L.axis ? f.choice.move === 'left' : I.dir === L.dir && f.choice.edge.clears?.has(mv.edge))) return false;
      }
    }
    // Onto the roundabout's island only when no car on it, nor one let go at another lane's line, holds a way that
    // still comes near this car's: cars still on it from the last phase, or from the opposite approach, drew through
    // each other (exchange item 024). One from its own lane on another way it follows (tick), a car's length on.
    if (N.type === 'round') {
      for (const b of N.box) if (b.edge.from === L ? b.d < CAR + 3 : b.d < (b.edge.clears.get(mv.edge) ?? -1)) return false;
      if (N.ins.some((I) => I !== L && I.edge.cars[0]?.cleared && I.edge.cars[0].choice.edge.clears.has(mv.edge))) return false;
    }
    if (mv.edge.cars.some((h) => h.held)) return false; // one car at a time waits in the crossing
    const left = goLeft(N, L.axis, mv.move, t), need = (mv.edge.len + Math.max(0, dist) + 2) / 7; // timed at a slow car's pace
    if (mv.move !== 'left' || phaseAt(N, t).phase.left) return left > need; // enough phase left to clear it
    // A permitted left gives way to oncoming cars. With them coming, the first car waiting pulls into the crossing
    // to its wait point and clears once they stop (with AMBER left they no longer commit), at the latest in the
    // all-red, as drivers do (ADR-0016); the other street waits for it.
    if (left <= 0) return false;
    if (!oncoming(N, L, left) && left + ALL_RED >= need) return true;
    if (mv.edge.wait === undefined) return false;
    c.held = true;
    return true;
  };
  // Whether oncoming cars still come through N against a left turn from L, with `left` s of its go left: a car at the
  // front of an oncoming lane committed to the crossing, or still coming within 30 m before AMBER, or one in the
  // crossing. Oncoming cars turning left themselves pass in front of it, as in the protected left phase.
  // Where an oncoming lane starts at a merge and is shorter than that (on the main street just past a sweep's merge,
  // 15 m) and has no car on it, the cars still on the ways into it (the merge's connectors and the lanes before them) count by their
  // distance to its end: they are coming too (they were the known overlap at 293, -80; exchange item 022).
  const feeding = (O, within) => {
    if (O.edge.cars.length || O.edge.len >= within || O.start?.type !== 'free') return false; // just past a merge (interchange.js) only
    for (const I of O.start.ins) for (const mv of I.moves ?? []) {
      if (mv.out !== O) continue;
      if (mv.edge.cars.some((c) => O.edge.len + mv.edge.len - c.d < within)) return true;
      if (I.edge.cars.some((c) => c.choice?.out === O && O.edge.len + mv.edge.len + I.edge.len - c.d < within)) return true;
    }
    return false;
  };
  const oncoming = (N, L, left) => {
    for (const O of N.ins) {
      if (O.axis !== L.axis || O.dir === L.dir) continue;
      const f = O.edge.cars[0];
      if (f && f.choice?.move !== 'left' && (f.cleared || (left > AMBER && O.edge.len - f.d < 30))) return true;
      if (left > AMBER && feeding(O, 30)) return true;
    }
    for (const b of N.box) if (b.edge.from.axis === L.axis && b.edge.from.dir !== L.dir && b.choice?.move !== 'left') return true;
    return false;
  };
  // A car waiting at its wait point in the crossing goes once no oncoming car comes and no walker is on the zebra it
  // turns across.
  const release = (c, t) => {
    const L = c.link, N = c.edge.node;
    if (!oncoming(N, L, goLeft(N, L.axis, 'left', t)) && t - (zebraUse.get(`${N.key}|${c.choice.out.axis}`) ?? -1e9) >= 0.6) c.held = false;
  };
  // Room-aware entry (exchange item 022, step 3), for a car pulling out of a bay at d on lane L, or one coming back in
  // from the haze at a source lane's start: the nearest car ahead at least `need` m on, and every car behind on the
  // lane, or coming onto it through its start, far enough back that it never brakes for it (safeGap).
  const entering = (L, d, need = CAR + 4) => {
    const E = L.edge;
    for (const f of E.cars) {
      if (f.d >= d ? f.d - d < need : d - f.d - CAR < safeGap(f.v)) return false;
    }
    for (const g of gliders) if (g.edge === E && Math.abs(g.d - d) < CAR + 2) return false; // one still sliding into a bay
    for (const I of L.start?.ins ?? []) for (const mv of I.moves ?? []) {
      if (mv.out !== L) continue;
      if (mv.edge.cars.some((f) => mv.edge.len - f.d + d - CAR < safeGap(f.v))) return false;
      if (I.edge.cars.some((f) => f.choice === mv && I.edge.len - f.d + mv.edge.len + d - CAR < safeGap(f.v))) return false;
    }
    return true;
  };
  const gliders = [], parking = [];
  // Trips: a parked car whose dwell is over pulls out once the lane has room for it; one done with its trip takes the
  // first free bay ahead on its lane (SEEK), slows into it, and leaves the lane's list once it is mostly out of the
  // lane (2.5 m short of its bay, already 2.3 m of the 2.75 m out), sliding the rest of the way on its own.
  const trips = (dt) => {
    for (const c of trippers) {
      if (c.state === 'parked' && t >= c.until && entering(c.spot.L, c.spot.d)) {
        const E = c.spot.L.edge, at = E.cars.findIndex((f) => f.d < c.spot.d);
        if (at < 0) E.cars.push(c);
        else E.cars.splice(at, 0, c);
        c.trips++;
        Object.assign(c, { state: 'out', v: 0, driven: 0, cleared: false, held: false, picked: false, placed: -1 });
        c.choice = choose(c.spot.L, c);
      } else if (c.state === 'driving' && c.driven >= tripLength(c) && c.link?.spots && !c.cleared) {
        const S = c.link.spots.find((S) => !S.car && S.d - c.d >= PULL && S.d - c.d <= SEEK && c.edge === S.L.edge);
        if (S) {
          S.car = c;
          Object.assign(c, { spot: S, state: 'in' });
        }
      }
    }
    for (const c of gliders) {
      c.v = Math.max(0, Math.min(c.v, 1.6 * (c.spot.d - c.d)));
      c.d = Math.min(c.spot.d, c.d + c.v * dt);
      if (c.spot.d - c.d < 0.05 || c.v < 0.05) Object.assign(c, { d: c.spot.d, v: 0, state: 'parked', until: t + dwellTime(c), placed: -1 });
    }
    for (let i = gliders.length - 1; i >= 0; i--) if (gliders[i].state === 'parked') gliders.splice(i, 1);
  };
  let t = 0;
  const moved = [], edges = [...links.map((L) => L.edge), ...links.flatMap((L) => (L.moves ?? []).map((mv) => mv.edge))];
  // Review only: schedule a distant through taxi in a clear approach
  // slot. From here service(), car following and the turn all run normally.
  function scheduleTaxi(L) {
    const r = L.request;
    if (!r?.demo || r.car || active >= 3) return;
    const d = Math.max(2.5, r.d - 18);
    if (!entering(L, d, r.d - d + CAR + 5)) return;
    const c = cars.find((v) => v.type === 'taxi' && !v.state && !v.ride && !v.cleared &&
      !v.held && v.edge.link && !v.link.pts && !v.link.out && v.d > 8 &&
      v.d < v.edge.len - 10 && v.at.distanceToSquared(EYE) > 200 ** 2);
    if (!c) return;
    c.edge.cars.splice(c.edge.cars.indexOf(c), 1);
    Object.assign(c, { link: L, edge: L.edge, d, v: 6, stopped: 0, placed: -1,
      picked: false, checkFrom: undefined, choice: choose(L, c) });
    L.edge.cars.push(c);
    L.edge.cars.sort((a, b) => b.d - a.d);
  }
  const params = new URLSearchParams(globalThis.location?.search);
  const demo = params.has('lifedemo');
  const tick = (dt) => {
    dt = Math.min(dt, 0.1); // a stalled tab must not jump cars through each other
    t += dt;
    for (const N of booths) { // the arms: up while a car let go has not cleared it, else down
      const c = N.lift, stub = N.outs[0].edge;
      if (c && c.edge !== N.ins[0].edge && !N.box.has(c) && !(c.edge === stub && c.d < CAR / 2 + 0.5)) N.lift = null;
      N.arm = Math.max(0, Math.min(1, N.arm + (N.lift ? 1 : -1) * (dt / LIFT)));
    }
    if (trippers.length) trips(dt);
    if (demo) for (const L of kerbLanes) if (L.request) scheduleTaxi(L);
    for (const E of edges) {
      if (!E.cars.length) continue; // most connectors are empty most of the time
      E.cars.forEach((c, i) => {
        let room;
        const lead = E.cars[i - 1];
        if (lead) room = lead.d - c.d - CAR - 2;
        else {
          const nextE = E.link ? c.choice?.edge : E.next, lastNext = nextE?.cars.at(-1);
          room = E.len - c.d + (nextE ? (lastNext ? lastNext.d - CAR - 2 : nextE.len) : Infinity);
          const far = E.link && nextE && !lastNext && nextE.node.type === 'free' ? nextE.next.cars.at(-1) : null; // a merge's way is a metre or two: see past it
          if (far) room = Math.min(room, E.len - c.d + nextE.len + far.d - CAR - 2);
          const L = E.link;
          if (L?.end && !c.cleared) {
            const dist = E.len - c.d - CAR / 2 - 0.3 - (L.hold ?? 0); // to where its nose meets the stop line (at a merge, its wait)
            if (L.end.booths && !c.picked && E.len - c.d < PICK) { // the booth lane with the shortest queue
              c.picked = true;
              c.choice = L.moves.reduce((b, mv) => (mv.out.edge.cars.length + mv.edge.cars.length < b.out.edge.cars.length + b.edge.cars.length ? mv : b));
            }
            const merge = L.end.type === 'free' && L.end.ins.length > 1; // at a merge it decides before it brakes for its line
            if (dist < (merge ? Math.max(4, c.v / 1.2 + 1) : 4) && mayGo(c, L, dist, t)) {
              c.cleared = true;
              if (L.end.type === 'booth') c.visits = (c.visits ?? 0) + 1;
            }
            else room = merge ? slot(c, L, L.end, dist, Math.min(room, Math.max(0, dist)), dt) : Math.min(room, Math.max(0, dist));
          }
        }
        if (E.node?.type === 'round') { // round the island behind a car from its own lane on another way, until it is off this one
          for (const b of E.node.box) if (b.edge !== E && b.edge.from === E.from && b.d > c.d && b.d < (b.edge.clears.get(E) ?? -1)) room = Math.min(room, b.d - c.d - CAR - 2);
        }
        if (c.held && !E.link) {
          release(c, t);
          if (c.held) room = Math.min(room, Math.max(0, E.wait - c.d));
        }
        if (lead && E.link?.hold && !c.cleared) room = Math.min(room, Math.max(0, E.len - c.d - CAR / 2 - 0.3 - E.link.hold)); // behind a car let go into a merge, it still waits its own turn
        if (E.link) room = giveWay(c, E, room);
        if (E.link && c.type === 'taxi' && (c.ride || E.link.request)) room = service(c, E, room);
        if (c.state === 'in') room = Math.min(room, Math.max(0, c.spot.d - c.d)); // slowing into its bay
        c.v = Math.min(c.speed, Math.max(0, room) * 1.2, c.v + 5 * dt); // ease into the gap; pick up speed gently
        c.stopped = c.v < 0.3 ? c.stopped + dt : 0;
        c.d += c.v * dt;
        if (c.state) {
          if (c.state === 'driving') c.driven += c.v * dt;
          else if (c.state === 'out' && c.d > c.spot.d + PULL) {
            c.state = 'driving';
            c.spot.car = null;
          } else if (c.state === 'in' && c.d >= c.spot.d - 2.5) parking.push(c);
        }
        if (c.d > E.len) moved.push(c);
      });
    }
    for (const c of parking) {
      c.edge.cars.splice(c.edge.cars.indexOf(c), 1);
      c.state = 'glide';
      gliders.push(c);
    }
    parking.length = 0;
    for (const c of moved) {
      if (c.state === 'out') { // out of its bay's lane before PULL m: out of the bay too
        c.state = 'driving';
        c.spot.car = null;
      }
      const E = c.edge, over = c.d - E.len;
      let next;
      if (E.link) {
        if (E.link.out === 'sink') { // gone into the haze: back in on another road
          const S = pick(rand, sources);
          if (!S || !entering(S, 0, CAR + 6)) {
            c.d = E.len;
            continue;
          }
          next = S.edge;
        } else next = c.choice.edge;
      } else next = E.next;
      E.cars.splice(E.cars.indexOf(c), 1);
      if (!E.link) { // out of the crossing
        E.node.box.delete(c);
        if (E.node.holder === c) E.node.holder = null;
      }
      next.cars.push(c);
      c.edge = next;
      c.d = E.link?.out === 'sink' ? 0 : over;
      if (next.link) {
        c.link = next.link;
        c.choice = choose(next.link, c);
        c.cleared = c.held = c.picked = false;
        c.checkFrom = undefined;
      } else next.node.box.add(c);
    }
    moved.length = 0;
    place();
  };
  place();
  parkedLod();
  onFrame(tick);
  onFrame(parkedLod);
  for (const mesh of meshes) mesh.frustumCulled = false; // cars move far from where the meshes were created
  const g = new THREE.Group();
  g.add(...meshes, signals(kit, roads, warp, onFrame, () => t), arms(kit, booths, onFrame));
  if (!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    if (params.get('doors') === '1') {
      const drawDoors = taxiDoors(g, kit);
      onFrame(() => drawDoors(cars, t));
    }
    indicator = new THREE.InstancedMesh(box(0.19, 0.12, 0.19, 0), kit.glow(palette.amber, 3), 3);
    indicator.count = 0;
    indicator.frustumCulled = false;
    g.add(indicator);
  }
  g.userData.clock = () => t; // the lights' time, for the pedestrian signals (walkLight)
  g.userData.trips = { cars: trippers, spots }; // for the tests (trips.test.mjs)
  g.userData.fleet = { cars, parked: parkedKit }; // for the tests (street_cars.test.mjs)
  return g;
}

// The East Gate's booth arms (exchange item 022, step 2; gateway.js draws the rest): for each booth lane a post on the
// lane's left kerb (its island or the median) with an arm across the lane, white with red bands, that lifts while a
// checked car goes (life.js tick: N.arm, 0 down to 1 up, a steady sweep of LIFT s) and lowers behind it, and a
// steady lamp on the post, red while the arm is down and green while it is up: the arm's position says it as well as
// the colour. Never flashing.
function arms(kit, booths, onFrame) {
  const g = new THREE.Group(), white = kit.steel(palette.armorWhite, 0.6), red = kit.steel(palette.deepRed, 0.7), post = kit.steel(palette.charcoal, 0.6);
  const stop = kit.glow(palette.crimson, 6), go = kit.glow(palette.signalGreen, 3), LONG = 3.2;
  const set = booths.map((N) => {
    const { arm: x, off, y } = N.booth, z = -(off - 1.75), b = new THREE.Group();
    b.userData.gate = 'arm';
    g.add(b);
    part(b, box(0.3, 1.1, 0.3, 0), post, x, y + 0.55, z);
    const pivot = new THREE.Group();
    pivot.position.set(x, y + 1.0, z);
    b.add(pivot);
    part(pivot, box(0.12, 0.12, LONG, 0), white, 0, 0, -LONG / 2 - 0.2); // across the lane, away from the kerb
    for (const k of [0.25, 0.6]) part(pivot, box(0.13, 0.13, 0.4, 0), red, 0, 0, -0.2 - LONG * k);
    const lamps = [stop, go].map((mat) => {
      const l = part(b, box(0.2, 0.2, 0.2, 0), mat, x + 0.2, y + 1.25, z);
      l.castShadow = false;
      return l;
    });
    return { N, pivot, lamps };
  });
  const draw = () => {
    for (const { N, pivot, lamps } of set) {
      pivot.rotation.x = (N.arm * Math.PI) / 2;
      lamps[0].visible = N.arm < 0.5;
      lamps[1].visible = N.arm >= 0.5;
    }
  };
  draw();
  onFrame(draw);
  return g;
}

// Parked cars: in the ring road's bays (streets.js block) and on the plazas (tiles.js plaza), drawn by the traffic's
// fleet, unlit. parked: [x, z, heading, y, colour] in the world (city.js); y defaults to the road's, colour to one of
// CAR_COLORS (drawn either way, so the draws are unchanged), painted and typed as the moving cars are.
function parkedList(parked) {
  const rand = rng(91), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  return parked.map((car) => {
    const c = pick(rand, CAR_COLORS), [x, z, heading, y = 0.65] = car, key = Math.round(x) * 31 + Math.round(z), drawn = car[4] ?? c, color = carPaint(drawn, key);
    const at = new THREE.Vector3(x, y, z);
    return { drawn, key, color, type: streetType(color, key), at, near: null, matrix: m.compose(at, q.setFromAxisAngle(up, heading), one).clone() };
  });
}

// The traffic lights of the lit crossings, drawn, sized by the street. Every approach gets a pole on its right-hand
// kerb just behind its zebra, with a head at 3 m facing the cars coming; main streets add a mast arm with one head
// over their lanes; the boulevard two on the arm (the one over the left-turn lane shows the protected left phase)
// and one on the median's nose for the left-turn lane; where main streets meet each other or the ring road, a left
// head over a main street's inner lane, or on the ring road's pole above its head. A protected left phase lights a
// green arrow, so its shape tells it from the square lamps of a permitted green. Every zebra at a lit crossing has a
// walk signal at each end, facing across the street at the people waiting on the other side. Heads are red on top,
// amber, green below, so position carries the meaning as well as colour; walk signals a red hand over a cold white
// walker. Nothing blinks.
// Crossings of local streets have no lights. Instanced: a lamp moves only when its state changes.
const HEAD = { y: 3.2, arm: 5.9 };
function signals(kit, roads, warp, onFrame, clock) {
  const heads = [], walks = [], posts = [], arms = [], shift = [0, 0];
  const at = (axis, off, along, y) => { // world position: `off` across (absolute), `along` the street
    const [x, z] = axis === 'x' ? [along, off] : [off, along];
    warp(x, z, shift);
    return [x + shift[0], y, z + shift[1]];
  };
  for (const N of roads.nodes) {
    if (['yield', 'free', 'priority'].includes(N.type)) continue;
    const groups = new Map();
    for (const I of N.ins) {
      const key = `${I.axis}${I.dir}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(I);
    }
    for (const ls of groups.values()) {
      const L = ls[0], { axis, c, dir, kind } = L, right = Math.sign(L.at - c), kerb = L.w / 2 - L.side, centre = axis === 'x' ? N.x : N.z;
      const wide = WIDE.has(kind), big = wide || kind === 'street', offs = ls.map((l) => l.off), inner = Math.min(...offs), outer = Math.max(...offs);
      const along = centre - dir * (L.zebra ? L.zebra + ZEBRA_W / 2 + 0.5 : L.reach); // just behind the zebra (the roundabout: by the stop line)
      const ground = (L.lift ? L.lift(along) : L.y) - 0.65;
      if (ground > 0.5) continue; // out on a highway ramp: no kerb to stand on
      const face = axis === 'z' ? (dir > 0 ? Math.PI : 0) : (-dir * Math.PI) / 2; // toward the cars coming
      const top = big ? HEAD.arm + 0.7 : HEAD.y + (N.lead ? 2.05 : 0.8), protectedLeft = N.phases.some((p) => p.left);
      posts.push([...at(axis, c + right * (kerb + 0.6), along, ground + top / 2), top]);
      heads.push({ p: at(axis, c + right * (kerb + 0.35), along, ground + HEAD.y), face, N, axis, move: 'straight' });
      if (N.lead && !big) heads.push({ p: at(axis, c + right * (kerb + 0.35), along, ground + HEAD.y + 1.25), face, N, axis, move: 'left' });
      if (big) {
        const span = kerb + 0.6 - (inner - 1.6); // from the pole out over the innermost lane
        arms.push({ p: at(axis, c + right * (kerb + 0.6 - span / 2), along, ground + top - 0.1), axis, span });
        const over = wide ? [[inner, protectedLeft ? 'left' : 'straight'], [(inner + outer) / 2 + 1.6, 'straight']] : N.lead ? [[inner, 'left'], [outer, 'straight']] : [[(inner + outer) / 2, 'straight']];
        for (const [o, move] of over) heads.push({ p: at(axis, c + right * o, along, ground + HEAD.arm), face, N, axis, move });
      }
      if (wide && L.zebra) { // on the median's nose, for the left-turn lane
        const nose = c + right * (inner - 1.625 - 0.85); // half a lane in from the inner lane's centre: the median's edge
        posts.push([...at(axis, nose, along, ground + 0.12 + (HEAD.y + 0.8) / 2), HEAD.y + 0.8]);
        heads.push({ p: at(axis, nose - right * 0.25, along, ground + HEAD.y + 0.12), face, N, axis, move: protectedLeft ? 'left' : 'straight' });
      }
      if (L.zebra && N.type === 'signal') { // walk signals at both ends of this approach's zebra, on the crossing's side of it
        const mid = centre - dir * (L.zebra - ZEBRA_W / 2 - 0.3);
        for (const end of [1, -1]) {
          const o = c + end * right * (kerb + 0.5), look = end * right; // looks toward -look across the street
          const toward = axis === 'z' ? (look > 0 ? -Math.PI / 2 : Math.PI / 2) : look > 0 ? Math.PI : 0;
          posts.push([...at(axis, o, mid, ground + 1.6), 3.2]);
          walks.push({ p: at(axis, o, mid, ground + 2.6), face: toward, N, cross: axis });
        }
      }
    }
  }
  const steel = kit.steel(palette.charcoal, 0.6), dark = kit.steel(palette.deepNavy, 0.3), n = heads.length, w = walks.length;
  const mesh = (geo, mat, count) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
    m.count = count;
    m.frustumCulled = false;
    return m;
  };
  const housing = mesh(box(0.4, 1.15, 0.34, 1), steel, n);
  const lenses = mesh(mergeGeometries([0.35, 0, -0.35].map((y) => box(0.26, 0.26, 0.04, 0).clone().translate(0, y, 0.18))), dark, n);
  const lamps = [[palette.crimson, 6], [palette.amber, 3], [palette.signalGreen, 3]].map(([c, k]) => mesh(box(0.27, 0.27, 0.2, 0), kit.glow(c, k), n)); // deep enough that its top shows from above
  const arrow = new THREE.Shape([[-0.12, 0], [-0.02, 0.09], [-0.02, 0.035], [0.12, 0.035], [0.12, -0.035], [-0.02, -0.035], [-0.02, -0.09]].map(([x, y]) => new THREE.Vector2(x, y)));
  lamps.push(mesh(new THREE.ExtrudeGeometry(arrow, { depth: 0.2, bevelEnabled: false }).translate(0, 0, -0.1), kit.glow(palette.signalGreen, 3), n)); // pointing to the drivers' left
  const walkBox = mesh(box(0.34, 0.66, 0.24, 1), steel, w);
  const walkLens = mesh(mergeGeometries([0.15, -0.15].map((y) => box(0.24, 0.24, 0.04, 0).clone().translate(0, y, 0.13))), dark, w);
  const walkLamps = [[palette.crimson, 5], [palette.coldWhite, 2]].map(([c, k]) => mesh(box(0.25, 0.25, 0.08, 0), kit.glow(c, k), w));
  const post = mesh(cyl(0.09, 0.12, 1, 8), steel, posts.length), arm = mesh(box(1, 0.16, 0.16, 0), steel, arms.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1), hidden = new THREE.Matrix4().makeScale(0, 0, 0), local = new THREE.Vector3();
  const put = (target, i, [x, y, z], face, dy = 0, dz = 0) => { // at [x, y, z] facing `face`, moved dy up and dz forward
    q.setFromAxisAngle(up, face);
    local.set(0, dy, dz).applyQuaternion(q);
    target.setMatrixAt(i, m.compose(p.set(x + local.x, y + local.y, z + local.z), q, one));
  };
  posts.forEach(([x, y, z, h], i) => post.setMatrixAt(i, m.compose(p.set(x, y, z), q.identity(), sc.set(1, h, 1))));
  arms.forEach((a, i) => {
    q.setFromAxisAngle(up, a.axis === 'x' ? Math.PI / 2 : 0); // the arm runs across the street
    arm.setMatrixAt(i, m.compose(p.set(...a.p), q, sc.set(a.span, 1, 1)));
  });
  for (const [list, body, lens, lit] of [[heads, housing, lenses, lamps], [walks, walkBox, walkLens, walkLamps]]) {
    list.forEach((h, i) => {
      put(body, i, h.p, h.face);
      put(lens, i, h.p, h.face);
      for (const l of lit) l.setMatrixAt(i, hidden);
      h.state = -1;
    });
  }
  const update = () => {
    const t = clock();
    let changed = false;
    const show = (h, i, s, lit, dy, dz) => {
      if (s === h.state) return;
      if (h.state >= 0) lit[h.state].setMatrixAt(i, hidden);
      put(lit[s], i, h.p, h.face, dy[s], dz);
      h.state = s;
      changed = true;
    };
    heads.forEach((h, i) => {
      const g = goLeft(h.N, h.axis, h.move, t);
      show(h, i, g <= 0 ? 0 : g < AMBER ? 1 : h.move === 'left' && phaseAt(h.N, t).phase.left ? 3 : 2, lamps, [0.35, 0, -0.35, -0.35], 0.24);
    });
    walks.forEach((h, i) => show(h, i, walkAt(h.N, h.cross, t) > 0 ? 1 : 0, walkLamps, [0.15, -0.15], 0.15));
    if (changed) for (const l of [...lamps, ...walkLamps]) l.instanceMatrix.needsUpdate = true;
  };
  update();
  onFrame(update);
  const g = new THREE.Group();
  g.add(post, arm, housing, lenses, ...lamps, walkBox, walkLens, ...walkLamps);
  return g;
}

// The pedestrian signal where streets meet at (x, z) (unwarped), for people crossing the street that runs along
// `axis`: seconds of walk left, or 0. At a lit crossing they walk while the other street's straight-on phase (or
// its walkers' phase) runs, and stop a second before it ends; at a crossing without lights they may always go
// (turning cars give way to them, traffic).
export function walkLight(x, z, axis, t) {
  return walkAt(registry.get(`${Math.round(x)}|${Math.round(z)}`), axis, t);
}
function walkAt(N, axis, t) {
  if (!N || N.type === 'yield' || N.type === 'priority') return 99;
  if (N.type === 'round') return 0;
  const { phase, into } = phaseAt(N, t);
  return phase.axis !== axis && !phase.left ? phase.green + AMBER - into - 1 : 0;
}

// Two trains on the railway viaduct (terrain.js railway), one per track, each shuttling between the terminus and
// the far end of the line out in the haze, slowing into the station and waiting there a moment.
// rail: { at(t, out) -> [x, y, z] on the deck centre line, side: [x, z] across it, angle, end, out, stop: metres from
// the end to the buffers }.
export function trains(kit, rail, onFrame) {
  const g = new THREE.Group(), trainsets = [], CAR = 20, CARS = 4, body = kit.windows(2, true); // four cars fit the shed
  const shell = kit.steel(palette.cream, 0.4), stripe = kit.glow(palette.neonCyan, 2);
  const dir = Math.sign(rail.out - rail.end), room = Math.abs(rail.out - rail.end) - CARS * CAR - rail.stop;
  for (const [off, phase] of [[1.85, 0], [-1.85, 0.5]]) {
    const cars = Array.from({ length: CARS }, () => {
      const car = new THREE.Group();
      part(car, box(CAR - 1, 2.6, 2.9, 1), shell, 0, 1.9, 0);
      part(car, box(CAR - 3, 1, 2.95, 0), body, 0, 2.1, 0);
      part(car, box(CAR - 1, 0.12, 2.98, 0), stripe, 0, 1, 0);
      g.add(car);
      return car;
    });
    trainsets.push({ cars, off, u: phase });
  }
  const point = [0, 0, 0];
  const place = () => {
    for (const { cars, off, u } of trainsets) {
      // Back and forth; the smoothstep slows it at both ends, and clamping holds it at the station a while.
      const there = Math.min(1, Math.max(0, (1 - Math.abs(2 * u - 1)) * 1.15 - 0.15));
      const head = rail.stop + room * there * there * (3 - 2 * there);
      cars.forEach((car, k) => {
        const [x, y, z] = rail.at(rail.end + dir * (head + k * CAR + CAR / 2), point);
        car.position.set(x + rail.side[0] * off, y + 0.6, z + rail.side[1] * off);
        car.rotation.y = -rail.angle;
      });
    }
  };
  const period = (2 * room) / 18; // seconds there and back
  onFrame((dt) => {
    for (const t of trainsets) t.u = (t.u + dt / period) % 1;
    place();
  });
  place();
  return g;
}

// Steam from the food stalls' pots (streets.js food): soft puffs that rise, drift, swell and fade, about one every
// half second a pot, out of step with each other. One point cloud for every stall; with reduced motion it holds still.
export function steam(food, warp, onFrame) {
  const vents = food.filter((f) => f.steam).map((f) => f.steam), PER = 10, shift = [0, 0];
  const pos = new Float32Array(vents.length * PER * 3), seed = new Float32Array(vents.length * PER);
  vents.forEach(([x, y, z], i) => {
    warp(x, z, shift);
    for (let k = 0; k < PER; k++) {
      pos.set([x + shift[0], y, z + shift[1]], (i * PER + k) * 3);
      seed[i * PER + k] = k / PER + fract(i * 0.618);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const time = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    uniforms: { time, tint: { value: new THREE.Color(palette.coldWhite) } }, transparent: true, depthWrite: false,
    vertexShader: `uniform float time; attribute float aSeed; varying float vAlpha;
      void main() {
        float life = fract(time * 0.2 + aSeed);
        vec3 p = position + vec3(sin(aSeed * 40.0 + time * 0.7) * 0.18 * life, life * 1.7, cos(aSeed * 23.0 + time * 0.6) * 0.18 * life);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (0.3 + life * 0.9) * 900.0 / -mv.z;
        vAlpha = smoothstep(0.0, 0.15, life) * (1.0 - life) * smoothstep(120.0, 40.0, -mv.z);
      }`,
    fragmentShader: `uniform vec3 tint; varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(tint, smoothstep(0.5, 0.1, d) * vAlpha * 0.2);
      }`,
  });
  const cloud = new THREE.Points(geo, mat);
  cloud.frustumCulled = false; // the puffs rise out of the cloud's bounds
  onFrame((dt) => { time.value += dt; });
  return cloud;
}
