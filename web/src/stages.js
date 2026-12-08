// Landmarks under construction (ADR-0022): which stage the telecom tower and the headquarters are at, from the one
// snapshot drawn. Renderer only; the stage is a pure function of the snapshot, so every visitor sees the same one,
// and it never goes back (ages only grow).
import { HALF } from './world.js';

// The age in ticks at which each stage begins: 1 the frame (the tower) or podium and cores (the HQ), 2 the shell,
// 3 complete. The tower's age is the city's (it stands from genesis, ADR-0021); the HQ's is its site's, counted from
// the tick the last of its blocks opened.
export const STAGES = { tower: [0, 288, 576], hq: [0, 288, 576] };
const stageAt = (age, [, shell, done]) => (age >= done ? 3 : age >= shell ? 2 : 1);

// { tower, hq }: 1, 2 or 3 as above; hq 0 while its site is not wholly open (it is not drawn then). A snapshot
// without an extent (schemas 4 to 6, the older fixtures) draws both complete, as before; so does one without a
// planned HQ site (its HQ, if any, comes from hqSite, as before).
export function landmarkStage({ tick, extent, plan }) {
  if (!extent) return { tower: 3, hq: 3 };
  const nb = Math.round(Math.sqrt(extent.length)), site = plan?.sites.find((s) => s.use === 'hq');
  let opened = -1;
  if (site) {
    for (let b = Math.floor(site.y0 / HALF); b <= Math.floor(site.y1 / HALF); b++) {
      for (let a = Math.floor(site.x0 / HALF); a <= Math.floor(site.x1 / HALF); a++) {
        const at = extent[b * nb + a];
        if (at < 0) return { tower: stageAt(tick, STAGES.tower), hq: 0 };
        opened = Math.max(opened, at);
      }
    }
  }
  return { tower: stageAt(tick, STAGES.tower), hq: site ? stageAt(tick - opened, STAGES.hq) : 3 };
}
