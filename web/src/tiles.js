// Builders for the non-house tiles (construction site, plaza, the HQ's court; the market hall is market.js) and the podium and roof dressing that houses
// share (families.js), in metres. fw is the building's footprint width (at most 12.5 m on a 14 m tile), so lots
// can hold smaller buildings with room around them.
// The style seed drives every choice; a blacked-out tile has dark rooms and no neon.
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, cyl, outward, part, prism, rng, signBoard } from './geometry.js';
import { kitPart, streetLamp, towerCrane, tree, worksRoles } from './parts.js';
import { lampPool } from './streets.js';
import { ENTRANCE, HQ, siteFrame } from './headquarters.js';
import { ADS, BLOCK, CAR_COLORS, F, HALF, SHOPS, TILE, WARM, WORDS, pick } from './world.js';

// Shop podium: metal panel walls with rounded corners and a dark base course; along the front's straight run a lit
// shopfront set 0.2 m back (PODIUM_GLASS) in a dark steel frame (head, sill, jambs, a mullion about every 1.6 m), and a
// ribbed awning with a fascia and side cheeks; a sign and an LED strip round the top. Dark during a blackout.
// Frames are dark steel, never a trim (facade_materials.test.mjs: street-level builders never ask for one).
export const PODIUM_ROUND = 0.18; // corner radius, of the podium's side
export const PODIUM_GLASS = 0.2; // how far the shop glass sits behind the front
// One shared set of local transforms per kit and power state. Each entrance
// only needs a placement and the bounds of the whole assembly before merging.
const entries = new WeakMap();
export function shopEntry(kit, parent, lit, x, y, z, turn = 0) {
  if (!entries.has(kit)) entries.set(kit, {});
  const cache = entries.get(kit);
  const { cube, parts, bounds } = cache[lit ? 'lit' : 'dark'] ??= entryParts(kit, lit);
  const g = new THREE.Group();
  // Box3 uses the object bounds in place of the individual cube bounds.
  g.geometry = cube;
  g.userData.instanced = true;
  g.userData.instanceParts = parts;
  g.boundingBox = bounds;
  g.position.set(x, y, z);
  g.rotation.y = turn;
  g.name = 'shop entry';
  parent.add(g);
}

// Local origin at the pavement against the wall, +z out.
function entryParts(kit, lit) {
  const steel = kit.steel(palette.graphite, 0.4), red = lit ? kit.glow(palette.crimson, 1.6) : steel;
  const cube = box(1, 1, 1, 0);
  const parts = [], bounds = new THREE.Box3();
  if (!cube.boundingBox) cube.computeBoundingBox();
  const block = (w, h, d, u, v, depth, material = steel) => {
    const matrix = new THREE.Matrix4().makeScale(w, h, d).setPosition(u, v, depth);
    parts.push({ material, matrix });
    bounds.union(cube.boundingBox.clone().applyMatrix4(matrix));
  };
  const reach = 0.85;
  block(1.54, 2.4, 0.08, 0, 1.2, 0.14, kit.glass(palette.charcoal));
  block(1.55, 0.32, 0.1, 0, 0.16, 0.21);
  for (const s of [-1, 1]) block(0.16, 2.5, reach, s * 0.83, 1.25, reach / 2);
  block(1.84, 0.26, reach, 0, 2.44, reach / 2);
  block(0.06, 2.1, 0.09, 0.36, 1.35, 0.2);
  block(0.05, 0.65, 0.1, 0.23, 1.2, 0.25, red);
  block(1.3, 0.07, 0.06, 0, 2.39, reach, red);
  block(2.35, 0.16, 1.48, 0, 2.68, 0.74);
  block(0.46, 2.6, 0.56, -1.14, 1.3, 0.28, kit.steel(palette.deepRed, 0.6));
  block(0.36, 1.16, 0.64, -1.14, 1.92, 0.36);
  // A stepped red shop mark on the projecting pier.
  for (let i = 0; i < 3; i++) block(0.22 - 0.05 * i, 0.1, 0.04, -1.14, 2.16 - i * 0.19, 0.69, red);
  return { cube, parts, bounds };
}

export function podium(kit, g, rand, lit, warm, fw) {
  const front = fw / 2, r = fw * PODIUM_ROUND, flat = fw - 2 * r; // the front's straight run
  const frame = kit.steel(palette.graphite, 0.4), n = Math.round(flat / 1.6);
  const inset = 0.28;
  part(g, prism(fw, 2 * F, fw - inset, r), kit.panel(palette.slate), 0, F, -inset / 2);
  part(g, box(flat, 2.6, 0.1, 1), lit ? kit.glow(palette.sodium, 1.28) : kit.glass(palette.charcoal), 0, 1.6, front - PODIUM_GLASS);
  // The portal spans 1.37 m left and 1.175 m right. Leave one full bay
  // clear at either end of the straight run, before the radius begins.
  if (flat >= 2 * (1.37 + flat / n)) shopEntry(kit, g, lit, 0, 0, front);
  part(g, box(flat, 2 * F - 3, 0.32, 0), kit.panel(palette.slate), 0, F + 1.5, front - 0.16);
  part(g, box(flat, 0.11, 0.26, 0), frame, 0, 2.52, front - 0.07);
  part(g, box(flat, 0.48, 0.24, 0), frame, 0, 0.61, front - 0.08);
  part(g, box(flat, 0.18, 0.32, 1), frame, 0, 3.0, front - 0.05); // head
  part(g, box(flat, 0.14, 0.42, 1), frame, 0, 0.32, front - 0.12); // sill
  for (const sx of [-1, 1]) part(g, box(0.16, 2.7, 0.32, 1), frame, sx * (flat / 2 - 0.08), 1.65, front - 0.05); // jambs
  for (let k = 1; k < n; k++) part(g, box(0.06, 2.55, 0.08, 0), frame, -flat / 2 + (k * flat) / n, 1.6, front - 0.13); // mullions
  part(g, box(flat, 0.45, 0.06, 0), kit.steel(palette.charcoal, 0.6), 0, 0.22, front); // the base course
  if (lit) part(g, new THREE.CircleGeometry(1, 20).scale(fw * 0.45, 2.6, 1), lampPool(), 0, 0.22, front + 1.6).rotation.x = -Math.PI / 2; // its light on the pavement (the lamp pools' material: one draw call)
  part(g, box(flat + 0.4, 0.32, 1.8, 1), kit.mat('box_profile_metal_sheet', warm), 0, 3.2, front + 0.9).rotation.x = 0.12;
  const cheek = kit.steel(palette.graphite, 0.5); // the awning's fascia and side cheeks
  part(g, box(flat + 0.5, 0.42, 0.08, 1), cheek, 0, 3.0, front + 1.82);
  for (const sx of [-1, 1]) part(g, box(0.06, 0.4, 1.8, 0), cheek, sx * (flat / 2 + 0.22), 3.12, front + 0.9);
  if (!lit) { // what a lit podium draws, so a blackout never moves or turns the building (city.js places it after)
    if (rand() < 0.6) rand();
    rand();
    return;
  }
  if (rand() < 0.6) signBoard(g, Math.min(6, flat - 0.2), 1.2, 0.25, kit.steel(palette.graphite, 0.6), kit.sign(pick(rand, WORDS), warm), 0, 5.2, front + 0.15);
  if (rand() < 0.5) part(g, prism(fw + 0.3, 0.14, fw + 0.3, r + 0.15), kit.glow(warm, 2), 0, 2 * F - 0.12, 0);
}

