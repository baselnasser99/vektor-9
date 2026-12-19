// People on the streets: ambient life generated in the browser, never simulated or stored (ADR-0002), but read
// from the snapshot: busier round markets, tall towers and the busiest crossing, thinner in industry, on the
// outskirts and in blacked-out sectors; more office workers near towers, more workers near industry.
//
// Where they go. Every sector is ringed by a 4 m raised sidewalk (streets.js); its four corners are the nodes of a
// walking network. Sidewalks join a sector's corners; zebra crossings join corners across a street, but only
// where the cars have lights (people wait for the walk phase, life.js walkLight) or the street is a pedestrian
// walk; boulevards are crossed in two halves with a stop in the middle. Round the tower the network follows the
// plaza outside the roundabout. Walkers pick a corner near home, take the shortest way there along sidewalks and
// crossings, stop a while (a phone, a look round, a look up at the towers), and go on; now and then one stops on
// the way, and now and then one takes a free bench or cafe seat for a while. The rest stand or sit at places that
// suit it: by entrances, at the kerb waiting for a ride, talking in small groups, on the walks' benches, eating
// at the food streets' tables and stalls (and the vendors cooking), on the plaza looking up at the tower. Walkers
// also stop at the stalls for food, eating at the counter, on its stools or standing beside them, or queue
// beside the counter and move up as it frees. Office workers near the corporate headquarters go in through its
// doors and come out again a while later, couriers through its delivery bay; guards, a receptionist and staff stay
// about its plaza and lobby.
//
// How many. The city is split by sector. Sectors near the camera are active (with a margin, so they switch on and
// off out of sight); each has a seeded list of people, and a prefix of it is live, so the same people are always
// in the same places and a lower budget simply drops the last. Everyone is drawn by figures.js: three levels of
// detail by distance, culled to the view, fading in and out by size beyond the crowd's distance.
import * as THREE from 'three';
import { streetBounds } from './street_bounds.js';
import { buildingDoors } from './doors.js';
import { css, ui } from './palette.js';
import { insideRing, rng } from './geometry.js';
import { crossing } from './city.js';
import { taxiStand, rampClear, walkLight, zebraUse } from './life.js';
import { blockCuts, landCuts, plan, sidewalkCrossings } from './interchange.js';
import { BLOCK, CARS, STREETS, TILE, WIDE } from './world.js';
import { ZEBRA_W, hasZebra, kerbOf, zebraAt } from './streets.js';
import { NAMES, TEXELS, ROLE, colour, figures } from './figures.js';
import { ENTRANCE, HQ, entranceRise, siteFrame } from './headquarters.js';

// Settings (the P panel): people per sector, the most alive at once, walking-speed spread, how often people stop
// and stand about, detail (0 simplest to 2 full) and the distance they are drawn to, in metres.
export const CROWD = { density: 1, max: 1200, speed: 1, idle: 1, detail: 2, distance: 450 };
const CAPACITY = 3000;
const PER_SECTOR = 55; // people in an ordinary sector at density 1
const PLAZA = 44; // radius of the walk round the tower's roundabout (its outer kerb is at about 39.6 m)
const ZEBRA = (l) => zebraAt(l) - kerbOf(l); // a crosswalk's centre line, along the street from street l's kerb (streets.js road)
const zebraKey = ({ x, z, axis }) => `${Math.round(x)}|${Math.round(z)}|${axis}`; // life.js zebraUse: turning cars give way while it is fresh

// Who they are. share: of the whole city before district bias. Modules (figures.js) by weight; extras by chance.
const ARCHETYPES = [
  { share: 0.5, speed: [1.22, 1.42], top: { jacket: 3, hoodie: 3, longcoat: 2, street: 0.6 },
    head: { hairShort: 4, hairLong: 3, cap: 2, hood: 1.4 }, extra: { messenger: 0.25, backpack: 0.07, mask: 0.08 },
    tops: ['clothCharcoal', 'clothGraphite', 'clothSlate', 'clothNavy', 'clothOlive', 'clothBrown', 'clothBlack', 'clothSand'],
    bottoms: ['clothBlack', 'clothCharcoal', 'clothGraphite', 'clothNavy', 'clothOlive', 'clothBrown'],
    accents: ['clothGraphite', 'clothSlate', 'clothBlack', 'clothSand', 'clothOxblood', 'clothTeal'],
    gear: ['clothBlack', 'clothCharcoal', 'clothBrown', 'clothOlive'], glows: ['coldCyan'], glow: 0 },
  { share: 0.2, speed: [1.32, 1.5], top: { corpcoat: 4, suit: 3, longcoat: 2 }, head: { hairShort: 5, hairLong: 3 },
    extra: { earpiece: 0.5, messenger: 0.08 }, tops: ['clothBlack', 'clothCharcoal', 'clothNavy', 'clothBone', 'clothGraphite'],
    bottoms: ['clothBlack', 'clothCharcoal', 'clothNavy'], accents: ['clothBlack', 'clothSlate', 'clothBone', 'clothOxblood'],
    gear: ['clothBlack', 'gearSteel'], glows: ['coldCyan', 'glare', 'agedAmber'], glow: 0.5 },
  { share: 0.15, speed: [1.62, 1.9], fast: true, top: { workwear: 3, jacket: 2, hoodie: 1 }, head: { helmet: 3, hardhat: 2, cap: 1.5 },
    extra: { backpack: 0.6, mask: 0.08 }, tops: ['workOrange', 'clothOlive', 'clothGraphite', 'clothSlate', 'workYellow', 'clothNavy'],
    bottoms: ['clothCharcoal', 'clothOlive', 'clothGraphite', 'clothNavy'], accents: ['workYellow', 'workOrange', 'clothBlack'],
    gear: ['clothBlack', 'gearSteel', 'workOrange', 'clothCharcoal'], glows: ['agedAmber', 'coreScarlet'], glow: 0.6 },
  { share: 0.1, speed: [1.08, 1.3], top: { street: 3, hoodie: 3, longcoat: 1.5, jacket: 1 }, head: { hood: 5, hairShort: 1, hairLong: 1, cap: 1 },
    extra: { mask: 0.45, visor: 0.08, cyberarm: 0.1, messenger: 0.2 },
    tops: ['clothBlack', 'clothCharcoal', 'clothBrown', 'clothOlive', 'clothRust', 'clothGraphite'],
    bottoms: ['clothBlack', 'clothCharcoal', 'clothBrown', 'clothOlive'], accents: ['clothOxblood', 'clothTeal', 'clothRust', 'clothSand'],
    gear: ['clothBlack', 'clothBrown', 'gearSteel'], glows: ['coreScarlet', 'coldCyan'], glow: 0.8 },
  // The rare ones: a security patrol, and the visibly augmented.
  { share: 0.025, speed: [1.0, 1.15], patrol: true, top: { armor: 1 }, head: { patrolHelmet: 1 }, extra: {},
    tops: ['clothBlack', 'clothNavy'], bottoms: ['clothBlack', 'clothNavy'], accents: ['clothBlack'], gear: ['gunmetal', 'gearSteel'],
    glows: ['coreScarlet', 'coldCyan'], glow: 0.9 },
  { share: 0.025, speed: [1.2, 1.4], top: { corpcoat: 2, street: 2, longcoat: 1 }, head: { hairShort: 2, hairLong: 2, hood: 1 },
    extra: { cyberarm: 0.8, visor: 0.45, earpiece: 0.3 }, tops: ['clothBlack', 'clothCharcoal', 'clothBone', 'clothTeal', 'clothOxblood'],
    bottoms: ['clothBlack', 'clothCharcoal'], accents: ['clothTeal', 'clothOxblood', 'clothBone'], gear: ['gearSteel', 'gunmetal'],
    glows: ['coldCyan', 'coreScarlet'], glow: 1 },
];
const SKINS = ['skinLight', 'skinFair', 'skinTan', 'skinBrown', 'skinDeep'];
const HAIR = { hairBlack: 5, hairBrown: 4, hairAsh: 1, hairBleach: 0.6, hairRed: 0.4 };

const pick = (rand, list) => list[Math.floor(rand() * list.length)];
const groupBy = (list, key) => [...list.reduce((m, x) => m.set(key(x), [...(m.get(key(x)) ?? []), x]), new Map()).values()];
// Whether a kerb stop's light gives enough walk time left to reach the next stop (life.js walkLight), or, at a
// ramp's crossing, whether no car is on it (life.js rampClear).
const canCross = ({ light, need, ramp }, t) => (ramp ? rampClear(ramp, t) : walkLight(light.x, light.z, light.axis, t) > need);
function weighted(rand, table) {
  const keys = Object.keys(table), total = keys.reduce((s, k) => s + table[k], 0);
  let r = rand() * total;
  for (const k of keys) if ((r -= table[k]) < 0) return k;
  return keys[0];
}

// One person's look, from their own seed and their district's archetype weights.
const BLACK = 'clothObsidian', GREY = 'clothGunmetal', BLUE = 'clothSteelBlue';
const RED = 'clothCrimson', SILVER = 'clothTitanium';
const WARDROBE = [
  { tops: [GREY, BLACK, GREY, BLUE, RED], panels: [BLUE, RED, GREY, BLUE], lights: ['cyberCyan', 'neonRed', 'badgeAmber', 'mutedViolet'] },
  { tops: [BLACK, GREY, BLACK, BLUE], panels: [BLUE, SILVER, GREY], lights: ['iceWhite', 'cyberCyan'] },
  { tops: [GREY, BLUE, GREY, RED], panels: [BLUE, GREY, RED], lights: ['badgeAmber', 'iceWhite'] },
  { tops: [BLACK, RED, BLACK, BLUE], panels: [RED, GREY, SILVER], lights: ['mutedViolet', 'iceWhite'] },
  { tops: [BLACK, GREY], panels: [BLUE], lights: ['neonRed'] },
];
const TROUSERS = [BLACK, GREY, BLACK], HARDWARE = [GREY, BLUE, GREY];

function dress(rand, weights, avatars) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total, a = 0;
  while ((r -= weights[a]) > 0 && a < weights.length - 1) a++;
  const kind = ARCHETYPES[a], mods = ['body', weighted(rand, kind.top), weighted(rand, kind.head)];
  for (const [name, chance] of Object.entries(kind.extra)) if (rand() < chance) mods.push(name);
  if (mods.includes('mask') && mods.includes('visor')) mods.splice(mods.indexOf('visor'), 1);
  if (!kind.patrol) {
    if (a === 0 && rand() < 0.35) mods[2] = pick(rand, ['hood', 'cap']);
    if (!mods.includes('backpack') && !mods.includes('messenger') && rand() < 0.26) {
      mods.push(rand() < 0.45 ? 'backpack' : 'messenger');
    }
  }
  // Reuse the same three picks and the original nonpatrol roll. Changing
  // cloth must never reseed the next person or change a route.
  const roll = kind.patrol ? 1 : rand();
  // A wardrobe is independent of the job that drives visits and routing.
  const role = a === 4 ? ROLE.security : a === 2 ? ROLE.industrial :
    a === 5 || (a === 1 && roll < 0.24) ? ROLE.wealthy : a === 1 ? ROLE.corporate : ROLE.civilian;
  const kit = WARDROBE[role];
  const tops = avatars ? kit.tops : roll < 0.32
    ? ['clothTeal', 'clothRust', 'clothOxblood', 'clothBone', 'clothSand'] : kind.tops;
  const fabric = pick(rand, tops);
  const top = colour(fabric), bottom = colour(pick(rand, avatars ? TROUSERS : kind.bottoms));
  const panel = pick(rand, avatars ? kit.panels : kind.accents);
  const accent = colour(avatars && panel === fabric ? (fabric === GREY ? BLUE : GREY) : panel);
  const skin = colour(pick(rand, SKINS)), hair = colour(weighted(rand, HAIR));
  const gear = colour(pick(rand, avatars ? HARDWARE : kind.gear));
  const glow = colour(pick(rand, avatars ? kit.lights : kind.glows));
  const [lo, hi] = kind.speed, spread = CROWD.speed;
  return {
    role, mods: mods.map((m) => NAMES.indexOf(m)), kind: a, patrol: !!kind.patrol, fast: !!kind.fast,
    A: top + bottom * 64, B: accent + skin * 64, C: hair + gear * 64 + glow * 4096, glow: kind.glow * (0.6 + 0.4 * rand()),
    height: 0.88 + rand() * 0.23,
    build: 0.81 + rand() * 0.39, seed: rand(),
    speed: (lo + hi) / 2 + (rand() - 0.5) * (hi - lo) * spread * 1.65,
  };
}

