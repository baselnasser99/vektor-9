import * as THREE from 'three';

// Bake every mesh's transform into its geometry and merge everything that shares a material, so the
// city draws in a few hundred calls instead of tens of thousands. (Merging per grid cell for culling was
// tried and measured: it multiplied draw calls and cost more than it saved.)
// Writes straight into one buffer per material: cloning each part first made this most of the city's build time.
// warp: optional (x, z, out) => out = [dx, dz], the shift of every vertex over the ground after placement
// (city.js), except under groups marked userData.rigid.
// Groups marked userData.lod (a key, e.g. a sector) are merged apart, one group of meshes per key, returned in
// out.userData.lods with userData.lod set, so they can be shown only near the camera.
// Groups marked userData.instanced (detail kit parts, parts.js kitPart) are not baked: every mesh in them sharing a
// geometry and a material becomes one InstancedMesh in the always-drawn group, placed by its world matrix.
// shortcut: instances are not warped, so they must sit under a rigid group (a settled lot); assert below.
// Inside a lod group, a geometry and material that recur at least INSTANCE_AT times in that group (balconies, rails, the
// sectors' pipes and brackets) become one InstancedMesh in it instead of being baked: same matrices, a fraction of the
// vertices, and still shown and hidden with the group. Only rigid parts (no warp) whose material draws instances as
// it would the baked copy (instanceable below); the rest is baked as before, in the same order.
// Groups marked userData.building (a number) give it to every facade vertex inside as aBuilding (facade.js), so a
// building's windows share their light tones.
export const INSTANCE_AT = 50;
// Plain three materials take instanceMatrix themselves; a custom shader must say it does (materials.js worldSurface).
// No facades (aBuilding is baked per vertex), vertex colours (baked) or transparency (sorted as one).
export const instanceable = (m) => !m.transparent && !m.vertexColors && !m.userData.facade &&
  (m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile || !!m.userData.instancing);