// Storefronts for the corner buildings at the busiest crossing (city.js storefrontTiles), in place of the plain
// shop strip and on its footprint: on each street side a Blender model (tools/blender/storefront.py, ADR-0005), a
// 14 m front 3 m deep, with a recessed mechanical entrance, a barred window, vending terminals, layered canopies,
// conduits and roof gear. Its plain armoured end goes into the corner where the two fronts meet (storefront_l is
// the mirror image, for sides where the corner is on the other hand). The shop's name is over each door, its mark
// on the first side's blade sign. Dark in a blackout. About 2k triangles a side, 0.6k more up close.
export function storefront(kit, root, rand, lit, dx, dz) {
  const [name, mark] = pick(rand, SHOPS), ink = pick(rand, [palette.agedAmber, palette.coldCyan, palette.glare]);
  const base = kit.industrial(lit), { dark } = base, f = TILE / 2 - 0.3;
  const roles = { ...base, sign: lit ? kit.sign(name, ink) : dark, blade: lit ? kit.sign(mark, ink, true) : dark };
  [['x', dx], ['z', dz]].filter(([, s]) => s).forEach(([axis, s], k) => {
    const turn = outward(axis, s); // the model's front out to the street
    const along = axis === 'x' ? -Math.sin(turn) : Math.cos(turn); // where its +x end, the plain one, points
    const corner = axis === 'x' ? dz : dx, right = Math.round(along) === corner;
    const g = kit.model(right ? 'storefront' : 'storefront_l', roles);
    // The steel band reaches z=0.30, ahead of the lettering at z=0.22.
    const sign = g.getObjectByName('sign');
    if (sign) sign.position.z += 0.15;
    part(g, box(3.5, 0.6, 0.06, 0), dark, right ? -0.7 : 0.7, 3.62, 0.33);
    // Fit the armoured end (7.47 m) inside the perpendicular face at 6.7 m.
    if (corner) g.scale.x = 0.93;
    g.rotation.y = turn;
    g.position.set(axis === 'x' ? s * f : 0, 0.18, axis === 'x' ? 0 : s * f);
    if (corner) g.position[axis === 'x' ? 'z' : 'x'] = -corner * 0.27;
    if (axis === 'z') g.scale.y = 1.02; // a hair taller, so the two roofs never fight where they overlap
    if (k) g.getObjectByName('blade').removeFromParent();
    root.add(kit.foldDetail(g, [dark]));
  });
}

// Signs: down one face a banner or (every third tower) a projected ad floating out from the wall; over a roof
// with room in the middle (free) a framed billboard or (on even floor counts, and every rooftop hologram) a
// projector throwing its ad into the air above. All carry odd ads (ADS). Framed displays animate like the corporate
// signs (materials.js liveSign); projections are light, in the hologram shader. Roof gear itself is roofs.js.
// bz: where along the side faces a wall banner hangs (default w / 4); a rounded body passes its faces' middle.
export function dress({ kit, g, rand, lit, H, y, w, tall, bz = w / 4 }, floors, roofY, free) {
  const frame = kit.steel(palette.graphite, 0.6);
  if (!lit) { // what a lit tower draws below, so a blackout never moves or turns it (city.js places it after)
    if (rand() < 0.45) rand(), rand();
    if (free && floors >= 8 && rand() < 0.3) rand(), rand();
    else if (free && tall && rand() < 0.25) rand();
    return;
  }
  if (rand() < 0.45) {
    // Its foot above the one-storey shop strips and their roofs (city.js shopfronts), so they never cover it.
    const lo = Math.max(y + (H - y) * 0.2, 6), h = Math.min(24, y + (H - y) * 0.8 - lo), side = rand() < 0.5 ? 1 : -1;
    const ad = pick(rand, ADS), [name, line, mark, ink, color] = ad, x = side * (w / 2 + 0.3), cy = lo + h / 2;
    // Named 'banner' so a corporate sign on the same tower can take its place (city.js corpSigns).
    if (floors % 3 === 0 && cy - 3 >= 6) projector(kit, g, 'wall', ad, side * w / 2, cy - 3, bz, side * (Math.PI / 2)).name = 'banner'; // clear of the shops
    else if (h >= 4) {
      part(g, box(0.4, h, 2.6, 1), frame, x, cy, bz).name = 'banner';
      const shown = part(g, new THREE.PlaneGeometry(2.4, h - 0.3), kit.corp(name, line, mark, 128, 768, ink, color), x + side * 0.21, cy, bz);
      shown.rotation.y = side * (Math.PI / 2);
      shown.name = 'banner';
    }
  }
  if (!lit || !free) return;
  if (floors >= 8 && rand() < 0.3) {
    const ad = pick(rand, ADS), [name, line, mark, ink, color] = ad;
    rand(); // what the old word pick drew, so the rest of the tile is unchanged
    if (floors % 2 === 0) return projector(kit, g, 'roof', ad, 0, roofY, 0, 0);
    for (const x of [-3.5, 3.5]) part(g, box(0.3, 4, 0.3, 1), kit.steel(palette.charcoal), x, roofY + 2, 0);
    part(g, box(9, 4.5, 0.4, 1), frame, 0, roofY + 6, 0);
    const shown = kit.corp(name, line, mark, 512, 256, ink, color);
    for (const s of [-1, 1]) part(g, new THREE.PlaneGeometry(8.6, 4.1), shown, 0, roofY + 6, s * 0.21).rotation.y = s < 0 ? Math.PI : 0;
  } else if (tall && rand() < 0.25) {
    projector(kit, g, 'roof', pick(rand, ADS), 0, roofY, 0, 0);
  }
}

// A hologram projector (tools/blender/holo_projectors.py, kind 'roof' or 'wall') at (x, y, z) in g, turned by
// turn, throwing ad (an ADS entry) into the air in its ink's light.
function projector(kit, g, kind, [name, line, mark, ink, color], x, y, z, turn) {
  const base = kit.industrial(true), [w, h] = kind === 'roof' ? [512, 288] : [256, 384];
  const m = kit.foldDetail(kit.model(`holo_${kind}`, { ...base, panel: kit.mat('rusty_painted_metal', palette.gunmetal),
    holo: kit.projection(name, line, mark, ink, color, w, h), beam: kit.beam(ink), lens: kit.glow(palette.coldCyan, 1.6) }), [base.dark]);
  m.position.set(x, y, z);
  m.rotation.y = turn;
  g.add(m);
  return m;
}

// Empty lots (ADR-0012, amendment 2026-11-28): what each is drawn as, from its sector's role (masterplan.js), its
// frontage and draws keyed on its place and the seed, so a lot keeps its dressing while it stays empty and a building
// that replaces it takes all of it. LOTS: role -> { parking: share, [busiest frontage]: [kind, share]... }, the rest
// of each row a pocket park; a role not listed parks cars. Frontage: 3 a walk, 2 a main street, the boulevard or the
// ring road, 1 a local street, 0 none (the middle of an area, which stays green). A yard needs industry or works
// within two tiles, else it is a park. Everywhere, parking never joins more than PARKING_RUN lots edge to edge (row
// order decides): the rest become pocket parks.
// lotPlan: tile -> { kind, front, joins, x, z }: front [dx, dz], the side facing its busiest street (null: none);
// joins [-x, +x, -z, +z], whether its open ground runs on into the neighbouring empty lot on that side (no street
// between, and neither is parking); x, z its centre (the ground's tint is a blend in world space).
export const LOTS = {
  frontier: { parking: 0.2,
    3: [['market', 0.5], ['trucks', 0.3], ['court', 0.15]],
    2: [['trucks', 0.3], ['court', 0.25], ['market', 0.2], ['billboard', 0.12], ['yard', 0.1]],
    1: [['court', 0.45], ['trucks', 0.25], ['yard', 0.15], ['vacant', 0.05]],
    0: [['vacant', 0.06]] },
};
export const PARKING_RUN = 2;
const SIDES = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const BUSY = { walk: 3, boulevard: 2, avenue: 2, street: 2, ring: 2, local: 1, oneway: 1, lane: 1 }; // how much a street front draws
export const lotSeed = (col, row, seed) => (Math.imul(col + 1, 73856093) ^ Math.imul(row + 1, 19349663) ^ Math.imul(seed + 1, 83492791)) >>> 0;
export function lotPlan(snap, layout, hq) {
  const { n, cross, kindAt, pos } = layout, S = n / BLOCK, plan = new Map(), up = new Map(), size = new Map();
  const find = (i) => (up.get(i) === i ? i : find(up.get(i)));
  // What runs along side [dx, dz] of tile (col, row): a corridor's kind there, or null where the next tile abuts it.
  const street = (col, row, [dx, dz]) => {
    const t = dx ? col : row, d = dx || dz;
    if (t % HALF !== (d < 0 ? 0 : HALF - 1)) return null;
    return kindAt(cross[(t + (d > 0 ? 1 : 0)) / HALF], dx ? 'z' : 'x', pos(dx ? row : col)) ?? 'edge';
  };
  const industry = (col, row) => { // works or rail within two tiles (city.js's industry test)
    for (let r = Math.max(0, row - 2); r <= Math.min(n - 1, row + 2); r++) {
      for (let c = Math.max(0, col - 2); c <= Math.min(n - 1, col + 2); c++) if (['works', 'rail'].includes(snap.tiles[r * n + c].k)) return true;
    }
    return false;
  };
  snap.tiles.forEach((t, i) => {
    if (t.k !== 'lot' || hq?.tiles.has(i)) return;
    const col = i % n, row = Math.floor(i / n), role = layout.plan.roles[Math.floor(row / BLOCK) * S + Math.floor(col / BLOCK)];
    const draw = rng(lotSeed(col, row, snap.seed)), mix = LOTS[role], first = draw(), second = draw();
    const [busy, front] = SIDES.map((side) => [BUSY[street(col, row, side)] ?? 0, side]).sort((a, b) => b[0] - a[0])[0];
    let kind = !mix || first < mix.parking ? 'parking' : 'park';
    if (kind === 'parking') { // the parking groups it would join: its west and north neighbours' (the others come later)
      const groups = [...new Set([col > 0 && i - 1, row > 0 && i - n].filter((j) => j !== false && plan.get(j)?.kind === 'parking').map(find))];
      const joined = 1 + groups.reduce((a, g) => a + size.get(g), 0);
      if (joined > PARKING_RUN) kind = 'park';
      else {
        up.set(i, i);
        size.set(i, joined);
        for (const g of groups) up.set(g, i);
      }
    } else {
      let r = second;
      kind = mix[busy].find(([, p]) => (r -= p) < 0)?.[0] ?? 'park';
      if (kind === 'yard' && !industry(col, row)) kind = 'park';
    }
    plan.set(i, { kind, front: busy ? front : null, joins: null, x: pos(col), z: pos(row), layout: (col + 2 * row) % 4 }); // layout: no two 4-neighbours alike
  });
  for (const [i, lot] of plan) {
    const col = i % n, row = Math.floor(i / n);
    lot.joins = SIDES.map(([dx, dz]) => {
      const [c, r] = [col + dx, row + dz], other = c >= 0 && c < n && r >= 0 && r < n && plan.get(r * n + c);
      return lot.kind !== 'parking' && !!other && other.kind !== 'parking' && street(col, row, [dx, dz]) === null;
    });
  }
  return plan;
}

