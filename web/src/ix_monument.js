// Interchange study. The local elevation faces +Z, turned toward the bridge in park().
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { palette } from './palette.js';

const selected = new URLSearchParams(globalThis.location?.search).get('ixmon');
export const ixMonument = selected === 'a' || selected === 'b' ? selected : '0';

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

  // An open sight through the crown. The two arms cradle a concentric signal ring.
  function gateway() {
    const y = 179;
    for (const s of [-1, 1]) {
      const arm = (mat, p, depth, bevel) => plate(mat, p.map(([x, h]) => [s * x, h]), depth, bevel);
      arm(dark, [[0.4, 3], [3.6, 3], [6, 121], [17, 163], [17, 179], [12, 169], [1.6, 124]], 5.5, 0.18);
      arm(metal, [[2.4, 6], [3.3, 6], [5.7, 121], [16.6, 163], [16.6, 172], [4.3, 122]], 5.96);
      arm(recess, [[0.6, 6], [2, 6], [3.8, 123], [12, 159], [10, 157], [1.8, 124]], 6);
      arm(red, [[1.3, 12], [1.8, 12], [3.2, 123], [10.5, 157], [9, 155], [2, 124]], 6.1);
      for (let i = 0; i < 4; i++) {
        const h = 122 - i * 3;
        arm(ice, [[3.9, h], [5.7, h], [5.7, h + 0.45], [3.9, h + 0.45]], 6.2);
      }
    }
    // Closed annular sections, with a stepped lip on both faces.
    function band(mat, inner, outer, depth) {
      const z = depth / 2;
      const section = [[inner, -z], [outer, -z], [outer, z], [inner, z], [inner, -z]];
      const geo = new THREE.LatheGeometry(section.map(([r, d]) => new THREE.Vector2(r, d)), 80);
      add(mat, geo.rotateX(Math.PI / 2).translate(0, y, 0));
    }
    band(dark, 12.4, 18, 6.4);
    band(metal, 16.5, 17.6, 6.9);
    band(recess, 13.3, 16.4, 7.1);
    band(red, 12, 13.6, 7.4);
    band(metal, 11.6, 12, 6);
    for (let i = 0; i < 24; i++) {
      const cardinal = i % 6 === 0;
      const tick = new THREE.BoxGeometry(cardinal ? 1.45 : 0.45, cardinal ? 2.4 : 1.2, 7.5);
      add(cardinal ? ice : metal, tick.translate(0, 15, 0).rotateZ(i * Math.PI / 12).translate(0, y, 0));
    }
    plate(dark, [[0, y - 13], [3.2, y], [0, y + 13], [-3.2, y]], 3.8, 0.12);
    plate(red, [[0, y - 8], [1.9, y], [0, y + 8], [-1.9, y]], 4.2);
  }
  if (option === 'b') gateway();
  else blades();

  const group = new THREE.Group();
  Object.assign(group.userData, { rigid: true, instanced: true });
  for (const [material, pieces] of batches) group.add(new THREE.Mesh(mergeGeometries(pieces), material));
  return group;
}
