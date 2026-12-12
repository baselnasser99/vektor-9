// Park terrain (the sim's 'park' tiles, ADR-0003), drawn per park rather than per tile (URBAN_MASTERPLAN step 7):
// a park is a connected set of park tiles (edge to edge, across streets too), and each piece of it inside one
// quarter-block gets one continuous lawn, so tile edges leave no border or gutter. One path network per park:
// from each piece's street edges and crossings to its square (or, in the largest piece of a large park, the ring
// round its pond), pulled into long straight runs that stay on the piece's own tiles; lamps along the paths at a
// steady spacing, lit where their tile has power; trees in groves with open lawn between. Where a street cuts a
// park, a raised paved table with zebra paint carries the paths across: visual only, cars do not slow for it and
// walkers do not use it (people.js keeps its network). The frontier's pocket parks are empty lots (tiles.js), not this.
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, cyl, part, rng, slab } from './geometry.js';
import { streetLamp, tree } from './parts.js';
import { kerbOf, lampPool, ZEBRA_W, zebraAt } from './streets.js';
import { CARS, HALF, HUB, TILE, WIDE } from './world.js';

const BASE = 0.18, LAWN = BASE + 0.3; // what terrain stands on (city.js), and the lawn's top
const PATH = 0.75; // a path's half width
const SQUARE = 3; // a square's half size
const POND = 5, RING = 7.5; // the pond's radius and its path ring's, about a corner shared by four tiles
const SPACING = 10; // metres between lamps along a path (both sides of a main run)
const MAIN = 20; // a run this long is a main one: lamps both sides, an avenue of trees
const OPEN = 4; // metres of open lawn kept round a square and the pond's ring (avenues excepted)
const AVENUE = 7; // metres between an avenue's trees
const GROVE = 16; // tiles this close to a grove's centre are planted thick

