import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STYLES, facadeMaterial, facadeVariant, lightingIdentity, LOOK_STEP, VARIANT_STEP } from '../../web/src/facade.js';
import { prism } from '../../web/src/geometry.js';

function compile(style, lit = true) {
  const shader = { uniforms: {}, vertexShader: '#include <common>', fragmentShader: '#include <common>' };
  const material = facadeMaterial(style, { lit });
  material.onBeforeCompile(shader);
  assert.equal(material.customProgramCacheKey(), 'facade');
  return shader;
}

const source = compile('office').fragmentShader;

test('one shared shader, only office and residential materials opt in', () => {
  for (const style of Object.keys(STYLES)) {
    const { uniforms, fragmentShader } = compile(style);
    assert.equal(fragmentShader, source);
    assert.equal(uniforms.fDetail.value, ({ office: 1, residential: 2 })[style] ?? 0);
    assert.equal(compile(style, false).uniforms.fLight.value.y, 0);
  }
  assert.match(source, /if \(level > 0\.0\) \{[^}]*eligible && fDetail == 1\.0 && h\.x >= 0\.75 && px < 0\.04/);
  assert.match(source, /if \(eligible && fDetail == 2\.0 && slab\)/);
});

// Mirror fRand(k, 9u) using unsigned 32 bit arithmetic.
function hash(x, y, z) {
  const v = [x + 9, y + 63, z + 117].map(a => (Math.imul(a, 1664525) + 1013904223) >>> 0);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < 3; i++) v[i] = (v[i] + Math.imul(v[(i + 1) % 3], v[(i + 2) % 3])) >>> 0;
    if (!pass) for (let i = 0; i < 3; i++) v[i] ^= v[i] >>> 16;
  }
  return v.map(a => (a >>> 8) / 16777216);
}

test('the stable pane hash selects three sparse layouts independently of time', () => {
  assert.match(source, /vec3 h = fRand\(k, 9u\);/);
  const body = source.slice(source.indexOf('float fFurniture'), source.indexOf('// The fake room'));
  assert.doesNotMatch(body, /fTime|fPop|fRand/);
  assert.match(body, /h\.z < 0\.5/);
  assert.match(body, /h\.y - 0\.5/);
  const cuts = [...body.matchAll(/layoutPick < (\d+)\.0 \/ 12\.0/g)].map(m => Number(m[1]) / 12);
  assert.deepEqual(cuts, [1 / 12, 2 / 12]);
  const counts = [0, 0, 0, 0];
  for (let i = 0; i < 12000; i++) {
    const room = [i % 16, Math.floor(i / 16), -71];
    const [x] = hash(...room);
    assert.equal(hash(...room)[0], x);
    counts[x < 0.75 ? 3 : cuts.filter(c => x - 0.75 >= c).length]++;
  }
  for (const n of counts.slice(0, 3)) assert.ok(n > 850 && n < 1150);
  assert.ok(Math.abs(counts[3] / 12000 - 0.75) < 0.02);
});

test('the slab profile is independent of horizontal UV at rounded and round wall joins', () => {
  const band = source.split('if (eligible && fDetail == 2.0 && slab) {')[1].split('}')[0];
  assert.doesNotMatch(band, /vFU|\.x\b|\bpx\b|column|joint/);
  assert.match(band, /min\(m.y, slabHeight - m.y\)/);
  for (const radius of [2, 5]) {
    const { position, normal, uv } = prism(10, 14, 10, radius).attributes;
    const end = Array.from({ length: position.count }, (_, i) => i).find(i => normal.getY(i) !== 0) - 2;
    assert.ok(uv.getX(end) > uv.getX(0));
    for (const i of [0, 1]) for (const a of [position, normal]) {
      for (const axis of ['getX', 'getY', 'getZ']) assert.equal(a[axis](i), a[axis](end + i));
    }
  }
});

test('merged lot ids preserve the original grid, tone, lighting hash and scope', () => {
  assert.match(source, /variant > 0\.0 && \(fDetail == 1\.0 \|\| mod\(tag, 16\.0\) < 8\.0\)/);
  for (const family of ['office', 'mega', 'apartment', 'luxury', 'industrial', 'old']) {
    const seen = new Set();
    for (let col = 0; col < 256; col++) for (const keep of [false, true]) {
      const t = { s: col, f: 24, k: 'house' };
      const look = lightingIdentity(t, family, col, 1, 11);
      const code = facadeVariant(col, 1, 11, family, keep);
      const id = Math.fround(1 + col + LOOK_STEP * look + VARIANT_STEP * code);
      const variant = Math.floor(id / VARIANT_STEP), rest = id % VARIANT_STEP;
      const tag = Math.floor(rest / LOOK_STEP);
      const actual = tag >= 16 ? 0 : variant;
      const expected = keep || ['old', 'industrial'].includes(family) ? 0 : facadeVariant(col, 1, 11, 'luxury');
      assert.equal(actual, expected);
      assert.equal(rest % LOOK_STEP, 1 + col);
      assert.equal(tag % 8, look % 8);
      const rooms = variant > 0 && ['office', 'mega'].includes(family);
      const bands = variant > 0 && tag % 16 < 8 && ['apartment', 'mega'].includes(family);
      assert.equal(rooms, !keep && ['office', 'mega'].includes(family));
      assert.equal(bands, !keep && family === 'apartment');
      if (!keep) seen.add(actual);
    }
    if (!['old', 'industrial'].includes(family)) assert.equal(seen.size, 16);
  }
});
