// The corporate headquarters (ADR-0007): IKARO's twin monoliths near the centre, on a block of 4 x 3 tiles that
// straddles a sector's service alley, drawn in their place. Modelled in Blender (tools/blender/headquarters.py,
// ADR-0005) as modules stacked here: each tower's gateway base, armoured shafts (one with a landing terrace), the link
// level where the glass skybridge meets it, a level of vehicle hangars and an armoured roof; the plaza across both
// fronts; the skybridge over the gap. eye.js floats the holographic eye in the gap, aircars.js flies the corporation's
// hovercars to the terraces and hangars, and people.js brings people through the doors, across the bridge and onto
// the terraces.
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, part } from './geometry.js';
import { kitPart, towerCrane, worksRoles } from './parts.js';
import { BLOCK, CORPS, HALF, HUB } from './world.js';

const KINDS = ['base', 'shaft_a', 'shaft_b', 'link', 'hangar', 'roof'];
export const HQ_MODELS = ['hq_plaza', 'hq_bridge', ...KINDS.flatMap((k) => [`hq_${k}_l`, `hq_${k}_r`])];
const CORP = CORPS.find(([name]) => name === 'IKARO');

// The layout, in the site's frame (u across its front, w out toward the street, y up; metres from its centre), as
// built in Blender: the site's half extents; the towers' centres (u = +-TOWER[0], w = TOWER[1]), their inner faces
// (the gap is |u| < GAP) and their fronts (w = front); each tower's stack of modules (kind, foot); the skybridge (its deck's height and its sides
// across w); the landing terraces (one at the front of each tower: deck height, pad centre w); the hangar bays (two in
// each tower's outer face: floor height, centres w, depth into the tower); and the eye's centre and size (it floats
// just ahead of the fronts, so it can be wider than the gap without touching either tower).
export const HQ = Object.freeze({
  half: [44.5, 28], TOWER: [24, -8], GAP: 9, front: 10, top: 150,
  stack: [['base', 0], ['shaft_a', 28], ['shaft_b', 52], ['link', 76], ['hangar', 88], ['shaft_a', 112], ['roof', 136]],
  bridge: { y: 77, w: [-9, 3] },
  terrace: { y: 52.8, w: 15.5 },
  hangar: { y: 94, w: [-16, 0], depth: 9, face: 39 },
  eye: { y: 118, w: 16.5, scale: 2.15 },
});

// The site: of every sector's four sides, the 6 x 4 block of tiles straddling its middle alley on that side (three
// tiles either side of the alley, four deep from the main street, to the cross alley), if every one is a house, an
// empty lot or a building site (nothing the city needs: no market, plant, park, rail or works), outside the old
// town and the market quarter, clear of the tower's plaza and of `avoid` (tile indices): nearest the centre, then with the most floors.
// Returns null if there is none, else { tiles, x, z, heading, street, floors, sector }: the 24 tile indices, the
// block's centre (unwarped), the turn that points the site's front (+w) at the street, how far out the street's
// centre line is (w), the tallest of them and the sector.
const BUILDABLE = new Set(['house', 'lot', 'build']);
export function hqSite(snap, { n, pos, inTown, inMarket, lines }, avoid) {
  const { tiles } = snap, S = n / BLOCK, mid = n / 2, across = [HALF - 3, HALF - 2, HALF - 1, HALF, HALF + 1, HALF + 2];
  let best = null;
  for (let by = 0; by < S; by++) for (let bx = 0; bx < S; bx++) {
    for (const [deep, axis, heading] of [[[4, 5, 6, 7], 'z', 0], [[0, 1, 2, 3], 'z', Math.PI], [[4, 5, 6, 7], 'x', Math.PI / 2], [[0, 1, 2, 3], 'x', -Math.PI / 2]]) {
      const cells = across.flatMap((a) => deep.map((d) => (axis === 'z' ? [bx * BLOCK + a, by * BLOCK + d] : [bx * BLOCK + d, by * BLOCK + a])));
      const ids = cells.map(([c, r]) => r * n + c);
      const plaza = ([c, r]) => Math.abs(c + 0.5 - mid) < HUB && Math.abs(r + 0.5 - mid) < HUB; // the tower's plaza
      if (ids.some((i) => !BUILDABLE.has(tiles[i].k) || avoid.has(i)) || cells.some(([c, r]) => inTown(c, r) || inMarket(c, r) || plaza([c, r]))) continue;
      const cc = cells.reduce((s, [c]) => s + c, 0) / cells.length, rr = cells.reduce((s, [, r]) => s + r, 0) / cells.length;
      const ring = Math.max(Math.abs(cc + 0.5 - mid), Math.abs(rr + 0.5 - mid));
      const score = ids.reduce((s, i) => s + (tiles[i].f ?? 0), 0) - ring * 50; // near the centre first: it is the landmark
      if (!best || score > best.score) best = { score, cells, heading };
    }
  }
  return best && placed(snap, { n, pos, lines }, best.cells, best.heading);
}

