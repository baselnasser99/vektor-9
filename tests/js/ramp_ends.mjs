// The ramp ends' measure (ramp_ends.test.mjs, and runnable on its own): at the end of every ramp lane (interchange.js lanes with their own points), over `seconds` of
// traffic after a 60 s warm-up: cars through per minute, mean and max wait (time a car spends below 0.5 m/s on the
// lane's last 60 m before it leaves the lane), and the longest queue (cars below 0.5 m/s on the lane at once).
// node --import ./tests/js/three-loader.mjs tests/js/ramp_ends.mjs [fixture | path.json] [seconds]
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { city, fixture } from './harness.mjs';

export function rampEnds(C, seconds = 600) {
  const lanes = C.roads.links.filter((L) => L.pts), stats = new Map(lanes.map((L) => [L, { through: 0, waits: [], queue: 0 }]));
  const wait = new Map(), on = new Map();
  C.run(60);
  for (const L of lanes) for (const c of L.edge.cars) on.set(c, L);
  C.run(seconds, () => {
    const seen = new Set();
    for (const L of lanes) {
      const S = stats.get(L);
      let q = 0;
      for (const c of L.edge.cars) {
        seen.add(c);
        on.set(c, L);
        if (c.v < 0.5) q++;
        if (c.v < 0.5 && L.edge.len - c.d < 60) wait.set(c, (wait.get(c) ?? 0) + 0.1);
      }
      S.queue = Math.max(S.queue, q);
    }
    for (const [c, L] of on) if (!seen.has(c)) { // left the lane
      const S = stats.get(L);
      S.through++;
      S.waits.push(wait.get(c) ?? 0);
      wait.delete(c);
      on.delete(c);
    }
  });
  return lanes.map((L) => {
    const S = stats.get(L), end = L.end, kind = end ? end.type : 'none', [x, , z] = L.pts.at(-1);
    return { at: `${x.toFixed(0)},${z.toFixed(0)}`, into: kind, through: +(S.through / (seconds / 60)).toFixed(1), meanWait: +(S.waits.reduce((a, b) => a + b, 0) / (S.waits.length || 1)).toFixed(1),
      maxWait: +Math.max(0, ...S.waits).toFixed(1), queue: S.queue };
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const info = console.info;
  console.info = () => {};
  const [what = 'sim-v3-seed7-t288.json.gz', seconds = '600'] = process.argv.slice(2);
  const snap = what.endsWith('.gz') ? fixture(what) : JSON.parse(readFileSync(what));
  for (const r of rampEnds(city(snap), Number(seconds))) console.log(JSON.stringify(r));
  console.info = info;
}
