// Exchange item 022, step 4 (life.js, interchange.js), on the v3 seed 7 fixture:
// - at a priority crossing (under the median ramps) two side-street lanes turning into the same lane out never go
//   together: the regression for 220|0, where two one-way lanes both turned right into one avenue lane and overlapped;
// - a crossing's own green (N.split) is honoured at crossings without a protected phase: the lights past the inbound
//   sweep's merge (293|-80) give the main street 20 s; every other such crossing keeps 15 s;
// - cars pick their next move by moveWeight: straight on along the ring road RING_STRAIGHT, elsewhere 3, a turn 1.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { body, city, fixture, overlap } from './harness.mjs';
import { RING_STRAIGHT, moveWeight } from '../../web/src/life.js';

const CAR = 4.4;
const info = console.info;
console.info = () => {};
const C = city(fixture('sim-v3-seed7-t288.json.gz'));
console.info = info;
const { nodes, links } = C.roads;

const lineOf = (I) => I.edge.len - CAR / 2 - 0.3 - (I.hold ?? 0);
function put(I, O, d, v) {
  const car = { id: -1, edge: I.edge, link: I, d, v, speed: 10, choice: I.moves.find((m) => m.out === O), cleared: false, stopped: 0, placed: -1 };
  I.edge.cars.push(car);
  I.edge.cars.sort((a, b) => b.d - a.d);
  return car;
}

test('at a priority crossing, two side-street lanes into the same lane out never go together', () => {
  let tried = 0;
  const wrong = [];
  for (const N of nodes.filter((n) => n.type === 'priority')) {
    const side = N.ins.filter((I) => I.kind !== 'avenue' && I.kind !== 'boulevard');
    for (const [I, J] of side.flatMap((I, i) => side.slice(i + 1).map((J) => [I, J]))) for (const O of N.outs) {
      if (!I.moves.some((m) => m.out === O) || !J.moves.some((m) => m.out === O)) continue;
      tried++;
      for (const E of [...N.ins.map((L) => L.edge), ...N.ins.flatMap((L) => L.moves.map((m) => m.edge)), ...N.outs.map((L) => L.edge)]) E.cars.length = 0;
      N.box.clear();
      const pair = [put(I, O, lineOf(I) - 1, 0), put(J, O, lineOf(J) - 1, 0)], mine = new Set(pair); // both standing at their lines
      let worst = 0;
      C.run(15, () => {
        for (const L of N.ins) for (let i = L.edge.cars.length - 1; i >= 0; i--) if (!mine.has(L.edge.cars[i])) L.edge.cars.splice(i, 1); // the avenue empty
        const near = [...[...N.box].map((c) => body(c.edge, c.d)), ...O.edge.cars.filter((c) => c.d < 15).map((c) => body(O.edge, c.d))];
        for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) if (overlap(near[i], near[j])) worst++;
      });
      if (worst) wrong.push(`${N.key}: ${worst} overlapping pairs`);
      if (pair.some((c) => N.ins.some((L) => L.edge.cars.includes(c)))) wrong.push(`${N.key}: a car never went`);
    }
  }
  assert.ok(tried > 0, 'no priority crossing with two side lanes into one lane out');
  assert.deepEqual(wrong, []);
});

test('N.split holds at crossings without a protected phase: 20 s past the inbound sweep, 15 s everywhere else', () => {
  const merge = nodes.find((n) => n.type === 'free' && n.ins.some((I) => I.ramp && I.pts) && n.outs[0]?.end?.split?.z?.[0] === 20);
  assert.ok(merge, 'no merge leading to lights with a 20 s main-street green');
  const below = merge.outs[0].end;
  assert.equal(below.type, 'signal');
  assert.deepEqual(below.phases.filter((p) => !p.left).map((p) => [p.axis, p.green]).sort(), [['x', 15], ['z', 20]]);
  for (const N of nodes.filter((n) => n.type === 'signal' && n !== below && !n.split)) {
    for (const p of N.phases) if (!p.left) assert.equal(p.green, N.kinds[p.axis] ? 15 : 12, `${N.key} ${p.axis}`);
  }
});

test('cars pick their moves by moveWeight: straight on along the ring RING_STRAIGHT, elsewhere 3, a turn 1', () => {
  const ring = links.find((L) => L.kind === 'ring' && L.moves?.some((m) => m.move === 'straight') && L.moves.length > 1);
  const street = links.find((L) => L.kind === 'street' && !L.out && L.moves?.some((m) => m.move === 'straight' && m.out.share === undefined));
  assert.equal(moveWeight(ring, ring.moves.find((m) => m.move === 'straight')), RING_STRAIGHT);
  assert.equal(moveWeight(street, street.moves.find((m) => m.move === 'straight')), 3);
  assert.equal(moveWeight(ring, ring.moves.find((m) => m.move !== 'straight')), 1);
  // In the running city, cars that are not on a trip enter ring lanes and go straight on as often as the weights say.
  const where = new Map();
  let expected = 0, observed = 0, n = 0;
  C.run(300, () => {
    for (const L of links) for (const c of L.edge.cars) {
      if (where.get(c) === L) continue;
      where.set(c, L);
      if (L.kind !== 'ring' || c.trips !== undefined || !c.choice || L.moves.length < 2) continue;
      const w = L.moves.map((m) => moveWeight(L, m)), total = w.reduce((a, b) => a + b, 0);
      expected += w[L.moves.findIndex((m) => m.move === 'straight')] / total || 0;
      observed += c.choice.move === 'straight' ? 1 : 0;
      n++;
    }
  });
  assert.ok(n > 200, `${n} entries`);
  assert.ok(Math.abs(observed - expected) / n < 0.05, `straight on ${(observed / n).toFixed(3)} of entries against ${(expected / n).toFixed(3)} expected`);
});