// The headquarters' site from a schema-6 snapshot's plan (ADR-0015): the simulation reserves it as `site` tiles
// from tick 0, so it never moves and hides no building. The same object as hqSite's. The plan's faces use the
// snapshot's axes, whose y is the renderer's z.
const FACING = { '+y': 0, '-y': Math.PI, '+x': Math.PI / 2, '-x': -Math.PI / 2 };
export function planSite(snap, layout) {
  const s = snap.plan.sites.find((p) => p.use === 'hq'), cells = [];
  if (!s) return null;
  for (let c = s.x0; c <= s.x1; c++) for (let r = s.y0; r <= s.y1; r++) cells.push([c, r]);
  return placed(snap, layout, cells, FACING[s.face]);
}

// A site's cells ([col, row]) facing `heading`, as hqSite and planSite return it.
function placed({ tiles }, { n, pos, lines }, cells, heading) {
  const ids = cells.map(([c, r]) => r * n + c), xs = cells.map(([c]) => pos(c)), zs = cells.map(([, r]) => pos(r));
  const bx = Math.floor(Math.min(...cells.map(([c]) => c)) / BLOCK), by = Math.floor(Math.min(...cells.map(([, r]) => r)) / BLOCK);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2;
  // How far out (w) the front street's centre line is: the open air the hovercars come down through.
  const street = { 0: lines[by + 1].c - z, [Math.PI]: z - lines[by].c, [Math.PI / 2]: lines[bx + 1].c - x, [-Math.PI / 2]: x - lines[bx].c }[heading];
  return { tiles: new Set(ids), cells, x, z, heading, street, floors: Math.max(...ids.map((i) => tiles[i].f ?? 0)), sector: by * (n / BLOCK) + bx };
}

// Sleeve the two rakers in headquarters.py terrace(), in site coordinates.
// Their centrelines run from (y,w) = (41,10.3) to (50.26,20.2).
function deckSupports(g, roles) {
  const pitch = Math.atan2(9.26, 9.9);
  for (const tower of [-24, 24]) for (const offset of [-8, 8]) {
    const x = tower + offset;
    part(g, box(3.4, 5, 2.6, 1), roles.graphite, x, 41, 10.8);
    part(g, box(2.8, 1.8, 3, 1), roles.fin, x, 50.45, 19.3);
    part(g, box(1.7, 1.6, 13.6, 1), roles.hull, x, 45.63, 15.25).rotation.x = -pitch;
    part(g, box(1.8, 0.16, 0.1, 0), roles.crimson, x, 39.3, 12.12);

    // Split cheek plates leave a channel for a light along the soffit.
    for (const side of [-1, 1]) {
      part(g, box(0.66, 2.4, 13, 1), roles.fin, x + side * 0.9, 45.63, 15.25).rotation.x = -pitch;
    }
    part(g, box(0.28, 0.12, 10.4, 0), roles.eye, x, 45.02, 15.82).rotation.x = -pitch;
    part(g, box(2.6, 2.6, 1.1, 1), roles.graphite, x, 44.25, 13.77).rotation.x = -pitch;
  }
}

