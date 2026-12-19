import { frontage, shopFaces, storefrontTiles } from './city.js';
import { TILE } from './world.js';

// Street faces in the current, unwarped city. Reserve the whole perimeter of
// built lots, including returns at corners, rather than just the tower shaft.
// A local bucket includes the neighbouring half metre for shoulders.
export function streetBounds(snap, layout, food, kiosks = []) {
  const grid = new Map(), cell = (x) => Math.floor(x / 8), key = (x, z) => x + z * 65536;
  function add(x, z, w, d, stall, face = 0) {
    const pad = face ? 2.3 : 1.6;
    const box = { x, z, w, d, stall, face };
    for (let i = cell(x - w - pad); i <= cell(x + w + pad); i++) {
      for (let j = cell(z - d - pad); j <= cell(z + d + pad); j++) {
        const k = key(i, j);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(box);
      }
    }
  }
  const { n, pos } = layout, special = storefrontTiles(snap);
  // Face codes are signed outward normals, 1 for x and 2 for z. These
  // rectangles cover solid parts below head height, excluding overhead hoods.
  function shops(t, i, col, row) {
    const dx = frontage(col), dz = frontage(row);
    if (!dx && !dz) return;
    for (const { axis, s, kind, offset, scale, shift } of shopFaces(t, dx, dz)) {
      const acrossX = axis === 'x', face = acrossX ? s : 2 * s;
      function bay(centre, width, depth) {
        const along = shift + centre * scale, across = s * (TILE / 2 - 0.3 + depth / 2);
        const half = width * scale / 2;
        if (acrossX) add(pos(col) + across, pos(row) + along, depth / 2, half, false, face);
        else add(pos(col) + along, pos(row) + across, half, depth / 2, false, face);
      }
      const dir = acrossX ? -s : s;
      if (special.has(i)) bay(0, TILE, 0.45);
      else if (!kind) {
        bay(0, TILE, 0.08); // base course
        bay(offset, 1.84, 0.85); // both jambs and the recessed door
        bay(offset - dir * 1.14, 0.46, 0.71); // the sign pier
      } else if (kind === 'counter') {
        bay(0, TILE, 0.1);
        bay(-dir, 8.6, 0.59);
        for (const u of [-4, -1, 2]) bay(dir * u, 0.35, 1.075);
      } else if (kind === 'frame' || kind === 'stalls') bay(0, TILE, kind === 'frame' ? 0.15 : 0.1);
    }
  }
  snap.tiles.forEach((t, i) => {
    const col = i % n, row = Math.floor(i / n);
    if (!['house', 'market', 'plant', 'works', 'build'].includes(t.k) || !layout.openTile(col, row)) return;
    const half = TILE / 2 - (t.k === 'market' ? 0.5 : 0.3);
    add(pos(col), pos(row), half, half, false);
    if (t.k === 'house') shops(t, i, col, row);
  });
  for (const [x, z, w, d] of kiosks) add(x, z, w, d, true);
  for (const f of food) if (f.kind === 'stall') {
    const alongX = f.along === 'x';
    add(f.x, f.z, alongX ? 1.3 : 0.55, alongX ? 0.55 : 1.3, true);
  }
  const nearby = (x, z) => grid.get(key(cell(x), cell(z)));
  function clear(x, z, r, baseOnly = false) {
    const boxes = nearby(x, z);
    if (boxes) for (const b of boxes) if ((!baseOnly || !b.face) && Math.abs(x - b.x) < b.w + r && Math.abs(z - b.z) < b.d + r) return false;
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
  // At spawn move an entire conversation, including the empty centre, as
  // one unit. Search nearby pavement only when the proposed circle fails.
  function place(group, r, paved) {
    const { x, z } = group;
    if (clear(x, z, r)) return true;
    const face = nearby(x, z)?.find((b) => b.face && Math.abs(x - b.x) < b.w + r && Math.abs(z - b.z) < b.d + r);
    const alongX = Math.abs(face?.face) === 2;
    // Prefer a gap along the same frontage to occupying the walking lane.
    for (let k = 1; k <= 40; k++) for (const sign of [1, -1, 2, -2]) {
      const lateral = Math.abs(sign) === 1;
      const step = Math.sign(sign) * k * (lateral && face ? 0.6 : 0.1);
      if (Math.abs(step) > 4) continue;
      const u = x + (lateral === alongX ? step : 0), v = z + (lateral === alongX ? 0 : step);
      if (clear(u, v, r) && paved(u, v)) {
        group.x = u;
        group.z = v;
        return true;
      }
    }
    return false;
  }
  // A relocated conversation also displaces the visible passing lane.
  // Register only its front edge and ease traffic around both ends.
  function reserve(p, x, z) {
    if (!(p.showX || p.showZ)) return;
    const u = x + p.showX, v = z + p.showZ;
    const dx = x - pos(layout.tileAt(x)), dz = z - pos(layout.tileAt(z));
    const acrossX = Math.abs(dx) > Math.abs(dz);
    const lane = { u, v, acrossX, sign: Math.sign(acrossX ? dx : dz), radius: p.radius, lists: [] };
    p.laneEdge = lane;
    for (let i = cell(u - 6); i <= cell(u + 6); i++) for (let j = cell(v - 6); j <= cell(v + 6); j++) {
      const k = key(i, j);
      if (!grid.has(k)) grid.set(k, []);
      const list = grid.get(k).lanes ??= [];
      list.push(lane);
      lane.lists.push(list);
    }
  }
  function release(p) {
    if (!p.laneEdge) return;
    for (const list of p.laneEdge.lists) list.splice(list.indexOf(p.laneEdge), 1);
    p.laneEdge = null;
  }
  function slide(p, door) {
    const r = 0.279 * 1.24 * p.look.build + 0.055;
    if (!door) {
      p.x = ring(p.x, p.z, r);
      p.z = ring(p.z, p.x, r);
    }
    let boxes = nearby(p.x, p.z);
    if (!boxes) return;
    if (!p.static && !door && !p.seat) {
      const edges = boxes.lanes;
      if (edges) for (const { u, v, acrossX, sign, radius } of edges) {
        const dist = sign * (acrossX ? p.x - u : p.z - v);
        const along = Math.abs(acrossX ? p.z - v : p.x - u);
        const gap = radius + r;
        if (dist < -gap || dist >= gap || along > gap + 4) continue;
        const push = Math.max(0, gap - dist - 0.65 * Math.max(0, along - gap));
        if (!push) continue;
        if (acrossX) p.x += sign * push;
        else p.z += sign * push;
        boxes = nearby(p.x, p.z);
        if (!boxes) return;
      }
    }
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const x = p.x - b.x, z = p.z - b.z;
      if (b.face) {
        const acrossX = Math.abs(b.face) === 1, sign = Math.sign(b.face);
        const normal = acrossX ? x : z, depth = acrossX ? b.w : b.d;
        if (Math.abs(normal) >= depth + r) continue;
        const gap = sign * normal - depth;
        const end = acrossX ? b.d + r - Math.abs(z) : b.w + r - Math.abs(x);
        if (end < -1.8) continue;
        // Ease out before the jamb and return gradually after it.
        if (p.static && end <= 0) continue;
        const push = r - gap + Math.min(0, end) * 0.65;
        if (push <= 0) continue;
        if (door && (door[0] !== door.threshold[0]) === acrossX) {
          const [u, v] = door.threshold;
          if (Math.abs(acrossX ? p.z - v : p.x - u) + r <= 0.72 &&
              Math.abs(acrossX ? p.x - u : p.z - v) < 0.7) continue;
        }
        if (acrossX) p.x += sign * push;
        else p.z += sign * push;
        continue;
      }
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
      if (dx < dz ? clear(u, p.z, r - 0.001, true) : !clear(p.x, v, r - 0.001, true)) p.x = u;
      else p.z = v;
    }
  }
  return { nearby, clear, slide, place, reserve, release };
}