export function mergeByMaterial(root, warp) {
  root.updateMatrixWorld(true);
  const sets = new Map(); // lod key (undefined: always drawn) -> material -> meshes
  const instances = new Map(); // geometry -> material -> world matrices
  function add(key, material, mesh) {
    if (!sets.has(key)) sets.set(key, new Map());
    const buckets = sets.get(key);
    if (!buckets.has(material)) buckets.set(material, []);
    buckets.get(material).push(mesh);
  }
  root.traverse((o) => {
    // Flags pass down: traverse visits a parent before its children, so copying the parent's is enough (the
    // outermost lod or building wins, as before; rigid: moved whole by its builder, no warp).
    const up = o !== root && o.parent.userData;
    if (up) {
      if (up.rigid) o.userData.rigid = true;
      if (up.instanced) o.userData.instanced = true;
      if (up.lod !== undefined) o.userData.lod = up.lod;
      if (up.building !== undefined) o.userData.building = up.building;
    }
    if (o.userData.instanced && (o.isMesh || o.userData.instanceParts)) {
      console.assert(!warp || o.userData.rigid, 'merge: an instanced part outside a rigid group would miss the warp');
      const byMat = instances.get(o.geometry) ?? instances.set(o.geometry, new Map()).get(o.geometry);
      // A repeated assembly shares the same local matrices at every placement.
      // Ordinary instances already have their final world matrix for this merge.
      if (o.userData.instanceParts) {
        for (const { material, matrix } of o.userData.instanceParts) {
          const at = byMat.get(material) ?? byMat.set(material, []).get(material);
          at.push(new THREE.Matrix4().multiplyMatrices(o.matrixWorld, matrix));
        }
      } else (byMat.get(o.material) ?? byMat.set(o.material, []).get(o.material)).push(o.matrixWorld);
      return;
    }
    const strip = o.userData.strip;
    if (strip) {
      for (const { mesh, detail } of strip.parts) {
        const material = mesh.name === 'shopwall' ? strip.shopwall : mesh.name === 'sign' ? strip.sign ?? mesh.material : mesh.material;
        add(detail ? strip.sector : undefined, material, {
          geometry: mesh.geometry, userData: o.userData,
          matrixWorld: new THREE.Matrix4().multiplyMatrices(o.matrixWorld, mesh.matrixWorld),
        });
      }
    } else if (o.isMesh) add(o.userData.lod, o.material, o);
  });
  const out = bake(sets.get(undefined) ?? new Map(), warp);
  for (const [geometry, byMat] of instances) for (const [material, at] of byMat) out.add(instanced(geometry, material, at));
  out.userData.lods = [...sets].filter(([key]) => key !== undefined).map(([key, buckets]) => {
    const repeats = []; // [material, geometry, meshes]
    for (const [material, meshes] of buckets) {
      if (!instanceable(material)) continue;
      const uses = new Map();
      for (const o of meshes) if (!warp || o.userData.rigid) uses.set(o.geometry, (uses.get(o.geometry) ?? 0) + (o.userData.repeatY?.count ?? 1));
      const many = new Set([...uses].filter(([, n]) => n >= INSTANCE_AT).map(([g]) => g));
      if (!many.size) continue;
      for (const geometry of many) repeats.push([material, geometry, uses.get(geometry), meshes.filter((o) => o.geometry === geometry && (!warp || o.userData.rigid))]);
      const rest = meshes.filter((o) => !many.has(o.geometry) || (warp && !o.userData.rigid));
      if (rest.length) buckets.set(material, rest);
      else buckets.delete(material);
    }
    const g = bake(buckets, warp);
    for (const [material, geometry, count, meshes] of repeats) {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      const matrix = new THREE.Matrix4();
      let index = 0;
      for (const o of meshes) {
        mesh.setMatrixAt(index++, o.matrixWorld);
        const run = o.userData.repeatY;
        if (!run) continue;
        // Stacks are vertical in world space. Panel scale never scales the floor pitch.
        matrix.copy(o.matrixWorld);
        for (let i = 1; i < run.count; i++) {
          matrix.elements[13] = o.matrixWorld.elements[13] + i * run.step;
          mesh.setMatrixAt(index++, matrix);
        }
      }
      g.add(finishInstances(mesh));
    }
    g.userData.lod = key;
    return g;
  });
  return out;
}

function instanced(geometry, material, at) {
  const mesh = new THREE.InstancedMesh(geometry, material, at.length);
  at.forEach((m, k) => mesh.setMatrixAt(k, m));
  return finishInstances(mesh);
}

function finishInstances(mesh) {
  const { material } = mesh;
  mesh.computeBoundingSphere(); // over every instance, for culling
  mesh.castShadow = !material.transparent;
  mesh.receiveShadow = true;
  return mesh;
}

// three calls it on the attribute once its buffer is on the GPU.
function dropArray() { this.array = null; }

