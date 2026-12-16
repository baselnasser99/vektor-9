import { readFileSync } from 'node:fs';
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

test('one shared shader, only apartment and luxury materials opt in', () => {
  for (const style of Object.keys(STYLES)) {
    const { uniforms, fragmentShader } = compile(style);
    assert.equal(fragmentShader, source);
    assert.equal(uniforms.fDetail.value, style === 'residential' ? 2 : style === 'luxury' ? 1 : 0);
    assert.equal(compile(style, false).uniforms.fLight.value.y, 0);
  }
  assert.match(source, /if \(eligible && m.y < bandHeight\)/);
});

test('the slab profile is independent of horizontal UV at rounded and round wall joins', () => {
  const band = source.split('if (eligible && m.y < bandHeight) {')[1].split('}')[0];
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
      assert.equal(Math.floor(tag / 8), keep ? 0 : family === 'apartment' ? 2 : family === 'luxury' ? 1 : 0, String(family));
      if (!keep) seen.add(variant);
    }
    if (['office', 'mega', 'apartment', 'luxury'].includes(family)) assert.equal(seen.size, 16);
  }
});

test('apartment and luxury grids stop at the sill or retain the deeper existing slab', () => {
  for (const home of [STYLES.residential, STYLES.luxury]) for (const variant of [{}, ...home.variants]) {
    const { floor, win, slab, band } = { ...home, ...variant };
    const sill = win[2] * floor;
    for (const depth of [slab, Math.max(slab, (band?.[1] ?? 0) * floor)]) {
      const height = Math.max(depth, Math.min(0.21 * floor, sill));
      assert.ok(height >= depth);
      assert.ok(height <= sill || height === depth);
    }
  }
  assert.match(source, /max\(slabHeight, min\(0.21 \* fl, o0.y\)\)/);
});

test('luxury furnishings have no preview switch and only affect lit luxury panes', () => {
  const module = readFileSync(new URL('../../web/src/facade.js', import.meta.url), 'utf8');
  assert.doesNotMatch(module, /URLSearchParams|location\.search|fLuxury|['"]lux['"]/);
  assert.match(source, /if \(level > 0\.0\) \{[^{}]*eligible && fDetail == 1\.0[^}]*fHome\(/);
});

test('40 percent of luxury rooms get a mirrored, offset home layout with a lamp', () => {
  const home = source.split('float fHome(')[1].split('void facade(')[0];
  assert.match(home, /vec3 r = fRand\(k, 37u\)/);
  assert.match(home, /if \(r\.x >= 0\.40 \|\| px >= 0\.085\) return 0\.0/);
  assert.match(home, /r\.y < 0\.5 \? p\.x : 1\.0 - p\.x/);
  assert.match(home, /0\.14 \* \(fract\(2\.0 \* r\.y\) - 0\.5\)/);
  const [sofa, bed, shelf] = home.split('if (r.z < 0.3333) {')[1].split(/} else(?: if \(r\.z < 0\.6667\))? {/);
  assert.match(sofa, /body = u < 0\.30 .*u < 0\.24 && y < 0\.36/);
  assert.match(bed, /x < 0\.16 \? 0\.44 : x < 0\.33 \? 0\.30 : 0\.23/);
  assert.match(bed, /abs\(x - 0\.81\) < 0\.10 && y < 0\.28/);
  assert.match(shelf, /body = u < 0\.22 && y < 0\.72 .*[\s\S]*abs\(y - 0\.46\) < 0\.025/);
  assert.match(shelf, /}\s*\/\/[^\n]*\n  float h = r\.z >= 0\.3333 && r\.z < 0\.6667 \? 0\.55 : 0\.70/);
  assert.match(home, /body = body \|\| \(y < h && .*y > h - 0\.15/);
  assert.match(home, /1\.0 - smoothstep\(0\.025, 0\.085, px\)/);
});