// An empty lot as lotPlan dresses it, square on its tile and held INSET m inside its edges, so nothing stands on a
// sidewalk or within a metre of a kerb (an alley has no sidewalk); only the ground runs on to the tile's edge where
// it joins the next lot's. Parking is the plaza below, placed as it always was (city.js). The ground is earth, its
// tint blended in world space (EARTH), so open land reads as one piece. Everything with a front has it to its street
// (+z in `face`). Pocket park, one of four layouts (lot.layout): a walk between trees with a play corner, a ring of
// trees round a lawn, a small paved square, or raised garden beds; each with benches and a lamp. Sports court: a
// painted court with its lines, a mesh cage, two hoops or two small goals, two floodlights, people by the side. Food
// trucks: two to four trucks (cab, windows, a lit hatch over a counter, a lit name on the roof) round tables, strings
// of bulbs. Night market: four to six of the kit's stalls round an aisle under strings of bulbs. Billboard: the roof
// billboard's frame and ads on posts. Vacant: earth and low scrub. Work yard: dark gravel, a fence, a hut, containers
// stacked two or three high, a truck or pipes, slabs, floodlights. People stand about where g.userData.standing says
// (residents) and, at trucks and markets, g.userData.visitors (people.js; paving tops at 0.2, as the court's). Off the
// grid (a blackout included) every grid light is dark; trucks and markets run their own generator instead, in its
// dimmer, warmer light (ADR-0012).
export const INSET = 1;
const PIPE = cyl(0.3, 0.3, 4, 10), WHEEL = cyl(0.45, 0.45, 0.3, 10), SCRUB = new THREE.DodecahedronGeometry(1, 0);
const RIM = new THREE.TorusGeometry(0.23, 0.025, 4, 12).rotateX(Math.PI / 2), CIRCLE = new THREE.RingGeometry(1.1, 1.18, 24).rotateX(-Math.PI / 2);
const AWNINGS = [palette.deepRed, palette.armorWhite, palette.hazardPaint, palette.warningYellow]; // market.js's, less its olive
const EXHAUST = cyl(0.07, 0.07, 1.2, 6), BULB = box(0.09, 0.09, 0.09, 0);
let genPools; // a generator's pool: warmer, fainter than the grid's sodium (streets.js lampPool)
const genPool = () => {
  if (!genPools) (genPools = Object.assign(lampPool().clone(), { opacity: 0.11 })).color.set(palette.generatorAmber);
  return genPools;
};
export const VISIT_LOT = 3; // visitor groups a truck lot or market holds at most (people.js caps them by sector and city)
const earths = new WeakMap(), SAND = new THREE.Color(palette.nightSand), OLIVE = new THREE.Color(palette.oliveGrey);
// The open ground's tint at (x, z): dust to grey-green, slow across the city, the same where two lots meet.
const EARTH = (x, z) => Math.min(1, Math.max(0, 0.45 + 0.4 * Math.sin(x * 0.019 + z * 0.007) * Math.cos(z * 0.023 - x * 0.011)));
export function emptyLot(kit, lot, rand, lit) {
  const { kind, front, joins } = lot;
  if (kind === 'parking') return plaza(kit, rand, lit);
  const g = new THREE.Group(), h = TILE / 2 - INSET, f = h - 0.1, T = TILE / 2; // f: a fence's line
  g.userData.lot = kind;
  const [x0, x1, z0, z1] = [joins[0] ? -T : -h, joins[1] ? T : h, joins[2] ? -T : -h, joins[3] ? T : h];
  if (kind === 'yard') part(g, box(x1 - x0, 0.06, z1 - z0, 0), kit.concrete(palette.blackenedConcrete), (x0 + x1) / 2, 0.03, (z0 + z1) / 2).name = 'ground';
  else { // one flat sheet, its corners tinted where they lie (one material for every lot, vertex colours: merge.js)
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.06, (z0 + z1) / 2), p = geo.attributes.position, c = new THREE.Color();
    geo.setAttribute('color', new THREE.Float32BufferAttribute([...Array(p.count)].flatMap((_, k) => c.copy(SAND).lerp(OLIVE, EARTH(lot.x + p.getX(k), lot.z + p.getZ(k))).toArray()), 3));
    if (!earths.has(kit)) earths.set(kit, Object.assign(kit.concrete(palette.glare).clone(), { vertexColors: true }));
    part(g, geo, earths.get(kit)).name = 'ground';
  }
  // The street side (front) turned to +z; with no street, a quarter turn from the draws.
  const face = new THREE.Group();
  face.rotation.y = front ? outward(front[0] ? 'x' : 'z', front[0] || front[1]) : Math.floor(rand() * 4) * (Math.PI / 2);
  g.add(face);
  const leaf = kit.concrete(palette.mistTeal), dark = kit.steel(palette.charcoal, 0.6), seat = kit.steel(palette.charcoal, 0.8);
  // Trucks and markets run their own generator off the grid (ADR-0012): lit when the tile is not, in its own dimmer, warmer light.
  const gen = !lit && (kind === 'trucks' || kind === 'market'), lamp = gen ? kit.glow(palette.generatorAmber, 0.9) : null;
  const slate = kit.concrete(palette.slate), warm = lit ? kit.glow(palette.agedAmber, 1.2) : gen ? lamp : dark, standing = (g.userData.standing = []);
  const visitors = (g.userData.visitors = []); // groups that come for the food, whoever lives near (people.js visitors)
  const at = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const stand = (x, z, count) => { // people at (x, z) in face's frame, kept in the tile's (people.js)
    at.set(x, 0, z).applyAxisAngle(up, face.rotation.y);
    if (kind !== 'trucks' && kind !== 'market') standing.push([at.x, at.z, count]);
    else if (visitors.length < VISIT_LOT) visitors.push([at.x, at.z, count]);
  };
  const pool = (parent, r, x, z) => (lit || gen) && (part(parent, new THREE.CircleGeometry(gen ? r * 0.7 : r, 20), gen ? genPool() : lampPool(), x, 0.22, z).rotation.x = -Math.PI / 2);
  const generator = (x, z) => { // a generator in the corner: a box with a hazard band, a short exhaust stack, its steady running lamp
    part(face, box(1.3, 0.9, 0.8, 0), dark, x, 0.65, z).name = 'generator';
    part(face, box(1.32, 0.12, 0.82, 0), kit.steel(palette.hazardPaint, 0.7), x, 0.85, z);
    part(face, EXHAUST, dark, x - 0.4, 1.7, z - 0.15);
    part(face, box(0.3, 0.1, 0.03, 0), lamp, x + 0.35, 1.0, z + 0.42);
  };
  const scrub = (count, keep = () => true) => { // low, flat clumps in face's frame, only where keep allows
    for (let k = 0; k < count; k++) {
      const r = 0.3 + rand() * 0.5, x = (rand() * 2 - 1) * (f - 1.5), z = (rand() * 2 - 1) * (f - 1.5), turn = rand() * Math.PI;
      if (!keep(x, z)) continue;
      const m = part(face, SCRUB, leaf, x, 0.08, z);
      m.scale.set(0.5 + r, 0.2, 0.5 + r * 0.8);
      m.rotation.y = turn;
    }
  };
  const fence = (parent, high, sides, gate) => { // see-through mesh on posts along sides (0 -x, 1 +z, 2 +x, 3 -z), gate's side open 4 m in the middle
    const mesh = kit.veil(palette.slate, 0.3);
    for (const s of sides) {
      const runs = s === gate ? [[-f, -2], [2, f]] : [[-f, f]], side = new THREE.Group();
      side.rotation.y = s * (Math.PI / 2) - Math.PI / 2;
      parent.add(side);
      for (const [a, b] of runs) {
        for (let k = 0, m = Math.ceil((b - a) / 3); k <= m; k++) part(side, box(0.08, high, 0.08, 0), dark, a + ((b - a) * k) / m, high / 2, f);
        part(side, box(b - a, 0.06, 0.06, 0), dark, (a + b) / 2, high - 0.05, f);
        part(side, box(b - a, high - 0.3, 0.02, 0), mesh, (a + b) / 2, high / 2 + 0.05, f);
      }
    }
  };
  const string = (a, b, y) => { // a static string of bulbs every 0.6 m on a dark wire, from a to b ([x, z] in face's frame) at height y
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), m = part(face, box(len, 0.02, 0.02, 0), dark, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2);
    m.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let k = 0, n = Math.floor(len / 0.6); k < n; k++) {
      const u = (k + 0.5) / n;
      part(face, BULB, warm, a[0] + (b[0] - a[0]) * u, y - 0.1, a[1] + (b[1] - a[1]) * u);
    }
  };
  const pole = (x, z, y) => part(face, box(0.1, y, 0.1, 0), dark, x, y / 2, z);
  const paving = () => part(face, box(2 * h, 0.2, 2 * h, 1), slate, 0, 0.1, 0); // its top at 0.2, where people.js stands groups

  if (kind === 'vacant') scrub(3 + Math.floor(rand() * 10));
  if (kind === 'billboard') { // the roof billboard's frame and ads (dress, above), on posts by the street
    scrub(2 + Math.floor(rand() * 8), (x, z) => z < 1.5);
    const [name, line, mark, ink, color] = pick(rand, ADS);
    for (const x of [-3.5, 3.5]) part(face, box(0.3, 8, 0.3, 1), kit.steel(palette.charcoal), x, 4, 3.5);
    part(face, box(9, 4.5, 0.4, 1), kit.steel(palette.graphite, 0.6), 0, 10, 3.5);
    const shown = lit ? kit.corp(name, line, mark, 512, 256, ink, color) : dark;
    for (const s of [-1, 1]) part(face, new THREE.PlaneGeometry(8.6, 4.1), shown, 0, 10, 3.5 + s * 0.21).rotation.y = s < 0 ? Math.PI : 0;
  }
  if (kind === 'park') { // one of four layouts (lot.layout), so neighbouring parks differ; lamps only on the grid
    const path = kit.concrete(palette.roseGrey), planter = kit.concrete(palette.gunmetal), toy = [palette.hazardPaint, palette.warningYellow].map((c) => kit.steel(c, 0.7));
    const plant = (x, z, tall, raised) => { // a tree bare in the grass, or in its own planter on the paving (its top at 0.2)
      const holder = new THREE.Group();
      face.add(holder);
      if (raised) holder.position.y = 0.2;
      tree(kit, holder, x, z, tall, undefined, 'broad', raised, lit);
    };
    const bench = (x, z, turn, y = 0.06) => (part(face, box(1.8, 0.45, 0.5, 1), seat, x, y + 0.225, z).rotation.y = turn); // y: what it stands on
    const light = (x, z, turn, r = 2.2) => {
      const head = streetLamp(kit, face, x, z, turn, lit);
      pool(face, r, head.x, head.z);
    };
    if (lot.layout === 0) { // a walk with trees either side and a play corner: sand, a slide, a climbing frame
      const j = (rand() - 0.5) * 1.6;
      part(face, box(2 * h, 0.2, 2, 1), path, 0, 0.1, j);
      if (front) part(face, box(2, 0.2, h - j - 1, 1), path, 0, 0.1, (h + j + 1) / 2); // a spur to the street
      const spots = [[-4, j - 3.4], [0, j - 3.4], [4, j - 3.4], [-4, j + 3.4]].concat(front ? [] : [[0, j + 3.4]]);
      for (const [x, z] of spots.slice(0, 3 + Math.floor(rand() * 2))) plant(x, z, 4.5 + rand(), rand() < 0.4);
      part(face, box(3.2, 0.1, 3.2, 0), kit.concrete(palette.nightSand), 3.9, 0.11, j + 3.5);
      part(face, box(0.6, 1.5, 0.6, 0), toy[0], 3, 0.85, j + 2.6); // the slide's tower and its chute
      part(face, box(0.5, 0.05, 2.3, 0), toy[1], 3, 0.9, j + 3.9).rotation.x = 0.55;
      for (const [x, z] of [[4.2, j + 2.4], [5.2, j + 2.4], [4.2, j + 3.4], [5.2, j + 3.4]]) part(face, box(0.08, 1.6, 0.08, 0), toy[1], x, 0.9, z);
      for (const z of [j + 2.4, j + 3.4]) part(face, box(1.08, 0.08, 0.08, 0), toy[0], 4.7, 1.7, z);
      bench(-2, j + 1.35, 0);
      light(-2, j - 1.35, -Math.PI / 2);
      if (rand() < 0.5) stand(0, j, 2 + Math.floor(rand() * 2));
    } else if (lot.layout === 1) { // a ring of trees round a lawn, benches facing in, a lamp over it
      part(face, new THREE.CircleGeometry(3.3, 24).rotateX(-Math.PI / 2), leaf, 0, 0.08, 0);
      const turn = rand() * Math.PI, count = 5 + Math.floor(rand() * 2);
      for (let k = 0; k < count; k++) {
        const a = turn + (k * Math.PI * 2) / count;
        plant(Math.cos(a) * 4.3, Math.sin(a) * 4.3, 4.3 + rand() * 0.6, false);
      }
      for (const a of [turn + Math.PI / count, turn + Math.PI / count + Math.PI]) bench(Math.cos(a) * 3.9, Math.sin(a) * 3.9, Math.PI / 2 - a); // along the ring
      light(0, -2.2, -Math.PI / 2);
    } else if (lot.layout === 2) { // a small paved square: planters with trees at its corners, benches facing in, people about
      part(face, box(9, 0.2, 9, 1), path, 0, 0.1, 0);
      for (const x of [-4.4, 4.4]) for (const z of [-4.4, 4.4]) plant(x, z, 4.5, true);
      for (const [x, z, turn] of [[0, -3.6, 0], [0, 3.6, 0], [-3.6, 0, Math.PI / 2], [3.6, 0, Math.PI / 2]]) if (rand() < 0.75) bench(x, z, turn, 0.2);
      light(2.2, -2.2, Math.PI);
      if (rand() < 0.7) stand(-0.8, 0.8, 2 + Math.floor(rand() * 3));
    } else { // garden beds: three raised beds planted low, gravel between, trees at the back
      part(face, box(10, 0.2, 7.6, 1), path, 0, 0.1, 0.6);
      for (const x of [-3.2, 0, 3.2]) {
        part(face, box(1.4, 0.45, 6, 1), planter, x, 0.425, 1);
        for (let k = 0; k < 4; k++) {
          const m = part(face, SCRUB, leaf, x + (rand() - 0.5) * 0.4, 0.68, -1.2 + k * 1.45);
          m.scale.set(0.5, 0.35 + rand() * 0.2, 0.6);
          m.rotation.y = rand() * Math.PI;
        }
      }
      for (const x of [-4.6, 0, 4.6]) if (x || rand() < 0.5) plant(x, -4.5, 4.4 + rand() * 0.4, false);
      bench(-4.4, 2.5, Math.PI / 2, 0.2);
      light(1.6, 4.4, Math.PI / 2, 2);
    }
  }
  if (kind === 'court') { // court along x, the street at +z; cage at both ends, sometimes all round (gate on the street side)
    paving();
    const paint = kit.concrete(palette.facadeBlue), line = kit.steel(palette.armorWhite, 0.7);
    part(face, box(10.4, 0.02, 7.2, 0), paint, 0, 0.21, 0);
    for (const [w, d, x, z] of [[10, 0.08, 0, 3.4], [10, 0.08, 0, -3.4], [0.08, 6.8, 5, 0], [0.08, 6.8, -5, 0], [0.08, 6.8, 0, 0]]) part(face, box(w, 0.02, d, 0), line, x, 0.225, z);
    part(face, CIRCLE, line, 0, 0.226, 0);
    fence(face, 4, rand() < 0.5 ? [0, 2] : [0, 1, 2, 3], 1);
    const frame = kit.steel(palette.armorWhite, 0.7);
    if (rand() < 0.6) for (const s of [-1, 1]) { // hoops: a post, a board, a rim
      part(face, box(0.15, 3.3, 0.15, 0), dark, s * 5.6, 1.85, 0);
      part(face, box(0.08, 1, 1.6, 0), frame, s * 5.45, 3.3, 0);
      part(face, RIM, kit.steel(palette.hazardPaint, 0.7), s * 5.15, 3.05, 0);
    }
    else for (const s of [-1, 1]) { // small goals: two posts and a bar
      for (const z of [-1, 1]) part(face, box(0.08, 1.2, 0.08, 0), frame, s * 5.3, 0.8, z);
      part(face, box(0.08, 0.08, 2.08, 0), frame, s * 5.3, 1.4, 0);
    }
    for (const s of [-1, 1]) { // floodlights at the middle of each side, their pools on the court
      const head = streetLamp(kit, face, 0, s * 5.4, s < 0 ? -Math.PI / 2 : Math.PI / 2, lit);
      pool(face, 2.2, head.x, head.z);
    }
    for (const x of [-3.5, 3.5]) if (rand() < 0.6) stand(x, 4.7, 2 + Math.floor(rand() * 3));
  }
  if (kind === 'trucks') { // two trucks at the back, hatches to the street, up to two more at the sides facing in
    paving();
    const truck = (x, z, turn) => { // a truck along its x, cab at +x, the hatch on its +z side
      const t = new THREE.Group(), paint = pick(rand, AWNINGS), body = kit.steel(paint, 0.7), white = kit.steel(palette.armorWhite, 0.7);
      const band = kit.steel(paint === palette.armorWhite ? palette.deepRed : palette.armorWhite, 0.7), glass = kit.steel(palette.graphite, 0.6);
      t.position.set(x, 0, z);
      t.rotation.y = turn;
      face.add(t);
      t.name = 'truck';
      part(t, box(4.4, 2.3, 2.1, 1), body, -0.7, 1.8, 0);
      part(t, box(4.42, 0.22, 2.12, 0), band, -0.7, 1.05, 0); // a band along its side
      part(t, box(1.4, 1.7, 2, 1), body, 2.2, 1.5, 0); // the cab, its windscreen and side windows
      part(t, box(0.05, 0.7, 1.7, 0), glass, 2.92, 1.95, 0);
      for (const s of [-1, 1]) part(t, box(0.8, 0.55, 0.05, 0), glass, 2.25, 1.95, s * 1.01);
      for (const [wx, wz] of [[-2, -0.9], [-2, 0.9], [2.2, -0.9], [2.2, 0.9]]) part(t, WHEEL, dark, wx, 0.5, wz).rotation.x = Math.PI / 2;
      part(t, box(2.2, 0.9, 0.05, 0), lit ? kit.glow(palette.warmWindow, 1) : lamp, -0.7, 2.05, 1.06); // the hatch, lit inside
      part(t, box(2.3, 0.08, 0.45, 0), white, -0.7, 1.55, 1.28); // its serving counter
      part(t, box(2.4, 0.05, 0.8, 0), white, -0.7, 2.6, 1.45); // the flap over it
      signBoard(t, 2.6, 0.6, 0.12, dark, kit.sign(pick(rand, WORDS), pick(rand, WARM)), -0.7, 3.35, 0, 0, true); // its name on the roof
    };
    truck(-3, -3.9, 0);
    truck(3, -3.9, 0);
    const more = Math.floor(rand() * 3);
    if (more > 0) truck(4.8, 1.8, -Math.PI / 2);
    if (more > 1) truck(-4.8, 1.8, Math.PI / 2);
    for (const [x, z] of [[-1.6, 0.6], [1.6, 0.6], [0, 3]]) if (rand() < 0.75) { // a table and a bench
      part(face, box(1, 0.06, 1, 0), seat, x, 0.95, z);
      part(face, box(0.12, 0.72, 0.12, 0), dark, x, 0.56, z);
      part(face, box(1.4, 0.45, 0.4, 0), seat, x, 0.425, z + 0.9);
    }
    for (const x of [-3, 3]) pole(x, 5, 3.6);
    pole(0, -1.8, 3.6);
    string([-3, 5], [3, 5], 3.5);
    string([-3, 5], [0, -1.8], 3.5);
    string([3, 5], [0, -1.8], 3.5);
    pool(face, 2.5, 0, 1.6);
    if (gen) generator(-1.8, 5);
    for (const [x, z] of [[-2.4, 2.6], [2.4, 2.6], [1.8, -1.6]]) if (rand() < 0.65) stand(x, z, 2 + Math.floor(rand() * 3));
  }
  if (kind === 'market') { // three stalls at the back facing the street, one to three at the sides facing in, the aisle lit
    paving();
    const stall = (x, z, turn, k) => kitPart(kit, face, 'stall', { counter: kit.steel(k % 2 ? palette.armorWhite : palette.graphite, 0.6),
      goods: kit.steel(palette.slate, 0.6), frame: kit.steel(palette.graphite, 0.6), awning: kit.steel(pick(rand, AWNINGS), 0.7), lit: warm }, x, 0.2, z, turn);
    [-3.4, 0, 3.4].forEach((x, k) => stall(x, -4.8, 0, k));
    const sides = [[4.8, -0.5, -Math.PI / 2], [-4.8, -0.5, Math.PI / 2], [4.8, 2.8, -Math.PI / 2]].slice(0, 1 + Math.floor(rand() * 3));
    sides.forEach(([x, z, turn], k) => stall(x, z, turn, k + 1));
    for (const x of [-3.1, 3.1]) pole(x, 4.6, 3.6);
    string([-3.1, 4.6], [-3.1, -3.2], 3.4);
    string([3.1, 4.6], [3.1, -3.2], 3.4);
    string([-3.1, 4.6], [3.1, 4.6], 3.4);
    for (const z of [-1.8, 1.6]) string([-3.1, z], [3.1, z], 3.2);
    for (const x of [-1.7, 1.7]) pool(face, 2.2, x, -2);
    pool(face, 2.4, 0, 2.2);
    if (gen) generator(-4.9, 4.9);
    for (const [x, z] of [[-1.8, -1.4], [1.8, -1.4], [0, 1], [-1.8, 3.4], [1.8, 3.4]]) if (rand() < 0.75) stand(x, z, 2 + Math.floor(rand() * 4));
  }
  if (kind !== 'yard') return g;
  fence(g, 2.2, [0, 1, 2, 3], Math.floor(rand() * 4));
  const yard = new THREE.Group(), sheet = kit.mat('box_profile_metal_sheet', palette.gunmetal); // the yard's layout, turned as a whole
  yard.rotation.y = Math.floor(rand() * 4) * (Math.PI / 2);
  g.add(yard);
  part(yard, box(2.4, 2.6, 4.8, 1), sheet, -4, 1.3, -2.5); // the site hut, its window to +x
  part(yard, box(0.05, 0.7, 1.6, 0), lit ? kit.glow(palette.warmWindow, 1) : kit.glass(palette.charcoal), -2.78, 1.6, -2.5);
  const box20 = box(2.4, 2.6, 6, 1), paint = [palette.brick, palette.slate].map((c) => kit.mat('rusty_corrugated_iron', c)), high = 2 + Math.floor(rand() * 2);
  for (let k = 0; k < high; k++) part(yard, box20, pick(rand, paint), 4, 1.3 + k * 2.6, -1.5); // a stack two or three high
  if (lit && rand() < 0.6) for (const z of [-4.3, 1.3]) part(yard, box(0.4, 0.2, 0.4, 0), kit.glow(palette.sodium, 2), 4, high * 2.6 + 0.1, z); // lamps on top
  if (rand() < 0.6) part(yard, box20, pick(rand, paint), 2, 1.3, 4).rotation.y = Math.PI / 2;
  if (rand() < 0.5) { // a box truck parked by the hut, nose to +z
    const body = kit.steel(pick(rand, [palette.slate, palette.gunmetal]), 0.6);
    part(yard, box(2.2, 2.6, 3.6, 1), body, -4.2, 1.9, 1.9);
    part(yard, box(2.1, 1.9, 1.5, 1), dark, -4.2, 1.55, 4.5);
    for (const [x, z] of [[-5.15, 1], [-3.25, 1], [-5.15, 4.5], [-3.25, 4.5]]) part(yard, WHEEL, dark, x, 0.45, z).rotation.z = Math.PI / 2;
  } else {
    const pipes = kit.steel(palette.graphite, 0.8);
    [[0, 0], [1, 0], [2, 0], [0.5, 1], [1.5, 1], [1, 2]].forEach(([u, v]) => { // pipes, three, two and one
      part(yard, PIPE, pipes, -3.5, 0.3 + v * 0.52, 2.9 + u * 0.6).rotation.z = Math.PI / 2;
    });
  }
  for (let k = 0, m = 2 + Math.floor(rand() * 3); k < m; k++) part(yard, box(2.5, 0.2, 1.2, 0), slate, 0, 0.1 + k * 0.22, -3.5);
  const lights = rand() < 0.5 ? [[-1.2, 1.2, 0]] : [[-1.2, 1.2, 0], [1.2, -1.2, Math.PI]]; // a column at (x, z), its arm turned
  for (const [x, z, turn] of lights) {
    const head = streetLamp(kit, yard, x, z, turn, lit);
    pool(yard, 3, head.x, head.z);
  }
  return g;
}

