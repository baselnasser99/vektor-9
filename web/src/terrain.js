// Terrain the simulation lays out and never changes (ADR-0003): the railway and the old industrial site (parks: parks.js).
// One builder per terrain tile, plus the railway viaduct, drawn once along the line the rail tiles follow.
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, cutRing, cyl, part, REPEAT } from './geometry.js';
import { warningLamp } from './parts.js';
import { TILE } from './world.js';
import { duneHeight } from './desert.js';
import { STATION, station } from './landmarks.js';

const DECK = 8; // viaduct deck height: streets and alleys pass under it
const RUN = 1500; // metres of line each way from the city: past there the haze hides it

// Rail tile: a gravel bed under the viaduct.
export function railGround(kit) {
  const g = new THREE.Group();
  part(g, box(TILE, 0.2, TILE, 0), kit.concrete(palette.charcoal), 0, 0.1, 0);
  return g;
}

// The interchange's land (interchange.js builds the ramps over it): rough dark verge, kerbed by the block round it.
// cuts: plan polygons [x, z] about the tile's centre where a landed ramp's lane runs through it at road height
// (interchange.js landCuts); the verge is left out inside them.
export function verge(kit, cuts = []) {
  const g = new THREE.Group(), h = TILE / 2, square = [[-h, -h], [h, -h], [h, h], [-h, h]];
  const rings = cuts.reduce((rs, c) => rs.flatMap((r) => cutRing(r, c)), [square]);
  if (rings.length === 1 && rings[0] === square) part(g, box(TILE, 0.24, TILE, 1), kit.concrete(palette.oliveGrey), 0, 0.12, 0);
  else for (const ring of rings) {
    // cutRing can repeat a point (a crossing at a corner): extruded, that is a wall of zero width with zero normals
    const r = ring.filter(([x, z], i) => Math.hypot(x - ring[(i + 1) % ring.length][0], z - ring[(i + 1) % ring.length][1]) > 1e-4);
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(r.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: 0.24, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / REPEAT, uv.getY(i) / REPEAT); // metres, as everywhere
    part(g, geo, kit.concrete(palette.oliveGrey));
  }
  return g;
}

// Old industrial site: a corrugated-iron shed with a sawtooth roof, sometimes a chimney with a warning light.
export function works(kit, rand, lit) {
  const g = new THREE.Group(), h = 6 + Math.floor(rand() * 3) * 1.5;
  part(g, box(12, h, 12, 1), kit.mat('rusty_corrugated_iron', palette.brick), 0, h / 2, 0);
  for (let k = 0; k < 3; k++) {
    const tooth = part(g, box(4.1, 0.25, 12, 1), kit.mat('box_profile_metal_sheet', palette.gunmetal), -4 + k * 4, h + 1.1, 0);
    tooth.rotation.z = 0.55;
    if (lit) part(g, box(0.1, 1.4, 11, 0), kit.glow(palette.warmWindow, 0.8), -2.3 + k * 4, h + 0.9, 0);
  }
  if (rand() < 0.35) {
    part(g, cyl(0.7, 1, 24, 12), kit.concrete(palette.slate), 4, 12, 4);
    part(g, new THREE.SphereGeometry(0.3, 8, 6), kit.warning(), 4, 24.3, 4);
  }
  return g;
}

// The straight line through the rail tile centres (a least-squares fit): a point on it, its direction and angle.
export function railLine(centres) {
  if (centres.length < 2) return null;
  const n = centres.length, [mx, mz] = centres.reduce(([a, b], [x, z]) => [a + x / n, b + z / n], [0, 0]);
  let [sxx, szz, sxz] = [0, 0, 0];
  for (const [x, z] of centres) [sxx, szz, sxz] = [sxx + (x - mx) ** 2, szz + (z - mz) ** 2, sxz + (x - mx) * (z - mz)];
  const angle = Math.atan2(2 * sxz, sxx - szz) / 2;
  return { mx, mz, angle, ux: Math.cos(angle), uz: Math.sin(angle) };
}

