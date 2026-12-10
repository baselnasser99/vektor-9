// Left turns at lit crossings (ADR-0016 roadmap 1), on the frozen v3 fixtures of seeds 7 and 3 (ADR-0016's baseline):
// main corners run a protected left phase that leads each street's green; a permitted left pulls into the crossing
// and clears when the oncoming cars stop, before the crossing street goes; and the long stops behind waiting left
// turns are gone, without losing throughput or locking a junction.
// Run: node --import ./tests/js/three-loader.mjs --test "tests/js/*.test.mjs"
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { body, city, fixture, overlap } from './harness.mjs';
import { measure } from './traffic_metrics.mjs';
import { phaseAt } from '../../web/src/life.js';

// Measured with traffic_metrics.mjs on main at 355fff5, before this change (10 simulated minutes).
const BEFORE = {
  'sim-v3-seed7-t288.json.gz': { long: 56, leftLong: 46, throughput: 138.0 },
  'sim-v3-seed3-t288.json.gz': { long: 127, leftLong: 86, throughput: 129.0 },
};

// Measured the same way, pinned: traffic must stay exactly as it is until a change means to move it.
// Re-pinned with exchange item 021 (one road in): the three at-grade arrivals and the 24 dirt tracks no longer carry
// cars in and out, so the city holds fewer cars and each main lane carries fewer; in-town cars are 25 % denser to
// make up some of it (life.js TOWN). Before (origin/main at f52f852 to 8ef1e7e): seed 7 { long 6, leftLong 6,
// longest 141.2, throughput 136.7 }, seed 3 { long 16, leftLong 8, longest 124.7, throughput 137.2 }; over150 0,
// stuck none and overlaps 0 on both. One road in, before the denser cars: seed 7 { 4, 4, 0, 106.9, 73.9 }, seed 3
// { 7, 7, 0, 144.1, 65.1 }.
// Re-pinned with exchange item 022 (interchange ramps): the cars for the loops keep to the middle lane past the
// expressway's notches; the crossing where the median ramps meet the boulevard gives the boulevard a 30 s green and
// no left arrow, and a left turn there gives way; a permitted left also sees the cars still coming through a merge
// into a short oncoming lane (life.js feeding: the known overlap at (293, -80) is gone). Before (021, 15fa818):
// seed 7 { long 9, leftLong 9, over150 3, longest 188.5, throughput 81.4 }, seed 3 { long 20, leftLong 20, over150 0,
// longest 135.7, throughput 80.4 }; stuck none and overlaps 0 on both.
// Re-pinned with exchange item 022, step 2 (the East Gate's checkpoint): every car in off the bridge stops 3 to 8 s
// at a booth, which changes when cars arrive in town; on seed 7 that tipped the one-way's T-junction onto the north
// ring road (81|-429) into a lock-up, a left turner starved for 6 min while the ring's cars always took the room
// first. At a crossing without lights the car waiting longest for room in the same lane out now goes first, and at
// lights no car goes in while an oncoming one in the crossing turns into its lane out (293|-80: a left committed in
// the amber and the other way's right, into one lane). Before (022 step 1, 8f344e6): seed 7 { long 12, leftLong 7,
// over150 1, longest 222.2, throughput 87.7 }, seed 3 { long 28, leftLong 12, over150 1, longest 174.6, throughput
// 75.8 }; overlaps 0 and stuck none on both. With the checkpoint alone, seed 7 locked up (6 stuck at 81|-429).
// Re-pinned with exchange item 022, step 3 (in-town trips and smooth merges): the cars in the ring road's bays pull
// out, drive a trip of 300 to 900 m, mostly off the ring, and park again after 10 to 40 s (life.js trips); a car
// comes in from the haze or out of a bay only with room behind it (entering); at a merge a car eases off to slot in
// behind one that goes first, a ramp gives way to the main lane only (two ramps take turns as they come), and a car
// still pulling away on the lane out counts as room; the inbound sweep's wait line comes from its merge (15.70 m, was
// pinned at 24.26 m). Before (022 step 2, 0a1a7cb): seed 7 { long 11, leftLong 7, over150 0, longest 105.9,
// throughput 88.0 }, seed 3 { long 13, leftLong 3, over150 0, longest 140.3, throughput 79.5 }; stuck none and
// overlaps 0 on both.
// Re-pinned with exchange item 022, step 4: straight on along the ring road weighs 1.5 (life.js moveWeight; it was 3,
// and the ring gathered cars); the lights past the inbound sweep's merge (293|-80) give the main street 20 s
// (interchange.js; a crossing without a protected phase now takes its own N.split); at a priority crossing no car goes
// in while a car from another lane, let go, heads for the same lane out (220|0). Before (022 step 3, 7808888): seed 7
// { long 5, leftLong 5, over150 0, longest 120.2, throughput 116.3 }, seed 3 { long 51, leftLong 18, over150 0,
// longest 137.8, throughput 107.4 }; stuck none and overlaps 0 on both.
// Re-pinned with exchange item 024: a car goes onto the roundabout's island only when no car on it holds a way that
// still comes near its own, and follows a car from its own lane on another way (life.js). The old numbers counted
// cars driving through each other at the phase change (37 and 14 overlapping pair-frames at 0|0, which this test's
// overlaps, with a left turner only, did not see). Before (022 step 4, 1241323): seed 7 { long 5, leftLong 4, over150 0,
// longest 144.1, throughput 137.0 }, seed 3 { long 25, leftLong 9, over150 0, longest 107.3, throughput 129.3 };
// stuck none and overlaps 0 on both.
const ORIGIN = {
  'sim-v3-seed7-t288.json.gz': { long: 16, leftLong: 11, over150: 0, longest: 148.9, stuck: [], throughput: 132.4, overlaps: 0 },
  'sim-v3-seed3-t288.json.gz': { long: 15, leftLong: 6, over150: 0, longest: 118.1, stuck: [], throughput: 119.3, overlaps: 0 },
};