// The headquarters, in a group whose origin is the site's centre on the paving and whose +z is its front: both
// towers' stacks, the plaza and the skybridge. Nearly all of it is near-black armour and titanium; light is embedded:
// crimson channels and divisions, the eye over the right gateway, cool white where people are, red warning lights,
// and windows only in the glass. The skybridge's glass is a pale, faintly cyan-grey veil, the only clear glass on it.
// lit false: a blackout, every light dark. stage (stages.js, ADR-0022): 1 podium and cores, 2 the shell, 3 complete;
// until complete the modules stand unlit (a building not yet in use) and the works (hqWorks) stand round them.
export function buildHQ(kit, site, lit, stage = 3) {
  const done = stage === 3, dark = kit.steel(palette.charcoal, 0.6), on = (m) => (lit && done ? m : dark), [name, line, mark] = CORP;
  const roles = {
    hull: kit.steel(palette.deepNavy, 0.32), fin: kit.steel(palette.wornGunmetal, 0.38), panel: kit.steel(palette.charcoal, 0.55),
    graphite: kit.steel(palette.graphite, 0.5), stone: kit.concrete(palette.charcoal), olive: kit.steel(palette.oliveGrey, 0.6), dark,
    glass: kit.veil(palette.deepNavy, 0.45), skyglass: kit.veil(palette.glassHighlight, 0.16), facade: kit.windows(7, lit && done, false, 'office'),
    crimson: on(kit.glow(palette.coreCrimson, 1.7)), eye: on(kit.glow(palette.coreCrimson, 2.4)), pupil: on(kit.glow(palette.coreScarlet, 3.2)),
    white: on(kit.glow(palette.coldWhite, 1.1)), red: on(kit.warning()), face: lit && done ? kit.corp(name, line, mark, 256, 256) : dark,
    lobby: on(kit.glow(palette.coldWhite, 0.45)), // a lobby's softly lit back wall, seen through its glass
  };
  const g = new THREE.Group();
  const put = (model, x, y, z, own = {}) => {
    const m = kit.foldDetail(kit.model(model, { ...roles, ...own }), [dark]);
    m.position.set(x, y, z);
    g.add(m);
  };
  for (const [kind, y] of HQ.stack) {
    if (y >= WORKS.top[stage]) continue; // not built yet
    put(`hq_${kind}_l`, -HQ.TOWER[0], y, HQ.TOWER[1]);
    put(`hq_${kind}_r`, HQ.TOWER[0], y, HQ.TOWER[1]);
    if (kind === 'shaft_b') deckSupports(g, roles);
  }
  if (stage > 1) put('hq_plaza', 0, 0, 0); // laid in the shell stage, unlit until complete
  if (!done) return hqWorks(kit, g, stage, lit);
  // The skybridge's floor softly lit from above, so the people crossing it read as silhouettes through the glass.
  put('hq_bridge', 0, 0, 0, { stone: lit ? kit.glow(palette.coldWhite, 0.35) : roles.stone });
  return g;
}

// The works round an HQ being built, in its frame, from the works kit (tools/blender/works_*.py, parts.js KIT_WORKS): top[stage], the module feet the stack stops below
// (stage 1: the bases and the first shafts, 52 m; stage 2: up through the hangar level, 112 m); half, a tower's
// half extents [u, w] (30 x 36 m, as modelled); core, stage 1's raw concrete core [width, depth, top]; the scaffold
// round stage 2's top module [foot, top, its standards' spacing, ledgers' spacing, how far out]; the cranes'
// [mast, scale] per stage; slew, the cranes' turns per stage [left tower's, right tower's] in degrees (0 points the jib
// toward -u, 90 toward +w, the front): in stage 1 both jibs reach outward and back, away from the other tower, 40
// degrees apart, and in stage 2 one reaches outward and forward, the other outward and back, so the two never line up
// into one beam and read as two machines; the hoarding's height round the site in stage 1.
const WORKS = Object.freeze({
  top: [0, 52, 112, Infinity], half: [15, 18], core: [12, 14, 76], scaffold: [88, 114, 6, 4, 1.2],
  crane: [null, [104, 2], [26, 1.5]], slew: [null, [-30, -110], [50, -125]], hoarding: 2.4,
});

