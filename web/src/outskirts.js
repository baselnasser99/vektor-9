// Ambient life outside the buildable grid. One batch for luminous quads and
// windblown dust, two for solid parts. None of these objects cast shadows.
import * as THREE from 'three';
import { palette as P } from './palette.js';
import { rng } from './geometry.js';
import { heights, SEA, gate } from './landform.js';
import { OUTPOSTS, REACH } from './desert.js';
import { HIGH } from './interchange.js';
import { CANOPY } from './gateway.js';
import { fleet, airLoops, loopAt, AIR_LANES, NEAR_AIR, isNear } from './vehicles.js';

const TAU = 2 * Math.PI;
const solidVertex = `
  #include <fog_pars_vertex>
  attribute float spin;
  uniform float clock;
  varying vec3 tint;
  varying float port;
  void main() {
    vec3 p = mat3(instanceMatrix) * position;
    vec3 n = normalize(mat3(instanceMatrix) * normal);
    if (spin != 0.0) {
      float a = clock * spin;
      mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
      p.yz = turn * p.yz;
      n.yz = turn * n.yz;
    }
    vec4 mvPosition = modelViewMatrix * vec4(p + instanceMatrix[3].xyz, 1.0);
    #include <fog_vertex>
    // Retain the port structures against the red bank of haze.
    vec3 centre = instanceMatrix[3].xyz;
    port = centre.x < -2600.0 && centre.x > -2760.0 && centre.z > -1230.0 && centre.z < -50.0 ? 1.0 : 0.0;
    tint = instanceColor * (0.6 + 0.7 * max(0.0, dot(n, vec3(0.55, 0.8, -0.23))));
    gl_Position = projectionMatrix * mvPosition;
  }`;
const solidFragment = `
  varying vec3 tint;
  varying float port;
  #include <fog_pars_fragment>
  #define FOG_KEEP mix(0.19, 0.68, port)
  void main() {
    gl_FragColor = vec4(tint, 1.0);
    #include <fog_fragment>
  }`;

// Horizontal and vertical half sizes in metres. Lamps have a minimum angular
// size. Motion for the distant lanes, flame, dust and gate beam stays on the GPU.
const DOT = 0, STREAM = 1, BEACON = 2, FLAME = 3, DUST = 4, DEVIL = 5, BEAM = 6, POOL = 7, HALO = 8, LAMP = 9, FREIGHT = 10;
const quadVertex = `
  attribute vec3 anchor, tint;
  attribute vec4 shape;
  uniform float clock, roadEnd, approach;
  varying vec2 q;
  varying vec3 light;
  varying float kind, phase;
  void main() {
    q = position.xy;
    vec3 p = anchor;
    vec2 size = shape.xy;
    kind = shape.z;
    phase = shape.w;
    float power = 1.0;
    if (kind == 1.0) {
      float s = mod(p.x - approach + phase * clock, roadEnd + 1700.0 - approach);
      p.x = approach + s;
      power *= smoothstep(0.0, 55.0, s) * (1.0 - smoothstep(roadEnd + 650.0, roadEnd + 1630.0, p.x));
      // Near the bridge, let the simulated cars supply their own lamps.
      power *= max(smoothstep(roadEnd - 35.0, roadEnd + 40.0, p.x),
        smoothstep(360.0, 920.0, distance(cameraPosition, p)));
      power *= mix(0.65, 0.08, smoothstep(330.0, 1080.0, distance(cameraPosition, p)));
    } else if (kind == 10.0) {
      float s = mod(p.z + phase * clock, 1060.0);
      p.z = -1210.0 + s;
      power *= smoothstep(0.0, 85.0, s) * (1.0 - smoothstep(960.0, 1060.0, s));
    } else if (kind == 2.0) {
      power = 0.25 + 0.75 * smoothstep(-0.6, 0.6, cos(6.2831853 * clock + phase));
    } else if (kind == 3.0) {
      size.y *= 1.0 + 0.09 * sin(4.0 * clock + phase) + 0.04 * sin(7.0 * clock);
      p.y += size.y * 0.65;
    } else if (kind == 4.0) {
      p.x += 28.0 * sin(phase + clock * 0.09);
      power *= 0.65 + 0.35 * cos(phase + clock * 0.22);
    } else if (kind == 5.0) {
      float age = fract(phase + clock / 92.0);
      p.x += age * 86.0;
      power *= smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.27, 0.41, age));
    }
    vec4 eye = modelViewMatrix * vec4(p, 1.0);
    float dist = length(eye.xyz);
    if (kind < 3.0) {
      size = max(size, vec2(dist * (kind == 1.0 ? 0.0014 : 0.00195)));
      power *= 1.0 - smoothstep(1850.0, 5000.0, dist);
    }
    if (kind == 9.0) {
      size = max(size, vec2(dist * 0.0037, dist * 0.0031));
      power *= 1.0 - smoothstep(4200.0, 7300.0, dist);
    }
    if (kind == 6.0 || kind == 7.0) {
      float a = 1.27 + 0.28 * sin(clock * 0.18);
      vec3 delta = vec3(83.0 * cos(a), 0.8 - p.y, 83.0 * sin(a));
      if (kind == 7.0) {
        eye.xyz += mat3(viewMatrix) * (delta + vec3(q.x * size.x, 0.0, q.y * size.y));
      } else {
        vec3 axis = mat3(viewMatrix) * delta;
        vec3 side = normalize(cross(axis, eye.xyz));
        float t = q.y * 0.5 + 0.5;
        eye.xyz += axis * t + side * q.x * (1.1 + t * size.x);
      }
    } else if (kind == 10.0) {
      eye.xy += q * size + viewMatrix[2].xy * q.x * 17.0;
    } else if (kind == 1.0) {
      vec2 along = viewMatrix[0].xy;
      if (along.x < 0.0) along = -along;
      eye.xy += q * size + along * q.x * 8.0;
    } else {
      eye.xy += q * size;
    }
    light = tint * power;
    gl_Position = projectionMatrix * eye;
  }`;
