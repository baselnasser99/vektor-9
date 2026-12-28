// Beyond the simulated grid: the city stands on a plateau of packed dirt fading into sand, with boulders, scrub,
// abandoned cars, scrapyards and half-buried containers (landform.js shapes the land). On the -x and -z sides the
// plateau runs down a bluff into the bay; on the +x and +z sides it ends at a cliff rim over badlands. One road comes
// in, on +x, at every stage: the expressway bridge from the horizon to the map edge, its checkpoint the East Gate
// (gateway.js). Once the interchange carries cars the bridge runs on into its deck (interchange.js); until then it
// comes down a ramp just inside the map edge and runs on at grade, two lanes each way, to the open city (the young
// link). Out in the badlands: mesas and dry channels (landform.js), dead pylons and a handful of lit outposts; no
// city on the land side (the far cities stand only across the bay, atmosphere.js horizon).
// Decoration only: nothing here is simulated or stored (ADR-0002).
import * as THREE from 'three';
import { palette } from './palette.js';
import { box, cyl, part, rng, slab } from './geometry.js';
import { pick } from './world.js';
import { streetLamp } from './parts.js';
import { mergeByMaterial } from './merge.js';
import { radialTexture } from './textures.js';
import { glslColor } from './atmosphere.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { HIGH, interchangeLanes } from './interchange.js';
import { worldSurface } from './materials.js';
import { ARM, BOOTHS, HALF, STOP, eastGate, gateMats, lanePaint, reflectors } from './gateway.js';
import { IXDECK, parapetGeometry } from './parapets.js';
import { MESAS, SEA, gate, heightmap, heights } from './landform.js';
import { asphalt, openGround } from './streets.js';
import { interchangeSite } from './interchangeSite.js';
import { buildEdge } from './edge.js';
import { buildTracks } from './ends.js';

export const REACH = 1900; // metres from the centre to the end of the dunes; fog hides everything past ~1.5 km
const SPRAWL = 420; // depth of the flat ring of packed dirt around the city, before the dunes rise
const ROAD = 40; // half-width of the corridor kept clear round the +x road

// edge: distance from the centre to the outer side of the city's ring road. lines: street centre lines. layout:
// the city's (city.js cityLayout); with an expressway, the +x highway runs out level with it.
export function buildDesert(kit, edge, lines, onFrame, layout, warp = (x, z, out) => ((out[0] = out[1] = 0), out), edgeInfo = null, still = false) {
  const root = new THREE.Group(), rand = rng(9001);
  const height = duneHeight(edge);
  const water = bay(edge, onFrame, still);
  // With an extent (ADR-0021), the desert runs on over the city's closed land (ground, patch).
  const extent = !!layout?.extent;
  ground(kit, root, edge, height, extent && { layout, warp });
  sandDrifts(root, edge, rand, extent ? (x, z) => layout.openAt(Math.max(-edge + 1, Math.min(edge - 1, x)), Math.max(-edge + 1, Math.min(edge - 1, z))) : () => true);
  // The one road in: the bridge, always, with the East Gate on it; until the interchange carries cars (city.js draws
  // it only then), the young link down from it to the open city (streets.js roadNet sets layout.gateRoad when it
  // opens the link's lanes).
  const ramp = layout?.gateRoad && linkRamp(edge, layout.gateRoad.from);
  const built = root.children.length, stones = new THREE.Group(); // rocks and scrub, kept clear of everything built (clearStones)
  highways(kit, root, edge, height, ramp);
  if (ramp) youngLink(kit, root, layout.gateRoad, ramp);
  const roads = root.children.slice(built);
  wastes(kit, root, stones, edge, height, rand);
  if (extent) closedScrub(kit, stones, layout);
  pylons(kit, root, edge, height);
  const posts = root.children.length;
  outposts(kit, root, height);
  const clear = [...roads, ...root.children.slice(posts)];
  if (layout) clear.push(root.add(interchangeSite(kit, layout, height)).children.at(-1)); // the interchange's land, a building site until it carries cars
  if (edgeInfo && layout) clear.push(root.add(buildEdge(kit, layout, height, edgeInfo)).children.at(-1)); // the growing edge and the outskirts (city.js buildCity's edgeInfo)
  if (edgeInfo && layout) clear.push(root.add(buildTracks(kit, layout, height, edgeInfo.on, root.children.at(-1).userData.yards)).children.at(-1)); // tracks and barriers where streets meet the edge (ends.js)
  const kept = clearStones(stones, clear);
  root.add(stones);
  const merged = mergeByMaterial(root);
  merged.userData.stones = kept; // for the tests
  merged.userData.keepClear = footprints(clear);
  merged.add(water); // its own shader: never merged
  merged.userData.checkpoints = ['east']; // the one checkpoint, on the bridge (the tests)
  return merged;
}

