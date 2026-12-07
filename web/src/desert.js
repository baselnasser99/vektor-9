// Beyond the simulated grid: the city ends at a wasteland of packed dirt fading into sand and dunes, with boulders,
// scrub, abandoned cars, scrapyards and half-buried containers. Streets carry on as dirt tracks; four highways ramp
// up from the city edge onto causeways across the desert (the +x one comes out of town already up, off the
// expressway, interchange.js). Dead pylons break up the dunes, and past them the
// megacity goes on (farSprawl).
// Decoration only: nothing here is simulated or stored (ADR-0002).
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, cyl, part, rng } from './geometry.js';
import { pick } from './world.js';
import { streetLamp } from './parts.js';
import { mergeByMaterial } from './merge.js';
import { radialTexture } from './textures.js';
import { glslColor } from './atmosphere.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { HIGH, interchangeLanes } from './interchange.js';
import { gateways } from './gateway.js';
import { openGround } from './streets.js';

export const REACH = 1900; // metres from the centre to the end of the dunes; fog hides everything past ~1.5 km
const SPRAWL = 420; // depth of the flat ring of packed dirt around the city, before the dunes rise
const DECK = 6; // causeway height
const RAMP = 60; // length of the climb from street level to the causeway
const ROAD = 40; // half-width of the flat corridor kept around each highway

// edge: distance from the centre to the outer side of the city's ring road. lines: street centre lines. layout:
// the city's (city.js cityLayout); with an expressway, the +x highway runs out level with it.
export function buildDesert(kit, edge, lines, onFrame, layout, warp = (x, z, out) => ((out[0] = out[1] = 0), out)) {
  const root = new THREE.Group(), rand = rng(9001);
  const height = duneHeight(edge);
  // With an extent (ADR-0021), the desert runs on over the city's closed land (ground, patch), and nothing of a street goes on out of town
  // until the city reaches the ring road there. reaches(c, axis, sign): the main street at c along axis, at that end.
  const extent = !!layout?.extent, line = (c) => layout.lines.find((l) => Math.abs(l.c - c) < 1);
  const reaches = (c, axis, sign) => !extent || !!(line(c) && layout.reached(line(c), axis, sign * (edge - 1)));
  ground(kit, root, edge, height, extent && { layout, warp });
  sandDrifts(root, edge, rand, extent ? (x, z) => layout.openAt(Math.max(-edge + 1, Math.min(edge - 1, x)), Math.max(-edge + 1, Math.min(edge - 1, z))) : () => true);
  dirtTracks(kit, root, edge, lines, reaches);
  // The +x arrival off a planned interchange comes with the interchange (city.js layout.expressway).
  highways(kit, root, edge, layout?.planned ?? layout?.expressway, (ax, sign) => (layout?.planned && ax === 'x' && sign > 0 ? layout.expressway : reaches(0, ax, sign)));
  wastes(kit, root, edge, lines, height, rand);
  if (extent) closedScrub(kit, root, layout);
  pylons(kit, root, edge, height);
  return mergeByMaterial(root);
}

// The main streets' lanes carried on out of town to the edge of the world (streets.js roadNet: links marked out;
// called once, by streets.js buildStreets), so cars come and go in the fog rather than at the city edge: the boulevard's up the ramps and along the causeway,
// the rest along its dirt track, over the ground. Every link gets lift(along), its road height there.
export function outOfTown(roads, edge, layout) {
  if (roads.outOfTown) return roads; // once per graph: a second pass would add the interchange's lanes again
  roads.outOfTown = true;
  const height = duneHeight(edge), deck = DECK + 0.6;
  for (const link of roads.links) {
    const road = Math.abs(link.c) < 1, base = link.y;
    if (link.out === 'sink') link.to = link.dir * REACH;
    if (link.out === 'source') link.from = -link.dir * REACH;
    link.lift = road
      ? (along) => base + deck * Math.min(1, Math.max(0, (Math.abs(along) - edge) / RAMP))
      : (along) => base + (Math.abs(along) > edge ? height(...(link.axis === 'x' ? [along, link.at] : [link.at, along])) : 0);
  }
  return layout?.expressway ? interchangeLanes(roads, layout, REACH) : roads; // the +x highway's lanes, off the expressway
}