// The walking network: corner nodes X + Z * G (X = 2 * sector column + 0 west / 1 east, Z the same for rows), the
// sidewalk and crossing links between them, shortest routes between every pair, and ground heights.
export function network(layout) {
  const { n, pos, lines } = layout, S = n / BLOCK, G = 2 * S, N = G * G, h = S / 2, hub = lines[h].c;
  const e0 = [], e1 = []; // each sector's kerb lines, the same along both axes
  for (let b = 0; b < S; b++) {
    e0[b] = pos(b * BLOCK) - TILE / 2 - lines[b].side; // each street's own sidewalk (STREETS side)
    e1[b] = pos(b * BLOCK + BLOCK - 1) + TILE / 2 + lines[b + 1].side;
  }
  const at = (X, i) => (X & 1 ? e1[X >> 1] - i : e0[X >> 1] + i); // a corner's coordinate, `i` in from the kerb
  const node = (id, i) => [at(id % G, i), at(Math.floor(id / G), i)];
  // The four corners at the tower's plaza are inside the roundabout: gone, bridged by the plaza walk below.
  const removed = new Set();
  for (const X of [2 * h - 1, 2 * h]) for (const Z of [2 * h - 1, 2 * h]) removed.add(X + Z * G);
  // Corner X + Z * G is a corner of block (X, Z): on closed land (ADR-0021) there is no sidewalk to stand on.
  for (let id = 0; id < N; id++) if (!layout.openBlock(id % G, Math.floor(id / G))) removed.add(id);
  const adj = Array.from({ length: N }, () => []);
  const link = (a, b, kind, path) => {
    if (!removed.has(a) && !removed.has(b)) adj[a].push({ to: b, kind, path });
  };
  // A sidewalk along `axis` from sector corner to sector corner, on the side of main street M, crosses its
  // sector's mid street (layout.mids) on the zebra in line with it: waiting at the kerb for the walkers' light where
  // the mid street carries cars and the crossing has lights (walkLight; at crossings without lights cars give way),
  // straight over an alley, a market lane, a stub (city.js layout.stub) or the headquarters' campus; and over the low end of any ramp that crosses
  // the sidewalk (the interchange), once no car is on it, the cars short of it then giving way. Points as in cross below.
  const decks = layout.expressway ? plan(layout).decks : [];
  const ramps = decks.filter((d) => !d.landing?.closed).flatMap((deck) => sidewalkCrossings(layout, deck.pts));
  // Where a ramp's foot closes the sidewalk (a sweep's fill, interchange.js sweepProfile), nobody walks that
  // sidewalk from corner to corner: walkers take the far side. shortcut: drops the whole corner-to-corner edge (both
  // blocks either side of the mid street); split it at the mid street if walkers should keep the far block.
  const shut = decks.filter((d) => d.landing?.closed).flatMap((deck) => sidewalkCrossings(layout, deck.pts));
  const closed = (axis, a, c) => {
    const [f, g] = [node(a, 2.4), node(c, 2.4)], lateral = axis === 'x' ? f[1] : f[0], [u0, u1] = axis === 'x' ? [f[0], g[0]] : [f[1], g[1]];
    return shut.some((w) => w.axis === axis && Math.abs(lateral - w.c) <= 3 && Math.min(w.u0, w.u1) > Math.min(u0, u1) && Math.max(w.u0, w.u1) < Math.max(u0, u1));
  };
  const side = (axis, b, M, from, to) => (p) => {
    const m = layout.mids[b], [f, g] = [node(from.id, p.lane), node(to.id, p.lane)], [u0, u1] = axis === 'x' ? [f[0], g[0]] : [f[1], g[1]];
    const d = Math.sign(u1 - u0), lateral = axis === 'x' ? f[1] : f[0], pt = (u, wait, tag) => (axis === 'x' ? [u, lateral, wait, tag] : [lateral, u, wait, tag]);
    const cars = CARS.has(layout.kindAt(m, axis === 'x' ? 'z' : 'x', M.c)) && !layout.stub(m, axis === 'x' ? 'z' : 'x', M.c), near = m.c - d * (kerbOf(m) + 0.45), far = m.c + d * (kerbOf(m) + 0.45);
    const light = cars && (axis === 'x' ? { x: m.c, z: M.c, axis: 'z' } : { x: M.c, z: m.c, axis: 'x' });
    const pts = [pt(near, light && { light, need: Math.abs(far - near) / p.speed + 1.5 }), pt(far, null, light && zebraKey(light))];
    for (const w of ramps) {
      if (w.axis !== axis || Math.abs(lateral - w.c) > 3 || w.u0 < Math.min(u0, u1) || w.u1 > Math.max(u0, u1)) continue;
      pts.push(pt(d > 0 ? w.u0 : w.u1, { ramp: w.key }), pt(d > 0 ? w.u1 : w.u0, null, w.key));
    }
    const along = axis === 'x' ? 0 : 1;
    return pts.sort((q, r) => (q[along] - r[along]) * d);
  };
  for (let K = 0; K < G; K++) for (let b = 0; b < S; b++) {
    const M = lines[(K >> 1) + (K & 1)];
    for (const [axis, a, c] of [['x', 2 * b + K * G, 2 * b + 1 + K * G], ['z', K + 2 * b * G, K + (2 * b + 1) * G]]) {
      if (closed(axis, a, c)) continue;
      link(a, c, 'side', side(axis, b, M, { id: a }, { id: c }));
      link(c, a, 'side', side(axis, b, M, { id: c }, { id: a }));
    }
  }
  // A crossing walking along `axis` from kerb `from` to kerb `to`, at `v` on the other axis (plus the person's own
  // place across the zebra). Points are [x, z, wait]: wait holds the light and the time needed to the next stop.
  const cross = (axis, from, to, v, light, median) => (p) => {
    const d = Math.sign(to - from), j = v + p.jit, pt = (u, w, tag) => (axis === 'x' ? [u, j, w, tag] : [j, u, w, tag]);
    const stop = (a, b) => light && { light, need: Math.abs(b - a) / p.speed + 1.5 }, on = light && zebraKey(light);
    const out = [pt(from - d * p.lane, null), pt(from - d * (0.45 + p.back), stop(from, median ?? to))];
    if (median !== null) out.push(pt(median - d * 0.8, stop(median, to), on));
    out.push(pt(to + d * 0.45, null, on), pt(to + d * p.lane, null));
    return out;
  };
  for (let L = 1; L < S; L++) for (let K = 0; K < G; K++) {
    const M = (K >> 1) + (K & 1); // the street across the end of this sidewalk
    if (L === h && M === h) continue; // the roundabout: no crossings
    for (const axis of ['x', 'z']) {
      const street = axis === 'x' ? lines[L].kind.z : lines[L].kind.x; // a walk crossing it gets lights too (walkLight)
      const a = axis === 'x' ? 2 * L - 1 + K * G : K + (2 * L - 1) * G, b = axis === 'x' ? a + 1 : a + G;
      const v = K & 1 ? e1[K >> 1] - ZEBRA(lines[M]) : e0[K >> 1] + ZEBRA(lines[M]);
      const light = street !== 'walk' && (axis === 'x' ? { x: lines[L].c, z: lines[M].c, axis: 'z' } : { x: lines[M].c, z: lines[L].c, axis: 'x' });
      const median = street === 'boulevard' ? lines[L].c : null;
      if (CARS.has(street) && !hasZebra(layout, axis === 'x' ? 'z' : 'x', lines[L], lines[M], K & 1 ? -1 : 1)) continue; // no zebra on this arm: walkers go round
      link(a, b, 'cross', cross(axis, e1[L - 1], e0[L], v, light, median));
      link(b, a, 'cross', cross(axis, e0[L], e1[L - 1], v, light, median));
    }
  }
  // Round the tower: from a plaza sector's sidewalk along x, out along the plaza's arc, to its sidewalk along z.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const Xh = sx > 0 ? 2 * h : 2 * h - 1, Zh = sz > 0 ? 2 * h : 2 * h - 1, a = Xh + sx + Zh * G, b = Xh + (Zh + sz) * G;
    const arc = (forward) => (p) => {
      const r0 = Math.abs(at(Zh, p.lane) - hub), c0 = Math.abs(at(Xh, p.lane) - hub);
      const t0 = Math.asin(r0 / PLAZA), t1 = Math.acos(c0 / PLAZA), pts = [];
      for (let k = 0; k <= 6; k++) {
        const t = t0 + ((t1 - t0) * k) / 6;
        pts.push([hub + sx * PLAZA * Math.cos(t), hub + sz * PLAZA * Math.sin(t), null]);
      }
      return forward ? pts : pts.reverse();
    };
    if (removed.has(a) || removed.has(b)) continue;
    adj[a].push({ to: b, kind: 'plaza', path: arc(true) });
    adj[b].push({ to: a, kind: 'plaza', path: arc(false) });
  }
  // On a partly open city, corners cut off from the largest connected set (no zebra to them, say) are left out too.
  if (layout.extent) {
    const seen = new Set(), sets = [];
    for (let a = 0; a < N; a++) {
      if (removed.has(a) || seen.has(a)) continue;
      const set = [a];
      seen.add(a);
      for (let i = 0; i < set.length; i++) for (const e of adj[set[i]]) if (!seen.has(e.to)) seen.add(e.to), set.push(e.to);
      sets.push(set);
    }
    const keep = new Set(sets.sort((p, q) => q.length - p.length)[0] ?? []);
    for (let a = 0; a < N; a++) if (!keep.has(a)) {
      removed.add(a);
      adj[a] = [];
    }
  }
  // Shortest routes (Floyd-Warshall over a few hundred nodes, once): next[a * N + b] is the first hop.
  const mid = { lane: 2.4, jit: 0, back: 0, speed: 1.3 }, dist = new Float32Array(N * N).fill(Infinity), next = new Int32Array(N * N).fill(-1);
  for (let a = 0; a < N; a++) {
    dist[a * N + a] = 0;
    next[a * N + a] = a;
    for (const e of adj[a]) {
      let len = 0, prev = node(a, mid.lane);
      for (const q of [...e.path(mid), node(e.to, mid.lane)]) {
        len += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
        prev = q;
      }
      e.len = len;
      dist[a * N + e.to] = len;
      next[a * N + e.to] = e.to;
    }
  }
  for (let k = 0; k < N; k++) for (let a = 0; a < N; a++) {
    const ak = dist[a * N + k];
    if (ak === Infinity) continue;
    for (let b = 0; b < N; b++) {
      const via = ak + dist[k * N + b];
      if (via < dist[a * N + b]) {
        dist[a * N + b] = via;
        next[a * N + b] = next[a * N + k];
      }
    }
  }
  // Self-check: every corner left can reach every other (a gap would strand walkers on one side).
  const nodes = [...Array(N).keys()].filter((id) => !removed.has(id));
  console.assert(nodes.every((a) => nodes.every((b) => dist[a * N + b] < Infinity)), 'people: the walking network is not connected');
  // Ground under a point: raised paving (sidewalks, plaza, walks) 0.18 m, roadway 0 (and a landed loop's crossing), a boulevard median 0.28 m.
  // ground runs for every walker every frame, so it and roadway use plain loops: no closures or arrays per call (040c).
  const corridors = layout.cross;
  const roadway = (v) => { // every corridor: streets, mid streets, alleys
    for (let i = 0; i < corridors.length; i++) if (Math.abs(v - corridors[i].c) < kerbOf(corridors[i])) return corridors[i];
    return undefined;
  };
  const cuts = layout.expressway ? landCuts(layout).map((c) => c.crossing) : []; // a landed loop's lane across the sidewalk, at road height
  const ground = (x, z) => {
    if (Math.hypot(x - hub, z - hub) < PLAZA - 3) return 0; // the ring road
    const lx = roadway(x), lz = roadway(z);
    if (!lx && !lz) {
      for (let i = 0; i < cuts.length; i++) if (insideRing(cuts[i], x, z)) return 0;
      return 0.18;
    }
    if (lx && lz) return 0;
    const l = lx ?? lz, axis = lx ? 'z' : 'x', along = lx ? z : x, off = lx ? x - lx.c : z - lz.c, kind = layout.kindAt(l, axis, along);
    if (kind === 'walk' || kind === 'none' || layout.stub(l, axis, along)) return 0.18; // paved: a walk, a market lane, the headquarters' campus, a stub
    if (!WIDE.has(kind) || !(Math.abs(off) < STREETS[kind].median / 2)) return 0;
    for (let i = 0; i < corridors.length; i++) if (Math.abs(along - corridors[i].c) < zebraAt(corridors[i]) + ZEBRA_W / 2 + 0.3) return 0; // the median stops short of each zebra
    return 0.28;
  };
  return { S, G, N, h, hub, e0, e1, at, node, removed, adj, dist, next, ground };
}

// Districts: per sector, how busy it is and who is about, from the tiles that never move.
function districts(snap, layout, net) {
  const { n, inMarket } = layout, { tiles } = snap, { S, h } = net, busy = crossing(snap).corners;
  return Array.from({ length: S * S }, (_, k) => {
    const bx = k % S, by = Math.floor(k / S);
    let houses = 0, floors = 0, tall = 0, market = 0, industry = 0, lit = 0;
    for (let r = by * BLOCK; r < (by + 1) * BLOCK; r++) for (let c = bx * BLOCK; c < (bx + 1) * BLOCK; c++) {
      const t = tiles[r * n + c];
      if (t.on !== false) lit++;
      if (t.k === 'house') {
        houses++;
        floors += t.f;
        if (t.f >= 16) tall++;
      }
      if (t.k === 'market') market++;
      if (['works', 'plant', 'rail', 'build'].includes(t.k)) industry++;
    }
    const area = BLOCK * BLOCK, ind = industry / area, light = lit / area;
    const isBusy = busy.some((i) => Math.floor((i % n) / BLOCK) === bx && Math.floor(Math.floor(i / n) / BLOCK) === by);
    const plaza = (bx === h || bx === h - 1) && (by === h || by === h - 1), edge = bx === 0 || by === 0 || bx === S - 1 || by === S - 1;
    const commerce = Math.min(1, market * 0.1 + tall * 0.02 + (isBusy ? 0.5 : 0) + (plaza ? 0.35 : 0));
    const avg = houses ? floors / houses : 0;
    let dens = (0.45 + commerce + 0.2 * Math.min(1, avg / 12) - 0.8 * ind) * (edge ? 0.5 : 1) * (0.3 + 0.7 * light);
    dens = Math.min(1.7, Math.max(0.1, dens));
    const corp = 0.5 + Math.min(2.5, tall * 0.15 + commerce);
    const under = (inMarket(bx * BLOCK, by * BLOCK) ? 2 : 1) * (light < 0.75 ? 1.6 : 1) * (edge ? 1.3 : 1);
    const weights = ARCHETYPES.map((a, i) => a.share * [1, corp, 1 + 5 * ind, under, 1, 1][i]);
    return { bx, by, dens, weights, plaza };
  });
}

