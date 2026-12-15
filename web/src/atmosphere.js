// The air: sky dome, stars, moon, the cloud deck lit by the city, far skylines and cloud banks on the horizon, airships and rain (the mist is in the fog, stage.js).
// All of it is decoration (ADR-0002); rain strength comes from the snapshot so every visitor sees the same weather.
import * as THREE from 'three';
import { palette } from './palette.js';
import { rng } from './geometry.js';
import { bandTexture, fadeTexture, noiseTexture, radialTexture, skylineTexture, smogBankTexture } from './textures.js';
import { BRANDS } from './world.js';
import { holo } from './eye.js';
import { facadeTime } from './facade.js';

// A palette colour as a GLSL vec3 literal, in the renderer's linear working space.
export const glslColor = (c) => `vec3(${new THREE.Color(c).toArray().map((x) => x.toFixed(4)).join(', ')})`;

// The sky's colour toward world direction d (normalized), as GLSL `vec3 skyAt(vec3 d)`: the dome draws it, and the
// fog (stage.js) fades distant things into it, so nothing far stands out against the sky behind it. stops:
// [elevation 0..1, color] from the horizon up; haze: what fog fades to looking down across the city; smog: the
// colour the haze turns into toward the horizon, lying over the lowest sky with a ragged top (a few incommensurate
// waves round the horizon, so it is never one flat line); crimson: a glow on the horizon, strong over some
// stretches and weak over others; glow: light pollution [color, strength], patchy round the
// horizon. A faint darker smoke layer sits over the smog. Storm clouds are added by the dome only (skyDome), so
// every material's fog keeps this cheap version.
// Also `vec3 hazeAt(vec3 d, float depth)`, what fog fades to: the sky (its red corrected for AgX), but below the horizon it turns from the cold
// haze to far: [color, from, to metres] with distance, so near things stay cool and far ones go red-violet. It lets
// go of that just above where the smog starts, so the horizon itself is the sky's. The dome passes a huge depth.
export function skyGlsl(stops, { haze, smog, crimson, glow: [glow, strength], far: [far, from, to] }) {
  const mixes = stops.slice(1).map(([e, c], k) => `  c = mix(c, ${glslColor(c)}, smoothstep(${stops[k][0].toFixed(3)}, ${e.toFixed(3)}, e));`);
  // Below the horizon (looking down at the city, most of what the fog covers) it is the cold haze, warming to smog
  // only in the last few degrees before the horizon, so the glow sits behind the far skyline and the city in front
  // stays blue; where that warming starts wanders with direction (two cheap waves, no atan), so it is never one
  // even line. It returns that before the costly part; the full sum gives exactly that there.
  return `vec3 skyAt(vec3 d) {
  vec3 smog = ${glslColor(smog)};
  if (d.y < -0.03) return mix(${glslColor(haze)}, smog,
    smoothstep(-0.085 + 0.012 * sin(d.x * 53.0 + 0.4) * sin(d.z * 41.0 + 1.3), -0.03, d.y));
  float e = clamp(d.y, 0.0, 1.0), a = atan(d.z, d.x);
  vec3 c = ${glslColor(stops[0][1])};
${mixes.join('\n')}
  float rag = sin(a * 5.0 + 1.0) * sin(a * 13.0 + 2.0) + 0.5 * sin(a * 29.0 + 0.3);
  c *= 1.0 - 0.15 * exp(-(e - 0.07) * (e - 0.07) / 0.0016);
  c = mix(c, smog, 1.0 - smoothstep(0.0, 0.04 + 0.014 * rag, e));
  float rust = 0.5 + 0.5 * (sin(a * 2.0 + 0.7) * 0.7 + sin(a * 5.0 + 2.1) * 0.3);
  float patchy = 0.75 + 0.25 * sin(a * 3.0 + 1.3) * sin(a * 7.0 + 0.4), low = smoothstep(-0.03, 0.0, d.y);
  return c + (${glslColor(crimson)} * 0.7 * rust * (exp(-e / 0.012) * 0.6 + exp(-e / 0.04) * 0.4)
    + ${glslColor(glow)} * ${strength.toFixed(2)} * patchy * (exp(-e / 0.05) * 0.6 + exp(-e / 0.2) * 0.4)) * low;
}
vec3 hazeAt(vec3 d, float depth) {
  // Red corrected for AgX as the windows' is (facade.js fDeep), so the glowing horizon stays red, not salmon.
  vec3 s = skyAt(d);
  s -= vec3(0.0, 0.13, 0.07) * s.r * 0.8;
  // Blend distant surfaces into the smog below the skyline. Keep the foreground dark.
  float air = smoothstep(${from.toFixed(1)}, ${to.toFixed(1)}, depth);
  float band = smoothstep(-0.19, -0.025, d.y);
  vec3 bank = mix(${glslColor(far)}, ${glslColor(smog)} * vec3(1.0, 0.3, 0.5), band * band * 0.63);
  return mix(s, bank, air * (1.0 - smoothstep(-0.085, -0.025, d.y)));
}`;
}

