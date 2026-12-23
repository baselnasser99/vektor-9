// The whole city from a snapshot: streets, then one building per tile, then one merged mesh per material.
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, outward, part, rng } from './geometry.js';
import { plantOn } from './plant.js';
import { construction, court, courtPlan, emptyLot, lotPlan, lotSeed, shopEntry, storefront } from './tiles.js';
import { market } from './market.js';
import { building, familyOf, massingVariant } from './families.js';
import { mergeByMaterial } from './merge.js';
import { treeField } from './trees.js';
import { LOOK_STEP, VARIANT_STEP, facadeDetail, facadeVariant, lightingIdentity } from './facade.js';
import { buildStreets, carriesInterchange } from './streets.js';
import { exoframe, flagship, retrofit, roofworks } from './landmarks.js';
import { railGround, railway, verge, works } from './terrain.js';
import { parkPlan, parks } from './parks.js';
import { blockCuts, buildInterchange, hasInterchange } from './interchange.js';
import { warningLamp } from './parts.js';
import { buildHQ, hqSite, planSite } from './headquarters.js';
import { landmarkStage } from './stages.js';
import { masterplan } from './masterplan.js';
import { crowns } from './crowns.js';
import { edgeTiles, unfinishedLot } from './edge.js';
import { buildEnds } from './ends.js';
import { BLOCK, CARS, F, HALF, HUB, STREETS, TALL, TERRAIN, TILE, WARM, WORDS, BRANDS, CORPS, MESSAGES, pick } from './world.js';

// Tile centres in metres, and the street corridors between them. Across the
// city, corridors and runs of HALF tiles alternate: a main street between every two sectors (lines, k = 0 and the
// last being the ring road) and a mid street splitting every sector (mids: a local street in the inner sectors, a
// service alley in the outermost ones), so the city is a grid of blocks HALF tiles a side. Each corridor has its
// centre c, width w, sidewalk `side` and kind per axis (kind.x runs along x at z = c, kind.z along z at x = c); the
// same corridors serve both axes, and a corridor's width is the same along its whole length. cross: every corridor
// in order. kindAt(l, axis, v): what corridor l along `axis` is at v along it (it may become an old-town market
// lane, or stop at the headquarters' campus; cut, set by buildCity), or null outside the city.
export function cityLayout(snap) {
  const n = snap.size, sectors = n / BLOCK, mid = sectors / 2, rand = rng(snap.seed * 13 + 5);
  // A boulevard through the middle (it meets the highways), then narrow and full streets alternating out to the
  // ring road. Widths mirror around the centre so the boulevard sits at 0; whether a narrow one carries traffic
  // or is a pedestrian walk is picked per axis from the seed.
  const kinds = Array.from({ length: sectors + 1 }, (_, k) => {
    if (k === 0 || k === sectors) return { x: 'ring', z: 'ring' }; // the ring road: quiet, with parking bays
    if (k === mid) return { x: 'boulevard', z: 'boulevard' };
    if (Math.abs(k - mid) % 2 === 0) return { x: 'street', z: 'street' };
    return { x: rand() < 0.5 ? 'walk' : 'lane', z: rand() < 0.5 ? 'walk' : 'lane' };
  });
  // Inner mid streets (ADR-0010), per axis: a two-way local street or a one-way pair of lanes, one-way neighbours
  // running opposite ways (flow: +1 or -1 along the axis). Their own seed, so the rest of the plan stays as it was.
  const mixer = rng(snap.seed * 17 + 3), midKind = (k) => (k === 0 || k === sectors - 1 ? 'alley' : mixer() < 0.45 ? 'oneway' : 'local');
  const cross = [];
  for (let k = 0; k <= sectors; k++) {
    cross.push({ kind: kinds[k], mid: false, k });
    if (k < sectors) cross.push({ kind: { x: midKind(k), z: midKind(k) }, flow: { x: k % 2 ? 1 : -1, z: k % 2 ? -1 : 1 }, mid: true, k });
  }
  cross.forEach((l, j) => (l.j = j));
  // A fixed draw in [0, 1) for each set of integer keys (a junction, an arm), the same in every builder.
  const chance = (...keys) => rng(keys.reduce((h, v) => Math.imul(h ^ v, 16777619) >>> 0, Math.imul(snap.seed + 1, 2166136261) >>> 0))();
  for (const l of cross) Object.assign(l, { w: STREETS[l.kind.x].w, side: STREETS[l.kind.x].side }); // both axes' kinds share a width
  const span = n * TILE + cross.reduce((sum, l) => sum + l.w, 0), centres = [];
  let at = -span / 2;
  cross.forEach((l, j) => {
    l.c = at + l.w / 2;
    at += l.w;
    if (j === cross.length - 1) return;
    for (let t = 0; t < HALF; t++) {
      centres.push(at + TILE / 2);
      at += TILE;
    }
  });
  const pos = (i) => centres[i];
  const tileAt = (v) => { // the tile whose centre is nearest v along either axis (centres rise: a binary search)
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (centres[m] < v) lo = m;
      else hi = m;
    }
    return Math.abs(centres[lo] - v) <= Math.abs(centres[hi] - v) ? lo : hi;
  };
  const lines = cross.filter((l) => !l.mid), mids = cross.filter((l) => l.mid);
  // The market quarter: of the four 2x2-sector quarters touching the centre, the one with the least terrain. Its mid
  // streets are market lanes; it was the old town until simulation version 5.
  const within = (col, row, [sx, sz, w = 2]) => [col / BLOCK - sx, row / BLOCK - sz].every((v) => v >= 0 && v < w);
  const terrain = (q) => snap.tiles.filter((t, i) => TERRAIN.includes(t.k) && within(i % n, Math.floor(i / n), q)).length;
  // The interchange and the headquarters' court (schema 6's site tiles) stay out of the market quarter.
  const kept = (q) => snap.tiles.some((t, i) => (t.k === 'road' || t.k === 'site') && within(i % n, Math.floor(i / n), q));
  const quarters = [[mid - 2, mid - 2], [mid, mid - 2], [mid - 2, mid], [mid, mid]].filter((q) => !kept(q)).map((q) => [terrain(q) + rand(), q]);
  const market = quarters.sort((p, q) => p[0] - q[0])[0][1];
  const inMarket = (col, row) => within(col, row, market);
  // Old town (ADR-0015, version 5; sim/state.py old_town): a corner sector of the middle ring, the ring's only sectors
  // meeting the centre at a crossing alone. Of the four, skip any in the market quarter or holding road, site, rail or
  // works tiles, then take the one with the least terrain, ties to (k + seed) % 4 for the k-th in row order. If none
  // is left, the market quarter. town: [sx, sz, w], its first sector and its width in sectors.
  const corners = [[1, 1], [sectors - 2, 1], [1, sectors - 2], [sectors - 2, sectors - 2]].map(([sx, sz], k) => [sx, sz, 1, k]);
  const tilesIn = (q) => snap.tiles.filter((t, i) => within(i % n, Math.floor(i / n), q));
  const open = corners.filter((q) => !inMarket(q[0] * BLOCK, q[1] * BLOCK) && !tilesIn(q).some((t) => ['road', 'site', 'rail', 'works'].includes(t.k)));
  const rank = (q) => [tilesIn(q).filter((t) => TERRAIN.includes(t.k)).length, (q[3] + snap.seed) % 4];
  const best = open.map((q) => [...rank(q), q]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
  const town = best ? best[2].slice(0, 3) : [...market, 2];
  const inTown = (col, row) => within(col, row, town);
  const lo = cross[0].c - cross[0].w / 2, hi = at;
  const layout = { n, span, pos, tileAt, lines, mids, cross, market, inMarket, town, inTown, lo, hi, chance, cut: () => false, expressway: hasInterchange(snap) };
  // A two-way mid street is built over for half a sector in about one sector in three (inner sectors only), so its
  // crossings there become T-junctions or bends. One half at most per sector, so no stretch is left a dead end.
  const closed = (l, axis, t) => {
    const s = Math.floor(t / BLOCK), axisKey = axis === 'x' ? 0 : 1;
    if (l.kind[axis] !== 'local' || s === 0 || s === sectors - 1 || chance(l.j, axisKey, s, 0) > 0.3) return false;
    return Math.floor(t / HALF) % 2 === (chance(l.j, axisKey, s, 1) < 0.5 ? 0 : 1);
  };
  // The city extent (schema 7, ADR-0021): which blocks of HALF x HALF tiles are open, block (a, b) lying between
  // corridors a and a + 1 along x and b and b + 1 along z. With no extent (schemas 4 to 6) every block is open.
  // reached(l, axis, u0, u1): whether corridor l along `axis` touches an open block between u0 and u1 along it (a
  // block reaches over both corridors it lies between, so a point inside a crossing touches the blocks either side).
  const nb = n / HALF, ext = snap.extent;
  layout.extent = ext ?? null;
  layout.openBlock = (a, b) => !ext || (a >= 0 && b >= 0 && a < nb && b < nb && ext[b * nb + a] >= 0);
  layout.openTile = (col, row) => layout.openBlock(Math.floor(col / HALF), Math.floor(row / HALF));
  layout.openAt = (x, z) => layout.openTile(tileAt(x), tileAt(z)); // a point (unwarped)
  // The interchange is in the plan (planned) but drawn, with its expressway, ramps and lanes (expressway), only once
  // every block holding its road tiles is open, and (cityPlan) once it carries cars.
  layout.planned = layout.expressway;
  layout.roadTiles = snap.tiles.flatMap((t, i) => (t.k === 'road' ? [[pos(i % n), pos(Math.floor(i / n)), i % n, Math.floor(i / n), t.on !== false]] : [])); // its land: [x, z, col, row, on] (interchangeSite.js)
  layout.expressway &&= snap.tiles.every((t, i) => t.k !== 'road' || layout.openTile(i % n, Math.floor(i / n)));
  layout.reached = (l, axis, u0, u1 = u0) => {
    if (!ext) return true;
    for (let a = 0; a < nb; a++) {
      if (!(cross[a + 1].c + cross[a + 1].w / 2 > u0 && cross[a].c - cross[a].w / 2 < u1)) continue;
      for (const b of [l.j - 1, l.j]) if (axis === 'x' ? layout.openBlock(a, b) : layout.openBlock(b, a)) return true;
    }
    return false;
  };
  // kindOf: what corridor l is at v whether its land is open or not; kindAt: the same, null where it is closed.
  layout.kindAt = (l, axis, v) => (layout.reached(l, axis, v) ? layout.kindOf(l, axis, v) : null);
  layout.kindOf = (l, axis, v) => {
    if (v < lo || v > hi) return null;
    const k = l.kind[axis];
    // The boulevard narrows to an avenue in the second sector out from the centre each way (ADR-0010).
    if (k === 'boulevard' && [mid - 2, mid + 1].includes(Math.floor(tileAt(v) / BLOCK))) return 'avenue';
    if (!l.mid || k === 'alley') return k;
    const t = tileAt(v), side = l.k * BLOCK + HALF; // a tile beside l, in l's sector
    if (axis === 'z' ? inMarket(side, t) : inMarket(t, side)) return 'walk'; // the market quarter's mid streets: market lanes, no cars
    return layout.cut(l, axis, v) || closed(l, axis, t) ? 'none' : k;
  };
  // A stub (ADR-0016's measured dead ends): a mid street's half that carries cars, whose outer end meets a line
  // carrying none (a walk) with no car street beyond it. Cars never use it (streets.js laneMoves drops its lanes);
  // streets.js dresses it as a car-free continuation of the walk, closed at its car end by a kerb and bollards.
  layout.stub = (l, axis, v) => {
    if (!l.mid || !CARS.has(layout.kindAt(l, axis, v))) return false;
    const t = tileAt(v), h = Math.floor(t / HALF) % 2, line = lines[Math.floor(t / BLOCK) + h];
    if (CARS.has(line.kind[axis === 'x' ? 'z' : 'x'])) return false;
    return !CARS.has(layout.kindAt(l, axis, line.c + (h ? 1 : -1) * (line.w / 2 + 1)));
  };
  return layout;
}

