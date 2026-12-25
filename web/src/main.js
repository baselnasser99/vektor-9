// The city: loads one snapshot and draws every tile with the building kit, at night, with its surroundings
// and ambient life (traffic, trains, rain, mist, clouds).
import { ixMonument } from './ix_monument.js';
import { css, palette } from './palette.js';
import { outskirts } from './outskirts.js';
import { openingCamera } from './opening.js';
import { createStage } from './stage.js';
import { loadKit } from './materials.js';
import { facadeClock, facadePop, popTexture } from './facade.js';
import { ROOFTECH } from './rooftech.js';
import { KIT_DETAIL, KIT_LAMPS, KIT_PLANT, KIT_WORKS } from './parts.js';
import { KIT_TREES } from './trees.js';
import { EYE, KIT_VEHICLES, airTraffic } from './vehicles.js';
import { HQ_MODELS } from './headquarters.js';
import { towerModel } from './landmarks.js';
import { landmarkStage } from './stages.js';
import { hqEye } from './eye.js';
import { hqFleet } from './aircars.js';
import { buildCityAsync, cityLayout } from './city.js';
import { REACH, buildDesert } from './desert.js';
import { wet as wetRoads } from './streets.js';
import { steam, traffic, trains } from './life.js';
import { people } from './people.js';
import { airships, cloudDeck, horizon, moon, rain, rainAmount, rainTuning, stars } from './atmosphere.js';

document.body.style.background = css(palette.nightZenith); // dark while the city builds
// Snapshot schemas this renderer draws (ADR-0003). 5 only adds the simulation version "sim" (ADR-0013),
// which the city does not depend on, so schema-4 snapshots draw the same way. 6 adds the plan and its site tiles
// (ADR-0015): the headquarters stands where the plan puts it, its court across the avenue. 7 adds the extent
// (ADR-0021): blocks the city has not reached are desert, their streets graded tracks, with no traffic or walkers.
const SCHEMAS = [4, 5, 6, 7];

const params = new URLSearchParams(location.search);
const snapUrl = params.get('snap') ?? '../snapshots/004032.json';
const snap = await (await fetch(snapUrl)).json();
if (!SCHEMAS.includes(snap.schema)) throw new Error(`snapshot schema ${snap.schema}, renderer knows ${SCHEMAS.join(', ')}`);

const layout = cityLayout(snap), half = layout.span / 2;
// The open city's box (its open tiles' centres, a tile's pitch out), where the haze glows red (stage.js).
const open = [...Array(layout.n ** 2).keys()].filter((i) => layout.openTile(i % layout.n, Math.floor(i / layout.n)));
const [xs, zs] = [open.map((i) => layout.pos(i % layout.n)), open.map((i) => layout.pos(Math.floor(i / layout.n)))];
const box = (v) => [(Math.min(...v) + Math.max(...v)) / 2, (Math.max(...v) - Math.min(...v)) / 2 + layout.span / layout.n];
const glow = open.length ? [box(xs)[0], box(zs)[0], box(xs)[1], box(zs)[1]] : null;
const opening = openingCamera(glow, half, innerWidth, innerHeight);
const stage = createStage({ span: half * 1.1, fog: 0.0007, ...opening, city: glow });
const { renderer, scene, camera, controls, onFrame } = stage;
const sky = stage.far * 0.7; // inside the sky dome (stage.js puts it at 0.8 of the far plane)
// ?view=x,y,z,tx,ty,tz sets the camera position and target (metres), for sharing or checking a view.
const view = params.get('view')?.split(',').map(Number);
if (view?.length === 6 && view.every(Number.isFinite)) {
  camera.position.set(...view.slice(0, 3));
  controls.target.set(...view.slice(3));
  controls.update();
}

