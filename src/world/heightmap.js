// The Proving as a tile grid: height (in 0.5 steps, so slopes read as diorama terraces), ground type,
// water, shrubbery and what blocks movement. The layout keeps the reference map's bones (a canyon rim to
// the north, the wolf mesa beneath it, two rivers meeting mid-valley and running south-east to the sea)
// and fills the larger valley with biomes: snowy peaks and tundra to the north-west, boreal highlands to
// the north-east, ash badlands around the forge, red dunes around the sun temple, rolling downs and small
// mountain ranges in between.

import { WORLD_W, WORLD_H, HOUSES } from "../config.js";
import { fbm, valueNoise, clamp, smoothstep, hash2 } from "../util/rng.js";

export const T = {
  GRASS: 0,
  GRASS_DRY: 1,
  SOIL: 2, // red Martian dust
  SAND: 3,
  ROCK: 4,
  ROCK_LIGHT: 5,
  PAVE: 6, // flagstones
  ROAD: 7, // packed dirt road
  FOREST: 8, // dark undergrowth
  RIVERBED: 9,
  SNOW: 10,
  TUNDRA: 11,
  ICE: 12, // frozen ponds, walkable
  ASH: 13,
  DUNE: 14,
  FIELD: 15, // crop rows
};

// biome ids, for encounters, plants and region names
export const B = { TEMPERATE: 0, COLD: 1, SNOW: 2, ASH: 3, DESERT: 4, FOREST: 5 };

const W = WORLD_W, H = WORLD_H;

// Rivers as polylines in map space (u, v in 0..1), with half-widths in tiles.
export const RIVERS = [
  { pts: [[0.36, 0.045], [0.38, 0.12], [0.4, 0.19], [0.44, 0.27], [0.5, 0.36], [0.55, 0.42]], w: 2.2 },
  { pts: [[0.7, 0.045], [0.68, 0.12], [0.66, 0.19], [0.63, 0.27], [0.58, 0.37], [0.55, 0.42]], w: 2.2 },
  { pts: [[0.55, 0.42], [0.6, 0.52], [0.66, 0.6], [0.74, 0.67], [0.8, 0.74], [0.86, 0.8], [0.9, 0.86]], w: 3.4 },
];

// Roads between the strongholds, polylines in map space. They cut passes through hills and ranges and
// get bridges wherever they cross a river.
const hv = (id, dv = 0.045) => {
  const h = HOUSES.find((x) => x.id === id);
  return [h.u, h.v + dv];
};
export const ROADS = [
  [hv("mars", 0.06), [0.5, 0.235], [0.47, 0.25], [0.445, 0.275], [0.42, 0.33], hv("juno")],
  [[0.5, 0.235], [0.56, 0.25], [0.63, 0.27], [0.69, 0.27], hv("minerva")],
  [[0.69, 0.27], [0.74, 0.34], hv("diana")],
  [[0.5, 0.235], [0.53, 0.3], [0.56, 0.35], [0.585, 0.375], hv("ceres")],
  [hv("juno"), [0.47, 0.5], hv("bacchus")],
  [hv("ceres"), [0.64, 0.5], [0.62, 0.555], [0.55, 0.58], hv("bacchus")],
  [hv("bacchus"), [0.45, 0.63], hv("vulcan")],
  [hv("vulcan"), [0.42, 0.74], hv("pluto")],
  [hv("bacchus"), [0.56, 0.68], [0.62, 0.79], hv("venus")],
  [hv("diana"), [0.8, 0.5], [0.87, 0.53], hv("neptune")],
  [hv("neptune"), [0.88, 0.67], hv("apollo")],
  [hv("apollo"), [0.79, 0.715], [0.74, 0.8], hv("venus")],
  [hv("juno"), [0.32, 0.43], [0.28, 0.36], hv("jupiter")],
  [[0.32, 0.43], [0.2, 0.48], hv("mercury")],
];

// The wolf mesa House Mars stands on, in tiles, and the ramp down from its gate.
const mars = HOUSES.find((h) => h.id === "mars");
export const MESA = { cx: Math.round(mars.u * W), cz: Math.round(mars.v * H), rx: 24, rz: 12, h: 4 };
export const RAMP = { x0: MESA.cx - 3, x1: MESA.cx + 3, z0: MESA.cz + 10, z1: MESA.cz + 16 };