// Dune height: flat through the sprawl, rising over 500 m beyond it, flattened along the highway corridors.
export function duneHeight(edge) {
  const ramp = (a, b, v) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  return (x, z) => {
    const r = Math.max(Math.abs(x), Math.abs(z)), road = Math.min(Math.abs(x), Math.abs(z));
    const dunes = 8 + 7 * Math.sin(x * 0.0045 + 1.3) * Math.cos(z * 0.004) + 4 * Math.sin(x * 0.013 + z * 0.009) + 2 * Math.sin(z * 0.03 - x * 0.011);
    return ramp(edge + SPRAWL, edge + SPRAWL + 500, r) * ramp(ROAD, ROAD + 60, road) * dunes;
  };
}

// Ground colored per vertex: packed dark dirt by the city, fading over a ragged line into moonlit sand, with warm
// city light spilling onto it. Distances are square (like the city), so the glow hugs the edge evenly.
// city: { layout, warp } on a snapshot with an extent (ADR-0021): over the city's square the plane gives way to a
// patch of the same ground (patch), so the desert runs on across the city's closed land at its own height.
function ground(kit, root, edge, height, city = null) {
  const geo = new THREE.PlaneGeometry(REACH * 2, REACH * 2, 240, 240).rotateX(-Math.PI / 2);
  const p = geo.attributes.position, uv = geo.attributes.uv, colors = [];
  const [dirt, sand, c] = [new THREE.Color(palette.gunmetal).lerp(new THREE.Color(palette.nightSand), 0.35), new THREE.Color(palette.nightSand), new THREE.Color()];
  const glow = new THREE.Color(palette.sodium);
  const colour = (x, z) => {
    const r = Math.max(Math.abs(x), Math.abs(z)), ragged = 60 * Math.sin(x * 0.011) * Math.cos(z * 0.013) + 30 * Math.sin((x + z) * 0.031);
    const t = Math.min(1, Math.max(0, (r - edge - 120 + ragged) / 260));
    return c.copy(dirt).lerp(sand, t).lerp(glow, 0.35 * Math.max(0, 1 - (r - edge) / 500) ** 2);
  };
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    colour(x, z);
    colors.push(c.r, c.g, c.b);
    p.setY(i, height(x, z) - 0.12);
    uv.setXY(i, x / 20, z / 20);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = kit.concrete(palette.glare).clone();
  mat.vertexColors = true;
  if (city) { // the plane's cells over the city's square (out to its next grid line) give way to the patch
    const step = (2 * REACH) / 240, H = -REACH + Math.ceil((edge + REACH) / step) * step, idx = geo.index.array, keep = [];
    for (let t = 0; t < idx.length; t += 3) {
      const [x, z] = [0, 2].map((k) => (p.array[idx[t] * 3 + k] + p.array[idx[t + 1] * 3 + k] + p.array[idx[t + 2] * 3 + k]) / 3);
      if (Math.abs(x) > H || Math.abs(z) > H) keep.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    geo.setIndex(keep);
    part(root, patch(city, H, height, colour), mat);
  }
  part(root, geo, mat);
  // Flat sand on out past the horizon, just under the dunes: from high up the eye sees beyond the dunes' edge, and
  // without it the sky dome's underside showed through as a dark patch. Fully fogged out there, so no seam.
  part(root, new THREE.PlaneGeometry(12000, 12000).rotateX(-Math.PI / 2), kit.concrete(palette.nightSand), 0, -3, 0);
}

// The desert over the city's square (-H to H each way), on a grid through every edge of the open city's ground
// (streets.js openGround) and every 8 m between: at the desert's own height (0.12 m under the asphalt's top) over
// closed land, and sunk to SUNK wherever all four cells round a point are under the open city's asphalt, so the two
// never meet and never fight for depth; the kerbs at the open edge stand in it. Its points ride the city's warp (the
// market quarter), as the asphalt does. Colour, texture and normals as the plane's round it.
const SUNK = -0.5;
function patch({ layout, warp }, H, height, colour) {
  const { cells, kerbs } = openGround(layout);
  const lines = (k) => {
    const v = [-H, H, ...[...cells, ...kerbs].flatMap((r) => [r[k], r[k + 1]])];
    for (let u = -H; u < H; u += 8) v.push(u);
    return [...new Set(v.filter((u) => u >= -H && u <= H).map((u) => Math.round(u * 1000) / 1000))].sort((a, b) => a - b);
  };
  const xs = lines(0), zs = lines(2), nx = xs.length, nz = zs.length;
  const under = (x, z) => cells.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
  const open = [];
  for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) open.push(under((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2));
  const quad = (i, j) => i >= 0 && j >= 0 && i < nx - 1 && j < nz - 1 && open[j * (nx - 1) + i];
  const pos = [], col = [], uvs = [], index = [], shift = [0, 0];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const [x, z] = [xs[i], zs[j]], sunk = quad(i - 1, j - 1) && quad(i, j - 1) && quad(i - 1, j) && quad(i, j);
    warp(x, z, shift);
    pos.push(x + shift[0], sunk ? SUNK : height(x, z) - 0.12, z + shift[1]);
    const c = colour(x, z);
    col.push(c.r, c.g, c.b);
    uvs.push(x / 20, z / 20);
  }
  for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) {
    const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1;
    index.push(a, d, b, b, d, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Sand blown onto the outer edge of the asphalt, so the city's road surface has no clean border.
function sandDrifts(root, edge, rand, open) {
  const drift = new THREE.MeshStandardMaterial({ map: radialTexture(128), color: palette.nightSand, transparent: true, opacity: 0.55,
    roughness: 1, depthWrite: false });
  for (let k = 0; k < 160; k++) {
    const side = Math.floor(rand() * 4), along = (rand() - 0.5) * 2 * edge, out = edge + 20 - rand() * 50, r = 8 + rand() * 22;
    const [x, z] = [[out, along], [-out, along], [along, out], [along, -out]][side];
    if (!open(x, z)) continue; // no asphalt there to blow onto (all its draws made, so the others stay put)
    const m = part(root, new THREE.CircleGeometry(r, 16), drift, x, 0.03 + k * 0.0005, z);
    m.rotation.x = -Math.PI / 2;
    m.scale.set(1, 0.5 + rand(), 1);
    m.receiveShadow = true;
  }
}

// Every city street carries on out of town as a dirt track (the centre ones become highways instead), narrowing
// and breaking up as it goes, so it wears out into the sand rather than stopping at a line.
function dirtTracks(kit, root, edge, lines, reaches = () => true) {
  const track = kit.concrete(palette.gunmetal), len = SPRAWL + 80, PIECE = 20, rand = rng(4242);
  for (const c of lines) {
    if (Math.abs(c) < 1) continue;
    for (const s of [-1, 1]) {
      for (let v = 0; v < len; v += PIECE) {
        const t = v / len;
        if (rand() < t * t) continue; // gaps, more of them further out
        const w = 10 - 6 * t + (rand() - 0.5) * 1.5, mid = s * (edge + v + PIECE / 2), wobble = (rand() - 0.5) * 2 * t;
        if (reaches(c, 'z', s)) part(root, box(w, 0.04, PIECE + 0.5, 0), track, c + wobble, -0.08, mid);
        if (reaches(c, 'x', s)) part(root, box(PIECE + 0.5, 0.04, w, 0), track, mid, -0.08, c + wobble);
      }
    }
  }
}

// Rocks and scrub on the city's closed blocks (ADR-0021), as on the desert beyond its edge (wastes), each block's
// from its own generator, so a block's stones stay put until it opens and take nothing from the others'.
function closedScrub(kit, root, { cross, openBlock }) {
  const rock = kit.concrete(palette.charcoal), dust = kit.concrete(palette.nightSand), stone = mergeVertices(new THREE.DodecahedronGeometry(1, 0), 1e-6);
  const nb = cross.length - 1, y = -0.12; // the desert's ground (ground)
  for (let a = 0; a < nb; a++) for (let b = 0; b < nb; b++) {
    if (openBlock(a, b)) continue;
    const rand = rng(9100 + a * 97 + b * 13), [x0, x1, z0, z1] = [cross[a].c, cross[a + 1].c, cross[b].c, cross[b + 1].c];
    const at = () => [x0 + 4 + rand() * (x1 - x0 - 8), z0 + 4 + rand() * (z1 - z0 - 8)];
    for (let k = 0; k < 3; k++) { // boulders, in twos and threes
      const [x, z] = at();
      for (let j = 0; j < 1 + Math.floor(rand() * 3); j++) {
        const r = 0.5 + rand() ** 3 * 2.5, m = part(root, stone, rand() < 0.6 ? rock : dust, x + j * r * 1.4, y + r * 0.25, z + (rand() - 0.5) * r * 2);
        m.scale.set(r, r * (0.45 + rand() * 0.4), r * (0.7 + rand() * 0.6));
        m.rotation.set(rand(), rand() * Math.PI, rand());
      }
    }
    for (let k = 0; k < 10; k++) { // dry scrub, low and flat
      const [x, z] = at(), m = part(root, stone, rock, x, y + 0.15, z);
      m.scale.set(0.8 + rand(), 0.35, 0.8 + rand());
      m.castShadow = false;
    }
  }
}

// Highways climb from the city's ring road onto causeways and run to the horizon, with lamps every 150 m. They
// carry the boulevard's three lanes each way (outOfTown). Each at-grade one gets a checkpoint at its ramp's top and
// lane paint (gateway.js), which takes the place of its first lamps.
const WIDE = 30;
// open(ax, sign): whether that one is there yet (ADR-0021; buildDesert).
export function highways(kit, root, edge, expressway, open = () => true) { // exported for the tests (gateways.test.mjs)
  const concrete = kit.concrete(palette.gunmetal), slope = Math.atan2(DECK, RAMP), ramps = {};
  for (const [ax, sign] of [['z', 1], ['z', -1], ['x', 1], ['x', -1]]) {
    if (!open(ax, sign)) continue;
    const level = expressway && ax === 'x' && sign > 0, high = level ? HIGH : DECK; // off the expressway: no climb
    const start = level ? edge : edge + RAMP, len = REACH - start, mid = sign * (start + len / 2);
    const along = (v) => (ax === 'z' ? [0, v] : [v, 0]);
    if (!level) {
      const [rx, rz] = along(sign * (edge + RAMP / 2));
      const ramp = part(root, box(ax === 'z' ? WIDE : RAMP + 1, 1.2, ax === 'z' ? RAMP + 1 : WIDE, 0), concrete, rx, DECK / 2 - 0.3, rz);
      if (ax === 'z') ramp.rotation.x = -sign * slope;
      else ramp.rotation.z = sign * slope;
      ramps[`${ax}${sign > 0 ? '+' : '-'}`] = ramp;
    }
    const [x, z] = along(mid);
    part(root, box(ax === 'z' ? WIDE : len, 1.2, ax === 'z' ? len : WIDE, 0), concrete, x, high, z);
    const deck = new THREE.Group();
    deck.position.y = high + 0.6;
    root.add(deck);
    for (let t = 25; t < len; t += 50) {
      const [px, pz] = along(sign * (start + t));
      part(root, box(3, high, 3, 0), kit.concrete(palette.slate), px, high / 2, pz);
      if (t % 150 !== 25 || (!level && t === 25)) continue; // the first: the checkpoint's canopy stands there
      for (const off of [-WIDE / 2, WIDE / 2]) {
        const [lx, lz] = ax === 'z' ? [off, pz] : [px, off];
        streetLamp(kit, deck, lx, lz, ax === 'z' ? (off < 0 ? 0 : Math.PI) : (off < 0 ? -Math.PI / 2 : Math.PI / 2));
      }
    }
  }
  return gateways(kit, root, edge, RAMP, DECK + 0.6, expressway, ramps, open);
}

// The wasteland, densest by the city and thinning outward: boulders and dry scrub everywhere, abandoned cars and
// trucks along the tracks and in a few scrapyards, tyre piles, drums, half-buried containers, and the odd barrel fire.
// Everything sits low and a little sunk into the ground, so nothing floats on a dune.
function wastes(kit, root, edge, lines, height, rand) {
  const rock = kit.concrete(palette.charcoal), dust = kit.concrete(palette.nightSand), rust = kit.mat('rusty_painted_metal', palette.slate);
  const hulls = [palette.gunmetal, palette.brick, palette.slate, palette.roseGrey].map((c) => kit.mat('rusty_painted_metal', c));
  const tyre = kit.steel(palette.charcoal, 0.9), container = kit.mat('rusty_corrugated_iron', palette.brick);
  // The stone with its corners shared (61 vertices, not 108): the same stone for less vertex work, thousands of times.
  const stone = mergeVertices(new THREE.DodecahedronGeometry(1, 0), 1e-6), drum = cyl(0.3, 0.3, 0.9, 8), ring = new THREE.TorusGeometry(0.45, 0.2, 5, 10);
  const tracks = lines.filter((c) => Math.abs(c) > 1); // the centre lines are highways, not tracks
  const fire = new THREE.SpriteMaterial({ map: radialTexture(64), color: palette.sodium, transparent: true, opacity: 0.6,
    blending: THREE.AdditiveBlending, depthWrite: false });
  // A spot `out` metres beyond the city edge, off the highway corridors; with its ground height.
  const spot = (out) => {
    for (;;) {
      const [a, r] = [rand() * Math.PI * 2, edge + 15 + out];
      const k = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); // square city: push the ring out to its corners
      const [x, z] = [(Math.cos(a) / k) * r, (Math.sin(a) / k) * r];
      const onTrack = tracks.some((c) => Math.abs(x - c) < 9 || Math.abs(z - c) < 9); // cars drive these (outOfTown)
      if (Math.min(Math.abs(x), Math.abs(z)) > ROAD && !onTrack) return [x, height(x, z), z];
    }
  };
  const near = () => spot(rand() ** 2 * 1100); // most things close in

  const wreck = (g, long) => {
    const [l, h, w] = long ? [8 + rand() * 3, 2.4, 2.5] : [4.2, 0.9, 1.9], hull = pick(rand, hulls);
    part(g, box(l, h, w, 1), hull, 0, h / 2 + 0.3, 0);
    part(g, box(long ? 2.2 : l * 0.5, long ? 1 : 0.7, w * 0.9, 1), hull, long ? l / 2 - 1.1 : -0.2, h + 0.3 + (long ? 0.5 : 0.35), 0);
    for (const [x, z] of [[l * 0.32, w / 2], [-l * 0.32, w / 2], [l * 0.32, -w / 2]]) if (rand() < 0.6) part(g, ring, tyre, x, 0.35, z);
  };
  const place = (g, [x, y, z], sink = 0.3) => {
    g.position.set(x, y - sink, z);
    g.rotation.set((rand() - 0.5) * 0.12, rand() * Math.PI * 2, (rand() - 0.5) * 0.12);
    root.add(g);
    return g;
  };

  for (let k = 0; k < 1100; k++) { // boulders, often in clusters of two or three
    const [x, y, z] = spot(rand() ** 1.6 * 1250);
    for (let j = 0; j < 1 + Math.floor(rand() * 3); j++) {
      const r = 0.6 + rand() ** 3 * 5, m = part(root, stone, rand() < 0.6 ? rock : dust, x + j * r * 1.4, y + r * 0.25, z + (rand() - 0.5) * r * 2);
      m.scale.set(r, r * (0.45 + rand() * 0.4), r * (0.7 + rand() * 0.6));
      m.rotation.set(rand(), rand() * Math.PI, rand());
    }
  }
  for (let k = 0; k < 1600; k++) { // dry scrub, low and flat
    const [x, y, z] = spot(rand() ** 1.5 * 700), m = part(root, stone, rock, x, y + 0.15, z);
    m.scale.set(0.8 + rand(), 0.35, 0.8 + rand());
    m.castShadow = false;
  }
  for (let k = 0; k < 220; k++) { // abandoned cars along the dirt tracks
    const c = pick(rand, tracks), s = rand() < 0.5 ? -1 : 1, along = s * (edge + 20 + rand() ** 1.5 * 480), side = (rand() < 0.5 ? -1 : 1) * (8 + rand() * 4); // clear of the lanes
    const at = rand() < 0.5 ? [c + side, 0, along] : [along, 0, c + side];
    at[1] = height(at[0], at[2]);
    const g = new THREE.Group();
    wreck(g, rand() < 0.15);
    place(g, at);
    if (rand() < 0.15) g.rotation.z = Math.PI; // flipped on its roof
  }
  for (let k = 0; k < 10; k++) { // scrapyards: a few dozen wrecks, tyre piles and drums in a loose heap
    const [x, y, z] = spot(30 + rand() * 250);
    for (let j = 0; j < 30; j++) {
      const g = new THREE.Group(), [dx, dz] = [(rand() - 0.5) * 70, (rand() - 0.5) * 50];
      const kind = rand();
      if (kind < 0.55) wreck(g, rand() < 0.2);
      else if (kind < 0.8) for (let t = 0; t < 3 + rand() * 6; t++) part(g, ring, tyre, (rand() - 0.5), 0.2 + t * 0.35, (rand() - 0.5)).rotation.x = Math.PI / 2;
      else for (let t = 0; t < 4; t++) part(g, drum, rust, (t % 2) * 0.7, 0.45, Math.floor(t / 2) * 0.7);
      place(g, [x + dx, y, z + dz], 0.1);
    }
  }
  for (let k = 0; k < 40; k++) { // containers half swallowed by the sand
    const m = part(root, box(2.4, 2.6, 12, 0), container, ...near());
    m.position.y -= 1;
    m.rotation.set((rand() - 0.5) * 0.3, rand() * Math.PI, (rand() - 0.5) * 0.3);
  }
  for (let k = 0; k < 10; k++) { // barrel fires: steady warm points out in the dark, never flickering (no flashing)
    const [x, y, z] = spot(20 + rand() * 300);
    part(root, drum, rust, x, y + 0.45, z);
    const glow = new THREE.Sprite(fire);
    glow.position.set(x, y + 1.3, z);
    glow.scale.setScalar(5);
    root.add(glow);
  }
}

// A line of dead power pylons walking off into the dunes, cables sagging between them.
function pylons(kit, root, edge, height) {
  const steel = kit.steel(palette.charcoal, 0.7);
  let prev;
  for (let k = 0; k < 10; k++) {
    const r = edge + SPRAWL + k * 110, [x, z] = [r * 0.71, -r * 0.71], y = height(x, z);
    part(root, cyl(0.3, 1.6, 30, 4), steel, x, y + 15, z);
    part(root, box(14, 0.6, 0.6, 0), steel, x, y + 28, z).rotation.y = Math.PI / 4;
    const tip = new THREE.Vector3(x, y + 28, z);
    if (prev) {
      const mid = prev.clone().lerp(tip, 0.5);
      mid.y -= 8;
      part(root, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(prev, mid, tip), 12, 0.08, 4), steel);
    }
    prev = tip;
  }
}

