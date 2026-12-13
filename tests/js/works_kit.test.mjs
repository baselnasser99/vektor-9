// The works kit in use (tools/blender/works_*.py, parts.js KIT_WORKS; exchange item 018 step 2): a building site
// (tiles.js construction), the HQ at its stages 1 and 2 (headquarters.js hqWorks) and the telecom tower at its stages
// 1 and 2 (landmarks.js, its crane) build from the real exported parts, every slot given a material (the test kit
// throws on a slot without one, as the real one does), and in a blackout every light in them is dark: no glow and no
// warning lamp. No colour literal in the changed code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { construction } from '../../web/src/tiles.js';
import { buildHQ } from '../../web/src/headquarters.js';
import { telecomTower } from '../../web/src/landmarks.js';
import { rng } from '../../web/src/geometry.js';
import { kitModel } from './harness.mjs';

const recording = () => {
  const models = [], mats = new Map(), empty = () => {
    const g = new THREE.Group(), find = g.getObjectByName.bind(g);
    g.getObjectByName = (n) => find(n) ?? g.add(Object.assign(new THREE.Group(), { name: n })).children.at(-1);
    return g;
  };
  const model = kitModel(empty), tag = (name) => mats.get(name) ?? mats.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name, emissiveMap: new THREE.Texture() })).get(name);
  const kit = new Proxy({}, {
    get: (_, k) => (k === 'model' ? (name, roles) => { models.push(name); const o = model(name, roles); o.userData.part = name; return o; } : k === 'foldDetail' ? (g) => g
      : k === 'warning' ? () => tag('warning') : (...a) => tag(`${String(k)}:${a[0]}`)),
  });
  return { kit, models };
};
// Every material in g drawn by a works kit part (marked for instancing), and whether any of them is a light.
const works = (g) => {
  const mats = [];
  g.traverse((o) => { if (o.isMesh && o.parent && hasInstanced(o)) mats.push(o.material.name); });
  return mats;
};
const hasInstanced = (o) => { for (let p = o; p; p = p.parent) if (p.userData.instanced) return true; return false; };
const lights = (names) => names.filter((n) => n.startsWith('glow:') || n === 'warning');

test('a building site builds from the works kit; its lights only when lit', () => {
  for (const [floors, fw] of [[4, 12.5], [14, 12.5], [39, 11]]) {
    for (const lit of [true, false]) {
      const { kit, models } = recording(), g = construction(kit, floors, rng(7), lit, fw), mats = works(g);
      for (const part of ['scaffold_bay', 'hoarding', 'cabin', 'light_mast', 'pallets', 'rebar', 'rubble']) {
        assert.ok(models.includes(`kit-works/${part}`), `${floors} floors: ${part}`);
      }
      assert.ok(mats.length > 0);
      if (lit) assert.ok(lights(mats).length > 0, `${floors} floors, lit: some light`);
      else assert.deepEqual(lights(mats), [], `${floors} floors, blackout`);
    }
  }
});

test('a building site: scaffold round the top third (three to ten levels), netting on about half, a mast on top, one rand() draw', () => {
  for (const floors of [4, 14, 39]) {
    let draws = 0;
    const rand = () => (draws++, 0.9); // above the crane's chance: only the site's own parts
    const build = () => { const { kit, models } = recording(); return [construction(kit, floors, rand, true, 12.5), models]; };
    const [g, models] = build(), [, again] = build();
    assert.equal(draws, 2, `${floors} floors: one rand() draw per site`);
    const of = (name) => g.children.filter((o) => o.userData.part === `kit-works/${name}`);
    const levels = new Set(of('scaffold_bay').map((o) => o.position.y)).size;
    assert.ok(levels >= 3 && levels <= 10, `${floors} floors: ${levels} levels wrapped`);
    const share = of('scaffold_net').length / of('scaffold_bay').length;
    assert.ok(share > 0.3 && share < 0.7, `${floors} floors: netting on ${(100 * share).toFixed(0)} % of bays`);
    assert.deepEqual(models, again, `${floors} floors: the same site every time`);
    const masts = of('light_mast').map((o) => o.position.y).sort((p, q) => p - q);
    assert.equal(masts.length, 2, `${floors} floors: two light masts`);
    assert.ok(masts[0] === 0 && masts[1] > 0, `${floors} floors: one on the ground, one on the top deck`);
  }
});

test('the HQ at stages 1 and 2 builds its works from the kit; dark in a blackout', () => {
  const want = { 1: ['cabin', 'cabin_stair', 'crane_head', 'crane_mast', 'formwork', 'hoarding', 'light_mast'],
    2: ['crane_head', 'crane_mast', 'light_mast', 'scaffold_bay', 'scaffold_net'] };
  for (const stage of [1, 2]) for (const lit of [true, false]) {
    const { kit, models } = recording(), g = buildHQ(kit, { x: 0, z: 0, heading: 0 }, lit, stage);
    const used = [...new Set(models.filter((m) => m.startsWith('kit-works/')).map((m) => m.split('/')[1]))].sort();
    assert.deepEqual(used, want[stage], `stage ${stage}`);
    if (!lit) assert.deepEqual(lights(works(g)), [], `stage ${stage}, blackout`);
  }
});

test('the telecom tower\'s stages 1 and 2 put up the kit\'s crane', () => {
  for (const stage of [1, 2]) {
    const { kit, models } = recording(), root = new THREE.Group();
    telecomTower(kit, root, 0, 0.4, 0, stage);
    assert.equal(models.filter((m) => m === 'kit-works/crane_head').length, 1, `stage ${stage}`);
    assert.ok(models.filter((m) => m === 'kit-works/crane_mast').length >= 1, `stage ${stage}: its mast`);
  }
});

test('no colour literal in the changed code (palette.js only)', () => {
  const literal = /0x[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,6}\b|rgba?\(\s*\d/;
  const fn = (file, from) => { const s = readFileSync(file, 'utf8'), a = s.indexOf(from); return s.slice(a, s.indexOf('\n}\n', a)); };
  for (const [file, from] of [['web/src/parts.js', 'export const KIT_WORKS'], ['web/src/parts.js', 'export function towerCrane'],
    ['web/src/tiles.js', 'export function construction'], ['web/src/headquarters.js', 'function hqWorks']]) {
    assert.doesNotMatch(fn(file, from), literal, `${file}: ${from}`);
  }
});

test('the road barrier (works_barrier.py; ends.js at the built edge): about 150 triangles, its four slots, about 2 m long and under a metre and a half high', async () => {
  const { KIT_SCENES } = await import('./harness.mjs');
  const scene = KIT_SCENES['kit-works/barrier'], slots = new Set(), box = new THREE.Box3().setFromObject(scene);
  let tris = 0;
  scene.traverse((o) => { if (o.isMesh) { slots.add(o.material.name); tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
  assert.ok(tris > 60 && tris <= 160, `${tris} triangles`);
  assert.deepEqual([...slots].sort(), ['band', 'body', 'frame', 'lamp']);
  assert.ok(Math.abs(box.max.x - box.min.x - 2) < 0.05 && box.max.y < 1.5 && box.min.y > -0.01);
});