// Moves and turns a tile's group (or a street prop) with the warp at its origin, as a whole, so it never bends.
const UP = new THREE.Vector3(0, 1, 0), yaw = new THREE.Quaternion();
const turnAt = (warp, x, z) => {
  const [dx, dz] = warp(x, z, []), [ex, ez] = warp(x + 1, z, []);
  return [dx, dz, -Math.atan2(ez - dz, 1 + ex - dx)];
};
function settle(g, warp) {
  const [dx, dz, a] = turnAt(warp, g.position.x, g.position.z);
  g.quaternion.premultiply(yaw.setFromAxisAngle(UP, a));
  g.position.x += dx;
  g.position.z += dz;
  g.userData.rigid = true; // mergeByMaterial leaves it unwarped
}

// The street's props (trees, lamps, benches, planters, bollards, stalls, cafe tables, corner props) are settled
// whole like the lots, so the market quarter's warp moves them with the street without squashing them, and so are the
// zebras' stripes (marked userData.whole), so they stay rectangles; other paint, kerbs and
// paving (under 0.3 m tall) and anything over 12 m across still bend with it. Food places (streets.js food) are
// moved to match: for each, place(x, z) gives the point the warp carries to where its settled prop now puts (x, z),
// and turn how far the prop turned (benches get the same), so people.js (which warps everyone point by point) puts people on its stools,
// behind its counter and in its queue.
function settleProps(root, warp, food, benches) {
  const bounds = new THREE.Box3(), size = new THREE.Vector3(), shift = [0, 0];
  for (const o of root.children) {
    if (o.userData.rigid) continue;
    bounds.setFromObject(o).getSize(size);
    if (o.userData.whole || (size.y >= 0.3 && Math.max(size.x, size.z) <= 12)) settle(o, warp);
  }
  const placer = (cx, cz) => { // for a prop settled at (cx, cz): [place, turn]
    const [dx, dz, a] = turnAt(warp, cx, cz), c = Math.cos(a), s = Math.sin(a);
    return [(x, z) => {
      const u = x - cx, v = z - cz, tx = cx + dx + u * c + v * s, tz = cz + dz - u * s + v * c;
      let qx = tx, qz = tz; // solve q + warp(q) = t; converges since the warp's slope stays under 1
      for (let k = 0; k < 8; k++) {
        warp(qx, qz, shift);
        qx = tx - shift[0];
        qz = tz - shift[1];
      }
      return [qx, qz];
    }, a];
  };
  for (const b of benches) [b.place, b.turn] = placer(b[0], b[1]); // a bench: its middle
  for (const f of food) {
    [f.place, f.turn] = placer(...(f.table ?? [f.x, f.z])); // a stool's prop is its table; a stall is its own
    const a = f.turn;
    if (f.kind === 'stool') {
      [f.x, f.z] = f.place(f.x, f.z);
      f.heading += a;
    }
    if (f.steam) [f.steam[0], f.steam[2]] = f.place(f.steam[0], f.steam[2]);
  }
}

// The plan buildCity draws from, shared with the headless tests (tests/js/harness.mjs): the street layout; the
// headquarters' site (headquarters.js: the snapshot's plan from schema 6, else picked per snapshot), whose 24 tiles are drawn as one campus with nothing else on them, and the
// mid street it straddles stopping at the campus (layout.cut), so streets.js paves it over; and the masterplan
// (masterplan.js, layout.plan), which the empty lots' dressing reads (tiles.js lotPlan).
export function cityPlan(snap) {
  const layout = cityLayout(snap), { n } = layout;
  let hq = snap.plan ? planSite(snap, layout) : hqSite(snap, layout, new Set(crossing(snap).corners));
  if (hq && ![...hq.tiles].every((i) => layout.openTile(i % n, Math.floor(i / n)))) hq = null; // not until the city reaches all of its site (ADR-0021)
  if (hq) layout.cut = hqCut(layout, hq);
  layout.plan = masterplan(snap, layout, hq);
  // The interchange is drawn only once it carries cars (021, round 3): no ramp is drawn that leads nowhere.
  if (layout.expressway && !carriesInterchange(layout)) layout.expressway = false;
  return { layout, hq };
}

