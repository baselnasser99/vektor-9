// Materials: CC0 PBR texture sets and models (web/assets), and materials built on the textures in textures.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { palette } from './palette.js';
import { adTexture, concreteTexture, corpTexture, messageTexture, posterTexture, textTexture } from './textures.js';
import { STYLES, facadeMaterial, facadeTime } from './facade.js';
import { F } from './world.js';

const TEXTURES = ['rusty_corrugated_iron', 'rusty_painted_metal', 'box_profile_metal_sheet', 'metal_grate_rusty', 'aerial_asphalt_01'];
const RELIEF = ['blue_metal_plate', 'factory_wall', 'concrete_tiles']; // relief and roughness only (nor, arm), no colour map
// Each map's file type: WebP re-encoded by tools/assets/pack_textures.py, JPG where WebP measured softer
// (web/assets/textures/manifest.json; tests/js/texture_manifest.test.mjs checks they agree).
export const MAP_FORMAT = {
  rusty_corrugated_iron: { diff: 'webp', nor: 'webp', arm: 'webp' },
  rusty_painted_metal: { diff: 'webp', nor: 'webp', arm: 'webp' },
  box_profile_metal_sheet: { diff: 'webp', nor: 'webp', arm: 'webp' },
  metal_grate_rusty: { diff: 'webp', nor: 'webp', arm: 'jpg' },
  aerial_asphalt_01: { diff: 'jpg', nor: 'jpg', arm: 'webp' },
  blue_metal_plate: { nor: 'webp', arm: 'webp' },
  factory_wall: { nor: 'webp', arm: 'webp' },
  concrete_tiles: { nor: 'webp', arm: 'webp' },
};
// Glowing parts are dimmed by this factor everywhere, so neon accents without blowing out the frame.
const NEON = 0.65;

// A corporate sign's display, made to look digital in its own shader (no extra draw calls, no light): on a face
// (kind 0) the crimson mark breathes slowly, a soft scan band sweeps down every few seconds, fine scanlines drift
// and now and then one thin slice slips sideways for a moment; on an info display (kind 1) the amber text is
// redrawn left to right every few seconds. Nothing flashes, and with reduced motion there is no frame loop, so
// the time never advances and the sign holds still. phase keeps the signs out of step.
function liveSign(m, kind, phase) {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { sTime: facadeTime, sPhase: { value: phase }, sKind: { value: kind } });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float sTime, sPhase, sKind;`)
      .replace('#include <emissivemap_fragment>', `
        vec2 sUv = vEmissiveMapUv;
        float sT = sTime + sPhase;
        // A glitch: for a quarter second in every eleven, one thin band of the face slips sideways.
        float sGlitch = step(fract(sT / 11.0), 0.022) * step(abs(sUv.y - fract(sPhase * 0.37) * 0.8 - 0.1), 0.04);
        vec3 sE = texture2D(emissiveMap, sUv + vec2(sGlitch * 0.035 * (1.0 - sKind), 0.0)).rgb;
        if (sKind < 0.5) {
          float red = clamp((sE.r - max(sE.g, sE.b)) * 3.0, 0.0, 1.0);
          sE *= 1.0 + red * 0.4 * sin(sT * 1.5); // the mark breathes, about once every four seconds
          float sB = (sUv.y - (1.15 - fract(sT * 0.18) * 1.3)) * 12.0, band = exp(-sB * sB); // the scan band
          sE += sE * band * 0.8;
        } else {
          float reveal = fract(sT * 0.2) * 1.4; // redrawn left to right every five seconds
          sE *= smoothstep(reveal, reveal - 0.03, sUv.x) * 0.85 + 0.15;
        }
        sE *= 0.9 + 0.1 * sin(sUv.y * 180.0 - sT * 5.0); // fine scanlines drifting down
        totalEmissiveRadiance *= sE;`);
  };
  m.customProgramCacheKey = () => 'liveSign';
  return m;
}

// Projected light (holograms, tools/blender/holo_projectors.py): additive, unlit, no depth write, both sides, in
// its own shader. kind 0 is the floating image: the ad cast in the projector's tint, rising scanlines, a refresh
// line climbing every few seconds, fine grain, a faint shimmer, soft edges, a slow breath and, every nine seconds,
// one slice slipping sideways for a moment. kind 1 is a fan of light from the lens: brightest at the lens, fading
// to the image, with slow drifting streaks. Far away it fades to nothing (fog would add glow, not hide it).
// Nothing flashes; with reduced motion the time never advances.
const HOLO_VERT = `varying vec2 vUv; varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const HOLO_FRAG = `uniform sampler2D map; uniform vec3 tint; uniform float time, phase, kind, strength;
varying vec2 vUv; varying vec3 vWorld;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  float t = time + phase, far = exp(-distance(cameraPosition, vWorld) / 900.0);
  if (far < 0.02) discard; // past about 3.5 km it would add nothing: skip the work
  vec3 c;
  if (kind < 0.5) {
    vec2 uv = vUv;
    uv.x += step(fract(t / 9.0), 0.03) * step(abs(uv.y - fract(phase * 0.61)), 0.05) * 0.04; // the glitch slice
    uv.x += sin(uv.y * 14.0 + t * 2.3) * 0.0025; // shimmer
    vec3 tex = texture2D(map, uv).rgb;
    float l = dot(tex, vec3(0.2126, 0.7152, 0.0722));
    c = mix(tex, tint * l * 1.6, 0.35) + tint * 0.012; // a trace of fill: the projected volume, not a sheet
    c *= 0.72 + 0.28 * sin(uv.y * 220.0 - t * 6.0);
    float r = (uv.y - fract(t * 0.22)) * 18.0; // pow() of a negative is undefined in GLSL
    c += tint * 0.5 * exp(-r * r);
    c *= 0.92 + 0.08 * hash(floor(uv * vec2(90.0, 160.0)) + floor(t * 8.0));
    vec2 e = min(uv, 1.0 - uv);
    c *= smoothstep(0.0, 0.04, min(e.x, e.y)) * (0.88 + 0.12 * sin(t * 0.9));
  } else {
    float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
    c = tint * (0.16 * pow(max(1.0 - vUv.y, 0.0), 0.6) + 0.05) * smoothstep(0.0, 0.5, edge) * (0.75 + 0.25 * sin(vUv.x * 50.0 + t * 1.7));
  }
  gl_FragColor = vec4(c * strength * far, 1.0);
}`;
const hologram = (map, tint, kind, phase, strength) => new THREE.ShaderMaterial({
  uniforms: { map: { value: map }, tint: { value: new THREE.Color(tint) }, time: facadeTime, phase: { value: phase },
    kind: { value: kind }, strength: { value: strength } },
  vertexShader: HOLO_VERT, fragmentShader: HOLO_FRAG, transparent: true, depthWrite: false,
  blending: THREE.AdditiveBlending, side: THREE.DoubleSide });

