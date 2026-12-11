// The interchange's land as a building site: while the interchange is planned but carries no cars (city.js cityPlan:
// layout.planned, not layout.expressway), its road tiles are fenced off with hoarding round each block's part (open
// to the corridors between blocks and to the young link), with formwork, rebar and rubble at the pier bases every 24 m
// along the planned carriageways and decks, up to three cranes 60 m apart, stacked cabins, pallets and work lights.
// Decoration only, from the snapshot's road tiles and the works kit (parts.js KIT_WORKS); gone once the interchange
// is drawn. Its lights follow each tile's power (dark in a blackout). Nothing stands within 2 m of the young link
// (LINK + 2) or on the +x corridor between the blocks.
import * as THREE from 'three';
import { palette } from './palette.js';
import { rng } from './geometry.js';
import { kitPart, towerCrane, worksRoles } from './parts.js';
import { HALF, TILE } from './world.js';
import { plan } from './interchange.js';

export const LINK = 9.25; // the young link's half-width (desert.js youngLink)
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const hash = (...v) => v.reduce((h, x) => Math.imul(h ^ (x + 0x9e37), 0x85ebca6b) >>> 0, 0x2606) >>> 0;

// The site's parts, in a group (empty when there is no site); height(x, z): the desert's ground there.
export function interchangeSite(kit, layout, height) {
  const root = new THREE.Group(), roads = layout.roadTiles;
  if (!layout.planned || layout.expressway || !roads.length) return root;
  const roles = worksRoles(kit), dark = worksRoles(kit, false), lit = { ...roles, lit: kit.glow(palette.glare, 3) }, rand = rng(2627);
  const power = (on) => (on ? roles : dark); // a tile's lights only while it has power
  const put = (name, x, y, z, turn = 0, s = 1, r = roles) => kitPart(kit, root, `kit-works/${name}`, r, x, y, z, turn, s, s, s);
  const ground = (x, z) => (layout.openAt(x, z) && Math.max(Math.abs(x), Math.abs(z)) < layout.hi ? 0.18 : height(x, z) - 0.1);
  const link = (x, z, m, back = m) => layout.gateRoad && x > layout.gateRoad.from - back && Math.abs(z) < LINK + m; // near the young link
  const tiles = new Set(roads.map(([, , c, r]) => `${c},${r}`));
  for (const [x, z, col, row, on] of roads) { // hoarding round each block's part of the interchange's land
    const y = ground(x, z), h = TILE / 2 - 0.8;
    for (const [dc, dr] of DIRS) {
      const corridor = dc ? (dc > 0 ? (col + 1) % HALF === 0 : col % HALF === 0) : dr > 0 ? (row + 1) % HALF === 0 : row % HALF === 0;
      if (!corridor && tiles.has(`${col + dc},${row + dr}`)) continue;
      const ex = x + dc * h, ez = z + dr * h;
      if (link(ex, ez, 2)) continue; // the young link crosses: left open
      const n = Math.round((2 * h) / 2.5), turn = dc ? (dc > 0 ? Math.PI / 2 : -Math.PI / 2) : dr > 0 ? 0 : Math.PI;
      for (let k = 0; k < n; k++) {
        const u = -h + (k + 0.5) * ((2 * h) / n), [px, pz] = dc ? [ex, z + u] : [x + u, ez];
        if (!link(px, pz, 3, 4)) kitPart(kit, root, 'kit-works/hoarding', power(on), px, y, pz, turn, (2 * h) / (n * 2.5), 1, 1);
      }
    }
  }
  const inSite = (x, z, m) => roads.some(([tx, tz]) => Math.abs(x - tx) < TILE / 2 - m && Math.abs(z - tz) < TILE / 2 - m) && !link(x, z, 5, 6);
  const P = plan(layout), bases = [];
  for (const d of [{ pts: [[P.x0, 0, P.z0 - 9], [layout.hi, 0, P.z0 - 9]] }, { pts: [[P.x0, 0, P.z0 + 9], [layout.hi, 0, P.z0 + 9]] }, ...P.decks]) { // pier bases every 24 m
    let run = 12;
    d.pts.forEach((p, i) => {
      if (i) run += Math.hypot(p[0] - d.pts[i - 1][0], p[2] - d.pts[i - 1][2]);
      if (run < 24) return;
      run = 0;
      if (inSite(p[0], p[2], 2.5) && !bases.some(([bx, bz]) => Math.hypot(bx - p[0], bz - p[2]) < 10)) bases.push([p[0], p[2]]);
    });
  }
  for (const [x, z] of bases) { // a pier's formwork going up, rebar and rubble by it
    const y = ground(x, z), sy = 0.4 + rand() * 0.5;
    for (const [dx, dz, turn] of [[0, 1.5, 0], [0, -1.5, Math.PI], [1.5, 0, Math.PI / 2], [-1.5, 0, -Math.PI / 2]]) kitPart(kit, root, 'kit-works/formwork', roles, x + dx, y + 0.93 * sy, z + dz, turn, 1, sy, 1);
    put('rebar', x + 3.2, y, z + (rand() - 0.5) * 3, Math.PI / 2);
    if (rand() < 0.5) put('rubble', x - 3, y, z + 2.5, rand() * 6);
  }
  const spots = roads.filter(([x, z]) => inSite(x, z, 4)).sort((p, q) => hash(p[2], p[3]) - hash(q[2], q[3]));
  const cranes = [];
  for (const [x, z, , , on] of spots) {
    if (cranes.length >= 3 || cranes.some(([cx, cz]) => Math.hypot(cx - x, cz - z) < 60) || bases.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 5)) continue;
    cranes.push([x, z]);
    towerCrane(kit, root, x, ground(x, z), z, 34 + rand() * 10, 1, on);
  }
  spots.slice(-6).forEach(([x, z, , , on], k) => { // cabins (stacked two high), pallets and work lights over the site
    const y = ground(x, z);
    if (k < 2) for (const j of [0, 1]) put('cabin', x, y + j * 2.6, z + 3, 0, 1, power(on));
    else {
      put('light_mast', x + 4, y, z - 4, rand() * 6, 0.8, on ? lit : dark);
      for (let j = 0; j < 3; j++) put('pallets', x - 3 + j * 1.3, y, z + 2, 0);
    }
  });
  return root;
}
