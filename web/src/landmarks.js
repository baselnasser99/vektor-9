// Landmarks the eye finds first: the telecom tower on the plaza where the boulevards meet, the railway station,
// and the spires on the city's tallest towers. Steady lights only (no flashing).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { palette } from './palette.js';
import { box, cyl, part } from './geometry.js';
import { pipe, towerCrane } from './parts.js';
import { F, RELAY_ADS } from './world.js';
import { glslColor } from './atmosphere.js';
import { facadeMaterial, facadeTime } from './facade.js';
import { REACTOR_PULSE } from './materials.js';
import { holo } from './eye.js';
import { reelTexture } from './textures.js';

// The city's telecom tower, in the middle of the plaza where the boulevards meet (streets.js). Modelled in Blender by
// tools/blender/telecom_tower.py (its proportions live there) and loaded as a glTF: an old concrete frame (tapered
// core, three legs on web walls, a transfer ring) carrying decades of steel retrofits at three plant nodes, a command
// crown (panoramic glass behind angular armour, a reinforced control level, one curved display) under the Reactor
// Crown (a dark armoured containment crown, wider than the deck, with eight armour segments round a large crimson
// reactor chamber, and a short dark mast on one segment);
// at its foot a hub with a portal, garages, a power yard and vent towers. Each mesh is named by its material role and
// gets a palette material here; its "detail" node (rails, slats, small fittings) is drawn only near the camera
// (userData.lod 'tower', city.js). Warm light first; cyan on one conduit and the info panels; steady red lamps.
// stage (stages.js, ADR-0022): 1 the frame, 2 the shell, each its own model from the same script; until complete it
// stands unlit, without its reactor glow, with the works (towerWorks) round it.
export function telecomTower(kit, root, x, y, z, stage = 3, relay = new URLSearchParams(globalThis.location?.search).get('relay')) {
  // Its concrete catches a cold ice-blue rim where it turns away from the eye, so the landmark's silhouette reads
  // cool against the red sky; done in the shader, no light or geometry.
  const concrete = kit.concrete(palette.weatheredConcrete).clone();
  concrete.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += ${glslColor(palette.windowIce)} * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0) * 0.35;`);
  };
  const strong = stage === 3 && (relay === 'c' || relay === 'd');
  const roles = {
    concrete, steel: kit.steel(palette.gunmetal, 0.5),
    mech: kit.steel(palette.slate, 0.6), panel: kit.steel(palette.charcoal, 0.4), dark: kit.steel(palette.deepNavy, 0.6),
    // Smoked blue-black observation glass (only this tower uses the panorama style), framed in slate mullions.
    glass: facadeMaterial('panorama', { seed: 1, glass: palette.smokedGlass }), orange: kit.steel(palette.amber, 0.6),
    interior: kit.glow(palette.warmWindow, 1.2), white: kit.glow(palette.glare, 1.5),
    // The curved display on the control level is a dark panel: the operator's ads are the hologram ring (relayRing).
    cyan: kit.glow(palette.neonCyan, 1.5), ad: kit.steel(palette.charcoal, 0.4), red: kit.warning(),
    // The raking struts from the transfer ring up to the drum: a medium steel-blue, between the drum and the shaft.
    strut: kit.steel(palette.strutSteel, 0.5),
    // The Reactor Crown: a charcoal containment ring (panel), graphite armour segments, reactor foundation and braces,
    // gunmetal plates, slate supports, cool-grey only on the ring's top edge. The animated reactor shader in the
    // domed centre (the tower's own kind, brightest and slowly turning), the wide drum (a landmark's) and the ring
    // round it (the ordinary kind, dimmest); pulsing power conduits; a soft crimson spill and seams.
    graphite: kit.steel(palette.graphite, 0.5), shell: kit.steel(palette.crownWhite, 0.4),
    // The observation and control drum under it: a dark gunmetal, between the crown and the steel-blue struts.
    deck: kit.steel(palette.drumGunmetal, 0.4),
    core: kit.core(2), chamber: kit.core(1), corering: kit.core(0), conduit: kit.conduit(), lava: kit.core(3),
    halo: kit.glow(palette.coreCrimson, 0.9),
    // The floating halo round the crown, the horn fins' edges and the bands on the shaft (with the plant levels' bands,
    // the amber role, below): one red light, alive with the reactor.
    rim: rimMaterial(kit, x, z, strong),
  };
  roles.amber = roles.rim; // the bands at the shaft's plant levels: the same red light (one light, exchange item 025)
  if (stage < 3) { // not in use yet: no light in it, plain smoked glass
    const dark = kit.steel(palette.charcoal, 0.6);
    for (const role of ['interior', 'amber', 'white', 'cyan', 'rim']) roles[role] = dark;
    roles.glass = kit.glass(palette.smokedGlass);
  }
  // The completed tower alone has the optional fittings. Reuse the crown's materials so
  // mergeByMaterial folds each fitting into an existing batch, including the reactor pulse.
  const clad = strong || (stage === 3 && relay === 'b');
  if (clad) roles.concrete = strong ? shaftMaterial(roles.graphite, x, y, z, relay === 'd') : roles.graphite;
  Object.assign(roles, {
    cladding: roles.panel, edging: roles.steel, legLight: roles.rim,
    gateLight: roles.rim, signGlow: roles.halo,
  });
  // Lift the viewing slots and armour seams alone. The sign keeps b's light.
  if (strong) roles.halo = kit.glow(palette.coreCrimson, 4.5);
  const g = kit.model(towerModel(stage), roles);
  if (stage === 3 && !clad) {
    // Invisible meshes would still be baked by mergeByMaterial.
    for (const name of ['cladding', 'edging', 'legLight', 'gateLight', 'signGlow']) g.getObjectByName(name)?.removeFromParent();
  }
  g.getObjectByName('detail').userData.lod = 'tower';
  if (stage < 3) g.add(towerWorks(kit, stage));
  else g.add(reactorGlow(strong), relayRing(kit, x, y, z));
  g.userData.rigid = true; // placed whole at the hub, where the warp is zero anyway: skip it for every vertex
  g.position.set(x, y, z);
  root.add(g);
}

// The model each stage loads (main.js loads only the one the snapshot's stage needs): the frame and the shell sit
// beside the complete tower in its folder (tools/blender/telecom_tower.py, web/assets/models/telecom_tower).
export const towerModel = (stage) => (stage < 3 ? `telecom_tower/telecom_tower_s${stage}` : 'telecom_tower');

// The works round the tower being built, in its frame (code-built stand-ins for the Blender works kit, in a building
// site's materials as tiles.js construction and the HQ's works): top[stage], the working level (stage 1: the frame
// stops at the main mechanical level, 134 m; stage 2: the crown's upper slab, 210.7 m, where the control level and
// the Reactor Crown are still to come); cage[stage], the scaffold round it [radius, foot, top, ledgers' spacing];
// crane[stage], [where its mast stands (radius, angle in degrees), mast foot, mast height, scale, its turn]: stage 1's
// stands on the island beside the tower and rises above the frame, its jib reaching in over the core; stage 2's on
// the slab's centre, where the reactor will be; podium, stage 1's bare slab [radius, height] in place of the hub,
// and the hoarding round the island [radius, height, panels].
const TOWER_WORKS = Object.freeze({
  top: [0, 134, 210.7], cage: [null, [13.5, 127, 136, 2], [17.4, 210.7, 216.7, 2]],
  crane: [null, [23, 200, 0, 152, 1.5, -200], [0, 0, 210.7, 22, 1.4, 35]], podium: [21, 1.2], hoarding: [25, 2.4, 24],
});

// Stage 1: a bare podium slab, a hoarding round the island with a sodium band and two stacked site cabins inside it,
// a climbing formwork cage with a work deck round the frame's top, a crane beside the tower. Stage 2: a scaffold ring
// round the crown's slab, a crane on it. Steady work lights (glare) round the working level; the crane's red lamp.
function towerWorks(kit, stage) {
  const g = new THREE.Group(), scaffold = kit.steel(palette.sodium, 0.6), deck = kit.steel(palette.charcoal), work = kit.glow(palette.glare, 3);
  const [r, foot, top, ledger] = TOWER_WORKS.cage[stage], n = Math.round((2 * Math.PI * r) / 3); // standards about 3 m apart
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 2 * Math.PI, side = 2 * r * Math.sin(Math.PI / n), [cx, cz] = [r * Math.cos(a), r * Math.sin(a)];
    part(g, box(0.3, top - foot, 0.3, 1), scaffold, cx, (foot + top) / 2, cz);
    const [mx, mz] = [r * Math.cos(a + Math.PI / n), r * Math.sin(a + Math.PI / n)];
    for (let y = foot + ledger; y <= top + 0.01; y += ledger) part(g, box(side + 0.3, 0.25, 0.25, 1), scaffold, mx, y, mz).rotation.y = -(a + Math.PI / n) + Math.PI / 2;
    if (k % 4 === 0) part(g, box(0.8, 0.4, 0.4, 1), work, cx, top + 0.4, cz); // steady work lights along the top
  }
  const ring = new THREE.RingGeometry(r - 2.5, r + 0.6, 48);
  ring.rotateX(-Math.PI / 2);
  part(g, ring, deck, 0, foot + 0.05, 0); // the work deck round the working level
  const [cr, ca, cy, mast, scale, turn] = TOWER_WORKS.crane[stage], crane = new THREE.Group();
  crane.position.set(cr * Math.cos(THREE.MathUtils.degToRad(ca)), cy, cr * Math.sin(THREE.MathUtils.degToRad(ca)));
  crane.rotation.y = THREE.MathUtils.degToRad(turn);
  crane.name = 'crane';
  towerCrane(kit, crane, 0, 0, 0, mast, scale);
  g.add(crane);
  if (stage === 1) {
    const [pr, ph] = TOWER_WORKS.podium, [hr, hh, panels] = TOWER_WORKS.hoarding, wall = kit.steel(palette.charcoal), band = kit.glow(palette.sodium, 2);
    part(g, cyl(pr, pr, ph, 48), kit.concrete(palette.gunmetal), 0, ph / 2, 0);
    for (let k = 0; k < panels; k++) {
      const a = ((k + 0.5) / panels) * 2 * Math.PI, w = 2 * hr * Math.sin(Math.PI / panels) + 0.1;
      part(g, box(w, hh, 0.3, 1), wall, hr * Math.cos(a), hh / 2, hr * Math.sin(a)).rotation.y = -a + Math.PI / 2;
      part(g, box(w + 0.1, 0.12, 0.4, 1), band, hr * Math.cos(a), hh, hr * Math.sin(a)).rotation.y = -a + Math.PI / 2;
    }
    const cabin = kit.steel(palette.gunmetal, 0.7), window = kit.glow(palette.warmWindow, 1);
    for (const a of [0.35, -0.35].map((d) => d + Math.PI / 2)) for (const k of [0, 1]) {
      const [x, z] = [(hr - 2.6) * Math.cos(a), (hr - 2.6) * Math.sin(a)];
      part(g, box(7, 2.6, 2.5, 1), cabin, x, 1.3 + k * 2.7, z).rotation.y = -a + Math.PI / 2;
      part(g, box(4, 0.8, 0.1, 0), window, x - 1.3 * Math.cos(a), 1.6 + k * 2.7, z - 1.3 * Math.sin(a)).rotation.y = -a + Math.PI / 2;
    }
  }
  return g;
}

// The frame is one mesh, including the gate and the feet. Fade in above the podium so
// both previews keep b's base. Clone only this instance, never the kit's shared steel.
function shaftMaterial(steel, x, y, z, red) {
  const m = steel.clone();
  m.customProgramCacheKey = () => red ? 'relayShaftRed' : 'relayShaftIce';
  m.onBeforeCompile = (s) => {
    s.uniforms.shaftBase = { value: new THREE.Vector3(x, y, z) };
    if (red) s.uniforms.rTime = facadeTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vShaft; uniform vec3 shaftBase;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvShaft = (modelMatrix * vec4(transformed, 1.0)).xyz - shaftBase;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vShaft;
        ${red ? 'uniform float rTime; ' + REACTOR_PULSE : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float shaft = smoothstep(22.0, 27.0, vShaft.y) * (1.0 - smoothstep(185.0, 190.0, vShaft.y));
        ${red ? `
          // Trace the side arrises of each tapered leg (telecom_tower.py leg_dw),
          // and the grazing edges of the round core in the gaps between the legs.
          float taper = 1.0 - clamp((vShaft.y - 3.5) / 184.5, 0.0, 1.0);
          float halfWidth = 1.1 + pow(taper, 1.3);
          vec2 p = vShaft.xz;
          float side = min(abs(p.x), abs(0.5 * abs(p.x) - 0.8660254 * abs(p.y)));
          float coreRadius = 6.5 - 3.1 * vShaft.y / 224.0;
          float shoulder = 8.0 + 10.0 * taper * taper + 0.28 * (2.8 + 3.6 * pow(taper, 1.3));
          float radial = sqrt(max(0.0, dot(p, p) - side * side));
          float edge = length(vec2(side - halfWidth, radial - shoulder));
          float aa = clamp(fwidth(edge), 0.04, 0.55);
          float leg = 1.0 - smoothstep(0.08, 0.17 + aa, edge);
          float core = 1.0 - smoothstep(0.12, 0.48, abs(dot(normal, normalize(vViewPosition))));
          float line = mix(core, leg, smoothstep(coreRadius, coreRadius + 0.25, length(p)));
          totalEmissiveRadiance += ${glslColor(palette.relayRim)} * shaft * line * reactorPulse(rTime) * 2.6;
        ` : `
          totalEmissiveRadiance += ${glslColor(palette.windowIce)} * shaft * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0) * 0.35;
        `}`);
  };
  return m;
}