// Empty lot as a small plaza: paving, parked cars (some of them taxis), sometimes a kiosk with a sign. The cars are
// drawn with the street's parked cars (life.js parkedList); g.userData.parked holds them as [x, z, colour], facing +z.
export function plaza(kit, rand, lit) {
  const g = new THREE.Group();
  g.userData.parked = [];
  part(g, box(12.6, 0.2, 12.6, 1), kit.concrete(palette.slate), 0, 0.1, 0);
  const spots = new Map(); // two rows of three spots, 4.4 m cars with room between; a spot drawn twice holds one car
  for (let k = Math.floor(2 + rand() * 4); k > 0; k--) {
    const [x, z] = [-3.5 + Math.floor(rand() * 3) * 3.5, [-3.3, 2.3, 2.3][Math.floor(rand() * 3)]];
    spots.set(`${x},${z}`, [x, z, pick(rand, CAR_COLORS)]);
  }
  const hasKiosk = rand() < 0.5;
  for (const [key, car] of spots) if (!(hasKiosk && key === '3.5,2.3')) g.userData.parked.push(car); // the kiosk's corner
  if (hasKiosk) kiosk(kit, g, rand, lit, 4, 4);
  return g;
}

// A kiosk at (x, z), its lit sign and window facing +z.
function kiosk(kit, g, rand, lit, x, z) {
  const warm = pick(rand, WARM);
  part(g, box(3, 2.6, 2.4, 1), kit.steel(palette.charcoal), x, 1.5, z).userData.booth = true;
  if (lit) {
    signBoard(g, 2.6, 0.6, 0.15, kit.steel(palette.graphite, 0.6), kit.sign(pick(rand, WORDS), warm), x, 3.2, z + 1.25);
    part(g, box(2.4, 0.9, 0.1, 1), kit.glow(palette.warmWindow, 1), x, 1.4, z + 1.22);
  }
}

