// Interchange study. The local elevation faces +Z, turned toward the bridge in park().
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { palette } from './palette.js';

const selected = new URLSearchParams(globalThis.location?.search).get('ixmon');
export const ixMonument = selected === 'a' ? selected : '0';

// One prototype per build. Both islands share the same five geometry/material pairs.
export function monument(kit, option) {
  const dark = kit.steel(palette.graphite, 0.46), metal = kit.steel(palette.slate, 0.32);
  const recess = kit.steel(palette.deepNavy, 0.6);
  const red = kit.glow(palette.coreScarlet, 2.6), ice = kit.glow(palette.coldCyan, 1.6);
  const batches = new Map();
  function add(mat, geometry) {
    if (!batches.has(mat)) batches.set(mat, []);
    batches.get(mat).push(geometry.index ? geometry.toNonIndexed() : geometry);
  }
  // A chamfer catches the sky on the edges of the armour. Thin inlays sit proud of both faces.
  function plate(mat, points, depth, bevel = 0) {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth, bevelEnabled: !!bevel, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1,
    });
    add(mat, geo.translate(0, 0, -depth / 2));
  }
  function drum(mat, bottom, top, y, h) {
    add(mat, new THREE.CylinderGeometry(top, bottom, h, 48).translate(0, y + h / 2, 0));
  }
  // The submerged footing leaves a continuous band of water to the existing 9 m rim.
  drum(dark, 6.6, 6.3, 0, 0.72);
  drum(ice, 6.27, 6.27, 0.72, 0.13);
  drum(metal, 6.3, 5.6, 0.85, 0.55);
  drum(recess, 5.3, 5, 1.4, 1.2);
  drum(red, 5.01, 5.01, 2.6, 0.16);
  drum(dark, 5.2, 4.7, 2.76, 1.2);

  // Separate armour panels and recessed louvres just above the waterline.
  for (let i = 0; i < 24; i++) {
    const a = Math.PI * i / 12;
    const tile = (mat, w, h, d, r, y) => add(mat, new THREE.BoxGeometry(w, h, d).translate(0, y, r).rotateY(a));
    tile(dark, 1.24, 1.05, 0.38, 5.16, 2);
    if (i % 3 === 0) {
      tile(metal, 0.86, 0.8, 0.15, 5.38, 2);
      tile(recess, 0.6, 0.54, 0.08, 5.47, 2);
      tile(ice, 0.1, 0.32, 0.04, 5.52, 2);
    } else {
      for (let k = -1; k <= 1; k++) tile(metal, 0.96, 0.075, 0.12, 5.37, 2 + k * 0.21);
    }
  }

  // Three swept blades around a red spine. The outer pair part as they rise.
  function blades() {
    plate(recess, [[-2, 3], [2, 3], [4, 164], [1, 184], [-2.8, 168]], 4.6, 0.14);
    plate(red, [[-0.55, 8], [0.6, 8], [2.2, 165], [1, 181], [-1.1, 165]], 5);
    for (const s of [-1, 1]) {
      const h = s < 0 ? 162 : 202;
      const wing = (mat, p, depth, bevel) => plate(mat, p.map(([x, y]) => [s * x, y]), depth, bevel);
      wing(dark, [[1.1, 3], [3.4, 3], [15, h - 18], [16, h], [7, h - 12], [3, 68]], 5.2, 0.22);
      wing(metal, [[2.5, 12], [4.4, 18], [14.6, h - 18], [15.2, h - 3], [11, h - 14]], 5.7, 0.09);
      wing(recess, [[6, h - 35], [11, h - 24], [13, h - 8], [8, h - 14]], 5.82);
      wing(red, [[4.7, h - 72], [5.8, h - 65], [9, h - 13], [7.5, h - 15]], 6);
      wing(ice, [[10.4, h - 12], [14.5, h - 6.4], [14.6, h - 5], [10.4, h - 10.6]], 6);
      for (let k = 0; k < 3; k++) {
        const y = h - 21 - k * 2.4;
        wing(metal, [[10, y], [13, y + 3], [13, y + 3.6], [10, y + 0.6]], 6);
      }
      for (let k = 0; k < 5; k++) {
        const y = 6 + 2.3 * k;
        wing(metal, [[1, y], [3.65, y + 1], [3.65, y + 1.65], [1, y + 0.65]], 6.2);
      }
    }
  }
  blades();

  const group = new THREE.Group();
  Object.assign(group.userData, { rigid: true, instanced: true });
  for (const [material, pieces] of batches) group.add(new THREE.Mesh(mergeGeometries(pieces), material));
  return group;
}
