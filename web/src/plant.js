// The power plant on every plant tile and on the sample page: one of three layouts assembled from the Blender plant kit
// (tools/blender/plant_kit.py, web/assets/models/kit-plant, parts.js KIT_PLANT; ADR-0023, which supersedes ADR-0018's
// shapes built in code).
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, part, rng, signBoard } from './geometry.js';
import { kitPart, pipe } from './parts.js';
import { OPERATORS, pick } from './world.js';

// A plant tile's plant (city.js buildCity): its own generator from the tile's seed, so the tile's other draws (its
// placement) stay as they were.
export const plantOn = (kit, t) => powerPlant(kit, rng(t.s * 19 + 11), t.on);

// The plant kit's slots in palette materials by role, in the city's dark tones (gunmetal and charcoal cladding on the
// shells, stacks and dome, slate cladding on the hall, slate steel members; no bright metal) and its red light: the
// throat, the rim and ring lines, the hall's windows and lamps breathing with the reactor (kit.breathe), steady red
// warning lamps. m: the few the code-built parts use; lit false darkens every light.
export function plantRoles(kit, lit = true) {
  const off = (m) => (lit ? m : kit.steel(palette.charcoal, 0.6));
  const m = {
    wall: kit.cladding(palette.slate), shell: kit.cladding(palette.gunmetal), base: kit.concrete(palette.slate),
    ti: kit.steel(palette.gunmetal, 0.6), frame: kit.steel(palette.slate, 0.6), roof: kit.cladding(palette.charcoal),
    dark: kit.steel(palette.charcoal, 0.6), mech: kit.steel(palette.slate, 0.6), hazard: kit.steel(palette.hazardPaint, 0.7),
    amber: off(kit.breathe(palette.winCrimson, 0.8)), lamp: off(kit.breathe(palette.winCrimson, 1.2)), ice: off(kit.glow(palette.coldWhite, 0.8)),
  };
  const roles = {
    shell: m.shell, wall: m.wall, roof: m.roof, trim: m.ti, frame: m.frame, base: m.base,
    fill: m.dark, dark: m.dark, mech: m.mech, tank: m.mech, bushing: m.ti, hazard: m.hazard,
    // the high windows in the glass the city's kiosks use (tiles.js), lit from within in the city's window red
    window: kit.veil(palette.glassBand, 0.35, ...(lit ? [palette.winBlood, 0.6] : [])), amber: m.amber, ice: m.ice,
    throat: off(kit.breathe(palette.coreCrimson, 0.9)), rim: off(kit.breathe(palette.relayRim, 1.6)),
    red: off(kit.warning()), lit: m.ice, concrete: m.shell, grate: m.dark, slats: m.roof, // the detail kit's slots
  };
  return { m, roles };
}