// The headquarters' court (ADR-0015): a tile of the forecourt the simulation reserves across the avenue from the
// campus. Its own paving edge to edge, so the tiles read as one square and not as sidewalk: warm stone slabs, 3.5 m
// along x (toward the avenue and the HQ) by 1.75 m, in running bond over dark joints, the pattern carried on across
// tile edges; steel bollards along its kerb where it meets the avenue (kerb: the tile's +x side does); a security
// kiosk on some tiles (securityKiosk, below).
const SLAB = [3.5, 1.75], JOINT = 0.08;
export function court(kit, rand, lit, kerb, plan = null) {
  const g = new THREE.Group(), stone = kit.concrete(palette.courtStone), h = TILE / 2;
  part(g, box(TILE, 0.18, TILE, 1), kit.concrete(palette.gunmetal), 0, 0.09, 0); // the bed, seen in the joints
  for (let r = 0; r < TILE / SLAB[1]; r++) {
    const z = -h + (r + 0.5) * SLAB[1], off = r % 2 ? SLAB[0] / 2 : 0;
    const cuts = [-h, ...Array.from({ length: Math.ceil(TILE / SLAB[0]) + 1 }, (_, k) => -h + off + k * SLAB[0]).filter((x) => x > -h && x < h), h];
    for (let k = 1; k < cuts.length; k++) { // a half slab at an offset row's tile edge meets its neighbour's with no joint
      const a = cuts[k - 1] + (k > 1 || !off ? JOINT / 2 : 0), b = cuts[k] - (k < cuts.length - 1 || !off ? JOINT / 2 : 0);
      part(g, box(b - a, 0.02, SLAB[1] - JOINT, 0), stone, (a + b) / 2, 0.19, z);
    }
  }
  if (kerb) for (let z = -TILE / 2 + 1.5; z < TILE / 2; z += 2.5) part(g, cyl(0.1, 0.1, 0.9, 8), kit.steel(palette.charcoal, 0.6), TILE / 2 - 0.6, 0.65, z);
  if (rand() < 0.35) securityKiosk(kit, g, rand, lit, kerb);
  if (plan) dressCourt(kit, g, rand, lit, plan); // no plan (courtPlan's guard, or a tile built alone): paving and kiosk only
  return g;
}