// Sky dome drawing skyAt (sky: skyGlsl's source) per pixel, so a thin band at the horizon stays smooth. It is
// centred on the camera every time it is drawn, so its horizon is always at eye level: from high up, a dome
// centred on the city put its bright haze band behind the far ground. A faint dither keeps the dark gradient from
// banding. Over the sky, two cloud layers from one noise texture:
// - massive storm clouds projected onto a flat layer (so they crowd toward the horizon in perspective), the field
//   bent by a large slow noise so the formations sweep instead of sitting in blobs, their opacity varied by another
//   large noise (thin veils beside solid banks); dense cores near-black violet, thin edges lit blood red, more so
//   toward the horizon, and patches of crimson glowing inside them;
// - low streaks across the horizon, stretched sideways (azimuth and elevation, not the flat layer), blood red,
//   thinning out by about 8 degrees up.
// Both stay clear of the smog band so the skyline keeps its glow, and drift slowly.
export function skyDome(sky, radius = 450) {
  const noise = noiseTexture(21, 160, 0.8), start = performance.now();
  const uniforms = { uNoise: { value: noise }, uTime: { value: 0 } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: `varying vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vDir;
      uniform sampler2D uNoise;
      uniform float uTime;
      ${sky}
      void main() {
        vec3 d = normalize(vDir), c = hazeAt(d, 1e6);
        if (d.y > 0.015) {
          // The noise's alpha runs about 0.3 to 0.75 (median 0.55); cuts near the median give about half cover.
          vec2 p = d.xz / (d.y + 0.08), drift = vec2(uTime * 0.004, 0.0);
          vec2 bend = vec2(texture2D(uNoise, p * 0.08 + drift * 0.2).a, texture2D(uNoise, p * 0.08 + vec2(0.37, 0.61)).a);
          vec2 q = p + (bend - 0.55) * 4.0;
          float n = texture2D(uNoise, q * 0.35 + drift).a * 0.7
            + texture2D(uNoise, q * 1.2 - drift * 1.7).a * 0.3;
          float body = texture2D(uNoise, p * 0.05 + vec2(0.71, 0.13) + drift * 0.1).a;
          float ember = texture2D(uNoise, q * 0.18 + vec2(0.29, 0.83) - drift * 0.5).a;
          float fade = smoothstep(0.015, 0.07, d.y), low = exp(-d.y / 0.08), core = smoothstep(0.58, 0.7, n);
          vec3 edge = mix(${glslColor(palette.stormCloud)}, ${glslColor(palette.stormLit)}, 0.3 + 0.7 * low);
          vec3 cloud = mix(edge, ${glslColor(palette.stormCloud)} * 0.45, core)
            + ${glslColor(palette.cloudEmber)} * smoothstep(0.56, 0.7, ember) * (1.0 - core * 0.6) * (0.5 + 0.5 * low);
          c = mix(c, cloud, smoothstep(0.5, 0.6, n) * fade * mix(0.5, 0.95, smoothstep(0.45, 0.65, body)));
          float a = atan(d.z, d.x);
          float s = texture2D(uNoise, vec2(a * 0.8 + uTime * 0.0008, d.y * 14.0)).a;
          float band = smoothstep(0.015, 0.03, d.y) * (1.0 - smoothstep(0.06, 0.14, d.y));
          c = mix(c, ${glslColor(palette.bloodCloud)}, smoothstep(0.55, 0.68, s) * band * 0.7);
        }
        float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
      }`,
  }));
  dome.frustumCulled = false;
  dome.onBeforeRender = (renderer, scene, camera) => {
    dome.matrixWorld.copyPosition(camera.matrixWorld);
    uniforms.uTime.value = (performance.now() - start) / 1000;
  };
  return dome;
}