// Every park in the snapshot: its tiles, its lawn (rectangles [x0, z0, x1, z1]), its paths ([a, b] in plan), squares
// ([x, z]), pond ([x, z] or null), lamps ([x, z, facing, lit]), trees ([x, z, h, leaf]), crossings and visitors
// ([x, z, count, y, tile]: groups standing on a lit square or by a lit pond, people.js visitorPlan), all in the
// unwarped world (city.js settles them with the rest). skip: tiles drawn as something else (the headquarters).
export function parkPlan(snap, layout, skip = new Set()) {
  const { n, pos, cross, tileAt } = layout, h = TILE / 2;
  const cr = (i) => [i % n, Math.floor(i / n)];
  const plaza = (c, r) => Math.abs(c + 0.5 - n / 2) < HUB && Math.abs(r + 0.5 - n / 2) < HUB; // the tower's plaza (streets.js)
  const P = new Set(snap.tiles.flatMap((t, i) => (t.k === 'park' && !skip.has(i) && !plaza(...cr(i)) ? [i] : [])));
  const quarter = (i) => cr(i).map((v) => Math.floor(v / HALF)).join();
  const nb = (i) => {
    const [c, r] = cr(i);
    return [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]].filter(([a, b]) => a >= 0 && a < n && b >= 0 && b < n).map(([a, b]) => b * n + a);
  };
  const groups = (set, joined) => {
    const seen = new Set(), out = [];
    for (const i of [...set].sort((a, b) => a - b)) {
      if (seen.has(i)) continue;
      const g = [], q = [i];
      seen.add(i);
      while (q.length) {
        const j = q.pop();
        g.push(j);
        for (const k of nb(j)) if (set.has(k) && !seen.has(k) && joined(j, k)) q.push(k), seen.add(k);
      }
      out.push(g.sort((a, b) => a - b));
    }
    return out;
  };
  const centre = (i) => [pos(i % n), pos(Math.floor(i / n))];
  const inside = (set, x, z, m = 0) => { // (x, z) on a tile of set, m metres in from its edges
    const c = tileAt(x), r = tileAt(z);
    return set.has(r * n + c) && Math.abs(x - pos(c)) <= h - m && Math.abs(z - pos(r)) <= h - m;
  };
  // The corridor beside tile i on side (dc, dr), the axis the street runs along there, and where along it i is.
  const beside = (i, dc, dr) => {
    const [x, z] = centre(i), v0 = dc ? x : z, d = dc || dr;
    const l = cross.find((l) => Math.abs(l.c - (v0 + d * (h + l.w / 2))) < 0.01);
    return { l, axis: dc ? 'z' : 'x', v: dc ? z : x, edge: dc ? [x + dc * h, z] : [x, z + dr * h] };
  };
  const lit = (x, z) => !!snap.tiles[tileAt(z) * n + tileAt(x)]?.on; // the tile has power (dark in a blackout)
  const seg = (p, a, b) => { // distance from p to segment ab
    const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
  };

  const areas = groups(P, () => true).map((tiles, number) => {
    const rand = rng((Math.imul(snap.seed + 1, 92821) + tiles[0]) >>> 0), all = new Set(tiles);
    const pieces = groups(all, (a, b) => quarter(a) === quarter(b)).map((t) => ({ tiles: t, set: new Set(t), entries: [] }));
    const pieceOf = new Map(pieces.flatMap((p) => p.tiles.map((i) => [i, p])));
    const area = { tiles, ground: [], paths: [], joints: [], squares: [], pond: null, lamps: [], trees: [], crossings: [], visitors: [] }, runs = [];

    // Crossings: for each street between two pieces, the middle of the tiles facing each other across it.
    const facing = new Map();
    for (const i of tiles) for (const [dc, dr] of [[1, 0], [0, 1]]) {
      const j = i + dc + dr * n;
      if (!all.has(j) || pieceOf.get(j) === pieceOf.get(i) || (dc && (i % n) + 1 >= n)) continue;
      const b = beside(i, dc, dr), key = `${b.l.j}:${b.axis}:${pieces.indexOf(pieceOf.get(i))}:${pieces.indexOf(pieceOf.get(j))}`;
      facing.set(key, [...(facing.get(key) ?? []), [i, j, b]]);
    }
    for (const pairs of facing.values()) {
      // Mid-block if it can be (the two middle tiles of a block's four); else at the junction, on its zebra's line,
      // so a crossing never stands just short of the junction's own.
      const along = ([i, , b]) => (b.axis === 'z' ? Math.floor(i / n) : i % n) % HALF, middle = pairs.filter((p) => [1, 2].includes(along(p)));
      const [i, j, b] = middle.length ? middle[middle.length >> 1] : pairs[pairs.length >> 1], { l, axis } = b;
      let { v, edge } = b, back = beside(j, axis === 'z' ? -1 : 0, axis === 'x' ? -1 : 0).edge;
      if (!middle.length) {
        const d = along([i, j, b]) === 0 ? -1 : 1, k = cross.find((m) => Math.abs(m.c - (v + d * (h + m.w / 2))) < 0.01); // the corridor at that end
        v = k.c - d * zebraAt(k);
        const at = (e) => (axis === 'z' ? [e[0], e[1] + d * (h - PATH - 0.2)] : [e[0] + d * (h - PATH - 0.2), e[1]]); // the entry at the tile's corner
        [edge, back] = [at(edge), at(back)];
      }
      const kind = layout.kindAt(l, axis, v);
      if (!kind || WIDE.has(kind)) continue; // the boulevard's median is planted mid-block: no crossing over it
      const table = CARS.has(kind) && !layout.stub(l, axis, v); // walks, paved-over stretches and alleys need none
      area.crossings.push({ axis, c: l.c, v, R: kerbOf(l), kind, table });
      pieceOf.get(i).entries.push({ tile: i, at: edge, side: axis === 'z' ? 'e' : 's' });
      pieceOf.get(j).entries.push({ tile: j, at: back, side: axis === 'z' ? 'w' : 'n' });
    }
    // Street edges: on each side of a piece that meets a street with sidewalks, the middle of its longest run.
    for (const p of pieces) for (const [dc, dr, side] of [[1, 0, 'e'], [-1, 0, 'w'], [0, 1, 's'], [0, -1, 'n']]) {
      if (p.entries.some((e) => e.side === side)) continue;
      const edge = p.tiles.filter((i) => {
        const [c, r] = cr(i), [a, b] = [c + dc, r + dr];
        if (Math.floor(a / HALF) === Math.floor(c / HALF) && Math.floor(b / HALF) === Math.floor(r / HALF)) return false; // a neighbour in the block
        const { l, axis, v } = beside(i, dc, dr), kind = l && layout.kindAt(l, axis, v);
        return kind && kind !== 'alley';
      });
      const along = (i) => (dc ? Math.floor(i / n) : i % n), runs = [];
      for (const i of edge.sort((a, b) => along(a) - along(b))) {
        const last = runs.at(-1);
        if (last && along(i) === along(last.at(-1)) + 1) last.push(i);
        else runs.push([i]);
      }
      const run = runs.reduce((best, r) => (r.length > (best?.length ?? 0) ? r : best), null);
      if (run) p.entries.push({ tile: run[run.length >> 1], at: beside(run[run.length >> 1], dc, dr).edge, side });
    }

    // The lawn: each piece in as few rectangles as cover it (runs along x, merged down z where they match).
    for (const p of pieces) {
      const rows = new Map();
      for (const i of p.tiles) {
        const [c, r] = cr(i), row = rows.get(r) ?? rows.set(r, []).get(r), last = row.at(-1);
        if (last && last[1] === c - 1) last[1] = c;
        else row.push([c, c]);
      }
      const open = new Map(); // "c0:c1" -> rectangle still growing down z
      for (const r of [...rows.keys()].sort((a, b) => a - b)) {
        const runs = rows.get(r), now = new Set(runs.map(([a, b]) => `${a}:${b}`));
        for (const [key, rect] of open) if (!now.has(key) || rect.r1 !== r - 1) { area.ground.push(rect); open.delete(key); }
        for (const [a, b] of runs) {
          const key = `${a}:${b}`;
          if (open.has(key)) open.get(key).r1 = r;
          else open.set(key, { c0: a, c1: b, r0: r, r1: r });
        }
      }
      area.ground.push(...open.values());
    }
    area.ground = area.ground.map(({ c0, c1, r0, r1 }) => [pos(c0) - h, pos(r0) - h, pos(c1) + h, pos(r1) + h]);

    // The pond: in a park of 16 tiles or more, about the corner of four tiles of its largest piece nearest its middle.
    const largest = pieces.reduce((a, b) => (b.tiles.length > a.tiles.length ? b : a));
    if (tiles.length >= 16) {
      const [mx, mz] = largest.tiles.map(centre).reduce(([a, b], [x, z]) => [a + x / largest.tiles.length, b + z / largest.tiles.length], [0, 0]);
      const corners = largest.tiles.filter((i) => [1, n, n + 1].every((d) => largest.set.has(i + d)) && (i % n) + 1 < n)
        .map((i) => [i, centre(i)[0] + h, centre(i)[1] + h]).sort((a, b) => Math.hypot(a[1] - mx, a[2] - mz) - Math.hypot(b[1] - mx, b[2] - mz));
      if (corners.length) {
        const [i, x, z] = corners[0];
        area.pond = [x, z];
        largest.pond = new Set([i, i + 1, i + n, i + n + 1]);
      }
    }

    // Paths: from every entry over the piece's tiles to its square (the pond's ring), pulled straight where it can be.
    const clear = (set, a, b) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), [ux, uz] = [(b[0] - a[0]) / (len || 1), (b[1] - a[1]) / (len || 1)];
      for (let k = 0, steps = Math.ceil(len / 0.5); k <= steps; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / steps, z = a[1] + ((b[1] - a[1]) * k) / steps;
        if (![-PATH, 0, PATH].every((o) => inside(set, x - uz * o, z + ux * o))) return false;
        if (area.pond && Math.hypot(x - area.pond[0], z - area.pond[1]) < POND + PATH + 0.4) return false;
      }
      return true;
    };
    for (const p of pieces) {
      const sum = (i) => p.tiles.reduce((s, j) => s + Math.abs((i % n) - (j % n)) + Math.abs(Math.floor(i / n) - Math.floor(j / n)), 0);
      const medoid = p.tiles.reduce((a, b) => (sum(b) < sum(a) ? b : a));
      const goal = p.pond ?? new Set([medoid]);
      if (!p.pond && p.tiles.length >= 3) area.squares.push(centre(medoid));
      for (const e of p.entries) {
        const from = new Map([[e.tile, null]]), q = [e.tile]; // breadth first over the piece's tiles
        let end = goal.has(e.tile) ? e.tile : null;
        while (q.length && end === null) {
          const i = q.shift();
          for (const k of nb(i)) if (p.set.has(k) && !from.has(k)) {
            from.set(k, i);
            if (goal.has(k)) end ??= k;
            q.push(k);
          }
        }
        const chain = [];
        for (let i = end; i !== null; i = from.get(i)) chain.unshift(centre(i));
        const pts = [e.at, ...chain];
        if (p.pond) { // on to the ring, along the diagonal from the last tile's centre
          const [x, z] = pts.at(-1), d = Math.hypot(x - area.pond[0], z - area.pond[1]);
          pts.push([area.pond[0] + ((x - area.pond[0]) * RING) / d, area.pond[1] + ((z - area.pond[1]) * RING) / d]);
        }
        const pulled = [pts[0]];
        for (let i = 0; i < pts.length - 1;) {
          let j = pts.length - 1;
          while (j > i + 1 && !clear(p.set, pts[i], pts[j])) j--;
          pulled.push(pts[j]);
          i = j;
        }
        for (let k = 0; k + 1 < pulled.length; k++) area.paths.push([pulled[k], pulled[k + 1]]);
        area.joints.push(...pulled.slice(1, -1));
        // Lamps along it: both sides of a main run, alternating on the rest, none too close to another or off the park.
        let run = 0, side = 1;
        for (let k = 0; k + 1 < pulled.length; k++) {
          const [a, b] = [pulled[k], pulled[k + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), [ux, uz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
          if (len >= MAIN) runs.push([a, b]);
          for (let t = SPACING / 2 - run; t < len; t += SPACING) {
            if (t < 0) continue;
            for (const s of len >= MAIN ? [1, -1] : [side]) {
              const x = a[0] + ux * t - uz * s * (PATH + 0.8), z = a[1] + uz * t + ux * s * (PATH + 0.8);
              if (!inside(all, x, z, 0.6) || area.lamps.some(([lx, lz]) => Math.hypot(lx - x, lz - z) < 3)) continue;
              area.lamps.push([x, z, Math.atan2(s * ux, s * uz), lit(x, z)]); // its arm (+x, turned by facing) out over the path
            }
            side = -side;
          }
          run = (run + len) % SPACING;
        }
      }
    }
    if (area.pond) for (let k = 0; k < 24; k++) { // the ring round the pond
      const at = (a) => [area.pond[0] + RING * Math.cos(a), area.pond[1] + RING * Math.sin(a)];
      area.paths.push([at((k * Math.PI) / 12), at(((k + 1.05) * Math.PI) / 12)]);
    }
    area.lamps = area.lamps.filter(([x, z]) => area.paths.every(([a, b]) => seg([x, z], a, b) > PATH + 0.4) && area.squares.every(([sx, sz]) => Math.max(Math.abs(x - sx), Math.abs(z - sz)) > SQUARE + 0.5));

    // Trees: avenues along the main runs, thick in a grove per piece, scattered on the rest of the lawn but for open
    // lawn round the squares and the pond; never on a path, a square, the pond or a lamp.
    const groves = pieces.map((p) => centre(p.tiles[Math.floor(rand() * p.tiles.length)])); // one per piece, so none is bare
    const room = (x, z) => inside(all, x, z, 1.2) && area.paths.every(([a, b]) => seg([x, z], a, b) > PATH + 1.3)
      && area.squares.every(([sx, sz]) => Math.max(Math.abs(x - sx), Math.abs(z - sz)) > SQUARE + 1.8)
      && (!area.pond || Math.hypot(x - area.pond[0], z - area.pond[1]) > RING + PATH + 1.5)
      && area.lamps.every(([lx, lz]) => Math.hypot(lx - x, lz - z) > 2) && area.trees.every(([tx, tz]) => Math.hypot(tx - x, tz - z) > 3.2);
    const open = (x, z) => area.squares.every(([sx, sz]) => Math.max(Math.abs(x - sx), Math.abs(z - sz)) > SQUARE + OPEN)
      && (!area.pond || Math.hypot(x - area.pond[0], z - area.pond[1]) > RING + OPEN);
    const plant = (x, z) => area.trees.push([x, z, 5 + rand() * 4, rand() < 0.25 ? palette.teal : palette.mistTeal]);
    for (const [a, b] of runs) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), [ux, uz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      for (let t = AVENUE / 2; t < len; t += AVENUE) for (const s of [1, -1]) {
        const x = a[0] + ux * t - uz * s * (PATH + 2.4), z = a[1] + uz * t + ux * s * (PATH + 2.4);
        if (room(x, z)) plant(x, z);
      }
    }
    for (const i of tiles) {
      const [cx, cz] = centre(i), thick = groves.some(([gx, gz]) => Math.hypot(gx - cx, gz - cz) < GROVE);
      for (let k = thick ? 24 : 6; k > 0; k--) {
        const x = cx + (rand() - 0.5) * (TILE - 2), z = cz + (rand() - 0.5) * (TILE - 2);
        if ((thick || rand() < 0.6) && open(x, z) && room(x, z)) plant(x, z);
      }
    }

    // Visitors: two groups on each lit square (clear of its benches), three on the lawn by a lit pond (clear of lamps).
    const group = (x, z, y) => lit(x, z) && area.visitors.push([x, z, 2 + Math.floor(rand() * 4), y, tileAt(z) * n + tileAt(x)]);
    for (const [x, z] of area.squares) for (const s of [-1, 1]) group(x + s * 1.4, z + s * 1.4, LAWN + 0.08);
    if (area.pond) {
      const turn = rand() * Math.PI * 2;
      for (let k = 0, placed = 0; k < 8 && placed < 3; k++) {
        const x = area.pond[0] + 6.1 * Math.cos(turn + k * 0.8), z = area.pond[1] + 6.1 * Math.sin(turn + k * 0.8);
        if (inside(all, x, z, 0.8) && area.lamps.every(([lx, lz]) => Math.hypot(lx - x, lz - z) > 1.6) && group(x, z, LAWN)) placed++;
      }
    }
    area.number = number;
    return area;
  });
  return { areas, tiles: P, before: [...P].filter((i) => snap.tiles[i].on).length }; // before: one lamp per lit tile, as each tile drew it
}