const quadFragment = `
  varying vec2 q;
  varying vec3 light;
  varying float kind, phase;
  uniform float clock;
  void main() {
    float r = dot(q, q), a;
    float t = q.y * 0.5 + 0.5;
    if (kind == 1.0 || kind == 10.0) {
      a = exp(-4.8*q.x*q.x - 11.0*q.y*q.y);
    } else if (kind < 3.0 || kind == 9.0) {
      a = exp(-24.0 * r) + 0.14 * exp(-4.5 * r);
    } else if (kind == 3.0) {
      float x = q.x - t * (0.26 + 0.15 * sin(9.0 * t - clock * 4.0 + phase));
      a = exp(-x*x*(6.0 + 30.0*t) - 5.0*q.y*q.y) + 0.12 * exp(-3.0*r);
    } else if (kind == 4.0) {
      float w = q.x * 7.0 + phase - clock * 0.45;
      float y = q.y + 0.17 * sin(w) + 0.11 * cos(2.1 * w + q.y);
      a = (0.76 + 0.24 * sin(3.0*w + 8.0*y)) * exp(-6.0*y*y) * (1.0 - smoothstep(0.12, 1.0, r));
    } else if (kind == 5.0) {
      float x = q.x - 0.36*t*t - 0.09*sin(t*6.0 + clock*0.55);
      float u = x / (0.1 + 0.58*t*t);
      a = exp(-3.5*u*u) * (0.68 + 0.32 * sin(u*6.0 + 32.0*t - clock*2.0))
        * smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.5, 1.0, t));
    } else {
      a = kind == 6.0 ? exp(-7.5*q.x*q.x - 3.9*t) * (1.0 - smoothstep(0.84, 1.0, t))
                      : exp(-4.0*r) * (1.0 - smoothstep(0.6, 1.0, r));
    }
    gl_FragColor = vec4(light * a, 1.0);
  }`;