// Two thin, streaky cloud decks high above, drifting slowly opposite ways: the lower one dirty brown-grey smog, the
// higher one blue-grey haze. Patchy, so a few stars and the moon's glow show
// through the gaps. Returns both meshes.
export function cloudDeck(size, onFrame) {
  return [[650, palette.smogCloud, 0.45, 11, 4, 0.002], [950, palette.smogHaze, 0.35, 12, 2.5, -0.0013]].map(([y, color, opacity, seed, repeat, drift]) => {
    const map = noiseTexture(seed, 160, 0.3); // flattened blobs: layered streaks, not puffs
    map.repeat.set(repeat, repeat * 1.6);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({
      // One-sided, facing down: seen from below only, so a camera above the decks still sees the city.
      // alphaMap has its own (unrepeated) UVs: a deck thins out toward its edge instead of ending in a hard line.
      map, alphaMap: fadeTexture(0.3), color, transparent: true, opacity, depthWrite: false, fog: false }));
    mesh.rotation.x = Math.PI / 2;
    mesh.position.y = y;
    onFrame((dt) => (map.offset.x += dt * drift));
    return mesh;
  });
}

// A few stars through the smog, drawn behind everything so clouds pass in front of them: sparse, of uneven
// brightness, and gone toward the bright, polluted horizon (they fade in from about 20 degrees up).
export function stars(radius) {
  const rand = rng(404), pos = [], colors = [], c = new THREE.Color();
  for (let i = 0; i < 500; i++) {
    const [a, e] = [rand() * Math.PI * 2, 0.25 + Math.asin(rand()) * 1.2];
    pos.push(Math.cos(a) * Math.cos(e) * radius, Math.sin(e) * radius, Math.sin(a) * Math.cos(e) * radius);
    const fade = Math.min(1, Math.max(0, (e - 0.3) / 0.6)) * (0.25 + 0.75 * rand() ** 2);
    c.set(palette.glare).multiplyScalar(fade);
    colors.push(c.r, c.g, c.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ vertexColors: true, size: 1.4, sizeAttenuation: false,
    transparent: true, opacity: 0.6, fog: false, depthWrite: false }));
  points.renderOrder = -3;
  return points;
}

// Direction to the moon; stage.js shines the moonlight from here.
export const MOON = new THREE.Vector3(-25, 45, -30).normalize();

// The moon as a soft glow and a small bright core, in the moonlight's direction.
export function moon(radius) {
  const dir = MOON.clone().multiplyScalar(radius);
  return [[900, palette.moon, 0.3], [160, palette.glare, 0.85]].map(([size, color, opacity]) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture(256, size > 500 ? 0 : 60), color, transparent: true,
      opacity, fog: false, depthWrite: false }));
    s.position.copy(dir);
    s.scale.setScalar(size);
    s.renderOrder = -3;
    return s;
  });
}