// A display lit from within by its texture (signs, ads, screens): black where the texture is, glowing as drawn.
const lit = (map, intensity = NEON) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: map,
  emissiveIntensity: intensity });

// An animation phase (seconds) from a material's key, so no two signs run in step.
// A reactor's energy chamber (rooftech.js): deep crimson over one continuous surface, rich scarlet where a slow,
// irregular noise field rises through it, small coral highlights at its hottest points, and a slow breath per
// reactor (its phase from its place, so neighbours are out of step); a landmark's (kind 1) is stronger and now and
// then surges slowly. No flashing: the field drifts about a fifth of a metre a second and a breath takes fourteen
// seconds; with reduced motion the time never advances. Kind 2 (the telecom tower's core spindle) is a landmark's
// whose field also turns slowly about the model's vertical axis, once in about eighty seconds. Kind 3 is the telecom
// tower's crater: a reactor glowing in lava's colours, gold-white at the vent through orange and scarlet to crimson
// at the rim, soft energy rings running out from the core about every four seconds, a slow breath over the whole
// (reactorPulse, shared with the glow column in landmarks.js), a faint shimmer; nothing flashes, and with reduced
// motion it stands still. The red is
// corrected for AgX as the windows' are (facade.js fDeep), or it turns salmon. One material per kind, so every
// chamber in the city draws in one call.
// The telecom tower's reactor breath, in GLSL: a slow swell (about six seconds) with a softer second beat, never
// below 0.75; the crater and its glow column (landmarks.js) share it so they pulse together.
export const REACTOR_PULSE = 'float reactorPulse(float t) { return 0.75 + 0.2 * (0.5 + 0.5 * sin(t * 1.05)) + 0.05 * sin(t * 2.3); }';
function coreMaterial(kind) {
  const m = new THREE.MeshStandardMaterial({ color: palette.deepNavy, roughness: 0.35, metalness: 0, emissive: 0xffffff,
    emissiveIntensity: NEON * [1.7, 2.6, 3.6, 2.4][kind] }); // recessed behind ribs and bars, so brighter than a sign
  const c = (v) => ({ value: new THREE.Color(v) });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { cTime: facadeTime, cKind: { value: kind }, cBlood: c(palette.coreBlood),
      cCrimson: c(palette.coreCrimson), cScarlet: c(palette.coreScarlet), cCoral: c(palette.coreCoral),
      cOrange: c(palette.neonOrange), cGold: c(palette.sodium) });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCoreW, vCoreL;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvCoreW = (modelMatrix * vec4(transformed, 1.0)).xyz; vCoreL = transformed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCoreW, vCoreL; uniform float cTime, cKind; uniform vec3 cBlood, cCrimson, cScarlet, cCoral, cOrange, cGold;
        float cH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float cN(vec3 p) { // smooth value noise
          vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(cH(i), cH(i + vec3(1, 0, 0)), f.x), mix(cH(i + vec3(0, 1, 0)), cH(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(cH(i + vec3(0, 0, 1)), cH(i + vec3(1, 0, 1)), f.x), mix(cH(i + vec3(0, 1, 1)), cH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }
        ${REACTOR_PULSE}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float cPh = fract(sin(dot(floor(vCoreW.xz / 16.0), vec2(127.1, 311.7))) * 43758.5453);
        float cT = cTime + cPh * 60.0;
        float cBreath = 0.86 + 0.14 * sin(cT * 0.45);
        // Slow, irregular variation over one continuous surface, drifting upward: plasma, not stripes or windows.
        vec3 cQ = vCoreW;
        if (cKind > 1.5) { float cA = cT * 0.08; cQ = vec3(mat2(cos(cA), -sin(cA), sin(cA), cos(cA)) * vCoreL.xz, vCoreL.y).xzy; }
        vec3 cP = cQ * 0.55 + vec3(0.0, -cT * 0.12, 0.0);
        float cV = 0.65 * cN(cP) + 0.35 * cN(cP * 2.1 + vec3(5.2, -cT * 0.1, 1.3));
        float cSurge = cKind > 0.5 ? pow(max(sin(cT * 0.29) * sin(cT * 0.17 + 1.3), 0.0), 4.0) : 0.0;
        vec3 cE = mix(cBlood, cCrimson, 0.5 + 0.5 * cBreath);
        cE = mix(cE, cScarlet, smoothstep(0.45, 0.8, cV) * 0.8);
        cE = mix(cE, cCoral, smoothstep(0.78, 0.95, cV) * (0.35 + 0.65 * cSurge));
        cE -= vec3(0.0, 0.13, 0.07) * cE.r * 0.8;
        if (cKind > 2.5) { // reactor glow, hottest at the vent, rings running outward
          float lr = length(vCoreL.xz);
          float wave = 0.5 + 0.5 * sin(lr * 0.9 - cTime * 1.6);
          float h = 1.0 - smoothstep(0.5, 10.0, lr);
          h = clamp(0.85 * h + 0.25 * wave * (1.0 - 0.6 * h) + 0.08 * cN(vec3(vCoreL.xz * 0.6, cTime * 0.5)), 0.0, 1.0);
          vec3 cL = mix(cCrimson, cScarlet, smoothstep(0.1, 0.4, h));
          cL = mix(cL, cOrange, smoothstep(0.4, 0.7, h));
          cL = mix(cL, cGold, smoothstep(0.75, 1.0, h));
          cL -= vec3(0.0, 0.13, 0.07) * cL.r * 0.8 * (1.0 - smoothstep(0.4, 0.7, h)); // keep the reds deep under AgX
          cE = cL * reactorPulse(cTime); cBreath = 1.0; cSurge = 0.0;
        }
        totalEmissiveRadiance *= cE * (cBreath + 0.45 * cSurge);`);
  };
  m.customProgramCacheKey = () => 'core';
  return m;
}

// The telecom tower's power conduits (tools/blender/telecom_tower.py): scarlet, brightest at the reactor chamber's lip
// (13.5 m from the tower's axis) and a quarter as bright at the containment ring (21 m), with a slow pulse running
// inward along each at about 2.4 m/s, each conduit out of step with the next. With reduced motion the time never
// advances.
function conduitMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: palette.deepNavy, roughness: 0.4, metalness: 0, emissive: palette.coreScarlet,
    emissiveIntensity: NEON * 1.6 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.qTime = facadeTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vQ;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvQ = transformed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vQ; uniform float qTime;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float qR = length(vQ.xz), qIn = smoothstep(21.0, 13.5, qR);
        float qPulse = pow(0.5 + 0.5 * sin(qR * 0.5 + qTime * 1.2 + atan(vQ.z, vQ.x) * 3.0), 8.0);
        totalEmissiveRadiance *= (0.25 + 0.75 * qIn) * (0.55 + 0.9 * qPulse);`);
  };
  m.customProgramCacheKey = () => 'conduit';
  return m;
}