// Headless callers can drain the same steps synchronously.
export function buildCity(kit, snap) {
  const steps = citySteps(kit, snap);
  let next = steps.next();
  while (!next.done) next = steps.next();
  return next.value;
}

// Report the stage about to start. Give the page a task boundary to paint
// progress, keeping the unfinished parts private until the last step returns.
export async function buildCityAsync(kit, snap, onProgress) {
  const steps = citySteps(kit, snap);
  // Chained timers can add a full timer tick to every batch on Windows.
  const { port1, port2 } = new MessageChannel();
  try {
    for (;;) {
      const next = steps.next();
      if (next.done) {
        onProgress?.(1, 'done');
        return next.value;
      }
      onProgress?.(...next.value);
      await new Promise((resolve) => {
        port1.onmessage = resolve;
        port2.postMessage(null);
      });
    }
  } finally {
    port1.close();
    port2.close();
  }
}

function* citySteps(kit, snap) {
  yield [0, 'streets'];
  const { layout, hq } = cityPlan(snap), { n, pos, inTown } = layout, root = new THREE.Group(), stages = landmarkStage(snap);
  const strips = new Map(); // shared shop models for this build
  const rails = snap.tiles.flatMap((t, i) => (t.k === 'rail' ? [[pos(i % n), pos(Math.floor(i / n))]] : []));
  const hqTiles = hq?.tiles ?? new Set();
  // The city lies straight: the market quarter's streets once wound (a district warp). Every builder still takes a
  // warp, (x, z, out) -> [dx, dz], now none.
  layout.towerStage = stages.tower; // the plaza's tower (streets.js), built in stages (ADR-0022)
  const warp = (x, z, out) => ((out[0] = out[1] = 0), out), streets = buildStreets(kit, layout, root);
  yield [0.2, 'interchange'];
  if (layout.expressway) buildInterchange(kit, root, layout, snap); // the highway in on a viaduct, its ramps on the road land
  const signature = signatureTowers(snap), heavy = heavyTowers(snap, layout, signature), shops = storefrontTiles(snap), towers = new Map(), near = surroundings(snap, layout), detail = new Map(); // sector -> centre

  // Parked cars for life.js parkedList, in the world: the plazas' (the ring road's bays are life.js trips').
  const parked = [];
  let flag = flagshipTower(snap, layout, signature, heavy); // -1 if none, or if it has no shaft to dress
  for (const i of hqTiles) {
    signature.delete(i);
    heavy.delete(i);
  }
  if (hqTiles.has(flag)) flag = -1;
  const courts = courtPlan(snap, layout, hq), standing = [], visitors = [], kiosks = []; // the HQ's court: each tile's dressing; where people stand on it (people.js)
  const lots = lotPlan(snap, layout, hq); // each empty lot's dressing (ADR-0012, amendment 2026-11-28)
  const cuts = layout.expressway ? blockCuts(layout).verge : []; // the verge left out where a landed ramp's lane runs (a sweep's closed sidewalk, a slip road low over it), and a metre either side
  const edgeInfo = edgeTiles(snap, layout); // the growing edge and the outskirts (edge.js), drawn with the desert
  root.add(buildEnds(kit, layout, edgeInfo.on)); // the built edge's corners and turning heads (ends.js)
  function recordKiosk(g) {
    const booth = g.children.find((o) => o.userData.booth || o.userData.kiosk);
    if (!booth) return;
    booth.updateWorldMatrix(true, true);
    const { min, max } = new THREE.Box3().setFromObject(booth);
    if (min.x <= max.x) kiosks.push([(min.x + max.x) / 2, (min.z + max.z) / 2, (max.x - min.x) / 2, (max.z - min.z) / 2]);
  }
  function buildLot(t, i) {
    const col = i % n, row = Math.floor(i / n);
    if (hqTiles.has(i)) return; // drawn as the headquarters, below
    if (unfinishedLot(layout, t, col, row)) return; // drawn unfinished, by edge.js
    if (t.k === 'park') return; // the tower's plaza, paved by streets.js; any other park is drawn whole below (parks.js)
    // Closed land (ADR-0021) is the desert's (desert.js): nothing of the city stands on it. The court waits for its
    // headquarters, the interchange's verge for the interchange.
    if (!layout.openTile(col, row) || (t.k === 'site' && !hq) || (t.k === 'road' && !layout.expressway)) return;
    const rand = rng(t.s), fw = footprint(t, rand);
    const sector = Math.floor(row / BLOCK) * (n / BLOCK) + Math.floor(col / BLOCK);
    // Each sector leans glass or concrete; about one building in four goes the other way.
    const concrete = ((sector * 7 + snap.seed) % 2 === 0) !== (rand() < 0.25);
    const family = t.k === 'house' && familyOf(t, near[i], !concrete);
    // The old town and the landmarks keep today's facade and massing.
    const keep = inTown(col, row) || signature.has(i) || heavy.has(i) || i === flag;
    const g = { house: () => building(kit, t, rand, fw, family, col + 2 * row, signature.has(i), massingVariant(col, row, snap.seed, family, keep), signature.has(i) || heavy.has(i) || i === flag), build: () => construction(kit, t.f, rand, t.on, fw),
      market: () => market(kit, rand, t.on, fw, t.s), plant: () => plantOn(kit, t), lot: () => emptyLot(kit, lots.get(i), lots.get(i).kind === 'parking' ? rand : rng(lotSeed(col, row, snap.seed) ^ 1), t.on),
      rail: () => railGround(kit), works: () => works(kit, rand, t.on), road: () => verge(kit, cuts.map((c) => c.map(([x, z]) => [x - pos(col), z - pos(row)]))),
      site: () => court(kit, rand, t.on, (col + 1) % HALF === 0, courts.get(i)) }[t.k](); // the HQ's own site tiles are skipped above
    // Perimeter blocks: lots on a street or alley push their building up to it, so streets get a continuous wall
    // and each quarter-block keeps a courtyard behind; inner lots sit anywhere on theirs.
    const [cx, cz] = [pos(col), pos(row)], slack = TILE - 1 - fw;
    const [dx, dz] = [frontage(col), frontage(row)], lot = new THREE.Group();
    lot.position.set(cx, 0, cz);
    // Its windows' light tones (facade.js): the tile, plus the building's lighting identity; 0 is anything outside a lot.
    // Then its facade variant, from its place alone.
    lot.userData.building = i + 1 + LOOK_STEP * (lightingIdentity(t, family, col, row, snap.seed, signature.has(i)) + facadeDetail(family, keep))
      + VARIANT_STEP * facadeVariant(col, row, snap.seed, family, keep);
    lot.add(g);
    root.add(lot);
    if (t.k === 'house') towers.set(i, g); // for the skybridges over streets, which meet their walls
    for (const [x, z, count] of g.userData.standing ?? []) standing.push({ sector, x: pos(col) + x, z: pos(row) + z, count }); // unwarped, as people.js takes them
    for (const [x, z, count] of g.userData.visitors ?? []) visitors.push({ sector, tile: i, x: pos(col) + x, z: pos(row) + z, count }); // at trucks and markets (people.js visitorPlan)
    if (TERRAIN.includes(t.k)) { // terrain fills its whole tile, square to the grid
      g.position.y = 0.18;
      settle(lot, warp);
      if (t.k === 'site') recordKiosk(g);
      return;
    }
    if (t.k === 'lot' && lots.get(i).kind !== 'parking') g.position.y = 0.18; // open ground and its props: square on the tile, as lotPlan's sides say (tiles.js emptyLot)
    else {
      g.position.set((dx ? dx / 2 : rand() - 0.5) * slack, 0.18, (dz ? dz / 2 : rand() - 0.5) * slack);
      g.rotation.y = Math.floor(rand() * 4) * (Math.PI / 2) + (inTown(col, row) ? (rand() - 0.5) * 0.2 : 0); // old town: a little askew
    }
    // A rotated podium may face into a strip or the next lot. Test the
    // portal including its hood after the building has its final transform.
    const entry = g.children.find((o) => o.name === 'shop entry');
    if (entry) {
      g.updateMatrix();
      const bounds = new THREE.Box3().setFromObject(entry); // entry relative to the podium
      bounds.applyMatrix4(g.matrix);
      const clear = (axis, side) => Math.max(-bounds.min[axis], bounds.max[axis]) < TILE / 2 &&
        (!side || (side > 0 ? bounds.max[axis] : -bounds.min[axis]) < TILE / 2 - 3.3);
      if (!clear('x', dx) || !clear('z', dz)) g.remove(entry);
    }
    if (shops.has(i)) {
      if (t.on) rand(); // what shopfronts would have drawn (its awning colour), so the rest of this tile is unchanged
      storefront(kit, lot, rng(t.s * 11 + 5), t.on, dx, dz);
    } else if (!['plant', 'lot', 'market'].includes(t.k)) shopfronts(kit, lot, t, rand, dx, dz, strips); // a market is its own shop
    if (signature.has(i)) {
      retrofit(kit, g, (k) => openAbove(snap, col, row, g.rotation.y, k), rng(t.s * 7 + 3)); // its own generator: other buildings keep theirs
      g.userData.landmark = 'signature';
    }
    if (heavy.has(i)) { // the same retrofit, held in an exoskeleton, with plant on the roof
      const clear = (k) => openAbove(snap, col, row, g.rotation.y, k), own = rng(t.s * 7 + 3), used = retrofit(kit, g, clear, own);
      if (used) {
        exoframe(g, clear, own, used);
        roofworks(kit, g, own);
        g.userData.landmark = 'heavy';
      } else heavy.delete(i); // no shaft to dress: it stays as it was, sign and all
    }
    if (i === flag) { // the flagship: its showcase face is the one that looks most toward the centre
      const turn = g.rotation.y, clear = (k) => openAbove(snap, col, row, turn, k);
      const toward = (k) => { // face k's outward direction in the world, against the way to the centre
        const [x, z] = [[1, 0], [0, 1], [-1, 0], [0, -1]][k];
        return -(x * Math.cos(turn) + z * Math.sin(turn)) * cx - (z * Math.cos(turn) - x * Math.sin(turn)) * cz;
      };
      if (!flagship(kit, g, clear, toward, rng(t.s * 13 + 7), t.on, CORPS[0])) flag = -1;
      else g.userData.landmark = 'flagship';
    }
    let small = false; // small parts are drawn only near the camera, merged per sector (a storefront has its own)
    lot.traverse((o) => {
      if (o.name === 'detail') small = o.userData.lod = sector;
      if (o.userData.strip) small = o.userData.strip.sector = sector;
    });
    if (small !== false && !detail.has(sector)) detail.set(sector, [pos(Math.floor(col / BLOCK) * BLOCK + BLOCK / 2), pos(Math.floor(row / BLOCK) * BLOCK + BLOCK / 2)]);
    settle(lot, warp);
    if (t.k === 'lot' || t.k === 'site') recordKiosk(g);
    for (const [x, z, color] of g.userData.parked ?? []) { // a plaza's cars, placed where the settled lot puts them
      lot.updateMatrixWorld(true);
      const at = g.localToWorld(new THREE.Vector3(x, 0.85, z)); // on its paving, 0.65 m up like the street's
      parked.push([at.x, at.z, lot.rotation.y + g.rotation.y, at.y, color]);
    }
    // Skybridge to the east neighbour in the same block when both are tall enough.
    const east = snap.tiles[i + 1];
    const linked = family === 'mega' && east?.f >= 16 ? 0.45 : 0.12; // megastructures link up more often
    if (t.k === 'house' && east?.k === 'house' && !hqTiles.has(i + 1) && col % HALF !== HALF - 1 && Math.min(t.f, east.f) >= 12 && rand() < linked) {
      const y = Math.min(t.f, east.f) * F * (0.4 + rand() * 0.2), [a, b] = [cx, pos(col + 1)];
      part(root, box(b - a, 3.2, 3.6, 1), kit.windows(2, t.on && east.on), (a + b) / 2, y, cz);
      if (t.on) part(root, box(b - a, 0.12, 0.12, 1), kit.glow(palette.neonCyan, 2), (a + b) / 2, y - 1.7, cz + 1.8);
      if (t.on) for (const x of [a + 6.5, b - 6.5]) warningLamp(kit, root, x, y - 1.7, cz - 1.85); // clearance lamps
    }
  }
  // One sector's worth at a time, still in snapshot order for the merge.
  for (let i = 0; i < snap.tiles.length; i++) {
    if (i % (BLOCK * BLOCK) === 0) yield [0.3 + 0.4 * i / snap.tiles.length, 'lots'];
    buildLot(snap.tiles[i], i);
  }
  yield [0.7, 'parks'];
  const parkLand = parkPlan(snap, layout, new Set([...hqTiles, ...snap.tiles.flatMap((t, i) => (layout.openTile(i % n, Math.floor(i / n)) ? [] : [i]))]));
  parks(kit, root, parkLand); // one per connected set of park tiles
  for (const a of parkLand.areas) for (const [x, z, count, y, tile] of a.visitors) { // on its squares and by its pond (people.js visitorPlan)
    const col = tile % n, row = Math.floor(tile / n);
    visitors.push({ sector: Math.floor(row / BLOCK) * (n / BLOCK) + Math.floor(col / BLOCK), tile, x, z, count, y, park: true });
  }
  yield [0.75, 'signs and crowns'];
  const bridges = bridgePairs(snap, layout, new Set([...signature, ...heavy, flag, ...hqTiles]), towers); // their machinery faces the streets
  for (const bridge of bridges) root.add(skybridge(kit, snap, bridge));
  billboards(kit, root, snap, towers);
  const askew = [...towers.keys()].filter((i) => inTown(i % n, Math.floor(i / n))); // turned a little: signs would not sit flush
  const signs = corpSigns(kit, root, snap, towers, new Set([...signature, ...heavy, flag, ...hqTiles, ...crossing(snap).houses, ...bridges.flatMap((b) => [b.a, b.b]), ...askew]));
  const crowned = crowns(snap, layout, towers, new Set([...signature, ...heavy, flag, ...[...signs].filter(([, k]) => k === 'crown').map(([i]) => i)]));
  streetProps(kit, root, snap, layout, streets.lamps);
  // The viaduct stands over open land only; trains run once all of it is there (ADR-0021).
  const viaduct = railway(kit, root, rails, streets.hi, layout.openAt), rail = rails.every(([x, z]) => layout.openAt(x, z)) ? viaduct : null;
  if (hq) { // a lot of its own, settled like any other; its windows corporate blue (lighting identity 1)
    const lot = new THREE.Group(), ref = [...hq.tiles].find((i) => snap.tiles[i].k === 'house') ?? [...hq.tiles][0], tower = buildHQ(kit, hq, snap.tiles[ref].on !== false, stages.hq);
    lot.position.set(hq.x, 0, hq.z);
    lot.userData.building = ref + 1 + LOOK_STEP;
    tower.position.y = 0.18;
    tower.rotation.y = hq.heading;
    lot.add(tower);
    root.add(lot);
    lot.traverse((o) => { if (o.name === 'detail') o.userData.lod = hq.sector; });
    if (!detail.has(hq.sector)) detail.set(hq.sector, [hq.x, hq.z]);
    settle(lot, warp);
  }
  detail.set('tower', [streets.hub.c, streets.hub.c]); // the tower's small parts (landmarks.js)
  settleProps(root, warp, streets.food, streets.benches);
  yield [0.8, 'merge'];
  const city = mergeByMaterial(root, warp);
  // Depth first: the facades are drawn once more, before everything, writing only depth (nudged back a hair so
  // the real pass still meets it), so the facade shader and every part behind a wall only run where they show.
  // Merged batches cannot be sorted front to back, and walls hid each other after paying for the shader.
  const depth = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  for (const m of [...city.children]) if (m.material.userData.facade) {
    const first = new THREE.Mesh(m.geometry, depth);
    first.renderOrder = -1;
    city.add(first);
  }
  yield [0.95, 'trees'];
  const trees = treeField(kit, root); // every street, plaza and park tree (trees.js), instanced
  if (trees) city.add(trees);
  city.userData.trees = trees;
  const details = city.userData.lods.map((g) => ({ group: g, at: detail.get(g.userData.lod) }));
  // Clear from the leaves up without a second array of every object in the city.
  function empty(o) {
    for (let i = 0; i < o.children.length; i++) empty(o.children[i]);
    o.children.length = 0;
  }
  return { edgeInfo, city, details, warp, rail, hub: streets.hub, roads: streets.roads, parked, lines: streets.lines, edge: streets.hi,
    benches: streets.benches, lamps: streets.lamps, food: streets.food, standing, visitors, kiosks, crowns: crowned, stages,
    // release(): empties the tree of parts as built before the merge. Nothing draws them once merged, but closures handed
    // out here (warp, roads.openGate) share this function's context, which holds that tree, so its meshes would live as
    // long as the page. main.js calls it once the city is built; the tests that walk the tree (crowns) do not.
    release: () => empty(root),
    gateRoad: layout.gateRoad, // the young link, from the open city (streets.js roadNet), until the interchange carries cars
    expressway: layout.expressway, // whether the interchange is drawn (cityPlan: only once it carries cars)
    // hq: the headquarters in use, for its eye, hovercars and people (main.js); none while it is being built (ADR-0022).
    hq: hq && stages.hq === 3 && { x: hq.x, z: hq.z, heading: hq.heading, sector: hq.sector, street: hq.street } };
}