function batches(root, clock, edge) {
  const solids = [[], []], anchors = [], tints = [], shapes = [];
  const matrix = new THREE.Object3D(), color = new THREE.Color();
  function part(x, y, z, w, h, d, paint, round = false, angle = 0, spin = 0) {
    matrix.position.set(x, y, z);
    matrix.scale.set(w, h, d);
    matrix.rotation.x = angle;
    matrix.updateMatrix();
    solids[+round].push({ matrix: matrix.matrix.clone(), paint, spin });
  }
  function quad(x, y, z, paint, power, w, h = w, kind = DOT, phase = 0) {
    const i = anchors.length / 3;
    anchors.push(x, y, z);
    color.setHex(paint).multiplyScalar(power);
    tints.push(color.r, color.g, color.b);
    shapes.push(w, h, kind, phase);
    return i;
  }
  function finish(coast) {
    const material = new THREE.ShaderMaterial({ vertexShader: solidVertex, fragmentShader: solidFragment,
      fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), clock } });
    if (coast) {
      coast.setAttribute('spin', new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
      const shore = new THREE.InstancedMesh(coast, material, 1);
      shore.name = 'bank';
      shore.setColorAt(0, color.setHex(P.stormCloud));
      root.add(shore);
    }
    for (const [k, list] of solids.entries()) {
      if (!list.length) continue;
      const g = k ? new THREE.CylinderGeometry(0.5, 0.5, 1, 12) : new THREE.BoxGeometry();
      g.setAttribute('spin', new THREE.InstancedBufferAttribute(Float32Array.from(list, (s) => s.spin), 1));
      const mesh = new THREE.InstancedMesh(g, material, list.length);
      list.forEach((s, i) => {
        mesh.setMatrixAt(i, s.matrix);
        mesh.setColorAt(i, color.setHex(s.paint));
      });
      root.add(mesh);
    }
    if (!anchors.length) return;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const attr = (name, data, n) => geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), n));
    attr('anchor', anchors, 3);
    attr('tint', tints, 3);
    attr('shape', shapes, 4);
    geo.instanceCount = anchors.length / 3;
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { clock, roadEnd: { value: REACH }, approach: { value: gate(edge) + 54 } }, vertexShader: quadVertex, fragmentShader: quadFragment,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true,
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    root.add(mesh);
    return geo.attributes.anchor;
  }
  return { part, quad, finish };
}
// A continuous far bank beneath the existing skyline arc. A flat shelf at the
// water's edge carries the port. Its ends descend into the sea.
function farBank(rand) {
  const points = [], indices = [], rows = 7;
  for (let i = 0; i <= 192; i++) {
    const a = 2.69 + 2.46 * i / 192, c = Math.cos(a), s = Math.sin(a);
    const end = THREE.MathUtils.smoothstep(Math.min(i, 192 - i), 0, 9);
    const radius = 2390 + 92 * Math.sin(a * 12) + 58 * Math.sin(a * 33) + 42 * rand();
    const ridge = 46 + 30 * Math.sin(a * 13) + 16 * Math.sin(a * 27) + 20 * rand();
    for (const [r, h] of [[radius - 32, -11], [radius, 1], [radius + 45, 7], [3040, 7],
      [3140, ridge * 0.5], [3330, ridge], [3650, -45]]) {
      const k = points.length / 3;
      points.push(c * r, SEA - 12 + (h + 12) * end, s * r);
      if (i && k % rows) indices.push(k - rows - 1, k - 1, k, k - rows - 1, k, k - rows);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}


function settlements({ part, quad }, height, rand) {
  // The far side of the bay is a row of quays at the distance of the skyline
  // impostors. Windows and street lamps sit on these, never on the open sea.
  for (let k = 0; k < 64; k++) {
    const across = k < 39;
    const a = across ? 2.86 + k * 0.055 + rand() * 0.032 : -0.48 + (k - 39) * 0.103;
    const r = across ? 2720 + rand() * 205 : 2180 + rand() * 380;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (x < -2480 && z > -1320 && z < 0) continue; // reserve the port road
    const y = across ? SEA + 7 : height(x, z) + 6;
    const count = 4 + Math.floor(rand() * 13), scale = 0.28 + rand() * 0.87;
    if (across || (height(x, z) > SEA && Math.abs(z) > 70)) {
      quad(x, y + 24, z, P.neonRed, 0.18, 175, 60, HALO);
      quad(x, y + 16, z, P.sodium, 0.08, 92, 26, HALO);
    }
    for (let j = 0; j < count; j++) {
      const u = x + (j % 8 - 3.5) * 28, v = z + (j < 8 ? -25 : 25) + rand() * 5;
      if (!across && (Math.abs(v) < 60 || height(u, v) < SEA + 1)) continue;
      const h = 6 + rand() ** 2 * scale * (across ? 52 : 22);
      const base = across ? y : height(u, v);
      part(u, base + h / 2 - 4, v, 20, h + 8, 20, P.deepNavy);
      for (let row = 4; row < h; row += 6) {
        const axis = Math.abs(u) > Math.abs(v);
        for (let col = -6; col <= 6; col += 6) {
          if (rand() < 0.39) continue;
          quad(u + (axis ? -Math.sign(u) * 10.5 : col), base + row,
            v + (axis ? col : -Math.sign(v) * 10.5), rand() < 0.27 ? P.coreCrimson : P.sodium, 0.29, 6, 5, LAMP);
        }
      }
      if (h > 28) quad(u, base + h + 1, v, P.neonRed, 1.15, 8, 8, LAMP);
      if (j < 8) {
        const road = across ? y : height(u, z);
        part(u, road, z, 0.45, 9, 0.45, P.graphite);
        quad(u, road + 4.6, z, P.sodium, 0.64, 7, 7, LAMP);
      }
    }
  }
  // Quayside lamps along the continuous shelf, with gaps at the slips.
  for (let j = 0; j < 375; j++) {
    if (j % 27 < 4) continue;
    const a = 2.86 + j * 0.0057;
    quad(2630 * Math.cos(a), SEA + 9, 2630 * Math.sin(a),
      j % 5 ? P.sodium : P.neonRed, 0.48, 8, 6, LAMP);
  }
  // Small anchored service barges. Hulls cross the waterline.
  for (let k = 0; k < 13; k++) {
    const a = 2.86 + 0.16 * k + rand() * 0.09, r = 1210 + rand() * 890;
    const x = r * Math.cos(a), z = r * Math.sin(a);
    if (height(x, z) >= SEA - 3) continue;
    part(x, SEA, z, 48, 6, 13, P.charcoal);
    part(x - 14, SEA + 6, z, 10, 7, 10, P.gunmetal);
    for (const s of [-1, 1]) {
      quad(x + s * 22, SEA + 3.5, z, s > 0 ? P.sodium : P.neonRed, 0.75, 4);
      for (let i = 0; i < 3; i++) quad(x - 17 + i * 3, SEA + 8, z + 5.2 * s, P.sodium, 0.48, 2);
    }
  }
  for (const [type, x, z] of OUTPOSTS) {
    const count = type === 'wreck' ? 2 : 8;
    for (let i = 0; i < count; i++) {
      const u = x + (i % 4 - 1.5) * 11, v = z + (i < 4 ? -11 : 11), y = height(u, v);
      part(u, y, v, 0.5, 11, 0.5, P.gunmetal);
      quad(u, y + 5.6, v, i % 4 ? P.sodium : P.neonRed, 1.25, 5, 5, LAMP);
    }
  }
}

function streams({ part, quad }, height, rand, edge) {
  // Only the +x bridge carries traffic out of town. Continue its two directions
  // beyond the lane graph on a distant causeway, without adding graph links.
  const y = HIGH + 0.6;
  part(REACH + 850, y - 1.25, 0, 1700, 2.5, 30, P.charcoal);
  for (let x = REACH + 25; x < REACH + 1700; x += 50) {
    const foot = height(x, 0) - 6;
    part(x, (foot + y - 2) / 2, 0, 4, y - 2 - foot, 5, P.charcoal);
  }
  // The outbound lane follows the raised quay behind the inbound road.
  part(-2680, SEA + 7, -680, 44, 1, 1060, P.smokedGlass);
  part(-2695, SEA + 24, -680, 14, 2, 1060, P.charcoal);
  for (let z = -1200; z < -150; z += 50) part(-2695, SEA + 15, z, 6, 17, 6, P.charcoal);
  for (const dir of [-1, 1]) {
    for (let i = 0; i < 39; i++) {
      const z = (i + rand() * 0.92) * 1060 / 39;
      quad(-2680 + dir * 15, SEA + (dir > 0 ? 10 : 27), z, dir > 0 ? P.coldWhite : P.neonRed,
        dir > 0 ? 0.34 : 1.8, 5, 12, FREIGHT, dir * (23 + i % 3));
    }
    for (let i = 0; i < 142; i++) {
      const x = (i + rand() * 0.72) * (REACH + 1700 - gate(edge) - 54) / 142, z = dir * (4.5 + 3.25 * (i % 3));
      for (const s of [-1, 1]) quad(gate(edge) + 54 + x, y + 1.1, z + s * 0.85, dir < 0 ? P.coldWhite : P.neonRed,
        dir < 0 ? 0.59 : 1.05, 3, 3, STREAM, dir * (26 + (i % 3) * 3));
    }
  }
}

function works({ part, quad }, height, rand) {
  for (const [x, z] of [[1120, -155], [1440, 245], [-2680, -118]]) {
    const y = x < 0 ? SEA + 10 : height(x, z) + 7;
    part(x, y - 12, z, 116, 24, 68, P.charcoal);
    part(x, y + 6, z, 66, 12, 25, P.charcoal);
    // Dark service bays under a projecting fascia, with a raised pipe rack.
    part(x, y + 12.5, z, 69, 1, 28, P.smokedGlass);
    for (let j = 0; j < 6; j++) {
      const u = x - 27.5 + j * 11;
      part(u, y + 5, z - 12.7, 8, 9, 0.6, P.deepNavy);
      part(u, y + 10, z - 13, 9, 0.7, 0.8, P.crimson);
      part(u, y + 14, z, 7, 2.4, 6, P.charcoal);
      quad(u, y + 10, z - 13.5, P.coreScarlet, 0.65, 5, 1);
      for (const s of [-1, 1]) part(u, y + 1.6, z + 33*s, 0.4, 3.2, 0.4, P.charcoal);
    }
    for (const s of [-1, 1]) {
      part(x, y + 3, z + 33*s, 104, 0.35, 0.35, P.deepNavy);
      part(x, y - 1, z + 34*s, 115, 1.2, 0.4, P.smokedGlass);
      part(x + 33*s, y + 8, z, 1, 3, 20, P.deepNavy);
      for (let k = -1; k <= 1; k++) quad(x + 33.6*s, y + 8, z + k*6, P.neonRed, 0.45, 3, 2);
    }
    for (let k = 0; k < 2; k++) part(x, y + 6 + k*2, z - 19, 90, 1, 1, P.smokedGlass);
    // Condensate tanks, service bands and access lamps.
    for (let i = 0; i < 4; i++) {
      const u = x - 39 + i * 23;
      part(u, y + 8, z + 20, 18, 16, 18, P.smokedGlass, true);
      part(u, y + 14, z + 20, 18.5, 1.3, 18.5, P.crimson, true);
      part(u, y + 16, z + 20, 15, 2, 15, P.charcoal, true);
      for (const s of [-1, 1]) {
        part(u, y + 2.5, z + s * 32, 0.5, 5, 0.5, P.deepNavy);
        quad(u, y + 5, z + s * 32, P.neonRed, 0.75, 4);
      }
    }
    if (x < 0) {
      quad(x, y + 13, z, P.neonRed, 0.5, 95, 38, HALO);
      for (let j = -2; j <= 2; j++) quad(x + 54, y + 6, z + 13 * j, P.neonRed, 1.6, 8, 9, LAMP);
    }
    const phase = rand() * TAU;
    for (const dx of [-44, 38]) {
      const u = x + dx, v = z - 19, h = (dx < 0 ? 74 : 55) * (x < 0 ? 1.7 : 1);
      part(u, y + h / 2, v, x < 0 ? 8 : 3.4, h, x < 0 ? 8 : 3.4, P.charcoal, true);
      for (let j = 1; j <= 4; j++) {
        part(u, y + h * j / 5, v, 5, 1.6, 5, P.crimson, true);
        quad(u + (x < 0 ? 4.5 : 0), y + h * j / 5, v + 2.6, P.neonRed, 0.68, x < 0 ? 8 : 3.5);
      }
      if (dx < 0) {
        part(u, y + h, v, 6, 4, 6, P.smokedGlass, true);
        for (let j = 0; j < 3; j++) {
          const a = TAU * j / 3;
          part(u + 3 * Math.cos(a), y + 32, v + 3 * Math.sin(a), 0.65, 64, 0.65, P.smokedGlass);
        }
        for (let j = 1; j < 5; j++) part(u, y + j * 14, v, 8, 0.85, 8, P.charcoal, true);
        quad(u, y + h + 1, v, P.neonOrange, 2.3, x < 0 ? 13 : 6, x < 0 ? 25 : 12, FLAME, phase);
        quad(u, y + h + 2, v, P.warmWindow, 2.6, 2.7, 6, FLAME, phase);
        quad(u, y + h + 5, v, P.coreScarlet, 0.34, 32);
      } else {
        part(u, y + h + 15, v, 1, 30, 1, P.smokedGlass);
        quad(u, y + h + 31, v, P.neonRed, 2.2, 6, 6, BEACON, phase);
        // Rotor on a horizontal axle, one turn in about 18 seconds.
        part(u + 4, y + h, v, 10, 5, 5, P.deepNavy);
        quad(u + 11, y + h, v, P.neonRed, 1.9, 6);
        quad(u - 1.4, y + h, v, P.neonRed, 1.6, 5);
        for (let j = 0; j < 3; j++) part(u + 10, y + h, v, 1.6, 36, 2.4, P.smokedGlass, false, j * Math.PI / 3, 0.35);
      }
    }
  }
}

function dust({ quad }, height, rand) {
  for (let k = 0; k < 76; k++) {
    const a = -0.37 + 2.23 * rand(), r = 970 + rand() * 1000;
    const x = r * Math.cos(a), z = r * Math.sin(a), y = height(x, z);
    if (Math.abs(z) < 60 || y < SEA + 1 || y > -9) continue;
    quad(x, y + 8, z, P.smogHaze, 0.38, 65 + rand() * 95, 12 + rand() * 18, DUST, rand() * TAU);
  }
  for (const [x, z, phase] of [[1000, 128, 0.16], [580, 970, 0.66]]) {
    quad(x, height(x, z) + 36, z, P.clothNavy, 0.68, 32, 39, DEVIL, phase);
  }
}

function beam({ part, quad }, edge) {
  const x = gate(edge) + CANOPY.z1 - 2, y = HIGH + 0.6 + CANOPY.under + 0.6;
  part(x, y + 2, 12, 1.4, 4, 1.4, P.gunmetal, true);
  part(x, y + 4, 12, 2, 2, 2, P.slate);
  quad(x + 1, y + 4, 12, P.coldWhite, 2, 3);
  // Additive volume only, aimed out along +x. No dynamic light on the road.
  quad(x + 1, y + 4, 12, P.coldWhite, 0.18, 10, 83, BEAM);
  quad(x + 1, y + 4, 12, P.coldWhite, 0.037, 9, 17, POOL);
}

// Haulers approach along the two central boulevards, follow the existing
// inbound lane and far turn, then leave on the outbound tangent. Vertical
// clearance keeps them above local loop traffic. No new routes in the city.
function arrivals({ quad }, root, kit, layout, seed) {
  const rand = rng(seed), vehicles = [], reach = 2600;
  for (const lane of airLoops(layout)) {
    if (lane.c !== 0) continue;
    const run = lane.to - lane.from, turn = Math.PI * AIR_LANES.turn;
    const length = 2 * (reach - lane.from) + turn;
    for (let i = 0; i < 6; i++) {
      const offset = (i + 0.22 + 0.14 * rand()) * length / 6;
      const lamp = quad(0, 0, 0, P.sodium, 1.1, 3.5);
      vehicles.push({ type: 'hauler', color: P.gunmetal, lane, lamp, run, turn, offset, length });
    }
  }
  if (!vehicles.length) return;
  const f = fleet(kit, ['hauler'], vehicles), p = new THREE.Vector3(), m = new THREE.Matrix4();
  root.add(...f.meshes);
  return (time, positions) => {
    for (const v of vehicles) {
      const { lane, lamp, length, offset, turn, run } = v;
      const s = (offset + time * 29) % length, leg = reach - lane.to;
      let u, w, heading;
      if (s < leg) {
        u = reach - s; w = -AIR_LANES.turn; heading = Math.PI;
      } else if (s > length - leg) {
        u = reach - (length - s); w = AIR_LANES.turn; heading = 0;
      } else {
        [u, w, heading] = loopAt(lane, run + turn + s - leg);
      }
      const alongX = lane.axis === 'x', y = lane.y + 11 + Math.max(0, u - lane.to) * 0.04;
      p.set(alongX ? u : w, y, alongX ? w : u);
      m.makeRotationY(alongX ? Math.PI / 2 + heading : -heading);
      m.setPosition(p);
      f.put(v, m, isNear(p, NEAR_AIR));
      positions.setXYZ(lamp, p.x, y + 2.1, p.z);
    }
    positions.addUpdateRange(0, vehicles.length * 3);
    positions.needsUpdate = true;
    f.flush();
  };
}

export function outskirts(kit, layout, edge, seed, onFrame, still) {
  const root = new THREE.Group(), clock = { value: 0 }, batch = batches(root, clock, edge), height = heights(edge);
  root.name = 'outskirts';
  // Moving anchors first, so a frame only uploads the haulers' positions.
  const fly = arrivals(batch, root, kit, layout, seed + 711);
  settlements(batch, height, rng(seed + 331));
  streams(batch, height, rng(seed + 453), edge);
  works(batch, height, rng(seed + 521));
  dust(batch, height, rng(seed + 818));
  beam(batch, edge);
  const positions = batch.finish(farBank(rng(seed + 833)));
  if (fly) fly(0, positions);
  if (!still) onFrame((dt, t) => {
    clock.value = t;
    if (fly) fly(t, positions);
  });
  return root;
}