// Places in sector k where people stand or sit, each { members: [{ x, z, heading, sit }], acts, corp }.
function places(k, snap, layout, net, info, seats, food, lamps) {
  const { n, pos, lines } = layout, { tiles } = snap, { S, e0, e1, hub } = net, { bx, by } = info;
  const rand = rng(snap.seed * 977 + k * 131 + 3), list = [];
  const sides = [
    { along: 'x', kerb: e0[by], in: 1, kind: lines[by].kind.x, tile: (j) => by * BLOCK * n + bx * BLOCK + j, at: (j) => pos(bx * BLOCK + j) },
    { along: 'x', kerb: e1[by], in: -1, kind: lines[by + 1].kind.x, tile: (j) => (by * BLOCK + 7) * n + bx * BLOCK + j, at: (j) => pos(bx * BLOCK + j) },
    { along: 'z', kerb: e0[bx], in: 1, kind: lines[bx].kind.z, tile: (j) => (by * BLOCK + j) * n + bx * BLOCK, at: (j) => pos(by * BLOCK + j) },
    { along: 'z', kerb: e1[bx], in: -1, kind: lines[bx + 1].kind.z, tile: (j) => (by * BLOCK + j) * n + bx * BLOCK + 7, at: (j) => pos(by * BLOCK + j) },
  ];
  const place = (sd, a, inset) => (sd.along === 'x' ? [a, sd.kerb + sd.in * inset] : [sd.kerb + sd.in * inset, a]);
  const outward = (sd) => (sd.along === 'x' ? (sd.in > 0 ? Math.PI : 0) : sd.in > 0 ? -Math.PI / 2 : Math.PI / 2);
  const cuts = layout.expressway ? blockCuts(layout).paving : [];
  const add = (members, acts, corp = false) => {
    const count = members.length;
    members = members.filter((m) => Math.hypot(m.x - hub, m.z - hub) > PLAZA - 2 && !cuts.some((P) => insideRing(P, m.x, m.z))); // never on the roundabout, nor in a landed ramp's cut (its lane, its fill) or a sweep's closed sidewalk
    if (acts[0] === 'talk' && members.length !== count) return;
    if (members.length) list.push({ members, acts, corp });
  };
  const ring = (cx, cz, count, r) => { // a small group facing its middle
    const turn = rand() * Math.PI * 2;
    r *= 1.24;
    return Array.from({ length: count }, (_, i) => {
      const a = turn + (i * Math.PI * 2) / count + (rand() - 0.5) * 0.2;
      const rr = r * (0.9 + rand() * 0.2);
      const x = cx + Math.sin(a) * rr, z = cz + Math.cos(a) * rr;
      return { x, z, heading: Math.atan2(cx - x, cz - z) };
    });
  };
  const busyTiles = new Set(crossing(snap).corners);
  for (const sd of sides) {
    for (let j = 0; j < BLOCK; j++) { // by entrances: shops and markets most, towers' doors now and then
      const i = sd.tile(j), t = tiles[i], shop = t.k === 'market' || busyTiles.has(i);
      if (!(t.k === 'house' || t.k === 'market') || rand() > (shop ? 0.5 : 0.14)) continue;
      const [x, z] = place(sd, sd.at(j) + (rand() - 0.5) * 6, 3.3), face = outward(sd) + (rand() - 0.5) * 1.4;
      const two = rand() < (shop ? 0.6 : 0.25), members = [{ x, z, heading: face }];
      if (two) { // a pair talking, half turned to each other
        const gap = 0.93;
        const [dx, dz] = sd.along === 'x' ? [gap, 0] : [0, gap];
        members[0].heading = Math.atan2(dx, dz) + (rand() - 0.5) * 0.6;
        members.push({ x: x + dx, z: z + dz, heading: Math.atan2(-dx, -dz) + (rand() - 0.5) * 0.6 });
      }
      // The narrow ring sidewalk has no spare entrance strip.
      if (sd.kind === 'ring') continue;
      add(members, two ? ['talk'] : ['device', 'stand', 'look', 'up'], t.k === 'house' && t.f >= 16);
    }
    if ((sd.kind === 'street' || sd.kind === 'boulevard') && rand() < 0.55) { // waiting at the kerb for a ride
      let a = sd.at(3) + 7 + (rand() - 0.5) * 20;
      const byLamp = (v) => {
        const [x, z] = place(sd, v, 0.95);
        return lamps.some(([lx, lz]) => Math.hypot(lx - x, lz - z) < 2.5);
      };
      while (byLamp(a)) a += 3;
      const count = 1 + Math.floor(rand() * 3);
      add(Array.from({ length: count }, (_, m) => {
        const [x, z] = place(sd, a + m * 0.95 + (rand() - 0.5) * 0.3, 0.95 + rand() * 0.5);
        return { x, z, heading: outward(sd) + (rand() - 0.5) * 0.5 };
      }), ['device', 'look', 'stand', 'look']);
    }
  }
  for (let g = Math.round(info.dens * 1.5 + rand()); g > 0; g--) { // small groups on the sidewalks
    const sd = pick(rand, sides), [x, z] = place(sd, sd.at(1 + Math.floor(rand() * 6)) + (rand() - 0.5) * 8, 2.5);
    const members = ring(x, z, 2 + Math.floor(rand() * 3), 0.6);
    if (sd.kind !== 'ring') add(members, ['talk']);
  }
  // The pedestrian walks this sector owns (east and north of it): groups in the middle, people on the benches.
  for (const [L, axis] of [[bx + 1, 'z'], [by + 1, 'x']]) {
    if (L >= S || lines[L].kind[axis] !== 'walk') continue;
    const [lo, hi] = axis === 'z' ? [e0[by], e1[by]] : [e0[bx], e1[bx]];
    for (let g = 1 + Math.floor(rand() * 2); g > 0; g--) {
      const v = lo + 14 + rand() * (hi - lo - 28), [x, z] = axis === 'z' ? [lines[L].c, v] : [v, lines[L].c];
      add(ring(x, z, 2 + Math.floor(rand() * 3), 0.65), ['talk']);
    }
    const here = (st) => st.along === axis && st.L === L && st.v >= lo && st.v <= hi;
    const sat = (st) => ({ x: st.x, z: st.z, heading: st.heading, sit: true, seat: st });
    // Benches: some taken by one or two people from the start (walkers take the free places later).
    for (const pair of groupBy(seats.filter((st) => here(st) && st.bench !== undefined), (st) => st.bench)) {
      if (rand() > 0.6) continue;
      const both = rand() < 0.35, one = pair[rand() < 0.5 ? 0 : 1];
      add((both ? pair : [one]).map(sat), both ? ['talk', 'talk', 'device', 'look', 'rest'] : ['device', 'device', 'look', 'rest', 'doze']);
    }
    // Cafe tables: most have someone eating, often a few, talking between mouthfuls.
    for (const table of groupBy(seats.filter((st) => here(st) && st.table), (st) => st.table.join())) {
      if (rand() > 0.75) continue;
      add(table.slice(0, 1 + Math.floor(rand() * table.length)).map(sat), ['eat', 'eat', 'talk', 'talk', 'device', 'look']);
    }
    // Stalls: a vendor cooking behind the counter; a customer or two eating at it, standing or on the stools.
    for (const f of food) {
      const v = axis === 'z' ? f.z : f.x;
      if (f.kind !== 'stall' || f.along !== axis || f.line !== lines[L].c || v < lo || v > hi) continue;
      const [x, z] = f.place?.(f.x - Math.sin(f.heading) * 0.6, f.z - Math.cos(f.heading) * 0.6) ?? [f.x - Math.sin(f.heading) * 0.6, f.z - Math.cos(f.heading) * 0.6];
      add([{ x, z, heading: f.heading + (f.turn ?? 0) }], ['work', 'work', 'work', 'talk']);
      const guests = seats.filter((st) => st.stall === f && st.rank === 1 && rand() < 0.4); // the rest are left for walkers
      if (guests.length) add(guests.map((st) => ({ ...sat(st), sit: !st.stand })), ['eat', 'eat', 'device', 'talk']);
    }
  }
  if (info.plaza) { // the tower's plaza: a group or two, and people looking up at the tower
    const sx = bx >= net.h ? 1 : -1, sz = by >= net.h ? 1 : -1, P = (u, v) => [hub + sx * u, hub + sz * v];
    add(ring(...P(34, 34), 3 + Math.floor(rand() * 3), 0.75), ['talk']);
    for (const [u, v] of [[42, 22], [22, 42], [30, 44]]) {
      const [x, z] = P(u + (rand() - 0.5) * 2, v + (rand() - 0.5) * 2);
      add([{ x, z, heading: Math.atan2(hub - x, hub - z) }], ['up', 'up', 'device', 'look']);
    }
  }
  return list;
}

// The headquarters' doors, as places walkers go to: through the plaza and the gateway (fx, fz) to the door itself
// (x, z), where they fade into the lobby, from the sidewalk in front (lane) and that sidewalk's nearest corner (node).
// The delivery bay is one more, for couriers only.
function doorsOf(hq, hqAt, net) {
  const { S, G, e0, e1 } = net, bx = hq.sector % S, by = Math.floor(hq.sector / S);
  const fx = Math.round(Math.sin(hq.heading)), fz = Math.round(Math.cos(hq.heading)), { delivery: bay } = ENTRANCE;
  return [...ENTRANCE.doors.map((u) => [u, ENTRANCE.DOOR_IN, ENTRANCE.DOOR_OUT, false]), [bay.u, bay.in, bay.out, true]].map(([u, w0, w1, courier]) => {
    const [x, z] = hqAt(u, w0), [ox, oz] = hqAt(u, w1), [sx, sz] = hqAt(u, HQ.half[1] + 2);
    const near = (v, b) => (v - e0[b] < e1[b] - v ? 0 : 1);
    const X = fx ? 2 * bx + (fx > 0 ? 1 : 0) : 2 * bx + near(sx, bx), Z = fz ? 2 * by + (fz > 0 ? 1 : 0) : 2 * by + near(sz, by);
    return { door: true, courier, x, z, fx: ox, fz: oz, node: X + Z * G, lane: (lane) => hqAt(u, HQ.half[1] + lane), taken: null };
  });
}

// Who the headquarters keeps about, all out first among its sector's people (site frame: u across, w out to the
// street). On the ground, for each tower: guards beside its security gates and in its gateway, a receptionist,
// staff in its lobby; a pair talking on the plaza, a guard by the booth at the alley's mouth, someone on a bench now
// and then. Up the towers, on their own floors (y): staff and a guard on each landing terrace, a technician at the
// back of a hangar, a deck officer on each of the security tower's aprons. On the skybridge: office workers and a patrol crossing (bridge, below), a guard at each end. Nobody stands on the
// approaches between the gates, the pads or the walkers' lanes.
function hqPlaces(hq, hqAt, rand) {
  const one = (u, w, turn, acts, only, extra = {}) => {
    const [x, z] = hqAt(u, w);
    return { members: [{ x, z, heading: hq.heading + turn, ...extra }], acts, only, first: true };
  };
  const pair = (u, w, y) => {
    const [ax, az] = hqAt(u - 0.4, w), [bx, bz] = hqAt(u + 0.4, w);
    return { members: [{ x: ax, z: az, heading: hq.heading + Math.PI / 2, y }, { x: bx, z: bz, heading: hq.heading - Math.PI / 2, y }],
      acts: ['talk'], only: 1, first: true };
  };
  const guard = ['look', 'look', 'stand'], staff = ['device', 'talk', 'look'], out = [];
  const terrace = HQ.terrace.y + 0.22, bay = HQ.hangar.y + 0.18;
  for (const s of [-1, 1]) {
    const tc = s * HQ.TOWER[0];
    // Up on the entrance terrace: a guard beyond each end of the gates, one in the gateway; staff in the lobby.
    out.push(one(tc - 6.4, ENTRANCE.GATES + 0.6, 0, guard, 4), one(tc + 6.4, ENTRANCE.GATES + 0.6, 0, guard, 4), one(tc + s * 6.8, 8.0, -s * 0.3, guard, 4));
    out.push(one(tc, -1.5, 0, staff, 1), pair(tc - 3.5, -2.8));
    out.push(one(tc + 5.6, 11.6, 0.4, ['device', 'look'], 1, { y: terrace }), one(tc - 6.2, 11.8, -0.3, guard, 4, { y: terrace }));
    out.push(one(s * (HQ.hangar.face - HQ.hangar.depth + 1), HQ.hangar.w[0], s > 0 ? Math.PI / 2 : -Math.PI / 2, ['look', 'device'], 2, { y: bay }));
  }
  // On the security tower's long aprons (H3, H4): a deck officer beside each pad, well clear of the car's box.
  for (const w of HQ.hangar.w) out.push(one(HQ.hangar.face + 1.5, w + 4.5, Math.PI / 2, ['look', 'device', 'stand'], 4, { y: bay }));
  // On the forecourt: a pair talking between the left terrace and the drop-off, a guard by the booth at the gap's
  // mouth and one at the drop-off; someone on a bench at the side now and then, looking across the approach.
  out.push(pair(-16.5, 21.5), one(2.0, 12.6, 0, guard, 4), one(-9.5, 20.6, 0.3, guard, 4));
  if (rand() < 0.6) {
    const s = rand() < 0.5 ? -1 : 1;
    out.push(one(s * 37.4, 22, s > 0 ? -Math.PI / 2 : Math.PI / 2, ['device', 'look', 'rest'], 1, { sit: true }));
  }
  for (let k = 0; k < 14; k++) out.push({ members: [{ x: hq.x, z: hq.z, heading: 0, bridge: true }], acts: ['look', 'device'], only: k === 13 ? 4 : 1, first: true });
  // A guard just inside each end of the skybridge, by the wall, clear of the walkers' lanes, looking across it.
  const deck = HQ.bridge.y + 0.22, end = HQ.GAP + 1.6;
  out.push(one(-end, HQ.bridge.w[1] - 1, Math.PI / 2, guard, 4, { y: deck }), one(end, HQ.bridge.w[0] + 1, -Math.PI / 2, guard, 4, { y: deck }));
  return out;
}

// A small group standing on the HQ's court (tiles.js dressCourt: c.count people, 2 to 5, round (c.x, c.z)), facing its
// middle, loosely spaced (a wider ring for more people, each a little in or out), within 0.8 m of the spot, up on the
// court's paving (COURT_FLOOR, or y where the group says: a park's, parks.js). Nobody walks across the court: it is
// not on the walking network.
const COURT_FLOOR = 0.38; // the site tile at 0.18 (city.js), its slabs' top 0.2 above that (tiles.js court)
function courtGroup({ x, z, count, y = COURT_FLOOR }, rand) {
  const turn = rand() * Math.PI * 2, members = Array.from({ length: count }, (_, i) => {
    const a = turn + (i * Math.PI * 2) / count + (rand() - 0.5) * 0.5, rr = 0.35 + count * 0.07 + (rand() - 0.5) * 0.16;
    const mx = x + Math.sin(a) * rr, mz = z + Math.cos(a) * rr;
    return { x: mx, z: mz, heading: Math.atan2(x - mx, z - mz), y };
  });
  return { members, acts: ['talk', 'talk', 'device', 'look'], first: true };
}

// Visitors (ADR-0012, amendment 2026-11-28): groups standing about at the food-truck lots and night markets
// (tiles.js emptyLot g.userData.visitors), who come whoever lives near, so they are not counted against a sector's
// residents. VISIT: the most people at them in one sector and in the whole city, at density 1. Groups are taken a lot
// at a time in turn (every lot's first group, then every lot's second, then third), sectors in order, so the caps
// thin every lot alike. [{ sector, tile, x, z, count }] in city order -> the groups that come out; none with crowd off.
// PARK_VISIT: the same for the groups on park squares and by ponds (parks.js), capped apart so they never crowd out the lots.
export const VISIT = { sector: 45, city: 180 }, PARK_VISIT = { sector: 20, city: 60 };
export function visitorPlan(groups, crowd = null, caps = VISIT) {
  if (crowd === 'off') return [];
  const lots = new Map(), people = new Map(), out = [];
  for (const g of groups) {
    const key = `${g.sector}|${g.tile}`;
    if (!lots.has(key)) lots.set(key, []);
    lots.get(key).push(g);
  }
  const order = [...lots.values()].sort((a, b) => a[0].sector - b[0].sector || a[0].tile - b[0].tile);
  let city = 0;
  for (let k = 0; k < Math.max(0, ...order.map((l) => l.length)); k++) {
    for (const lot of order) {
      const g = lot[k], had = g && (people.get(g.sector) ?? 0);
      if (!g || had + g.count > caps.sector || city + g.count > caps.city) continue;
      people.set(g.sector, had + g.count);
      city += g.count;
      out.push(g);
    }
  }
  return out;
}