// The lanes out of town carried on to the edge of the world (streets.js roadNet: links marked out; called once, by
// streets.js buildStreets), so cars come and go in the fog rather than at the city edge, all on the bridge: the
// interchange's, once it carries cars (city.js draws it only then: interchange.js interchangeLanes), else the young
// link's (gate links, streets.js openGate: the bridge's two inner lanes each way, down its ramp to the open city).
// Every link gets lift(along), its road height there: a gate link's follows the ramp (linkRamp), on the bridge its deck.
export function outOfTown(roads, edge, layout) {
  if (roads.outOfTown) return roads; // once per graph: a second pass would add the interchange's lanes again
  roads.outOfTown = true;
  const carried = !!layout?.expressway && interchangeLanes(roads, layout, REACH, true);
  console.assert(carried === !!layout?.expressway, 'outOfTown: the interchange is drawn but carries no cars');
  if (!carried) roads.openGate?.();
  const ramp = layout?.gateRoad && linkRamp(edge, layout.gateRoad.from);
  for (const link of roads.links) {
    const base = link.y;
    if (link.out === 'sink') link.to = link.dir * REACH;
    if (link.out === 'source') link.from = -link.dir * REACH;
    link.lift = link.gate ? (along) => base + ramp.y(along) : () => base;
  }
  return checkpointLanes(carried ? interchangeLanes(roads, layout, REACH) : roads, edge); // the +x highway's lanes, off the expressway; the East Gate's checkpoint
}

// The East Gate's checkpoint in the road graph (exchange item 022, step 2; gateway.js draws it), at every stage: the
// lanes in off the bridge, whatever their number and line (the interchange's two, or the young link's), run at A into
// the three booth lanes under the canopy (gateway.js BOOTHS), cars taking the shortest queue (life.js); each booth lane
// ends at its booth's stop line, a 'booth' node where life.js holds each car for its check, its arm in front lifting
// to let it go; past the canopy the booth lanes run into the lanes on to the city at B, a merge (each into its
// nearest, life.js merging). The three booths take about 18 cars a minute; the bridge brings in 7 to 11 (every car
// that leaves comes back in on it), so no queue grows back down the bridge (checkpoint.test.mjs). Outbound lanes
// pass under it: arms up. At the deck's height. Returns roads.
export function checkpointLanes(roads, edge) {
  const G = gate(edge), y = HIGH + 0.6 + 0.65, { links, nodes } = roads;
  const ins = links.filter((L) => L.out === 'source' && L.axis === 'x' && L.dir < 0 && L.to < G && L.from > G + 70);
  if (!ins.length) return roads;
  const node = (x, z, type = 'free') => {
    const N = { key: `gate|${Math.round(x)}|${Math.round(z)}`, x, z, kinds: {}, walk: false, type, ins: [], outs: [] };
    nodes.push(N);
    return N;
  };
  const wire = (L) => {
    links.push(L);
    L.start?.outs.push(L);
    L.end?.ins.push(L);
    return L;
  };
  const lane = (off, from, to, start, end) => wire({ axis: 'x', c: 0, w: 2 * HALF, side: 0, kind: 'gate', off, at: -off, k: 0, n: 1, dir: -1, // kind: its own (no painted arrows, not a city lane)
    mid: false, y, from, to, start, end, out: 'gate', reach: 0 });
  const A = node(G + 60, -8), B = node(G - 10, -8), [stop, arm] = [G + STOP, G + ARM];
  A.booths = true; // life.js: the shortest queue
  const exits = BOOTHS.map((off) => {
    const S = node(stop - 1, -off, 'booth');
    S.booth = { arm, off, y: y - 0.65 }; // the arm's place along the deck, its lane's line, the deck's top
    lane(off, A.x - 8, stop, A, S);
    return lane(off, stop - 2, B.x + 8, S, B);
  });
  for (const I of ins) { // cut at A: the lane in up to it, the same lane on from B
    wire({ ...I, from: B.x - 8, start: B, out: 'gate' });
    if (I.end) I.end.ins.splice(I.end.ins.indexOf(I), 1);
    Object.assign(I, { to: A.x + 8, end: A });
    A.ins.push(I);
  }
  const outs = B.outs;
  for (const X of exits) { // each booth lane runs into the nearest lane on (by its line across the deck)
    const near = Math.min(...outs.map((O) => Math.abs(O.off - X.off)));
    X.onto = outs.filter((O) => Math.abs(O.off - X.off) < near + 1);
  }
  return roads;
}

// The young link's ramp from the ground up to the bridge's deck (TOP), along +x: RAMP m long, ending at the map edge,
// or (where the open city reaches closer to the edge than that) RAMP m on from where it ends (from); a 10 m sag
// curve, a straight grade (13.5 %, the interchange's ramps keep under 14.3 %) and a 10 m crest curve. { foot, top,
// y(x) }: where it leaves the ground and reaches the deck, and its surface's height at x (0 before, TOP after).
export const RAMP = 72, LINK = 9.25; // LINK: the link's half-width, its two lanes each way (the bridge's inner two) and a 1 m shoulder
const CURVE = 10;
export function linkRamp(edge, from) {
  const TOP = HIGH + 0.6, top = Math.max(edge, from + RAMP), foot = top - RAMP, g = TOP / (RAMP - CURVE);
  const y = (x) => {
    const u = x - foot;
    if (u <= 0) return 0;
    if (u < CURVE) return (g * u * u) / (2 * CURVE);
    if (u < RAMP - CURVE) return g * (u - CURVE / 2);
    return u < RAMP ? TOP - (g * (RAMP - u) ** 2) / (2 * CURVE) : TOP;
  };
  return { foot, top, y, grade: g };
}

// The ground's height round the city (landform.js): the plateau, the bay and the badlands; 0 over the city's square.
export const duneHeight = (edge) => heights(edge);

