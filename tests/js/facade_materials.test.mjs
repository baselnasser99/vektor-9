// The facade materials (materials.js worldSurface, facade.js, plant.js, stage.js): metal panels on every non-glass
// facade but the old town's, keeping the wall's tone; glass panes never metal; bright metal trims only where a builder
// asks for one (never on signals, street furniture, the works kit or a power plant); a clean power plant whose lights
// are where the kit puts them; and the bright sky the reflection capture sees never left in the scene. Shaders are checked as text (Node has
// no WebGL); the city and plants are built with a kit that names each material after its call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { facadeMaterial } from '../../web/src/facade.js';
import { PANEL, worldSurface } from '../../web/src/materials.js';
import { buildCity } from '../../web/src/city.js';
import { plantOn } from '../../web/src/plant.js';
import { brightSky } from '../../web/src/stage.js';
import { palette } from '../../web/src/palette.js';
import { fixture, kitModel } from './harness.mjs';

// The fragment shader a material compiles to (three's standard one, after its own onBeforeCompile).
function fragment(m) {
  const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  m.onBeforeCompile(shader, {});
  return shader.fragmentShader;
}
const wall = (style) => worldSurface(facadeMaterial(style, { map: new THREE.Texture() }), true);

test('metal panels on non-glass facades, in the wall\'s own tone; the old town keeps its brick and concrete', () => {
  for (const style of ['residential', 'shop', 'industrial']) {
    const f = fragment(wall(style));
    assert.match(f, /sPanel = sHash/, `${style}: no panels`);
    assert.match(f, new RegExp(`metalnessFactor = mix\\(${PANEL.metal.toFixed(2)}`), `${style}: panel metalness`);
    assert.ok(!/fWall\[[^\]]*\]\s*=|fWall\s*=/.test(f), `${style}: the wall tone (fWall) is written`);
    assert.match(f, /albedo \*= fWall\[ti\]/, `${style}: the wall tone no longer applied`);
  }
  assert.ok(!('panelSilver' in palette) && !('panelIvory' in palette), 'light panel tones in the palette'); // round 2's, withdrawn
  assert.ok(!/sLight/.test(fragment(wall('residential'))), 'a light panel tone in the shader');
  const old = fragment(wall('old'));
  assert.ok(!/sPanel = sHash/.test(old), 'the old town has panels');
  assert.ok(PANEL.metal >= 0.4 && PANEL.metal <= 0.5 && PANEL.rough[0] >= 0.25 && PANEL.rough[1] <= 0.5, `finish ${JSON.stringify(PANEL)}`);
});

test('glass panes are never metal: the panels\' metalness comes before facade.js takes it to 0 on the panes', () => {
  for (const style of ['residential', 'shop', 'industrial']) {
    const f = fragment(wall(style)), panel = f.indexOf('metalnessFactor = mix(' + PANEL.metal.toFixed(2)), glass = f.indexOf('metalnessFactor = mix(metalnessFactor, 0.0, fShine)');
    assert.ok(panel >= 0 && glass > panel, `${style}: panel metalness at ${panel}, the panes' at ${glass}`);
    assert.match(f, /radiance \*= mix\([0-9.]+, 1\.0, fShine\)/, `${style}: the panes take the panels' extra environment`);
  }
  const office = fragment(facadeMaterial('office'));
  assert.match(office, /metalnessFactor = mix\(metalnessFactor, 0\.0, fShine\)/);
  assert.match(office, /radiance \*= 1\.0 \+ 3\.0 \* fShine/, 'the panes reflect four times the environment');
});

// The whole city, every material named after its call.
const mats = new Map();
const GLOWS = /^(glow|warning|sign|corp|billboard|poster|message|projection|beam|core|conduit):/;
const tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial({ emissive: GLOWS.test(name) ? 0xffffff : 0 }),
  { name, emissiveMap: new THREE.Texture() })).get(name);
const empty = () => {
  const g = new THREE.Group(), find = g.getObjectByName.bind(g);
  g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
  return g;
};
const kit = new Proxy({}, { get: (_, k) => (k === 'model' ? kitModel(empty) : k === 'foldDetail' ? (g) => g : (...a) => tag(`${String(k)}:${a[0]}`)) });

