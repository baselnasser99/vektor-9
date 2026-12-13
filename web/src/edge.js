// The city's growing edge and its outskirts (exchange item 026 step 2). Decoration only, all from the snapshot (the
// extent, the layout, the tiles; ADR-0002, ADR-0021), from the works kit (parts.js KIT_WORKS) and palette materials.
// - grow: on each open block with a closed neighbour (the built edge) about one empty lot in three, chosen by the
//   lot's own seed, is unfinished (the rest keep their plaza dressing): dark gravel over half to three quarters of
//   it, offset, a little dark rubble, rebar, pallets, on about half of them a fenced works corner with a cabin and a
//   light mast, on at most one in three a crane (none within 60 m of another, or of a building site's tile, whose own
//   crane may stand there). The closed land just past each closed side is being cleared (piles, fence runs).
// - out: at most two yards past each open block's side facing closed land or the map edge, 30 to 160 m out beside
//   the lines the streets will run out on, thinning with distance, only on the plateau: a fence on three or four
//   sides with a gate, containers stacked up to two (one plain box per stack in the kit container's size and
//   material), a cabin, pallets, a light mast; a faint broken track of dark ground out to it. Seeded per block side,
//   older sides placed first, so a new block never moves the yards of a side that stays put.
// Lights follow the power of the block they belong to: dark in a blackout. Nothing on a road, ramp, pier or gateway
// footprint: the +x road's corridor, the young link, the interchange's tiles, the rail line.
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, part, rng, slab } from './geometry.js';
import { kitPart, towerCrane, worksRoles } from './parts.js';
import { HALF, TILE } from './world.js';
import { railLine } from './terrain.js';

const ALL = new Set(['grow', 'out']); // the tests build one part alone
const ROAD = 40, LINK = 9.25; // desert.js: the +x road's kept corridor; the young link's half-width
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const hash = (...v) => v.reduce((h, x) => Math.imul(h ^ (x + 0x9e37), 0x85ebca6b) >>> 0, 0x2606) >>> 0;
const PANEL = 3.76, LONG = 1.5; // the kit fence's panel (m); fences here stretch it this much (fewer panels)
const [CL, CH, CW] = [6.12, 2.59, 2.48]; // the kit container's length, height and width (kit-works/container)

// Blocks on the built edge: open, with a closed neighbour inside the map (a full city has none).
export function edgeBlock(layout, a, b) {
  const nb = layout.cross.length - 1;
  return layout.openBlock(a, b) && DIRS.some(([da, db]) => {
    const [A, B] = [a + da, b + db];
    return A >= 0 && B >= 0 && A < nb && B < nb && !layout.openBlock(A, B);
  });
}
// Whether tile (col, row) is an empty lot drawn unfinished (city.js skips its plaza dressing): about one in three of
// the edge blocks' empty lots, by the lot's own seed.
export const unfinishedLot = (layout, t, col, row, flags = ALL) => flags.has('grow') && t.k === 'lot' && hash(t.s, 33) % 3 === 0
  && edgeBlock(layout, Math.floor(col / HALF), Math.floor(row / HALF));