// Ground colored per vertex: packed dark dirt by the city, fading over a ragged line into moonlit sand, with warm
// city light spilling onto it; bare rock where it is steep (the rim, the bluff, the badlands' risers), dark wet sand
// along the water's edge, a rust tint down in the badlands. Distances are square (like the city), so the glow hugs
// the edge evenly. The land is a few square rings of cells, 8 m near the city out to 1 km, then 32 m, 128 m and 1 km
// cells out past the horizon; each ring's outer edge follows the next one's coarser cells, so they meet without gaps.
// city: { layout, warp } on a snapshot with an extent (ADR-0021): over the city's square (out to the first ring) lies
// a patch of the same ground (patch), so the desert runs on across the city's closed land; without one, a flat plate.
const RINGS = [[8, 1024], [32, 2048], [128, 4096], [1024, 12288]]; // [cell, half-width]
// The land's colour is scaled by LAND so the open desert stays darker than the city: the night's lights (stage.js
// LOOK) were raised so the city reads (exchange item 020r), and the land would otherwise brighten with them.
export const LAND = 0.7;

// The distance (m) from the built city, for the ground's city glow and its packed-dirt apron (ground colour): with
// an extent (ADR-0021), from the open blocks, each out to its corridors' centre lines, Euclidean so the outer
// corners come out rounded and ragged by a little noise, 0 inside; without one (every block open, or no layout), the
// square distance past the map edge, as before. Until 2026-12-10 (exchange item 026) both used the map square's edge
// even with an extent, and inside it the glow's share passed 1 and overshot into hard orange: a young city sat on an
// orange square the size of the map.
export function builtDistance(layout, edge) {
  if (!layout?.extent) return Object.assign((x, z) => Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - edge), { square: true });
  const { cross, extent } = layout, nb = cross.length - 1, rows = [];
  // Within a row every block has the same z distance. In a closed cell only
  // the nearest open edge on either side can win, even beyond the outer ring.
  for (let b = 0; b < nb; b++) {
    const left = [], right = [];
    let edgeL = -Infinity, edgeR = Infinity;
    for (let a = 0; a < nb; a++) {
      if (extent[b * nb + a] >= 0) edgeL = cross[a + 1].c;
      left[a] = edgeL;
    }
    if (edgeL === -Infinity) continue;
    for (let a = nb - 1; a >= 0; a--) {
      if (extent[b * nb + a] >= 0) edgeR = cross[a].c;
      right[a] = edgeR;
    }
    rows.push({ left, right, z0: cross[b].c, z1: cross[b + 1].c });
  }
  const noise = (x, z) => 14 * Math.sin(x * 0.019 + 1.3) * Math.cos(z * 0.023) + 7 * Math.sin((x - z) * 0.047) + 4 * Math.sin((x + 2 * z) * 0.11);
  return (x, z) => {
    let a = 0, d = Infinity;
    while (a + 1 < nb && x > cross[a + 1].c) a++;
    for (const { left, right, z0, z1 } of rows) {
      const dz = Math.max(z0 - z, 0, z - z1);
      if (dz >= d) continue;
      const dx = left[a] >= right[a] ? Math.max(right[a] - x, 0, x - left[a]) : Math.min(x - left[a], right[a] - x);
      d = Math.min(d, Math.hypot(dx, dz));
      if (d === 0) return 0;
    }
    return Math.max(0.01, d + noise(x, z) * Math.min(1, d / 40));
  };
}
// The glow's share at distance d from the built city: at most the edge's own (0.35), falling off over `fall` m
// (260 from the built edge, 500 past the map edge as before).
export const glowShare = (d, fall = 260) => 0.35 * Math.max(0, 1 - d / fall) ** 2;
function ground(kit, root, edge, height, city = null) {
  const [dirt, sand, rock, wet, rust, c] = [new THREE.Color(palette.gunmetal).lerp(new THREE.Color(palette.nightSand), 0.35), new THREE.Color(palette.nightSand),
    new THREE.Color(palette.slate).lerp(new THREE.Color(palette.roseGrey), 0.25), new THREE.Color(palette.charcoal).lerp(new THREE.Color(palette.deepNavy), 0.5),
    new THREE.Color(palette.nightSand).lerp(new THREE.Color(palette.brick), 0.18), new THREE.Color()];
  const glow = new THREE.Color(palette.sodium), warm = new THREE.Color(palette.roseGrey).lerp(new THREE.Color(palette.sodium), 0.35), ease = (a, b, v) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  const near = builtDistance(city?.layout, edge), [fall, d0, d1, rag] = near.square ? [500, 120, 380, 1] : [260, 40, 240, 0.4];
  const colour = (x, z, h = 0, up = 1) => {
    const r = Math.max(Math.abs(x), Math.abs(z)), ragged = 60 * Math.sin(x * 0.011) * Math.cos(z * 0.013) + 30 * Math.sin((x + z) * 0.031), d = near(x, z);
    c.copy(dirt).lerp(h < -10 ? rust : sand, ease(d0 - ragged * rag, d1 - ragged * rag, d));
    const steep = ease(0.88, 0.62, up);
    c.lerp(rock, steep).lerp(wet, ease(SEA + 2.5, SEA + 0.3, h));
    c.lerp(glow, glowShare(d, fall));
    return c.lerp(warm, 0.45 * steep * ease(edge + 900, edge + 250, r)).multiplyScalar(LAND); // rock faces the city's glow reaches: the rim reads from afar
  };
  // Its own world-space material, 5 times the concrete's tiles, with bands and washes (materials.js worldSurface). Not a
  // clone of kit.concrete: a clone keeps no onBeforeCompile, so the map fell back to the plane's 20 m UVs and repeated.
  const mat = worldSurface(new THREE.MeshStandardMaterial({ map: kit.concrete(palette.glare).map, color: palette.glare, roughness: 0.95, metalness: 0 }),
    false, { scale: 5, land: true });
  mat.vertexColors = true;
  mat.name = `ground:${palette.glare}`; // the tests find it by name
  const H = Math.ceil(edge / RINGS[0][0] + 1) * RINGS[0][0]; // the first ring's inner edge, just past the ring road
  RINGS.forEach(([step, R], k) => part(root, ring(step, R, k ? RINGS[k - 1][1] : H, RINGS[k + 1]?.[0], height, colour), mat));
  if (city) part(root, patch(city, H, height, colour), mat);
  else { // no extent: under the city, a flat plate of the dirt (the asphalt covers it)
    const plate = new THREE.PlaneGeometry(2 * H, 2 * H).rotateX(-Math.PI / 2).translate(0, -0.12, 0), col = colour(0, 0);
    plate.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 4 }, () => [col.r, col.g, col.b]).flat(), 3));
    part(root, plate, mat);
  }
}

