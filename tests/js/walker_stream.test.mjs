// Inspect the actual instance rows uploaded by the crowd, without a browser or GPU.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OrthographicCamera } from 'three';
import { cityPlan } from '../../web/src/city.js';
import { COLOURS, NAMES, ROLE, TEXELS } from '../../web/src/figures.js';
import { people } from '../../web/src/people.js';
import { fixture } from './harness.mjs';

test('the first crowd is full size and later arrivals fade in', () => {
  const snap = fixture('sim-v4-seed7-t4032.json.gz'), { layout } = cityPlan(snap);
  const camera = new OrthographicCamera(-500, 500, 500, -500, 0.1, 500);
  camera.position.set(-300, 25, 84);
  camera.rotation.x = -Math.PI / 2;
  let update;
  const crowd = people({
    snap, layout, camera, benches: [], lamps: [], food: [], clock: () => 0,
    warp: (x, z, out) => out.fill(0), onFrame: (fn) => { update = fn; },
  });
  const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
  crowd.children[0].material.onBeforeCompile(shader);
  const data = shader.uniforms.uPeople.value.image.data;
  const fades = () => {
    const values = new Map();
    for (const { geometry: g } of crowd.children) {
      for (let i = 0; i < g.instanceCount; i++) {
        const id = g.attributes.aPerson.getX(i);
        values.set(id, data[id * TEXELS * 4 + 15]);
      }
    }
    return values;
  };
  update(1 / 30);
  const first = fades();
  assert.ok(first.size > 100);
  for (const fade of first.values()) assert.equal(fade, 1);
  camera.position.x = 300;
  update(1 / 30);
  const arrivals = [...fades()].filter(([id]) => !first.has(id));
  assert.ok(arrivals.length > 0);
  assert.ok(arrivals.some(([, fade]) => fade > 0 && fade < 1));
});

test('preview wardrobes reuse the same crowd and pack five roles without changing movement seeds', () => {
  const snap = fixture('sim-v4-seed7-t4032.json.gz'), { layout } = cityPlan(snap);
  const camera = new OrthographicCamera(-500, 500, 500, -500, 0.1, 500);
  camera.position.set(-115, 25, 84);
  camera.rotation.x = -Math.PI / 2;
  const original = globalThis.location;
  function sample(style) {
    globalThis.location = { search: '?fig=' + style };
    let live;
    people({
      snap, layout, camera, benches: [], lamps: [], food: [], clock: () => 0,
      warp: (x, z, out) => out.fill(0), still: true, controls: { addEventListener() {} },
      observe: (name, items) => { if (name === 'crowd') live = items; },
    });
    return live.map(p => p.look);
  }
  try {
    const base = sample('0'), styled = sample('a');
    const identity = ({ mods, seed, speed, kind, build }) => [mods, seed, speed, kind, build];
    assert.deepEqual(styled.map(identity), base.map(identity));
    assert.deepEqual(new Set(styled.map(l => l.role)), new Set(Object.values(ROLE)));
    const accents = new Set();
    const darkCloth = new Set(['clothObsidian', 'clothGunmetal']);
    const panels = new Set(['clothSteelBlue', 'clothCrimson', 'clothTitanium']);
    let dark = 0;
    for (const look of styled) {
      assert.ok(darkCloth.has(COLOURS[look.A % 64]));
      assert.ok(darkCloth.has(COLOURS[Math.floor(look.A / 64)]));
      assert.ok(panels.has(COLOURS[look.B % 64]));
      const packed = Math.fround(look.glow);
      assert.equal(Math.floor(packed) % 8, look.role);
      assert.equal(packed >= 8, look.mods.includes(NAMES.indexOf('messenger')));
      if (packed % 1 === 0) dark++;
      else accents.add(COLOURS[Math.floor(look.C / 4096)]);
    }
    assert.ok(dark > 0 && dark < styled.length);
    assert.deepEqual(accents, new Set(['cyberCyan', 'neonRed', 'iceWhite', 'mutedViolet', 'badgeAmber']));
    assert.ok(COLOURS.length <= 64);
  } finally {
    if (original === undefined) delete globalThis.location;
    else globalThis.location = original;
  }
});
