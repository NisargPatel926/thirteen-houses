// The Proving as a tile grid plus a smooth ground surface. Each tile has a target height, a ground type,
// water, shrubbery and what blocks movement; settle() then lays one continuous surface over the tiles (two
// samples to a tile), so the valley rolls in broad slopes, river beds sink below their banks and only the
// levelled sites of buildings stay flat. The layout: a canyon rim to the north, the wolf mesa beneath it,
// two rivers meeting mid-valley and running south-east to the sea, snowy peaks and tundra to the
// north-west, boreal highlands to the north-east, lava fields around the forge, golden dunes around the
// sun temple, autumn valley everywhere between.

import { WORLD_W, WORLD_H, HOUSES, WATER_LEVEL } from "../config.js";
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
  { pts: [[0.36, 0.045], [0.38, 0.12], [0.4, 0.19], [0.44, 0.27], [0.5, 0.36], [0.55, 0.42]], w: 3 },
  { pts: [[0.7, 0.045], [0.68, 0.12], [0.66, 0.19], [0.63, 0.27], [0.58, 0.37], [0.55, 0.42]], w: 3 },
  { pts: [[0.55, 0.42], [0.6, 0.52], [0.66, 0.6], [0.74, 0.67], [0.8, 0.74], [0.86, 0.8], [0.9, 0.86]], w: 4.3 },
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

// Lava rivers in the forge country: down from the volcano, around the Anvil. Half-widths in tiles.
export const LAVA = [
  { pts: [[0.282, 0.722], [0.3, 0.705], [0.318, 0.69], [0.33, 0.665], [0.338, 0.64], [0.345, 0.615]], w: 3 },
  { pts: [[0.318, 0.69], [0.336, 0.705], [0.352, 0.722], [0.36, 0.742]], w: 2.6 },
  { pts: [[0.338, 0.64], [0.32, 0.63], [0.3, 0.632]], w: 2.3 },
];
export const VOLCANO = { u: 0.28, v: 0.715, r: 0.035 };

// The wolf mesa House Mars stands on, in tiles, and the ramp down from its gate.
const mars = HOUSES.find((h) => h.id === "mars");
export const MESA = { cx: Math.round(mars.u * W), cz: Math.round(mars.v * H), rx: 32, rz: 19, h: 4 };
export const RAMP = { x0: MESA.cx - 3, x1: MESA.cx + 3, z0: MESA.cz + 17, z1: MESA.cz + 23 };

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
  { id: "doors", name: "The Thirteen Doors", sub: "Where the Proving begins", test: () => false }, // laid out in doors.js
  { name: "The Wolf's Rim", sub: "Canyon heights", test: (u, v, b, h) => v < 0.07 },
  { name: "The Nightwood", sub: "Under Pluto's shadow", test: (u, v) => nightAt(u, v) > 0.45 },
  { name: "The Frostpeaks", sub: "The high snows", test: (u, v, b, h) => b === B.SNOW && u < 0.5 },
  { name: "The Pale Tundra", sub: "Deep winter", test: (u, v, b) => b === B.COLD && u < 0.5 },
  { name: "The Boreal Heights", sub: "Pine and snow", test: (u, v, b) => (b === B.COLD || b === B.SNOW) && u >= 0.5 },
  { name: "The Emberwaste", sub: "Lava fields", test: (u, v, b) => b === B.ASH },
  { name: "The Sunscorch Dunes", sub: "Oasis country", test: (u, v, b) => b === B.DESERT },
  { name: "The Greatwood", sub: "Diana's forest", test: (u, v) => woodAt(u, v) > 0.4 },
  { name: "The Rolling Downs", sub: "Hill country", test: (u, v, b, h) => h >= 1.9 && h < 4 },
  { name: "The Greenreach", sub: "Autumn valley", test: () => true },
];
/** How deep into Pluto's night a map point is (0..1), and how deep into Diana's dusky wood. */
export const nightAt = (u, v) => clamp((1 - ellipse(u, v, 0.39, 0.815, 0.085, 0.08)) * 2.2);
export const woodAt = (u, v) => clamp((1 - ellipse(u, v, 0.765, 0.43, 0.085, 0.085)) * 2.2);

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

