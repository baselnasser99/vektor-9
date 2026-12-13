// Street cars from the vehicle kit (tools/blender/vehicles.py, web/assets/models/kit-vehicles): four types in one
// design language (taxi, private, van, compact), all on the 1.9 x 4.4 m footprint, for life.js traffic (moving and
// parked). fleet draws them instanced, one material for every part (materials.js vehicles), each type in a near and
// a far mesh holding only the cars it draws. Ambient, browser-only (ADR-0002); no new palette entries.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { palette } from './palette.js';

export const STREET = ['taxi', 'private', 'van', 'compact'];
export const KIT_VEHICLES = STREET.flatMap((n) => [n, `${n}_far`]).map((n) => `kit-vehicles/${n}`);
// aPart, as materials.js vehicles reads it.
export const SLOT = { body: 0, glass: 1, trim: 2, tyre: 3, head: 4, tail: 5, sign: 6 };
export const NEAR = 140; // metres from the camera within which a car is drawn in full
export const EYE = new THREE.Vector3(1e9, 0, 0); // the camera, copied in by main.js each frame (and before the first)

const hash = (a, b = 0) => {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

// A car's paint from its drawn colour: cream reads near white on the satin paint, so a car drawn cream is painted
// slate, the nearest kept tone (the draw itself is unchanged).
export const paint = (color) => (color === palette.cream ? palette.slate : color);

// A street car's type: a taxi is a car painted the taxi colour (sodium), so the colour draw (life.js MOVING,
// world.js CAR_COLORS) is unchanged and no draw is added; the others by a hash of the car, vans only where wide.
export function streetType(color, k, wide = false) {
  if (color === palette.sodium) return 'taxi';
  const h = hash(k, 3);
  return wide && h < 0.3 ? 'van' : h < 0.62 ? 'private' : h < 0.9 ? 'compact' : 'van';
}

// One kit model merged into one geometry, aPart from each mesh's slot; y: lifted (the street cars' origin is 0.65 m
// over the road in life.js, the kit's on it).
function merged(kit, name, y = 0) {
  const roles = Object.fromEntries(Object.keys(SLOT).map((slot) => [slot, { slot }]));
  const g = kit.model(`kit-vehicles/${name}`, roles), parts = [];
  g.updateMatrixWorld(true);
  g.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld).translate(0, y, 0);
    geo.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(SLOT[o.material.slot]), 1));
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'aPart'].includes(k)) geo.deleteAttribute(k);
    parts.push(geo.index ? geo.toNonIndexed() : geo);
  });
  return mergeGeometries(parts);
}

// Instanced vehicles of several types, each in a near and a far mesh (one draw each, one material for every part).
// list: [{ type, color }]. put(v, matrix, near, lit) records where a vehicle is and which version it shows; flush()
// packs each mesh with only the vehicles it draws (count), so a hidden copy costs nothing.
export function fleet(kit, types, list, y = 0) {
  const material = kit.vehicles();
  const sets = types.map((type) => {
    const vs = list.filter((v) => v.type === type), n = Math.max(1, vs.length);
    const make = (name) => {
      const geo = merged(kit, name, y);
      geo.setAttribute('aLit', new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1));
      const m = new THREE.InstancedMesh(geo, material, n);
      m.frustumCulled = false; // they move; their bounds would be where they started
      m.name = `vehicle:${name}`;
      m.count = 0;
      return m;
    };
    for (const v of vs) {
      v.tint = new THREE.Color(v.color);
      if (v.type === 'taxi') v.tint.multiplyScalar(1.35); // the satin paint reads the sodium tone as brown: lift it back to yellow
      v.m = null;
    }
    return { vs, near: make(type), far: make(`${type}_far`), dirty: true };
  });
  const byType = new Map(types.map((t, k) => [t, sets[k]]));
  return {
    meshes: sets.flatMap((s) => [s.near, s.far]),
    put(v, matrix, near, lit = true) {
      (v.m ??= new THREE.Matrix4()).copy(matrix);
      v.near = near;
      v.lit = lit;
      byType.get(v.type).dirty = true;
    },
    flush() {
      for (const s of sets) {
        if (!s.dirty) continue;
        s.dirty = false;
        const at = { near: 0, far: 0 };
        for (const v of s.vs) {
          if (!v.m) continue;
          const which = v.near ? 'near' : 'far', m = s[which], i = at[which]++;
          m.setMatrixAt(i, v.m);
          m.setColorAt(i, v.tint);
          m.geometry.attributes.aLit.array[i] = v.lit ? 1 : 0;
        }
        for (const which of ['near', 'far']) {
          const m = s[which];
          m.count = at[which];
          m.instanceMatrix.needsUpdate = m.geometry.attributes.aLit.needsUpdate = true;
          if (m.instanceColor) m.instanceColor.needsUpdate = true;
        }
      }
    },
  };
}
export const isNear = (p) => p.distanceToSquared(EYE) < NEAR * NEAR;