test('trims only where a builder asks: buildings, never plants, signals, street furniture or the works kit', () => {
  const snap = fixture('sim-v4-seed7-t4032.json.gz'), info = console.info;
  console.info = () => {};
  let built;
  try { built = buildCity(kit, snap); } finally { console.info = info; }
  const root = built.crowns.values().next().value.group.parent.parent.parent, owners = new Map();
  let trims = 0;
  for (const lot of root.children) {
    lot.traverse((m) => {
      if (!m.isMesh || !m.material.name.startsWith('trim:')) return;
      trims++;
      let o = m, kind = 'street';
      while (o && o !== lot) { if (o.userData.family) kind = 'building'; o = o.parent; }
      if (kind === 'street' && lot.children[0]?.userData.layout !== undefined) kind = 'plant'; // plant.js marks its layout
      owners.set(kind, (owners.get(kind) ?? 0) + 1);
    });
  }
  const plant = snap.tiles.find((t) => t.k === 'plant'), p = plantOn(kit, plant);
  let plantTrims = 0;
  p.traverse((m) => m.isMesh && m.material.name.startsWith('trim:') && plantTrims++);
  assert.ok(trims > 1000 && plantTrims === 0, `${trims} trims in the city, ${plantTrims} on a plant`);
  assert.deepEqual([...owners.keys()].filter((k) => k !== 'building'), [], `trims outside buildings and plants: ${JSON.stringify([...owners])}`);
  // Signals and cars (life.js), street furniture and lots (tiles.js, streets.js, parts.js) and the works kit never ask:
  // only the building and roof builders do.
  const askers = readdirSync('web/src').filter((f) => f.endsWith('.js') && /\.trim\(/.test(readFileSync(`web/src/${f}`, 'utf8')));
  assert.deepEqual(askers.sort(), ['families.js', 'roofs.js']);
});

// Every plant light (breathing red, glow, sign and red lamp) by material and world position, over every plant on the
// fixture: as the plant kit places them (ADR-0023, with its red throat, rim and ring lines; before it, the reskin kept
// main's lights of d0cea36). Re-pinned when the kit became packed .glb files (ADR-0020, 2026-12-13): gltfpack welds and
// reorders vertices and moves them by at most 0.24 mm in the plant kit; same meshes, materials and triangles.
const LIGHTS = 'a9551f0670eb77e7078aaafba632e14640d4e46b1dfbbfda3e21b3cd05dfed04';
test('a clean plant: no soot, rust or scorch, and its lights where they were', () => {
  const h = createHash('sha256');
  for (const t of fixture('sim-v4-seed7-t4032.json.gz').tiles.filter((t) => t.k === 'plant')) {
    const g = plantOn(kit, t);
    g.updateMatrixWorld(true);
    g.traverse((m) => {
      if (!m.isMesh) return;
      const name = m.material.name;
      assert.ok(!/rusty_|blackenedConcrete|scorched|weatheredConcrete/.test(name), `${name} on a plant`);
      assert.ok(![palette.blackenedConcrete, palette.scorched, palette.weatheredConcrete].some((c) => name.endsWith(`:${c}`)), `${name} on a plant`);
      if (!/^(breathe|glow|sign|warning):/.test(name)) return;
      const p = m.geometry.attributes.position.clone().applyMatrix4(m.matrixWorld);
      h.update(name).update(new Uint8Array(new Float32Array(p.array).buffer));
    });
  }
  assert.equal(h.digest('hex'), LIGHTS);
});

test('the capture sky: palette colours, named, and taken out of the scene after the capture', () => {
  const sky = brightSky(100, 1);
  assert.equal(sky.name, 'captureSky');
  assert.ok(sky.geometry.attributes.color.array.every(Number.isFinite));
  const src = readFileSync('web/src/stage.js', 'utf8'), body = src.slice(src.indexOf('captureReflections('), src.indexOf('bench:'));
  assert.ok(body.indexOf('scene.add(sky)') < body.indexOf('captureAt(') && body.indexOf('captureAt(') < body.indexOf('scene.remove(sky)'),
    'the sky is added before the capture and removed after it');
});