// Small mountain ranges to cross between the houses: [u, v, ru, rv, peak]
const RANGES = [
  [0.6, 0.22, 0.05, 0.035, 6], // between the wolf mesa and Owlwatch
  [0.26, 0.54, 0.055, 0.04, 6.5], // between Juno and the west coast
  [0.57, 0.7, 0.045, 0.04, 5.5], // between the vineyards and the lake
  [0.87, 0.45, 0.04, 0.045, 5.5], // between Diana's woods and the sea
  [0.47, 0.13, 0.03, 0.03, 5], // a spur under the rim, west of the mesa
  [0.66, 0.42, 0.03, 0.025, 4.5], // between the granary and the great forest
];

// Named regions for the banner when you walk into one (checked in order).
export const REGIONS = [
  { name: "THE WOLF'S RIM", sub: "CANYON HEIGHTS", test: (u, v, b, h) => v < 0.07 },
  { name: "THE FROSTPEAKS", sub: "THE HIGH SNOWS", test: (u, v, b, h) => b === B.SNOW && u < 0.5 },
  { name: "THE PALE TUNDRA", sub: "WIND AND FROST", test: (u, v, b) => b === B.COLD && u < 0.5 },
  { name: "THE BOREAL HEIGHTS", sub: "PINE AND SNOW", test: (u, v, b) => (b === B.COLD || b === B.SNOW) && u >= 0.5 },
  { name: "THE EMBERWASTE", sub: "ASH AND BASALT", test: (u, v, b) => b === B.ASH },
  { name: "THE SUNSCORCH DUNES", sub: "RED SANDS", test: (u, v, b) => b === B.DESERT },
  { name: "THE ROLLING DOWNS", sub: "HILL COUNTRY", test: (u, v, b, h) => h >= 2 && h < 4 },
  { name: "THE GREENREACH", sub: "THE VALLEY FLOOR", test: () => true },
];

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1));
  const x = ax + dx * t, y = ay + dy * t;
  return Math.hypot(px - x, py - y);
}

// Stamp a polyline: call fn(i, j, distance) for every tile within `reach` of it (fast: per-segment boxes).
function stampLine(pts, reach, fn) {
  for (let k = 0; k < pts.length - 1; k++) {
    const ax = pts[k][0] * W, ay = pts[k][1] * H, bx = pts[k + 1][0] * W, by = pts[k + 1][1] * H;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + reach));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - reach)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + reach));
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const d = segDist(i + 0.5, j + 0.5, ax, ay, bx, by);
        if (d <= reach) fn(i, j, d);
      }
  }
}

function ellipse(u, v, cu, cv, ru, rv) {
  const x = (u - cu) / ru, y = (v - cv) / rv;
  return Math.sqrt(x * x + y * y);
}

const q = (h, step = 0.5) => Math.round(h / step) * step;

// climate masks (0 outside, rising inside), wobbled by noise at the edges
function climate(u, v, i, j) {
  const wob = (fbm(i * 0.03, j * 0.03, 71) - 0.5) * 0.5;
  const cold = Math.max(1 - ellipse(u, v, 0.16, 0.25, 0.2, 0.22), 1 - ellipse(u, v, 0.92, 0.12, 0.15, 0.13)) + wob;
  const desert = 1 - ellipse(u, v, 0.79, 0.74, 0.11, 0.1) + wob;
  const ash = 1 - ellipse(u, v, 0.34, 0.68, 0.085, 0.075) + wob;
  return { cold, desert, ash };
}

