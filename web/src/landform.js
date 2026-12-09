// The land round the city (exchange item 021, map A): the city's square stands on a plateau; on the -x and -z sides
// the plateau runs down a sandy bluff into a bay (KELVARA BAY), on the +x and +z sides it ends at a broken cliff rim
// (SORREL RIM) about 26 m over terraced badlands, which the one road in crosses on a bridge on +x (desert.js). Nature, not city: the same from genesis on (ADR-0002, ADR-0021), and the map square itself stays flat at 0.
// Deterministic: a fixed hash noise, no randomness at run time, so every load and every visitor gets the same land.
// heights(edge) is the height in metres at any (x, z); heightmap(edge, size, span) samples it into a grid.

export const SEA = -28; // the bay's water level
export const FLOOR = -26; // the badlands' base, always above the water, so one sea plane can lie under everything
const SEED = 0x5a17c0de;

// Value noise in 0..1 on a unit lattice, from an integer hash: the same on every machine.
function hash(i, j) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ SEED;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z, octaves) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let k = 0; k < octaves; k++, x *= 2.03, z *= 2.03, amp *= 0.5) {
    sum += amp * noise(x + k * 17.3, z - k * 9.1);
    norm += amp;
  }
  return sum / norm;
}
const ease = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Distances past the city's square (edge: its half-width, the ring road's outer side) at angle a round the centre:
// the cliff's top (land side) and the bluff's top (bay side).
const rimAt = (a) => 300 + 45 * Math.sin(3 * a + 0.7) + 22 * Math.sin(7 * a + 2.1);
const shoreAt = (a) => 170 + 40 * Math.sin(2 * a + 1) + 18 * Math.sin(5 * a + 0.3);

// The East Gate: on the bridge on the +x boulevard line, over the plateau short of the rim (gateway.js builds it from
// here outward along +x).
export const gate = (edge) => edge + rimAt(0) - 110;

// Mesas and buttes standing out of the badlands, [x, z, radius, height over the floor], off the road's corridor
// (z = 0, +x) and the pylons' line (x = z, desert.js pylons): flat tops, sheer sides, a skirt of talus. In metres
// from the centre, not from the edge: they stand where they stand whatever the city's size (all beyond its rim).
export const MESAS = [[1380, 460, 110, 30], [620, 1480, 150, 34], [2100, 760, 90, 24], [1080, 2050, 120, 28], [1950, 1480, 45, 38], [380, 1850, 60, 36]];
const mesa = (x, z) => MESAS.reduce((top, [mx, mz, r, h]) => {
  const d = Math.hypot(x - mx, z - mz) + (fbm(x / 40, z / 40, 2) - 0.5) * 0.35 * r; // a ragged outline
  return Math.max(top, h * (0.96 + 0.04 * fbm(x / 30, z / 30, 2)) * ease(r + 10, r, d) + 0.3 * h * ease(r + 70, r + 8, d));
}, 0);
// Dry river channels winding through the badlands: where a slow noise crosses its middle, a flat bed a metre under the
// floor with the terraces cut away either side (never down to the water: the floor is 2 m above it).
const channel = (x, z) => ease(0.035, 0.012, Math.abs(fbm(x / 520 + 3.1, z / 520 - 1.7, 3) - 0.5));

// heights(edge)(x, z): the ground's height there, 0 over the city's square.
export function heights(edge) {
  return (x, z) => {
    const d = Math.max(Math.abs(x), Math.abs(z)) - edge;
    if (d <= 0) return 0;
    const r = Math.hypot(x, z), a = Math.atan2(z, x);
    // Water on the -x, -z half, land on the other, blended over the diagonal with a wobble.
    const wat = ease(0.2, -0.2, (x + z) / r + (fbm(x / 900, z / 900, 2) - 0.5) * 0.5);
    const swell = (fbm(x / 140, z / 140, 3) - 0.5) * 2.4 * ease(40, 160, d); // the plateau's low undulation
    let land = swell, sea = swell;
    if (wat < 1) {
      const t = d - rimAt(a) - (fbm(x / 60, z / 60, 2) - 0.5) * 40; // a ragged rim
      if (t > 0) {
        const ridge = 1 - Math.abs(2 * fbm(x / 260, z / 260, 4) - 1), step = Math.floor(ridge * 5) / 5;
        const terrace = step + ease(0.75, 1, ridge * 5 - Math.floor(ridge * 5)) / 5; // flat treads, short risers
        const bed = channel(x, z) * ease(60, 200, t), relief = 14 * terrace ** 1.5 * ease(40, 220, t) * (1 - ease(3000, 4200, r)) * (1 - bed);
        land = swell * (1 - ease(0, 14, t)) - 22 * ease(0, 14, t) - 4 * ease(10, 70, t) - bed + Math.max(relief, mesa(x, z) * ease(20, 80, t));
      }
    }
    if (wat > 0) {
      const t = d - shoreAt(a) - (fbm(x / 80, z / 80, 2) - 0.5) * 50;
      sea = swell * (1 - ease(-60, 0, t)) - 1.5 * ease(-80, 0, t) - 27.5 * ease(0, 120, t) - 4 * ease(90, 260, t) - 18 * ease(240, 700, t);
    }
    return land + (sea - land) * wat;
  };
}

// The heights on a size x size grid over -span..span each way (row-major, z then x), as a Float32Array.
export function heightmap(edge, size, span) {
  const h = heights(edge), out = new Float32Array(size * size), step = (2 * span) / (size - 1);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) out[j * size + i] = h(-span + i * step, -span + j * step);
  return out;
}
