import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cutRing, insideRing, rng, toRing } from '../../web/src/geometry.js';
import { kerbCuts } from '../../web/src/streets.js';

test('kerb bounds preserve the full scan of owned and intersecting cuts in order', () => {
  const rand = rng(11), coord = () => rand() * 100;
  const cuts = Array.from({ length: 40 }, () => {
    const x = coord(), z = coord();
    return [[x, z], [x + 8, z - 2], [x + 4, z + 12]];
  });
  const nearby = kerbCuts(cuts);
  for (let i = 0; i < 500; i++) {
    const [[x, z], [u, v]] = cuts[i] ?? [[coord(), coord()], [coord(), coord()]];
    const len = Math.hypot(u - x, v - z), a = (u - x) / len, b = (v - z) / len;
    const q = [[-0.02, 0], [len + 0.02, 0], [len + 0.02, 0.35], [-0.02, 0.35]]
      .map(([t, w]) => [x + t * a - w * b, z + t * b + w * a]);
    const hits = (rings) => rings.filter((c) => (toRing(c, x, z) < 1e-6 && toRing(c, u, v) < 1e-6)
      || q.some((p) => insideRing(c, ...p)) || cutRing(q, c)[0] !== q);
    assert.deepEqual(hits(nearby(x, z, u, v)), hits(cuts));
  }
});