export function buildHeightmap() {
  const N = W * H;
  const height = new Float32Array(N);
  const type = new Uint8Array(N);
  const water = new Uint8Array(N); // 1 river, 2 sea or lake
  const solid = new Uint8Array(N); // set later by structures
  const bridge = new Uint8Array(N);
  const forest = new Float32Array(N); // tree density 0..1
  const brush = new Uint8Array(N); // shrubbery: wild encounters happen here
  const biome = new Uint8Array(N);
  const territory = new Int8Array(N).fill(-1);
  const region = new Int8Array(N);

  const housePos = HOUSES.map((h) => [h.u, h.v]);

  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const u = i / W, v = j / H;
      const n = fbm(i * 0.05, j * 0.05, 3);
      const n2 = fbm(i * 0.13, j * 0.13, 11);
      const C = climate(u, v, i, j);
      let b = C.cold > 0 ? B.COLD : C.ash > 0 ? B.ASH : C.desert > 0 ? B.DESERT : B.TEMPERATE;

      let h = 1;
      let t = n2 > 0.56 ? T.GRASS_DRY : T.GRASS;
      if (fbm(i * 0.04, j * 0.04, 41) > 0.64) t = T.SOIL;

      // keep the ground around every stronghold calm (castles flatten their own sites later)
      let nearHouse = 9;
      for (const [hu, hvv] of housePos) nearHouse = Math.min(nearHouse, Math.hypot(u - hu, (v - hvv) * 0.78));
      const calm = smoothstep(0.03, 0.06, nearHouse);

      // rolling downs: broad terraced swells across the valley floor
      const swell = fbm(i * 0.016, j * 0.016, 61);
      if (swell > 0.5) h += q(Math.min(3, (swell - 0.5) * 14) * calm, 0.5);
      else h += fbm(i * 0.035, j * 0.035, 7) > 0.63 ? 0.5 : 0;

      // north canyon rim: a high red plateau with a broken cliff edge
      const rim = 0.05 + 0.022 * fbm(i * 0.04, 0, 5) - 0.012 * Math.exp(-Math.pow((u - 0.5) / 0.06, 2));
      if (v < rim) {
        h = 8.5 + q(n * 2, 1);
        t = n2 > 0.5 ? T.ROCK : T.SOIL;
      } else if (v < rim + 0.012) {
        h = Math.max(h, 5 + q(n * 2, 1));
        t = T.ROCK;
      }

      // ridged noise shared by all the mountains
      const ridge = 1 - Math.abs(fbm(i * 0.045, j * 0.045, 9) * 2 - 1);

      // the Frostpeaks (north-west), with a sheltered basin where Thunder Crag stands
      const frost = 1 - ellipse(u, v, 0.19, 0.21, 0.13, 0.15);
      if (frost > 0) {
        const mh = smoothstep(0, 0.55, frost) * (2 + ridge * 8.5) * calm;
        if (mh > 1.2) {
          h = Math.max(h, 1 + q(mh, 1));
          if (h >= 5) b = B.SNOW;
        }
      }

      // the forge range and its volcano (south-west)
      const forge = Math.max(1 - ellipse(u, v, 0.3, 0.63, 0.06, 0.05), 1 - ellipse(u, v, 0.42, 0.73, 0.05, 0.035));
      if (forge > 0) {
        const mh = smoothstep(0, 0.6, forge) * (1.5 + ridge * 6) * calm;
        if (mh > 1.2) h = Math.max(h, 1 + q(mh, 1));
      }
      const volc = ellipse(u, v, 0.28, 0.715, 0.035, 0.035);
      if (volc < 1) {
        let vh = 1 + (1 - volc) * 10;
        if (volc < 0.22) vh = 8.5; // crater floor
        h = Math.max(h, q(vh, 1));
        b = B.ASH;
      }

      // boreal highlands (north-east): high rolling ground under the snow line
      const boreal = 1 - ellipse(u, v, 0.88, 0.17, 0.13, 0.12);
      if (boreal > 0) {
        h = Math.max(h, 1 + q(smoothstep(0, 0.7, boreal) * (1.5 + n * 5) * calm, 0.5));
        if (h >= 4.5) b = B.SNOW;
      }

      // small mountain ranges to cross
      for (const [cu, cv, ru, rv, peak] of RANGES) {
        const m = 1 - ellipse(u, v, cu, cv, ru, rv);
        if (m <= 0) continue;
        const mh = smoothstep(0, 0.6, m) * (1 + ridge * peak) * calm;
        if (mh > 1.2) h = Math.max(h, 1 + q(mh, 1));
      }

      // the dark hill behind the Deep Door
      const plutoHill = 1 - ellipse(u, v, 0.39, 0.765, 0.045, 0.03);
      if (plutoHill > 0) h = Math.max(h, 1 + q(smoothstep(0, 0.5, plutoHill) * 5, 1));

      // red dunes: ripples of half-step crests
      if (b === B.DESERT) {
        const crest = Math.sin(i * 0.22 + j * 0.08 + fbm(i * 0.03, j * 0.03, 81) * 9);
        h = Math.max(h, 1 + (crest > 0.55 ? 1 : crest > -0.1 ? 0.5 : 0));
      }

      // the wolf mesa: flat top, sheer sides, a broken skirt of rock
      const mesa = ellipse(i, j, MESA.cx, MESA.cz, MESA.rx + 4 * (n - 0.5), MESA.rz + 3 * (n - 0.5));
      if (mesa < 1) {
        h = MESA.h;
        t = n2 > 0.6 ? T.SOIL : T.GRASS_DRY;
        b = B.TEMPERATE;
      } else if (mesa < 1.3 && h < MESA.h) {
        h = Math.max(h, q(MESA.h - (mesa - 1) * 10, 1));
        t = T.ROCK;
      }
      if (i >= RAMP.x0 - 1 && i <= RAMP.x1 && j >= RAMP.z0 - 2 && j <= RAMP.z1) {
        const kk = clamp((j - RAMP.z0) / (RAMP.z1 - RAMP.z0));
        h = q(MESA.h - kk * (MESA.h - 1), 0.5);
        t = T.ROAD;
      }

      // ground by biome and height
      if (b === B.COLD) {
        t = h >= 4 ? T.SNOW : n2 > 0.62 ? T.SNOW : T.TUNDRA;
        if (h <= 1.5 && fbm(i * 0.09, j * 0.09, 91) > 0.66) t = T.ICE; // frozen ponds
      } else if (b === B.SNOW) t = h > 7 || n2 > 0.4 ? T.SNOW : T.ROCK_LIGHT;
      else if (b === B.ASH) t = h > 3.5 || n2 > 0.6 ? T.ROCK : T.ASH;
      else if (b === B.DESERT) t = h > 2.5 ? T.SOIL : T.DUNE;
      else if (h > 5) t = T.ROCK_LIGHT;
      else if (h > 3.5 && t !== T.ROAD) t = T.ROCK;
      if (v < rim + 0.012) t = n2 > 0.5 ? T.ROCK : T.SOIL;
      if (mesa < 1) t = n2 > 0.6 ? T.SOIL : T.GRASS_DRY;
      if (i >= RAMP.x0 - 1 && i <= RAMP.x1 && j >= RAMP.z0 - 2 && j <= RAMP.z1) t = T.ROAD;

      // sea and the southern lake
      const coast =
        Math.min(
          ellipse(u, v, -0.06, 0.86, 0.17, 0.42),
          ellipse(u, v, 0.18, 1.08, 0.22, 0.14),
          ellipse(u, v, 1.04, 0.97, 0.17, 0.26),
          ellipse(u, v, 1.06, 0.55, 0.08, 0.14),
          ellipse(u, v, 0.585, 0.84, 0.075, 0.055),
        ) + (valueNoise(i * 0.06, j * 0.06, 21) - 0.5) * 0.22;
      if (coast < 1) {
        h = 0;
        t = T.RIVERBED;
        water[k] = 2;
      } else if (coast < 1.06 && h <= 2) {
        h = 0.5;
        t = b === B.COLD ? T.TUNDRA : T.SAND;
      }

      height[k] = h;
      type[k] = t;
      biome[k] = b;
    }
  }

  // rivers: carve beds with sandy banks
  for (const r of RIVERS) {
    stampLine(r.pts, r.w + 2, (i, j, d) => {
      const k = j * W + i;
      const dd = d + (valueNoise(i * 0.2, j * 0.2, 33) - 0.5) * 1.2;
      if (dd < r.w) {
        height[k] = 0;
        type[k] = T.RIVERBED;
        if (!water[k]) water[k] = 1;
      } else if (dd < r.w + 1.6 && !water[k] && height[k] <= 2) {
        height[k] = 0.5;
        type[k] = biome[k] === B.COLD ? T.TUNDRA : T.SAND;
      }
    });
  }

  // roads: cut passes through high ground, bridge the rivers, keep the verges clear of trees
  const verge = new Uint8Array(N);
  for (const road of ROADS) stampLine(road, 3.2, (i, j) => (verge[j * W + i] = 1));
  for (const road of ROADS) {
    stampLine(road, 1.2, (i, j) => {
      const k = j * W + i;
      if (water[k] === 2) return;
      if (water[k] === 1) {
        bridge[k] = 1;
        return;
      }
      type[k] = T.ROAD;
      height[k] = Math.max(1, Math.min(height[k], 1.5));
    });
  }

  // forests, shrubbery, territories and regions
  const forests = [
    [0.41, 0.4, 0.07, 0.05, 1], // Juno
    [0.5, 0.53, 0.05, 0.04, 0.7], // Bacchus
    [0.73, 0.27, 0.07, 0.06, 1], // Minerva's autumn wood
    [0.76, 0.43, 0.1, 0.08, 1], // Diana's great forest
    [0.9, 0.2, 0.09, 0.08, 0.9], // boreal pines
    [0.17, 0.36, 0.06, 0.05, 0.6], // tundra spruce
    [0.36, 0.58, 0.05, 0.04, 0.6],
    [0.62, 0.72, 0.04, 0.03, 0.5],
    [0.88, 0.55, 0.04, 0.05, 0.6],
    [0.38, 0.84, 0.05, 0.03, 0.6], // Pluto's cypresses
    [0.69, 0.86, 0.06, 0.04, 0.7], // Venus's blossoms
  ];
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const u = i / W, v = j / H;
      const t = type[k], b = biome[k], h = height[k];
      let f = 0;
      for (const [cu, cv, ru, rv, s] of forests) f = Math.max(f, s * (1 - ellipse(u, v, cu, cv, ru, rv)));
      f = clamp(f * 1.6) * (0.55 + 0.6 * fbm(i * 0.12, j * 0.12, 51));
      const open = !water[k] && t !== T.ROAD && t !== T.SAND && t !== T.ICE && t !== T.PAVE;
      if (!open || h > 5 || b === B.DESERT || verge[k]) f = 0;
      // clearings round every stronghold, so the castles stand in the open
      for (const [hu, hvv] of housePos) {
        const d = Math.hypot(i - hu * W, (j - hvv * H) * 1.2);
        if (d < 34) f *= smoothstep(22, 34, d);
      }
      // scattered trees on open ground
      if (f === 0 && open && h <= 3 && hash2(i, j, 77) < (b === B.ASH ? 0.006 : 0.01)) f = 0.3;
      forest[k] = f;
      if (f > 0.45 && b === B.TEMPERATE) type[k] = T.FOREST;

      // shrubbery: patches of tall grass and scrub on open ground
      const patch = fbm(i * 0.07, j * 0.07, 101);
      if (open && f < 0.45 && h <= 4 && v > 0.07 && patch > 0.6) brush[k] = 1;

      // nearest house owns the tile (within reach)
      let best = -1, bd = 34;
      HOUSES.forEach((hs, idx) => {
        const d = Math.hypot(i - hs.u * W, j - hs.v * H);
        if (d < bd) { bd = d; best = idx; }
      });
      territory[k] = best;
      region[k] = REGIONS.findIndex((r) => r.test(u, v, b, h));
    }

  // Natural edges. The world is a grid of tiles, but the ground isn't drawn as square blocks: each point
  // takes its height from whichever nearby tile best matches a smoothly blended, noise-warped height field.
  // Straight edges turn wavy, diagonal staircases become sloping contours and lone blocks round off into
  // knolls, while every point still stands at one of the real terrace heights. Man-made ground (paving,
  // roads, crop fields, bridges, walls) keeps its straight edges.
  const crisp = (k) => type[k] === T.PAVE || type[k] === T.ROAD || type[k] === T.FIELD || bridge[k] || solid[k];
  /** True if no point of tile (i, j) can take another tile's height. */
  const uniformTile = (i, j) => {
    const k = j * W + i;
    if (crisp(k)) return true;
    const h = height[k];
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
        const n = nj * W + ni;
        if (height[n] !== h && !crisp(n)) return false;
      }
    return true;
  };
  /** The tile whose height the ground at (x, z) takes: an index into the tile arrays. */
  const surfaceSrc = (x, z) => {
    const i = Math.floor(x), j = Math.floor(z);
    const k = j * W + i;
    if (crisp(k)) return k;
    // warp the lookup by up to half a tile, in two octaves, so edges wander
    const wx = x + (valueNoise(x * 0.55, z * 0.55, 71) - 0.5) * 0.76 + (valueNoise(x * 1.7, z * 1.7, 73) - 0.5) * 0.18;
    const wz = z + (valueNoise(x * 0.55, z * 0.55, 72) - 0.5) * 0.76 + (valueNoise(x * 1.7, z * 1.7, 74) - 0.5) * 0.18;
    const fx = wx - 0.5, fz = wz - 0.5;
    const i0 = Math.floor(fx), j0 = Math.floor(fz);
    const u = fx - i0, v = fz - j0;
    const own = height[k];
    const ia = i0 < 0 ? 0 : i0 >= W ? W - 1 : i0, ib = i0 + 1 >= W ? W - 1 : i0 + 1 < 0 ? 0 : i0 + 1;
    const ja = j0 < 0 ? 0 : j0 >= H ? H - 1 : j0, jb = j0 + 1 >= H ? H - 1 : j0 + 1 < 0 ? 0 : j0 + 1;
    // man-made neighbours neither pull nor lend: they count as this tile
    let c0 = ja * W + ia, c1 = ja * W + ib, c2 = jb * W + ia, c3 = jb * W + ib;
    if (crisp(c0)) c0 = k;
    if (crisp(c1)) c1 = k;
    if (crisp(c2)) c2 = k;
    if (crisp(c3)) c3 = k;
    const h0 = height[c0], h1 = height[c1], h2 = height[c2], h3 = height[c3];
    const hb = (h0 * (1 - u) + h1 * u) * (1 - v) + (h2 * (1 - u) + h3 * u) * v;
    let best = k, bd = Math.abs(own - hb) - 1e-6, d;
    if ((d = Math.abs(h0 - hb)) < bd) { bd = d; best = c0; }
    if ((d = Math.abs(h1 - hb)) < bd) { bd = d; best = c1; }
    if ((d = Math.abs(h2 - hb)) < bd) { bd = d; best = c2; }
    if ((d = Math.abs(h3 - hb)) < bd) { bd = d; best = c3; }
    return best;
  };

  const map = {
    W, H, height, type, water, solid, bridge, forest, brush, biome, territory, region,
    idx: (i, j) => j * W + i,
    inside: (i, j) => i >= 0 && j >= 0 && i < W && j < H,
    /** Height of a whole tile, ignoring the natural edges. */
    tileHeight(i, j) {
      i = clamp(i | 0, 0, W - 1); j = clamp(j | 0, 0, H - 1);
      return height[j * W + i];
    },
    /** Ground height at any point, on the same natural edges the terrain mesh draws. */
    heightAt(x, z) {
      const k = surfaceSrc(clamp(x, 0, W - 0.001), clamp(z, 0, H - 0.001));
      return height[k];
    },
    surfaceSrc: (x, z) => surfaceSrc(x, z),
    crisp: (k) => crisp(k),
    uniformTile: (i, j) => uniformTile(i, j),
    /** Walk height of a tile: bridge decks sit at 1. */
    walkHeight(i, j) {
      const k = j * W + i;
      return bridge[k] ? 1 : height[k];
    },
  };
  return map;
}

/** Flatten a rectangle of tiles to a height and paint it (used by structures). */
export function flatten(map, x0, z0, x1, z1, h, t) {
  for (let j = Math.floor(z0); j <= z1; j++)
    for (let i = Math.floor(x0); i <= x1; i++) {
      if (!map.inside(i, j)) continue;
      const k = map.idx(i, j);
      map.height[k] = h;
      if (t !== undefined) map.type[k] = t;
      map.water[k] = 0;
      map.bridge[k] = 0;
      map.forest[k] = 0;
      map.brush[k] = 0;
    }
}

export function markSolid(map, x0, z0, x1, z1) {
  for (let j = Math.floor(z0); j < Math.ceil(z1); j++)
    for (let i = Math.floor(x0); i < Math.ceil(x1); i++) if (map.inside(i, j)) map.solid[map.idx(i, j)] = 1;
}

export function clearSolid(map, x0, z0, x1, z1) {
  for (let j = Math.floor(z0); j < Math.ceil(z1); j++)
    for (let i = Math.floor(x0); i < Math.ceil(x1); i++) if (map.inside(i, j)) map.solid[map.idx(i, j)] = 0;
}