// Only the tower model the snapshot's stage draws (ADR-0022): the frame, the shell or the complete tower.
const kit = await loadKit(renderer, [...ROOFTECH, ...HQ_MODELS, towerModel(landmarkStage(snap).tower), 'train_station', 'storefront', 'storefront_l',
  'shop_stalls', 'shop_counter', 'shop_frame', 'shop_arcade',
  'skybridge_bay', 'skybridge_window', 'skybridge_end', 'billboard_tower', 'billboard_wide', 'billboard_blade',
  'corp_pylon', 'corp_band', 'corp_crown', 'holo_roof', 'holo_wall', 'flagship_extension', 'flagship_lift', 'flagship_lift_top',
  'flagship_armor', 'flagship_crown', 'flagship_ad', 'flagship_conduit', 'flagship_vent',
  'prop_vending', 'prop_sign', 'prop_cabinet', 'prop_camera', 'prop_locker', 'prop_utility', 'ix_gantry', 'ix_wall', 'ix_depot', 'ix_stock', ...(ixMonument === '0' ? ['ix_monument'] : []),
  ...KIT_DETAIL, ...KIT_WORKS, ...KIT_PLANT, ...KIT_LAMPS, ...KIT_TREES, ...KIT_VEHICLES]);
facadeClock(((snap.tick * 5) / 60) % 24, onFrame); // ticks are 5 minutes; room lights follow the hour
facadePop(popTexture(snap, layout)); // and each block's residents
const { edgeInfo, city, details, warp, hub, rail, roads, parked, edge, lines, benches, lamps, food, hq, standing, visitors, kiosks, stages, gateRoad, expressway, release } = await buildCityAsync(kit, snap);
release(); // Only the merged city and placement data are needed from here on (040c).
console.info(`landmarks: tower stage ${stages.tower}, headquarters stage ${stages.hq} (3 complete, 0 not drawn; ADR-0022)`);
// Small building parts (balconies, rooftop plant, pipes) only near the camera: one group per sector.
const DETAIL = 400; // metres from a sector's centre
scene.add(...details.map((d) => d.group));
if (city.userData.trees) { // each tree near or far, from the first frame on (?bench renders before any frame hook)
  const lod = () => city.userData.trees.userData.lod(camera.position);
  lod();
  onFrame(lod);
}
onFrame(() => {
  const { x, y, z } = camera.position;
  for (const { group, at } of details) group.visible = (x - at[0]) ** 2 + y * y * 0.5 + (z - at[1]) ** 2 < DETAIL * DETAIL;
});
Object.assign(layout, { gateRoad, expressway }); // the young link, drawn by the desert, and the interchange as drawn (main.js's layout is its own copy)
const desert = buildDesert(kit, edge, lines, onFrame, layout, warp, edgeInfo, stage.still);
EYE.copy(camera.position); // street cars near or far by the camera, from the first frame (?bench renders before any frame hook)
onFrame(() => EYE.copy(camera.position));
const cars = traffic(kit, roads, onFrame, warp, hub, parked); // roads: carried out of town already (streets.js)
scene.add(city, desert, cars, airTraffic(kit, snap, layout, onFrame, stage.still)); // flying cars over the open city
scene.add(outskirts(kit, layout, edge, snap.seed, onFrame, stage.still));
// People on the sidewalks, crossing with the cars' lights (P shows the crowd settings).
scene.add(steam(food, warp, onFrame));
if (hq) scene.add(hqEye(hq, camera, onFrame), hqFleet(kit, hq, onFrame, stage.still)); // IKARO's eye and hovercars
scene.add(people({ snap, layout, warp, benches, lamps, food, hq, standing, visitors, kiosks, clock: cars.userData.clock, camera, controls, onFrame, still: stage.still }));
if (rail) scene.add(trains(kit, rail, onFrame));
scene.add(stars(sky), ...moon(sky), ...horizon(sky, onFrame), ...cloudDeck(REACH * 6, onFrame), ...airships(kit, half, onFrame, stage.still));
// ?rain=0..1 previews weather the snapshot does not have; ?rainspeed=, ?raincount=, ?rainstreak= tune it (atmosphere.js RAIN).
rainTuning(params);
const wet = params.has('rain') ? Number(params.get('rain')) : rainAmount(snap);
if (wet) scene.add(rain(wet, layout.span, city, stage.still)); // over the whole map, fixed in the world
wetRoads(kit, wet); // the asphalt's faint sheen in rain, none dry
console.info(`weather: ${wet ? `rain ${wet.toFixed(2)}` : 'dry'}`);
await stage.captureReflections([0, 60, 0], 1.0); // with a bright sky for the capture (stage.js)
stage.start();
stage.bench();
