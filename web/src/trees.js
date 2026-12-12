// Street, plaza and park trees from the tree kit (tools/blender/street_trees.py, web/assets/models/kit-trees).
// parts.js tree leaves a marker where each tree stands; treeField draws them all with one material (materials.js
// trees): per species one instanced mesh near in its planter, one near bare (grass) and one far, each tree in exactly
// one of them by its distance from the camera (NEAR). Three species: broad (streets, medians, most park trees),
// columnar (pedestrian walks) and umbrella (plazas, the HQ court, one park tree in five).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { palette } from './palette.js';

export const SPECIES = ['broad', 'columnar', 'umbrella'];
export const PLANTER = { broad: 'planter_ring', columnar: 'planter_box', umbrella: 'planter_round' };
export const KIT_TREES = SPECIES.flatMap((s) => [s, `${s}_far`, PLANTER[s]]).map((n) => `kit-trees/${n}`);
// aPart, as materials.js trees reads it: 0 trunk, 1 leaves, 2 the planter's light line, 3 the planter's body.
const SLOT = { graphite: 0, leaf: 1, lamp: 2 };
export const MODEL_H = 6; // the models' height (street_trees.py)
export const NEAR = 160; // metres from the camera within which a tree is drawn in full
// Leaves: palette dark teals and greens, mixed per tree; a bright tree (leaf teal) leans to teal.
const TINTS = [palette.mistTeal, palette.facadeTeal, palette.clothTeal, palette.clothOlive];

const hash = (x, z, k = 0) => {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

// A marker for one tree (parts.js tree): an empty group, settled whole by city.js settleProps like any street prop.
export function treeMarker(parent, x, z, h, leaf, kind, planter, lit) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.userData.whole = true;
  g.userData.tree = { h, leaf, kind, planter, lit };
  parent.add(g);
}

// The kit's models merged into one geometry, aPart from each mesh's slot (a planter's body is 3, not a trunk's 0).
function merged(kit, names) {
  const roles = Object.fromEntries(Object.keys(SLOT).map((slot) => [slot, { slot }])); // stand-ins: the slot survives kit.model
  const parts = [];
  for (const name of names) {
    const g = kit.model(`kit-trees/${name}`, roles);
    g.updateMatrixWorld(true);
    g.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone().applyMatrix4(o.matrixWorld), part = SLOT[o.material.slot] + (name.startsWith('planter') && o.material.slot === 'graphite' ? 3 : 0);
      geo.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(part), 1));
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'aPart'].includes(k)) geo.deleteAttribute(k);
      parts.push(geo);
    });
  }
  return parts.length ? mergeGeometries(parts) : null;
}

// Every marker under root (after settling), drawn. Returns a group with userData.lod(cameraPosition),
// userData.meshes ({ kind, near, bare, far } per species, null where none) and userData.trees, or null if no trees.
export function treeField(kit, root) {
  root.updateMatrixWorld(true);
  const found = [];
  root.traverse((o) => { if (o.userData.tree) found.push(o); });
  if (!found.length) return null;
  const material = kit.trees(), depth = kit.trees(true), out = new THREE.Group();
  const turn = new THREE.Matrix4(), size = new THREE.Matrix4(), tone = new THREE.Color();
  const kinds = SPECIES.map((kind) => {
    const trees = found.filter((o) => o.userData.tree.kind === kind).map((o) => {
      const { h, leaf, planter, lit } = o.userData.tree, { x, z } = o.position, k = hash(x, z);
      const tint = new THREE.Color(TINTS[Math.floor(k * TINTS.length)]).lerp(tone.set(TINTS[Math.floor(hash(x, z, 1) * TINTS.length)]), 0.5)
        .multiplyScalar(1 + 0.3 * hash(x, z, 2)); // dark teal-green at night, a little lighter or darker per tree
      if (leaf === palette.teal) tint.lerp(tone.set(palette.teal), 0.5);
      const at = o.matrixWorld.clone().multiply(turn.makeRotationY(k * Math.PI * 2)).multiply(size.makeScale(h / MODEL_H, h / MODEL_H, h / MODEL_H));
      return { kind, h, at, tint, lit: lit ? 1 : 0, planter, where: new THREE.Vector3().setFromMatrixPosition(at), near: null };
    });
    const mesh = (names, list) => {
      const geo = merged(kit, names);
      if (!geo || !list.length) return null;
      geo.setAttribute('aLit', new THREE.InstancedBufferAttribute(new Float32Array(list.length), 1));
      const m = new THREE.InstancedMesh(geo, material, list.length);
      m.customDepthMaterial = depth; // shadows with the planter kept at its own size, as drawn
      m.castShadow = m.receiveShadow = true;
      m.count = 0;
      m.visible = false;
      out.add(m);
      return m;
    };
    const potted = trees.filter((t) => t.planter), bare = trees.filter((t) => !t.planter);
    return { kind, trees, potted, bare, near: mesh([kind, PLANTER[kind]], potted), nearBare: mesh([kind], bare), far: mesh([`${kind}_far`], trees) };
  });
  const fill = (m, list) => {
    if (!m) return;
    const lit = m.geometry.attributes.aLit;
    list.forEach((t, i) => {
      m.setMatrixAt(i, t.at);
      m.setColorAt(i, t.tint);
      lit.array[i] = t.lit;
    });
    m.count = list.length;
    m.visible = list.length > 0;
    if (!list.length) return;
    m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = lit.needsUpdate = true;
    m.computeBoundingSphere(); // over the instances it holds now, for culling
  };
  const last = new THREE.Vector3(Infinity, 0, 0);
  out.userData.lod = (cam) => { // near or far by distance; a mesh is refilled only when one of its trees changes side
    if (last.distanceToSquared(cam) < 16) return; // and only once the camera has moved 4 m
    last.copy(cam);
    for (const k of kinds) {
      let changed = false;
      for (const t of k.trees) {
        const n = t.where.distanceToSquared(cam) < NEAR * NEAR;
        if (n !== t.near) changed = true;
        t.near = n;
      }
      if (!changed) continue;
      fill(k.near, k.potted.filter((t) => t.near));
      fill(k.nearBare, k.bare.filter((t) => t.near));
      fill(k.far, k.trees.filter((t) => !t.near));
    }
  };
  out.userData.meshes = kinds.map(({ kind, near, nearBare, far }) => ({ kind, near, bare: nearBare, far }));
  out.userData.trees = kinds.flatMap((k) => k.trees); // each tree: kind, h, planter, lit, where (its foot), near
  return out;
}