// The horizon, so the band between the ground haze and the cloud deck is not empty: low grey smog banks lit by the
// city, drifting slowly, and in front of them, only across the bay (-x, -z; desert.js), the low dim skylines of other
// cities far over the water, fading out at either end; on the land side the horizon is the badlands and the sky.
// Drawn after the stars and before everything else transparent, since they are the farthest things in the scene.
export function horizon(radius, onFrame) {
  const ring = (r, h, y, material, order, arc) => {
    const geo = new THREE.CylinderGeometry(r, r, h, arc ? 48 : 96, 12, true, ...(arc || []));
    const u = geo.attributes.uv, fade = [];
    for (let i = 0; i < u.count; i++) {
      const side = arc ? Math.min(1, u.getX(i) / 0.2, (1 - u.getX(i)) / 0.2) : 1;
      // Fade before the smog cylinder intersects the sea, including the skyline's opaque base.
      const base = THREE.MathUtils.smoothstep(y + h * (u.getY(i) - 0.5), -25, 65);
      fade.push(1, 1, 1, side * base);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(fade, 4));
    material.vertexColors = true;
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.y = y;
    mesh.renderOrder = order;
    return mesh;
  };
  // Many thin streaks, repeated often: a few big round blobs read as one huge dome behind the city.
  const clouds = noiseTexture(13, 420, 0.12);
  clouds.repeat.set(10, 1);
  onFrame((dt) => (clouds.offset.x += dt * 0.0006));
  const skyline = skylineTexture();
  const BAY = [(5 * Math.PI) / 4 - 1.25, 2.5]; // thetaStart, thetaLength: round the -x, -z diagonal (a cylinder's x = sin, z = cos)
  skyline.repeat.set((4 * BAY[1]) / (2 * Math.PI), 1);
  // Low lumpy smog in front of the skylines, drifting the other way: its ragged top breaks the line where the far
  // ground meets the sky and buries the feet of the far cities.
  const smog = smogBankTexture();
  smog.repeat.set(6, 1);
  onFrame((dt) => (smog.offset.x -= dt * 0.0004));
  const flat = { transparent: true, depthWrite: false, fog: false, side: THREE.BackSide };
  return [
    ring(radius * 0.95, 1000, 450, new THREE.MeshBasicMaterial({ ...flat, map: clouds, alphaMap: bandTexture(),
      color: palette.smogCloud, opacity: 0.6 }), -2),
    // Partly see-through, so the far cities sit in the haze instead of standing sharp against the smog.
    ring(radius * 0.8, 260, 105, new THREE.MeshBasicMaterial({ ...flat, map: skyline, opacity: 0.4 }), -1, BAY),
    ring(radius * 0.78, 300, 70, new THREE.MeshBasicMaterial({ ...flat, map: smog, color: palette.burntSmog }), -0.5), // after the skylines, which it sits in front of
  ];
}

// Two airships circling slowly above the towers, from the vehicle kit (kit-vehicles/airship, tools/blender/vehicles.py):
// an 80 m envelope in dark graphite panels (the cladding's seams), an inverted-Y tail with red tips, two engine pods
// with crimson fans, a gondola with a warm window band, a row of small steady red belly lights and a white nose light.
// Each carries one of the billboards' brands (world.js BRANDS) on both flanks, shown through the telecom ring's
// hologram material (eye.js holo). Near and far versions (THREE.LOD at AIRSHIP.far). Same paths, heights and count as
// before: the same rng(61) draws in the same order. Steady lights, nothing flashes; reduced motion holds them still.
export const AIRSHIP = Object.freeze({ count: 2, far: 700 });
export function airships(kit, half, onFrame, still = false) {
  const rand = rng(61), ships = [];
  for (let k = 0; k < AIRSHIP.count; k++) {
    const g = new THREE.Group(), brand = BRANDS[Math.floor(rand() * BRANDS.length)]; // one draw, as the old ad word: same flight paths
    g.add(kitAirship(kit, brand));
    g.traverse((o) => (o.castShadow = false)); // the shadow map is drawn once: a moving ship's shadow would stay where it started
    ships.push({ g, r: half * (0.5 + rand() * 0.5), y: 240 + rand() * 80, a: rand() * Math.PI * 2, speed: 0.008 + rand() * 0.006 });
  }
  const place = (s) => {
    s.g.position.set(Math.cos(s.a) * s.r, s.y, Math.sin(s.a) * s.r);
    s.g.rotation.y = -s.a; // nose along the circle
  };
  ships.forEach(place);
  if (!still) onFrame((dt) => ships.forEach((s) => {
    s.a += s.speed * dt;
    place(s);
  }));
  return ships.map((s) => s.g);
}