// One ring of ground: cells of `step` metres from the inner square (-R0..R0) out to -R..R, heights from height(x, z)
// 0.12 m under it (so the city's asphalt sits on top), with normals, colours (colour(x, z, h, up)) and UVs in 20 m.
// coarse: the next ring's cell; along this ring's outer edge the points between its cells take the straight line
// between them, so the two rings share every edge.
export function ring(step, R, R0, coarse, height, colour) {
  const n = Math.round((2 * R) / step), idx = new Int32Array((n + 1) * (n + 1)).fill(-1), pos = [], index = [], hs = [];
  const at = (i, j) => {
    const key = j * (n + 1) + i;
    if (idx[key] >= 0) return idx[key];
    const x = -R + i * step, z = -R + j * step;
    let h;
    if (coarse && (i === 0 || i === n || j === 0 || j === n)) { // on the outer edge: between the coarse ring's points
      const along = i === 0 || i === n ? z : x, u0 = Math.floor((along + R) / coarse) * coarse - R, t = (along - u0) / coarse;
      const p = (u) => (i === 0 || i === n ? height(x, u) : height(u, z));
      h = t === 0 ? p(u0) : p(u0) * (1 - t) + p(u0 + coarse) * t;
    } else h = height(x, z);
    hs.push(h);
    pos.push(x, h - 0.12, z);
    return (idx[key] = hs.length - 1);
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const [cx, cz] = [-R + (i + 0.5) * step, -R + (j + 0.5) * step];
    if (Math.abs(cx) < R0 && Math.abs(cz) < R0) continue;
    const a = at(i, j), b = at(i + 1, j), d = at(i, j + 1), e = at(i + 1, j + 1);
    index.push(a, d, b, b, d, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const nrm = g.attributes.normal, col = [], uvs = [];
  for (let v = 0; v < hs.length; v++) {
    const [x, z] = [pos[v * 3], pos[v * 3 + 2]], k = colour(x, z, hs[v], nrm.getY(v));
    col.push(k.r, k.g, k.b);
    uvs.push(x / 20, z / 20);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

const SHALLOW = 6; // metres of depth over which the shore light fades
// One sea plane. The existing depth map marks the shallow edge, and the
// environment captured by the stage supplies the reflected city and sky.
function bay(edge, onFrame, still) {
  const size = 512, span = 2048, hm = heightmap(edge, size, span), data = new Uint8Array(size * size);
  for (let k = 0; k < hm.length; k++) data[k] = Math.round(255 * Math.min(1, Math.max(0, 1 - (SEA - hm[k]) / SHALLOW)));
  const map = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.UnsignedByteType);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const clock = { value: 0 };
  if (!still) onFrame((dt, t) => { clock.value = t; });
  const mat = new THREE.MeshStandardMaterial({ color: palette.smokedGlass, roughness: 0.24, metalness: 0.28, envMapIntensity: 0.3 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tide = clock;
    sh.uniforms.shallow = { value: map };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vBay;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vBay = (modelMatrix * vec4(transformed, 1.0)).xz / ${(2 * span).toFixed(1)} + 0.5;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vBay;
        uniform sampler2D shallow;
        uniform float tide;
        float bayHash(vec2 p) {
          vec3 a = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
          a += dot(a, a.yzx + 33.33);
          return fract((a.x + a.y) * a.z);
        }
        float chop(vec2 p) {
          vec2 b = floor(p), f = smoothstep(0.0, 1.0, fract(p));
          return mix(mix(bayHash(b), bayHash(b + vec2(1,0)), f.x),
            mix(bayHash(b + vec2(0,1)), bayHash(b + 1.0), f.x), f.y) - 0.5;
        }`)
      .replace('#include <normal_fragment_maps>', `
        // Crossed wave trains, attenuating the short waves below pixel scale.
        vec2 p = (vBay - 0.5) * ${(2 * span).toFixed(1)};
        float t = tide * 0.805;
        vec2 uv = mat2(0.72, -0.69, 0.69, 0.72) * p;
        // Move all ripple scales downwind at the same speed.
        uv.x += t / 0.28;
        // Projected footprints suppress short waves at grazing angles.
        vec2 broad = uv * vec2(0.044, 0.023);
        vec2 fine = uv * vec2(0.186, 0.059);
        float swell = chop(broad) * (1.0 - smoothstep(0.4, 1.9, length(fwidth(broad))));
        float crest = chop(fine + vec2(1.6 * swell, 2.0 * swell)) * (1.0 - smoothstep(0.32, 1.5, length(fwidth(fine))));
        vec2 slope = vec2(swell + crest, crest - swell) * 0.085;
        // A 150 m swell with a 12 second period changes the normal only.
        float roll = sin(dot(p, vec2(0.030, 0.029)) + tide * 0.523599);
        slope += vec2(0.72, 0.69) * (0.012 * roll);
        normal = normalize(normal + mat3(viewMatrix) * vec3(slope.x, 0.0, slope.y));`)
      .replace('#include <opaque_fragment>', `
        float s = all(greaterThan(vBay, vec2(0.0))) && all(lessThan(vBay, vec2(1.0))) ? texture2D(shallow, vBay).r : 0.0;
        float glint = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0);
        // Use the environment for light levels. Bound its warm highlights
        // before tinting, with red confined to the low-angle sky reflection.
        vec3 reflected = reflectedLight.indirectSpecular + 0.2 * reflectedLight.directSpecular;
        float energy = dot(max(reflected, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722));
        float shimmer = energy / (0.055 + energy);
        float band = smoothstep(-0.075, 0.085, slope.x + 0.55 * slope.y);
        vec3 deep = ${glslColor(palette.glassBlue)} * 0.16;
        vec3 cool = ${glslColor(palette.cloudGlow)} * (0.012 + 0.086 * shimmer + 0.062 * band * band);
        outgoingLight = deep + cool + ${glslColor(palette.skyRed)} * glint * 0.07
          + ${glslColor(palette.coldCyan)} * smoothstep(0.81, 1.0, s) * 0.11;
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', `
        vec3 surface = gl_FragColor.rgb;
        #include <fog_fragment>
        gl_FragColor.rgb = mix(surface, gl_FragColor.rgb, smoothstep(350.0, 2600.0, vFogDepth));`);
  };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(2 * RINGS.at(-1)[1], 2 * RINGS.at(-1)[1]).rotateX(-Math.PI / 2), mat);
  sea.position.y = SEA;
  sea.receiveShadow = true;
  sea.name = 'bay';
  return sea;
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

// Rocks and scrub on the city's closed blocks (ADR-0021), as on the desert beyond its edge (wastes), each block's
// from its own generator, so a block's stones stay put until it opens and take nothing from the others'. None on the
// young link (gateRoad): those are left out after they are drawn, so the rest stay where they were.
function closedScrub(kit, root, { cross, openBlock, gateRoad }) {
  const [rock, dust] = [kit.concrete(palette.slate), kit.concrete(palette.roseGrey)], scrub = kit.concrete(palette.wornGunmetal);
  const stone = mergeVertices(new THREE.DodecahedronGeometry(1, 0), 1e-6);
  const nb = cross.length - 1, y = -0.12; // the desert's ground (ground)
  const off = (m) => gateRoad && m.position.x > gateRoad.from - 8 && Math.abs(m.position.z) < LINK + 8 && m.removeFromParent(); // a boulder's 5 m across at most
  for (let a = 0; a < nb; a++) for (let b = 0; b < nb; b++) {
    if (openBlock(a, b)) continue;
    const rand = rng(9100 + a * 97 + b * 13), [x0, x1, z0, z1] = [cross[a].c, cross[a + 1].c, cross[b].c, cross[b + 1].c];
    const at = () => [x0 + 4 + rand() * (x1 - x0 - 8), z0 + 4 + rand() * (z1 - z0 - 8)];
    for (let k = 0; k < 3; k++) { // boulders, in twos to fours
      const [x, z] = at();
      for (let j = 0; j < 2 + Math.floor(rand() * 3); j++) {
        const r = 0.5 + rand() ** 3 * 2.5, m = part(root, stone, rand() < 0.6 ? rock : dust, x + j * r * 1.4, y + r * 0.25, z + (rand() - 0.5) * r * 2);
        m.scale.set(r, r * (0.45 + rand() * 0.4), r * (0.7 + rand() * 0.6));
        m.rotation.set(rand(), rand() * Math.PI, rand());
        m.userData.stone = { kind: 'rock', outcrop: `c${a},${b},${k}` };
        off(m);
      }
    }
    for (let k = 0; k < 10; k++) { // dry scrub, low and flat
      const [x, z] = at(), m = part(root, stone, scrub, x, y + 0.15, z);
      m.scale.set(0.8 + rand(), 0.35, 0.8 + rand());
      m.castShadow = false;
      m.userData.stone = { kind: 'scrub' };
      off(m);
    }
  }
}

// The bridge: the expressway out of town on +x, level with the interchange's deck (HIGH), out over the rim and the
// badlands to the horizon, on piers down to the ground, finished the same along its whole length: the boulevard's
// lane paint (gateway.js, fading with distance) and reflectors, lamps every 150 m and a parapet along both edges
// (parapets.js, carrying on the interchange's own), the East Gate on it where the plateau ends (gateway.js). Its three
// lanes each way: interchange.js interchangeLanes. It starts at the map edge, running on from the interchange's deck;
// with the young link (ramp: linkRamp), at the ramp's top, where the parapets turn in across the deck's end and run
// on down both sides of the ramp. Returns the East Gate's frame.
const WIDE = 2 * HALF;
export function highways(kit, root, edge, height, ramp = null, ixdeck = IXDECK) { // exported for the tests (gateways.test.mjs)
  const TOP = HIGH + 0.6, start = ramp ? ramp.top : edge, len = REACH - start;
  part(root, box(len, 1.2, WIDE, 0), asphalt(kit), start + len / 2, HIGH, 0); // the streets' asphalt, as the interchange's decks
  const deck = new THREE.Group(); // local z out along +x from the bridge's start, on the deck's top
  deck.position.set(start, TOP, 0);
  deck.rotation.y = Math.PI / 2;
  root.add(deck);
  const m = gateMats(kit);
  lanePaint(deck, m.paint, 0, len, 0, undefined, 0, [gate(edge) - start + 10, gate(edge) - start + 60]); // none across the checkpoint's booth lanes
  reflectors(deck, m, 25, len);
  for (let t = 25; t < len; t += 50) {
    const x = start + t, foot = Math.min(0, height(x, 0)), h = HIGH - foot;
    part(root, box(3, h, 3, 0), kit.concrete(palette.slate), x, foot + h / 2, 0);
    if (t % 150 !== 25) continue;
    for (const off of [-HALF, HALF]) streetLamp(kit, deck, off, t, off < 0 ? 0 : Math.PI);
  }
  const runs = [1, -1].map((s) => {
    if (!ramp) return { pts: [[edge, TOP, s * HALF], [REACH, TOP, s * HALF]], cross: [[0, -s], [0, -s]], caps: [false, true], depth: 1.2 };
    // Up the ramp's edge (its outer face down to the ground: the fill's wall), across the deck's end, out along its side.
    const up = [];
    for (let x = ramp.foot; x < start - 0.01; x += 2) up.push([x, ramp.y(x), s * LINK]);
    const pts = [...up, [start, TOP, s * LINK], [start, TOP, s * HALF], [REACH, TOP, s * HALF]];
    const cross = [...up.map(() => [0, -s]), [1, -s], [1, -s], [0, -s]];
    return { pts, cross, caps: [true, true], depth: pts.map((p, i) => (i <= up.length ? Math.max(0.05, p[1] + 0.12) : 1.2)), foot: pts.map((_, i) => (i <= up.length ? 0 : 0.35)) };
  });
  const rails = parapetGeometry(runs, ixdeck), cast = kit.concrete(palette.weatheredConcrete).clone();
  cast.vertexColors = true;
  cast.name += ':parapet';
  part(root, rails.concrete, cast);
  part(root, rails.steel, kit.steel(palette.wornGunmetal, 0.5));
  part(root, rails.lamps, kit.glow(palette.agedAmber, 0.5));
  return eastGate(kit, root, edge, TOP);
}

// The young link: until the interchange carries cars, the bridge's two inner lanes each way come down its ramp
// (linkRamp, on a fill between concrete walls) and run on at grade across the closed land to the open city's
// boulevard at its last open crossing (streets.js roadNet openGate: from, where the open city's asphalt ends; stop,
// the stop line across its lanes coming in), 2 * LINK wide, finished like the bridge: lane paint for its two lanes
// each way, reflectors and lamps. Only inside the map square (where the open city reaches within RAMP of the edge,
// the ramp runs on past it). Its lanes: streets.js roadNet (gate links).
const STEP = 4;
function youngLink(kit, root, { from, stop }, ramp) {
  const surface = asphalt(kit), m = gateMats(kit), wall = kit.concrete(palette.weatheredConcrete), { foot, top } = ramp;
  const frame = (x, y) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    g.rotation.y = Math.PI / 2;
    root.add(g);
    return g;
  };
  if (foot - from > 0.05) part(root, slab(foot - from, 0.12, 2 * LINK), surface, (from + foot) / 2, -0.06, 0); // at grade, its top at road height
  const flat = frame(stop, 0);
  lanePaint(flat, m.paint, 0.4, foot - stop, 0, 2); // the paint starts behind the stop line (streets.js junction)
  reflectors(flat, m, from + 25 - stop, foot - stop, 0, () => false, LINK);
  for (let x = from + 75; x < foot; x += 150) for (const off of [-LINK, LINK]) streetLamp(kit, flat, off, x - stop, off < 0 ? 0 : Math.PI);
  for (let x = foot; x < top - 1e-6; x += STEP) { // the ramp, in STEP m pieces on a fill
    const [y0, y1] = [ramp.y(x), ramp.y(x + STEP)], piece = frame(x + STEP / 2, (y0 + y1) / 2); // local z along +x, y up from its top
    piece.rotateX(-Math.atan2(y1 - y0, STEP));
    const lap = x > foot ? 0.1 : 0; // overlapping the one before (none past the top, nor onto the city's asphalt)
    part(piece, box(2 * LINK, 0.12, STEP + lap, 0), surface, 0, -0.06, -lap / 2);
    lanePaint(piece, m.paint, -STEP / 2, STEP / 2, 0, 2, x + STEP / 2 - stop);
    const h = Math.min(y0, y1) - 0.12; // the fill, from the desert's ground up to under the piece's low end (never through it)
    if (h > 0.1) part(root, box(STEP, h, 2 * LINK - 0.1, 0), wall, x + STEP / 2, h / 2 - 0.12, 0);
  }
}

// The wasteland, densest by the city and thinning outward: boulders and dry scrub, abandoned cars and trucks and a
// few scrapyards on the plateau, tyre piles, drums, half-buried containers (some washed up on the bay's shore), and
// the odd barrel fire. Placed by slope: never on a cliff face or in the water, boulders gathering where the ground
// tilts (the talus under the rim, the badlands' risers). Everything sits low and a little sunk into the ground.
function wastes(kit, root, stones, edge, height, rand) {
  const rust = kit.mat('rusty_painted_metal', palette.slate);
  const hulls = [palette.gunmetal, palette.brick, palette.slate, palette.roseGrey].map((c) => kit.mat('rusty_painted_metal', c));
  const tyre = kit.steel(palette.charcoal, 0.9), container = kit.mat('rusty_corrugated_iron', palette.brick);
  // The stone with its corners shared (61 vertices, not 108): the same stone for less vertex work, thousands of times.
  const stone = mergeVertices(new THREE.DodecahedronGeometry(1, 0), 1e-6), drum = cyl(0.3, 0.3, 0.9, 8), ring = new THREE.TorusGeometry(0.45, 0.2, 5, 10);
  const fire = new THREE.SpriteMaterial({ map: radialTexture(64), color: palette.sodium, transparent: true, opacity: 0.6,
    blending: THREE.AdditiveBlending, depthWrite: false });
  // A spot `out` metres beyond the city edge, on dry ground no steeper than 1 in 2, off the +x road's corridor; with
  // its ground height. tilt: how much more often a tilted spot is taken (boulders).
  const slope = (x, z) => Math.hypot(height(x + 2, z) - height(x - 2, z), height(x, z + 2) - height(x, z - 2)) / 4;
  const spot = (out, tilt = 0) => {
    for (let tries = 0; ; tries++) {
      const [a, r] = [rand() * Math.PI * 2, edge + 15 + out];
      const k = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); // square city: push the ring out to its corners
      const [x, z] = [(Math.cos(a) / k) * r, (Math.sin(a) / k) * r], y = height(x, z), m = slope(x, z);
      if ((x > 0 && Math.abs(z) < ROAD) || y < SEA + 1 || m > 0.5) continue;
      if (tries < 20 && rand() > (1 + tilt * Math.min(m, 0.4) * 10) / (1 + tilt * 4)) continue;
      return [x, y, z];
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

  outcrops(kit, stones, stone, spot, height, rand);
  const scrub = kit.concrete(palette.wornGunmetal);
  for (let k = 0; k < 600; k++) { // dry scrub, low and flat
    const [x, y, z] = spot(rand() ** 1.5 * 700), m = part(stones, stone, scrub, x, y + 0.15, z);
    m.scale.set(0.8 + rand(), 0.35, 0.8 + rand());
    m.castShadow = false;
    m.userData.stone = { kind: 'scrub' };
  }
  for (let k = 0; k < 220; k++) { // abandoned cars, strewn over the plateau
    const at = spot(rand() ** 1.5 * 480), g = new THREE.Group();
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

// Rocks in outcrops and scree, not single dots: about 320 clusters, more where the ground tilts, each two to four big
// stones half sunk into the ground with smaller ones spilling downhill, in the land's rock tones (lit faces readable),
// thinning outward; none on the +x road's corridor.
export const ROCK_TONES = ['slate', 'roseGrey', 'weatheredTitanium'];
function outcrops(kit, root, stone, spot, height, rand) {
  const tones = ROCK_TONES.map((c) => kit.concrete(palette[c]));
  for (let k = 0; k < 320; k++) {
    const [x, , z] = spot(rand() ** 1.7 * 1250, 1), tone = pick(rand, tones), big = 1.5 + rand() * 4.5;
    const down = Math.atan2(height(x, z - 4) - height(x, z + 4), height(x - 4, z) - height(x + 4, z)); // downhill
    const n = 4 + Math.floor(rand() * 10);
    for (let j = 0; j < n; j++) {
      const lead = j < 2 + rand() * 2, a = down + (rand() - 0.5) * (lead ? 6 : 1.6), d = lead ? rand() * big : big + rand() ** 0.7 * big * 4;
      const r = lead ? big * (0.6 + rand() * 0.5) : 0.25 + rand() ** 2 * big * 0.45, [px, pz] = [x + Math.cos(a) * d, z + Math.sin(a) * d];
      const tilt = [rand(), rand() * Math.PI, rand()], shape = [0.5 + rand() * 0.45, 0.7 + rand() * 0.6], m2 = lead ? tone : pick(rand, tones);
      if (px > 0 && Math.abs(pz) < ROAD) continue; // the +x road's corridor (its draws made, so the rest stay put)
      const m = part(root, stone, m2, px, height(px, pz) - r * 0.25, pz);
      m.scale.set(r, r * shape[0], r * shape[1]);
      m.rotation.set(...tilt);
      m.userData.stone = { kind: 'rock', outcrop: `w${k}` };
    }
  }
}

// Every rock and scrub over the footprint of something built round it (the bridge and its roads, the young link, the
// outposts, the interchange site, the edge's yards and tracks: their meshes' ground plans on a 2 m grid, `pad` m
// wider) is taken out, and so is any outcrop left with a single rock. Returns what stays: { x, z, r, kind, outcrop,
// material } (for the tests).
const CELL = 2;
export function footprints(groups, pad = 1) {
  const cells = new Set(), box = new THREE.Box3();
  for (const g of groups) {
    g.updateMatrixWorld(true);
    g.traverse((m) => {
      if (!m.isMesh && !m.isInstancedMesh) return;
      box.setFromObject(m);
      if (box.isEmpty() || box.max.x - box.min.x > 3000) return; // the bay's sheet, never a footprint
      for (let i = Math.floor((box.min.x - pad) / CELL); i <= Math.floor((box.max.x + pad) / CELL); i++)
        for (let j = Math.floor((box.min.z - pad) / CELL); j <= Math.floor((box.max.z + pad) / CELL); j++) cells.add(`${i},${j}`);
    });
  }
  return cells;
}
export const onFootprint = (cells, x, z, r) => {
  for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
    for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) if (cells.has(`${i},${j}`)) return true;
  return false;
};
function clearStones(stones, groups) {
  const cells = footprints(groups), rocks = new Map();
  for (const m of [...stones.children]) {
    const r = Math.max(m.scale.x, m.scale.z);
    if (onFootprint(cells, m.position.x, m.position.z, r)) m.removeFromParent();
    else if (m.userData.stone.outcrop) (rocks.get(m.userData.stone.outcrop) ?? rocks.set(m.userData.stone.outcrop, []).get(m.userData.stone.outcrop)).push(m);
  }
  for (const list of rocks.values()) if (list.length < 2) list.forEach((m) => m.removeFromParent());
  return stones.children.map((m) => ({ x: m.position.x, z: m.position.z, r: Math.max(m.scale.x, m.scale.z), ...m.userData.stone, material: m.material.name }));
}

// A line of dead power pylons walking off across the badlands below the rim (+x, +z), cables sagging between them.
function pylons(kit, root, edge, height) {
  const steel = kit.steel(palette.charcoal, 0.7);
  let prev;
  for (let k = 0; k < 10; k++) {
    const [x, z] = [edge + SPRAWL + k * 78, edge + SPRAWL + k * 78], y = height(x, z);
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

// A handful of small outposts out in the badlands, each with one or two steady lights (no flashing), never a field of
// windows: a relay mast on the first mesa's top (landform.js MESAS), a pump station by a dry channel, and two wrecked
// haulers. [kind, x, z]; exported for the tests.
export const OUTPOSTS = [['mast', MESAS[0][0], MESAS[0][1]], ['pump', 980, 1240], ['wreck', 1560, 980], ['wreck', 820, 1760]];
function outposts(kit, root, height) {
  const steel = kit.steel(palette.charcoal, 0.7), shed = kit.mat('rusty_corrugated_iron', palette.slate), hull = kit.mat('rusty_painted_metal', palette.brick);
  const lamp = kit.glow(palette.sodium, 6), red = kit.glow(palette.deepRed, 4);
  for (const [kind, x, z] of OUTPOSTS) {
    const g = new THREE.Group(), y = height(x, z);
    g.position.set(x, y - 0.2, z);
    g.rotation.y = (x * 0.013) % Math.PI;
    g.userData.outpost = kind;
    root.add(g);
    if (kind === 'mast') { // a lattice mast: four tapering legs, braces, dishes, a steady red light on top
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) part(g, cyl(0.12, 0.2, 46, 4), steel, a * 1.4, 23, b * 1.4).rotation.set(b * 0.03, 0, -a * 0.03);
      for (let h = 6; h < 44; h += 6) part(g, box(3.2 - h * 0.05, 0.12, 3.2 - h * 0.05, 0), steel, 0, h, 0);
      for (const h of [30, 36]) part(g, cyl(0.9, 0.9, 0.2, 10), steel, 1.2, h, 0).rotation.z = Math.PI / 2;
      part(g, box(0.4, 0.4, 0.4, 0), red, 0, 46.4, 0).castShadow = false;
      part(g, box(4, 2.6, 3, 0), shed, 4, 1.3, 0);
    } else if (kind === 'pump') { // a shed, a squat tank, pipes running off, a lamp over the door
      part(g, box(7, 3.2, 5, 0), shed, 0, 1.6, 0);
      part(g, cyl(2.6, 2.6, 4.5, 12), steel, 7, 2.25, 0);
      for (const dz of [-0.8, 0.8]) part(g, cyl(0.25, 0.25, 30, 6), steel, -18, 0.4, dz).rotation.z = Math.PI / 2;
      part(g, box(0.5, 0.1, 0.3, 0), lamp, 0, 3, 2.6).castShadow = false;
    } else { // a hauler on its side, its trailer jack-knifed
      part(g, box(3, 2.6, 2.5, 1), hull, 0, 1.25, 0).rotation.z = 0.2;
      part(g, box(11, 2.6, 2.5, 1), hull, -6.5, 1.25, 1.5).rotation.y = 0.5;
      part(g, box(0.3, 0.2, 0.3, 0), lamp, 1.6, 2.2, 0.8).castShadow = false; // a work light someone left on
    }
  }
}
