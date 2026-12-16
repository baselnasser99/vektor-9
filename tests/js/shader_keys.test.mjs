// Shader constants are uniforms (materials.js worldSurface and paved, eye.js holo): materials of one shader with
// different constants share a program cache key, so three compiles them once, and that is only sound if the shader
// text they generate is the same too; the constants differ only in their uniforms.
// Run: node --import ./tests/js/three-loader.mjs --test "tests/js/*.test.mjs"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { paved, worldSurface } from '../../web/src/materials.js';
import { holo } from '../../web/src/eye.js';

// What three hands onBeforeCompile for a material of this kind, after the material's own changes.
function compiled(m, lib) {
  const shader = { vertexShader: THREE.ShaderLib[lib].vertexShader, fragmentShader: THREE.ShaderLib[lib].fragmentShader, uniforms: {} };
  m.onBeforeCompile(shader, null);
  return shader;
}
function sameProgram(a, b, lib) {
  assert.equal(a.customProgramCacheKey(), b.customProgramCacheKey(), 'one cache key');
  const [sa, sb] = [compiled(a, lib), compiled(b, lib)];
  assert.equal(sa.vertexShader, sb.vertexShader, 'same vertex shader');
  assert.equal(sa.fragmentShader, sb.fragmentShader, 'same fragment shader');
  return [sa.uniforms, sb.uniforms];
}
const standard = () => new THREE.MeshStandardMaterial({ map: new THREE.Texture() });

test('worldSurface: the city concrete and the desert ground (scale 5, land) share a program', () => {
  const [u, v] = sameProgram(worldSurface(standard()), worldSurface(standard(), false, { scale: 5, land: true }), 'standard');
  assert.deepEqual(u.sTile.value.toArray(), [14, 22.6, 90]);
  assert.deepEqual(v.sTile.value.toArray(), [70, 113, 450]);
  assert.deepEqual([u.sBlot.value, u.sLand.value, v.sBlot.value, v.sLand.value], [40, 0, 200, 1]);
});

test('paved: tiles and joints of any size share a program', () => {
  const set = { normalMap: new THREE.Texture(), roughnessMap: new THREE.Texture() };
  const [u, v] = sameProgram(paved(worldSurface(standard()), set, 4.8), paved(worldSurface(standard()), set, 3, 1), 'standard');
  assert.deepEqual([u.pTile.value, u.pJoint.value, v.pTile.value, v.pJoint.value], [4.8, 0, 3, 1]);
  sameProgram(paved(worldSurface(standard()), null, 0, 1), paved(worldSurface(standard()), null, 0, 2.5), 'standard');
});

test('holo: plain, flickering and clipped share a program', () => {
  const u = { time: { value: 0 }, glitch: { value: 0 }, noise: { value: 0 }, eye: { value: new THREE.Matrix4() }, open: { value: 1 } };
  const [a, b] = sameProgram(holo(0xff0000, 0.5, u, { flicker: true }), holo(0x00ff00, 0.2, u, { clip: true }), 'basic');
  assert.deepEqual([a.uFlicker.value, a.uClip.value, b.uFlicker.value, b.uClip.value], [1, 0, 0, 1]);
  sameProgram(holo(0xff0000, 0.5, u), holo(0xff0000, 0.5, u, { flicker: true, clip: true }), 'basic');
});