// The megacity going on past the wasteland: thousands of plain towers from among the far dunes out to the horizon
// smog, sparse and low at first and thickening and rising outward, in districts that thicken and thin, a few tall
// ones among many low, off the highway corridors.
// One instanced box, unlit (lighting does not show through this much haze anyway); sparse warm and cold windows are
// drawn in its shader from world position, so no texture and no per-tower work. It keeps a quarter of itself through
// the fog (FOG_KEEP, stage.js), so towers stand as faint silhouettes against the glow and their windows glimmer,
// instead of the ground there being an empty plane of haze.
export function farSprawl(edge) {
  const rand = rng(77001), boxes = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  // From just past the packed dirt round the city (so the wasteland still reads there) to the horizon smog bank at
  // ~2940 m (atmosphere.js horizon). Square distance for the start, like the city and the dirt ring.
  const height = duneHeight(edge), from = edge + SPRAWL + 80, to = 2900;
  for (let tries = 0; boxes.length < 9000 && tries < 150000; tries++) {
    const a = rand() * Math.PI * 2, r = from + (to - from) * Math.sqrt(rand());
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r], sq = Math.max(Math.abs(x), Math.abs(z));
    if (Math.min(Math.abs(x), Math.abs(z)) < ROAD + 50 || sq < from) continue;
    // Sparse and low among the dunes, thickening and rising toward the horizon, in districts.
    const out = Math.min(1, (r - from) / 1300), district = 0.5 + 0.5 * Math.sin(x * 0.0021 + 0.7) * Math.cos(z * 0.0017 + 2.1) + 0.25 * Math.sin((x - z) * 0.0053);
    if (rand() > (0.1 + 0.9 * Math.max(0, district) ** 2) * (0.3 + 0.7 * out)) continue;
    const [w, d] = [14 + rand() * 30, 14 + rand() * 30], h = 10 + rand() ** 3 * 200 * (0.3 + district) * (0.25 + 0.75 * out);
    const y = height(x, z) - 6;
    m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, rand() * Math.PI), new THREE.Vector3(w, h + 6, d));
    boxes.push(m.clone());
  }
  const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const mat = new THREE.MeshBasicMaterial({ color: palette.sprawl });
  mat.defines = { FOG_KEEP: '0.25' };
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;\nvarying float vSide;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        vSide = 1.0 - abs(normal.y);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;\nvarying float vSide;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        // Windows: a grid of cells on the walls (3.5 m floors), one in fourteen lit, warm or now and then cold.
        vec2 cell = vec2(floor((vWp.x + vWp.z) / 3.2), floor(vWp.y / 3.5));
        float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        vec2 f = fract(vec2((vWp.x + vWp.z) / 3.2, vWp.y / 3.5));
        float pane = step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.75) * vSide * step(4.0, vWp.y);
        gl_FragColor.rgb += pane * step(0.92, h) * mix(${glslColor(palette.warmWindow)}, ${glslColor(palette.windowIce)}, step(0.985, h)) * 1.4;`);
  };
  const mesh = new THREE.InstancedMesh(geo, mat, boxes.length);
  boxes.forEach((b, i) => mesh.setMatrixAt(i, b));
  mesh.computeBoundingSphere();
  return mesh;
}