// Concrete and wall surfaces sampled in world space instead of each box's own UVs (geometry.js projectUV, 4 m per
// tile), so the texture no longer repeats every 4 m and lines up with every box. The texture is projected along the
// face's main world axis. The fine sample is the mean of a 14 m tile and a mirrored 22.6 m tile (incommensurate, so
// neither period shows). It is multiplied by the same texture blurred, 90 m across and turned 37 degrees, for slow
// weathering. Walls between the two side axes (round and slanted parts) blend both side projections by the normal, so
// a faceted cylinder shows no step where its facets change axis. Last comes a small brightness change per building:
// a facade's building id, or a slow noise over the ground plan for plain concrete. Glass, windows and lights are
// left alone: facade() draws them over the wall.
// Tiles in metres; blend: where on the side normal's share x / (x + z) the wall blend starts and ends.
export const SURF_TILES = { fine: 14, mirror: 22.6, macro: 90, blend: [0.2, 0.8] }; // tests/js/surfaces.test.mjs
const f1 = (v) => v.toFixed(1);
// Metal panel walls (every non-glass facade but the old town's): metalness and roughness (per panel, from-to), and how
// much more of the environment the panels take than the concrete did, so walls read no darker than it at night.
export const PANEL = { metal: 0.45, rough: [0.3, 0.45], env: 3.5 };
// scale multiplies every tile (the desert's ground: 5); land adds, as brightness on the ground's own tones, dune bands
// about 240 m apart bent by a slow noise, darker gravel washes, lighter sand drifts, near wind ripples and a second
// sample 31 m across turned 65 degrees.
export function worldSurface(m, facade = false, { scale = 1, land = false } = {}) {
  const T = { fine: SURF_TILES.fine * scale, mirror: SURF_TILES.mirror * scale, macro: SURF_TILES.macro * scale };
  const panels = facade && m.userData.facade !== 'old', g = (v) => v.toFixed(2); // the old town keeps its brick and concrete
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    // Uniforms, not shader text, so every scale and the desert's land share one program (values as the text had them).
    Object.assign(shader.uniforms, { sTile: { value: new THREE.Vector3(+f1(T.fine), +f1(T.mirror), +f1(T.macro)) },
      sBlot: { value: +f1(40 * scale) }, sLand: { value: land ? 1 : 0 } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSW, vSN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 sW = vec4(transformed, 1.0); vec3 sN = objectNormal;
        #ifdef USE_INSTANCING
          sW = instanceMatrix * sW; sN = mat3(instanceMatrix) * sN;
        #endif
        vSW = (modelMatrix * sW).xyz; vSN = mat3(modelMatrix) * sN;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSW, vSN;
        uniform vec3 sTile; // fine, mirror and macro tiles (metres)
        uniform float sBlot, sLand;
        float sHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float sNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(sHash(i), sHash(i + vec2(1, 0)), f.x), mix(sHash(i + vec2(0, 1)), sHash(i + vec2(1, 1)), f.x), f.y);
        }
        float sLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
        float sJoint = 0.0, sPanel = 0.5;
        // The surface on one projection plane p (metres), with its screen derivatives: explicit, so it may be called
        // where neighbouring pixels take different branches.
        vec3 sShade(sampler2D tex, vec2 p, vec2 dx, vec2 dy, float mean) { // tex: the map, declared only after this
          const mat2 turn = mat2(0.8, -0.6, 0.6, 0.8); // 37 degrees
          vec2 m = vec2(-1.0, 1.0); // mirrored: the canvas's streaks stay upright
          vec3 fine = 0.5 * (textureGrad(tex, p / sTile.x, dx / sTile.x, dy / sTile.x).rgb
            + textureGrad(tex, m * p / sTile.y + 0.5, m * dx / sTile.y, m * dy / sTile.y).rgb);
          // blurred (lod 3): sharp, its streaks would draw slanted lines
          float macro = sLum(textureLod(tex, turn * p / sTile.z + 0.31, 3.0).rgb) / mean;
          return fine * clamp(1.0 + (macro - 1.0) * 2.5, 0.6, 1.4);
        }`)
      .replace('#include <map_fragment>', `
        vec3 sA = abs(vSN);
        float sMean = sLum(textureLod(map, vec2(0.5), 12.0).rgb); // the whole texture's average (its last mip)
        vec2 sX = vSW.zy, sZ = vSW.xy, sY = vSW.xz;
        vec2 sXdx = dFdx(sX), sXdy = dFdy(sX), sZdx = dFdx(sZ), sZdy = dFdy(sZ), sYdx = dFdx(sY), sYdy = dFdy(sY); // before any branch
        vec3 sTex;
        if (sA.y >= sA.x && sA.y >= sA.z) sTex = sShade(map, sY, sYdx, sYdy, sMean);
        else {
          float sW = smoothstep(${SURF_TILES.blend.join(", ")}, sA.x / (sA.x + sA.z)); // 1: faces x, 0: faces z (one sample within about 14 degrees of either)
          if (sW > 0.999) sTex = sShade(map, sX, sXdx, sXdy, sMean);
          else if (sW < 0.001) sTex = sShade(map, sZ, sZdx, sZdy, sMean);
          else sTex = mix(sShade(map, sZ, sZdx, sZdy, sMean), sShade(map, sX, sXdx, sXdy, sMean), sW);
        }
        sTex *= 0.9 + 0.2 * ${facade ? 'sHash(vec2(vFB, 3.1))' : 'sNoise(vSW.xz / sBlot)'};
        if (sLand > 0.5) {
          vec2 q = vSW.xz;
          const mat2 turn2 = mat2(0.42, -0.91, 0.91, 0.42);
          vec2 q2 = turn2 * q / 31.0;
          float second = sLum(textureGrad(map, q2, dFdx(q2), dFdy(q2)).rgb) / sMean;
          float dune = sin(dot(q, vec2(0.6, 0.8)) / 38.0 + 6.0 * sNoise(q / 260.0));
          float wash = smoothstep(0.58, 0.78, sNoise(q / 420.0 + 7.3)), drift = smoothstep(0.6, 0.82, sNoise(q / 180.0 + 3.1));
          float rip = sin(dot(q, vec2(0.6, 0.8)) / 0.35 + 3.0 * sNoise(q / 9.0)) * (1.0 - smoothstep(0.05, 0.4, length(fwidth(q))));
          sTex *= mix(1.0, second, 0.55) * (1.0 + 0.2 * dune) * (1.0 - 0.38 * wash) * (1.0 + 0.28 * drift) * (1.0 + 0.07 * rip);
        }
        ${panels ? `// metal panels 3 m wide and a storey tall, a dark joint between (faded out far away), each panel its own
        // sheen; their colour the concrete's average (its last mip), so with the wall's tone the wall keeps today's colour
        vec2 sPanelUv = vec2(vFU / 3.0, vSW.y / ${f1(F)}), sCell = floor(sPanelUv);
        vec2 sOff = (0.5 - abs(fract(sPanelUv) - 0.5)) * vec2(3.0, ${f1(F)}); // metres to the nearest joint
        float sFw = max(fwidth(vFU), fwidth(vSW.y));
        sJoint = (1.0 - smoothstep(0.04, 0.04 + sFw, min(sOff.x, sOff.y))) * (1.0 - smoothstep(0.08, 0.3, sFw));
        sPanel = sHash(sCell + vec2(vFB * 7.0, 0.0));
        sTex = textureLod(map, vec2(0.5), 12.0).rgb * (0.92 + 0.16 * sHash(vec2(vFB, 3.1))) * (0.94 + 0.12 * sPanel) * (1.0 - 0.4 * sJoint);` : ''}
        diffuseColor.rgb *= sTex;`);
    if (panels) shader.fragmentShader = shader.fragmentShader // before facade()'s glass mix, which keeps the panes as they are
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(${g(PANEL.rough[0])} + ${g(PANEL.rough[1] - PANEL.rough[0])} * sPanel, 0.8, sJoint);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(${g(PANEL.metal)}, 0.2, sJoint);`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        iblIrradiance *= ${g(PANEL.env)};
        #if defined( RE_IndirectSpecular )
          radiance *= mix(${g(PANEL.env)}, 1.0, fShine);
        #endif`);
  };
  if (!facade) m.userData.instancing = true; // reads instanceMatrix above (merge.js instanceable)
  m.customProgramCacheKey = () => `${prevKey}:world${panels ? ':panels' : ''}`;
  return m;
}