// The viaduct along the rail line: a deck with two tracks and a lit edge, from a terminus station at the end
// nearer the centre, out past the city edge until the haze swallows it, level with the plateau: where the land
// drops away (the bay, the cliff rim, landform.js) it goes on as a trestle on tall piers. Piers
// stand on rail tiles inside the city, everywhere outside it. centres: [x, z] of every rail tile; edge: the city's
// outer edge. open(x, z): whether the city has reached that point (ADR-0021): pieces over closed land are left out,
// and the run out over the desert unless the rail tile at that end is open. Returns the line for the trains (life.js trains).
export function railway(kit, root, centres, edge, open = () => true) {
  const line = railLine(centres);
  if (!line) return null;
  const { mx, mz, angle, ux, uz } = line, ground = duneHeight(edge);
  // A point on the deck centre line, t metres along it; out is reused by the trains every frame.
  const at = (t, out = [0, 0, 0]) => {
    out[0] = mx + ux * t;
    out[2] = mz + uz * t;
    out[1] = DECK + Math.max(0, ground(out[0], out[2])); // never down a cliff or into the water
    return out;
  };
  const along = centres.map(([x, z]) => (x - mx) * ux + (z - mz) * uz), [lo, hi] = [Math.min(...along), Math.max(...along)];
  const fromCentre = (t) => Math.hypot(mx + ux * t, mz + uz * t);
  const dir = fromCentre(lo) < fromCentre(hi) ? 1 : -1; // +1: the terminus is at the low end
  const end = dir > 0 ? lo - TILE / 2 : hi + TILE / 2, out = dir * RUN; // terminus, and the far end in the haze
  const deck = kit.concrete(palette.gunmetal), steel = kit.steel(palette.slate, 0.4), led = kit.glow(palette.sodium, 1);
  const onRail = (x, z) => centres.some(([cx, cz]) => Math.abs(x - cx) < TILE / 2 - 1 && Math.abs(z - cz) < TILE / 2 - 1);
  const span = 12, [t0, t1] = [Math.min(end, out), Math.max(end, out)];
  const last = centres[along.indexOf(dir > 0 ? hi : lo)], beyond = open(...last); // the rail tile at the city edge
  for (let t = t0; t < t1; t += span) {
    const [x, y, z] = at(t + span / 2), rise = at(t + span)[1] - at(t)[1], inside = Math.max(Math.abs(x), Math.abs(z)) < edge;
    if (inside ? !open(x, z) : !beyond) continue;
    const piece = new THREE.Group();
    part(piece, box(span + 0.05, 1.2, 9, 0), deck, 0, 0, 0);
    for (const off of [-2.6, -1.1, 1.1, 2.6]) part(piece, box(span + 0.05, 0.18, 0.12, 0), steel, 0, 0.69, off);
    for (const side of Math.abs(t + span / 2 - end) < STATION.LENGTH ? [] : [-1, 1]) { // the station has its own platforms
      part(piece, box(span + 0.05, 0.9, 0.3, 0), deck, 0, 1.05, side * 4.35);
      part(piece, box(span + 0.05, 0.1, 0.1, 0), led, 0, -0.65, side * 4.5);
      if (Math.round(t / span) % 4 === 0) warningLamp(kit, piece, 0, 1.62, side * 4.35); // clearance lamp
    }
    piece.position.set(x, y, z);
    piece.rotation.set(0, -angle, Math.atan2(rise, span)); // a box's length runs along x; -angle points it along (ux, uz)
    root.add(piece);
    if (inside ? onRail(x, z) : Math.round(t / span) % 2 === 0) {
      const h = y - 0.6 - ground(x, z) + 1;
      part(root, box(1.6, h, 5, 1), deck, x, y - 0.6 - h / 2, z).rotation.y = -angle;
    }
  }
  if (!open(...at(end).filter((_, k) => k !== 1))) return { at, angle, side: [-uz, ux], end, out, stop: STATION.STOP };
  const hall = station(kit);
  hall.position.set(...at(end));
  hall.rotation.y = -angle + (dir > 0 ? Math.PI : 0); // its street face at the terminus, the shed out along the line
  root.add(hall);
  return { at, angle, side: [-uz, ux], end, out, stop: STATION.STOP };
}
