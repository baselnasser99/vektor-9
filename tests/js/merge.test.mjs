// The merge's self-check (web/src/merge.js): a part scaled flat on an axis bakes to zero normals, NaN in the shader,
// which bloom spreads into screen-sized black blocks; the merge flags it, and passes sound parts in silence.
// Run: node --import ./tests/js/three-loader.mjs --test "tests/js/*.test.mjs"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { mergeByMaterial } from '../../web/src/merge.js';

function failedChecks(scale) {
  const root = new THREE.Group(), part = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
  part.scale.set(...scale);
  root.add(part);
  const failed = [], assertion = console.assert;
  console.assert = (ok, ...msg) => ok || failed.push(msg.join(' '));
  try {
    mergeByMaterial(root);
  } finally {
    console.assert = assertion;
  }
  return failed;
}

test('a part scaled flat is flagged', () => assert.match(failedChecks([1, 0, 1]).join(), /scaled flat/));
test('sound parts pass, mirrored ones too', () => {
  assert.deepEqual(failedChecks([2, 0.01, 3]), []);
  assert.deepEqual(failedChecks([-1, 1, 1]), []);
});

// Repeated parts in a detail group (balconies): instanced in that group, every matrix kept, the rest baked as before.
test('parts repeated in a detail group are instanced there, the rest baked unchanged', () => {
  let parts;
  const tree = (withRepeats) => {
    parts = [];
    const root = new THREE.Group(), lot = new THREE.Group(), detail = new THREE.Group(), loose = new THREE.Group();
    lot.userData.rigid = true;
    detail.userData.lod = 'a';
    loose.userData.lod = 'a'; // not rigid: warped, so baked
    root.add(lot.add(detail), loose);
    const slab = new THREE.BoxGeometry(2.6, 0.18, 1.1), other = new THREE.BoxGeometry(1, 2, 3), mat = new THREE.MeshStandardMaterial();
    const add = (g, geo, k) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(k * 3, k * 2.5, -k);
      g.add(m);
      return m;
    };
    for (let k = 0; k < 70; k++) {
      if (withRepeats) parts.push(add(detail, slab, k));
      if (k % 10 === 0) add(detail, other, k);
    }
    for (let k = 0; k < 60; k++) add(loose, slab, k);
    return root;
  };
  const warp = (x, z, out) => { out[0] = 0.01 * z; out[1] = 0; return out; };
  const [group] = mergeByMaterial(tree(true), warp).userData.lods, slabs = parts;
  const inst = group.children.filter((m) => m.isInstancedMesh), baked = group.children.filter((m) => !m.isInstancedMesh);
  assert.equal(inst.length, 1);
  assert.equal(inst[0].count, 70, 'one instance per part replaced');
  const at = new THREE.Matrix4();
  for (const k of [0, 33, 69]) assert.deepEqual((inst[0].getMatrixAt(k, at), at).elements, slabs[k].matrixWorld.elements);
  // Without the repeated slabs the baked buffers are the same, to the bit.
  const [plain] = mergeByMaterial(tree(false), warp).userData.lods;
  assert.equal(baked.length, 1);
  for (const name of ['position', 'normal', 'uv']) assert.deepEqual(baked[0].geometry.attributes[name].array, plain.children[0].geometry.attributes[name].array, name);
});

// Merged normals are normalized bytes, padded to four a vertex, each component within 1/254 of the exact normal.
test('baked normals are normalized Int8, four a vertex, within rounding of the exact normals', () => {
  const root = new THREE.Group(), part = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial());
  part.rotation.set(0.3, 1.1, -0.4);
  part.scale.set(2, 0.5, 1);
  root.add(part);
  const nor = mergeByMaterial(root).children[0].geometry.attributes.normal;
  assert.ok(nor.array instanceof Int8Array && nor.normalized && nor.itemSize === 4);
  root.updateMatrixWorld(true);
  const q = new THREE.Matrix3().getNormalMatrix(part.matrixWorld), n = new THREE.Vector3(), src = part.geometry.attributes.normal;
  for (let v = 0; v < src.count; v++) {
    n.fromBufferAttribute(src, v).applyMatrix3(q).normalize();
    for (const [k, c] of ['x', 'y', 'z'].entries()) assert.ok(Math.abs(nor.getComponent(v, k) - n[c]) <= 1 / 254 + 1e-6, `vertex ${v} ${c}`);
    assert.equal(nor.array[v * 4 + 3], 0);
  }
});

// Facades keep Float32 normals, the bits main baked (Vector3.applyMatrix3 then normalize): facade.js floors a dot of the
// normal with the world position into each wall's id, so a byte's error would relight walls. Other buckets go Int8.
test('facade buckets keep exact Float32 normals; every other bucket is Int8', () => {
  const root = new THREE.Group(), wall = new THREE.MeshStandardMaterial(), plain = new THREE.MeshStandardMaterial();
  wall.userData.facade = 'office';
  for (const m of [wall, plain]) {
    const part = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), m);
    part.position.set(310, 4, -290);
    part.rotation.set(0.3, 1.1, -0.4);
    part.scale.set(2, 0.5, 1);
    root.add(part);
  }
  const merged = mergeByMaterial(root).children;
  root.updateMatrixWorld(true);
  for (const part of root.children) {
    const nor = merged.find((g) => g.material === part.material).geometry.attributes.normal;
    if (part.material !== wall) {
      assert.ok(nor.array instanceof Int8Array && nor.normalized && nor.itemSize === 4);
      continue;
    }
    assert.ok(nor.array instanceof Float32Array && !nor.normalized && nor.itemSize === 3);
    const q = new THREE.Matrix3().getNormalMatrix(part.matrixWorld), n = new THREE.Vector3(), src = part.geometry.attributes.normal;
    const want = new Float32Array(src.count * 3);
    for (let v = 0; v < src.count; v++) n.fromBufferAttribute(src, v).applyMatrix3(q).normalize().toArray(want, v * 3);
    assert.deepEqual(nor.array, want);
  }
});