// Where the headquarters' campus covers the mid street it straddles: that corridor, along the axis it runs, over
// the campus's depth. Returns layout.cut(l, axis, v).
export function hqCut({ pos, mids }, hq) {
  const along = hq.heading === 0 || hq.heading === Math.PI ? 'z' : 'x'; // the mid street runs from the front street back
  const deep = hq.cells.map(([c, r]) => (along === 'z' ? r : c)), sector = Math.floor((along === 'z' ? hq.cells[0][0] : hq.cells[0][1]) / BLOCK);
  const [v0, v1] = [pos(Math.min(...deep)) - TILE / 2, pos(Math.max(...deep)) + TILE / 2];
  return (l, axis, v) => l === mids[sector] && axis === along && v > v0 && v < v1;
}

// What is around each tile that never changes, for the building family rules (families.js familyOf): industry
// (the old works or the railway within 2 tiles), a park within 3, the centre within 8 or 14 tiles, and whether it
// is in the old town.
export function surroundings({ size: n, tiles }, { inTown }) {
  const c = n / 2;
  const any = (i, r, test) => {
    const [x, y] = [i % n, Math.floor(i / n)];
    for (let v = Math.max(0, y - r); v <= Math.min(n - 1, y + r); v++) {
      for (let u = Math.max(0, x - r); u <= Math.min(n - 1, x + r); u++) if (test(tiles[v * n + u])) return true;
    }
    return false;
  };
  return tiles.map((t, i) => {
    const [x, y] = [i % n, Math.floor(i / n)], ring = Math.max(Math.abs(x + 0.5 - c), Math.abs(y + 0.5 - c));
    return { oldTown: inTown(x, y), centre: ring <= 8, inner: ring <= 14,
      industry: any(i, 2, (o) => o.k === 'works' || o.k === 'rail'), park: any(i, 3, (o) => o.k === 'park') };
  });
}