// What buildEdge reads from the snapshot (city.js buildCity).
export function edgeTiles(snap, layout, flags = ALL) {
  const { n, pos } = layout, info = { lots: [], roads: [], rails: [], builds: [] };
  info.on = (a, b) => snap.tiles[(b * HALF + HALF / 2) * n + a * HALF + HALF / 2].on !== false; // a block's power: its centre tile's
  snap.tiles.forEach((t, i) => {
    const col = i % n, row = Math.floor(i / n), at = [pos(col), pos(row)];
    if (t.k === 'road') info.roads.push(at);
    if (t.k === 'rail') info.rails.push(at);
    if (t.k === 'build') info.builds.push(at);
    if (layout.openTile(col, row) && unfinishedLot(layout, t, col, row, flags)) info.lots.push([...at, t.on !== false, t.s]);
  });
  return info;
}
// info (edgeTiles): { lots: [[x, z, on, seed]], roads: [[x, z]], rails: [[x, z]], builds: [[x, z]],
// on: (a, b) => whether block (a, b) has power }.
export function buildEdge(kit, layout, height, info, flags = ALL) {
  const root = new THREE.Group(), { cross } = layout, nb = cross.length - 1;
  root.userData.yards = []; // each yard: { axis, line, d, from, gate, off } (ends.js trackPlan)
  const dark = { ...worksRoles(kit, false), rubble: kit.concrete(palette.blackenedConcrete) }, roles = { ...worksRoles(kit), rubble: dark.rubble };
  const lights = { ...roles, lit: kit.glow(palette.glare, 3) }, gravel = kit.concrete(palette.scorched);
  const put = (name, x, y, z, turn = 0, s = 1, r = roles) => kitPart(kit, root, `kit-works/${name}`, r, x, y, z, turn, s, s, s);
  const ground = (x, z) => (layout.openAt(x, z) && Math.max(Math.abs(x), Math.abs(z)) < layout.hi ? 0.18 : height(x, z) - 0.1);
  const roadRects = info.roads.map(([x, z]) => [x - TILE / 2, x + TILE / 2, z - TILE / 2, z + TILE / 2]);
  const rail = railLine(info.rails);
  const clear = (x, z, r) => {
    if (x > 0 && Math.abs(z) < ROAD + r) return false; // the bridge and the boulevard out (piers, East Gate)
    if (layout.gateRoad && x > layout.gateRoad.from - 8 - r && Math.abs(z) < LINK + 8 + r) return false; // the young link
    if (roadRects.some(([x0, x1, z0, z1]) => x > x0 - 6 - r && x < x1 + 6 + r && z > z0 - 6 - r && z < z1 + 6 + r)) return false;
    if (rail && Math.abs((x - rail.mx) * -rail.uz + (z - rail.mz) * rail.ux) < 10 + r) return false;
    return true;
  };
  const flat = (x, z, r) => [[0, 0], [r, r], [-r, r], [r, -r], [-r, -r]].every(([dx, dz]) => Math.abs(height(x + dx, z + dz)) < 0.8); // the plateau only
  // A fence from (x0, z0) to (x1, z1), its panels stretched to about LONG times the kit's; a gate at `gate` (0..1).
  const fence = (x0, z0, x1, z1, gate = -1, r = roles) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / (PANEL * LONG))), turn = Math.atan2(-(z1 - z0), x1 - x0);
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n, [x, z] = [x0 + (x1 - x0) * f, z0 + (z1 - z0) * f];
      kitPart(kit, root, `kit-works/${gate >= 0 && k === Math.floor(gate * n) ? 'fence_gate' : 'fence'}`, r, x, ground(x, z), z, turn, len / (n * PANEL), 1, 1);
    }
  };
  // A stack of containers as one box in the kit container's size and body material (12 triangles, not 600 a box).
  const stack = (x, y, z, turn, count) => {
    const m = part(root, box(CL, CH * count, CW, 0), roles.body, x, y + (CH * count) / 2, z);
    m.rotation.y = turn;
  };

  if (flags.has('grow')) {
    const cranes = [...info.builds]; // a building site's own crane may stand on any of these
    for (const [x, z, on, seed] of info.lots) { // the edge blocks' empty lots, unfinished
      const rand = rng(hash(seed, 26)), y = 0.18, h = TILE / 2 - 1, r = on ? roles : dark;
      const [gx, gz] = [0.7 + rand() * 0.17, 0.7 + rand() * 0.17], [ox, oz] = [rand() - 0.5, rand() - 0.5]; // gravel over half to three quarters, offset, never edge to edge
      part(root, slab(2 * h * gx, 0.04, 2 * h * gz), gravel, x + ox * 2 * (h * (1 - gx) - 0.5), y + 0.02, z + oz * 2 * (h * (1 - gz) - 0.5));
      for (let k = 0; k < 1 + Math.floor(rand() * 2); k++) put('rubble', x + (rand() - 0.5) * 2 * (h - 2), y, z + (rand() - 0.5) * 2 * (h - 2), rand() * 6, 0.6 + rand() * 0.5, r);
      if (rand() < 0.5) put('rebar', x + (rand() - 0.5) * 6, y, z + (rand() - 0.5) * 6, rand() * 3);
      for (let k = 0; k < Math.floor(rand() * 3); k++) put('pallets', x + (rand() - 0.5) * 8, y, z + (rand() - 0.5) * 8, rand() * 3);
      const corner = rand() < 0.5, [cx, cz] = [rand() < 0.5 ? -1 : 1, rand() < 0.5 ? -1 : 1], crane = rand() < 1 / 3, mast = 28 + rand() * 16;
      if (corner) { // a fenced works corner, its cabin and light
        const [ax, az] = [x + cx * h, z + cz * h];
        fence(ax, az, ax - cx * h, az, 0.7, r);
        fence(ax, az, ax, az - cz * h, -1, r);
        put('cabin', ax - cx * 4.5, y, az - cz * 2.4, cz > 0 ? Math.PI : 0, 1, r);
        put('light_mast', ax - cx * 1.5, y, az - cz * 6, cx > 0 ? -Math.PI / 2 : Math.PI / 2, 0.8, on ? lights : dark);
      }
      const [kx, kz] = [x - h + 3, z - h + 3];
      if (crane && !cranes.some(([px, pz]) => Math.hypot(px - kx, pz - kz) < 60)) { // over a building still low
        cranes.push([kx, kz]);
        towerCrane(kit, root, kx, y, kz, mast, 1, on);
      }
    }
    for (let a = 0; a < nb; a++) for (let b = 0; b < nb; b++) { // the closed land past each closed side, being cleared
      if (!edgeBlock(layout, a, b)) continue;
      DIRS.forEach(([da, db], s) => {
        const [A, B] = [a + da, b + db];
        if (A < 0 || B < 0 || A >= nb || B >= nb || layout.openBlock(A, B)) return;
        const rand = rng(hash(a, b, s, 1)), along = da ? 'z' : 'x', [u0, u1] = along === 'z' ? [cross[b].c, cross[b + 1].c] : [cross[a].c, cross[a + 1].c];
        const line = da ? cross[da > 0 ? a + 1 : a] : cross[db > 0 ? b + 1 : b], base = line.c + (da || db) * (line.w / 2 + 3); // just past its far kerb
        const at = (u, o) => (along === 'z' ? [base + da * o, u] : [u, base + db * o]);
        for (let k = 0; k < Math.round((u1 - u0) / 12); k++) {
          const [x, z] = at(u0 + 6 + rand() * (u1 - u0 - 12), 2 + rand() * 10), pick = rand(), turn = rand() * 6, s2 = 0.8 + rand() * 0.6;
          if (!clear(x, z, 3)) continue;
          const y = ground(x, z);
          if (pick < 0.45) put('rubble', x, y, z, turn, s2);
          else if (pick < 0.65) put('rebar', x, y, z, along === 'z' ? Math.PI / 2 : 0);
          else if (pick < 0.9) for (let j = 0; j < 2; j++) put('pallets', x + j * 1.3, y, z, 0);
          else stack(x, y, z, along === 'z' ? Math.PI / 2 : 0, 1);
        }
        if (rand() < 0.8) { // a fence run along part of the side, with a gate
          const f0 = u0 + 8 + rand() * (u1 - u0) * 0.3, f1 = f0 + 14 + rand() * 16, [p, q] = [at(f0, 1), at(Math.min(f1, u1 - 6), 1)];
          if (clear(p[0], p[1], 2) && clear(q[0], q[1], 2)) fence(p[0], p[1], q[0], q[1], 0.5, info.on(a, b) ? roles : dark);
        }
      });
    }
  }

  if (flags.has('out')) {
    const ext = layout.extent, placed = [], tick = (a, b) => (ext ? ext[b * nb + a] : 0);
    const sides = [];
    for (let a = 0; a < nb; a++) for (let b = 0; b < nb; b++) {
      if (!layout.openBlock(a, b)) continue;
      DIRS.forEach(([da, db], s) => { if (!layout.openBlock(a + da, b + db)) sides.push([tick(a, b), a, b, s]); });
    }
    sides.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2] || p[3] - q[3]); // older sides first: a new block never displaces them
    const builtNear = (x, z, r) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([dx, dz]) => layout.openAt(x + dx, z + dz) && Math.max(Math.abs(x + dx), Math.abs(z + dz)) < layout.hi);
    for (const [, a, b, s] of sides) {
      const [da, db] = DIRS[s], rand = rng(hash(a, b, s, 2)), along = da ? 'z' : 'x', on = info.on(a, b), r = on ? roles : dark;
      const line = da ? cross[da > 0 ? a + 1 : a] : cross[db > 0 ? b + 1 : b], ends = along === 'z' ? [cross[b], cross[b + 1]] : [cross[a], cross[a + 1]];
      for (let k = 0; k < 2; k++) {
        const out = 30 + 130 * rand() ** 1.3, keep = rand() < (1 - (out - 30) / 150) ** 1.2, end = ends[rand() < 0.5 ? 0 : 1], side = rand() < 0.5 ? -1 : 1;
        const [w, l] = [14 + rand() * 10, 18 + rand() * 14], gate = rand(), rows = rand(), mast = rand() < 0.45, cabin = rand() < 0.6, open = rand() < 0.5; // all draws made first
        const extra = Array.from({ length: 12 }, rand);
        if (!keep) continue;
        // The yard beside the line the street will run out on (end), its long side along it, `out` m past the side.
        const off = end.c + side * (end.w / 2 + 4 + w / 2), dist = line.c + (da || db) * (line.w / 2 + out);
        const [x, z] = along === 'z' ? [dist, off] : [off, dist], [hx, hz] = along === 'z' ? [l / 2, w / 2] : [w / 2, l / 2];
        const rr = Math.hypot(hx, hz);
        if (!clear(x, z, rr) || !flat(x, z, rr) || builtNear(x, z, rr + 24)) continue;
        if (placed.some(([px, pz, ph, pv]) => Math.abs(px - x) < ph + hx + 6 && Math.abs(pz - z) < pv + hz + 6)) continue;
        placed.push([x, z, hx, hz]);
        root.userData.yards.push({ axis: along === 'z' ? 'x' : 'z', line: end.c, d: da || db, from: line.c + (da || db) * (line.w / 2), gate: dist - (da || db) * (along === 'z' ? hx : hz), off: end.c + side * (end.w / 2 + 2.5) }); // ends.js tracks: the street it is beside, its gate, its track's line
        const y = Math.max(...[[0, 0], [hx, hz], [-hx, hz], [hx, -hz], [-hx, -hz]].map(([dx, dz]) => height(x + dx, z + dz))) - 0.1;
        const gx = along === 'z' ? -side : 0, gz = along === 'z' ? 0 : -side; // the side facing the line: its gate
        const walls = [[[-hx, -hz], [hx, -hz]], [[hx, -hz], [hx, hz]], [[hx, hz], [-hx, hz]], [[-hx, hz], [-hx, -hz]]];
        walls.forEach(([p, q]) => {
          const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], facing = (gx !== 0 && Math.sign(mid[0]) === gx) || (gz !== 0 && Math.sign(mid[1]) === gz);
          const back = (gx !== 0 && Math.sign(mid[0]) === -gx) || (gz !== 0 && Math.sign(mid[1]) === -gz);
          if (back && open) return; // fenced on three sides: the back stays open
          fence(x + p[0], z + p[1], x + q[0], z + q[1], facing ? 0.3 + gate * 0.4 : -1, r);
        });
        const turn = along === 'z' ? 0 : Math.PI / 2; // containers along the yard's long side
        let e = 0;
        for (let c = 0; c < 2 + Math.floor(rows * 3); c++) { // containers in a row, stacked up to two
          const u = -0.5 + (c + 0.5) / 5, n = 1 + Math.floor(extra[e++ % 12] * 2);
          const [cx, cz] = along === 'z' ? [x + u * (l - 4), z - side * (hz - 2.2)] : [x - side * (hx - 2.2), z + u * (l - 4)];
          stack(cx, y, cz, turn, n);
        }
        if (cabin) put('cabin', along === 'z' ? x - hx + 4 : x + side * (hx - 2.5), y, along === 'z' ? z + side * (hz - 2.5) : z - hz + 4, turn, 1, r);
        for (let j = 0; j < 1 + Math.floor(extra[e++ % 12] * 2); j++) put('pallets', x + (extra[e++ % 12] - 0.5) * hx, y, z + (extra[e++ % 12] - 0.5) * hz, extra[e++ % 12] * 3);
        if (mast) put('light_mast', x + hx - 1.5, y, z + hz - 1.5, Math.PI * 1.25, 0.8, on ? lights : dark);
        // A faint broken track from the built edge out to the yard's gate: short dashes of dark ground, some missing.
        const t0 = line.c + (da || db) * (line.w / 2 + 2), t1 = dist - (da || db) * (along === 'z' ? hx : hz), tl = Math.abs(t1 - t0), lane = end.c + side * (end.w / 2 + 2.5);
        const tr = rng(hash(a, b, s, k, 3));
        for (let d = 0; d < tl - 3; d += 7) {
          const v = t0 + (da || db) * (d + 1.5), [px, pz] = along === 'z' ? [v, lane] : [lane, v], keepDash = tr() < 0.6, len = 2 + tr() * 2;
          if (!keepDash || !clear(px, pz, 2) || builtNear(px, pz, 4)) continue;
          part(root, slab(along === 'z' ? len : 2.2, 0.02, along === 'z' ? 2.2 : len), gravel, px, height(px, pz) - 0.08, pz);
        }
      }
    }
  }
  return root;
}
