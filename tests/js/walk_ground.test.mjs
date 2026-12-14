// The walking network's ground heights (people.js network ground: paving 0.18, roadway 0, a boulevard median 0.28, a
// landed loop's crossing at road height) at 200,000 fixed points over each frozen fixture, as a SHA-256. ground runs for
// every walker every frame, so it is written without allocating; this pins that it still gives the same heights as the
// version it replaced (recorded on main @ 2ddee65).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { city, fixture } from './harness.mjs';

const HEIGHTS = { // the v4 day-14 city with the interchange; seed 11 at tick 1440 on v8, with an extent
  'sim-v4-seed7-t4032.json.gz': '2d940713f3c09283a8f276154fbbb5cd3ad00f939b6bd9f59b364f5a8ae1add3',
  'sim-v8-seed11-edge.json.gz': '160ce73a5ea2ca3126f6279ca376bddd15143a6129a0e9d428aa44d193e51780',
};

for (const [name, want] of Object.entries(HEIGHTS)) {
  test(`walk ground heights unchanged on ${name}`, () => {
    const { layout, net } = city([fixture(name)].flat().at(-1)), half = layout.span / 2 + 20, out = new Float64Array(200000);
    let s = 12345; // a fixed sequence of points (LCG), so the sample never changes
    const next = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32) * 2 * half - half;
    for (let i = 0; i < out.length; i++) out[i] = net.ground(next(), next());
    const got = createHash('sha256').update(new Uint8Array(out.buffer)).digest('hex');
    assert.equal(got, want);
  });
}
