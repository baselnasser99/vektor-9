// Interchange study. The local elevation faces +Z, turned toward the bridge in park().
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { palette } from './palette.js';

const selected = new URLSearchParams(globalThis.location?.search).get('ixmon');
export const ixMonument = selected === 'a' || selected === 'c' ? selected : '0';

// One prototype per build. Both islands share the same five geometry/material pairs.
export function monument(kit, option) {
  const dark = kit.steel(palette.graphite, 0.46), metal = kit.steel(palette.slate, 0.32);
  const recess = kit.steel(palette.deepNavy, 0.6);
  const red = option === 'c' ? kit.glow(palette.coreCrimson, 1.25) : kit.glow(palette.coreScarlet, 2.6);
  const ice = kit.glow(palette.coldCyan, 1.6);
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

  // Cross-sections run from the inside edge to the outside edge. Each row
  // carries both faces, including the floor and cheeks of the light channel.
  function sweptBlade(side, height) {
    const wing = side !== 0, sign = side || 1;
    const faces = new Map();
    function quad(mat, a, b, c, d, flip) {
      if (!faces.has(mat)) faces.set(mat, []);
      const vertices = faces.get(mat);
      for (const p of (flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d])) vertices.push(...p);
    }

    // The two wings rake in opposite directions through the depth of the island.
    // The spine narrows above its shoulders. The wing tips end in a sloping cut.
    function section(t, step, face) {
      const neck = Math.max(0, (t - 0.89) / 0.11);
      const width = wing ? 2.5 + 6.5 * t : 3.6 + 3.2 * t - 5.6 * neck;
      const ridge = wing ? width * 0.31 : width / 2;
      const half = wing ? 0.16 : Math.min(0.18 + t * 0.32, width * 0.09);
      const start = wing ? 0.8 + 6.2 * t * t : 0.9 * t - width / 2;
      const offset = wing ? side * (1.05 + 3.8 * t) : -0.7 * t;
      const depth = (wing ? 3.6 : 4.1) - 2.25 * t;
      const point = (u, relief, flare = 0) => [
        sign * (start + u + step * flare),
        3 + t * (height - 3 - (wing ? 12 * (1 - u / width) : 0)),
        offset + face * relief,
      ];
      // Recessed strip, bevelled shoulders and a narrow metal return on the outside.
      return [
        point(0, depth * 0.19, -0.6),
        point(ridge * 0.48, depth * 0.78 + step),
        point(ridge - half - 0.08, depth + step),
        point(ridge - half, depth - 0.28),
        point(ridge + half, depth - 0.28),
        point(ridge + half + 0.08, depth + step),
        point(width * 0.76, depth * 0.64 + step),
        point(width * 0.94, depth * 0.38 + step),
        point(width, depth * 0.19, 0.85),
      ];
    }

    // A shallow shoulder at each joint leaves a shadow gap between large plates.
    const rows = [[0, 0], [0.04, 0.18]];
    for (const end of [0.33, 0.63, 0.82]) {
      rows.push([end - 0.012, 0.65], [end - 0.01, 0], [end, 0], [end + 0.003, 0.28]);
    }
    rows.push([0.89, 0.42], [0.964, 0.32], [0.971, 0.32], [1, 0]);
    let previous;
    for (const [t, step] of rows) {
      const row = [section(t, step, 1), section(t, step, -1)];
      const last = row[0].length - 1;
      if (previous) {
        const light = t > (wing ? 0.63 : 0.04) && t < 1;
        const cut = wing && t === 0.971;
        const mats = [metal, dark, recess, light ? red : recess, recess, cut ? ice : dark, cut ? ice : metal, metal];
        for (let f = 0; f < 2; f++) {
          const a = previous[f], b = row[f];
          for (let k = 0; k < last; k++) {
            const mat = !step && t < 1 && k !== 3 ? recess : mats[k];
            quad(mat, a[k], a[k + 1], b[k + 1], b[k], (sign < 0) !== (f === 1));
          }
        }
        for (const k of [0, last]) {
          quad(dark, previous[0][k], row[0][k], row[1][k], previous[1][k], (sign < 0) !== (k === last));
        }
      }
      if (t === 0 || t === 1) {
        for (let k = 0; k < last; k++) {
          quad(metal, row[0][k], row[0][k + 1], row[1][k + 1], row[1][k], (sign < 0) !== (t === 0));
        }
      }
      previous = row;
    }
    for (const [mat, vertices] of faces) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      const uv = [];
      for (let i = 0; i < vertices.length; i += 3) uv.push((vertices[i] + vertices[i + 2] * 0.25) / 8, vertices[i + 1] / 8);
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      add(mat, geo);
    }
  }

  if (option === 'c') {
    sweptBlade(-1, 162);
    sweptBlade(0, 184);
    sweptBlade(1, 202);
  } else blades();

  const group = new THREE.Group();
  Object.assign(group.userData, { rigid: true, instanced: true });
  for (const [material, pieces] of batches) group.add(new THREE.Mesh(mergeGeometries(pieces), material));
  return group;
}
