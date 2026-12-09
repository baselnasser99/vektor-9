// In-town trips (exchange item 022, step 3: life.js trips): cars in the ring road's bays wait their dwell, pull out
// once the lane has room, drive a trip and park again in a free bay. On the full city (the v3 seed 7 fixture) and two
// young ones (the seed 11 v8 extents on the v4 seed 7 tiles: at tick 288 the city has no ring road and so no bays;
// at tick 1296 its first ring blocks have six), over five simulated minutes (after 30 s on the full city):
// - no car pulls out unless every car behind it on the lane has its safe gap (life.js safeGap), and none behind it
//   stops while the car that pulled out ahead of it is moving;
// - a car pulling into a bay holds up the car behind it for a moment at most (BOUND);
// - a bay holds one car at most; a parked car is on no lane; every trip car is either parked, sliding into its bay,
//   or on exactly one lane, so moving plus parked stays the same;
// - the same snapshot and time give the same trips.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { city, fixture } from './harness.mjs';
import { safeGap } from '../../web/src/life.js';

const CAR = 4.4, BOUND = 2; // s the car behind a car pulling into a bay may stand for it
const base = fixture('sim-v4-seed7-t4032.json.gz'), stages = fixture('landmark-stages-seed11-v8.json.gz');
const young = (tick) => ({ ...base, ...(({ tick: k, extent, plan }) => ({ tick: k, extent, plan }))(stages.find((s) => s.tick === tick)) });
const quiet = (f) => {
  const info = console.info;
  console.info = () => {};
  try {
    return f();
  } finally {
    console.info = info;
  }
};

function watch(snap, warm = 30) {
  const C = quiet(() => city(snap)), { cars, spots } = C.trips, edges = C.roads.links.flatMap((L) => [L.edge, ...(L.moves ?? []).map((m) => m.edge)]);
  const tripper = new Set(cars), watched = [], held = new Map();
  const out = { C, cars, spots, pulledOut: 0, parkedAgain: 0, rule: [], braked: [], longestHold: 0, twice: [], lost: [] };
  C.run(warm);
  const was = new Map(cars.map((c) => [c, c.state]));
  let before = new Map(); // each car on a lane at the end of the last step: [edge, d, v] (a car pulls out on these)
  C.run(300, (t) => {
    const now = new Map();
    for (const E of edges) for (const c of E.cars) now.set(c, [E, c.d, c.v]);
    const on = new Map();
    for (const E of edges) for (const c of E.cars) if (tripper.has(c)) on.set(c, (on.get(c) ?? 0) + 1);
    for (const c of cars) {
      const lanes = on.get(c) ?? 0, off = c.state === 'parked' || c.state === 'glide';
      if (off ? lanes !== 0 : lanes !== 1) out.lost.push(`car ${c.id} ${c.state} on ${lanes} lanes at ${t.toFixed(1)} s`);
      if (was.get(c) !== c.state) {
        if (c.state === 'out') { // just pulled out: the car behind it on its lane, and the gap it had when it went
          out.pulledOut++;
          const E = c.edge, f = E.cars[E.cars.indexOf(c) + 1], [F, d, v] = before.get(f) ?? [];
          // How far behind the bay it was then: on this lane, on the way into it, or on the lane before that way.
          const into = F?.link?.moves?.find((m) => m.out.edge === E)?.edge;
          const back = F === E ? c.spot.d - d : F?.next === E ? F.len - d + c.spot.d : into ? F.len - d + into.len + c.spot.d : Infinity;
          if (f && back - CAR < safeGap(v) - 1e-9) out.rule.push(`car ${c.id}: ${(back - CAR).toFixed(1)} m behind at ${v.toFixed(1)} m/s`);
          if (f) watched.push({ c, f, E, until: t + 8 });
        }
        if (c.state === 'parked') out.parkedAgain++;
        was.set(c, c.state);
      }
    }
    for (const w of watched) { // the car behind one that pulled out never stops while it moves on ahead
      if (t > w.until || w.c.edge !== w.E || w.f.edge !== w.E || w.E.cars[w.E.cars.indexOf(w.c) + 1] !== w.f) continue;
      if (w.c.v > 0.3 && w.f.v < 0.3) out.braked.push(`car ${w.f.id} stopped behind car ${w.c.id} pulling out, at ${t.toFixed(1)} s`);
    }
    for (const E of edges) E.cars.forEach((f, i) => { // stands behind a car slowing into its bay (not one held in a queue)
      const p = E.cars[i - 1], q = E.cars[i - 2];
      const forBay = p?.state === 'in' && (!q || q.d - p.d - CAR > 6);
      const s = forBay && f.v < 0.3 ? (held.get(f) ?? 0) + 0.1 : 0;
      held.set(f, s);
      out.longestHold = Math.max(out.longestHold, s);
    });
    for (const S of spots) {
      const n = cars.filter((c) => c.spot === S && c.state !== 'driving').length;
      if (n > 1 || (S.car && S.car.spot !== S)) out.twice.push(`spot at ${S.d.toFixed(1)} m: ${n} cars at ${t.toFixed(1)} s`);
    }
    before = now;
  });
  return out;
}

describe('trips on the full city (v3 seed 7)', () => {
  const w = watch(fixture('sim-v3-seed7-t288.json.gz'));
  test('cars park in the bays and drive from them', () => {
    assert.ok(w.spots.length > 300, `${w.spots.length} bays`);
    assert.ok(w.cars.length > 150, `${w.cars.length} trip cars`);
    assert.ok(w.pulledOut > 50 && w.parkedAgain > 20, `${w.pulledOut} pulled out, ${w.parkedAgain} parked again`);
  });
  test('no car pulls out without room: every car behind has its safe gap, and none has to stop for it', () => {
    assert.deepEqual(w.rule, []);
    assert.deepEqual(w.braked.slice(0, 5), []);
  });
  test(`a car pulling into a bay holds the car behind ${BOUND} s at most`, () => assert.ok(w.longestHold <= BOUND, `${w.longestHold.toFixed(1)} s`));
  test('one car to a bay at most; every trip car parked or on exactly one lane, so moving plus parked stays the same', () => {
    assert.deepEqual(w.twice.slice(0, 5), []);
    assert.deepEqual(w.lost.slice(0, 5), []);
  });
});

test('trips are deterministic: the same snapshot and time give the same trips', () => {
  const where = () => {
    const C = quiet(() => city(fixture('sim-v3-seed7-t288.json.gz')));
    C.run(120);
    return C.trips.cars.map((c) => `${c.id}:${c.state}:${c.trips}:${c.edge.link?.at ?? c.edge.node?.key}:${c.d.toFixed(3)}`).join(',');
  };
  assert.equal(where(), where());
});

describe('trips in the young city (seed 11 extents)', () => {
  test('tick 288: no ring road yet, so no bays and no trip cars; traffic runs as before', () => {
    const C = quiet(() => city(young(288)));
    assert.equal(C.trips.spots.length, 0);
    assert.equal(C.trips.cars.length, 0);
    C.run(60);
  });
  const w = watch(young(1296), 0); // from the start: its two trip cars pull out within the first minute
  test('tick 1296: its first bays hold trip cars, which pull out with the same rules', () => {
    assert.ok(w.spots.length > 0 && w.cars.length > 0, `${w.spots.length} bays, ${w.cars.length} trip cars`);
    assert.ok(w.pulledOut > 0, 'no car pulled out');
    assert.deepEqual([...w.rule, ...w.braked, ...w.twice, ...w.lost].slice(0, 5), []);
    assert.ok(w.longestHold <= BOUND, `${w.longestHold.toFixed(1)} s`);
  });
});