// One merged mesh per material in buckets (material -> meshes).
const nonzero = (v) => v !== 0;
function bake(buckets, warp) {
  const out = new THREE.Group(), normalMatrix = new THREE.Matrix3(), shift = [0, 0];
  for (const [material, meshes] of buckets) {
    // Short stacks below INSTANCE_AT still need every floor in the baked batch.
    const original = meshes.length;
    for (let k = 0; k < original; k++) {
      const { geometry, matrixWorld, userData } = meshes[k], run = userData.repeatY;
      if (!run) continue;
      for (let i = 1; i < run.count; i++) {
        const m = matrixWorld.clone();
        m.elements[13] += i * run.step;
        meshes.push({ geometry, matrixWorld: m, userData });
      }
    }
    let verts = 0, count = 0;
    for (const { geometry: g } of meshes) {
      verts += g.attributes.position.count;
      count += g.index ? g.index.count : g.attributes.position.count;
    }
    // Only the attributes every part has, so any two geometries can merge; vertex colors only where the
    // material uses them (the desert ground).
    // Normals as normalized bytes, four to a vertex (the fourth is padding, so each starts on 4 bytes as GPUs fetch them):
    // a third of the Float32 size, within 1/254 per component, and the shader normalizes them again. Facades keep Float32:
    // facade.js turns the normal into each wall's id (dot with the world position, floored), and 1/254 at 300 m moves it
    // by a metre, so walls changed which rooms were lit.
    const exact = !!material.userData.facade, stride = exact ? 3 : 4;
    const pos = new Float32Array(verts * 3), nor = new (exact ? Float32Array : Int8Array)(verts * stride), uvs = new Float32Array(verts * 2);
    const colors = material.vertexColors && new Float32Array(verts * 3);
    const building = material.userData.facade && new Float32Array(verts);
    const index = new (verts > 65535 ? Uint32Array : Uint16Array)(count);
    let base = 0, at = 0;
    for (const { geometry: g, matrixWorld, userData } of meshes) {
      // Raw arrays with the matrix math inlined: every part is built in code, so no attribute is interleaved.
      const p = g.attributes.position.array, n = g.attributes.normal.array, t = g.attributes.uv.array, count = p.length / 3;
      const m = matrixWorld.elements, q = normalMatrix.getNormalMatrix(matrixWorld).elements;
      // A part scaled to nothing on an axis has no normal matrix (three gives all zeros): its normals would be zero,
      // NaN in the shader, and bloom spreads a few NaN pixels into screen-sized black blocks.
      if (!q.some(nonzero)) console.assert(false, `merge: a ${material.name || material.type} part is scaled flat; build it with a real size`);
      // Placements are affine, so the divide below is by exactly 1 and skipping it changes no bits.
      const affine = m[3] === 0 && m[7] === 0 && m[11] === 0 && m[15] === 1;
      for (let i = 0, o = base * 3, k = base * stride; i < count * 3; i += 3, o += 3, k += stride) {
        // Same arithmetic as Vector3.applyMatrix4, applyMatrix3 and normalize, so positions match to the bit.
        const x = p[i], y = p[i + 1], z = p[i + 2], a = n[i], b = n[i + 1], c = n[i + 2];
        const w = affine ? 1 : 1 / (m[3] * x + m[7] * y + m[11] * z + m[15]);
        pos[o] = (m[0] * x + m[4] * y + m[8] * z + m[12]) * w;
        pos[o + 1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) * w;
        pos[o + 2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) * w;
        const nx = q[0] * a + q[3] * b + q[6] * c, ny = q[1] * a + q[4] * b + q[7] * c, nz = q[2] * a + q[5] * b + q[8] * c;
        const s = (exact ? 1 : 127) / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        nor[k] = exact ? nx * s : Math.round(nx * s);
        nor[k + 1] = exact ? ny * s : Math.round(ny * s);
        nor[k + 2] = exact ? nz * s : Math.round(nz * s);
      }
      // shortcut: normals are not bent with the warp; fine while its slopes stay gentle (under ~0.5).
      if (warp && !userData.rigid) for (let o = base * 3; o < (base + count) * 3; o += 3) {
        warp(pos[o], pos[o + 2], shift);
        pos[o] += shift[0];
        pos[o + 2] += shift[1];
      }
      uvs.set(t, base * 2);
      if (colors) colors.set(g.attributes.color.array, base * 3);
      if (building) building.fill(userData.building ?? 0, base, base + count);
      if (g.index) {
        const ix = g.index.array;
        for (let i = 0; i < ix.length; i++) index[at++] = base + ix[i];
      } else for (let i = 0; i < count; i++) index[at++] = base + i;
      base += count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, stride, !exact));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    if (colors) geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    if (building) geo.setAttribute('aBuilding', new THREE.BufferAttribute(building, 1));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    // The GPU holds the merged buffers; the CPU copy goes once uploaded (nothing reads it later: 040c), so the bounds that
    // culling and Box3.setFromObject need are computed now, while the arrays exist.
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    for (const a of [...Object.values(geo.attributes), geo.index]) a.onUpload(dropArray);
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = !material.transparent;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}