// One airship from the vehicle kit, its flank screens showing the brand's billboard (kit.poster) as a hologram.
export function kitAirship(kit, brand) {
  const ad = kit.poster(...brand, 512, 110), u = { time: facadeTime, glitch: { value: 0 }, noise: { value: 0 }, eye: { value: new THREE.Matrix4().makeScale(0.8, 0.8, 0.8) }, open: { value: 1 } };
  const screen = holo(palette.windowWhite, 0.9, u);
  screen.map = ad.emissiveMap ?? ad.map;
  screen.color.multiplyScalar(1.6);
  screen.name = 'airshipScreen';
  const hull = kit.cladding(palette.graphite); // the airships' own: dark panels that do not mirror the red sky
  hull.envMapIntensity = 0.3;
  const roles = { body: hull, trim: kit.steel(palette.charcoal, 0.5), head: kit.glow(palette.glare, 3), tail: kit.warning(),
    hover: kit.glow(palette.coreCrimson, 3), window: kit.glow(palette.agedAmber, 1.2), screen };
  const lod = new THREE.LOD();
  lod.addLevel(kit.model('kit-vehicles/airship', roles), 0);
  lod.addLevel(kit.model('kit-vehicles/airship_far', roles), AIRSHIP.far);
  return lod;
}

// Three-hour slots, 36 ticks each. A strict local maximum among seven seeded
// scores gives about one shower in seven slots and rules out adjacent showers.
export function rainAmount({ seed, tick }) {
  const key = seed * 7919 + Math.floor(tick / 36);
  const draw = rng(key), score = draw();
  for (let i = 1; i <= 3; i++) {
    if (rng(key - i)() >= score || rng(key + i)() >= score) return 0;
  }
  // A separate draw keeps the intensity independent of the winning score.
  return 0.2 + 0.8 * draw();
}