// Every seat people can take: both places on each bench and every cafe stool (streets.js). Each knows the way it
// faces, where to stand before sitting (in front of a bench, behind a stool), the walk it is on and which side, the
// sidewalk point across from it (lane: a walker's own distance in from the kerb), and the nearest corner of that
// sidewalk (node). walkUp: reachable straight from that sidewalk without passing its own table. taken: who sits there.
function seatsOf(benches, food, layout, net) {
  const { lines } = layout, { S, G, e0, e1 } = net;
  const facing = (axis, sign) => (axis === 'z' ? (sign > 0 ? Math.PI / 2 : -Math.PI / 2) : sign > 0 ? 0 : Math.PI);
  const seat = (x, z, heading, step, along, extra) => {
    const across = along === 'z' ? x : z, v = along === 'z' ? z : x, lv = extra.via ? extra.via[along === 'z' ? 1 : 0] : v;
    const L = lines.reduce((best, l, i) => (Math.abs(across - l.c) < Math.abs(across - lines[best].c) ? i : best), 0);
    const sign = Math.sign(across - lines[L].c) || 1, kerb = lines[L].c + sign * kerbOf(lines[L]);
    let r = 0;
    while (r < S - 1 && lv > e1[r]) r++;
    const corner = 2 * (sign > 0 ? L : L - 1) + (sign > 0 ? 0 : 1), alongNode = 2 * r + (lv - e0[r] < e1[r] - lv ? 0 : 1);
    const fx = x + Math.sin(heading) * step, fz = z + Math.cos(heading) * step;
    return { x, z, heading, fx, fz, along, L, v, sign, node: along === 'z' ? corner + alongNode * G : alongNode + corner * G,
      lane: (lane) => (along === 'z' ? [kerb + sign * lane, lv] : [lv, kerb + sign * lane]), taken: null, walkUp: true, ...extra };
  };
  const out = benches.flatMap(([x, z, axis, sign], bench) => [-0.45, 0.45].map((d) => {
    const at = [axis === 'z' ? x : x + d, axis === 'z' ? z + d : z]; // then where the settled bench puts it (city.js settleProps)
    return seat(...(benches[bench].place?.(...at) ?? at), facing(axis, sign) + (benches[bench].turn ?? 0), 0.5, axis, { bench });
  }));
  for (const f of food) if (f.kind === 'stool') {
    const st = seat(f.x, f.z, f.heading, -0.55, f.along, { table: f.table });
    const off = (u, w) => Math.abs(f.along === 'z' ? u - f.line : w - f.line); // distance from the walk's middle
    st.walkUp = off(st.fx, st.fz) > off(...f.table); // the stand-behind point is on the sidewalk's side of the table
    out.push(st);
  }
  // Each stall: two stools at the counter and a place to stand either side of them (rank 1), and a short queue
  // beside the counter each way (ranks 2 and 3, facing it), all reached round the stall's end (via) from the
  // sidewalk behind it. f.seats: the stall's own, for moving up the queue.
  for (const f of food) if (f.kind === 'stall') {
    // In the stall's frame, then where its settled model puts that (city.js settleProps).
    const dx = Math.sin(f.heading), dz = Math.cos(f.heading), put = f.place ?? ((x, z) => [x, z]), at = (u, w) => put(f.x + dz * u + dx * w, f.z - dx * u + dz * w);
    const [cx, cz] = at(0, 0.6);
    f.seats = [[-1.05, 1.35, 1], [-0.55, 0.95, 1], [0.55, 0.95, 1], [1.05, 1.35, 1], [-1.75, 1.55, 2], [1.75, 1.55, 2],
      [-2.35, 1.8, 3], [2.35, 1.8, 3]].map(([u, w, rank]) => {
      const [x, z] = at(u, w), sits = rank === 1 && Math.abs(u) < 1, heading = rank > 1 ? Math.atan2(cx - x, cz - z) : f.heading + Math.PI + (f.turn ?? 0);
      return seat(x, z, heading, sits ? -0.5 : 0, f.along, { stall: f, stand: !sits, rank, via: at(Math.sign(u) * 2.2, 1.45) });
    });
    out.push(...f.seats);
  }
  return out;
}