// A grid plant on the 12 m lot, one of three layouts by the tile's own generator (rand), mirrored or not: a cooling
// tower with a flanged stack, a pipe rack and a tank; twin cooling towers with a slim flanged stack; or a domed
// containment with a bank of fan cells and a twin-flue stack in its lattice. In front of each the turbine hall (its lower
// annex always toward +x), the gate in a hazard frame with a door beside it, the operator's name over it, a switchgear
// bay and transformers. The same draws in the same order as the code-built plant before it (the operator, the layout,
// the mirror, then the heights), so every tile keeps its plant (tests/fixtures/plant-seeds-main.json). Each kit part is
// baked into the city's merged meshes, which share the palette materials with the rest of the city; its `_near` piece
// (rails, ribs, ladders) goes into `detail`, drawn only near the camera. Lights are the kit's lit slots and the gate's
// lamps, all dark in a blackout (lit false).
export function powerPlant(kit, rand, lit) {
  const g = new THREE.Group(), d = new THREE.Group();
  d.name = 'detail';
  g.add(d);
  const sign = (lit ? (m) => m : () => kit.steel(palette.charcoal, 0.6))(kit.sign(pick(rand, OPERATORS), palette.coldWhite));
  const { m, roles } = plantRoles(kit, lit);
  const detailRoles = { ...roles, frame: m.hazard }; // the detail kit's shutter and transformer: a hazard frame
  const layout = Math.floor(rand() * 3), sx = rand() < 0.5 ? 1 : -1, X = (x) => sx * x;
  g.userData = { layout: ['tower', 'twin', 'reactor'][layout], mirrored: sx < 0, heights: {} }; // for the tests
  const H = g.userData.heights;
  // A plant kit part at (x, y, z) (x before the mirror; the part itself never mirrored), turned and scaled, in `g`, and
  // its near piece in `d` if it has one. Not instanced: baked with the lot, so it costs no draw call of its own.
  const put = (name, x, y, z, turn = 0, s = [1, 1, 1], near = true) => {
    for (const [file, into] of near ? [[name, g], [`${name}_near`, d]] : [[name, g]]) {
      const o = kit.model(`kit-plant/${file}`, roles);
      o.position.set(X(x), y, z);
      o.rotation.y = turn;
      o.scale.set(...s);
      into.add(o);
    }
  };

  part(g, box(12, 0.25, 12, 0), m.base, 0, 0.125, 0); // the yard
  part(g, box(12, 1.1, 0.3, 0), m.frame, 0, 0.8, -5.85); // a low wall round the back and sides
  for (const x of [-5.85, 5.85]) part(g, box(0.3, 1.1, 7, 0), m.frame, x, 0.8, -2.5);

  // The kit's tower is 3.5 m at the foot and 22 m tall over its 2 m inlet; its stack 0.75 m and 30 m.
  const tower = (x, z, r, h) => put('cooling_tower', x, 0.25, z, 0, [r / 3.5, h / 22, r / 3.5]);
  const stack = (x, z, h, r = 0.75) => put('stack_flanged', x, 0.25, z, 0, [r / 0.75, h / 30, r / 0.75]);
  // The hall from the kit (8 x 7 x 5 m), scaled to w x h x dd, with the gate, the door, its lamp and the operator's
  // name in code; the name centred on the hall proper (x -4 to 1.5 of the kit's 8 m; the annex beyond).
  const hall = (x, z, w, h, dd) => {
    const front = z + dd / 2;
    H.hall = h;
    put('turbine_hall', x, 0.25, z, 0, [w / 8, h / 7, dd / 5]);
    const gx = x - sx * w * 0.12;
    kitPart(kit, g, 'shutter', detailRoles, X(gx), 0.25, front, 0, 1, 0.9, 1);
    for (const s of [-1, 1]) part(g, box(0.3, 3, 0.2, 0), m.hazard, X(gx) + s * 1.85, 1.75, front + 0.1);
    const door = gx + sx * 2.7;
    part(g, box(0.5, 0.18, 0.3, 0), m.lamp, X(door), 2.8, front + 0.16);
    part(g, box(1, 2.2, 0.08, 0), m.mech, X(door), 1.35, front + 0.03);
    part(g, box(0.15, 0.15, 0.08, 0), m.ice, X(door) + 0.7, 1.6, front + 0.05);
    signBoard(g, Math.min(5, (5.5 * w) / 8 - 1), 0.9, 0.2, m.dark, sign, X(x) - (1.25 * w) / 8, Math.min(h - 1.6, 5.6), front + 0.12);
  };
  // The transformers (detail kit) beside a switchgear bay, both on the keep-out strip.
  const yard = (x, z, n) => {
    for (let k = 0; k < n; k++) kitPart(kit, g, 'transformer', detailRoles, X(x + 0.5), 0.25, z + (k - (n - 1) / 2) * 1.9);
    put('switchgear', x - 1.5, 0.25, z, Math.PI / 2, [1, 1, 1], false);
    part(g, box(1.1, 0.02, n * 1.9 + 0.6, 0), m.hazard, X(x + 0.5), 0.26, z);
  };
  const rack = (x, z0, z1, y = 0.25) => { // pipe rack sections along z, 4 m each, stretched to fit
    const n = Math.max(1, Math.round(Math.abs(z1 - z0) / 4)), len = (z1 - z0) / n;
    for (let k = 0; k < n; k++) put('pipe_rack', x, y, z0 + (k + 0.5) * len, Math.PI / 2, [Math.abs(len) / 4, 1, 1], false);
  };

  if (layout === 0) { // one big tower and a flanged stack, a pipe rack and a tank behind the hall
    tower(2.4, -2.4, 3.5, (H.tower = 22 + rand() * 6));
    stack(-4.6, -4.6, (H.stack = 30 + rand() * 6));
    hall(-1.9, 3.2, 7.6, 6.5 + rand() * 1.5, 5);
    yard(4.4, 3.4, 2);
    rack(-2.6, 0.6, -3.4);
    put('storage_tank', -4.55, 0.25, -1.2);
    pipe(kit, g, [[X(-2.6), 4.85, -3.3], [X(-2.6), 4.85, -3.9], [X(-1.2), 4.85, -3.9], [X(-0.4), 3.4, -3.3]], 0.3, m.shell, 8);
    pipe(kit, g, [[X(-3.75), 3.3, -1.2], [X(-2.9), 3.3, -1.2], [X(-2.9), 3.67, -1.2]], 0.14, m.frame, 6);
  } else if (layout === 1) { // twin towers behind a long hall, a slim flanged stack
    const h = (H.tower = 16 + rand() * 3);
    tower(-3.1, -3.0, 2.6, h);
    tower(3.1, -3.0, 2.5, (H.tower2 = h - 2 - rand() * 2));
    hall(-1.5, 3.6, 8.6, 5.5 + rand(), 4.2);
    yard(4.6, 3.4, 1);
    stack(-5, 0.6, (H.stack = 22 + rand() * 4), 0.5);
  } else { // a domed containment, a bank of fan cells, a twin-flue stack in its frame
    const h = (H.reactor = 12 + rand() * 4);
    put('containment', 2.5, 0.25, -2.4, -sx * Math.PI / 2, [1, h / 12, 1]); // its hatch toward the lot's middle
    const th = (H.stack = 26 + rand() * 6);
    rand(); // the code-built plant's second stack: drawn and dropped, so the hall keeps its height
    put('stack_twin', -4.0, 0.25, -4.75, 0, [1, th / 26, 1]);
    put('cooling_cells', -4.2, 0.25, -1.45, Math.PI / 2, [0.7, 0.9, 0.7]);
    hall(-1.9, 3.2, 7.6, 7 + rand(), 5);
    yard(4.4, 3.6, 2);
    pipe(kit, g, [[X(-1.5), 7, 0.7], [X(-1.5), 7, -0.6], [X(-0.6), 7, -1.4]], 0.32, m.shell, 8);
  }
  return g;
}