// Signature towers: the tallest, then the next tallest at least 12 tiles from those picked, up to three (ties to
// the first in row order), so they mark different parts of the skyline. Returns their tile indices.
function signatureTowers({ size: n, tiles }) {
  const picked = new Set();
  const far = (i, j) => Math.max(Math.abs((i % n) - (j % n)), Math.abs(Math.floor(i / n) - Math.floor(j / n))) >= 12;
  const tall = tiles.flatMap((t, i) => (t.k === 'house' && t.f >= TALL ? [i] : []));
  for (const i of tall.sort((a, b) => tiles[b].f - tiles[a].f || a - b)) {
    if (picked.size === 3) break;
    if ([...picked].every((j) => far(i, j))) picked.add(i);
  }
  return picked;
}

// Heavy towers: up to five buildings on a main street (a lot on a sector's edge), 16 floors or more, outside the
// old town (askew) and off the busiest crossing (its billboards), each at least 10 tiles from the others and from
// the signature towers, so they spread along the streets. The most prominent first: the most wall standing clear
// of the neighbouring roofs, summed over the four sides, so their add-ons have room and show from the air. They get
// the signature towers' industrial retrofit plus an exoskeleton and rooftop plant (landmarks.js), and no corporate
// sign or skybridge.
function heavyTowers(snap, { inTown }, signature) {
  const { size: n, tiles } = snap, at = (i) => [i % n, Math.floor(i / n)], picked = new Set(), corner = new Set(crossing(snap).houses);
  const far = (i, j) => Math.max(Math.abs(at(i)[0] - at(j)[0]), Math.abs(at(i)[1] - at(j)[1])) >= 10;
  const main = (i) => at(i).some((v) => v % BLOCK === 0 || v % BLOCK === BLOCK - 1);
  const ok = (t, i) => t.k === 'house' && t.f >= 16 && main(i) && !signature.has(i) && !corner.has(i) && !inTown(...at(i));
  const clear = (i) => [0, 1, 2, 3].reduce((sum, k) => sum + Math.max(0, tiles[i].f * F - openAbove(snap, ...at(i), 0, k)), 0);
  const score = new Map(tiles.flatMap((t, i) => (ok(t, i) ? [[i, clear(i)]] : [])));
  for (const i of [...score.keys()].sort((a, b) => score.get(b) - score.get(a) || a - b)) {
    if (picked.size === 5) break;
    if ([...picked, ...signature].every((j) => far(i, j))) picked.add(i);
  }
  return picked;
}

// The flagship tower (landmarks.js flagship): the tallest building of 16 floors or more on a main street within 3
// tiles of the centre (where the boulevards meet at the plaza), ties to the first in row order, that is no
// signature or heavy tower, not on the busiest crossing and outside the old town. Its tile index, or -1.
function flagshipTower(snap, { inTown }, signature, heavy) {
  const { size: n, tiles } = snap, c = n / 2, corner = new Set(crossing(snap).houses);
  let best = -1;
  tiles.forEach((t, i) => {
    const [col, row] = [i % n, Math.floor(i / n)];
    if (t.k !== 'house' || t.f < 16 || signature.has(i) || heavy.has(i) || corner.has(i) || inTown(col, row)) return;
    if (Math.max(Math.abs(col + 0.5 - c), Math.abs(row + 0.5 - c)) > 3 || ![col, row].some((v) => v % BLOCK === 0 || v % BLOCK === BLOCK - 1)) return;
    if (best < 0 || t.f > tiles[best].f) best = i;
  });
  return best;
}

// Storefront tiles: the buildings on the corners where the boulevard (through the centre) meets the next full
// street toward the opening view, or the one the other way if that crossing has fewer than three. Up to three.
export function storefrontTiles(snap) {
  return new Set(crossing(snap).houses.slice(0, 3));
}

// The busiest crossing: where the boulevard meets the next full street toward the opening view, or the one the
// other way if that has fewer than three corner buildings. { corners, houses }: its four corner tiles and those of
// them that are buildings (tile indices, row order). Its storefronts, billboards and street props are here.
export function crossing({ size: n, tiles }) {
  const mid = n / BLOCK / 2;
  for (const k of [mid + 2, mid - 2]) {
    const corners = [mid * BLOCK - 1, mid * BLOCK].flatMap((col) => [k * BLOCK - 1, k * BLOCK].map((row) => row * n + col));
    const houses = corners.filter((i) => tiles[i]?.k === 'house');
    if (houses.length >= 3) return { corners, houses };
  }
  return { corners: [], houses: [] };
}

// The street-prop kit (tools/blender/street_props.py) on the busiest crossing's four corner sidewalks, three a
// corner. Each corner has a traffic sign or a camera pole by its kerb, set back from the crosswalk, and two of a
// vending machine, a delivery locker, an electrical cabinet and a utility pedestal along its sidewalks. They stand
// in a strip along the kerb, the walkway clear behind them, each one sliding along its sidewalk to clear a lamp.
// Machines face the walkway; signs face the traffic coming to the crossing; cameras look across it.
const PROPS = { vending: 0.8, sign: 0.3, cabinet: 0.5, camera: 0.3, locker: 0.7, utility: 0.6 }; // depth (m)
const CORNERS = [[['a', 3.8, 'sign'], ['a', 9, 'vending'], ['b', 10, 'cabinet']], [['b', 3.8, 'camera'], ['a', 10, 'locker'], ['b', 16, 'utility']],
  [['a', 3.8, 'sign'], ['b', 9, 'vending'], ['a', 15, 'cabinet']], [['b', 3.8, 'camera'], ['b', 10, 'locker'], ['a', 9, 'utility']]];
