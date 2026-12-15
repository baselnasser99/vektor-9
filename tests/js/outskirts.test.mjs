import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Matrix4 } from 'three';
import { fixture, kitModel } from './harness.mjs';
import { cityLayout } from '../../web/src/city.js';
import { outskirts } from '../../web/src/outskirts.js';

const kit = { model: kitModel(assert.fail), vehicles: () => ({}) };
const young = fixture('sim-v8-seed11-edge.json.gz').find((s) => s.tick === 288);
const grown = fixture('sim-v4-seed7-t4032.json.gz');

for (const snap of [young, grown]) {
  test(`outskirts at tick ${snap.tick} stay finite and clear of the growth square`, () => {
    const layout = cityLayout(snap), edge = layout.hi;
    let animate;
    const root = outskirts(kit, layout, edge, snap.seed, (fn) => { animate = fn; }, false);
    const meshes = [];
    root.traverse((obj) => { if (obj.isMesh) meshes.push(obj); });
    assert.ok(meshes.length > 0 && meshes.length <= 6);
    const airLamps = meshes.find((m) => m.name.startsWith('vehicle:')).instanceMatrix.count;
    const outside = (x, z) => Math.max(Math.abs(x), Math.abs(z)) > edge;
    const box = new Box3(), matrix = new Matrix4();
    for (const mesh of meshes) {
      const g = mesh.geometry;
      if (g.isInstancedBufferGeometry) {
        const { anchor, shape } = g.attributes;
        assert.equal(g.instanceCount, anchor.count);
        for (let i = 0; i < anchor.count; i++) {
          // Hauler lamps are the only anchors allowed above the city.
          if (i < airLamps) {
            assert.ok(anchor.getY(i) > 100);
            continue;
          }
          assert.ok(outside(anchor.getX(i), anchor.getZ(i)), `anchor ${i}`);
        }
        assert.equal(shape.count, anchor.count);
        assert.ok(mesh.material.uniforms.approach.value > edge);
      } else if (mesh.name === 'bank') {
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) assert.ok(outside(p.getX(i), p.getZ(i)));
      } else if (!mesh.name.startsWith('vehicle:')) {
        g.computeBoundingBox();
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix);
          box.copy(g.boundingBox).applyMatrix4(matrix);
          assert.ok(box.max.x < -edge || box.min.x > edge || box.max.z < -edge || box.min.z > edge);
        }
      }
    }
    for (const t of [0, 12, 70, 165]) {
      animate(0.016, t);
      for (const mesh of meshes) {
        const g = mesh.geometry;
        for (const attr of [...Object.values(g.attributes), g.index, mesh.instanceMatrix, mesh.instanceColor]) {
          if (attr) assert.ok(attr.array.every(Number.isFinite));
        }
        if (mesh.name.startsWith('vehicle:')) {
          for (let i = 0; i < mesh.count; i++) assert.ok(mesh.instanceMatrix.array[i * 16 + 13] > 100);
        }
      }
    }
  });
}
