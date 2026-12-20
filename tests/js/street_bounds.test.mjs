import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shopFaces } from '../../web/src/city.js';
import { streetBounds } from '../../web/src/street_bounds.js';

const snap = { tiles: [{ k: 'house' }, { k: 'house' }] };
const layout = { n: 6, pos: (i) => i * 14, openTile: () => true };
const walls = streetBounds(snap, layout, [{ kind: 'stall', along: 'z', x: -20, z: 0 }], [[0, 20, 1.5, 1.2]]);
const person = (x, z) => ({ x, z, look: { build: 1.2 } });
const radius = 0.279 * 1.24 * 1.2 + 0.05;

test('wide walkers clear both lots at a seam, either counter end and a kiosk corner', () => {
  for (const p of [person(7, 6.75), person(-20, 1.4), person(-20, -1.4), person(1.6, 21.3)]) {
    assert.equal(walls.clear(p.x, p.z, radius), false);
    walls.slide(p);
    assert.ok(walls.clear(p.x, p.z, radius));
  }
});

test('only a body that fits the active opening can reach the threshold', () => {
  const face = Object.assign([0, 6.44], { threshold: [0, 6.7] });
  const centre = person(0, 6.7), jamb = person(0.4, 6.7);
  walls.slide(centre, face);
  walls.slide(jamb, face);
  assert.equal(centre.z, 6.7);
  assert.ok(jamb.z > 6.7 + radius);
});
test('a pair clears the projecting portal together on both street axes', () => {
  const t = { k: 'house', s: 1 };
  while (t.s < 100 && [...shopFaces(t, -1, -1)].some((f) => f.kind)) t.s++;
  assert.ok(t.s < 100);
  const bounds = streetBounds({ tiles: [t] }, layout, []);
  // On either return the compressed doorway is centred 2.425 m along the lot.
  for (const xSide of [true, false]) {
    const group = { x: xSide ? -7.65 : 2.425, z: xSide ? 2.425 : -7.65 };
    const r = radius + 0.465;
    assert.equal(bounds.clear(group.x, group.z, r), false);
    assert.ok(bounds.place(group, r, () => true));
    assert.ok(bounds.clear(group.x, group.z, r));
    for (const offset of [-0.465, 0.465]) {
      assert.ok(bounds.clear(group.x + (xSide ? 0 : offset), group.z + (xSide ? offset : 0), radius));
    }
  }
});
