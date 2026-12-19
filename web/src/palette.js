// Every color in the site. Mirrors the palette table in docs/STYLE_GUIDE.md; change both together.

export const palette = {
  skyTop: 0x439ac2,
  skyMid: 0x72d3ec,
  skyLow: 0xd6eef5,
  glare: 0xf5f6f6,
  haze: 0xd3e8ef,
  glass: 0x67a7c0,
  glassBand: 0x466e85,
  glassHighlight: 0x97ced9,
  deepSteel: 0x3f687e,
  navy: 0x263d4c,
  deepNavy: 0x161c29,
  cream: 0xe8dcd3,
  sand: 0xe4d6c8,
  warmGrey: 0xccc6c2,
  roseGrey: 0xb6a59f,
  road: 0x5e6d79,
  teal: 0x3aa592,
  brick: 0xb0473d,
  salmon: 0xf08c8c,
  salmonAlt: 0xe98a8f,
  amber: 0xf2a43a,
  signal: 0xe2453c,
  signalGreen: 0x2fd59a, // traffic lights' go lamp (life.js signals): an LED blue-green, as real signals are
  lime: 0x9be15d,
  cyan: 0x72d3ec,

  // Neon night theme: night-blue sky and haze, navy structure, warm light first, cyan as accent
  nightZenith: 0x0c1330,
  nightSky: 0x1b2a57,
  nightHorizon: 0x3d528f,
  nightFog: 0x1c2633, // the far skylines' silhouettes against the glow
  moon: 0x9fb4ff,
  cloudGlow: 0x4a7680, // teal fill on the shadow side, cold against the red sky
  // Clouds and the horizon (atmosphere.js): massive violet-charcoal storm clouds with blood-red edges and crimson
  // glowing inside them, blood-red smog banks on the horizon.
  burntSmog: 0x7a2622, // blood-red smog (was burnt orange; less sunset)
  smogHaze: 0x3a2e40,
  smogCloud: 0x3e2a30,
  stormCloud: 0x1e1622,
  stormLit: 0x7a1c18, // storm cloud edges lit blood red from the horizon
  cloudEmber: 0x6a1420, // crimson glowing inside the storm clouds
  bloodCloud: 0x8e2018, // low cloud streaks across the horizon
  pollution: 0x6e2626, // light pollution in the low sky
  sprawl: 0x161a24, // far sprawl towers, dark against the haze
  mistTeal: 0x26404a, // teal planting (parks, street trees)
  // Red haze (stage.js): the haze is light, not a tint. hazeGlow: the street mist over the open city, lit from below
  // by it, a saturated red drawn brighter than this so it blooms; hazeDark: the same mist away from the city's
  // lights, and the haze looking down, near black, so the desert keeps its own colour, only darker; hazeFar: what
  // far ground fades into.
  hazeGlow: 0xff2a1e,
  hazeDark: 0x0c0809,
  hazeFar: 0x170a0d,
  // The red sky: a saturated red glow at the horizon behind the skyline, deepening upward to a black zenith.
  skyHorizon: 0xd0281c,
  skyRed: 0x7a0e12,
  skyDeep: 0x2e0509,
  skyZenith: 0x060103,
  cityGlow: 0x7a6250,
  nightSand: 0x7d6a78,
  charcoal: 0x1e2333,
  gunmetal: 0x2f3648,
  slate: 0x4b5569,
  // Facade tones (facade.js TONES): wall, glass and frame per tone, each building picks one; tone 0 is slate,
  // deepNavy and charcoal above. A clear hue each (rust, teal, blue) but no lighter than slate, so lit windows and
  // signs stay the brightest things on a wall.
  facadeRust: 0x6b4436,
  facadeTeal: 0x2b575b,
  facadeBlue: 0x37507a,
  glassRust: 0x341a13,
  glassTeal: 0x0c3036,
  glassBlue: 0x122448,
  courtStone: 0x857c70, // the HQ's court (tiles.js court): warm stone slabs, so it never reads as the slate sidewalks
  weatheredConcrete: 0x7e8992, // the telecom tower's old frame
  crownWhite: 0xc9ced3, // cool-grey highlights on the edges of its dark Reactor Crown
  drumGunmetal: 0x293642, // its observation and control drum under the crown
  smokedGlass: 0x101b26, // the drum's smoked blue-black glass
  strutSteel: 0x425567, // the raking struts from the transfer ring up to the drum
  // The power plants (plant.js): grimy industrial materials and small, dim working lights.
  blackenedConcrete: 0x34373b,
  weatheredTitanium: 0x666d73,
  wornGunmetal: 0x464a51, // the TARKO tower's cooling assembly: between gunmetal and titanium, desaturated
  scorched: 0x24201d,
  hazardPaint: 0x7a5230,
  warningYellow: 0x8e7a3a,
  stencilPaint: 0x8f9498,
  coldWhite: 0xc8dce8,
  dirtyAmber: 0xd08a3a,
  // The market tiles (cybernetics shops): armour panels, cladding, and restrained sign light.
  armorWhite: 0xb9b4a8,
  oliveGrey: 0x5d6157,
  graphite: 0x26282b,
  deepRed: 0x6e2723,
  agedAmber: 0xe09a45,
  coldCyan: 0x8ccad2,
  neonMagenta: 0xff2fb4,
  neonPink: 0xff5c8a,
  neonOrange: 0xff8a2a,
  neonViolet: 0x9b5cff,
  neonCyan: 0x3ff0ff,
  neonRed: 0xff3b3b,
  sodium: 0xffa733,
  generatorAmber: 0xe8742a, // a generator's light off the grid (food trucks, night markets): warmer and dimmer than sodium
  warmWindow: 0xffc46b,
  // Rooftop reactors (rooftech.js), as targets on screen: blood red in recesses and seams, crimson in the chamber,
  // scarlet in its rising bands, soft coral at the hottest points.
  coreBlood: 0x5a0e16,
  coreCrimson: 0xb3122a,
  coreScarlet: 0xff3a3a,
  coreCoral: 0xff7a66,
  // The telecom tower's rim light (landmarks.js: the halo round its crown, the horn fins' edges, the shaft's bands): the
  // city's red with a trace of the reactor's orange, breathing with the reactor.
  relayRim: 0xff4a32,
  // Window light (facade.js), as targets on screen: dim crimson, the main red, bright scarlet, rare warm red
  // highlights; icy blue and soft white for offices; amber now and then.
  winBlood: 0xa62135,
  winCrimson: 0xd94a60,
  winScarlet: 0xff7380,
  winHighlight: 0xffa09a,
  winIce: 0x77b9d4,
  winAmber: 0xe5a66e,
  // Older window light tones, still used by the far sprawl and some models.
  windowWhite: 0xe6f0fa,
  windowIce: 0x5a9ed6,
  windowRed: 0xb0503a,
  // Red accent light on technology: warning lamps, security indicators, the odd narrow corporate sign. Deep, never neon.
  crimson: 0x8e1b10,
  // Pedestrians (people.js, figures.js): muted, dark city clothing with rare red or cyan accents, workwear and
  // reflective strips, skin tones and hair. Lit accents on people reuse the light colours above.
  // Industrial street wardrobe (fig=a). Keep the city materials independent.
  clothObsidian: 0x141820,
  clothGunmetal: 0x29313f,
  clothSteelBlue: 0x46566d,
  clothCrimson: 0x742e40,
  clothTitanium: 0xb6bfc5,
  cyberCyan: 0x49d9df,
  neonRed: 0xff394f,
  badgeAmber: 0xffad50,
  iceWhite: 0xd9ebf2,
  mutedViolet: 0x9474dd,
  clothBlack: 0x131418,
  clothCharcoal: 0x202228,
  clothGraphite: 0x2d3037,
  clothSlate: 0x3e4552,
  clothNavy: 0x1d2635,
  clothOlive: 0x393c31,
  clothBrown: 0x3b2e27,
  clothSand: 0x6d6459,
  clothBone: 0x9a958a,
  clothOxblood: 0x50181b,
  clothTeal: 0x1e3d44,
  clothRust: 0x5b3423,
  clothMarine: 0x203753,
  clothPine: 0x193e36,
  clothGarnet: 0x751d30,
  clothBurgundy: 0x421427,
  clothLeather: 0x100f14,
  clothEmber: 0x76391e,
  workOrange: 0x9a5426,
  workYellow: 0x8f8338,
  reflective: 0xc9cdd1,
  gearSteel: 0x596068,
  skinLight: 0xe3b896,
  skinFair: 0xd4a27e,
  skinTan: 0xb07c58,
  skinBrown: 0x87573c,
  skinDeep: 0x5c3b2a,
  hairBlack: 0x141110,
  hairBrown: 0x3b2719,
  hairAsh: 0x7d7872,
  hairBleach: 0xbfae8e,
  hairRed: 0x5a1b15,
};

// A palette color as a CSS hex string, for canvases and the page.
export const css = (c) => `#${c.toString(16).padStart(6, '0')}`;

export const ui = {
  panel: 0x142130,
  border: 0x466e85,
  text: 0xf5f6f6,
  muted: 0xa9c6d3,
  accent: 0x72d3ec,
  live: 0xf08c8c,
};