// Draws parkPlan's parks into root (city.js buildCity), heights as the old per-tile park: lawn top 0.48 m.
export function parks(kit, root, plan) {
  const lawn = kit.concrete(palette.gunmetal), paving = kit.concrete(palette.roseGrey), seat = kit.steel(palette.charcoal, 0.8), paint = kit.glow(palette.cream, 0.35);
  const table = kit.concrete(palette.slate), stone = table; // paths in slate, near the lawn's value; squares keep their paving
  const water = kit.glow(palette.deepSteel, 0.3), sheen = paint, rim = kit.glow(palette.coldCyan, 0.8), pools = lampPool(); // sheen and rim share materials the city has: no draw call of their own
  const flat = (w, hh, d) => (Math.max(w, d) > 12 ? slab(w, hh, d) : box(w, hh, d, 1)); // long ones bend with the market quarter's warp
  for (const a of plan.areas) {
    for (const [x0, z0, x1, z1] of a.ground) part(root, flat(x1 - x0, 0.3, z1 - z0), lawn, (x0 + x1) / 2, BASE + 0.15, (z0 + z1) / 2);
    a.paths.forEach(([[ax, az], [bx, bz]], k) => { // a hair apart in height where two overlap, so neither flickers
      part(root, flat(Math.hypot(bx - ax, bz - az), 0.06, 2 * PATH), stone, (ax + bx) / 2, LAWN + 0.02 + 0.002 * (k % 4), (az + bz) / 2).rotation.y = -Math.atan2(bz - az, bx - ax);
    });
    for (const [x, z] of a.joints) part(root, cyl(PATH, PATH, 0.06, 12), stone, x, LAWN + 0.021, z); // fills a bend's outer corner
    for (const [x, z] of a.squares) {
      part(root, box(2 * SQUARE, 0.08, 2 * SQUARE, 1), paving, x, LAWN + 0.04, z);
      for (const s of [-1, 1]) part(root, box(1.8, 0.45, 0.5, 1), seat, x + s * 2.1, LAWN + 0.3, z - s * 2.1).rotation.y = -Math.PI / 4; // across the diagonal, facing in
    }
    if (a.pond) {
      part(root, cyl(POND + 0.5, POND + 0.5, 0.06, 40), rim, a.pond[0], LAWN + 0.02, a.pond[1]); // a lit edge round the water
      part(root, cyl(POND, POND, 0.08, 40), water, a.pond[0], LAWN + 0.035, a.pond[1]);
      const streak = part(root, cyl(1, 1, 0.01, 24), sheen, a.pond[0] - 1.2, LAWN + 0.08, a.pond[1] + 0.8); // the sky's sheen on it, off centre
      streak.scale.set(2.6, 1, 0.45);
      streak.rotation.y = 0.5;
    }
    for (const [x, z, facing, on] of a.lamps) {
      const head = streetLamp(kit, root, x, z, facing, on);
      root.children.at(-1).position.y = LAWN;
      if (on) part(root, new THREE.CircleGeometry(3.5, 20), pools, head.x, LAWN + 0.09, head.z).rotation.x = -Math.PI / 2; // its pool on the path
    }
    for (const [x, z, tall, leaf] of a.trees) {
      tree(kit, root, x, z, tall, leaf, (Math.round(x) * 7 + Math.round(z) * 13) % 5 === 0 ? 'umbrella' : 'broad', false); // bare in the grass
      root.children.at(-1).position.y = LAWN;
    }
    for (const { axis, c, v, R, table: raised } of a.crossings) {
      if (!raised) continue;
      const at = (along, off) => (axis === 'x' ? [along, c + off] : [c + off, along]), size = (along, across) => (axis === 'x' ? [along, across] : [across, along]);
      const [w, d] = size(ZEBRA_W + 1.2, 2 * R), [x, z] = at(v, 0);
      part(root, flat(w, 0.1, d), table, x, 0.05, z); // the raised table, kerb to kerb, its ramps' edges in kerb stone
      for (const e of [-1, 1]) {
        const [ex, ez] = at(v + e * (ZEBRA_W / 2 + 0.45), 0), [ew, ed] = size(0.3, 2 * R);
        part(root, box(ew, 0.02, ed, 0), paving, ex, 0.11, ez);
      }
      for (let off = -R + 0.6; off < R; off += 1.2) {
        const [sw, sd] = size(ZEBRA_W, 0.6), [sx, sz] = at(v, off);
        part(root, box(sw, 0.02, sd, 0), paint, sx, 0.11, sz).userData.whole = true; // kept a rectangle in the market quarter (city.js settleProps)
      }
    }
  }
}
