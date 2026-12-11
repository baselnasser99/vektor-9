// Lit windows follow population (facade.js popTexture, fPopAt): each block's residents scale the share of lit rooms
// within FACADE.pop; a snapshot without population lights as before; a blackout stays dark; reduced motion holds every
// room still. Shaders are checked as text (Node has no WebGL).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FACADE, facadeClock, facadeMaterial, facadeTime, popTexture } from '../../web/src/facade.js';
import { cityLayout } from '../../web/src/city.js';
import { fixture } from './harness.mjs';

function shader(m) {
  const s = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  m.onBeforeCompile(s, {});
  return s;
}
const snap = fixture('sim-v4-seed7-t4032.json.gz');
const factor = (v) => FACADE.pop[0] + (FACADE.pop[1] - FACADE.pop[0]) * (v / 255);

test('no population: popTexture gives nothing and every facade keeps factor 1 and one swapping room in ten', () => {
  const bare = { ...snap, tiles: snap.tiles.map(({ p, ...t }) => t) };
  assert.equal(popTexture(bare, cityLayout(bare)), null);
  const s = shader(facadeMaterial('residential'));
  assert.equal(s.uniforms.fPopMap.value.x, 0, 'the population map is on by default');
  assert.match(s.fragmentShader, /fPopMap\.x < 0\.5 \? 1\.0 :/, 'factor 1 with the map off');
  assert.match(s.fragmentShader, /fPopMap\.x > 0\.5 \? 0\.25 : 0\.1/, 'one room in ten swaps with the map off');
  assert.match(s.fragmentShader, /fRoom\(k, kind, fLight\.x \* lookLight\.x \* fPopAt\(vFPos\)/, 'the lit chance');
  assert.match(s.fragmentShader, /avg = fLight\.x \* fPopAt\(vFPos\) \*/, 'the far average');
});

test('a packed tile lights more rooms than a thin one; the factor stays within FACADE.pop', () => {
  const layout = cityLayout(snap), { tex, map } = popTexture(snap, layout), R = tex.image.width, d = tex.image.data;
  assert.equal(map.x, 1);
  const at = (i) => { // the texel over tile i's centre
    const x = layout.pos(i % layout.n), z = layout.pos(Math.floor(i / layout.n));
    return d[(Math.floor((z - map.z) * map.w * R) * R + Math.floor((x - map.y) * map.w * R)) * 4];
  };
  const built = snap.tiles.map((t, i) => [t.p ?? 0, i]).filter(([p]) => p > 0).sort((a, b) => a[0] - b[0]);
  const [thin, packed] = [built[0][1], built.at(-1)[1]];
  assert.ok(factor(at(packed)) > factor(at(thin)), `packed ${factor(at(packed))} thin ${factor(at(thin))}`);
  for (let k = 0; k < R * R; k++) {
    const f = factor(d[k * 4]);
    assert.ok(f >= FACADE.pop[0] - 1e-9 && f <= FACADE.pop[1] + 1e-9, `factor ${f}`);
  }
  assert.ok(FACADE.pop[0] >= 0.5 && FACADE.pop[1] <= 1.4 && FACADE.pop[0] < 1 && FACADE.pop[1] > 1, `range ${FACADE.pop}`);
});

test('blackout: a dark tile has no lit rooms whatever its population', () => {
  const s = shader(facadeMaterial('residential', { lit: false }));
  assert.equal(s.uniforms.fLight.value.y, 0, 'a dark tile\'s light');
  assert.match(s.fragmentShader, /float level = fRoom\([^;]*\) \* fLight\.y \* lookLight\.y;/, 'rooms scaled by the tile\'s light');
  assert.match(s.fragmentShader, /glow = mix\(glow, tone \* min\(avg \* lookLight\.x, 1\.0\) \* fLight\.y/, 'the far average scaled by it');
});

test('reduced motion: no room changes state over time', () => {
  // The stage never calls onFrame with reduced motion (stage.js), and the swaps read only fTime.
  const start = facadeTime.value;
  facadeClock(21, () => {});
  assert.equal(facadeTime.value, start);
  const f = shader(facadeMaterial('residential')).fragmentShader;
  assert.match(f, /float slot = fTime \/ 97\.0 \+ h\.y \* 50\.0, swap = smoothstep\(0\.0, 0\.03, fract\(slot\)\);/, 'a 97 s cycle, a 3 s fade');
});
