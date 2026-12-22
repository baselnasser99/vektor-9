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

import { builtDistance } from '../../web/src/desert.js';

test('row lookup matches every open rectangle, including holes and points beyond the city', () => {
  const rand = rng(91), cross = [-44, -22, -5, 8, 21, 59].map((c) => ({ c }));
  for (let i = 0; i < 40; i++) {
    const extent = Array.from({ length: 25 }, () => rand() < i / 39 ? 0 : -1);
    const near = builtDistance({ cross, extent });
    for (let k = 0; k < 200; k++) {
      const x = k < 6 ? cross[k].c : rand() * 240 - 120, z = rand() * 240 - 120;
      let d = Infinity;
      extent.forEach((open, j) => {
        if (open < 0) return;
        const a = j % 5, b = Math.floor(j / 5);
        d = Math.min(d, Math.hypot(Math.max(cross[a].c - x, 0, x - cross[a + 1].c), Math.max(cross[b].c - z, 0, z - cross[b + 1].c)));
      });
      const noise = 14 * Math.sin(x * 0.019 + 1.3) * Math.cos(z * 0.023) + 7 * Math.sin((x - z) * 0.047) + 4 * Math.sin((x + 2 * z) * 0.11);
      assert.equal(near(x, z), d === 0 ? 0 : Math.max(0.01, d + noise * Math.min(1, d / 40)));
    }
  }
});
