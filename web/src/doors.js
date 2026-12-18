// Temporary moving parts only. The city meshes and the scheduling clocks
// never depend on these batches. Local +z is the front of the car or shop.
import * as THREE from 'three';
import { palette } from './palette.js';
import { SLOT } from './vehicles.js';

const ease = (t) => t * t * (3 - 2 * t);

function boxes(root, name, count, material, vehicle = false) {
  const geo = new THREE.BoxGeometry(), mesh = new THREE.InstancedMesh(geo, material, count);
  const matrix = new THREE.Matrix4(), local = new THREE.Matrix4(), color = new THREE.Color();
  const parts = vehicle && new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  if (vehicle) {
    geo.setAttribute('aPart', parts);
    geo.setAttribute('aLit', new THREE.InstancedBufferAttribute(new Float32Array(count).fill(1), 1));
  }
  mesh.name = name;
  mesh.count = 0;
  mesh.setColorAt(0, color);
  mesh.frustumCulled = false;
  root.add(mesh);
  function put(frame, tint, w, h, d, x, y, z, slot) {
    const i = mesh.count++;
    matrix.multiplyMatrices(frame, local.makeScale(w, h, d).setPosition(x, y, z));
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, color.set(tint));
    if (vehicle) parts.setX(i, slot);
  }
  put.begin = () => { mesh.count = 0; };
  put.end = () => {
    mesh.visible = mesh.count > 0;
    if (!mesh.visible) return;
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    if (vehicle) parts.needsUpdate = true;
  };
  return put;
}

export function taxiDoors(root, kit) {
  const put = boxes(root, 'taxi doors', 3 * 10, kit.vehicles(), true);
  const body = new THREE.Matrix4(), door = new THREE.Matrix4(), hinge = new THREE.Matrix4();
  return (cars, time) => {
    put.begin();
    for (const c of cars) {
      const r = c.ride;
      if (!r?.arrived || c.v !== 0) continue;
      // A shared demo stop can have two separate openings.
      if (r.drop) r.hold ??= r.arrived + 1.25;
      const open = !r.cancel && (time < r.hold || (r.ready && !r.done));
      const dt = time - (r.updated ?? r.arrived);
      r.updated = time;
      r.angle = THREE.MathUtils.clamp((r.angle ?? 0) + dt * (open ? 3.8 : -2.4), 0, 1);
      if (!r.angle) continue;
      const { axis, dir } = r.L;
      body.makeRotationY(axis === 'x' ? dir * Math.PI / 2 : dir > 0 ? 0 : Math.PI);
      body.setPosition(c.at.x, c.at.y - 0.65, c.at.z);
      // The kerb is local -x. Fit between the B pillar and rear wheel.
      const paint = c.tint;
      put(body, paint, 0.025, 0.61, 0.89, -0.956, 0.625, -0.61, SLOT.tyre);
      put(body, paint, 0.02, 0.51, 0.86, -0.86, 1.185, -0.61, SLOT.tyre);
      hinge.makeRotationY(ease(r.angle) * 68 * Math.PI / 180).setPosition(-0.977, 0, -0.16);
      door.multiplyMatrices(body, hinge);
      put(door, paint, 0.074, 0.6, 0.91, 0, 0.63, -0.455, SLOT.body);
      put(door, paint, 0.08, 0.078, 0.91, 0, 0.68, -0.455, SLOT.trim);
      put(door, paint, 0.039, 0.49, 0.84, 0, 1.18, -0.455, SLOT.glass);
      for (const z of [-0.025, -0.885]) put(door, paint, 0.052, 0.52, 0.05, 0, 1.18, z, SLOT.trim);
      put(door, paint, 0.06, 0.05, 0.91, 0, 1.44, -0.455, SLOT.body);
      put(door, paint, 0.11, 0.045, 0.17, 0, 0.82, -0.72, SLOT.trim);
      put(door, paint, 0.024, 0.41, 0.75, 0.045, 0.65, -0.455, SLOT.trim);
    }
    put.end();
  };
}

export function buildingDoors(root) {
  const active = new Map(), limit = 24;
  const put = boxes(root, 'door frames', limit * 15, new THREE.MeshStandardMaterial({ metalness: 0.28, roughness: 0.45 }));
  const pane = boxes(root, 'sliding glass', limit * 2, new THREE.MeshStandardMaterial({
    transparent: true, opacity: 0.62, roughness: 0.18, depthWrite: false,
  }));
  const base = new THREE.Matrix4(), leaf = new THREE.Matrix4(), local = new THREE.Matrix4();
  function use(face, now, exiting = false, hold = exiting ? 1.1 : 0.5) {
    if (!face) return;
    let d = active.get(face);
    if (!d) {
      if (active.size >= limit) return;
      d = { value: exiting ? 1 : 0 };
      active.set(face, d);
    }
    d.until = Math.max(d.until ?? 0, now + hold);
  }
  function draw(now, dt) {
    put.begin();
    pane.begin();
    for (const [face, d] of active) {
      d.value = THREE.MathUtils.clamp(d.value + (now < d.until ? 2.6 : -2) * dt, 0, 1);
      if (!d.value) { active.delete(face); continue; }
      const u = ease(d.value), [x, z] = face.threshold;
      // Seat the overlay behind the existing face at the end of closing.
      const inset = 0.19 * Math.max(0, 1 - u * 6);
      base.makeRotationY(face.yaw).setPosition(x - inset * Math.sin(face.yaw), face.floor ?? 0.18, z - inset * Math.cos(face.yaw));
      const h = face.height ?? 2.45, w = face.width ?? 1.48;
      put(base, palette.deepNavy, w, h, 0.028, 0, h / 2, 0.022);
      put(base, palette.graphite, w + 0.14, 0.1, 0.15, 0, h, 0.076);
      put(base, palette.glassHighlight, w - 0.12, 0.034, 0.025, 0, h - 0.06, 0.15);
      for (const s of [-1, 1]) {
        put(base, palette.gunmetal, 0.065, h, 0.1, s * (w / 2 + 0.034), h / 2, 0.055);
        if (face.slide) {
          const a = s * w * (0.25 + u * 0.48);
          pane(base, palette.glassBand, w / 2, h - 0.12, 0.035, a, h / 2, 0.09);
          for (const edge of [-1, 1]) put(base, palette.wornGunmetal, 0.04, h, 0.058, a + edge * w / 4, h / 2, 0.094);
          put(base, palette.glassHighlight, w / 2, 0.036, 0.04, a, 1.43, 0.11);
          put(base, palette.graphite, w / 2, 0.16, 0.055, a, 0.09, 0.1);
          put(base, palette.wornGunmetal, 0.044, 0.54, 0.055, a - s * 0.26, 1.08, 0.15);
        }
      }
      if (!face.slide) {
        leaf.multiplyMatrices(base, local.makeRotationY(-u * 1.42).setPosition(-w / 2, 0, 0.09));
        put(leaf, palette.graphite, w, h, 0.077, w / 2, h / 2, 0);
        put(leaf, palette.glassBlue, w - 0.2, h - 0.46, 0.085, w / 2, h / 2 + 0.08, 0);
        put(leaf, palette.wornGunmetal, 0.047, 0.66, 0.16, w - 0.15, 1.12, 0);
        put(leaf, palette.gunmetal, w, 0.2, 0.09, w / 2, 0.12, 0);
      }
    }
    put.end();
    pane.end();
  }
  return { use, draw };
}
