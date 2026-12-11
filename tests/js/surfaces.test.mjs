// Concrete without a 4 m repeat (materials.js worldSurface). The shader's mapping, mirrored here in JS with its
// constants (SURF_TILES), shades lines on a worst-case texture: seeded noise, bilinear and wrapping, so any repeat in
// the mapping shows as a full one. Along a 200 m wall, today's per-box mapping (geometry.js REPEAT) repeats exactly at
// 4 m and the world-space mapping must not. Round a cylinder (smooth normals, as the plant's round parts have), no
// change between points 5 cm apart may exceed the largest on a flat wall: the blend of the two side projections
// leaves no step where the main axis changes (switching projection at 45 degrees does).
// shortcut: the mapping is mirrored from the GLSL by hand, not read back from the GPU; a browser check would replace it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REPEAT, rng } from '../../web/src/geometry.js';
import { SURF_TILES } from '../../web/src/materials.js';

const N = 512, rand = rng(28), noise = Float32Array.from({ length: N * N }, () => rand());
const at = (tex, i, j) => tex[(((j % N) + N) % N) * N + (((i % N) + N) % N)];
const box = (k) => Float32Array.from({ length: N * N }, (_, i) => { // a box blur 2k + 1 texels wide
  let s = 0;
  for (let j = -k; j <= k; j++) for (let q = -k; q <= k; q++) s += at(noise, (i % N) + q, Math.floor(i / N) + j);
  return s / (2 * k + 1) ** 2;
});
const blurred = box(4); // the macro's lod 3 (8 texels), and the soft canvas's scale for the cylinder
const sample = (tex, u, v) => { // bilinear, wrapping, uv in tiles
  const [x, y] = [(((u % 1) + 1) % 1) * N - 0.5, (((v % 1) + 1) % 1) * N - 0.5];
  const [x0, y0] = [Math.floor(x), Math.floor(y)], [fx, fy] = [x - x0, y - y0];
  return (at(tex, x0, y0) * (1 - fx) + at(tex, x0 + 1, y0) * fx) * (1 - fy) + (at(tex, x0, y0 + 1) * (1 - fx) + at(tex, x0 + 1, y0 + 1) * fx) * fy;
};
const smoothstep = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
// sShade: plane coordinates p (metres) to the surface's shade.
const shade = (tex, [p, q]) => {
  const { fine, mirror, macro } = SURF_TILES;
  const f = 0.5 * (sample(tex, p / fine, q / fine) + sample(tex, -p / mirror + 0.5, q / mirror + 0.5));
  const [rp, rq] = [0.8 * p + 0.6 * q, -0.6 * p + 0.8 * q]; // mat2(0.8, -0.6, 0.6, 0.8) * p, column-major as in GLSL
  const m = sample(blurred, rp / macro + 0.31, rq / macro + 0.31) / 0.5;
  return f * Math.min(Math.max(1 + (m - 1) * 2.5, 0.6), 1.4);
};
// A wall pixel at (x, y, z) with normal (nx, 0, nz): the two side projections, blended as the shader does.
const wall = (tex, [x, y, z], [nx, nz], blend = true) => {
  const share = Math.abs(nx) / (Math.abs(nx) + Math.abs(nz));
  const w = blend ? smoothstep(...SURF_TILES.blend, share) : share >= 0.5 ? 1 : 0;
  return (1 - w) * shade(tex, [x, y]) + w * shade(tex, [z, y]);
};

function correlation(f, lag, length = 200, step = 0.05) {
  const a = [], b = [];
  for (let x = 0; x + lag <= length; x += step) { a.push(f(x)); b.push(f(x + lag)); }
  const mean = (s) => s.reduce((t, v) => t + v, 0) / s.length, [ma, mb] = [mean(a), mean(b)];
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { ab += (a[i] - ma) * (b[i] - mb); aa += (a[i] - ma) ** 2; bb += (b[i] - mb) ** 2; }
  return ab / Math.sqrt(aa * bb);
}

test('today the concrete repeats every 4 m along a wall', () => {
  const today = (x) => sample(noise, x / REPEAT, 10 / REPEAT);
  assert.ok(correlation(today, REPEAT) > 0.99, `${correlation(today, REPEAT)}`);
});

test('world-space concrete has no peak at 4 m, nor any lag from 1 to 40 m above 0.5', () => {
  const now = (x) => wall(noise, [x, 10, 0], [0, 1]); // a wall facing z
  const lags = [...Array.from({ length: 79 }, (_, i) => 1 + i / 2), SURF_TILES.fine, SURF_TILES.mirror];
  const [worst, r] = lags.map((lag) => [lag, correlation(now, lag)]).sort((p, q) => q[1] - p[1])[0];
  console.log(`surfaces: 4 m ${correlation(now, 4).toFixed(3)}, strongest ${r.toFixed(3)} at ${worst} m`);
  assert.ok(Math.abs(correlation(now, 4)) < 0.15, `4 m: ${correlation(now, 4).toFixed(3)}`);
  assert.ok(r < 0.5, `${worst} m: ${r.toFixed(3)}`);
});

test('round a cylinder no 5 cm step is larger than any on a flat wall', () => {
  const along = (f, length) => { // the largest change between points 5 cm apart
    let worst = 0;
    for (let d = 0; d + 0.05 <= length; d += 0.05) worst = Math.max(worst, Math.abs(f(d + 0.05) - f(d)));
    return worst;
  };
  const flat = along((d) => wall(blurred, [d, 10, 0], [0, 1]), 200);
  const round = (blend) => Math.max(...[4, 6, 9].map((radius) => along((d) => {
    const a = d / radius; // the plant's round parts are lathe and cylinder geometry: smooth normals, radial
    return wall(blurred, [radius * Math.cos(a), 10, radius * Math.sin(a)], [Math.cos(a), Math.sin(a)], blend);
  }, 2 * Math.PI * radius)));
  console.log(`surfaces: 5 cm step round a cylinder ${round(true).toFixed(4)} blended, ${round(false).toFixed(4)} switched; flat wall ${flat.toFixed(4)}`);
  assert.ok(round(true) <= flat, `blended ${round(true).toFixed(4)} against ${flat.toFixed(4)}`);
  assert.ok(round(false) > flat, 'the check would not see a switch'); // the check can tell
});
