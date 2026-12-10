// Exchange item 024 (life.js): the roundabout at 0|0.
// - On both v3 fixtures, no two cars' bodies overlap on the island over 11 minutes (before, cars still on it at the
//   phase change, mostly stopped at a full exit, were driven through by the next phase's: 37 and 14 overlapping
//   pair-frames);
// - a right turner and a straight-on car from one lane never overlap on the island (each followed only its own way);
// - a car with no conflicting car on the island goes in at its green without waiting.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { body, city, fixture, overlap } from './harness.mjs';
import { phaseAt } from '../../web/src/life.js';

const CAR = 4.4;
const quiet = (name) => {
  const info = console.info;
  console.info = () => {};
  const C = city(fixture(name));
  console.info = info;
  return C;
};
const pairs = (cars) => {
  const B = [...cars].map((c) => body(c.edge, c.d));
  let n = 0;
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) if (overlap(B[i], B[j])) n++;
  return n;
};

for (const name of ['sim-v3-seed7-t288.json.gz', 'sim-v3-seed3-t288.json.gz']) {
  test(`${name}: no two cars overlap on the roundabout`, () => {
    const C = quiet(name), R = C.roads.nodes.find((n) => n.type === 'round');
    let frames = 0, busy = 0;
    C.run(660, () => {
      if (R.box.size > 1) busy++;
      frames += pairs(R.box);
    });
    assert.ok(busy > 100, `the island had two cars or more on it in only ${busy} frames`);
    assert.equal(frames, 0);
  });
}

// One quiet roundabout on the v3 seed 7 fixture: every other car taken off its lanes in, its ways and its lanes out.
const C = quiet('sim-v3-seed7-t288.json.gz'), R = C.roads.nodes.find((n) => n.type === 'round');
const put = (I, mv, d, speed) => {
  const car = { id: -1 - I.edge.cars.length, edge: I.edge, link: I, d, v: 0, speed, choice: mv, cleared: false, stopped: 0, placed: -1 };
  I.edge.cars.push(car);
  I.edge.cars.sort((a, b) => b.d - a.d);
  return car;
};
const lineOf = (I) => I.edge.len - CAR / 2 - 0.3;
const scene = (mine) => { // run with only `mine` near the roundabout
  const edges = [...R.ins.map((L) => L.edge), ...R.ins.flatMap((L) => L.moves.map((m) => m.edge)), ...R.outs.map((L) => L.edge)];
  return (seconds, each) => C.run(seconds, (t) => {
    for (const E of edges) for (let i = E.cars.length - 1; i >= 0; i--) if (!mine.has(E.cars[i])) E.cars.splice(i, 1);
    for (const c of [...R.box]) if (!mine.has(c)) R.box.delete(c);
    each?.(t);
  });
};

test('a right turner and a straight-on car from one lane never overlap on the island', () => {
  const I = R.ins.find((L) => L.moves.some((m) => m.move === 'right') && L.moves.some((m) => m.move === 'straight'));
  assert.ok(I, 'no lane into the roundabout both turns right and goes straight on');
  for (const E of [...R.ins.map((L) => L.edge), ...R.ins.flatMap((L) => L.moves.map((m) => m.edge))]) E.cars.length = 0;
  R.box.clear();
  // A slow right turner at the line, a fast straight-on car close behind it.
  const right = put(I, I.moves.find((m) => m.move === 'right'), lineOf(I) - 1, 9);
  const straight = put(I, I.moves.find((m) => m.move === 'straight'), lineOf(I) - 1 - CAR - 2.5, 16);
  const mine = new Set([right, straight]);
  let worst = 0, both = 0;
  scene(mine)(90, () => {
    worst += pairs(R.box);
    if (R.box.has(right) && R.box.has(straight)) both++;
  });
  assert.ok(both > 0, 'the two were never on the island together');
  assert.equal(worst, 0);
  assert.ok([right, straight].every((c) => !c.edge.node && c.link !== I), 'a car never got round');
});

test('a car with no conflicting car on the island goes in at its green without waiting', () => {
  const I = R.ins.find((L) => L.moves.some((m) => m.move === 'straight'));
  for (const E of [...R.ins.map((L) => L.edge), ...R.ins.flatMap((L) => L.moves.map((m) => m.edge)), ...R.outs.map((L) => L.edge)]) E.cars.length = 0;
  R.box.clear();
  // At a red for it, one car at its line; the island empty when its green comes.
  const mv = I.moves.find((m) => m.move === 'straight'), mine = new Set();
  let car = null, green = null, went = null;
  scene(mine)(150, (t) => {
    const on = phaseAt(R, t).phase.axis === I.axis;
    if (!car && !on) mine.add((car = put(I, mv, lineOf(I) - 1, 12)));
    if (car && on && green === null) green = t;
    if (car?.cleared && went === null) went = t;
  });
  assert.ok(green !== null && went !== null, `green ${green}, went ${went}`);
  assert.ok(went - green <= 0.2, `waited ${(went - green).toFixed(1)} s into its green`);
});
