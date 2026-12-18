import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, MeshBasicMaterial } from 'three';
import { buildingDoors, taxiDoors } from '../../web/src/doors.js';

function transform(mesh, index) {
  const matrix = new Matrix4();
  mesh.getMatrixAt(index, matrix);
  return matrix.elements;
}

test('only a stopped taxi opens its kerb door, then closes between transfers', () => {
  const root = new Group();
  const draw = taxiDoors(root, { vehicles: () => new MeshBasicMaterial() });
  const [mesh] = root.children;
  const ride = { L: { axis: 'z', dir: 1 }, arrived: 1, drop: true };
  const cars = [{ ride, v: 1, at: { x: 0, y: 0.65, z: 0 }, tint: 0xffffff }];
  draw(cars, 1.1);
  assert.equal(mesh.visible, false);
  cars[0].v = 0;
  draw(cars, 1.4);
  const body = transform(mesh, 2);
  assert.ok(body[12] < -1.3);
  assert.ok(Math.abs(Math.atan2(body[8], body[10]) * 180 / Math.PI - 68) < 0.01);
  ride.drop = false;
  draw(cars, 2);
  assert.ok(mesh.visible);
  draw(cars, 2.8);
  assert.equal(mesh.visible, false);
  ride.ready = true;
  draw(cars, 3.2);
  assert.ok(mesh.visible);
  ride.done = true;
  draw(cars, 3.3);
  assert.ok(mesh.visible);
  draw(cars, 3.8);
  assert.equal(mesh.visible, false);
});

test('glass slides along the chosen facade, a swinging leaf projects out, both clear', () => {
  const root = new Group();
  const doors = buildingDoors(root);
  const [frames, glass] = root.children;
  const shop = { threshold: [5, 8], yaw: Math.PI / 2, slide: true };
  doors.use(shop, 0);
  doors.use(shop, 0.1);
  doors.draw(0.4, 0.4);
  assert.equal(glass.count, 2);
  const a = transform(glass, 0), b = transform(glass, 1);
  assert.ok(a[12] > 5 && a[12] < 5.2 && a[12] === b[12]);
  assert.ok(a[14] > 9 && b[14] < 7);
  doors.use({ threshold: [0, 0], yaw: 0 }, 1, true);
  doors.draw(1.2, 0.8);
  assert.equal(glass.visible, false);
  assert.ok(transform(frames, frames.count - 1)[14] > 0.7);
  doors.draw(3, 0.6);
  assert.equal(frames.visible, false);
});