export function people({ snap, layout, warp, benches, lamps, food, hq, standing = [], visitors = [], kiosks = [], clock, camera, controls, onFrame, still, observe }) {
  const params = new URLSearchParams(globalThis.location?.search);
  const bounds = streetBounds(snap, layout, food, kiosks);
  const avatars = params.get('fig') === 'a';
  const demo = !still && params.has('lifedemo') && controls?.target;
  const net = network(layout), info = districts(snap, layout, net), { S, G, N, adj, dist, next } = net;
  // The headquarters (headquarters.js), if there is one: its frame (u across its front, w out from it), its paved
  // plaza and gateway, the people it keeps there, its three doors and its delivery bay.
  const { at: hqAt, local: hqLocal } = hq ? siteFrame(hq) : {};
  const ground = !hq ? net.ground : (x, z) => { // the forecourt's paving covers the whole site; the entrances stand higher
    const [u, w] = hqLocal(x, z);
    return Math.abs(u) > HQ.half[0] || Math.abs(w) > HQ.half[1] ? net.ground(x, z) : 0.18 + ENTRANCE.FLOOR + entranceRise(u, w);
  };
  const doors = hq ? doorsOf(hq, hqAt, net) : [];
  const fig = figures(CAPACITY), arr = fig.data.image.data;
  const panels = !still ? buildingDoors(fig.group) : null;
  if (panels && hq) for (const d of doors) {
    if (d.courier) continue;
    // The security door projects 0.275 m from the lobby glass at w=2.
    const offset = ENTRANCE.DOOR_IN - 2.275;
    d.panel = { yaw: hq.heading, width: 2.6, height: 7, floor: ground(d.x, d.z),
      threshold: [d.x - offset * Math.sin(hq.heading), d.z - offset * Math.cos(hq.heading)] };
  }
  const sectors = info.map((d, k) => ({ ...d, k, active: false, live: [], slots: null,
    rect: [net.e0[d.bx] - 25, net.e1[d.bx] + 25, net.e0[d.by] - 25, net.e1[d.by] + 25], guests: [] }));
  const visits = [...visitorPlan(visitors.filter((v) => !v.park), params.get('crowd')), ...visitorPlan(visitors.filter((v) => v.park), params.get('crowd'), PARK_VISIT)];
  for (const s of sectors) s.visits = visits.filter((v) => v.sector === s.k).map((v, i) => { // each group's people, seeded by its lot
    const rand = rng(snap.seed * 6151 + v.tile * 31 + i);
    return { spot: courtGroup(v, rand), seed: Math.floor(rand() * 1e9), n: v.count };
  });
  const live = [], free = Array.from({ length: CAPACITY }, (_, i) => CAPACITY - 1 - i);
  const seats = seatsOf(benches, food, layout, net);
  let time = 0, frame = 0;

  // Test the footprint too: the middle of a ride group can be on the
  // sidewalk while its last member stands in a mid street or junction.
  const paved = (x, z) => net.ground(x, z) === 0.18 &&
    net.ground(x - 0.35, z) === 0.18 && net.ground(x + 0.35, z) === 0.18 &&
    net.ground(x, z - 0.35) === 0.18 && net.ground(x, z + 0.35) === 0.18;
  // Keep the landing and the first few metres of the approach open.
  function landing(x, z) {
    for (const l of layout.cross) {
      if (!l.side || Math.abs(x - l.c) > kerbOf(l) + 7) continue;
      for (const m of layout.cross) {
        if (m.side && (!l.mid || !m.mid) && Math.abs(z - m.c) <= kerbOf(m) + 7) return true;
      }
    }
    return false;
  }
  // Interleave walkers and places so any prefix is a fair mix.
  const slotsOf = (s) => {
    if (s.slots) return s.slots;
    const open = ({ x, z }) => layout.openTile(layout.tileAt(x), layout.tileAt(z)); // no one stands on closed land (ADR-0021)
    const rand = rng(snap.seed * 7919 + s.k * 104729 + 17), spots = places(s.k, snap, layout, net, s, seats, food, lamps).filter((sp) => sp.members.every(open));
    for (let i = spots.length - 1; i >= 0; i--) {
      const spot = spots[i];
      if (spot.members.some((m) => !m.seat && landing(m.x, m.z))) {
        spots.splice(i, 1);
        continue;
      }
      if (spot.acts[0] === 'talk') {
        if (!spot.members.every(({ x, z }) => paved(x, z))) spots.splice(i, 1);
        continue;
      }
      spot.members = spot.members.filter(({ x, z }) => paved(x, z));
      if (!spot.members.length) spots.splice(i, 1);
    }
    for (let i = spots.length - 1; i > 0; i--) { // shuffled, so a prefix is spread out
      const j = Math.floor(rand() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    if (hq && s.k === hq.sector) spots.unshift(...hqPlaces(hq, hqAt, rand)); // always among the first out
    for (const c of standing) if (c.sector === s.k) spots.unshift(courtGroup(c, rand)); // the HQ's court: always out too
    const most = Math.round(s.dens * PER_SECTOR * 2.5), share = Math.min(0.75, 0.3 * CROWD.idle);
    s.slots = [];
    for (let count = 0, si = 0; count < most;) {
      const spot = si < spots.length && (spots[si].first || rand() < share) ? spots[si++] : null;
      s.slots.push({ spot, seed: Math.floor(rand() * 1e9), n: spot ? spot.members.length : 1 });
      count += spot ? spot.members.length : 1;
    }
    return s.slots;
  };

  // Shoulder centre plus the widest sleeve, scaled as in figures.js.
  const halfWidth = (p) => (0.215 + 0.064) * 1.24 * p.look.build;
  function conversation(spot) {
    if (!spot || spot.members.length < 2 || !spot.acts.includes('talk') || spot.members.some((m) => m.seat)) return null;
    const n = spot.members.length;
    let x = 0, z = 0, radius = 0;
    for (const m of spot.members) {
      x += m.x / n;
      z += m.z / n;
    }
    for (const m of spot.members) radius = Math.max(radius, Math.hypot(m.x - x, m.z - z));
    return { x, z, radius };
  }
  const spawn = (s, slot) => {
    const circle = conversation(slot.spot);
    if (circle && free.length < slot.n) return [];
    const rand = rng(slot.seed), only = slot.spot?.only;
    const weights = only !== undefined ? s.weights.map((w, i) => (i === only ? 1 : 0)) : slot.spot?.corp ? s.weights.map((w, i) => (i === 1 ? w * 3 : w)) : s.weights;
    const made = (slot.spot ? slot.spot.members : [null]).map((m) => {
      if (!free.length || m?.seat?.taken) return null; // out of room, or a walker sat there first
      if (!m && !homeCorners(s).length) return null; // a sector with no open sidewalk (ADR-0021)
      const look = dress(rand, weights, avatars);
      // No extra route RNG draws. The existing independent style seed picks a build.
      look.woman = avatars && look.seed < 0.5;
      const top = NAMES[look.mods[1]];
      const tails = top === 'longcoat' || top === 'corpcoat' || top === 'street';
      // Keep the gait fraction in the low part of the existing seed texel.
      look.variant = look.seed + (avatars ? (tails ? 2 : 1) : 0);
      if (avatars) {
        // Integer flags and fractional brightness share the existing glow channel.
        const bag = look.mods.includes(NAMES.indexOf('messenger'));
        const lit = look.role !== ROLE.civilian || (look.seed * 29) % 1 < 0.58;
        look.glow = look.role + (bag ? 8 : 0) + (lit ? 0.38 + look.glow * 0.26 : 0);
      }
      if (look.woman) look.height = 0.85 + (look.height - 0.88) * 0.94;
      const p = { id: free.pop(), look, home: s, rand, ux: 0, uz: 0, y: 0.18, heading: 0, phase: rand() * 6.28, walk: 0, v: 0,
        dev: 0, talk: 0, sit: 0, yaw: 0, pitch: 0, fwd: 0, recline: 0, cross: 0, tap: 0, pose: [0, 0, 0, 0], eat: 0, work: 0, lean: (rand() - 0.5) * 0.04, lat: 0, latV: 0, dirx: 0, dirz: 1,
        fade: still || frame === 1 ? 1 : 0, fadeTo: 1, mode: 'idle', act: 'stand', timer: 0, actTimer: 0, yawT: 0, pitchT: 0, talkT: 0,
        pts: [], k: 0, tail: -1, goal: -1, lane: 1.9 + rand() * 1.1, jit: (rand() - 0.5) * 2.4, back: rand() * 1.8,
        speed: look.speed, place: slot.spot, dist: 0, acc: 0,
        // Keep a common layout for walkers, groups and seat users in the frame loops.
        dx: 0, dz: 0, limit: Infinity, radius: 0, blocked: 0, retry: 0,
        bucket: null, key: 0, bypass: null, bx: 0, bz: 0, passX: 0, passZ: 0, pass: 0,
        rx: 0, rz: 0, gx: NaN, gz: NaN, gy: 0, x: 0, z: 0,
        trip: null, ride: null, hail: 0, end: null, transfer: null, exitFace: null, lastStep: null,
        static: false, inCircle: false, showX: 0, showZ: 0, shoulder: 0, laneEdge: null, dying: false, approach: false, bridge: false, entering: false, settled: false,
        floor: undefined, start: null, wait: null, seat: null, partner: null, resume: false, groupSize: 1 };
      p.radius = halfWidth(p);
      p.retry = 1.5 * ((p.id * 37) % 100) / 100; // stagger the grid queries
      if (m) {
        Object.assign(p, { ux: m.x, uz: m.z, heading: m.heading, mode: m.sit ? 'sit' : 'idle', sit: m.sit ? 1 : 0, static: true });
        if (m.y !== undefined) p.floor = m.y; // up the headquarters' towers
        if (m.bridge) startBridge(p, true);
        if (m.seat) {
          p.seat = m.seat;
          m.seat.taken = p;
        }
      } else startWalk(p, true, s.live.at(-1)?.[0]);
      if (!p.bridge) {
        if (!slot.trip && !circle && p.static && !p.seat && p.floor === undefined && !occupied(p)) {
          const spot = { x: p.ux, z: p.uz };
          bounds.place(spot, p.radius + 0.055, (x, z) => paved(x, z) && !occupied(p, x, z));
          p.showX = spot.x - p.ux;
          p.showZ = spot.z - p.uz;
        }
        if (!circle && occupied(p)) {
          if (p.seat?.taken === p) p.seat.taken = null;
          free.push(p.id);
          return null;
        }
        if (!circle) {
          index(p, p.ux, p.uz);
          bounds.reserve(p, p.ux, p.uz);
        }
      }
      p.y = p.floor ?? ground(p.ux, p.uz);
      if (!circle) live.push(p);
      return p;
    }).filter(Boolean);
    if (circle) {
      // Reserve the whole conversation, including its empty centre, or none.
      const leader = made[0];
      leader.groupSize = made.length;
      leader.radius = circle.radius + Math.max(...made.map(halfWidth));
      // Keep the route reservation at the original coordinates. Taxi dispatch
      // and route choice use this grid. Translate all rendered members equally.
      const x = circle.x, z = circle.z;
      if (occupied(leader, x, z) || !bounds.place(circle, leader.radius + 0.055, (u, v) => paved(u, v) && !occupied(leader, u, v))) {
        for (const p of made) free.push(p.id);
        return [];
      }
      for (const p of made) {
        p.inCircle = true;
        p.showX = circle.x - x;
        p.showZ = circle.z - z;
      }
      live.push(...made);
      index(leader, x, z);
      bounds.reserve(leader, x, z);
    }
    if (made.length > 1 && made[0].mode === 'sit') made.forEach((p, i) => (p.partner = made[(i + 1) % made.length])); // a bench or table shared
    for (const p of made) if (p.static) {
      setAct(p, pick(p.rand, slot.spot.acts));
      p.actTimer = p.rand() * 10; // out of step with the rest of the group
      [p.fwd, p.recline, p.cross, p.tap] = p.pose; // already settled when they come into view
    }
    return made;
  };
  const retire = (p) => {
    if (p.trip) {
      p.transfer = null;
      p.hail = 0;
      cancelRide(p);
      p.trip = null;
      p.mode = 'idle';
      p.static = true;
    }
    p.fadeTo = 0;
    p.dying = true;
    bounds.release(p);
    unindex(p);
    if (p.seat?.taken === p) p.seat.taken = null;
  };

  // A walker starts somewhere on its home sector's sidewalks, heading to a corner nearby: from one of its corners
  // with a sidewalk.
  const homeCorners = ({ bx, by }) => [0, 1].flatMap((cx) => [0, 1].map((cz) => 2 * bx + cx + (2 * by + cz) * G)).filter((id) => adj[id].some((e) => e.kind !== 'cross'));
  function startWalk(p, fresh, neighbour) {
    const rand = p.rand;
    if (fresh) {
      // Two neighbours can share the first stretch, then choose independent routes.
      const pair = neighbour?.start?.frame === frame && Math.abs(neighbour.lane - 2.45) > 0.3 && rand() < 0.24;
      const corners = homeCorners(p.home);
      let a = pair ? neighbour.start.a : pick(rand, corners);
      let e = pair ? neighbour.start.e : pick(rand, adj[a].filter((x) => x.kind !== 'cross'));
      if (!pair) {
        // Distribute the first legs over the sector's open sidewalks. Random
        // ties keep opposing directions and the order of arrival varied.
        const load = p.home.departures ??= new Map();
        for (const corner of corners) for (const edge of adj[corner]) {
          if (edge.kind !== 'side' || (load.get(edge) ?? 0) >= (load.get(e) ?? 0)) continue;
          a = corner;
          e = edge;
        }
        load.set(e, (load.get(e) ?? 0) + 1);
      }
      if (pair) {
        p.lane = neighbour.lane < 2.45 ? 3.0 : 1.9;
        p.speed = neighbour.speed;
      }
      const [x0, z0] = net.node(a, p.lane), [x1, z1] = e.path(p)[0] ?? net.node(e.to, p.lane);
      let best = Infinity, fraction;
      for (let tries = 0; ; tries++) {
        const f = pair ? neighbour.start.f : rand();
        p.ux = x0 + (x1 - x0) * f;
        p.uz = z0 + (z1 - z0) * f;
        if (pair) break;
        if (!occupied(p)) {
          const score = nearby(p.ux, p.uz, 5) + (landing(p.ux, p.uz) ? 3 : 0);
          if (score < best) {
            best = score;
            fraction = f;
          }
        }
        if (!best || tries === 7) {
          if (fraction !== undefined) {
            p.ux = x0 + (x1 - x0) * fraction;
            p.uz = z0 + (z1 - z0) * fraction;
            if (e.kind === 'side' && fraction < 0.65) p.start = { a, e, f: fraction, frame };
          }
          break;
        }
      }
      p.pts = [...e.path(p), [...net.node(e.to, p.lane), null]];
      p.k = 0;
      p.tail = e.to;
      p.heading = Math.atan2(x1 - x0, z1 - z0);
      p.v = p.speed;
    } else {
      p.pts = [];
      p.k = 0;
    }
    chooseGoal(p);
    go(p);
    extend(p);
    if (!p.pts.length) p.pts.push([p.ux, p.uz, null]); // already at its goal's corner: arrive there at once
  }
  const go = (p) => {
    p.mode = 'walk';
    p.act = 'walk';
  };
  function chooseGoal(p) {
    const { bx, by } = p.home, rand = p.rand, near = [];
    for (let X = 2 * bx - 1; X <= 2 * bx + 2; X++) for (let Z = 2 * by - 1; Z <= 2 * by + 2; Z++) {
      const id = X + Z * G;
      if (X >= 0 && Z >= 0 && X < G && Z < G && id !== p.tail && dist[p.tail * N + id] < Infinity) near.push(id);
    }
    p.goal = near.length ? pick(rand, near) : p.tail;
    // Office workers near the headquarters often go in (doors are never full).
    const byHq = hq && Math.abs((hq.sector % S) - bx) <= 1 && Math.abs(Math.floor(hq.sector / S) - by) <= 1;
    if (byHq && (p.look.kind === 1 ? rand() < 0.35 : p.look.kind === 2 && rand() < 0.3)) { // couriers: the bay
      p.seat = pick(rand, doors.filter((d) => d.courier === (p.look.kind === 2)));
      p.goal = p.seat.node;
      return;
    }
    // Now and then a free bench, cafe seat or place at a stall near home instead: walk to the corner of its
    // sidewalk, then over to it. Stalls draw people more, and they join a queue at its back.
    if (rand() < 0.1 * CROWD.idle) {
      const back = (st) => !st.stall || st.rank === Math.min(...st.stall.seats.filter((x) => !x.taken).map((x) => x.rank));
      let free = seats.filter((st) => !st.taken && st.walkUp && near.includes(st.node) && back(st));
      if (rand() < 0.5 && free.some((st) => st.stall)) free = free.filter((st) => st.stall);
      if (free.length) {
        p.seat = pick(rand, free);
        p.seat.taken = p;
        p.goal = p.seat.node;
      }
    }
  }
  // Plans the next link of the route when fewer than two points are left; never doubles back along a sidewalk
  // (a crossing starts a few metres along from the corner, so the corner itself is skipped).
  function extend(p) {
    while (p.pts.length - p.k < 2 && p.tail !== p.goal) {
      const hop = next[p.tail * N + p.goal], e = hop >= 0 && adj[p.tail].find((x) => x.to === hop);
      if (!e) {
        p.goal = p.tail;
        break;
      }
      const add = [...e.path(p), [...net.node(hop, p.lane), null]], L = p.pts.length;
      if (L - p.k >= 1 && !p.pts[L - 1][2]) {
        const a = L >= 2 && L - 2 >= p.k - 1 ? p.pts[L - 2] : [p.ux, p.uz], c = p.pts[L - 1], d = add[0];
        const v1x = c[0] - a[0], v1z = c[1] - a[1], v2x = d[0] - c[0], v2z = d[1] - c[1];
        const dot = v1x * v2x + v1z * v2z, cr = Math.abs(v1x * v2z - v1z * v2x);
        if (dot < 0 && cr < 0.3 * Math.hypot(v1x, v1z) * Math.hypot(v2x, v2z)) p.pts.pop();
      }
      p.pts.push(...add);
      p.tail = hop;
    }
  }

  // What someone standing does: their phone, looking about, looking up at the towers, standing, or talking.
  function setAct(p, act) {
    p.act = act;
    p.actTimer = 6 + p.rand() * 14;
    p.yawT = act === 'look' ? (p.rand() - 0.5) * 1.8 : (p.rand() - 0.5) * 0.3;
    p.pitchT = act === 'up' ? -0.45 - p.rand() * 0.2 : 0.02;
    p.talkT = act === 'talk' ? (p.rand() < 0.5 ? 1 : 0.25) : 0;
    if (p.mode === 'sit') sitAs(p, act);
  }
  // How someone sits for what they are doing: [forward, leaning back, legs crossed, tapping] (figures.js POSE). A phone is
  // read upright or hunched over the knees; talking turns the head to the one beside them; resting leans back on
  // the hands; dozing slumps with the head down. Legs cross and a foot taps now and then, whatever they are doing.
  function sitAs(p, act) {
    const r = p.rand, pose = p.pose;
    pose[0] = act === 'device' ? (r() < 0.55 ? 0.7 + r() * 0.3 : 0) : act === 'doze' ? 0.35 : act === 'look' ? r() * 0.4 : 0;
    pose[1] = act === 'rest' ? 0.8 + r() * 0.2 : act === 'doze' && r() < 0.5 ? 0.6 : 0;
    pose[2] = pose[0] < 0.5 && r() < 0.4 ? 1 : 0;
    pose[3] = (act === 'device' || act === 'look') && r() < 0.3 ? 1 : 0;
    if (act === 'talk' && p.partner) { // face the other, as far as a head turns
      const q = p.partner, a = Math.atan2(q.ux - p.ux, q.uz - p.uz) - p.heading;
      p.yawT = Math.max(-1.1, Math.min(1.1, Math.atan2(Math.sin(a), Math.cos(a)))) * (0.7 + r() * 0.3);
    } else if (act === 'talk') setAct(p, 'look'); // nobody to talk to
    if (act === 'doze') p.pitchT = 0.5 + r() * 0.15;
    if (act === 'rest') p.pitchT = -0.12 - r() * 0.15;
  }
  const idleActs = ['device', 'look', 'up', 'stand', 'device'];
  function standAbout(p, dt) {
    p.actTimer -= dt;
    if (p.actTimer <= 0) {
      if (p.act === 'talk') { // speakers and listeners swap now and then
        p.talkT = p.rand() < 0.45 ? 1 : 0.25;
        if (!p.partner) p.yawT = (p.rand() - 0.5) * 0.5;
        p.actTimer = 2 + p.rand() * 5;
      } else if (p.act === 'look' && p.rand() < 0.6) {
        p.yawT = (p.rand() - 0.5) * (p.look.patrol ? 2.2 : 1.8);
        p.actTimer = 1.5 + p.rand() * 2.5;
      } else {
        const own = p.seat && !p.static && (p.seat.table || p.seat.stall ? ['eat', 'eat', 'device', 'look'] : ['device', 'look', 'rest', 'doze']);
        setAct(p, pick(p.rand, own || (p.place ? p.place.acts : idleActs)));
      }
    }
  }

  // Short trips stay on one uninterrupted half-block. The two middle lots
  // have no corner returns. The street-facing shop strip covers the podium.
  function outings(s) {
    const list = [], { n, pos, lines } = layout;
    for (const axis of ['x', 'z']) for (const sign of [-1, 1]) {
      const horizontal = axis === 'x', b = horizontal ? s.by : s.bx;
      const l = lines[b + (sign < 0 ? 1 : 0)];
      if (l.side < 3.75) continue;
      const kerb = l.c + sign * (l.w / 2 - l.side);
      const point = (a, inset) => horizontal ? [a, kerb + sign * inset] : [kerb + sign * inset, a];
      const edge = b * BLOCK + (sign > 0 ? 0 : 7);
      for (const half of [0, 4]) {
        const first = (horizontal ? s.bx : s.by) * BLOCK + half;
        const mid = pos(first + 1) + TILE / 2 + 4; // clear the mid-block lamp
        const [x, z] = point(mid, 1);
        if (Math.hypot(x - net.hub, z - net.hub) < PLAZA + 30 ||
            layout.roadTiles?.some(([u, v]) => Math.abs(x - u) < 45 && Math.abs(z - v) < 45)) continue;
        const faces = [];
        for (const j of [first + 1, first + 2]) {
          const col = horizontal ? j : edge, row = horizontal ? edge : j;
          const t = snap.tiles[row * n + col];
          if (!t.on || !layout.openTile(col, row)) continue;
          let a = pos(j), inset = l.side + 0.3, recess = 0;
          if (t.k === 'market') {
            // city.js placement: footprint, concrete, name, free-axis jitter, facing.
            const rand = rng(t.s), width = 9 + 2 * rand();
            rand(); rand();
            a += (rand() - 0.5) * (13 - width);
            const turn = Math.floor(rand() * 4);
            if (layout.inTown(col, row) || turn !== (horizontal ? (sign > 0 ? 2 : 0) : (sign > 0 ? 3 : 1))) continue;
            const own = rng(t.s * 23 + 17);
            own();
            const end = Math.floor(own() * 3);
            if (!end) continue; // only the open end bay, clear of stalls
            a += (end === 1 ? -1 : 1) * (horizontal ? -sign : sign) * width * (0.5 - 0.5 / Math.round(width / 3));
            inset = l.side + 0.5;
          } else if (t.k === 'house') {
            const own = rng(t.s * 17 + 9);
            if (own() >= 0.4) {
              if (Math.floor(own() * 4) !== 2) continue; // framed glass, skip counters and shutters
              recess = 0.345; // shop_frame glass behind the posts
              a += 1.7; // bay centre, clear of the middle post
            }
          } else continue;
          const face = point(a, inset - 0.26);
          face.threshold = point(a, inset + recess);
          if (panels) {
            face.yaw = horizontal ? (sign > 0 ? Math.PI : 0) : -sign * Math.PI / 2;
            face.slide = t.k === 'market' || recess > 0;
          }
          faces.push({ a, face, delay: t.k === 'market' ? 6 : 10 + 18 / (1 + t.p / 20) });
        }
        if (!faces.length || !paved(x, z) || lamps.some(([u, v]) => Math.hypot(x - u, z - v) < 2)) continue;
        const stand = taxiStand(axis, kerb, sign, mid);
        if (!stand && faces.length < 2) continue;
        const seed = (first * 113 + edge * 173 + (horizontal ? 1 : 2)) * 31 + snap.seed;
        const rand = rng(seed);
        list.push({ faces, stand, point, mid, seed, axis, kerb, sign, next: time + rand() * 24, drop: stand && rand() < 0.3 });
      }
    }
    return list;
  }

  function cancelRide(p) {
    const r = p.ride;
    if (!r) return;
    if (r.L.request === r) r.L.request = null;
    r.cancel = true;
    p.ride = null;
  }

  function visit(p, route, end) {
    p.pts = route;
    p.k = 0;
    p.end = end;
    p.approach = true;
    p.static = false;
    go(p);
  }

  // The route ends just outside the facade. Carry the last step to the
  // actual glass plane without steering the sidewalk crowd into the wall.
  function threshold(p, face) {
    const f = Math.max(0, 1 - Math.hypot(p.ux - face[0], p.uz - face[1]) / 1.1);
    p.x += (face.threshold[0] - face[0] - p.dx) * f;
    p.z += (face.threshold[1] - face[1] - p.dz) * f;
  }

  // The car remains stationary. Aim at the rear seat, 0.65 m behind
  // the centre and 0.42 m towards the kerb, in the lane's own frame.
  function transfer(p, r, leaving) {
    const { L, sign, car } = r, across = L.axis === 'x';
    const x = car.at.x + (across ? -0.65 * L.dir : 0.42 * sign);
    const z = car.at.z + (across ? 0.42 * sign : -0.65 * L.dir);
    if (p.trip.demo) console.info('lifedemo', leaving ? 'drop' : 'boarding', time, p.ux, p.uz);
    p.transfer = { x, z, leaving, start: time, heading: Math.atan2(x - p.ux, z - p.uz) };
  }

  function arrive(p) {
    const trip = p.trip;
    p.v = 0;
    p.mode = p.end;
    p.act = 'stand';
    if (p.end === 'hail') {
      p.heading = Math.atan2(trip.car[0] - p.ux, trip.car[1] - p.uz);
      p.timer = 24;
      p.ride.ready = true;
    } else if (p.end === 'board') {
      transfer(p, p.ride, false);
    } else {
      // Show the final footfall exactly at the threshold for one frame.
      p.lastStep = p.pts.at(-1).threshold;
      if (trip.demo) console.info('lifedemo', 'entry', time, ...p.lastStep);
      observe?.('entry', p);
      trip.next = time + trip.delay;
      trip.person = null;
      retire(p);
    }
  }

  function passenger(p, dt) {
    const trip = p.trip, r = p.ride;
    if (p.mode === 'board') {
      turn(p, p.transfer.heading, dt);
      if (time - p.transfer.start < 1.25 - 1e-6) return;
      if (trip.demo) console.info('lifedemo', 'pickup', time);
      observe?.('pickup', p);
      p.fade = 0;
      r.done = true;
      r.L.request = null;
      p.ride = null;
      trip.person = null;
      trip.drop = true;
      trip.next = time + 8 + p.rand() * 22;
      retire(p);
    } else if (r.arrived) {
      visit(p, [trip.car], 'board');
    } else if (!r.car && (p.timer -= dt) <= 0) {
      cancelRide(p);
      visit(p, trip.returnPath, 'enter');
    }
  }

  let residentCount = 0;
  function dispatch(s, routes = s.outings ??= outings(s)) {
    for (const trip of routes) {
      if (trip.person || time < trip.next) continue;
      const { faces, point, mid, stand } = trip;
      const from = faces[0], to = faces.at(-1);
      const taxi = stand && (trip.drop || faces.length === 1 || !trip.lastTaxi);
      if (taxi && stand.L.request && stand.L.request !== trip.request) continue;
      const lane = (a) => point(a, 2.25);
      // Leave busy stretches to through walkers. Recheck the block later
      // instead of adding a visitor to a queue or a conversation.
      if (!trip.demo && !trip.drop && (nearby(...lane(from.a), 6) || nearby(...lane(mid), 5) ||
          nearby(...lane(to.a), 5))) {
        trip.next = time + 5;
        continue;
      }
      const start = trip.drop ? point(mid, -0.12) : from.face;
      if (trip.drop) {
        if (!trip.request) stand.L.request = trip.request = { ...stand, drop: true, demo: trip.demo };
        if (!trip.request.arrived) continue;
        if (clock() - trip.request.arrived > 2) {
          trip.request.cancel = true;
          trip.request = stand.L.request = null;
          trip.next = time + (trip.demo ? 2 : 10);
          continue;
        }
      }
      if (!trip.demo && (residentCount >= CROWD.max || occupied({ radius: 0.45 }, ...start))) continue;
      const [p] = spawn(s, { trip: true, seed: trip.seed++, n: 1, spot: {
        members: [{ x: start[0], z: start[1], heading: 0 }], acts: ['stand'],
      } });
      if (!p) continue;
      residentCount++;
      trip.person = p;
      p.trip = trip;
      p.exitFace = trip.drop ? null : start;
      p.fade = 1;
      trip.delay = to.delay + p.rand() * 15;
      trip.returnPath = [lane(mid), lane(to.a), to.face];
      if (trip.drop) {
        transfer(p, trip.request, true);
        observe?.('drop', p);
        if (trip.demo) {
          // Keep the cab at this stop for the passenger coming out.
          trip.request.drop = false;
          // The exchange schedules the next exit before its walker appears.
          panels?.use(from.face, time, false, 1.6);
          sequence.board = { ...trip, person: null, drop: false, next: time + 0.8 };
        } else {
          trip.request.done = true;
          trip.request = stand.L.request = null;
        }
        trip.drop = false;
        visit(p, trip.returnPath, 'enter');
      } else if (taxi) {
        trip.car = point(mid, -0.12);
        p.ride = trip.demo ? trip.request : (stand.L.request = { ...stand });
        visit(p, [lane(from.a), lane(mid), point(mid, 0.9)], 'hail');
      } else {
        visit(p, [lane(from.a), lane(to.a), to.face], 'enter');
        faces.reverse();
      }
      if (start === from.face) {
        panels?.use(from.face, time, true);
        if (trip.demo) console.info('lifedemo', 'exit', time, ...start);
        observe?.('exit', p);
      }
      trip.lastTaxi = taxi;
      p.heading = Math.atan2(p.pts[0][0] - p.ux, p.pts[0][1] - p.uz);
    }
  }

  // One person's step: walking the route, waiting at a kerb, or standing about.
  function step(p, dt, t) {
    if (p.bridge) {
      bridging(p, dt);
      smooth(p, dt);
      return;
    }
    if (p.mode === 'walk') walking(p, dt, t);
    else if (p.trip) passenger(p, dt);
    else if (p.mode === 'wait') {
      standAbout(p, dt);
      if (canCross(p.wait, t)) go(p);
    } else if (p.seat && !p.static && (p.mode === 'sit' || p.mode === 'standup')) seated(p, dt);
    else if (p.mode === 'inside') { // back out of the same door after a while, and on
      if (p.timer < 0.55) panels?.use(p.seat.panel, time);
      if ((p.timer -= dt) > 0) return;
      const d = p.seat;
      panels?.use(d.panel, time, true);
      p.fade = p.fadeTo = 1;
      p.heading = hq.heading;
      p.seat = null;
      p.pts = [[d.fx, d.fz, null], [...d.lane(p.lane), null]];
      p.k = 0;
      p.tail = d.node;
      chooseGoal(p);
      go(p);
      extend(p);
    }
    else {
      standAbout(p, dt);
      if (!p.static && (p.timer -= dt) <= 0) {
        if (p.resume) go(p); // back on the way after a short stop
        else startWalk(p, false);
      }
    }
    smooth(p, dt);
  }
  // Smooth transitions between states.
  function smooth(p, dt) {
    const k = 1 - Math.exp(-dt * 3), moving = p.mode === 'walk' || p.mode === 'bridge';
    if (p.trip) p.hail += ((p.mode === 'hail' ? 1 : 0) - p.hail) * k;
    p.dev += ((p.act === 'device' ? 1 : 0) - p.dev) * k;
    p.talk += ((p.act === 'talk' ? p.talkT : 0) - p.talk) * k;
    p.sit += ((p.mode === 'sit' && !p.seat?.stand && (p.static || p.settled) ? 1 : 0) - p.sit) * k * 2;
    p.sit = Math.max(0, Math.min(1, p.sit));
    p.eat += ((p.act === 'eat' ? 1 : 0) - p.eat) * k;
    p.work += ((p.act === 'work' ? 1 : 0) - p.work) * k;
    const slow = k * 0.5; // settling into another way of sitting takes a couple of seconds
    p.fwd += (p.pose[0] - p.fwd) * slow;
    p.recline += (p.pose[1] - p.recline) * slow;
    p.cross += (p.pose[2] - p.cross) * slow;
    p.tap += (p.pose[3] - p.tap) * k;
    p.yaw += ((moving ? 0 : p.yawT) - p.yaw) * k;
    p.pitch += ((moving ? 0.02 : p.pitchT) - p.pitch) * k;
    if (!moving) p.v = Math.max(0, p.v - 3 * dt);
    const w = Math.min(1.3, p.v / 1.35);
    p.walk += (w - p.walk) * (1 - Math.exp(-dt * 8));
  }
  // The skybridge's walkers: each crosses from a door inside one tower's corridor to the other's, keeping to the lane
  // for its direction, now and then stopping at the glass to look out; at the far door it fades into the tower and,
  // a while later, comes out of one of the doors again. Positions in the site's frame (bu across, bw), on the deck.
  // Where they stop at the glass: the middles of the bridge's four glass panels, never in front of a frame.
  const LANE = { 1: HQ.bridge.w[0] + 2.4, '-1': HQ.bridge.w[1] - 2.4 }, DOOR = HQ.GAP + 5.6, PANES = [-6.45, -2.15, 2.15, 6.45];
  function startBridge(p, fresh) {
    p.static = false;
    p.bridge = true;
    p.floor = HQ.bridge.y + 0.22;
    p.dirU = p.rand() < 0.5 ? 1 : -1;
    p.bu = fresh ? (p.rand() - 0.5) * 2 * HQ.GAP : -p.dirU * DOOR;
    p.bw = LANE[p.dirU];
    p.pauseAt = p.rand() < 0.4 ? PANES[Math.floor(p.rand() * PANES.length)] : null;
    [p.ux, p.uz] = hqAt(p.bu, p.bw);
    p.heading = hq.heading + (p.dirU > 0 ? Math.PI / 2 : -Math.PI / 2);
    p.mode = 'bridge';
    p.act = 'walk';
    p.fadeTo = 1;
  }
  function bridging(p, dt) {
    if (p.mode === 'inside') { // in the tower, out of sight
      if ((p.timer -= dt) <= 0) startBridge(p, false);
      return;
    }
    if (p.mode === 'idle') { // stopped at the glass
      standAbout(p, dt);
      if ((p.timer -= dt) <= 0) {
        p.pauseAt = null;
        p.mode = 'bridge';
        p.act = 'walk';
      }
      return;
    }
    const glass = p.dirU > 0 ? HQ.bridge.w[0] + 0.7 : HQ.bridge.w[1] - 0.7;
    const stopping = p.pauseAt !== null && Math.abs(p.bu - p.pauseAt) < 0.8;
    const [tx, tz] = stopping ? hqAt(p.pauseAt, glass) : hqAt(p.bu + p.dirU * 2, LANE[p.dirU]);
    const [ex, ez] = hqAt(p.dirU * DOOR, LANE[p.dirU]);
    const dx = tx - p.ux, dz = tz - p.uz, d = Math.sqrt(dx * dx + dz * dz);
    turn(p, Math.atan2(dx, dz), dt);
    advance(p, dx, dz, d, stopping ? Math.min(p.speed * 0.6, Math.sqrt(2 * d)) : p.speed * 0.9, dt);
    [p.bu, p.bw] = hqLocal(p.ux, p.uz);
    if (stopping && d < 0.1) { // at the glass: face out over the city a while
      p.mode = 'idle';
      p.v = 0;
      p.timer = 4 + p.rand() * 6;
      setAct(p, p.rand() < 0.7 ? 'look' : 'device');
      p.yawT = (p.rand() - 0.5) * 0.8;
      p.heading = hq.heading + (p.dirU > 0 ? Math.PI : 0);
    } else if (Math.hypot(ex - p.ux, ez - p.uz) < 0.5) { // through the far door
      p.mode = 'inside';
      p.fadeTo = 0;
      p.timer = 3 + p.rand() * 7; // back out soon: the bridge is never empty for long
    }
  }
  // A walker on a seat: turns to face the way it faces, lowers onto it (sliding from where it stood), sits a while,
  // then gets up, steps back and walks on from the seat's corner.
  function seated(p, dt) {
    const st = p.seat, err = Math.abs(turn(p, st.heading, dt));
    p.ux = st.fx + (st.x - st.fx) * p.sit;
    p.uz = st.fz + (st.z - st.fz) * p.sit;
    if (p.mode === 'sit') {
      p.settled = err < 0.25;
      standAbout(p, dt);
      const ahead = st.rank > 1 && st.stall.seats.filter((x) => !x.taken && x.rank < st.rank).sort((a, b) => a.rank - b.rank)[0];
      if (ahead) { // the queue moves up: step into the place ahead
        st.taken = null;
        ahead.taken = p;
        p.seat = ahead;
        p.pts = [[ahead.fx, ahead.fz, null]];
        p.k = 0;
        p.approach = true;
        p.settled = false;
        go(p);
      } else if ((p.timer -= dt) <= 0) p.mode = 'standup';
    } else if (p.sit < 0.04) { // up: back to the sidewalk and on
      st.taken = null;
      p.seat = null;
      p.pts = [...(st.via ? [[...st.via, null]] : []), [...st.lane(p.lane), null]];
      p.k = 0;
      p.tail = st.node;
      chooseGoal(p);
      go(p);
      extend(p);
    }
  }
  // One step along (dx, dz), d away: speed eased toward vmax, legs swung to match. Returns the distance moved.
  function advance(p, dx, dz, d, vmax, dt) {
    p.v += Math.max(-2.5 * dt, Math.min(1.2 * dt, vmax - p.v));
    if (!p.bridge) p.v = Math.min(p.v, p.limit);
    const s = Math.min(d, p.v * dt);
    if (d > 1e-6) {
      p.ux += (dx / d) * s;
      p.uz += (dz / d) * s;
    }
    p.phase = (p.phase + (s / ((1.35 + 0.42 * p.look.seed) * p.look.height * (p.look.fast ? 1.1 : 1))) * Math.PI * 2) % (Math.PI * 2);
    return s;
  }
  const detourCuts = layout.expressway ? blockCuts(layout).paving : [];
  // Take a local trip along the same pavement, then resume at the same point.
  // Never skip a route point, step into a side street or bypass a ramp stop.
  function detour(p) {
    let best = 0, x, z;
    const length = 15 + p.rand() * 23;
    for (const l of layout.lines) for (const axis of [0, 1]) {
      const across = axis ? p.ux : p.uz, along = axis ? p.uz : p.ux;
      if (Math.abs(across - l.c) > l.w / 2 || Math.abs(across - l.c) < kerbOf(l)) continue;
      for (const sign of [-1, 1]) {
        if (sign * (axis ? p.dirz : p.dirx) > 0.25) continue;
        let d = 0, end = length;
        for (const m of layout.cross) {
          const limit = sign * (m.c - along);
          if (limit > 0) end = Math.min(end, limit - kerbOf(m) - 0.5);
        }
        while (d + 0.5 <= end) {
          const u = along + sign * (d + 0.5), a = axis ? across : u, b = axis ? u : across;
          if (!paved(a, b) || detourCuts.some((cut) => insideRing(cut, a, b))) break;
          d += 0.5;
        }
        if (d < 4) continue;
        const u = along + sign * d, a = axis ? across : u, b = axis ? u : across;
        const score = d / (1 + nearby(a, b, 5));
        if (score > best) {
          best = score;
          x = a;
          z = b;
        }
      }
    }
    if (!best) return;
    const stop = [x, z, null];
    stop.local = true;
    if (p.pts[p.k].local) p.pts[p.k] = stop;
    else if (p.pts[p.k - 1]?.local) {
      p.k--;
      p.pts[p.k] = stop;
    } else p.pts.splice(p.k, 0, stop, [p.ux, p.uz, null]);
    p.blocked = 0;
    p.limit = Infinity;
  }
  function walking(p, dt, t) {
    if (!p.pts[p.k][3] && !p.approach) {
      p.blocked = p.v < 0.1 ? p.blocked + dt : 0;
      if ((p.retry -= dt) <= 0) {
        p.retry = 1.5;
        const [x, z] = p.pts[p.k];
        const distance = Math.hypot(x - p.ux, z - p.uz);
        if (p.blocked > 3) detour(p);
        else if (distance > 7 && !p.pts[p.k].local && !p.pts[p.k - 1]?.local) {
          const ahead = Math.min(distance, 9) / distance;
          const ax = p.ux + (x - p.ux) * ahead, az = p.uz + (z - p.uz) * ahead;
          if (nearby(ax, az, 5) >= 3 || (distance < 12 && landing(x, z) && nearby(x, z, 7) >= 3)) detour(p);
        }
      }
    }
    let [tx, tz, wait] = p.pts[p.k];
    if (panels && (p.entering || p.pts[p.k].threshold) && Math.hypot(tx - p.ux, tz - p.uz) < 1.6)
      panels.use(p.entering ? p.seat.panel : p.pts[p.k], time);
    if (p.pts[p.k][3]) zebraUse.set(p.pts[p.k][3], t); // on a zebra (its far kerb is the point it walks to): turning cars wait
    if (wait && canCross(wait, t)) wait = null; // walk now: no need to stop
    const dx = tx - p.ux, dz = tz - p.uz, d = Math.sqrt(dx * dx + dz * dz), want = Math.atan2(dx, dz);
    const err = Math.abs(turn(p, want, dt));
    let vmax = p.speed * Math.max(0, 1 - err / 1.5); // slow into a turn; turn on the spot to go back
    if (err > 1.5) p.v = 0; // pivot before reversing
    if (wait) vmax = Math.min(vmax, Math.sqrt(2.4 * d) + 0.05); // ease into the kerb
    const s = advance(p, dx, dz, d, vmax, dt);
    if (d > 1e-6) {
      p.dirx = dx / d;
      p.dirz = dz / d;
    }
    if (wait?.light && !p.pts[p.k][3] && p.limit < 0.1 && d < 2.2) {
      // Queue in the next row. Keep the original stop and recheck at the kerb.
      p.mode = 'wait';
      p.wait = wait;
      setAct(p, 'look');
      return;
    }
    if (d - s > (wait || p.approach ? 0.04 : 0.4)) return;
    p.k++;
    p.blocked = 0;
    if (p.trip) {
      if (p.k === p.pts.length) arrive(p);
      return;
    }
    if (wait) {
      p.mode = 'wait';
      p.wait = wait;
      setAct(p, p.rand() < 0.45 ? 'device' : 'look');
      p.yawT = (p.rand() - 0.5) * 1.2;
    } else if (p.k < p.pts.length - 1 && !landing(p.ux, p.uz) && p.rand() < 0.012 * CROWD.idle) { // a short stop on the way
      p.mode = 'idle';
      p.resume = true;
      p.timer = 2 + p.rand() * 5;
      setAct(p, pick(p.rand, ['device', 'look', 'up']));
    }
    if (p.k >= p.pts.length && p.seat?.door && p.mode === 'walk') { // at the corner, then the forecourt, then inside
      const d = p.seat;
      if (!p.approach) {
        p.approach = true;
        p.pts = [[...d.lane(p.lane), null], [d.fx, d.fz, null]];
      } else if (!p.entering) {
        p.entering = true;
        p.pts = [[d.x, d.z, null]];
      } else { // through the door: gone from the street for a while (hidden in the lobby)
        p.approach = p.entering = false;
        p.mode = 'inside';
        p.fade = p.fadeTo = 0;
        p.timer = 20 + p.rand() * 70;
      }
      p.k = 0;
      return;
    }
    if (p.k >= p.pts.length && p.seat && p.mode === 'walk') { // at the seat's corner: over to it; there: sit down
      if (!p.approach) {
        p.approach = true;
        p.pts = [[...p.seat.lane(p.lane), null], ...(p.seat.via ? [[...p.seat.via, null]] : []), [p.seat.fx, p.seat.fz, null]];
        p.k = 0;
        return;
      }
      p.approach = false;
      p.mode = 'sit';
      const eats = p.seat.table || p.seat.stall, queuing = p.seat.rank > 1;
      p.timer = queuing ? 120 : (p.seat.stall ? 10 + p.rand() * 20 : 15 + p.rand() * 45) * CROWD.idle;
      setAct(p, pick(p.rand, queuing ? ['look', 'device'] : eats ? ['eat', 'eat', 'device', 'look'] : ['device', 'look', 'rest', 'doze']));
      return;
    }
    if (p.k >= p.pts.length && landing(p.ux, p.uz)) {
      // Corners are through routes. Continue to a different block instead of
      // stopping immediately opposite the queue on the far kerb.
      startWalk(p, false);
      return;
    }
    if (p.k >= p.pts.length) { // there: stay a while
      p.mode = 'idle';
      p.resume = false;
      p.timer = (3 + p.rand() * 14) * CROWD.idle;
      setAct(p, pick(p.rand, idleActs));
      p.pts = [];
      p.k = 0;
      return;
    }
    extend(p);
  }
  // Turns smoothly toward `want`; the stepping feet while turning on the spot come from the phase.
  function turn(p, want, dt) {
    const err = Math.atan2(Math.sin(want - p.heading), Math.cos(want - p.heading)), turnBy = Math.sign(err) * Math.min(Math.abs(err), dt * 3.2);
    p.heading += turnBy;
    if (p.v < 0.3) p.phase = (p.phase + Math.abs(turnBy) * 1.6) % (Math.PI * 2);
    return err;
  }

  // Walkers make room: oncoming people pass on their right, standing ones are walked round. Each walker has a sideways
  // offset it wants (lat's target: aside as someone comes near ahead, held while level with them, back to 0 once
  // past) and eases toward it on a damped spring, quicker going aside than coming back, so nobody jumps.
  // Pack cell coordinates with a stride wider than the city. Neighbour
  // lookups then need only an offset from the current bucket key.
  const stride = 65536, grid = new Map();
  const cell = (x, z) => Math.floor(x / 2.5) * stride + Math.floor(z / 2.5);
  const AWAY = 0.6; // how far aside, m
  const spring = (p, want, k, dt) => { // critically damped: no overshoot
    p.latV += ((want - p.lat) * k - p.latV * 2 * Math.sqrt(k)) * dt;
    p.lat += p.latV * dt;
  };
  // Keep the grid between frames. A walker only changes
  // buckets on a cell boundary, and a conversation occupies one entry.
  function unindex(p) {
    const list = p.bucket;
    if (!list) return;
    const i = list.indexOf(p);
    list[i] = list[list.length - 1];
    list.pop();
    if (!list.length) grid.delete(p.key);
    p.bucket = null;
  }
  function index(p, x, z) {
    p.rx = x;
    p.rz = z;
    const key = cell(x, z);
    if (p.bucket && key === p.key) return;
    unindex(p);
    p.key = key;
    p.bucket = grid.get(key);
    if (!p.bucket) grid.set(key, p.bucket = []);
    p.bucket.push(p);
  }
  // Local density at spawn and on the stretch ahead, never a crowd scan.
  function nearby(x, z, radius) {
    const n = Math.ceil(radius / 2.5);
    const key = cell(x, z);
    let count = 0;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const list = grid.get(key + i * stride + j);
      if (list) for (const q of list) {
        if ((q.rx - x) ** 2 + (q.rz - z) ** 2 < radius * radius) count += q.groupSize;
      }
    }
    return count;
  }
  function occupied(p, x = p.ux, z = p.uz) {
    const key = cell(x, z);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const list = grid.get(key + i * stride + j);
      if (list) for (const q of list) {
        if (q.dying || Math.abs((p.floor ?? 0) - (q.floor ?? 0)) > 2) continue;
        // Separate unrelated groups so a walking lane remains between them.
        const separate = p.static && q.static && p.place !== q.place && !p.seat && !q.seat;
        const gap = Math.max(p.static && q.static ? 0.68 : 0.85, p.radius + q.radius + (separate ? 1.65 : 0.04));
        if ((q.rx - x) ** 2 + (q.rz - z) ** 2 < gap * gap) return true;
      }
    }
    return false;
  }
  // A bypass must fit between the kerb and the building line. Ground alone
  // also reports raised land behind the sidewalk, so check the corridor.
  function room(x, z, radius) {
    if (!bounds.clear(x, z, radius + 0.055, true)) return false;
    for (const l of layout.lines) {
      if (Math.min(Math.abs(x - l.c), Math.abs(z - l.c)) + radius <= l.w / 2) return paved(x, z);
    }
    return false;
  }
  // The signed spring target is relative to the route. Carry its actual
  // displacement in world space so changing direction cannot flip it.
  function steer(p, dt) {
    p.limit = Infinity;
    const moving = p.mode === 'walk', waiting = p.mode === 'wait';
    let obstacle = null, nearest = Infinity, target = 0, contact = null, clearance = Infinity;
    if (moving || waiting) {
      let push = 0, near = 0, shoulder = 0;
      const exit = p.pts[p.k - 1];
      const crossing = moving && (p.pts[p.k]?.[3] || (exit?.[3] &&
        (p.ux - exit[0]) ** 2 + (p.uz - exit[1]) ** 2 < 2.25));
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const list = grid.get(p.key + i * stride + j);
        if (!list) continue;
        for (const q of list) {
          if (q === p || q.dying || q.mode === 'inside' || Math.abs(q.y - p.y) > 2) continue;
          const x = q.rx - p.rx, z = q.rz - p.rz;
          const ahead = x * p.dirx + z * p.dirz, side = z * p.dirx - x * p.dirz;
          if (moving && q.mode !== 'walk') {
            const gap = p.radius + q.radius + 0.08;
            // A second person can be closer than the circle we are passing.
            if (x * x + z * z < (gap + 0.15) ** 2) {
              const space = Math.sqrt(x * x + z * z) - gap;
              if (space < clearance) {
                contact = q;
                clearance = space;
              }
            }
            const offset = side - p.dx * p.dirz + p.dz * p.dirx;
            if (ahead < -gap || ahead > 4 || Math.abs(offset) > gap + 0.65) continue;
            // Brake before reaching the near arc, until the sidestep clears it.
            if (!crossing && ahead > 0 && Math.abs(side) < gap) {
              const free = ahead - Math.sqrt(gap * gap - side * side);
              p.limit = Math.min(p.limit, Math.max(0, free * 2.5));
            }
            const distance = ahead - gap;
            if (distance >= nearest || (Math.abs(offset) > gap && Math.abs(side) > gap)) continue;
            nearest = distance;
            obstacle = q;
            target = offset;
            continue;
          }
          if (waiting) {
            if (x * x + z * z < 0.64) push += side > 0 ? -1 : 1;
            continue;
          }
          if (ahead < -0.6 || ahead > 4 || Math.abs(side) > 1.45) continue;
          const dot = q.mode === 'walk' ? q.dirx * p.dirx + q.dirz * p.dirz : 0;
          // Leave a little shoulder clearance on the right when two
          // walkers approach. Keep this visual offset out of the trip clock.
          if (dot < -0.6 && !crossing && Math.abs(side) < 0.45 && p.v > 0.8 && q.v > 0.8) {
            shoulder = Math.max(shoulder, Math.min(0.1, (2.2 - ahead) * 0.08));
          }
          // Keep the crossing speed used by canCross. Queue on the approach.
          if (!crossing && ahead > 0 && ahead < 1.5 && Math.abs(side) < 0.64 && (dot > 0.6 || q.mode === 'wait')) {
            p.limit = Math.min(p.limit, Math.max(0, (q.mode === 'wait' ? 0 : q.v) + (ahead - 0.9) * 1.8));
          }
          const lateral = side - p.dx * p.dirz + p.dz * p.dirx;
          if (Math.abs(lateral) > 0.83 || (dot > 0.6 && ahead > 0.65)) continue;
          const w = Math.min(1, (4 - ahead) / 1.8);
          push += (dot < -0.3 || side < 0 ? 1 : -1) * w;
          near = Math.max(near, w);
        }
      }
      // Widen the planned pass only if steering agrees with it.
      if (push <= 0 || obstacle) shoulder = 0;
      if (shoulder !== p.shoulder) {
        const step = dt * 0.24;
        p.shoulder += Math.max(-step, Math.min(step, shoulder - p.shoulder));
      }
      if (waiting) {
        p.latV = 0;
        p.lat = Math.max(-1, Math.min(1, p.lat + Math.sign(push) * dt));
      } else if (obstacle) {
        const q = obstacle, r = p.radius + q.radius + 0.2;
        // Hold the chosen side until clear. Recheck at turns and for moving queues.
        if (p.bypass !== q || p.bx * p.dirx + p.bz * p.dirz < 0.9 ||
            Math.abs(p.passX - q.rx) + Math.abs(p.passZ - q.rz) > 0.2) {
          p.passX = q.rx;
          p.passZ = q.rz;
          p.bypass = q;
          p.bx = p.dirx;
          p.bz = p.dirz;
          let sign = target > 0 ? -1 : 1;
          if (!room(q.rx - sign * r * p.dirz, q.rz + sign * r * p.dirx, p.radius)) {
            sign = -sign;
            if (!room(q.rx - sign * r * p.dirz, q.rz + sign * r * p.dirx, p.radius)) sign = 0;
          }
          p.pass = sign;
        }
        spring(p, p.pass ? target + p.pass * r : p.lat, 15, dt);
      } else {
        p.bypass = null;
        spring(p, p.approach ? 0 : Math.sign(push) * AWAY * near, push ? 12 : 2, dt);
      }
    } else spring(p, 0, 12, dt);
    const x = -p.dirz * p.lat - p.dx, z = p.dirx * p.lat - p.dz;
    // During a pivot a sideways correction can point behind the walker.
    if (!contact && x === 0 && z === 0) return;
    const rate = x * Math.sin(p.heading) + z * Math.cos(p.heading) < -0.001 ? 0.58 : 0.95;
    const scale = Math.min(1, dt * rate / Math.max(1e-6, Math.sqrt(x * x + z * z)));
    p.dx += x * scale;
    p.dz += z * scale;
    // A late turn or a neighbour stopping can put the next step inside the
    // boundary. Keep the route intact and slide the displayed step along it.
    if (contact && dt > 0) {
      const q = contact, gap = p.radius + q.radius + 0.025;
      const dx = p.ux + p.dx - q.rx, dz = p.uz + p.dz - q.rz;
      const d2 = dx * dx + dz * dz;
      if (d2 < gap * gap && d2 > 0) {
        const d = Math.sqrt(d2);
        const correction = Math.min(gap - d, Math.max(0, 2.7 - p.v - rate) * dt) / d;
        p.dx += dx * correction;
        p.dz += dz * correction;
      }
    }
  }
  // The ring sidewalk is narrower than the normal walking lane. Ease
  // the displayed sidestep back out over the last metres of each corner.
  const ringEdge = net.e1.at(-1) - 2.7;
  function ringOffset(v, along, offset) {
    if (Math.abs(v) < ringEdge - 2 || Math.abs(v + offset) >= ringEdge) return offset;
    const distance = Math.abs(along - layout.pos(layout.tileAt(along)));
    const blend = Math.min(1, Math.max(0, (TILE / 2 + 0.6 - distance) / 0.9));
    return offset + (Math.sign(v) * ringEdge - v - offset) * blend;
  }
  function avoid(dt) {
    dt = Math.min(dt, 0.1); // the spring stays stable after a stall
    for (const p of live) {
      if (p.static || p.bridge || p.dying) continue;
      const x = p.ux + p.dx, z = p.uz + p.dz;
      if (p.rx !== x || p.rz !== z) index(p, x, z);
    }
    for (const p of live) {
      if (p.static || p.bridge || p.dying) continue;
      if (p.dist <= 160) steer(p, dt);
      else if ((frame + p.id) % 3 === 0) steer(p, Math.min(0.1, dt * 3));
      if (!still) {
        if (Math.abs(p.dirx) < 0.5) p.dx = ringOffset(p.ux, p.uz + p.dz, p.dx);
        if (Math.abs(p.dirz) < 0.5) p.dz = ringOffset(p.uz, p.ux + p.dx, p.dz);
      }
    }
  }

  // Which sectors are live, and how many of each one's people, within the budget, nearest first.
  let lastAt = new THREE.Vector3(Infinity, 0, 0), lastStream = -1;
  function stream(force) {
    const c = camera.position;
    if (!force && c.distanceToSquared(lastAt) < 16 && time - lastStream < 0.5) return;
    lastAt.copy(c);
    lastStream = time;
    const far = CROWD.distance;
    for (const s of sectors) {
      const [x0, x1, z0, z1] = s.rect;
      s.d = Math.hypot(Math.max(0, x0 - c.x, c.x - x1), c.y, Math.max(0, z0 - c.z, c.z - z1));
      if (!s.active && s.d < far + 40) s.active = true;
      else if (s.active && s.d > far + 110) s.active = false;
    }
    let budget = Math.min(CROWD.max, CAPACITY);
    for (const s of [...sectors].sort((a, b) => a.d - b.d)) {
      // Spread the finite pool farther along neighbouring streets while
      // retaining a higher density in commercial sectors.
      const density = s.dens > 1.1 ? 1.1 + (s.dens - 1.1) * 0.45 : s.dens;
      let want = s.active ? Math.round(density * PER_SECTOR * CROWD.density) : 0, count = 0, people = 0;
      want = Math.min(want, budget);
      if (want > 0) {
        const slots = slotsOf(s);
        while (count < slots.length && people + slots[count].n <= want) people += slots[count++].n;
      }
      budget -= people;
      while (s.live.length > count) s.live.pop().forEach(retire);
      while (s.live.length < count) s.live.push(spawn(s, s.slots[s.live.length]));
      // Visitors, beside the residents: while the sector is active, as many of its groups as the density allows (at most all).
      const guests = s.active ? Math.round(s.visits.length * Math.min(1, CROWD.density)) : 0;
      while (s.guests.length > guests) s.guests.pop().forEach(retire);
      while (s.guests.length < guests) s.guests.push(spawn(s, s.visits[s.guests.length]));
    }
    if (still) return;
    // Lot guests have their own allowance. Use only empty resident slots.
    residentCount = live.length;
    for (const s of sectors) for (const group of s.guests) residentCount -= group.length;
    if (demo) return review();
    for (const s of sectors) {
      if (s.d < (s.outings ? 240 : 190) && s.live.length) dispatch(s);
      else if (s.outings && (!s.live.length || s.d > 240)) clearOutings(s);
    }
  }
  // Select a legal pair on one uninterrupted sidewalk. Never route a
  // passenger across the street just because another door is closer.
  let sequence;
  function stopReview() {
    if (!sequence) return;
    const { drop, board } = sequence;
    if (drop.person) retire(drop.person);
    if (board?.person) retire(board.person);
    const r = drop.request;
    if (r && !r.done) {
      r.cancel = true;
      if (r.L.request === r) r.L.request = null;
    }
    sequence = null;
  }
  function review() {
    // A camera jump, blocked path or long queue should not tie up a lane.
    if (sequence) {
      const { drop, next } = sequence;
      const [x, z] = drop.point(drop.mid, 0);
      if (Math.hypot(x - demo.x, z - demo.z) > 40 || time > next + 12) stopReview();
    }
    if (sequence) {
      const { s, drop, board, next } = sequence;
      if (!board) dispatch(s, [drop]);
      else if (!board.request.done && !board.person) dispatch(s, [board]);
      if (!board?.request.done || time < next || drop.person) return;
      sequence = null;
    }
    let best = Infinity;
    for (const s of sectors) {
      const [x0, x1, z0, z1] = s.rect;
      if (demo.x < x0 - 40 || demo.x > x1 + 40 || demo.z < z0 - 40 || demo.z > z1 + 40) continue;
      for (const route of s.outings ??= outings(s)) for (const face of route.faces) {
        const { axis, point, kerb, sign } = route;
        const along = demo[axis], door = Math.hypot(face.face[0] - demo.x, face.face[1] - demo.z);
        if (door > 40) continue;
        for (const side of [-1, 1]) {
          const mid = face.a + side * Math.min(4, Math.max(2, side * (along - face.a)));
          const [x, z] = point(mid, 0.9), distance = Math.hypot(x - demo.x, z - demo.z);
          if (distance > 40 || door + distance >= best || !paved(x, z) ||
              lamps.some(([u, v]) => Math.hypot(x - u, z - v) < 2)) continue;
          const stand = taxiStand(axis, kerb, sign, mid);
          if (!stand || stand.L.request) continue;
          best = door + distance;
          sequence = { s, next: time + 20 };
          sequence.drop = { ...route, faces: [face], mid, stand, demo: true, drop: true, next: time };
        }
      }
    }
    if (sequence) dispatch(sequence.s, [sequence.drop]);
  }

  function clearOutings(s) {
    for (const trip of s.outings ?? []) {
      if (trip.person) retire(trip.person);
      if (trip.request) {
        trip.request.cancel = true;
        trip.stand.L.request = null;
      }
    }
    s.outings = null;
  }
  // Drops everyone (after a settings change) so the next stream starts afresh.
  function reset() {
    if (demo) stopReview();
    for (const s of sectors) {
      [...s.live, ...s.guests].forEach((g) => g.forEach(retire));
      s.live = [];
      s.guests = [];
      s.slots = null;
      s.departures?.clear();
      clearOutings(s);
    }
    stream(true);
  }

  // Each frame: stream, step everyone (those far away less often), make room, then write the data texture and
  // the draw lists, culled to the view and split by distance into the three levels of detail.
  const frustum = new THREE.Frustum(), m4 = new THREE.Matrix4(), sphere = new THREE.Sphere(new THREE.Vector3(), 1.3), shift = [0, 0];
  const counts = { live: 0, drawn: 0 };
  function update(dt) {
    time += dt;
    frame++;
    fig.time.value = time;
    fig.far.value = CROWD.distance;
    stream(false);
    const t = clock();
    for (let i = live.length - 1; i >= 0; i--) {
      const p = live[i];
      p.fade = Math.max(0, Math.min(1, p.fade + Math.sign(p.fadeTo - p.fade) * dt * 0.8));
      if (p.dying && (p.lastStep || p.fade <= 0)) {
        free.push(p.id);
        live[i] = live[live.length - 1];
        live.pop();
        continue;
      }
      p.acc += dt;
      const every = p.dist > 160 ? 3 : p.dist > 60 ? 2 : 1; // animation LOD: far people step less often
      if ((frame + p.id) % every === 0 && p.acc > 0) {
        step(p, Math.min(p.acc, 0.25), t);
        p.acc = 0;
      }
    }
    avoid(dt);
    panels?.draw(time, dt);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const near = CROWD.detail === 2 ? 70 : 0, mid = CROWD.detail === 2 ? 200 : CROWD.detail === 1 ? 140 : 0;
    const c = camera.position;
    let drawn = 0;
    const cut = (CROWD.distance + 15) ** 2;
    for (const p of live) {
      const rx = p.ux + p.dx, rz = p.uz + p.dz;
      // Well past the crowd's distance (the old town's warp moves things 10 m at most): not drawn, no more work.
      // (Squared sums, not Math.hypot: this runs for everyone every frame.)
      if ((rx - c.x) ** 2 + c.y ** 2 + (rz - c.z) ** 2 > cut) {
        p.dist = CROWD.distance + 15;
        continue;
      }
      if (rx !== p.gx || rz !== p.gz) { // the ground under them, worked out again only once they move
        p.gx = rx;
        p.gz = rz;
        p.gy = p.floor ?? ground(rx, rz);
        warp(rx, rz, shift);
        const shoulder = !p.trip && p.mode === 'walk' ? p.shoulder * Math.min(1, p.v) : 0;
        p.x = rx + shift[0] + p.showX - p.dirz * shoulder;
        p.z = rz + shift[1] + p.showZ + p.dirx * shoulder;
        if (p.trip && p.pts[p.k]?.threshold) threshold(p, p.pts[p.k]);
        else if (p.trip && !p.k && p.exitFace) threshold(p, p.exitFace);
        if (!p.bridge && p.floor === undefined && !p.inCircle) {
          const door = p.trip && (p.pts[p.k]?.threshold ? p.pts[p.k] : !p.k && p.exitFace);
          bounds.slide(p, door);
        }
      }
      p.y += (p.gy - p.y) * Math.min(1, dt * 12 || 1);
      const L = p.look;
      let x = p.x, z = p.z, crouch = 0;
      if (p.lastStep) {
        x = p.lastStep[0];
        z = p.lastStep[1];
      } else if (p.transfer) {
        const a = p.transfer, elapsed = time - a.start;
        // Settle and face the car before bending. Reverse on the way out.
        const u = Math.min(1, Math.max(0, a.leaving ? 1 - elapsed / 0.6 : (elapsed - 0.55) / 0.6));
        crouch = u * u * (3 - 2 * u);
        x += (a.x - x) * crouch;
        z += (a.z - z) * crouch;
        if (a.leaving && !u) p.transfer = null;
        if (demo && !a.leaving && crouch >= 0.35 && !a.logged) {
          a.logged = true;
          console.info('lifedemo', 'crouch', time);
        }
      }
      p.dist = Math.sqrt((x - c.x) ** 2 + (p.y + 0.9 - c.y) ** 2 + (z - c.z) ** 2);
      if (p.dist > CROWD.distance || p.fade <= 0) continue;
      sphere.center.set(x, p.y + 0.9, z);
      if (!frustum.intersectsSphere(sphere)) continue;
      let o = p.id * TEXELS * 4; // the shader's numbers (figures.js POSE), seven texels a person
      arr[o++] = x; arr[o++] = p.y; arr[o++] = z; arr[o++] = p.heading - (p.v > 0.3 ? 0.6 * Math.atan(p.latV / p.v) : 0); // turned a little into a step aside
      arr[o++] = p.phase; arr[o++] = p.walk; arr[o++] = L.height; arr[o++] = L.build;
      arr[o++] = p.yaw; arr[o++] = p.dev; arr[o++] = p.talk; arr[o++] = p.sit;
      arr[o++] = L.A; arr[o++] = L.B; arr[o++] = L.C; arr[o++] = p.fade;
      arr[o++] = L.variant; arr[o++] = p.lean; arr[o++] = p.pitch; arr[o++] = L.glow;
      arr[o++] = p.fwd; arr[o++] = p.recline; arr[o++] = p.cross; arr[o++] = p.tap;
      arr[o++] = p.eat; arr[o++] = p.work;
      arr[o++] = p.hail; arr[o] = crouch;
      const lod = p.dist < near ? 0 : p.dist < mid ? 1 : 2;
      for (const m of L.mods) {
        const e = fig.meshes[m][lod];
        if (e) e.ids.array[e.count++] = p.id;
      }
      drawn++;
    }
    for (const lods of fig.meshes) for (const e of lods) if (e) {
      e.mesh.geometry.instanceCount = e.count;
      e.mesh.visible = e.count > 0;
      e.ids.clearUpdateRanges();
      e.ids.addUpdateRange(0, e.count);
      e.ids.needsUpdate = true;
      e.count = 0;
    }
    fig.data.needsUpdate = true;
    counts.live = live.length;
    counts.drawn = drawn;
  }

  if (params.get('crowd') === 'off') return fig.group;
  if (still) { // no frame loop: place everyone once, and again when the camera moves
    controls.addEventListener('change', () => update(0));
    update(0);
  } else onFrame((dt) => update(dt));
  observe?.('crowd', live);
  settings(reset, counts, params.has('crowd'));
  return fig.group;
}