const q = (h) => h;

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

      // rolling downs: broad swells across the valley floor
      const swell = fbm(i * 0.016, j * 0.016, 61);
      h += smoothstep(0.5, 0.74, swell) * 2.4 * calm;
      h += smoothstep(0.55, 0.8, fbm(i * 0.035, j * 0.035, 7)) * 0.5 * calm;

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

      // red dunes: long low crests
      if (b === B.DESERT) {
        const crest = Math.sin(i * 0.22 + j * 0.08 + fbm(i * 0.03, j * 0.03, 81) * 9);
        h = Math.max(h, 1 + smoothstep(-0.6, 1, crest) * 0.75 * calm);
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
      } else if (dd < r.w + 1.6 && !water[k] && height[k] <= 2) height[k] = 0.75;
    });
  }

  // lava rivers in the forge country, and the lake in the volcano's crater
  const lava = new Uint8Array(N); // 1: molten (also marked as water, so nobody walks in)
  const crater = { i: VOLCANO.u * W, j: VOLCANO.v * H, r: VOLCANO.r * 0.19 * W, y: 8.6 };
  for (const r of LAVA) {
    stampLine(r.pts, r.w + 2, (i, j, d) => {
      const k = j * W + i;
      const dd = d + (valueNoise(i * 0.25, j * 0.25, 35) - 0.5) * 1.1;
      if (dd < r.w) {
        height[k] = 0;
        type[k] = T.ASH;
        water[k] = 3;
        lava[k] = 1;
        biome[k] = B.ASH;
      } else if (dd < r.w + 1.7 && !lava[k] && height[k] <= 3) { height[k] = Math.min(height[k], 0.9); type[k] = T.ASH; }
    });
  }
  for (let j = Math.floor(crater.j - 6); j <= crater.j + 6; j++)
    for (let i = Math.floor(crater.i - 6); i <= crater.i + 6; i++)
      if (Math.hypot(i + 0.5 - crater.i, j + 0.5 - crater.j) < crater.r) { const k = j * W + i; lava[k] = 1; water[k] = 3; height[k] = 8; }

  // roads: cut passes through high ground, bridge the rivers, keep the verges clear of trees
  const verge = new Uint8Array(N);
  const under = Uint8Array.from(type); // what the ground would be without the road: the road is painted over it
  for (const road of ROADS) stampLine(road, 3.2, (i, j) => (verge[j * W + i] = 1));
  for (const road of ROADS) {
    stampLine(road, 1.2, (i, j) => {
      const k = j * W + i;
      if (water[k]) {
        if (water[k] === 1) bridge[k] = 1;
        return;
      }
      if (type[k] !== T.ROAD) under[k] = type[k];
      type[k] = T.ROAD;
      height[k] = Math.max(1, Math.min(height[k], 1.4));
    });
    // the verges ramp up to the ground on either side instead of standing over the road in walls
    stampLine(road, 4.5, (i, j, d) => {
      const k = j * W + i;
      if (type[k] !== T.ROAD && !water[k] && d > 1.2) height[k] = Math.min(height[k], 1.4 + (d - 1.2) * 1.1);
    });
  }
  for (let j = RAMP.z0 - 2; j <= RAMP.z1; j++) for (let i = RAMP.x0 - 1; i <= RAMP.x1; i++) under[j * W + i] = T.GRASS_DRY;
  const bridges = findBridges(water);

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
      // scattered trees on open ground, gathering here and there into groves
      if (f === 0 && open && h <= 3 && hash2(i, j, 77) < (b === B.ASH ? 0.014 : 0.012 + 0.075 * smoothstep(0.52, 0.66, fbm(i * 0.055, j * 0.055, 78)))) f = 0.6;
      forest[k] = f;
      if (f > 0.45 && b === B.TEMPERATE && type[k] !== T.ROAD) { type[k] = T.FOREST; }

      // shrubbery: patches of tall grass and scrub on open ground
      const patch = fbm(i * 0.07, j * 0.07, 101);
      if (open && f < 0.45 && h <= 4 && v > 0.07 && patch > 0.655) brush[k] = 1;

      // nearest house owns the tile (within reach)
      let best = -1, bd = 34;
      HOUSES.forEach((hs, idx) => {
        const d = Math.hypot(i - hs.u * W, j - hs.v * H);
        if (d < bd) { bd = d; best = idx; }
      });
      territory[k] = best;
      if (type[k] !== T.ROAD) under[k] = type[k];
      region[k] = REGIONS.findIndex((r) => r.test(u, v, b, h));
    }


  // ---- the smooth surface ----------------------------------------------------------------------------
  // Samples every half unit: FW x FH points, point (a, b) at (a / 2, b / 2).
  const FW = W * 2 + 1, FH = H * 2 + 1;
  const field = new Float32Array(FW * FH);
  const road = new Float32Array(FW * FH).fill(9); // distance to the nearest road's centre line, in tiles

  /** The surface height at (x, z): bilinear between the samples. */
  const surface = (x, z) => {
    const fx = clamp(x * 2, 0, FW - 1.001), fz = clamp(z * 2, 0, FH - 1.001);
    const a = fx | 0, b = fz | 0, u = fx - a, v = fz - b, n = b * FW + a;
    return (field[n] * (1 - u) + field[n + 1] * u) * (1 - v) + (field[n + FW] * (1 - u) + field[n + FW + 1] * u) * v;
  };

  /** Lay the surface over the tiles. Call once every structure has levelled its site. */
  function settle() {
    const fixed = new Uint8Array(N); // paving and buildings keep their exact level
    for (let k = 0; k < N; k++) fixed[k] = type[k] === T.PAVE || solid[k] ? 1 : 0;
    let h = Float32Array.from(height), t = new Float32Array(N);
    // smooth the tile heights, the fixed ones pulling on their neighbours but never moving
    for (let pass = 0; pass < 5; pass++) {
      for (let j = 0; j < H; j++)
        for (let i = 0; i < W; i++) {
          const k = j * W + i;
          if (fixed[k]) { t[k] = h[k]; continue; }
          const l = i ? k - 1 : k, r = i < W - 1 ? k + 1 : k, up = j ? k - W : k, dn = j < H - 1 ? k + W : k;
          t[k] = h[k] * 0.4 + (h[l] + h[r] + h[up] + h[dn]) * 0.15;
        }
      [h, t] = [t, h];
    }
    // water beds sink with distance from the bank; dry ground near them stays clear of the water
    const deep = new Float32Array(N).fill(9);
    const q2 = [];
    for (let k = 0; k < N; k++) if (!water[k]) { deep[k] = 0; q2.push(k); }
    for (let n = 0; n < q2.length; n++) {
      const k = q2[n], i = k % W, j = (k / W) | 0;
      if (deep[k] >= 5) continue;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
        const m = nj * W + ni;
        if (deep[m] > deep[k] + 1) { deep[m] = deep[k] + 1; q2.push(m); }
      }
    }
    for (let k = 0; k < N; k++) {
      if (fixed[k]) continue;
      if (water[k]) { if (height[k] < 1) h[k] = Math.min(h[k], WATER_LEVEL - 0.15 - Math.min(4, deep[k]) * 0.32); }
      else h[k] = Math.max(h[k], WATER_LEVEL + 0.32);
    }
    const H0 = (i, j) => h[clamp(j, 0, H - 1) * W + clamp(i, 0, W - 1)];
    const F0 = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? 0 : fixed[j * W + i]);
    const pin = new Uint8Array(FW * FH);
    for (let b = 0; b < FH; b++)
      for (let a = 0; a < FW; a++) {
        // the tiles this sample touches: one at a tile centre, two on an edge, four at a corner
        const i0 = a & 1 ? a >> 1 : (a >> 1) - 1, i1 = a >> 1, j0 = b & 1 ? b >> 1 : (b >> 1) - 1, j1 = b >> 1;
        let sum = 0, n = 0, fs = 0, fn = 0;
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const y = H0(i, j);
          sum += y; n++;
          if (F0(i, j)) { fs = fn ? Math.max(fs, y) : y; fn++; }
        }
        const idx = b * FW + a;
        if (fn) { field[idx] = fs; pin[idx] = 1; }
        else {
          const x = a / 2, z = b / 2, y = sum / n;
          // a little natural unevenness, fading out at the water's edge
          const rough = smoothstep(0.35, 1, y) * (0.12 + smoothstep(2.5, 6, y) * 0.5);
          field[idx] = y + (valueNoise(x * 0.33, z * 0.33, 71) - 0.5) * rough * 1.6 + (valueNoise(x * 0.9, z * 0.9, 73) - 0.5) * rough;
        }
      }
    // one pass over the samples to round the last creases
    const f2 = Float32Array.from(field);
    for (let b = 1; b < FH - 1; b++)
      for (let a = 1; a < FW - 1; a++) {
        const n = b * FW + a;
        if (!pin[n]) field[n] = f2[n] * 0.4 + (f2[n - 1] + f2[n + 1] + f2[n - FW] + f2[n + FW]) * 0.15;
      }
    // the ground meets each bridge's ends level with its roadway
    for (const br of bridges) {
      const R = br.len / 2 + 4;
      for (let b = Math.floor((br.z - R) * 2); b <= (br.z + R) * 2; b++)
        for (let a = Math.floor((br.x - R) * 2); a <= (br.x + R) * 2; a++) {
          if (a < 0 || b < 0 || a >= FW || b >= FH) continue;
          const dx = a / 2 - br.x, dz = b / 2 - br.z;
          const along = Math.abs(dx * br.dx + dz * br.dz), side = Math.abs(-dx * br.dz + dz * br.dx);
          const w = smoothstep(br.len / 2 - 2.2, br.len / 2 - 0.9, along) * smoothstep(br.len / 2 + 3.5, br.len / 2 + 0.6, along) * smoothstep(3.2, 1.6, side);
          const n = b * FW + a;
          field[n] += (br.y - 0.02 - field[n]) * w;
        }
    }
    for (const r of ROADS) stampRoad(r);
    stampRoad([[(MESA.cx + 0.5) / W, (MESA.cz + 11) / H], [(MESA.cx + 0.5) / W, (RAMP.z1 + 1) / H]]);
  }

  /** Paint a road along a polyline (map units u, v) into the road-distance samples. */
  function stampRoad(pts) {
    for (let s = 0; s + 1 < pts.length; s++) {
      const ax = pts[s][0] * W, az = pts[s][1] * H, bx = pts[s + 1][0] * W, bz = pts[s + 1][1] * H;
      const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - 5) * 2)), x1 = Math.min(FW - 1, Math.ceil((Math.max(ax, bx) + 5) * 2));
      const z0 = Math.max(0, Math.floor((Math.min(az, bz) - 5) * 2)), z1 = Math.min(FH - 1, Math.ceil((Math.max(az, bz) + 5) * 2));
      for (let b = z0; b <= z1; b++)
        for (let a = x0; a <= x1; a++) {
          const d = segDist(a / 2, b / 2, ax, az, bx, bz), n = b * FW + a;
          if (d < road[n]) road[n] = d;
        }
    }
  }

  const map = {
    W, H, height, type, under, water, lava, solid, bridge, bridges, forest, brush, biome, territory, region, crater,
    field, road, FW, FH, settle, stampRoad,
    idx: (i, j) => j * W + i,
    inside: (i, j) => i >= 0 && j >= 0 && i < W && j < H,
    /** Ground height at any point, on the surface the terrain mesh draws. */
    heightAt: surface,
    /** How steep the ground is at a point: rise per unit run. */
    slopeAt(x, z) {
      const e = 0.5;
      return Math.hypot(surface(x + e, z) - surface(x - e, z), surface(x, z + e) - surface(x, z - e));
    },
    /** True where the point lies under water or lava. */
    wet(x, z) {
      const k = Math.floor(z) * W + Math.floor(x);
      return surface(x, z) < WATER_LEVEL - 0.02 || (lava[k] === 1 && water[k] === 3);
    },
    /**
     * The bridge deck at a point: its height, null if no bridge is there, or Infinity on a parapet.
     */
    deckAt(x, z) {
      for (const br of bridges) {
        const dx = x - br.x, dz = z - br.z;
        const along = dx * br.dx + dz * br.dz;
        if (Math.abs(along) > br.len / 2) continue;
        const side = Math.abs(-dx * br.dz + dz * br.dx);
        if (side > br.width / 2) continue;
        if (side > br.width / 2 - 0.42) return Infinity;
        return bridgeProfile(br, along);
      }
      return null;
    },
  };
  return map;
}

