import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openingCamera } from '../../web/src/opening.js';

test('a young city leaves room for the Relay above the boulevard', () => {
  assert.deepEqual(openingCamera([0, 35, 154, 189], 437, 1000, 625), {
    camera: [465, 191.5, 0], target: [0, 118, 0],
  });
});

test('a grown city uses the larger half extent along either axis', () => {
  for (const bounds of [[0, 0, 425, 380], [0, 0, 380, 425]]) {
    const { camera, target } = openingCamera(bounds, 437, 1000, 625);
    assert.ok(Math.abs(camera[0] - 578) < 1e-9);
    assert.ok(Math.abs(camera[1] - 202.8) < 1e-9);
    assert.equal(camera[2], 0);
    assert.deepEqual(target, [0, 118, 0]);
  }
});

test('portrait pulls back along the boulevard without moving the target', () => {
  const { camera, target } = openingCamera([0, 0, 154, 189], 437, 430, 800);
  assert.ok(Math.abs(camera[0] - 534.75) < 1e-9);
  assert.ok(Math.abs(camera[1] - 198.475) < 1e-9);
  assert.equal(camera[2], 0);
  assert.deepEqual(target, [0, 118, 0]);
});

test('an empty extent uses the map bounds', () => {
  assert.deepEqual(openingCamera(null, 437, 1000, 625), openingCamera([0, 0, 437, 437], 437, 1000, 625));
});