function streetProps(kit, root, snap, { pos, n, lines, openTile }, lamps) {
  // The boulevard's sidewalk (along z, so its kerb is out along x) and the cross street's (a main street).
  const { tiles } = snap, kx = TILE / 2 + lines[lines.length >> 1].side, kz = TILE / 2 + STREETS.street.side, rand = rng(snap.seed * 43 + 1);
  crossing(snap).corners.forEach((i, k) => {
    const [col, row] = [i % n, Math.floor(i / n)], [dx, dz] = [frontage(col), frontage(row)], [cx, cz] = [pos(col), pos(row)];
    const lit = tiles[i].on !== false, base = kit.industrial(lit);
    for (const [side, from, kind] of CORNERS[k]) {
      // Side a runs along the boulevard (along z), b along the cross street (along x); `from` the corner's kerb.
      const back = (side === 'a' ? kx : kz) - 0.5 - PROPS[kind] / 2; // its centre, in from the kerb
      const at = (d) => (side === 'a' ? [cx + dx * back, cz + dz * (kz - d)] : [cx + dx * (kx - d), cz + dz * back]);
      let d = from;
      while (lamps.some(([x, z]) => Math.hypot(x - at(d)[0], z - at(d)[1]) < 2.2)) d += 1.5;
      const [x, z] = at(d), out = side === 'a' ? [dx, 0] : [0, dz]; // toward the street
      const face = kind === 'sign' ? (side === 'a' ? [0, -dz] : [-dx, 0]) // the traffic coming in
        : kind === 'camera' ? [dx, dz] : [-out[0], -out[1]]; // across the crossing; else the walkway
      const message = pick(rand, MESSAGES); // every prop draws one, so the signs' messages stay put
      if (!openTile(col, row)) continue; // no sidewalk there yet (ADR-0021)
      const g = kit.foldDetail(kit.model(`prop_${kind}`, { ...base, panel: lit ? kit.message(message) : base.dark }), [base.dark]);
      g.rotation.y = Math.atan2(face[0], face[1]); // its front (+z) toward face
      g.position.set(x, 0.18, z); // on the raised sidewalk
      root.add(g);
    }
  });
}

// Tower g's wall toward dir (+1 or -1) along axis between heights y0 and y1, measured from its parts: the
// frontmost one at least `wide` m across and 2 m deep that covers those heights (so signs and balconies don't
// count), as { front, lo, hi }: where its face is along axis, and its extent across. null if none, or if a part
// marked proud (families.js rooms: a massing's piece standing out of a wider wall) stands in front of it there.
// A proud part is never a wall itself: it can stand behind other parts at some heights.
const bounds = new THREE.Box3();
export function wallOf(g, axis, dir, y0, y1, wide) {
  const side = axis === 'x' ? 'z' : 'x', proud = [];
  let best = null;
  g.updateWorldMatrix(true, true);
  g.traverse((o) => {
    if (!o.isMesh) return;
    bounds.setFromObject(o);
    if (o.userData.proud) {
      if (bounds.min.y < y1 && bounds.max.y > y0) proud.push({ front: dir > 0 ? bounds.max[axis] : bounds.min[axis], lo: bounds.min[side], hi: bounds.max[side] });
      return;
    }
    if (bounds.min.y > y0 + 0.2 || bounds.max.y < y1 || bounds.max[side] - bounds.min[side] < wide || bounds.max[axis] - bounds.min[axis] < 2) return;
    const front = dir > 0 ? bounds.max[axis] : bounds.min[axis];
    if (!best || (front - best.front) * dir > 0) best = { front, lo: bounds.min[side], hi: bounds.max[side] };
  });
  return best && proud.some((p) => (p.front - best.front) * dir > 0.05 && p.lo < best.hi - 0.05 && p.hi > best.lo + 0.05) ? null : best;
}

// Billboards (tools/blender/billboards.py) on the corner towers of the busiest crossing, facing its streets: the
// tallest gets a tower sign on its boulevard side and a blade on the other, the next a wide board, the next a
// tower sign, the last a blade, each near the corner and only where the wall there is big enough. Each carries an
// ad for an invented brand (BRANDS): its product drawn on the display. Dark in a blackout.
// w and h: each one's size over its frame; need: the wall it needs across (its display and brackets); y: where it
// hangs (its model's origin), low: how far below that it reaches (the tower sign's service platform).
const BOARDS = { tower: { w: 5.2, h: 12.7, need: 4, y: 9, low: 1.6 }, wide: { w: 7.4, h: 5.8, need: 6.6, y: 9, low: 0.1 },
  blade: { w: 1.2, h: 7.3, need: 1.5, y: 10, low: 0.15 } };
const PIXELS = { tower: [256, 1024], wide: [384, 448], blade: [256, 1280] }; // each display's shape, for its poster
function billboards(kit, root, snap, towers) {
  const { size: n, tiles } = snap, rand = rng(snap.seed * 41 + 3), brands = [...BRANDS];
  const corners = crossing(snap).houses.filter((i) => towers.has(i)).sort((a, b) => tiles[b].f - tiles[a].f || a - b);
  const used = new Set(); // tile and face, so a board that moves to a tower's other face never lands on another
  for (const [k, planned, kind] of [[0, 'x', 'tower'], [0, 'z', 'blade'], [1, 'z', 'wide'], [2, 'z', 'tower'], [3, 'x', 'blade']]) {
    const { w, h, need, y, low } = BOARDS[kind];
    // Its planned tower and face, else that tower's other street face, else the other corner towers' free faces:
    // the first wall there big enough for it.
    const tries = [...new Set([corners[k], ...corners])].filter((i) => i !== undefined)
      .flatMap((i) => [planned, planned === 'x' ? 'z' : 'x'].map((axis) => [i, axis]));
    const [i, axis, dir, wall] = tries.map(([i, axis]) => {
      const dir = frontage(axis === 'x' ? i % n : Math.floor(i / n));
      const wall = dir && !used.has(i + axis) && wallOf(towers.get(i), axis, dir, y - low, y + h, need);
      return [i, axis, dir, wall];
    }).find(([, , , wall]) => wall) ?? [];
    if (!wall) continue;
    used.add(i + axis);
    const [col, row] = [i % n, Math.floor(i / n)], toward = frontage(axis === 'x' ? row : col); // which end of the wall is at the corner
    const across = wall.hi - wall.lo < w + 1 ? (wall.lo + wall.hi) / 2 : toward > 0 ? wall.hi - w / 2 - 0.6 : wall.lo + w / 2 + 0.6;
    const base = kit.industrial(tiles[i].on), ad = (b) => (tiles[i].on ? kit.poster(...b, ...PIXELS[kind]) : base.dark);
    const draw = () => brands.splice(Math.floor(rand() * brands.length), 1)[0] ?? BRANDS[0]; // each brand once
    const first = draw(), second = kind === 'wide' ? draw() : first;
    const g = kit.foldDetail(kit.model(`billboard_${kind}`, { ...base, ad: ad(first), ad2: ad(second) }), [base.dark]);
    g.rotation.y = outward(axis, dir); // its display out to the street
    g.position.set(axis === 'x' ? wall.front : across, y, axis === 'x' ? across : wall.front);
    g.userData.rigid = true;
    root.add(g);
  }
}

