// The interchange's ramps (exchange item 022), on the frozen v3 fixtures of seeds 7 and 3:
// - every ramp lane (interchange.js lanes with their own points) is joined at both ends, in the graph both ways
//   round, and carries cars;
// - over 10 simulated minutes (ramp_ends.mjs) no ramp end holds its cars long. The bounds: a mean wait under 45 s at
//   every end (two thirds of the 67 s cycle at the crossing where the median ramp comes down, so a car arriving at
//   random waits out one red and goes); no wait as long as 150 s (ADR-0016 counts those apart as the worst long
//   stops); and the median ramp's queue at its lights at most 12 cars (77 m), keeping it off the ramp's upper half
//   (106 m from the stop line to the expressway). On 15fa818 that end had a mean wait of 64 and 61 s, waits up to
//   159 s, and queues of 16 and 12 cars, back up the ramp to the deck: a car waiting there for its left arrow held
//   every car behind it through the whole green.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { city, fixture } from './harness.mjs';
import { rampEnds } from './ramp_ends.mjs';

for (const name of ['sim-v3-seed7-t288.json.gz', 'sim-v3-seed3-t288.json.gz']) {
  const quiet = console.info;
  console.info = () => {};
  const C = city(fixture(name));
  console.info = quiet;
  const lanes = C.roads.links.filter((L) => L.pts);

  test(`${name}: every ramp lane joined at both ends`, () => {
    assert.ok(lanes.length >= 6, `${lanes.length} ramp lanes`); // four ramps and two median ramps, more with slip roads (split at their forks)
    for (const L of lanes) {
      const at = L.pts[0].map((v) => v.toFixed(0)).join(',');
      assert.ok(L.start && L.end, `ramp lane from ${at}: a node at each end`);
      assert.ok(L.start.outs.includes(L) && L.end.ins.includes(L), `ramp lane from ${at}: in its nodes' lists`);
      assert.ok((L.moves ?? []).length > 0, `ramp lane from ${at}: leads on`);
    }
  });

  test(`${name}: no ramp end holds its cars long`, () => {
    const ends = rampEnds(C, 600), wrong = [];
    for (const e of ends) {
      if (e.through === 0) wrong.push(`${e.at}: no car through`);
      if (e.meanWait >= 45) wrong.push(`${e.at}: mean wait ${e.meanWait} s`);
      if (e.maxWait >= 150) wrong.push(`${e.at}: a wait of ${e.maxWait} s`);
      if (e.into === 'signal' && e.queue > 12) wrong.push(`${e.at}: a queue of ${e.queue} cars at its lights`);
    }
    assert.deepEqual(wrong, []);
  });
}
