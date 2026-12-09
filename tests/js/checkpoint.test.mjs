// The East Gate's checkpoint (exchange item 022, step 2: desert.js checkpointLanes, life.js), on the full city (the
// v3 seed 7 fixture: the interchange's two lanes in) and a young one (the seed 11 v8 fixture at tick 0, its extent
// on the v4 seed 7 tiles: the young link's two), over five simulated minutes after one of warm-up:
// - the three booth lanes are joined at both ends; every lane in off the bridge leads into them, each booth lane on
//   into one lane to the city;
// - every car that goes through a booth stood on its stop line for its whole check (life.js checkTime, 3 to 8 s);
// - none goes past its arm unless the arm is fully up;
// - outbound cars pass under the canopy without stopping;
// - in the merge past the canopy no two cars overlap;
// - the queue at the booths stays short: at most 8 cars (51 m) on any booth lane or lane in. The bridge brings in 7 to
//   11 cars a minute and the booths take about 18 (a check, the arm's lift, the next car pulling up), so a longer
//   queue would mean the booths no longer keep up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { body, city, fixture, on, overlap } from './harness.mjs';
import { checkTime } from '../../web/src/life.js';
import { gate } from '../../web/src/landform.js';

const base = fixture('sim-v4-seed7-t4032.json.gz'), stages = fixture('landmark-stages-seed11-v8.json.gz');
const young = { ...base, ...(({ tick, extent, plan }) => ({ tick, extent, plan }))(stages.find((s) => s.tick === 0)) };
const CAR = 4.4;

for (const [name, snap] of [['full city (v3 seed 7)', fixture('sim-v3-seed7-t288.json.gz')], ['young city (seed 11, tick 0)', young]]) {
  const info = console.info;
  console.info = () => {};
  const C = city(snap);
  console.info = info;
  const { nodes, links } = C.roads, booths = nodes.filter((N) => N.type === 'booth'), A = nodes.find((N) => N.booths), B = booths[0]?.outs[0].end;
  const G = gate(C.layout.hi);

  test(`${name}: three booth lanes, joined at both ends`, () => {
    assert.equal(booths.length, 3);
    assert.ok(A.ins.length >= 2 && A.ins.every((I) => I.moves.length === 3), 'every lane in leads into all three booth lanes');
    for (const S of booths) {
      const [L, X] = [S.ins[0], S.outs[0]];
      assert.ok(L.start === A && X.end === B, 'from the split to the merge');
      assert.equal(X.moves.length, 1, 'each booth lane on into one lane to the city');
    }
  });

  const seen = new Map(), short = [], early = [], stopped = [], overlaps = [];
  let longest = 0, through = 0;
  const outbound = links.filter((L) => L.out === 'sink' && L.axis === 'x' && L.dir > 0);
  C.run(60);
  C.run(300, (t) => {
    for (const S of booths) {
      for (const c of S.box) if (!seen.has(c)) { // just let go from its line
        seen.set(c, t);
        through++;
        const need = checkTime({ id: c.id, visits: c.visits - 1 });
        if (t - c.checkFrom + 0.15 < need) short.push(`${S.key}: ${(t - c.checkFrom).toFixed(1)} s of ${need.toFixed(1)}`);
      }
      const X = S.outs[0]; // past its arm (on the lane beyond its stop line) while it was not up: only the car it lifted for
      for (const c of [...S.box, ...X.edge.cars.filter((f) => f.d < CAR / 2 + 0.5)]) if (S.arm < 1 && c !== S.lift) early.push(`${S.key} at ${t.toFixed(1)} s`);
      longest = Math.max(longest, S.ins[0].edge.cars.length);
    }
    for (const c of seen.keys()) if (!booths.some((S) => S.box.has(c))) seen.delete(c);
    for (const I of A.ins) longest = Math.max(longest, I.edge.cars.filter((c) => c.v < 0.5 && I.edge.len - c.d < 60).length);
    for (const L of outbound) for (const c of L.edge.cars) {
      const [x] = on(L.edge, c.d);
      if (x > G && x < G + 45 && c.v < 0.3) stopped.push(`at ${x.toFixed(1)}`);
    }
    const box = [...B.box];
    for (let i = 0; i < box.length; i++) for (let j = i + 1; j < box.length; j++) if (overlap(body(box[i].edge, box[i].d), body(box[j].edge, box[j].d))) overlaps.push(t.toFixed(1));
  });

  test(`${name}: every car through stood its whole check, behind its arm till it was up`, () => {
    assert.ok(through > 20, `${through} cars through the booths`);
    assert.deepEqual(short, []);
    assert.deepEqual(early, []);
  });
  test(`${name}: outbound cars pass without stopping; no overlap in the merge past the canopy`, () => {
    assert.deepEqual(stopped, []);
    assert.deepEqual(overlaps, []);
  });
  test(`${name}: the queue at the booths stays short`, () => assert.ok(longest <= 8, `${longest} cars`));
}