// Rain: streaks fixed in the world, falling on the city. The volume is fixed too: a square over the map (span metres
// across, city.js layout) and `margin` round it, from the ground to about 100 m above the city's highest point (at
// most 600 m); it never moves with the camera or its target, so flying through the city passes through the rain and
// from out on the desert or at the gate it is seen falling over the city in the distance. Falling, slant and the
// sideways wrap (a drop drifting out of one side comes back on the other) run in the shader. Streaks fade with
// distance from the camera (from the volume's centre's distance out past its far side) and towards its square
// edge, so far rain thins instead of ending at a wall. Stylised for a city seen from tens to hundreds of metres
// away: faster and longer than real drops.
// Every parameter here. count: streaks per square kilometre at amount 1 (scaled by the snapshot's rain, rainAmount);
// speed m/s; streak: its length in m; slant: sideways drift per metre fallen; margin: round the map in m; low: [share,
// metres]: that share of the streaks falls only through the lowest metres, so the streets get the density the high
// view does not need; blur: [metres, times]: beyond that distance a streak lengthens with it, up to that many
// times, so far rain still reads as streaks; opacity: [base, per unit of rain]; still: the share of count kept
// under prefers-reduced-motion (stage.js still), where the rain holds still.
export const RAIN = { count: 20000, speed: 30, streak: 0.8, slant: 0.1, margin: 200, low: [0.75, 60], blur: [25, 12], opacity: [0.068, 0.1224], still: 0.25 };
// ?rainspeed=, ?raincount= and ?rainstreak= override the defaults, within these bounds (for tuning by eye).
const TUNE = { rainspeed: ['speed', 5, 80], raincount: ['count', 500, 150000], rainstreak: ['streak', 0.3, 4] };
export function rainTuning(params) {
  for (const [key, [field, lo, hi]] of Object.entries(TUNE)) {
    const v = Number(params.get(key));
    if (params.has(key) && Number.isFinite(v)) RAIN[field] = Math.min(hi, Math.max(lo, v));
  }
  return RAIN;
}
export function rain(amount, span, city, still = false) {
  const top = Math.round(Math.min(600, new THREE.Box3().setFromObject(city).max.y + 100)), [share, low] = RAIN.low, w = span + 2 * RAIN.margin;
  const count = Math.round(RAIN.count * (w / 1000) ** 2 * amount * (still ? RAIN.still : 1)), rand = rng(5);
  const base = new Float32Array(count * 6), drop = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const h = i < count * share ? low : top, p = [rand() * w, rand() * h, rand() * w]; // its place in one tile of the world
    base.set([...p, ...p], i * 6);
    drop.set([0, h, 1, h], i * 4); // per end: lower end?, the height it falls through
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(base, 3));
  geo.setAttribute('drop', new THREE.BufferAttribute(drop, 2));
  const v2 = (x = 0, y = 0) => ({ value: new THREE.Vector2(x, y) });
  const uniforms = { uFall: v2(), uNear: { value: 0 }, uBlur: v2(...RAIN.blur), uSize: v2(w, top),
    uStreak: v2(RAIN.slant * RAIN.streak, RAIN.streak), uColor: { value: new THREE.Color(palette.glassHighlight) },
    uOpacity: { value: RAIN.opacity[0] + RAIN.opacity[1] * amount } };
  const lines = new THREE.LineSegments(geo, new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, fog: false,
    vertexShader: `attribute vec2 drop;
      uniform vec2 uFall, uSize, uStreak, uBlur;
      uniform float uNear, uOpacity;
      varying float vAlpha;
      void main() {
        // uFall: metres fallen (wrapped by a multiple of both heights) and sideways drift (wrapped by the width).
        vec2 xz = position.xz + vec2(uFall.y, 0.0);
        xz = mod(xz + 0.5 * uSize.x, uSize.x) - 0.5 * uSize.x; // wrapped into the volume, centred on the map's
        vec3 p = vec3(xz.x, mod(position.y - uFall.x, drop.y), xz.y);
        float d = distance(p, cameraPosition), edge = max(abs(xz.x), abs(xz.y)) / (0.5 * uSize.x);
        // Beyond uBlur.x metres a streak lengthens with distance (to uBlur.y times), keeping its length on screen,
        // and dims a little faster, so far rain adds up to less than real streaks would and does not whiten the view.
        float blur = clamp(d / uBlur.x, 1.0, uBlur.y);
        p += vec3(uStreak.x, -uStreak.y, 0.0) * drop.x * blur;
        vAlpha = uOpacity / pow(blur, 1.25) * (1.0 - smoothstep(uNear, uNear + 0.5 * uSize.x, d))
          * (1.0 - smoothstep(0.85, 1.0, edge)) * (1.0 - smoothstep(0.7, 1.0, p.y / drop.y)); // far, edge, top
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform vec3 uColor;
      varying float vAlpha;
      void main() { gl_FragColor = vec4(uColor, vAlpha); }` }));
  lines.name = 'rain';
  lines.frustumCulled = false;
  const start = performance.now();
  lines.onBeforeRender = (renderer, scene, camera) => {
    const fall = still ? 0 : (RAIN.speed * (performance.now() - start)) / 1000;
    uniforms.uFall.value.set(fall % (top * low), (RAIN.slant * fall) % w);
    uniforms.uNear.value = Math.hypot(camera.position.x, camera.position.z); // fading from the volume's centre's distance out past its far side
  };
  return lines;
}