// The court as a whole (city.js gives each tile its part): the court is the site tiles the campus does not take. For
// each tile: the view axes in its frame (z of the line out from each tower's entrance and from the gateway between
// them, across the avenue; kept clear AXIS m either side), which of its sides face a street, and what it holds of the
// court's one central feature (on the far column of the outer half, the one farther from the city's centre, beside
// its axis), two open gathering spots by it, and its two or three wayfinding pillars (one by each axis where it meets
// the avenue, sometimes one more by the feature's axis on the far column), each with the places it may stand, in
// order; and whether it is in the outer half (sparse: fewer trees, spaced unevenly). Map tile index -> plan.
// Guard: the axes run along x, so only a campus facing -x or +x (every v3 and v4 seed) gets a plan; any other facing
// gets none, and its court is drawn bare (paving, bollards, kiosks).
export const AXIS = 2.5;
export const facesX = (heading) => Math.abs(Math.abs(Math.sin(heading)) - 1) < 1e-6;
export function courtPlan(snap, { n, pos }, hq) {
  const out = new Map(), cells = snap.tiles.flatMap((t, i) => (t.k === 'site' && !hq?.tiles.has(i) ? [i] : []));
  if (!hq || !cells.length || !facesX(hq.heading)) return out; // the guard (above)
  const { at } = siteFrame(hq), z = (i) => pos(Math.floor(i / n)), x = (i) => pos(i % n);
  const doors = [-1, 1].map((s) => at(s * HQ.TOWER[0], ENTRANCE.DOOR_OUT)[1]).sort((a, b) => a - b), axes = [doors[0], hq.z, doors[1]];
  const cols = [...new Set(cells.map((i) => i % n))].sort((a, b) => a - b), r = rng(snap.seed * 31 + 7);
  const [kerbCol, farCol] = Math.abs(pos(cols[0]) - hq.x) < Math.abs(pos(cols.at(-1)) - hq.x) ? [cols[0], cols.at(-1)] : [cols.at(-1), cols[0]];
  const toHQ = Math.sign(hq.x - pos(kerbCol)), street = (a, b) => Math.abs(a - b) > TILE + 0.5;
  const tileAt = (col, wz) => cells.find((i) => i % n === col && Math.abs(z(i) - wz) <= TILE / 2);
  const outer = Math.abs(doors[0]) > Math.abs(doors[1]) ? 0 : 1, nearer = (i) => (Math.abs(z(i) - doors[0]) < Math.abs(z(i) - doors[1]) ? 0 : 1);
  for (const i of cells) {
    const col = i % n, row = Math.floor(i / n);
    out.set(i, { axes: axes.map((a) => a - z(i)), things: [], sparse: nearer(i) === outer, street: { px: street(pos(col + 1), x(i)), nx: street(pos(col - 1), x(i)),
      pz: street(pos(row + 1), z(i)), nz: street(pos(row - 1), z(i)) } });
  }
  const put = (kind, i, spots) => i !== undefined && out.get(i).things.push([kind, spots.map(([wx, wz]) => [wx - x(i), wz - z(i)])]);
  r(); // what the feature's half drew when it was picked at random, so the pillars stay as they were
  doors.forEach((a, k) => {
    const half = cells.filter((i) => Math.abs(z(i) - a) < Math.abs(z(i) - doors[1 - k])), mid = half.reduce((m, i) => m + z(i), 0) / half.length;
    const away = Math.sign(mid - a) || 1, side = r() < 0.5 ? -1 : 1, by = [side, -side].map((s) => a + s * (AXIS + 1.1));
    const kerbX = [3.2, 1.2, -1].map((u) => pos(kerbCol) + toHQ * u);
    for (const wz of by) put('pillar', tileAt(kerbCol, wz), kerbX.map((wx) => [wx, wz]));
    if (k !== outer) return;
    const fz = a + away * 7.5;
    put('feature', tileAt(farCol, fz), [0, 1.5, -1.5].flatMap((u) => [0, 1, -1].map((v) => [pos(farCol) + toHQ * u, fz + away * v])));
    put('gather', tileAt(farCol, fz + away * 5), [0, 1.5, -1.5].map((u) => [pos(farCol) + toHQ * u, fz + away * 5])); // beyond the plinth
    put('gather', tileAt(kerbCol, fz), [-2.5, -1, 0.5].map((u) => [pos(kerbCol) + toHQ * u, fz])); // in front of it, toward the avenue
    if (r() < 0.5) for (const wz of by) put('pillar', tileAt(farCol, wz), [3.5, 0, -3.5].map((u) => [pos(farCol) + toHQ * u, wz]));
  });
  return out;
}