// Large corporate signs (tools/blender/corp_signs.py) on prominent towers: the tallest of 14+ floors, at least
// SPREAD tiles apart, never on a tower in `skip` (the billboard crossing, signature towers, skybridge ends, the old
// town), and in place of the tower's own banner or wall projection (tiles.js dress). Each
// gets a crown on the roof line, a pylon high on a street wall or a band across one lower down (stepped by tower,
// so they sit at different heights and neighbours differ), else the next kind that fits its measured wall. Each carries an invented corporation (CORPS): its
// deep red mark and cold-white name, and a muted amber info display. Dark in a blackout. Returns tile -> kind.
// w: the wall it needs across; low and high: how far below and above its origin it reaches; face and info: each
// display's pixels.
const SIGNS = {
  crown: { w: 8.6, low: 4, high: 0, face: [512, 256], info: [448, 80] },
  pylon: { w: 5.4, low: 0, high: 18, face: [256, 1024], info: [272, 120] },
  band: { w: 9.4, low: 2, high: 4.6, face: [768, 224], info: [432, 64] },
};
const SPREAD = 6, COUNT = 16, ORDER = ['crown', 'pylon', 'band'];
function corpSigns(kit, root, { size: n, tiles }, towers, skip) {
  const picked = [], kinds = new Map();
  const ids = [...towers.keys()].filter((i) => tiles[i].f >= 14 && !skip.has(i)).sort((a, b) => tiles[b].f - tiles[a].f || a - b);
  for (const i of ids) {
    if (picked.length >= COUNT) break;
    const [col, row] = [i % n, Math.floor(i / n)];
    if (picked.some((j) => Math.max(Math.abs((j % n) - col), Math.abs(Math.floor(j / n) - row)) < SPREAD)) continue;
    const H = tiles[i].f * F + 0.18; // its roof line
    let hit = null;
    for (let k = 0; k < ORDER.length && !hit; k++) {
      const kind = ORDER[(col + 2 * row + k) % ORDER.length], s = SIGNS[kind];
      const y = kind === 'crown' ? H : kind === 'pylon' ? Math.max(8, H * 0.55 - 9) : Math.max(10, H * 0.3);
      for (const axis of ['x', 'z']) {
        const dir = frontage(axis === 'x' ? col : row);
        const wall = dir && wallOf(towers.get(i), axis, dir, y - s.low, kind === 'crown' ? H - 0.6 : y + s.high, s.w);
        if (wall) { hit = [kind, s, y, axis, dir, wall]; break; }
      }
    }
    if (!hit) continue;
    const banners = [];
    towers.get(i).traverse((o) => { if (o.name === 'banner') banners.push(o); });
    for (const o of banners) o.removeFromParent();
    const [kind, s, y, axis, dir, wall] = hit, on = tiles[i].on, [name, line, mark, lines] = CORPS[picked.length % CORPS.length];
    const base = kit.industrial(on), across = (wall.lo + wall.hi) / 2;
    const g = kit.foldDetail(kit.model(`corp_${kind}`, { ...base, panel: kit.mat('rusty_painted_metal', palette.gunmetal),
      face: on ? kit.corp(name, line, mark, ...s.face) : base.dark, info: on ? kit.display(lines, ...s.info) : base.dark }), [base.dark]);
    g.rotation.y = outward(axis, dir); // its displays out to the street
    g.position.set(axis === 'x' ? wall.front : across, y, axis === 'x' ? across : wall.front);
    g.userData.rigid = true;
    root.add(g);
    picked.push(i);
    kinds.set(i, kind);
  }
  return kinds;
}

// Two skybridges over main streets (skybridge below): the pairs of towers facing each other across one with the
// most floors between them, both 16 floors or more, outside the market quarter and not signature
// towers (their machinery faces the streets), whose walls a corridor can meet (meet), the second at least 16 tiles
// from the first. Each is { a, b, axis, y, u0, u1, across }: tile a on the low side, b across the street, the
// bridge running along axis at floor height y from a's wall at u0 to b's at u1, centred on `across`.
function bridgePairs({ size: n, tiles }, { inMarket, pos }, signature, towers) {
  const ok = (i) => tiles[i].k === 'house' && towers.has(i) && tiles[i].f >= 16 && !signature.has(i) && !inMarket(i % n, Math.floor(i / n)); // towers: built (not on closed land)
  const pairs = [];
  for (let k = 1; k < n / BLOCK; k++) {
    for (let r = 0; r < n; r++) {
      const [c, d] = [k * BLOCK - 1, k * BLOCK];
      for (const [axis, a, b] of [['x', r * n + c, r * n + d], ['z', c * n + r, d * n + r]]) {
        if (ok(a) && ok(b)) pairs.push({ a, b, axis, f: Math.min(tiles[a].f, tiles[b].f) });
      }
    }
  }
  const at = (i) => [i % n, Math.floor(i / n)], picked = [];
  for (const p of pairs.sort((p, q) => q.f - p.f || p.a - q.a)) {
    if (picked.length === 2) break;
    if (!picked.every((q) => Math.max(...at(p.a).map((v, j) => Math.abs(v - at(q.a)[j]))) >= 16)) continue;
    const along = (i) => pos(p.axis === 'x' ? i % n : Math.floor(i / n)), fit = meet(towers, p, along);
    if (fit) picked.push({ ...p, ...fit });
  }
  return picked;
}

// Where a corridor between towers a and b meets both: at the floor about 40% of the lower one's height, each
// tower's wall toward the street there, measured from its parts (anything at least 4.6 m wide and 2 m deep that
// covers the corridor's height, so signs and balconies don't count), set back at most 4 m from its lot's street
// edge, and the two walls overlapping by the corridor's width or more. null if they don't.
function meet(towers, { a, b, axis, f }, along) {
  const y = 0.18 + Math.round(f * 0.4) * F;
  const wall = (i, dir) => {
    const best = wallOf(towers.get(i), axis, dir, y, y + 3.2, 4.6);
    return best && (along(i) + dir * (TILE - 1) / 2 - best.front) * dir <= 4 ? best : null;
  };
  const [wa, wb] = [wall(a, 1), wall(b, -1)];
  if (!wa || !wb) return null;
  const [lo, hi] = [Math.max(wa.lo, wb.lo), Math.min(wa.hi, wb.hi)];
  return hi - lo >= 4.6 ? { y, u0: wa.front, u1: wb.front, across: (lo + hi) / 2 } : null;
}

// An enclosed corridor from tower a to tower b over the street between them, from the Blender modules
// (tools/blender/skybridge.py): an end portal at each tower's wall (meet), then 4 m bays, every third with a
// small window, stretched to fit. Lit inside unless either tower is blacked out.
function skybridge(kit, { tiles }, { a, b, axis, y, u0, u1, across }) {
  const roles = kit.industrial(tiles[a].on && tiles[b].on), { dark } = roles;
  const g = new THREE.Group();
  const piece = (name, u, turn = 0, stretch = 1) => {
    const m = kit.foldDetail(kit.model(name, roles), [dark]);
    m.position.x = u;
    m.rotation.y = turn;
    m.scale.x = stretch;
    g.add(m);
  };
  piece('skybridge_end', u0);
  piece('skybridge_end', u1, Math.PI);
  const span = u1 - u0 - 2.1, bays = Math.max(1, Math.round(span / 4)), bay = span / bays; // between the portals' rings
  for (let k = 0; k < bays; k++) piece(k % 3 === 1 ? 'skybridge_window' : 'skybridge_bay', u0 + 1.05 + (k + 0.5) * bay, 0, bay / 4);
  g.position.set(axis === 'x' ? 0 : across, y, axis === 'x' ? across : 0);
  g.rotation.y = axis === 'x' ? 0 : -Math.PI / 2; // the span along x, or turned to run along z
  g.userData.rigid = true;
  return g;
}

// How high (m) the building next to face k (+x, +z, -x, -z, before the building's turn by `turn`) of the tile at
// col, row stands: 0 where that face looks onto a main street or off the map, else the neighbour's roof.
function openAbove({ size: n, tiles }, col, row, turn, k) {
  const [lx, lz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][k];
  const dx = Math.round(lx * Math.cos(turn) + lz * Math.sin(turn)), dz = Math.round(lz * Math.cos(turn) - lx * Math.sin(turn));
  const inner = (i) => i >= BLOCK && i < n - BLOCK; // its sector's mid street is a street, not an alley
  const street = (i, d) => (d > 0 ? i % BLOCK === BLOCK - 1 || (inner(i) && i % BLOCK === HALF - 1) : d < 0 && (i % BLOCK === 0 || (inner(i) && i % BLOCK === HALF)));
  if (street(col, dx) || street(row, dz)) return 0;
  const [u, v] = [col + dx, row + dz];
  if (u < 0 || v < 0 || u >= n || v >= n) return 0;
  return tiles[v * n + u].k === 'rail' ? 28 : (tiles[v * n + u].f ?? 0) * F; // rail: keep clear of the station's roof
}