// The tower's rim light (the halo round the crown, the horn fins' edges, the shaft's bands): relayRim, breathing with
// the reactor (REACTOR_PULSE, on the same clock) while a slow wave of light runs round the tower and up it, so the
// whole tower lives with its core. Its brightness stays within about a fifth either way of its mean and no swing is
// faster than once in five seconds; with reduced motion the time never advances. Its reds are kept deep under AgX as
// the reactor's are. (x, z): the tower's axis.
function rimMaterial(kit, x, z, strong) {
  const m = kit.glow(palette.relayRim, 1.6).clone();
  m.name = 'relayRim';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { crownGain: { value: strong ? 4.5 : 1 }, rTime: facadeTime, rAxis: { value: new THREE.Vector2(x, z) } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRimW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvRimW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRimW; uniform float rTime; uniform vec2 rAxis; uniform float crownGain;
        ${REACTOR_PULSE}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 rD = vRimW.xz - rAxis;
        float rFlow = 0.5 + 0.5 * sin(atan(rD.y, rD.x) * 3.0 + vRimW.y * 0.08 - rTime * 0.9);
        totalEmissiveRadiance *= reactorPulse(rTime) / 0.875 * (0.82 + 0.16 * rFlow);
        totalEmissiveRadiance *= mix(1.0, crownGain, smoothstep(190.0, 215.0, vRimW.y));
        totalEmissiveRadiance -= vec3(0.0, 0.13, 0.07) * totalEmissiveRadiance.r * 0.8;`);
  };
  m.customProgramCacheKey = () => 'relayRim';
  return m;
}

// The hologram ring round the control drum: the operator's ads (world.js RELAY_ADS) cast as a band of light a little
// outside the drum, in the IKARO eye's hologram look (eye.js holo: scanlines, a slow refresh band, a gentle
// interference), turning once in RING.turn seconds. Every RING.hold seconds it slides on to the next ad over
// RING.slide seconds, the interference rising and falling with the slide: never a cut or a flash. Emitters on the
// drum's rim throw it up in faint fans of light. Three draw calls at most (the band, the emitters, the fans; the city
// merges the last two with others of their materials). The city bakes every mesh into shared buffers (merge.js), so
// nothing here moves a mesh: the band turns by sliding its reel round the cylinder, and its material (which the merge
// keeps) updates the reel before each draw, from the shared clock alone. With reduced motion the clock never
// advances: it stands still on the first ad. (x, y, z): the tower's foot.
// r: well clear of the slate bars raking out from the control level to the crown (out to 22.4 m by 219 m,
// telecom_tower.py) and under the crown's ring (24.6 m out, from 221 m), a band about as tall as the control level;
// relay_tower.test.mjs checks it against the model. The emitters stand on the deck's edge (deck), between the bars
// (every 45 degrees from 0), and throw the light out and up to the band's foot.
export const RING = Object.freeze({ r: 25, y: 215, h: 7, turn: 50, hold: 10, slide: 0.9, round: 4, emitters: 8, foot: 210.75, deck: 19.2, glow: 2.2 });
// The ad showing at time t (ad: fractional while it slides; e: the slide's progress, 0 to 1; k: the hold) and how
// far round the band has turned (turn: 0 to 1).
export function relayAt(t) {
  const k = Math.floor(t / RING.hold), v = THREE.MathUtils.clamp((t - k * RING.hold - (RING.hold - RING.slide)) / RING.slide, 0, 1);
  const e = v * v * (3 - 2 * v);
  return { ad: (k + e) % RELAY_ADS.length, e, k, turn: (t / RING.turn) % 1 };
}
function relayRing(kit, x, y, z) {
  const n = RELAY_ADS.length, reel = reelTexture(RELAY_ADS, 1024, 228, palette.windowWhite, palette.coreScarlet);
  reel.repeat.set(RING.round, 1 / n); // RING.round times round the ring (about 39 m by 7 m each, as drawn), one ad at a time
  // The hologram's own frame (holo's scanlines and bands): the band's centre, scaled so its height is the eye's.
  const k = 6.4 / RING.h, eye = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-x, -(y + RING.y), -z));
  const u = { time: facadeTime, glitch: { value: 0 }, noise: { value: 0 }, eye: { value: eye }, open: { value: 1 } };
  const m = holo(palette.coreScarlet, 0.95, u);
  m.color.multiplyScalar(RING.glow); // bright enough to bloom a little, like the eye, and read from across the city
  m.map = reel;
  m.side = THREE.FrontSide; // its far half would show through mirrored
  m.name = 'relayRing';
  m.onBeforeRender = () => {
    const { ad, e, k: hold, turn } = relayAt(facadeTime.value);
    reel.offset.set(turn * RING.round, 1 - (ad + 1) / n);
    u.noise.value = Math.sin(Math.PI * e) * 0.8; // the interference rises and falls with the slide
    u.glitch.value = e > 0 && e < 0.25 ? 1 + hold : 0;
  };
  m.onBeforeRender();
  const g = new THREE.Group(), band = new THREE.Mesh(new THREE.CylinderGeometry(RING.r, RING.r, RING.h, 96, 1, true), m);
  band.name = 'relayRing';
  band.position.y = RING.y;
  // The emitters: small lit heads on the deck's rim, evenly round it; from each a fan of light rises to the band's
  // foot (materials.js beam: brightest at the lens).
  const heads = [], fans = [], lens = 0.35, foot = RING.y - RING.h / 2;
  for (let k = 0; k < RING.emitters; k++) {
    const a = ((k + 0.5) / RING.emitters) * 2 * Math.PI, [c, s] = [Math.cos(a), Math.sin(a)];
    heads.push(box(0.9, 0.3, 0.5, 0).clone().rotateY(-a).translate(RING.deck * c, RING.foot + 0.15, RING.deck * s));
    const fan = new THREE.BufferGeometry(), wide = 10, [tx, tz] = [-s, c]; // tx, tz: along the ring
    const at = (r, y, w) => [r * c + tx * w, y, r * s + tz * w];
    fan.setAttribute('position', new THREE.Float32BufferAttribute([...at(RING.deck, RING.foot + lens, -0.3), ...at(RING.deck, RING.foot + lens, 0.3),
      ...at(RING.r, foot + 0.4, -wide / 2), ...at(RING.r, foot + 0.4, wide / 2)], 3));
    fan.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    fan.setIndex([0, 1, 2, 1, 3, 2]);
    fans.push(fan.computeVertexNormals() ?? fan);
  }
  const emitters = new THREE.Mesh(mergeGeometries(heads), kit.glow(palette.coreScarlet, 1.2));
  const beams = new THREE.Mesh(mergeGeometries(fans), kit.beam(palette.coreScarlet));
  emitters.name = 'relayEmitters';
  beams.name = 'relayBeams';
  g.add(band, emitters, beams);
  g.name = 'relayRingGroup';
  return g;
}

// The reactor's glow column: light rising out of the crater (tools/blender/telecom_tower.py build_reactor, its pool
// about 216 m up) past the armour and fins: a wide soft cone and a narrow hot core round the spire, both flaring out, so the reactor reads from the side as well as from above. An open cone,
// additive, brightest face-on and soft at its edges, orange at the foot going quickly to scarlet, then crimson, to nothing, faint
// bands drifting up; it breathes with the crater (REACTOR_PULSE). No flashing; still under reduced motion.
function reactorGlow(strong) {
  const c = (v) => ({ value: new THREE.Color(v) });
  const m = new THREE.ShaderMaterial({
    uniforms: { reach: { value: strong ? 1 : 0 }, time: facadeTime, orange: c(palette.neonOrange), scarlet: c(palette.coreScarlet), crimson: c(palette.coreCrimson) },
    vertexShader: `varying vec2 vUv; varying vec3 vN, vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vUv = uv; vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float reach, time; uniform vec3 orange, scarlet, crimson; varying vec2 vUv; varying vec3 vN, vV;
      ${REACTOR_PULSE}
      void main() {
        float v = clamp(vUv.y, 0.0, 1.0); // 0 at the crater, 1 at the top (clamped: pow of a negative is NaN)
        float face = pow(abs(dot(vN, vV)), 1.2);
        float fade = pow(1.0 - v, 1.4) * smoothstep(0.0, 0.05, v);
        // Carry the glow higher and farther out across the same two cones. Keep the
        // lip and the tip soft, with more light in the scarlet middle of the column.
        float plume = smoothstep(0.0, 0.08, v) * (1.0 - smoothstep(0.25, 1.0, v));
        fade = mix(fade, plume * 2.8, reach);
        float band = 0.8 + 0.2 * sin(v * 9.0 - time * 1.8);
        vec3 col = mix(mix(orange, scarlet, smoothstep(0.0, 0.2, v)), crimson, smoothstep(0.3, 0.8, v));
        gl_FragColor = vec4(col * face * fade * band * reactorPulse(time) * 2.2, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  // A wide soft cone round the crater and a narrow hot core round the spire, one material so they merge.
  const g = new THREE.Group();
  for (const [top, foot, h] of [[23.0, 10.0, 30], [8.0, 3.2, 38]]) { // flaring out as they rise
    const geo = new THREE.CylinderGeometry(top, foot, h, 48, 1, true);
    geo.translate(0, 217 + h / 2, 0);
    g.add(new THREE.Mesh(geo, m));
  }
  return g;
}

// The railway terminus (terrain.js railway), modelled in Blender by tools/blender/train_station.py (its proportions
// live there) and loaded as a glTF: an armoured train shed over both tracks and two platforms, its roof folded
// graphite plates with a cold-lit monitor along the ridge; a heavy concourse at the buffer end down to the street,
// its entrance under a canopy, a crimson line under its roof and a vertical crimson sign (an invented name); a signal
// gantry at the open throat. Built along -x from its street face at x = 0, the viaduct deck's centre at y = 0, the
// buffers STOP metres in. Cold light in the shed, warm only in the concourse, steady red lamps.
export const STATION = { STOP: 16, LENGTH: 105 };
export function station(kit) {
  const base = kit.industrial(true);
  const roles = { ...base, concrete: kit.concrete(palette.gunmetal), panel: kit.steel(palette.charcoal, 0.4),
    mech: kit.steel(palette.slate, 0.6), deepred: kit.steel(palette.deepRed, 0.6), glass: kit.glass(palette.smokedGlass),
    interior: kit.glow(palette.warmWindow, 0.9), ice: kit.glow(palette.windowIce, 1.4), halo: kit.glow(palette.coreCrimson, 1),
    sign: kit.sign('KARST', palette.coreCrimson, true) };
  return kit.foldDetail(kit.model('train_station', roles), [base.hazard]);
}

// Retrofit for a signature or heavy tower (city.js): heavy industrial add-ons hung on its main
// shaft, so it reads as cyberpunk from its architecture rather than from light. Asymmetric on purpose: armoured
// plate modules on one face, a mechanical spine with ventilation units on the next, a cantilevered machine pod
// with maintenance platforms on the opposite face, and exposed conduits climbing beside the spine. Worn dark
// steel and titanium, louvred grates, one dull hazard band; no neon, only two dim work lamps. The shaft and spire
// keep their size and place. clear(k): the height (m) above which face k (+x, +z, -x, -z) is open, 0 where it looks
// onto a street; anything deeper than a plate stays above it, so it overhangs the neighbour's roof, never its wall.
// The pod and the vents go on the most open faces. rand: the tower's own generator.
const FACES = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // outward direction [x, z] of face k: +x, +z, -x, -z

// The tower's volumes as stacks of boxes on one footprint (segments between mechanical floors, setbacks above,
// families.js): { x, z, W, D, y0, y1 } each, its centre, footprint and height range.
function stacks(g) {
  const out = [], v = new THREE.Vector3();
  for (const o of g.children) {
    if (!o.isMesh || o.rotation.y || o.geometry.attributes.position.count > 2000) continue;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    o.geometry.boundingBox.getSize(v);
    const { x, y, z } = o.position;
    if (v.x < 6 || v.z < 6 || v.y < 2) continue;
    const s = out.find((q) => Math.abs(q.x - x) < 0.1 && Math.abs(q.z - z) < 0.1 && Math.abs(q.W - v.x) < 0.7 && Math.abs(q.D - v.z) < 0.7);
    if (s) [s.y0, s.y1] = [Math.min(s.y0, y - v.y / 2), Math.max(s.y1, y + v.y / 2)];
    else out.push({ x, z, W: v.x, D: v.z, y0: y - v.y / 2, y1: y + v.y / 2 });
  }
  return out;
}

// The shaft to dress on tower g (the stack, over 15 m tall, that stands the most clear of the neighbouring roofs)
// and what the add-ons share: their materials (painted steel, not the fully metallic worn texture: at night a metal
// surface has little to reflect and goes black), where deep parts may start on face k (top), the point `u` along
// face k (0..3: +x, +z, -x, -z) from its middle and `off` metres out from the shaft's centre as [x, z] (on), a box
// on face k (face: `w` along the face, `h` tall, `d` deep, `u` along it from its middle, `out` metres off it, centred
// at height y) and the width of face k (span). null if the tower has no such shaft.
function shaftOf(kit, g, clear) {
  const low = Math.min(...[0, 1, 2, 3].map(clear));
  const shaft = stacks(g).filter((q) => q.y1 - q.y0 > 15).sort((p, q) => (q.y1 - Math.max(q.y0, low)) * q.W - (p.y1 - Math.max(p.y0, low)) * p.W)[0];
  if (!shaft) return null;
  const { x: cx, z: cz, W, D, y0, y1 } = shaft, Hs = y1 - y0;
  const mat = { steel: kit.steel(palette.gunmetal, 0.6), titanium: kit.steel(palette.weatheredTitanium, 0.6), dark: kit.steel(palette.charcoal, 0.6),
    grate: kit.mat('metal_grate_rusty', palette.gunmetal), hazard: kit.steel(palette.hazardPaint, 0.7), lamp: kit.glow(palette.dirtyAmber, 1.2),
    small: kit.steel(palette.charcoal, 0.4) }; // small: the steel every building's near-camera detail already uses (families.js)
  const on = (k, u, off) => {
    const [nx, nz] = FACES[k];
    return [cx + nx * off - nz * u, cz + nz * off + nx * u];
  };
  const face = (k, parent, w, h, d, m, u, y, out) => {
    const [x, z] = on(k, u, (FACES[k][0] ? W / 2 : D / 2) + out + d / 2);
    return part(parent, FACES[k][0] ? box(d, h, w, 1) : box(w, h, d, 1), m, x, y, z);
  };
  return { cx, cz, W, D, y0, y1, Hs, mat, on, face, span: (k) => (k % 2 ? W : D), top: (k) => Math.max(clear(k) + 4, y0 + Hs * 0.3),
    detail: g.getObjectByName('detail') ?? g };
}

// Returns the faces it used ({ a, b, c }: armour, spine, pod) with the shaft (s), for exoframe; null if no shaft.
export function retrofit(kit, g, clear, rand) {
  const s = shaftOf(kit, g, clear);
  if (!s) return null;
  const { W, D, y0, y1, Hs, top, mat, detail, on, face, span } = s;
  // c: the most open face (ties by chance) for the pod; a, opposite, for the armour; b, the more open of the other two.
  const c = [0, 1, 2, 3].map((k) => [clear(k) + rand(), k]).sort((p, q) => p[0] - q[0])[0][1], a = (c + 2) % 4;
  const b = clear((c + 1) % 4) <= clear((c + 3) % 4) ? (c + 1) % 4 : (c + 3) % 4;

  // Face a: armoured plates, three staggered columns of modules three to six storeys tall, set out at different
  // depths, a storey apart; one column wraps round the corner onto the face before it.
  const d = (a + 3) % 4, cols = [[a, -span(a) * 0.3, 0.1], [a, span(a) * 0.05, 0.28], [a, span(a) * 0.36, 0.18], [d, span(d) * 0.38, 0.22]];
  for (const [k, u, start] of cols) {
    for (let y = y0 + Hs * start; y < y1 - Hs * 0.15;) {
      const h = (3 + Math.floor(rand() * 4)) * F, w = 2.8 + rand() * 1.2, deep = 0.45 + rand() * 0.4;
      face(k, g, w, h, deep, rand() < 0.5 ? mat.steel : mat.titanium, u, y + h / 2, 0.1);
      face(k, g, w + 0.4, 0.35, deep + 0.35, mat.dark, u, y + h + 0.17, 0); // a ledge on top of each module
      y += h + F;
    }
  }
  // Face b: a mechanical spine from the shaft's lower third to near its top, ribbed, with vent units on it.
  // It rises from the neighbour's roof on that side, if that is higher.
  const u = span(b) * (rand() < 0.5 ? -0.25 : 0.25), s0 = Math.max(y0 + Hs * 0.3, clear(b) + 0.5), s1 = y1 - Hs * 0.08;
  if (s1 - s0 > 8) {
    face(b, g, 3.6, s1 - s0, 1.8, mat.steel, u, (s0 + s1) / 2, 0.4);
    for (let y = s0 + 3; y < s1; y += 6) face(b, g, 4.2, 0.5, 2.4, mat.dark, u, y, 0.2);
    for (const t of [0.42, 0.62, 0.84]) { // vents, only on a spine and above the neighbour's roof
      const y = s0 + (s1 - s0) * t;
      if (y < top(b)) continue;
      face(b, g, 3.4, 3, 2.2, mat.grate, u, y, 2.2); // louvred ventilation unit, further out than the spine
      face(b, g, 3.6, 0.3, 2.4, mat.hazard, u, y + 1.65, 2.1); // a dull hazard band on its hood
      face(b, detail, 1.6, 1.6, 0.4, mat.small, u, y, 4.4); // fan housing on its face
    }
  }
  // Conduits: three pipes of different sizes up face b beside the spine, from street level to the vents.
  const side = Math.sign(u) || 1;
  [[0.3, -2.6], [0.45, -3.5], [0.22, -4.3]].forEach(([r, du], k) => {
    const end = s0 + (s1 - s0) * (0.5 + k * 0.12), [x, z] = on(b, u + side * du, (FACES[b][0] ? W / 2 : D / 2) + 0.3 + r);
    pipe(kit, g, [[x, y0 + 0.5, z], [x, end, z]], r, mat.steel, 8);
    for (let y = y0 + 4; y < end; y += 6) part(detail, box(r * 3, 0.2, r * 3, 0), mat.small, x, y, z); // clamps
  });
  // Face c: a machine pod cantilevered high up on raking struts, a grated maintenance platform under it and a
  // second one lower down at the other end of the face, each with a rail and one dim work lamp.
  const py = Math.max(top(c) + 7.5, y0 + Hs * 0.55), pu = span(c) * (rand() < 0.5 ? -0.15 : 0.15);
  if (py + 7 < y1) {
    face(c, g, 7, 10, 3, mat.titanium, pu, py, 0.2);
    face(c, g, 7.6, 0.6, 3.5, mat.dark, pu, py + 5.3, 0); // its roof
    face(c, g, 4, 5, 1.6, mat.steel, pu + Math.sign(pu || 1) * 4.5, py + 2, 0.2); // a smaller block beside it
    for (const du of [-2.6, 2.6]) {
      const strut = face(c, g, 0.45, 7, 0.45, mat.dark, pu + du, py - 7.5, 1.4), [nx, nz] = FACES[c];
      strut.rotation.set(nz * 0.45, 0, -nx * 0.45); // raking out from the wall up to the pod
    }
  }
  for (const [y, du] of [[py - 5.8, pu], [Math.max(top(c), y0 + Hs * 0.4), -pu * 2]]) {
    if (y + 2 > y1) continue;
    face(c, g, 6.5, 0.2, 1.6, mat.grate, du, y, 0);
    face(c, detail, 6.5, 1.1, 0.06, mat.small, du, y + 0.65, 1.5); // rail
    face(c, g, 0.3, 0.2, 0.15, mat.lamp, du + 2.8, y + 2.4, 0); // work lamp, always drawn like every light
  }
  return { a, b, c, s };
}

// Exoskeleton for a heavy tower (city.js), after its retrofit (`used`: what retrofit returned): the shaft held in a
// reinforced frame standing proud of one face, so its outline reads as engineered rather than a plain box from the
// air. The face is the first with two belts' height clear of the neighbouring roof (it stands out further than a
// plate): the one the retrofit left bare, else the armour face (the frame a metre out, in front of the plates),
// else the pod's (the pod hangs in front of it); never the spine's. Heavy columns just in from both its edges, from
// above the neighbour's roof to past the roof line; transfer belts across it every BELT metres; and between the
// belts mega braces crossing it in big X's, one bay left plain so the face stays lopsided. No lights.
const BELT = 14;
export function exoframe(g, clear, rand, { a, b, c, s }) {
  const { W, D, y0, y1, mat, on, face, span } = s, stop = y1 + 2.5, from = (k) => Math.max(y0 + 2, clear(k) + 1);
  const e = [[0, 1, 2, 3].find((k) => k !== a && k !== b && k !== c), a, c].find((k) => stop - from(k) >= 2 * BELT);
  if (e === undefined) return;
  const start = from(e), out = e === a ? 1 : 0, wall = (FACES[e][0] ? W : D) / 2, inner = span(e) - 1.2;
  for (const u of [-1, 1]) { // the columns
    const [x, z] = on(e, (u * inner) / 2, wall + out + 0.6);
    part(g, box(1.2, stop - start, 1.2, 1), mat.dark, x, (start + stop) / 2, z);
    part(g, box(1.6, 0.8, 1.6, 1), mat.steel, x, stop + 0.4, z); // a cap above the roof line
  }
  const belts = [];
  for (let y = start + BELT / 2; y < y1 - 2; y += BELT) belts.push(y);
  for (const y of belts) face(e, g, span(e), 1.1, 0.7, mat.steel, 0, y, out);
  const plain = belts.length > 2 ? Math.floor(rand() * (belts.length - 1)) : -1;
  for (let i = 0; i + 1 < belts.length; i++) {
    if (i === plain) continue;
    const h = belts[i + 1] - belts[i], tilt = Math.atan2(h, inner);
    for (const sign of [-1, 1]) { // the X: two braces, column to column across the bay, in the face's plane
      const m = face(e, g, Math.hypot(inner, h), 0.7, 0.5, mat.titanium, 0, belts[i] + h / 2, out + 0.2);
      if (FACES[e][0]) m.rotation.x = sign * tilt;
      else m.rotation.z = sign * tilt;
    }
  }
}

// Rooftop plant for a heavy tower, crowning it: on its highest solid top (the roof, its penthouse or its crown's
// plate, whichever is highest and at least 4 m across), a plant deck the size of that top carrying a heat exchanger
// (louvred grate sides under a steel lid) and two squat cooling stacks, and a pair of lattice masts of different
// heights rising from one corner. Sized to read from the air; no lights (the roof keeps its own).
const roofGear = new THREE.Box3();
// Take the roof's own unlit gear off tower g: what stands on the top `box` (in g's frame, `into` taking world to it),
// clear of its edges. The parapet and the corner lamps' posts stay, and so does every light.
function clearRoof(g, into, top) {
  const old = [];
  g.traverse((o) => {
    if (!o.isMesh || o.material.emissive?.getHex()) return;
    const q = roofGear.setFromObject(o).applyMatrix4(into);
    if (q.min.y >= top.max.y - 0.3 && q.min.x > top.min.x + 0.6 && q.max.x < top.max.x - 0.6 && q.min.z > top.min.z + 0.6 && q.max.z < top.max.z - 0.6) old.push(o);
  });
  for (const o of old) o.removeFromParent();
}
export function roofworks(kit, g, rand) {
  const mat = { steel: kit.steel(palette.gunmetal, 0.6), dark: kit.steel(palette.charcoal, 0.6),
    titanium: kit.steel(palette.weatheredTitanium, 0.6), grate: kit.mat('metal_grate_rusty', palette.gunmetal) };
  g.updateWorldMatrix(true, true);
  const into = g.matrixWorld.clone().invert();
  let top = null;
  g.traverse((o) => {
    if (!o.isMesh) return;
    const q = roofGear.setFromObject(o).applyMatrix4(into);
    if (q.max.x - q.min.x >= 4 && q.max.z - q.min.z >= 4 && (!top || q.max.y > top.max.y)) top = q.clone();
  });
  if (!top) return;
  const w = top.max.x - top.min.x, d = top.max.z - top.min.z, y = top.max.y, [px, pz] = [(top.min.x + top.max.x) / 2, (top.min.z + top.max.z) / 2];
  clearRoof(g, into, top); // the new plant replaces the roof's own
  const sx = rand() < 0.5 ? -1 : 1, sz = rand() < 0.5 ? -1 : 1; // the masts' corner; the exchanger sits away from it
  part(g, box(w * 0.92, 0.9, d * 0.92, 1), mat.dark, px, y + 0.45, pz); // the deck
  const hh = 3 + rand() * 2, [hx, hz] = [px - sx * w * 0.18, pz - sz * d * 0.12];
  part(g, box(w * 0.5, hh, d * 0.5, 1), mat.grate, hx, y + 0.9 + hh / 2, hz);
  part(g, box(w * 0.5 + 0.5, 0.5, d * 0.5 + 0.5, 1), mat.steel, hx, y + 1.15 + hh, hz);
  const r = Math.min(w, d) * 0.11;
  for (const k of [-1, 1]) { // cooling stacks beside the exchanger, on the masts' side
    const h = 2.2 + rand() * 1.8, [cx, cz] = [px + sx * w * 0.25, pz + k * d * 0.2];
    part(g, cyl(r, r * 1.15, h, 10), mat.titanium, cx, y + 0.9 + h / 2, cz);
    part(g, cyl(r * 1.08, r * 1.08, 0.35, 10), mat.dark, cx, y + 1.05 + h, cz);
  }
  for (const [f, du] of [[1, 0], [0.6, -1.8]]) { // lattice masts, the second shorter, in from the corner
    const h = (9 + rand() * 5) * f, ax = px + sx * (w / 2 - 1) + sx * du, az = pz + sz * (d / 2 - 1);
    for (const [ox, oz] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) part(g, box(0.16, h, 0.16, 0), mat.steel, ax + ox, y + 0.9 + h / 2, az + oz);
    for (let t = 2; t < h; t += 2.5) part(g, box(1.05, 0.14, 1.05, 0), mat.dark, ax, y + 0.9 + t, az);
  }
}

// The flagship (city.js): one tower by the central plaza rebuilt as a corporate headquarters from the Blender
// modules (tools/blender/flagship.py), so its silhouette changes from the air and it reads as cyberpunk with every
// light off. On its shaft, in gunmetal, slate, charcoal and dark crimson: on the face that looks most toward the
// city centre (`toward(k)`: how much face k does), an asymmetric four-storey mechanical extension set toward one
// corner on heavy knee brackets, fed by a conduit riser, and the tall corporate display above it; up the other
// street face, a lift shaft set in between structural fins, with a machine room above the roof and a conduit
// riser beside it; on the two faces left, above the neighbours' roofs, armoured columns and big cooling units;
// and on the roof a machinery crown with a gantry arm out over the showcase face and an angular communications
// assembly, in place of the roof's own gear. Its banner goes (the display takes its place). Corporation `corp`
// (a CORPS entry): its crimson mark and white name, dark in a blackout.
export function flagship(kit, g, clear, toward, rand, lit, [name, line, mark, lines]) {
  const s = shaftOf(kit, g, clear);
  if (!s) return false;
  const { W, D, y0, y1, Hs, on, span } = s, base = kit.industrial(lit), dark = base.dark;
  // The tower's own blue-grey, charcoal and dark crimson: gunmetal bodies, slate machinery, weathered-titanium
  // armour (light enough to read against the gunmetal at night), charcoal structure.
  const roles = { ...base, panel: kit.steel(palette.gunmetal, 0.5), mech: kit.steel(palette.slate, 0.6),
    armor: kit.steel(palette.weatheredTitanium, 0.6), deepred: kit.steel(palette.deepRed, 0.6), glass: kit.glass(palette.charcoal),
    face: lit ? kit.corp(name, line, mark, 256, 1152) : dark, info: lit ? kit.display(lines, 448, 128) : dark,
    grate: kit.mat('metal_grate_rusty', palette.gunmetal) };
  // Module `kind` on face k, `u` along it, its foot at height y, standing on the wall (its +z out of the face).
  const mount = (kind, k, u, y, extra = {}) => {
    const m = kit.foldDetail(kit.model(`flagship_${kind}`, { ...roles, ...extra }), [dark]), wall = (FACES[k][0] ? W : D) / 2;
    const [x, z] = on(k, u, wall);
    m.position.set(x, y, z);
    m.rotation.y = Math.atan2(FACES[k][0], FACES[k][1]);
    g.add(m);
    return m;
  };
  const banners = [];
  g.traverse((o) => { if (o.name === 'banner') banners.push(o); });
  for (const o of banners) o.removeFromParent();
  const open = [0, 1, 2, 3].sort((p, q) => clear(p) - clear(q) || toward(q) - toward(p));
  const show = open.slice(0, 2).sort((p, q) => toward(q) - toward(p))[0], lift = open.slice(0, 2).find((k) => k !== show);
  // A riser of `kind` (12 m segments stretched a little to fit) on face k at u, from y to `to`; none where there is
  // no height (a segment squashed flat has no normals: NaN on screen, which bloom spreads into black blocks).
  const riser = (kind, k, u, y, to) => {
    if (to <= y) return;
    const n = Math.max(1, Math.round((to - y) / 12)), seg = (to - y) / n;
    for (let i = 0; i < n; i++) mount(kind, k, u, y + i * seg).scale.y = seg / 12;
  };
  // Showcase face: the extension a third of the way up, set toward one corner on its three knee brackets
  // (they reach 8 m below it), a conduit riser feeding its underside from the podium; the display over it.
  const ext = Math.max(y0 + 9, clear(show) + 9, Math.min(y0 + Hs * 0.3, y1 - 42)), eu = 5.1 - span(show) / 2;
  // Its cooling and power assembly in weathered gunmetal, armoured in a medium-dark worn gunmetal close to the
  // tower's own (its slate struts and coils and charcoal louvre recesses keep the parts apart).
  mount('extension', show, eu, ext, { panel: kit.mat('rusty_painted_metal', palette.gunmetal, 0.7), armor: kit.steel(palette.wornGunmetal, 0.6) });
  riser('conduit', show, eu + 1.95, y0, ext - 9);
  if (ext + 17 + 22 <= y1 + 6) mount('ad', show, 0, ext + 17);
  // Lift face: the shaft set in between its fins, from the podium (or the neighbour's roof) to a machine room
  // over the roof; a second conduit riser up the rest of the face where there is room.
  const from = Math.max(y0, clear(lift)), side = rand() < 0.5 ? -1 : 1, lu = side * (span(lift) / 2 - 2.6);
  riser('lift', lift, lu, from, y1);
  mount('lift_top', lift, lu, y1);
  const cu = -side * (span(lift) / 2 - 1.7);
  if (Math.abs(cu - lu) > 5.4) riser('conduit', lift, cu - side * 0.25, from, y1);
  // The two faces left, above their neighbours' roofs: armoured columns on one; on the other, big cooling units
  // stacked under an armoured column. Columns are 12 m segments of staggered plates.
  const [a, b] = open.slice(2), above = (k) => Math.max(clear(k) + 1, y0 + 4);
  for (const u of [-span(a) * 0.24, span(a) * 0.24]) if (y1 - above(a) > 12) riser('armor', a, u, above(a) + (u > 0 ? 3 : 0), y1);
  let y = above(b);
  for (let k = 0; k < 2 && y + 8 < y1 - 6; k++, y += 10) mount('vent', b, 0, y);
  if (y1 - y > 12) riser('armor', b, -span(b) * 0.2, y, y1);
  // Crown: on the roof, scaled to it, its gantry arm (+x) out over the showcase face.
  g.updateWorldMatrix(true, true);
  clearRoof(g, g.matrixWorld.clone().invert(), new THREE.Box3(new THREE.Vector3(s.cx - W / 2, y1 - 1, s.cz - D / 2), new THREE.Vector3(s.cx + W / 2, y1, s.cz + D / 2)));
  const crown = kit.foldDetail(kit.model('flagship_crown', roles), [dark]), along = FACES[show][0] !== 0;
  crown.position.set(s.cx, y1, s.cz);
  crown.rotation.y = Math.atan2(-FACES[show][1], FACES[show][0]);
  crown.scale.set((along ? W : D) / 9, 1, (along ? D : W) / 7);
  g.add(crown);
  return true;
}
