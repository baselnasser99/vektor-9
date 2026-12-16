import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STYLES, facadeDetail, facadeMaterial, facadeVariant, lightingIdentity, LOOK_STEP, VARIANT_STEP } from '../../web/src/facade.js';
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
  assert.match(source, /if \(level > 0\.0\) \{[^}]*eligible && fDetail == 1\.0 && h\.x >= 0\.75 && panePixel < 0\.14/);
  assert.match(source, /if \(eligible && fDetail == 2\.0 && m.y < bandHeight\)/);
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
  const band = source.split('if (eligible && fDetail == 2.0 && m.y < bandHeight) {')[1].split('}')[0];
  assert.doesNotMatch(band, /vFU|\.x\b|\bpx\b|column|joint/);
  assert.match(band, /min\(m.y, bandHeight - m.y\)/);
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
  assert.match(source, /fDetail > 0\.0 && floor\(tag \/ 8\.0\) == fDetail/);
  assert.match(source, /mod\(gId, 32768\.0\) \+ mod\(tag, 8\.0\) \* 65536\.0/);
  for (const family of ['office', 'mega', 'apartment', 'luxury', 'industrial', 'old', 'hq', false]) {
    const seen = new Set();
    for (let col = 0; col < 256; col++) for (const keep of [false, true]) {
      const t = { s: col, f: 24, k: 'house' };
      const look = lightingIdentity(t, family, col, 1, 11, keep && col % 2 === 0);
      const code = facadeVariant(col, 1, 11, family, keep);
      const id = Math.fround(1 + col + LOOK_STEP * (look + facadeDetail(family, keep)) + VARIANT_STEP * code);
      const variant = Math.floor(id / VARIANT_STEP), rest = id % VARIANT_STEP;
      const tag = Math.floor(rest / LOOK_STEP);
      assert.equal(variant, code);
      assert.equal(rest % LOOK_STEP + (tag % 8) * 65536, 1 + col + look * 65536);
      assert.equal(Math.floor(tag / 8) === 1, !keep && ['office', 'mega'].includes(family));
      assert.equal(Math.floor(tag / 8) === 2, !keep && family === 'apartment');
      if (!keep) seen.add(variant);
    }
    if (['office', 'mega', 'apartment', 'luxury'].includes(family)) assert.equal(seen.size, 16);
  }
});

test('a face on office pane at 64 m keeps furniture and bands stop at the sill', () => {
  const focal = 688 / (2 * Math.tan(Math.PI / 9));
  const [, start, end] = source.match(/smoothstep\(([\d.]+), ([\d.]+), pixel\)/).map(Number);
  for (const v of [{}, ...STYLES.office.variants]) {
    const { bay, floor, win } = { ...STYLES.office, ...v };
    const pixel = 64 / (focal * Math.min(bay * win[0], floor * win[1]));
    const t = Math.max(0, Math.min(1, (pixel - start) / (end - start)));
    assert.ok(1 - t * t * (3 - 2 * t) > 0.75);
  }
  assert.ok(end <= 1 / 7);
  assert.match(source, /max\(slabHeight, min\(0.21 \* fl, o0.y\)\)/);
});
