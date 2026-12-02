// Skyline crowns: from a distance the skyline is read by its tower tops, so the taller ordinary towers trade their
// roof for a crown (roofs.js crownStepped and the rest), built from the same roof() call and so within the same top
// footprint. Which towers: roughly the top quarter of the office, luxury, apartment and mega towers, ranked by
// floors weighted toward the centre (closeness to the middle of the map, and the masterplan's centre and corporate
// sectors); then any of those that is a signature, heavy or flagship tower, in the old town, carries a crown-kind
// corporate sign (skip), has two tops (twins) or a reactor, mansard or billboard roof keeps its own top. Which crown,
// its light and its proportions come from the tile's place and the map's seed alone (crownKind), so no other draw on
// any tile changes and no crown depends on another tile. Floors and wall height stay as the snapshot says.
import { rng } from './geometry.js';
import { roof } from './roofs.js';
import { BLOCK } from './world.js';

export const CROWNS = ['crownStepped', 'crownSlope', 'crownSpire', 'crownTwin', 'crownCluster', 'crownFrame', 'crownLantern', 'crownPyramid', 'crownDeck'];
const FAMILIES = new Set(['office', 'luxury', 'apartment', 'mega']);
const SHARE = 0.25, CLOSE = 0.4, CORE = 0.2; // the top quarter; up to 40% more score at the middle, 20% in a centre or corporate sector

// A tile's crown, from its place and the map's seed alone: { type, tint, h, share, u }. The kind: no two tiles within
// two of each other share one, whatever is built there. Nine kinds are the fewest that allows it (every pair in a
// 3 x 3 block is that close), so the kind is a 3 x 3 lattice cell, (col mod 3, row mod 3), with the rows of each
// three-column strip shifted by its own hash (still never two alike within two tiles: two tiles in different
// strips differ in col mod 3 unless three or more columns apart) and the nine kinds shuffled per seed. The rest from
// the tile's own hash: tint (which of the three lights), h (its height, 45 to 100% of the room under the cap), share
// (its footprint, 50 to 90% of the top) and four uniforms u for each kind's own proportions.
export function crownKind(col, row, seed) {
  const order = [...CROWNS.keys()], mix = rng(Math.imul(seed + 3, 2654435761) ^ 0x5bd1e995);
  for (let k = order.length - 1; k > 0; k--) { // the seed's shuffle
    const j = Math.floor(mix() * (k + 1));
    [order[k], order[j]] = [order[j], order[k]];
  }
  const shift = Math.floor(rng(Math.imul(Math.floor(col / 3) + 1, 2246822519) ^ Math.imul(seed + 17, 3266489917))() * 3);
  const r = rng(Math.imul(col + 1, 374761393) ^ Math.imul(row + 1, 668265263) ^ Math.imul(seed + 29, 1274126177));
  return { type: CROWNS[order[(col % 3) * 3 + ((row + shift) % 3)]], tint: Math.floor(r() * 3), h: 0.45 + 0.55 * r(), share: 0.5 + 0.4 * r(), u: [r(), r(), r(), r()] };
}

// Puts the crowns on: towers is city.js's tile -> building group, skip the tiles that keep their tops. Returns
// tile -> { type, tint, group } for every crowned tower (the group is the crown, in its building).
export function crowns(snap, layout, towers, skip) {
  const { size: n, tiles, seed } = snap, mid = n / 2, roles = layout.plan.roles;
  const score = (i) => {
    const [col, row] = [i % n, Math.floor(i / n)], role = roles[Math.floor(row / BLOCK) * (n / BLOCK) + Math.floor(col / BLOCK)];
    const ring = Math.max(Math.abs(col + 0.5 - mid), Math.abs(row + 0.5 - mid)) / mid;
    return tiles[i].f * (1 + CLOSE * (1 - ring) + (role === 'centre' || role === 'corporate' ? CORE : 0));
  };
  const pool = [...towers.keys()].filter((i) => FAMILIES.has(towers.get(i).userData.family));
  const ranked = pool.map((i) => [i, score(i)]).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, Math.round(pool.length * SHARE));
  const out = new Map();
  for (const [i] of ranked) {
    const [col, row] = [i % n, Math.floor(i / n)];
    if (skip.has(i) || layout.inTown(col, row)) continue;
    const kind = crownKind(col, row, seed), group = crownTop(towers.get(i), kind);
    if (group) out.set(i, { ...kind, group });
  }
  return out;
}

// Swaps building g's roof for a crown (crownKind's), built from the roof's own call. Keeps the roof and
// returns null where the building has two tops (twins), or a reactor, mansard or free roof (a billboard may stand on
// it); else returns the crown's group.
export function crownTop(g, crown) {
  const tops = [];
  g.traverse((o) => o.userData.roof && tops.push(o));
  if (tops.length !== 1) return null;
  const { c, type: was, args, free, detail } = tops[0].userData.roof;
  if (free || was.startsWith('core') || was === 'mansard') return null;
  tops[0].removeFromParent();
  detail.removeFromParent();
  roof({ ...c, crown }, crown.type, ...args);
  return c.g.children.at(-1);
}