// The court's dressing on one tile (plan: from courtPlan): its share of the feature and the pillars (each at the first
// of its places that is free; a pillar's places on both sides of its axis, so it stands on whichever side has room),
// and the gathering spots by the feature, kept open for a group; then, from a loose 3 x 3 grid (jittered), a lighting
// column like the street's with its pool of light (POOL m, whole on the tile), up to four planters with trees (three in the
// outer half, spaced unevenly; some with a bench beside), and up to two spots for small groups standing about, apart
// and off the axes' edges (g.userData.standing: [x, z, count] in the tile's frame, for people.js). All of it in one
// group (name 'dressing'). Nothing on a view axis, within CLEAR.KIOSK m of the kiosk, within CLEAR.KERB m of a side
// facing a street, or over the tile's edge (a building that replaces the tile takes all of it). In a blackout the
// column, the pool, the pillars' panels and the emblem are dark.
export const CLEAR = { KIOSK: 1.5, KERB: 1, EDGE: 0.4 };
const POOL = 3; // a court lamp's pool radius (the street's are 5 m; a 14 m tile has no room for those)
function dressCourt(kit, tile, rand, lit, { axes = [], street = {}, things = [], sparse = false }) {
  const h = TILE / 2, used = [], kiosk = tile.children.find((c) => c.userData.kiosk), g = new THREE.Group();
  tile.updateMatrixWorld(true);
  const kb = kiosk && new THREE.Box3().setFromObject(kiosk).expandByScalar(CLEAR.KIOSK);
  const standing = [];
  g.name = 'dressing';
  tile.add(g);
  const fits = (x, z, r, beside = null) => { // beside: one placed thing it may touch (a bench its planter)
    const edge = (s) => (street[s] ? CLEAR.KERB : CLEAR.EDGE) + r;
    if (x + edge('px') > h || x - edge('nx') < -h || z + edge('pz') > h || z - edge('nz') < -h) return false;
    if (axes.some((a) => Math.abs(z - a) < AXIS + r)) return false;
    if (kb && x + r > kb.min.x && x - r < kb.max.x && z + r > kb.min.z && z - r < kb.max.z) return false;
    return used.every((u) => u === beside || Math.hypot(u[0] - x, u[1] - z) >= u[2] + r + 0.6);
  };
  const dark = kit.steel(palette.charcoal, 0.6), frame = kit.steel(palette.graphite, 0.6);
  for (const [kind, spots] of things) {
    const r = { feature: 1.8, gather: 1.6 }[kind] ?? 0.5, at = spots.find(([x, z]) => fits(x, z, r));
    if (!at || (kind === 'pillar' && used.some((u) => u[3] === 'pillar'))) continue; // one pillar a tile
    const [x, z] = at;
    used.push([x, z, r, kind]);
    if (kind === 'gather') { // an open spot for a group of three to five
      standing.push([x, z, 3 + Math.floor(rand() * 3)]);
    } else if (kind === 'feature') { // a stepped plinth carrying the court's emblem: three lit cyan blades turned against each other on a steel stem, a lit crystal over them
      const emblem = lit ? kit.glow(palette.coldCyan, 1.6) : dark, e = new THREE.Group();
      part(g, box(3, 0.3, 3, 1), kit.concrete(palette.slate), x, 0.35, z);
      part(g, box(2.2, 0.9, 2.2, 1), kit.concrete(palette.charcoal), x, 0.95, z);
      e.position.set(x, 1.4, z);
      g.add(e);
      part(e, cyl(0.06, 0.08, 1.7, 8), frame, 0, 0.85, 0);
      [0, 1, 2].forEach((k) => (part(e, box(1.2 - k * 0.2, 0.07, 0.42, 0), emblem, 0, 0.4 + k * 0.42, 0).rotation.y = (k * Math.PI) / 3.5));
      part(e, new THREE.OctahedronGeometry(0.3, 0), emblem, 0, 1.95, 0).scale.set(0.8, 1.7, 0.8);
    } else { // a wayfinding pillar, its panel lit on both faces, read along the court
      part(g, box(0.5, 0.2, 0.5, 0), frame, x, 0.3, z);
      signBoard(g, 0.4, 2.2, 0.22, frame, lit ? kit.sign('COURT', palette.coldCyan, true) : dark, x, 1.5, z, Math.PI / 2, true);
    }
  }
  const spots = [];
  for (const a of [-4.5, 0, 4.5]) for (const b of [-4.5, 0, 4.5]) spots.push([a + (rand() - 0.5) * 1.4, b + (rand() - 0.5) * 1.4, rand()]);
  spots.sort((p, q) => p[2] - q[2]);
  let lamp = false, trees = 0, groups = 0;
  for (const [x, z, k] of spots) {
    // its arm turned (from k, then on round) to the first way whose head is clear and whose whole pool lies on the tile
    const turn = !lamp && fits(x, z, 0.4) && [0, 1, 2, 3].map((j) => ((Math.floor(k * 4) + j) % 4) * (Math.PI / 2)).find((t) => {
      const hx = x + Math.cos(t) * 1.7, hz = z - Math.sin(t) * 1.7;
      return fits(hx, hz, 0.4) && Math.max(Math.abs(hx), Math.abs(hz)) + POOL <= h;
    });
    if (turn !== undefined && turn !== false) {
      used.push([x, z, 0.4, 'lamp']);
      const head = streetLamp(kit, g, x, z, turn, lit);
      if (lit) part(g, new THREE.CircleGeometry(POOL, 20), lampPool(), head.x, 0.22, head.z).rotation.x = -Math.PI / 2;
      lamp = true;
      continue;
    }
    const tall = 4.5 + k, crown = tall * 0.28; // the crown's reach (parts.js tree) keeps the clearances, not just the planter
    const room = sparse ? k * 0.15 : 0; // the outer half's spacing, uneven: room kept round each of its trees
    if (trees < (sparse ? 3 : 4) && k < 0.8 && fits(x, z, Math.max(1, crown) + room)) { // a planter with a tree, now and then a bench beside it
      used.push([x, z, Math.max(1, crown) + room, 'planter']);
      const raised = new THREE.Group(); // in its own planter (the tree kit's) on the court's paving
      raised.position.y = 0.2;
      g.add(raised);
      tree(kit, raised, x, z, tall, undefined, 'umbrella', true, lit);
      trees++;
      const bx = x + (k < 0.4 ? -1 : 1) * 1.65;
      if (rand() < 0.45 && fits(bx, z, 0.95, used.at(-1))) {
        used.push([bx, z, 0.95, 'bench']);
        part(g, box(0.5, 0.45, 1.8, 1), kit.steel(palette.charcoal, 0.8), bx, 0.425, z);
      }
      continue;
    }
    if (groups < 2 && fits(x, z, 1.1)) { // open paving kept for a small group (2 to 5)
      used.push([x, z, 1.1, 'group']);
      const count = 2 + Math.floor(rand() * 4);
      groups++;
      // People only where the group stands apart (3.7 m from another) and 2 m off an axis band's edge, so groups never line it.
      const apart = standing.every(([sx, sz]) => Math.hypot(sx - x, sz - z) >= 3.7);
      if (apart && !axes.some((a) => Math.abs(z - a) < AXIS + 2)) standing.push([x, z, count]);
    }
  }
  Object.assign(tile.userData, { court: used, standing }); // used: [x, z, r, kind] in the tile's frame, for the tests and probes
}

