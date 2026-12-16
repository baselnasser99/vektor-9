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