// Stage 1: in place of the plaza, a hoarding round the site and stacked site cabins (with their stair) by its front
// corners; on each tower's podium a raw concrete core rising to 76 m ringed at its top by climbing formwork (its decks
// the work deck), work-light masts on the core, and a crane beside each tower reaching over it. Stage 2: each tower's
// top module wrapped in scaffold bays with netting, work-light masts on its top, a crane on each top. Lights only with
// lit (a blackout darkens them); steady.
function hqWorks(kit, g, stage, lit) {
  const concrete = kit.concrete(palette.gunmetal), roles = worksRoles(kit, lit), lights = { ...roles, lit: lit ? kit.glow(palette.glare, 3) : roles.lit };
  const [hu, hw] = WORKS.half, [U, W] = HQ.TOWER, [S, R] = WORKS.crane[stage];
  const craneAt = (x, y, z, turn) => {
    const c = new THREE.Group();
    c.position.set(x, y, z);
    c.rotation.y = turn;
    g.add(c);
    return c;
  };
  // Units of `size` [along, high] round the box from (u0, w0) to (u1, w1), from y0 to y1 (whole units, stretched to
  // fit), their front (+z) facing out: the formwork's units on the core, the scaffold's bays round the top module.
  const ring = (name, u0, u1, w0, w1, y0, y1, [along, high], parts = roles) => {
    const rows = Math.max(1, Math.round((y1 - y0) / high)), sy = (y1 - y0) / (rows * high);
    for (const [ax, a0, a1, c0, c1] of [['u', u0, u1, w0, w1], ['w', w0, w1, u0, u1]]) {
      const n = Math.max(1, Math.round((a1 - a0) / along)), sx = (a1 - a0) / (n * along);
      for (const [c, out] of [[c0, -1], [c1, 1]]) for (let k = 0; k < n; k++) for (let r = 0; r < rows; r++) {
        const p = a0 + (k + 0.5) * ((a1 - a0) / n), y = y0 + r * high * sy;
        const [x, z, turn] = ax === 'u' ? [p, c, out > 0 ? 0 : Math.PI] : [c, p, out > 0 ? Math.PI / 2 : -Math.PI / 2];
        kitPart(kit, g, name, parts, x, y, z, turn, sx, sy, 1);
      }
    }
  };
  for (const side of [-1, 1]) {
    const u = side * U, slew = THREE.MathUtils.degToRad(WORKS.slew[stage][side < 0 ? 0 : 1]);
    if (stage === 1) {
      const [cw, cd, top] = WORKS.core, foot = WORKS.top[1];
      part(g, box(cw, top - foot, cd, 1), concrete, u, (foot + top) / 2, W);
      ring('kit-works/formwork', u - cw / 2, u + cw / 2, W - cd / 2, W + cd / 2, top - 6, top, [3, 6]); // the climbing formwork
      for (const s of [-1, 1]) kitPart(kit, g, 'kit-works/light_mast', lights, u + s * (cw / 2 - 1), top, W + cd / 2 - 1, 0, 0.6, 0.6, 0.6);
      // The crane stands just outside the tower's outer face, its jib turned outward and back (WORKS.slew).
      towerCrane(kit, craneAt(u + side * (hu + 4), 0, W, slew), 0, 0, 0, S, R, lit);
    } else {
      const [foot, top, , , out] = WORKS.scaffold;
      ring('kit-works/scaffold_bay', u - hu - out, u + hu + out, W - hw - out, W + hw + out, foot, top, [5, 4]);
      ring('kit-works/scaffold_net', u - hu - out, u + hu + out, W - hw - out, W + hw + out, foot, top, [5, 4]);
      for (const s of [-1, 1]) kitPart(kit, g, 'kit-works/light_mast', lights, u + s * hu * 0.6, top, W + hw - 1, 0, 0.6, 0.6, 0.6);
      towerCrane(kit, craneAt(u, WORKS.top[2], W, slew), 0, 0, 0, S, R, lit);
    }
  }
  if (stage === 1) { // the plaza is not laid yet: a hoarding round the site, the cabins inside its front corners
    const [su, sw] = HQ.half, h = WORKS.hoarding / 2.4;
    for (const [len, x, z, turn] of [[2 * su, 0, sw, 0], [2 * su, 0, -sw, Math.PI], [2 * sw, su, 0, Math.PI / 2], [2 * sw, -su, 0, -Math.PI / 2]]) {
      const n = Math.round(len / 2.5), along = turn === 0 || turn === Math.PI ? [1, 0] : [0, 1];
      for (let k = 0; k < n; k++) {
        const t = -len / 2 + (k + 0.5) * (len / n);
        kitPart(kit, g, 'kit-works/hoarding', roles, x + along[0] * t, 0, z + along[1] * t, turn, len / (n * 2.5), h, 1);
      }
    }
    for (const x of [-su + 6, su - 6]) {
      for (const k of [0, 1]) kitPart(kit, g, 'kit-works/cabin', roles, x, k * 2.6, sw - 4, Math.PI);
      kitPart(kit, g, 'kit-works/cabin_stair', roles, x - 5.4, 0, sw - 5.75, Math.PI); // its landing before the upper cabin's door (x - 1.2, facing -z)
    }
  }
  return g;
}

