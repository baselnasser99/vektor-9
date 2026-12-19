import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera } from 'three';
import { city, fixture } from './harness.mjs';
import { people } from '../../web/src/people.js';

test('door visits and kerb service share the traffic clock', { timeout: 120000 }, () => {
  const old = globalThis.location;
  try {
    globalThis.location = { search: '' };
    const snap = process.env.SNAPSHOT ? JSON.parse(readFileSync(process.env.SNAPSHOT)) : fixture('sim-v4-seed7-t4032.json.gz');
    const { streets, layout, roads, run } = city(snap);
    const camera = new PerspectiveCamera();
    camera.position.set(115, 2, 84);
    let t = 0, update, live, illegal = 0, inside = 0;
    let faceSamples = 0, crossed = 0;
    const stops = new Set(), times = [], events = { entry: 0, exit: 0, pickup: 0, drop: 0 };
    const observe = (event, p) => {
      if (event === 'crowd') { live = p; return; }
      assert.equal(p.fade, 1, event);
      if (event === 'entry') assert.ok(p.lastStep);
      if (event === 'entry' || event === 'exit') {
        const tile = snap.tiles[layout.tileAt(p.ux) + layout.tileAt(p.uz) * layout.n];
        assert.ok(tile.on && ['market', 'house'].includes(tile.k));
      }
      if (event === 'pickup' || event === 'drop') {
        assert.equal(p.transfer.leaving, event === 'drop');
        const r = p.ride ?? p.trip.request;
        const { car, L, d } = r;
        if (car.type !== 'taxi' || car.edge !== L.edge || Math.abs(car.d - d) > 0.2 || car.v ||
            L.walks?.length || L.pts || L.k !== L.n - 1 || d < 15 || d > car.edge.len - 13) illegal++;
      }
      if (Math.hypot(p.ux - 115, p.uz - 84) > 300) return;
      if (events[event]++ < 2) console.log(event, t.toFixed(1), p.ux.toFixed(2), p.uz.toFixed(2));
    };
    people({ ...streets, snap, layout, camera, controls: { target: { x: 121, z: -13.5 } }, observe, warp: (x, z, out) => out.fill(0),
      clock: () => t, onFrame: (fn) => { update = fn; } });
    run(180, (now) => {
      t = now;
      const start = performance.now();
      update(0.1);
      if (t > 3) times.push(performance.now() - start);
      for (const L of roads.links) for (const c of L.edge.cars) {
        if (!c.ride?.arrived || c.v || stops.has(c.ride)) continue;
        stops.add(c.ride);
        if (L !== c.ride.L || c.d < 15 || c.d > L.edge.len - 13 || L.pts || L.walks?.length ||
            layout.roadTiles?.some(([x, z]) => Math.abs(x - c.at.x) < 40 && Math.abs(z - c.at.z) < 40)) illegal++;
      }
      for (const p of live) if (p.trip || (p.mode === 'walk' && !p.bridge && !p.seat?.door)) {
        if (p.trip) assert.equal(p.fade, 1, 'local visits stay full size');
        if (p.mode === 'board') {
          assert.ok(p.transfer && !p.transfer.leaving);
          assert.equal(p.ride.car.v, 0);
          assert.equal(p.ride.car.d, p.ride.d);
        }
        // Independently test the rendered shoulder envelope, not just the route centre.
        if (p.dist <= 450 && !p.lastStep && !p.transfer && p.floor === undefined) {
          const r = 0.279 * 1.24 * p.look.build + 0.05;
          const i = layout.tileAt(p.x), j = layout.tileAt(p.z), k = snap.tiles[j * layout.n + i].k;
          const face = p.trip && (p.pts[p.k]?.threshold ? p.pts[p.k] : !p.k && p.exitFace);
          const opening = face && Math.abs(p.x - face.threshold[0]) < 0.55 && Math.abs(p.z - face.threshold[1]) < 0.55
            && Math.abs(face[0] === face.threshold[0] ? p.x - face[0] : p.z - face[1]) + r <= 0.72;
          faceSamples++;
          if (!opening && (k === 'house' || k === 'market') &&
              Math.max(Math.abs(layout.pos(i) - p.x), Math.abs(layout.pos(j) - p.z)) < (k === 'market' ? 6.5 : 6.7) + r) crossed++;
        }
        const x = p.ux + p.dx, z = p.uz + p.dz;
        const col = layout.tileAt(x), row = layout.tileAt(z);
        const tile = snap.tiles[row * layout.n + col];
        if (['house', 'market'].includes(tile?.k) && Math.max(Math.abs(layout.pos(col) - x),
          Math.abs(layout.pos(row) - z)) < (tile.k === 'market' ? 6.5 : 6.7)) inside++;
      }
    });
    console.log({ events, stops: stops.size, illegal, inside, faceSamples, crossed, median: times.sort((a, b) => a - b)[times.length >> 1] });
    assert.ok(stops.size > 0);
    assert.equal(illegal, 0);
    assert.equal(inside, 0);
    assert.ok(faceSamples > 0);
    assert.equal(crossed, 0);
    for (const count of Object.values(events)) assert.ok(count > 0);
    // Frozen round 2 schedule with a valid demo target but no lifedemo flag.
    if (!process.env.SNAPSHOT) {
      assert.deepEqual(events, { entry: 20, exit: 27, pickup: 3, drop: 4 });
      assert.equal(stops.size, 7);
    }
  } finally {
    globalThis.location = old;
  }
});

test('lifedemo schedules a shared taxi and doorway near the target', { timeout: 60000 }, () => {
  const old = globalThis.location;
  try {
    globalThis.location = { search: '?lifedemo' };
    const snap = fixture('sim-v4-seed7-t4032.json.gz'), { streets, layout, run } = city(snap);
    const camera = new PerspectiveCamera(), target = { x: 121, z: -13.5 };
    camera.position.set(112, 3, -14.7);
    let update, t = 0, taxi, door;
    const seen = [];
    people({ ...streets, snap, layout, camera, controls: { target }, warp: (x, z, out) => out.fill(0),
      clock: () => t, onFrame: (fn) => { update = fn; },
      observe(event, p) {
        if (event === 'crowd') return;
        assert.ok(Math.hypot(p.ux - target.x, p.uz - target.z) < 40);
        assert.equal(p.fade, 1);
        if (event === 'drop') taxi = p.trip.request.car;
        if (event === 'exit') door = p.exitFace.threshold;
        if (event === 'entry') assert.deepEqual(p.lastStep, door);
        if (event === 'pickup') {
          assert.equal(p.ride.car, taxi);
          assert.equal(taxi.v, 0);
          assert.equal(p.transfer.leaving, false);
        }
        seen.push(event);
      },
    });
    run(20, (now) => { t = now; update(0.1); });
    assert.deepEqual(seen, ['drop', 'exit', 'entry', 'pickup']);
  } finally {
    globalThis.location = old;
  }
});
