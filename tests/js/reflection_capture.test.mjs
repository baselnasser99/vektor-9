// The reflection capture at a point (stage.js captureAt, 047): the cube's six faces are rendered from the given
// position, not the origin, so a capture above the Relay Tower is not taken from inside its base.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { captureAt } from '../../web/src/stage.js';

test('the capture renders all six faces from the given position, outside an object at the origin', () => {
  const scene = new THREE.Scene(), base = new THREE.Box3(new THREE.Vector3(-6, 0, -6), new THREE.Vector3(6, 30, 6));
  const eyes = [], faces = [];
  let target = null;
  const renderer = {
    coordinateSystem: THREE.WebGLCoordinateSystem, xr: { enabled: false },
    getRenderTarget: () => target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget: (t, face) => { target = t; if (t) faces.push(face); },
    render: (s, camera) => { assert.equal(s, scene); eyes.push(camera.getWorldPosition(new THREE.Vector3())); },
  };
  let given = null;
  const out = {}, pmrem = { fromCubemap: (tex) => { given = tex; return out; } };

  assert.equal(captureAt(renderer, pmrem, scene, [0, 60, 0], 900), out);
  assert.deepEqual(faces, [0, 1, 2, 3, 4, 5]);
  assert.equal(eyes.length, 6);
  for (const eye of eyes) {
    assert.ok(eye.distanceTo(new THREE.Vector3(0, 60, 0)) < 1e-9, `face rendered from ${eye.toArray()}`);
    assert.ok(!base.containsPoint(eye), 'not inside the marked object at the origin');
  }
  assert.ok(given.isCubeTexture && given.isRenderTargetTexture, 'PMREM filters the rendered cube');
  assert.equal(target, null, 'the previous render target is restored');

  eyes.length = 0;
  captureAt(renderer, pmrem, scene, [0, 0, 0], 900);
  assert.ok(eyes.every((eye) => base.containsPoint(eye)), 'control: at the origin the capture sits inside it');
});

test('captureReflections always captures at its point: no switch, no capture at the origin', () => {
  const src = readFileSync('web/src/stage.js', 'utf8'), body = src.slice(src.indexOf('captureReflections('), src.indexOf('bench:'));
  assert.ok(!src.includes('reflpos'), 'the preview switch is gone');
  assert.match(body, /scene\.environment = captureAt\(renderer, pmrem, scene, at, far\)\.texture/);
  assert.ok(!body.includes('fromScene(scene,'), 'the origin capture is gone');
});
