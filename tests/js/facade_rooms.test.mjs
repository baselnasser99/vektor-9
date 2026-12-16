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

test('one shared shader, only apartments opt in by default', () => {
  for (const style of Object.keys(STYLES)) {
    const { uniforms, fragmentShader } = compile(style);
    assert.equal(fragmentShader, source);
    assert.equal(uniforms.fDetail.value, style === 'residential' ? 2 : 0);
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

test('luxury preview uses the shared shader and only lights furnished panes', async (t) => {
  const location = globalThis.location;
  t.after(() => { if (location === undefined) delete globalThis.location; else globalThis.location = location; });
  for (const [key, value] of [['0', 0], ['a', 1], ['b', 2], ['unknown', 0]]) {
    globalThis.location = { search: '?lux=' + key };
    const mod = await import('../../web/src/facade.js?preview=' + key);
    for (const style of Object.keys(STYLES)) {
      const shader = { uniforms: {}, vertexShader: '#include <common>', fragmentShader: '#include <common>' };
      mod.facadeMaterial(style, { lit: false }).onBeforeCompile(shader);
      assert.equal(shader.fragmentShader, source);
      assert.equal(shader.uniforms.fLuxury.value, value);
      assert.equal(shader.uniforms.fDetail.value, style === 'residential' ? 2 : style === 'luxury' && value ? 1 : 0);
      assert.equal(shader.uniforms.fLight.value.y, 0);
    }
  }
  assert.match(source, /if \(level > 0\.0\) \{[^{}]*eligible && fDetail == 1\.0[^}]*fHome\(/);
});
