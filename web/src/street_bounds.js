import { TILE } from './world.js';

// Street faces in the current, unwarped city. Reserve the whole perimeter of
// built lots, including returns at corners, rather than just the tower shaft.
// A local bucket includes the neighbouring half metre for shoulders.
export function streetBounds(snap, layout, food, kiosks = []) {
  const grid = new Map(), cell = (x) => Math.floor(x / 8), key = (x, z) => x + z * 65536;
  function add(x, z, w, d, stall) {
    const box = { x, z, w, d, stall };
    for (let i = cell(x - w - 1); i <= cell(x + w + 1); i++) {
      for (let j = cell(z - d - 1); j <= cell(z + d + 1); j++) {
        const k = key(i, j);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(box);
      }
    }
  }
  const { n, pos } = layout;
  snap.tiles.forEach((t, i) => {
    const col = i % n, row = Math.floor(i / n);
    if (!['house', 'market', 'plant', 'works', 'build'].includes(t.k) || !layout.openTile(col, row)) return;
    const half = TILE / 2 - (t.k === 'market' ? 0.5 : 0.3);
    add(pos(col), pos(row), half, half, false);
  });
  for (const [x, z, w, d] of kiosks) add(x, z, w, d, true);
  for (const f of food) if (f.kind === 'stall') {
    const alongX = f.along === 'x';
    add(f.x, f.z, alongX ? 1.3 : 0.55, alongX ? 0.55 : 1.3, true);
  }
  const nearby = (x, z) => grid.get(key(cell(x), cell(z)));
  function clear(x, z, r) {
    const boxes = nearby(x, z);
    if (boxes) for (const b of boxes) if (Math.abs(x - b.x) < b.w + r && Math.abs(z - b.z) < b.d + r) return false;
    return true;
  }
  // Along the outer ring the lane runs parallel to a continuous row of
  // shops. Ease the offset at street mouths, never at internal tile seams.
  const edge = pos(n - 1) + TILE / 2;
  function ring(v, along, r) {
    const across = Math.abs(v) - edge;
    if (across < -3 || across > 2.8) return v;
    const d = Math.abs(along - pos(layout.tileAt(along))) - TILE / 2;
    const blend = Math.min(1, Math.max(0, 1 - Math.max(0, d - 0.22) / 2.4));
    const inset = Math.min(0.82, Math.max(r - 0.3 - across, 0.64 - 0.26 * Math.max(0, across - 0.34)));
    return v + Math.sign(v) * inset * blend * Math.min(1, (across + 3) / 2);
  }
  function slide(p, door) {
    const r = 0.279 * 1.24 * p.look.build + 0.055;
    if (!door) {
      p.x = ring(p.x, p.z, r);
      p.z = ring(p.z, p.x, r);
    }
    const boxes = nearby(p.x, p.z);
    if (!boxes) return;
    for (const b of boxes) {
      const x = p.x - b.x, z = p.z - b.z;
      const dx = b.w + r - Math.abs(x), dz = b.d + r - Math.abs(z);
      if (dx <= 0 || dz <= 0) continue;
      // Only the active portal, within its opening, can cross this face.
      if (door && !b.stall) {
        const [u, v] = door.threshold;
        if (Math.abs(u - b.x) <= b.w + 0.25 && Math.abs(v - b.z) <= b.d + 0.25 &&
            Math.abs(p.x - u) < 0.55 && Math.abs(p.z - v) < 0.55 &&
            Math.abs(door[0] === u ? p.x - u : p.z - v) + r <= 0.72) continue;
      }
      const u = p.x + (x < 0 ? -dx : dx), v = p.z + (z < 0 ? -dz : dz);
      if (dx < dz ? clear(u, p.z, r - 0.001) : !clear(p.x, v, r - 0.001)) p.x = u;
      else p.z = v;
    }
  }
  return { nearby, clear, slide };
}
