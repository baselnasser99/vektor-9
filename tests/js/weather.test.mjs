import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rainAmount } from '../../web/src/atmosphere.js';

const ticksPerSlot = 36;

test('rain never falls in adjacent three-hour slots', () => {
  for (let seed = 0; seed < 100; seed++) {
    let previous = 0;
    for (let slot = 0; slot < 256; slot++) {
      const amount = rainAmount({ seed, tick: slot * ticksPerSlot });
      assert.ok(!previous || !amount, `adjacent showers at seed ${seed}, slot ${slot}`);
      previous = amount;
    }
  }
});

test('about one in seven slots is wet across many seeds', () => {
  const seeds = 256, slots = 512;
  let wet = 0;
  for (let seed = 0; seed < seeds; seed++) {
    for (let slot = 0; slot < slots; slot++) {
      if (rainAmount({ seed, tick: slot * ticksPerSlot }) > 0) wet++;
    }
  }
  const share = wet / (seeds * slots);
  assert.ok(Math.abs(share - 1 / 7) < 0.005, `wet share ${share}`);
});

test('the seed and tick reproduce the same intensity throughout a slot, independent of query order', () => {
  const samples = Array.from({ length: 112 }, (_, i) => ({ seed: 11, tick: i * ticksPerSlot }));
  const amounts = samples.map(rainAmount);
  assert.ok(amounts.some((a) => a > 0) && amounts.includes(0));
  for (let i = samples.length - 1; i >= 0; i--) {
    const { seed, tick } = samples[i];
    assert.equal(rainAmount({ seed, tick }), amounts[i]);
    assert.equal(rainAmount({ seed, tick: tick + ticksPerSlot - 1 }), amounts[i]);
  }
});