// Paving on a worldSurface material's top faces: a relief and roughness set (nor, arm) sampled from above in world
// space, `tile` metres a set (concrete_tiles: slabs of about 60 cm, their joints from its AO); kerb stones: a dark
// joint every `joint` metres along x and z, faded out far away, and a lighter worn top.
export function paved(m, set, tile, joint = 0) {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    if (set) Object.assign(shader.uniforms, { pNor: { value: set.normalMap }, pArm: { value: set.roughnessMap } });
    // Uniforms, not shader text, so every tile and joint share one program (values as the text had them; joint 0: none).
    Object.assign(shader.uniforms, { pTile: { value: +tile.toFixed(2) }, pJoint: { value: +joint.toFixed(2) } });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float pTile, pJoint;\n${set ? 'uniform sampler2D pNor, pArm;' : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float pTop = smoothstep(0.7, 0.9, abs(vSN.y));
        ${set ? `vec2 pUv = vSW.xz / pTile;
        vec3 pArmV = texture2D(pArm, pUv).rgb;
        roughnessFactor = mix(roughnessFactor, clamp(pArmV.g * 1.1, 0.3, 1.0), pTop);
        diffuseColor.rgb *= mix(1.0, 0.45 + 0.55 * smoothstep(0.45, 0.88, pArmV.r), pTop); // the slab joints (its AO)` : ''}
        if (pJoint > 0.0) {
          vec2 jq = vSW.xz / pJoint, jw = fwidth(jq);
          vec2 jd = (0.5 - abs(fract(jq) - 0.5)) / max(jw, vec2(1e-4));
          float j = (1.0 - smoothstep(0.5, 1.5, min(jd.x, jd.y))) * (1.0 - smoothstep(0.15, 0.5, max(jw.x, jw.y)));
          diffuseColor.rgb *= (1.0 - 0.55 * j) * (1.0 + 0.25 * smoothstep(0.85, 1.0, vSN.y));
          roughnessFactor = mix(roughnessFactor, 1.0, j);
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${set ? `if (pTop > 0.01) { // the slabs' relief, from above (tangent +x, bitangent -z)
          vec3 pt = texture2D(pNor, pUv).xyz * 2.0 - 1.0; pt.xy *= 1.6;
          vec3 pw = normalize(vec3(pt.x, pt.z, -pt.y)) * sign(vSN.y);
          normal = normalize(mix(normal, normalize((viewMatrix * vec4(pw, 0.0)).xyz), pTop));
        }` : ''}`);
  };
  m.customProgramCacheKey = () => `${prevKey}:paved:${!!set}`;
  return m;
}

const phaseOf = (key) => ([...key].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7) % 997) * 0.37;

// models: the glTF models (web/assets/models) this page uses; the city's are its own (telecom_tower,
// ADR-0005), the rest CC0 kit pieces for close-ups.
export async function loadKit(renderer, models = [], base = './assets') {
  const tl = new THREE.TextureLoader();
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const tex = (name, m, srgb) => tl.loadAsync(`${base}/textures/${name}/${m}.${MAP_FORMAT[name][m]}`).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  const maps = {};
  await Promise.all([...TEXTURES.map(async (name) => {
    const [map, normalMap, arm] = await Promise.all([
      tex(name, 'diff', true), tex(name, 'nor'), tex(name, 'arm')]);
    // arm packs AO, roughness and metalness into R, G and B, which is what three.js reads from each map.
    maps[name] = { map, normalMap, aoMap: arm, roughnessMap: arm, metalnessMap: arm };
  }), ...RELIEF.map(async (name) => {
    const [normalMap, arm] = await Promise.all([tex(name, 'nor'), tex(name, 'arm')]);
    maps[name] = { normalMap, roughnessMap: arm };
  })]);
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), scenes = {}; // packed by gltfpack (tools/assets/gltfpack.py)
  const url = (name) => `${base}/models/${name.includes('/') ? name : `${name}/${name}`}.glb`; // a kit's parts share a folder
  await Promise.all(models.map(async (name) => (scenes[name] = (await gltf.loadAsync(url(name))).scene)));

  const cache = new Map();
  // Cached by key; the key doubles as the material's name, which ?bench uses to report where triangles go.
  const once = (key, make) => {
    if (!cache.has(key)) cache.set(key, Object.assign(make(), { name: key }));
    return cache.get(key);
  };
  return {
    // Textured material, tinted by a palette color; roughness below 1 makes it wetter.
    mat: (name, color = 0xffffff, roughness = 1) => once(`${name}:${color}:${roughness}`, () =>
      new THREE.MeshStandardMaterial({ ...maps[name], color, metalness: 1, roughness })),
    // Smooth painted steel: flat color with only the worn metal's surface relief and roughness.
    steel: (color, roughness = 0.5) => once(`steel:${color}:${roughness}`, () => new THREE.MeshStandardMaterial({
      color, metalness: 0.25, roughness: Math.max(roughness, 0.6), normalMap: maps.rusty_painted_metal.normalMap, normalScale: new THREE.Vector2(0.35, 0.35) })),
    // Bright metal for trims (caps, frames, roof edges, crowns, the plant's bands), asked for by name: its tone lifted
    // halfway to the crowns' cool grey so it has something to reflect with.
    trim: (color) => once(`trim:${color}`, () => new THREE.MeshStandardMaterial({
      color: new THREE.Color(color).lerp(new THREE.Color(palette.crownWhite), 0.5), metalness: 1, roughness: 0.2 })),
    // Metal cladding, flat panels or ribbed sheet: one of the two relief sets' surface and roughness, the colour given.
    panel: (color, ribbed = false) => once(`panel:${color}:${ribbed}`, () => {
      const set = maps[ribbed ? 'factory_wall' : 'blue_metal_plate'];
      return new THREE.MeshStandardMaterial({ color, metalness: 0.7, roughness: 1, roughnessMap: set.roughnessMap,
        normalMap: set.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), envMapIntensity: 1.6 });
    }),
    // Panel cladding in the colour given (the plant's shells, stacks, dome, pipes and hall): UVs in metres round and up
    // (plant.js clad), a seam every 1.6 m round and a joint every 2.4 m up, each panel its own shade and sheen, a
    // darker course every fourth; seams fade out far away.
    cladding: (color) => once(`cladding:${color}`, () => {
      const m = new THREE.MeshStandardMaterial({ color, metalness: 0.2, roughness: 0.36, map: once('white', () => Object.assign(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1), { needsUpdate: true })) });
      m.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          vec2 cq = vMapUv / vec2(1.6, 2.4), cw = fwidth(cq), cell = floor(cq);
          vec2 cd = (0.5 - abs(fract(cq) - 0.5)) / max(cw, vec2(1e-4));
          float seam = (1.0 - smoothstep(0.6, 1.8, min(cd.x, cd.y))) * (1.0 - smoothstep(0.2, 0.6, max(cw.x, cw.y)));
          float ch = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
          float course = step(3.0, mod(cell.y, 4.0));
          diffuseColor.rgb *= (0.88 + 0.2 * ch) * (1.0 - 0.14 * course) * (1.0 - 0.28 * seam);`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(0.26 + 0.2 * ch, 0.8, seam);`);
      };
      m.customProgramCacheKey = () => 'cladding';
      return m;
    }),
    // The tree kit's one material (trees.js): every part of a tree in one draw, told apart by the vertex attribute
    // aPart: 0 trunk (charcoal steel), 1 leaves (the tree's own palette tint, an instance colour, matte, with a fine
    // two-scale speckle in the model's space that fades out where it would shimmer), 2 the planter's light line (dim
    // crimson, as on the plant kit; dark where the instance's aLit is 0, a blackout), 3 the planter's body (charcoal).
    // The planter keeps its own size: its vertices undo the instance's scale (a tree's height). depth: the same for
    // the shadow map.
    trees: (depth = false) => once(`trees:${depth}`, () => {
      const m = depth ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
        : new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, roughness: 1, envMapIntensity: 0.25 });
      const u = { tBody: { value: new THREE.Color(palette.charcoal) }, tGlow: { value: new THREE.Color(palette.winCrimson).multiplyScalar(1.2 * NEON) },
        tDark: { value: new THREE.Color(palette.deepNavy) } };
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, u);
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float aPart;\nattribute float aLit;\nvarying float vPart;\nvarying float vLit;\nvarying vec3 vLeaf;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            vPart = aPart;
            vLit = aLit;
            vLeaf = position;
            #ifdef USE_INSTANCING
              transformed /= mix(1.0, length(instanceMatrix[0].xyz), step(1.5, aPart));
            #endif`);
        if (depth) return;
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          uniform vec3 tBody, tGlow, tDark;
          varying float vPart;
          varying float vLit;
          varying vec3 vLeaf;
          float lh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float lnoise(vec3 p) {
            vec3 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(lh(i), lh(i + vec3(1, 0, 0)), f.x), mix(lh(i + vec3(0, 1, 0)), lh(i + vec3(1, 1, 0)), f.x), f.y),
              mix(mix(lh(i + vec3(0, 0, 1)), lh(i + vec3(1, 0, 1)), f.x), mix(lh(i + vec3(0, 1, 1)), lh(i + vec3(1, 1, 1)), f.x), f.y), f.z);
          }`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            float isLeaf = step(0.5, vPart) * step(vPart, 1.5), isGlow = step(1.5, vPart) * step(vPart, 2.5);
            float lw = length(fwidth(vLeaf * 14.0)), leafy = 0.6 * lnoise(vLeaf * 5.0) + 0.4 * lnoise(vLeaf * 14.0);
            diffuseColor.rgb *= mix(1.0, 0.45 + 1.1 * leafy, 1.0 - smoothstep(0.4, 1.4, lw));
            diffuseColor.rgb = mix(mix(tBody, tDark, isGlow), diffuseColor.rgb, isLeaf);`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.8, 1.0, isLeaf);')
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(0.25, 0.0, isLeaf);')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tGlow * isGlow * vLit;');
      };
      m.customProgramCacheKey = () => `trees:${depth}`;
      return m;
    }),
    // The vehicle kit's one material (vehicles.js): every part of a vehicle in one draw, told apart by
    // aPart (vehicles.js SLOT): 0 body (the instance's colour, satin paint), 1 glass (dark, smooth), 2 trim
    // (graphite metal), 3 tyres (near black, matte), 4 head light (glare), 5 tail light (red), 6 the taxi sign
    // (sodium), 7 the flying cars' hover glow (cold cyan). Lights are dark where the instance's aLit is 0 (parked).
    vehicles: () => once('vehicles', () => {
      const m = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.2, roughness: 0.7, envMapIntensity: 0.5 });
      const u = { vGlass: { value: new THREE.Color(palette.charcoal) }, vTrim: { value: new THREE.Color(palette.graphite) },
        vTyre: { value: new THREE.Color(palette.charcoal).multiplyScalar(0.4) }, vOff: { value: new THREE.Color(palette.deepNavy) },
        vHead: { value: new THREE.Color(palette.glare).multiplyScalar(1.8 * NEON) }, vTail: { value: new THREE.Color(palette.neonRed).multiplyScalar(2.2 * NEON) },
        vSign: { value: new THREE.Color(palette.sodium).multiplyScalar(1.8 * NEON) }, vHover: { value: new THREE.Color(palette.coldCyan).multiplyScalar(1.0 * NEON) } };
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, u);
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float aPart;\nattribute float aLit;\nvarying float vPart;\nvarying float vLit;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = aPart;\nvLit = aLit;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          uniform vec3 vGlass, vTrim, vTyre, vOff, vHead, vTail, vSign, vHover;
          varying float vPart;
          varying float vLit;
          float is(float k) { return step(abs(vPart - k), 0.5); }`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            float light = step(3.5, vPart);
            diffuseColor.rgb = diffuseColor.rgb * is(0.0) + vGlass * is(1.0) + vTrim * is(2.0) + vTyre * is(3.0) + vOff * light;`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = 0.7 * is(0.0) + 0.35 * is(1.0) + 0.6 * is(2.0) + 0.9 * is(3.0) + 0.5 * light;')
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = 0.2 * is(0.0) + 0.1 * is(1.0) + 0.4 * is(2.0) + 0.3 * light;')
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            totalEmissiveRadiance += (vHead * is(4.0) + vTail * is(5.0) + vSign * is(6.0) + vHover * is(7.0)) * vLit;`);
      };
      m.customProgramCacheKey = () => 'vehicles';
      return m;
    }),
    glass: (color = palette.glassBand) => once(`glass:${color}`, () =>
      new THREE.MeshStandardMaterial({ color, metalness: 0.2, roughness: 0.4 })),
    // See-through tinted glass, e.g. over the reactor core; glow tints it as if lit from behind (a booth's interior).
    veil: (color, opacity, glow = null, intensity = 0) => once(`veil:${color}:${opacity}${glow === null ? '' : `:${glow}:${intensity}`}`, () =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.25, transparent: true, opacity, emissive: glow ?? 0, emissiveIntensity: intensity * NEON })),
    glow: (color, intensity = 2.5) => once(`glow:${color}:${intensity}`, () =>
      new THREE.MeshStandardMaterial({ color: palette.deepNavy, emissive: color, emissiveIntensity: intensity * NEON })),
    // The one red warning light (masts, machinery, industry, security indicators, red roof strips and corner
    // lines): deep crimson, steady, bright enough to cut through the red haze and bloom; one material so every lamp
    // in the city merges into a single draw call.
    warning() { return this.glow(palette.crimson, 8); },
    // The plant's red light (plant.js: a tower's throat, the rim and ring lines, the hall's windows and lamps): a glow
    // breathing with the telecom tower's reactor (REACTOR_PULSE on the shared clock, as its rim light does), its reds
    // kept deep under AgX. One material per colour and strength, so every plant's merges into one draw call; with
    // reduced motion the clock stands still and so does the light.
    breathe: (color, intensity) => once(`breathe:${color}:${intensity}`, () => {
      const m = new THREE.MeshStandardMaterial({ color: palette.deepNavy, emissive: color, emissiveIntensity: intensity * NEON });
      m.onBeforeCompile = (s) => {
        s.uniforms.bTime = facadeTime;
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>\nuniform float bTime;\n${REACTOR_PULSE}`)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            totalEmissiveRadiance *= reactorPulse(bTime) / 0.875;
            totalEmissiveRadiance -= vec3(0.0, 0.13, 0.07) * totalEmissiveRadiance.r * 0.8;`);
      };
      m.customProgramCacheKey = () => 'breathe';
      return m;
    }),
    // Sidewalk paving (the concrete in its tone with concrete_tiles' slab relief) and kerb stones (paved above).
    paving: (color) => once(`paving:${color}`, () => paved(worldSurface(new THREE.MeshStandardMaterial({
      map: once('concreteMap', concreteTexture), color, roughness: 0.9, metalness: 0 })), maps.concrete_tiles, 4.8)),
    kerb: (color) => once(`kerb:${color}`, () => paved(worldSurface(new THREE.MeshStandardMaterial({
      map: once('concreteMap', concreteTexture), color, roughness: 0.85, metalness: 0 })), null, 0, 1.0)),
    // Cast concrete drawn in code (soft blotches, rain streaks), sampled in world space (worldSurface above).
    concrete: (color) => once(`concrete:${color}`, () => worldSurface(new THREE.MeshStandardMaterial({
      map: once('concreteMap', concreteTexture), color, roughness: 0.9, metalness: 0 }))),
    // Facade with windows (facade.js), by kind: office and luxury glass curtain walls, or windows in a wall: homes
    // (residential), shopfronts, old brick or weathered concrete, industrial strip windows. Unlit (blackout): every
    // room dark. seed varies which rooms are lit, and for old walls whether they are brick.
    windows: (seed = 1, lit = true, concrete = false, kind = concrete ? 'residential' : 'office') =>
      once(`windows:${seed}:${lit}:${kind}`, () => {
        const m = facadeMaterial(kind, {
          lit, seed, color: kind === 'old' ? (seed % 2 ? palette.brick : palette.roseGrey) : palette.slate,
          map: STYLES[kind].glass ? null : once('concreteMap', concreteTexture) });
        return m.map ? worldSurface(m, true) : m;
      }),
    // Lit sign with an invented word: glowing text and frame on a dark panel.
    sign: (text, color, vertical = false) => once(`sign:${text}:${color}:${vertical}`, () =>
      lit(textTexture(text, color, vertical, palette.deepNavy), 1.6 * NEON)),
    // Billboard ad: an invented word over bands of color, lit from within.
    billboard: (text, a, b) => once(`ad:${text}:${a}:${b}`, () => lit(adTexture(text, a, b), 1.1 * NEON)),
    // Advertisement on a billboard display (textures.js posterTexture), lit from within; size in pixels.
    poster: (brand, line, product, ink, accent, w, h) => once(`poster:${brand}:${w}x${h}`, () =>
      lit(posterTexture(brand, line, product, ink, accent, w, h))),
    // A traffic sign's dot-matrix message (textures.js messageTexture): lines of text.
    message: (lines, w, h) => once(`message:${lines.join('/')}:${w}x${h}`, () => lit(messageTexture(lines, w, h))),
    // A large corporate sign's face (textures.js corpTexture), lit from within; size in pixels.
    corp: (name, line, mark, w, h, ink, markColor) => once(`corp:${name}:${w}x${h}`, () =>
      liveSign(lit(corpTexture(name, line, mark, w, h, ink, markColor), 1.4 * NEON), 0, phaseOf(`${name}${w}`))),
    // A projected ad (hologram above): the ad in the corporate-sign style, cast in its ink as the projector's tint.
    projection: (name, line, mark, ink, markColor, w, h) => once(`projection:${name}:${w}x${h}`, () =>
      hologram(corpTexture(name, line, mark, w, h, ink, markColor, true), ink, 0, phaseOf(`${name}${w}`), 1.5)),
    // The fans of light from a projector's lens, one per tint.
    beam: (tint) => once(`beam:${tint}`, () => hologram(null, tint, 1, 0, 1)),
    // A reactor's energy chamber (coreMaterial above): kind 0 ordinary, 1 a landmark's, 2 the telecom tower's (turning).
    core: (kind = 0) => once(`core:${kind}`, () => coreMaterial(kind)),
    // The telecom tower's pulsing power conduits (conduitMaterial above).
    conduit: () => once('conduit', conduitMaterial),
    // A corporate sign's amber info display: a traffic sign's dot-matrix message, redrawn now and then (liveSign).
    display: (lines, w, h) => once(`display:${lines.join('/')}:${w}x${h}`, () =>
      liveSign(lit(messageTexture(lines, w, h)), 1, phaseOf(lines.join()))),
    // Hologram: see-through, additive, with scanlines.
    holo: (text, color) => once(`holo:${text}:${color}`, () => new THREE.MeshBasicMaterial({
      map: textTexture(text, color, false, null), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide })),
    // One of our Blender models (ADR-0005): a copy whose meshes, named by material role, get roles[role]. Throws
    // on a role the caller has no material for, so a re-export with a new role cannot slip through unlit.
    model(name, roles) {
      const g = this.piece(name);
      g.traverse((o) => {
        if (!o.isMesh) return;
        const role = o.material.name;
        o.material = roles[role];
        if (!o.material) throw new Error(`${name}: no material for role ${role} (mesh ${o.name})`);
      });
      return g;
    },
    // A model's near-camera detail is merged per sector, so every material in it is a draw call in every sector that
    // has one: keep the materials in `keep`, move its lights (anything emissive) to the always-drawn model, and give
    // every other part one common steel.
    foldDetail(g, keep = []) {
      const detail = g.getObjectByName('detail'), metal = this.steel(palette.gunmetal, 0.6);
      for (const o of [...detail.children]) {
        if (o.material.emissive?.getHex()) g.add(o);
        else if (!keep.includes(o.material)) o.material = metal;
      }
      return g;
    },
    // The painted steels and dim lights the street-level Blender models share (storefronts, shop strips, skybridges),
    // by role. In a blackout (lit false) the lights are dark steel too.
    industrial(lit = true) {
      const dark = this.steel(palette.charcoal, 0.6), off = (m) => (lit ? m : dark);
      return {
        graphite: this.steel(palette.graphite, 0.6), steel: this.steel(palette.gunmetal, 0.6), olive: this.steel(palette.oliveGrey, 0.6),
        titanium: this.steel(palette.weatheredTitanium, 0.6), hazard: this.steel(palette.hazardPaint, 0.7), dark,
        sheet: this.mat('box_profile_metal_sheet', palette.gunmetal), interior: off(this.glow(palette.warmWindow, 0.5)),
        lamp: off(this.glow(palette.dirtyAmber, 1.2)), glow_amber: off(this.glow(palette.agedAmber, 1)),
        glow_cyan: off(this.glow(palette.coldCyan, 0.8)), red: off(this.warning()),
      };
    },
    // A named piece from a CC0 model, or the whole model when no node is given; its sheet offset is cleared.
    piece(model, node) {
      const obj = (node ? scenes[model].getObjectByName(node) : scenes[model]).clone();
      obj.position.set(0, 0, 0);
      obj.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
      return obj;
    },
  };
}