// The court's security kiosk, the detail kit's (tools/blender/detail_kiosk.py, ADR-0020), front +z. On a kerb tile it
// stands by the kerb facing the avenue, mostly with its barrier arm out along the kerb; elsewhere at (-3, -3), turned
// any of four ways. The seed picks the door's side (away from the arm), the canopy's colour and the post's name; its
// lit slot (service slot, downlight), lamp (ceiling light, monitor), sign and the glass's warm cast are dark in a blackout.
const CANOPIES = [palette.deepRed, palette.armorWhite, palette.hazardPaint, palette.oliveGrey];
const POSTS = ['GATE A', 'GATE B', 'POST 3', 'POST 7', 'CHECK 2', 'WATCH 9']; // invented post names
function securityKiosk(kit, g, rand, lit, kerb) {
  const dark = kit.steel(palette.charcoal, 0.6), door = kit.steel(palette.charcoal, 0.5);
  const on = (make) => (lit ? make() : dark), glass = kit.veil(palette.glassBand, 0.35, ...(lit ? [palette.warmWindow, 0.5] : []));
  const arm = kerb && rand() < 0.75, canopy = pick(rand, CANOPIES), name = pick(rand, POSTS);
  const [x, z, turn] = kerb ? [4.6, 3, Math.PI / 2] : [-3, -3, Math.floor(rand() * 4) * (Math.PI / 2)];
  const shut = arm || rand() < 0.5 ? 'door_r' : 'door_l'; // the arm swings out on the +x side
  const k = kitPart(kit, g, 'kiosk', { base: kit.concrete(palette.slate), frame: kit.steel(palette.graphite, 0.6),
    panel: kit.steel(palette.gunmetal, 0.6), glass, canopy: kit.steel(canopy, 0.6),
    door_l: door, door_r: door, boom: kit.steel(palette.armorWhite, 0.6), stripe: kit.steel(palette.deepRed, 0.7),
    lit: on(() => kit.glow(palette.warmWindow, 2.5)), lamp: on(() => kit.glow(palette.warmWindow, 1)),
    sign: on(() => kit.sign(name, palette.coldCyan)) }, x, 0.19, z, turn);
  for (const slot of [shut, ...(arm ? [] : ['boom', 'stripe'])]) k.getObjectByName(slot).removeFromParent();
  k.userData.kiosk = { arm, door: shut === 'door_r' ? 'door_l' : 'door_r', canopy, name, turn }; // for the tests and probes
}

// A building site, from the works kit (tools/blender/works_*.py): the raw concrete core of what is going up (0.62 of
// the lot across, floors high), scaffold bays round the top third of it (2 m levels, three to ten of them), debris
// netting on about half the bays, a work-light mast on its top deck and another on the ground, a hoarding round the
// lot with its sodium band, a site cabin in the gap on the street side, stacks of pallets, a rebar bundle and rubble by
// the back corners, and now and then a tower crane over a corner. One rand() draw, as before (the crane), so the lots
// after it keep their draws; the netting is chosen by a hash of each bay, stable from load to load. Lights only with
// lit (a blackout darkens them); steady.
export function construction(kit, floors, rand, lit, fw) {
  const g = new THREE.Group(), H = Math.max(floors, 1) * F, roles = worksRoles(kit, lit), core = fw * 0.62, half = core / 2, c = fw * 0.54;
  const lights = { ...roles, lit: lit ? kit.glow(palette.glare, 3) : roles.lit }; // the masts' lamps: work light, not a window
  const netted = (level, side, k) => (Math.sin(level * 12.9898 + side * 78.233 + k * 37.719 + floors * 4.1 + fw * 1.7) * 43758.5453 % 1 + 1) % 1 < 0.5;
  part(g, box(core, H, core, 1), kit.concrete(palette.gunmetal), 0, H / 2, 0);
  // Scaffold: on each face of the core, bays 2.5 m along (stretched to fit) and 2 m high, round the top third of the
  // core (three to ten levels), never the ground level (the cabin's); netting on about half of them.
  const n = Math.max(1, Math.round(core / 2.5)), sx = core / (n * 2.5), levels = Math.ceil(H / 2);
  const wrap = Math.min(10, Math.max(3, Math.round(levels / 3)));
  for (let level = Math.max(1, levels - wrap); level < levels; level++) {
    for (let side = 0; side < 4; side++) {
      const turn = side * Math.PI / 2, [ux, uz] = [Math.cos(turn), -Math.sin(turn)], [ox, oz] = [Math.sin(turn), Math.cos(turn)];
      for (let k = 0; k < n; k++) {
        const along = -half + (k + 0.5) * (core / n);
        const [bx, bz] = [ux * along + ox * half, uz * along + oz * half];
        kitPart(kit, g, 'kit-works/scaffold_bay', roles, bx, level * 2, bz, turn, sx, 1, 1);
        if (netted(level, side, k)) kitPart(kit, g, 'kit-works/scaffold_net', roles, bx, level * 2, bz, turn, sx, 1, 1);
      }
    }
  }
  // The hoarding round the lot, panels 2.5 m long (stretched to fit), faces outward.
  const m = Math.max(1, Math.round(fw / 2.5)), hx = fw / (m * 2.5);
  for (let side = 0; side < 4; side++) {
    const turn = side * Math.PI / 2, [ux, uz] = [Math.cos(turn), -Math.sin(turn)], [ox, oz] = [Math.sin(turn), Math.cos(turn)];
    for (let k = 0; k < m; k++) {
      const along = -fw / 2 + (k + 0.5) * (fw / m);
      kitPart(kit, g, 'kit-works/hoarding', roles, ux * along + ox * (fw / 2), 0, uz * along + oz * (fw / 2), turn, hx, 1, 1);
    }
  }
  // A cabin on the street side (+z), in the gap between the core and the hoarding; a light mast and clutter behind.
  const gap = (fw - core) / 2, q = half + gap / 2; // q: the gap's centre line
  kitPart(kit, g, 'kit-works/cabin', roles, 0, 0, q, 0, Math.min(1, (core - 1) / 6), 1, Math.min(1, (gap - 0.3) / 2.5));
  kitPart(kit, g, 'kit-works/light_mast', lights, -q, 0, -q, Math.PI * 0.25, 0.8, 0.8, 0.8); // its lamps toward the core
  kitPart(kit, g, 'kit-works/light_mast', lights, half - 1, H, -(half - 1), -Math.PI * 0.25, 0.9, 0.9, 0.9); // on the top deck, its lamps over the works
  kitPart(kit, g, 'kit-works/pallets', roles, q, 0, -q, 0.3);
  kitPart(kit, g, 'kit-works/rebar', roles, 0, 0, -q, 0, Math.min(1, core / 6.5), 1, 1);
  kitPart(kit, g, 'kit-works/rubble', roles, -q, 0, q, 0, Math.min(0.6, gap / 3.2), 0.7, Math.min(0.6, gap / 3.2));
  if (rand() < 0.35) towerCrane(kit, g, c, 0, c, H + 18, 1, lit);
  return g;
}