for (const [name, base] of Object.entries(BEFORE)) {
  describe(name, () => {
    let C, failed, m, leads;
    const committed = [], conflicts = [], overlaps = [];
    before(() => {
      failed = [];
      const assertion = console.assert, info = console.info;
      console.assert = (ok, ...msg) => ok || failed.push(msg.join(' '));
      console.info = () => {};
      try {
        C = city(fixture(name));
      } finally {
        console.assert = assertion;
        console.info = info;
      }
      const lit = C.roads.nodes.filter((N) => N.type === 'signal');
      leads = lit.filter((N) => N.lead);
      const seen = new Set(), inside = new Map(lit.map((N) => [N, new Set()]));
      m = measure(C, 600, (t) => {
        for (const N of lit) {
          const { phase } = phaseAt(N, t);
          for (const I of N.ins) { // cars committing to the crossing while a protected left phase runs
            const f = I.edge.cars[0];
            if (!f?.cleared || seen.has(f)) continue;
            seen.add(f);
            if (phase.left && f.choice.move !== 'left') committed.push(`${N.key} ${f.choice.move} at ${t.toFixed(1)} s`);
          }
          const was = inside.get(N);
          for (const c of N.box) {
            if (was.has(c)) continue; // entering now: no left turn from the other street may still be in it
            const across = [...N.box].filter((b) => b !== c && b.choice.move === 'left' && b.edge.from.axis !== c.edge.from.axis);
            if (across.length) conflicts.push(`${N.key} at ${t.toFixed(1)} s`);
          }
          inside.set(N, new Set(N.box));
          const box = [...N.box];
          for (let i = 0; i < box.length; i++) for (let j = i + 1; j < box.length; j++) {
            const [a, b] = [box[i], box[j]];
            if ((a.choice.move === 'left' || b.choice.move === 'left') && overlap(body(a.edge, a.d), body(b.edge, b.d))) overlaps.push(`${N.key} at ${t.toFixed(1)} s`);
          }
        }
      });
    });

    test('the self-checks pass: every lane usable', () => assert.deepEqual(failed, []));

    test('main corners lead with a protected left phase; during it no straight or right turn has green or goes', () => {
      assert.ok(leads.length >= 8, `only ${leads.length} main corners with a leading left phase`);
      for (const N of C.roads.nodes.filter((n) => n.phases?.some((p) => p.left))) {
        for (const p of N.phases.filter((q) => q.left)) assert.deepEqual([...p.moves], ['left'], `${N.key}: a protected left phase lets other moves go`);
      }
      assert.deepEqual(committed.slice(0, 5), [], `${committed.length} cars went straight or right during a protected left phase`);
    });

    test('a car clearing a left turn never meets the crossing street in the crossing', () => {
      assert.deepEqual(conflicts.slice(0, 5), [], `${conflicts.length} cars entered a crossing with a left turn from the other street in it`);
      assert.deepEqual(overlaps.slice(0, 5), [], `${overlaps.length} frames with a turning car's body overlapping another in a crossing`);
    });

    test('no junction locks up in 10 minutes', () => assert.deepEqual(m.stuck, []));

    test('the numbers equal the pinned ones (ORIGIN)', () => {
      const now = { ...m, longest: +m.longest.toFixed(1), throughput: +m.throughput.toFixed(1), overlaps: overlaps.length };
      assert.deepEqual(now, ORIGIN[name]);
    });

    // Throughput is held to ORIGIN's, not BEFORE's: that was measured with 27 roads feeding cars into the city; since
    // 021 it has one.
    test('long stops behind left turns down at least 75%, all long stops at least halved, throughput within 5% of the pinned', () => {
      console.log(`${name}: ${JSON.stringify({ ...m, longest: +m.longest.toFixed(1), throughput: +m.throughput.toFixed(1) })}`);
      assert.ok(m.leftLong <= base.leftLong * 0.25, `${m.leftLong} long stops behind left turns (before: ${base.leftLong})`);
      assert.ok(m.long <= base.long * 0.5, `${m.long} long stops (before: ${base.long})`);
      assert.ok(m.throughput >= ORIGIN[name].throughput * 0.95, `throughput ${m.throughput.toFixed(1)} cars/h a lane (pinned: ${ORIGIN[name].throughput})`);
    });
  });
}
