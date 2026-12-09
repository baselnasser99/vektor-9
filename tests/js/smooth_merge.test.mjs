// Smooth merging (exchange item 022, step 3: life.js merging, slot), at every free merge with two or more lanes in
// on the v3 seed 7 fixture (the ramp feet, the interchange's widening, the East Gate's split and merge B), each
// emptied in turn, over 20 simulated seconds:
// - a car with a gap in the other lane goes through without stopping: one car arriving at 10 m/s, the other lane's
//   next car 70 m further back (none on a shorter lane);
// - a ramp car arriving just after a car on the main lane slots in behind it without stopping, where the lane out
//   takes a car whole (the sweep's foot, 6.5 m short of the lights at 293|-80, is part of their queue);
// - no two cars overlap at any free merge, in either case.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { body, city, fixture, overlap } from './harness.mjs';

const CAR = 4.4;
const info = console.info;
console.info = () => {};
const C = city(fixture('sim-v3-seed7-t288.json.gz'));
console.info = info;
const merges = C.roads.nodes.filter((N) => N.type === 'free' && N.ins.length > 1);
const lineOf = (I) => I.edge.len - CAR / 2 - 0.3 - (I.hold ?? 0); // where a car's centre stands at lane I's wait line
function empty(N) {
  for (const E of [...N.ins.map((I) => I.edge), ...N.ins.flatMap((I) => I.moves.map((m) => m.edge)), ...N.outs.map((O) => O.edge)]) E.cars.length = 0;
  N.box.clear();
}
function put(I, O, d, v, watch = false) {
  const car = { id: -1, edge: I.edge, link: I, d, v, speed: 12, choice: I.moves.find((m) => m.out === O), cleared: false, stopped: 0, placed: -1, watch };
  I.edge.cars.push(car);
  I.edge.cars.sort((a, b) => b.d - a.d);
  return car;
}
function overlapsAt(N) {
  const bodies = [...N.ins.flatMap((I) => I.edge.cars.filter((x) => I.edge.len - x.d < 40).map((x) => body(I.edge, x.d))),
    ...N.ins.flatMap((I) => I.moves.flatMap((m) => m.edge.cars.map((x) => body(m.edge, x.d)))),
    ...N.outs.flatMap((O) => O.edge.cars.filter((x) => x.d < 15).map((x) => body(O.edge, x.d)))];
  let n = 0;
  for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) if (overlap(bodies[i], bodies[j])) n++;
  return n;
}
// Runs a scenario at N: cars put by `setup`; returns the cars of `watch` that stopped before they were in the merge.
// Other cars of the running city that come onto the merge's lanes in meanwhile are taken off, so the scenario's gap
// stays as set.
function run(N, setup) {
  empty(N);
  const mine = new Set(setup()), watch = [...mine].filter((x) => x.watch), stopped = new Set(), inside = new Set();
  let worst = 0;
  C.run(20, () => {
    for (const I of N.ins) for (let i = I.edge.cars.length - 1; i >= 0; i--) if (!mine.has(I.edge.cars[i])) I.edge.cars.splice(i, 1);
    worst = Math.max(worst, overlapsAt(N));
    for (const x of watch) {
      if (N.box.has(x) || !N.ins.some((I) => I.edge.cars.includes(x))) inside.add(x);
      if (!inside.has(x) && x.v < 0.3) stopped.add(x);
    }
  });
  return { stopped: watch.filter((x) => stopped.has(x)).length, missed: watch.filter((x) => !inside.has(x)).length, worst };
}

test('a car with a gap in the other lane goes through without stopping; no overlap', () => {
  assert.ok(merges.length >= 8, `${merges.length} free merges`);
  const wrong = [];
  for (const N of merges) for (const I of N.ins) {
    const O = I.moves[0].out, others = N.ins.filter((J) => J !== I && J.moves.some((m) => m.out === O));
    const r = run(N, () => {
      const cars = [put(I, O, Math.max(1, lineOf(I) - 30), 10, true)];
      for (const J of others) if (lineOf(J) > 100) cars.push(put(J, O, lineOf(J) - 100, 10)); // on a shorter lane none: the gap is the lane
      return cars;
    });
    if (r.stopped || r.missed || r.worst) wrong.push(`${N.key} in ${N.ins.indexOf(I)}: ${JSON.stringify(r)}`);
  }
  assert.deepEqual(wrong, []);
});

test('a ramp car just behind a main-lane car slots in after it without stopping; no overlap', () => {
  const wrong = [];
  let tried = 0;
  for (const N of merges) {
    const R = N.ins.find((I) => I.ramp), M = N.ins.find((I) => !I.ramp), O = R?.moves[0].out;
    if (!R || !M || !M.moves.some((m) => m.out === O) || O.edge.len < 2 * CAR) continue;
    tried++;
    const r = run(N, () => {
      return [put(M, O, Math.max(1, lineOf(M) - 12), 10), // at its line in about a second
        put(R, O, Math.max(1, lineOf(R) - 30), 10, true)]; // in three: before 022 step 3 it stood at its line
    });
    if (r.stopped || r.missed || r.worst) wrong.push(`${N.key}: ${JSON.stringify(r)}`);
  }
  assert.ok(tried >= 2, `${tried} ramp merges whose lane out takes a car whole`);
  assert.deepEqual(wrong, []);
});