/** Height of a bridge's roadway at `along` units from its middle: a gentle hump. */
export function bridgeProfile(br, along) {
  const t = clamp(Math.abs(along) / (br.len / 2));
  return br.y + br.rise * (1 - t * t) ** 1.2;
}

/** Where the roads cross rivers: one stone bridge each, laid along the road. */
export function findBridges(water) {
  const out = [];
  const wetAt = (x, z) => water[Math.floor(z) * W + Math.floor(x)] === 1;
  for (const road of ROADS)
    for (let s = 0; s + 1 < road.length; s++) {
      const ax = road[s][0] * W, az = road[s][1] * H, bx = road[s + 1][0] * W, bz = road[s + 1][1] * H;
      const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
      let t0 = -1, last = 0;
      for (let t = 0; t <= L; t += 0.25) {
        const x = ax + dx * t, z = az + dz * t;
        // any of the roadway's width over water counts
        const wet = wetAt(x, z) || wetAt(x - dz * 1.2, z + dx * 1.2) || wetAt(x + dz * 1.2, z - dx * 1.2);
        if (wet) { if (t0 < 0) t0 = t; last = t; }
        if (t0 >= 0 && (t - last > 3 || t + 0.25 > L)) {
          const mid = (t0 + last) / 2, len = Math.round((last - t0 + 4.4) * 2) / 2;
          const bx0 = ax + dx * mid, bz0 = az + dz * mid;
          if (last - t0 > 1 && !out.some((o) => Math.hypot(o.x - bx0, o.z - bz0) < 6))
            out.push({ x: bx0, z: bz0, dx, dz, len, width: 3.4, y: 0.95, rise: 0.35 + len * 0.045 });
          t0 = -1;
        }
      }
    }
  return out;
}

/** Flatten a rectangle of tiles to a height and paint it (used by structures). */
export function flatten(map, x0, z0, x1, z1, h, t) {
  for (let j = Math.floor(z0); j <= z1; j++)
    for (let i = Math.floor(x0); i <= x1; i++) {
      if (!map.inside(i, j)) continue;
      const k = map.idx(i, j);
      map.height[k] = h;
      if (t !== undefined) map.type[k] = map.under[k] = t;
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