// Which side of its quarter-block a tile row or column faces: -1 or 1 on the edge, 0 inside.
export const frontage = (i) => (i % HALF === 0 ? -1 : i % HALF === HALF - 1 ? 1 : 0);

// A one-storey strip of shops along each street side of the lot, the full lot wide, so neighbouring strips join
// into a street wall even where the buildings above are narrow. Each side is one of the Blender strips
// (tools/blender/shop_strips.py: shutter stalls, a food counter, a framed glass front, an arcade) or, four times in
// ten, the plain lit strip: a canopy STRIP_CANOPY m deep with a fascia and its light under it, a dark base course and a
// capped parapet, all dark steel. Construction sites get a site hoarding instead.
export const STRIP_CANOPY = 1.7;
const STRIPS = ['stalls', 'counter', 'frame', 'arcade'];
// Both the renderer and the pavement clearance index need the same bay,
// including the compressed return on a corner. Consume strip decoration
// choices here so the second side always has the same seed sequence.
export function* shopFaces(t, dx, dz) {
  const site = t.k === 'build', own = rng(t.s * 17 + 9);
  const cut = !site && dx && dz ? 1.8 : 0;
  for (const [axis, s, side] of [['x', dx, dz], ['z', dz, dx]]) {
    if (!s) continue;
    const kind = !site && own() >= 0.4 && pick(own, STRIPS);
    const offset = cut ? -side * 1.75 : t.s % 2 ? 1.75 : -1.75;
    const decor = kind && [pick(own, [3, 3, 6]), pick(own, WORDS), pick(own, WARM)];
    yield { axis, s, kind, offset, scale: (TILE - cut) / TILE, shift: -side * cut / 2, decor };
  }
}

export function shopfronts(kit, lot, t, rand, dx, dz, strips) {
  const site = t.k === 'build', [h, d] = site ? [2.4, 0.3] : [4.5, 3];
  const wall = site ? kit.steel(palette.gunmetal, 0.8) : kit.windows(3, t.on, true, 'shop');
  const awning = t.on && !site && kit.glow(pick(rand, WARM), 1.2);
  const at = TILE / 2 - 0.3 - d / 2;
  // The wall is 0.3 m inside the lot. Reserve the shared corner through
  // the deepest recess (arcade, 1.4 m). Keep the other end on the lot line.
  const cut = !site && dx && dz ? 1.8 : 0;
  if (cut) {
    const width = cut - 0.3, centre = TILE / 2 - 0.3 - width / 2;
    part(lot, box(width, h + 0.1, width, 0), kit.steel(palette.graphite, 0.4),
      dx * centre, 0.18 + (h + 0.1) / 2, dz * centre);
  }
  // x-facing strips are a hair lower than z-facing ones so their roofs never fight at the corner.
  for (const { axis, s, kind, offset, scale, shift, decor } of shopFaces(t, dx, dz)) {
    const root = cut ? new THREE.Group() : lot;
    if (cut) {
      const alongAxis = axis === 'x' ? 'z' : 'x';
      root.scale[alongAxis] = scale;
      root.position[alongAxis] = shift;
      lot.add(root);
    }
    if (kind) {
      root.add(strip(kit, kind, t.on, decor, axis, s, at + d / 2, strips));
      continue;
    }
    const tall = axis === 'z' ? 0.1 : 0;
    // Stop the window shader wrapping onto the exposed end by a recessed neighbour.
    const length = !site ? TILE - 0.16 : TILE;
    if (length < TILE) for (const end of [-1, 1]) {
      const cap = axis === 'x' ? box(d, h, 0.08, 0) : box(0.08, h + tall, d, 0);
      const edge = end * (TILE / 2 - 0.04);
      part(root, cap, kit.steel(palette.graphite, 0.4), axis === 'x' ? s * at : edge,
        0.18 + (h + tall) / 2, axis === 'z' ? s * at : edge);
    }
    if (axis === 'x') part(root, box(d, h, length, 0), wall, s * at, 0.18 + h / 2, 0);
    else part(root, box(length, h + tall, d, 0), wall, 0, 0.18 + (h + tall) / 2, s * at);
    if (site) continue;
    const along = (w, hh, out, y, mat, o) => (axis === 'x' ? part(root, box(out, hh, w, 0), mat, s * o, y, 0) : part(root, box(w, hh, out, 0), mat, 0, y, s * o));
    const dark = kit.steel(palette.graphite, 0.5), fore = at + d / 2;
    shopEntry(kit, root, t.on, axis === 'x' ? s * fore : offset, 0.18,
      axis === 'z' ? s * fore : offset, outward(axis, s));
    along(TILE - 0.6, 0.26, STRIP_CANOPY, h - 0.75, dark, fore + STRIP_CANOPY / 2); // the canopy
    along(TILE - 0.6, 0.4, 0.07, h - 0.82, dark, fore + STRIP_CANOPY); // its fascia
    along(TILE, 0.5, 0.08, 0.43, kit.steel(palette.charcoal, 0.6), fore + 0.04); // the base course
    along(TILE, 0.22, d + 0.14, 0.18 + h + tall + 0.11, kit.steel(palette.graphite, 0.4), at); // the parapet's cap
    if (awning) along(TILE - 1, 0.06, 0.12, h - 0.9, awning, fore + STRIP_CANOPY - 0.1); // the light under the fascia
  }
}

// One Blender shop strip with its front (the model's +z) on the street side s of axis, `front` metres out.
function strip(kit, kind, lit, [variant, word, color], axis, s, front, strips) {
  const shopwall = kit.windows(variant, lit, true, 'shop');
  const sign = lit ? kit.sign(word, color) : null;
  const key = kind + (lit ? 'On' : 'Off');
  let g;
  if (strips) {
    // Only the shopwall and sign vary within one kind and power state.
    // Hold the folded model once and bake placements in the normal lot order.
    if (!strips.has(key)) {
      const model = stripModel(kit, kind, lit, shopwall, sign);
      model.updateMatrixWorld(true);
      const parts = [];
      model.traverse((o) => {
        if (o.isMesh) parts.push({ mesh: o, detail: o.parent.name === 'detail' });
      });
      strips.set(key, parts);
    }
    g = new THREE.Group();
    g.userData.strip = { parts: strips.get(key), shopwall, sign };
  } else g = stripModel(kit, kind, lit, shopwall, sign);
  g.rotation.y = outward(axis, s);
  g.position.set(axis === 'x' ? s * front : 0, 0.18, axis === 'x' ? 0 : s * front);
  if (axis === 'z') g.scale.y = 1.02; // as the plain strips: z-facing roofs a hair higher
  return g;
}

function stripModel(kit, kind, lit, shopwall, sign) {
  const base = kit.industrial(lit), { dark } = base;
  const g = kit.model(`shop_${kind}`, { ...base, shopwall, sign: sign ?? dark });
  if (kind === 'stalls' || kind === 'frame') {
    // Move the sign and its backing together on the cloned model only.
    // Stalls have 0.10 m piers in front of the original 0.07 m sign.
    // The frame blade's lower edge also intersects its pitched canopy.
    const backing = kind === 'stalls' ? 'detail_dark' : 'dark';
    for (const name of ['sign', backing]) {
      const panel = g.getObjectByName(name);
      if (!panel) continue;
      if (kind === 'stalls') panel.position.z += 0.09;
      else { panel.position.y += 0.75; panel.position.z += 0.18; }
    }
    if (kind === 'frame') part(g, box(0.18, 0.18, 0.68, 0), dark, 4.3, 4.42, 0);
  }
  return kit.foldDetail(g, [dark]);
}

// Footprint width from the style seed: low-rises are small, towers fill most of their lot.
function footprint(t, rand) {
  if (!['build', 'house', 'market'].includes(t.k)) return 12;
  const [lo, hi] = t.k === 'market' ? [9, 11] : t.f < 6 ? [7.5, 10.5] : t.f < TALL ? [9.5, 12.5] : [11, 12.5];
  return lo + rand() * (hi - lo);
}