// The site's frame: at(u, w) is a point of it in the world as [x, z] (unwarped: the site is never in the market quarter);
// local(x, z) is the inverse, a world point as [u, w].
export function siteFrame(site) {
  const c = Math.cos(site.heading), s = Math.sin(site.heading);
  return {
    at: (u, w) => [site.x + c * u + s * w, site.z - s * u + c * w],
    local: (x, z) => [(x - site.x) * c - (z - site.z) * s, (x - site.x) * s + (z - site.z) * c],
  };
}

// The ground entrances, in the site's frame: each tower's three security doors (u), a point at the doors (DOOR_IN,
// where people fade into the lobby) and one in the gateway in front of them (DOOR_OUT); the security gates before them
// (GATES, at w); the delivery bay for couriers (u, in, out); the forecourt's paving over the site (FLOOR, m); and the
// raised entrance before each tower (RAISE m up): its terrace (|u - centre| < half, from the fronts to w = edge, then
// steps down to w = foot) and the gateway and lobby behind it (|u - TOWER| < 9, w > lobby).
export const ENTRANCE = {
  doors: [-HQ.TOWER[0], HQ.TOWER[0]].flatMap((c) => [c - 4, c, c + 4]), DOOR_IN: 2.6, DOOR_OUT: 7, GATES: 14,
  delivery: { u: -12, in: 10.4, out: 11.8 }, FLOOR: 0.06,
  RAISE: 1.2, terrace: { centre: HQ.TOWER[0] + 1, half: 11, edge: 17, foot: 18.35 }, lobby: -4,
};
// How far above the paving the ground is at (u, w) in the site's frame: up on an entrance terrace, its gateway or
// lobby, part way down its steps, or 0.
export function entranceRise(u, w) {
  const { RAISE, terrace: T, lobby } = ENTRANCE, a = Math.abs(u);
  if (Math.abs(a - HQ.TOWER[0]) < 9 && w > lobby && w <= HQ.front) return RAISE;
  if (Math.abs(a - T.centre) > T.half || w < HQ.front || w > T.foot) return 0;
  return w <= T.edge ? RAISE : RAISE * (T.foot - w) / (T.foot - T.edge);
}