// The settings panel: P shows and hides it (?crowd opens with it shown). Changing who is out restarts the crowd.
function settings(reset, counts, open) {
  if (!globalThis.document?.body) return;
  const box = document.createElement('div');
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', 'Crowd settings');
  Object.assign(box.style, { position: 'fixed', right: '12px', bottom: '12px', padding: '10px 12px', width: '220px',
    background: css(ui.panel), border: `1px solid ${css(ui.border)}`, color: css(ui.text), font: '12px/1.4 system-ui, sans-serif',
    borderRadius: '6px', display: open ? 'block' : 'none', opacity: '0.94' });
  const rows = [['density', 'Density', 0, 2.5, 0.1, true], ['max', 'Most people', 100, 3000, 50, true], ['speed', 'Speed spread', 0, 2, 0.1, true],
    ['idle', 'Standing about', 0, 2.5, 0.1, true], ['detail', 'Detail', 0, 2, 1, false], ['distance', 'Distance (m)', 150, 900, 10, false]];
  box.innerHTML = '<strong>Crowd</strong> <span style="color:' + css(ui.muted) + '">(P to hide)</span>';
  for (const [key, label, min, max, stepBy, restart] of rows) {
    const row = document.createElement('label'), input = document.createElement('input'), out = document.createElement('span');
    Object.assign(row.style, { display: 'grid', gridTemplateColumns: '1fr auto', marginTop: '6px', color: css(ui.muted) });
    Object.assign(input, { type: 'range', min, max, step: stepBy, value: CROWD[key] });
    input.style.gridColumn = '1 / 3';
    input.style.accentColor = css(ui.accent);
    out.textContent = CROWD[key];
    out.style.color = css(ui.text);
    input.addEventListener('input', () => {
      CROWD[key] = Number(input.value);
      out.textContent = input.value;
      if (restart) reset();
    });
    row.append(label, out, input);
    box.append(row);
  }
  const stats = document.createElement('div');
  stats.style.marginTop = '8px';
  stats.style.color = css(ui.muted);
  box.append(stats);
  setInterval(() => { if (box.style.display !== 'none') stats.textContent = `${counts.live} out, ${counts.drawn} in view`; }, 500);
  addEventListener('keydown', (e) => {
    if (e.key === 'p' || e.key === 'P') box.style.display = box.style.display === 'none' ? 'block' : 'none';
  });
  document.body.append(box);
}
