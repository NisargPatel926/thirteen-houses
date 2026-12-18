// The valley as a tile grid: height (in 0.5 steps, so cliffs read as diorama terraces), ground type,
// water and what blocks movement. Layout follows the reference map: a canyon rim to the north, the
// wolf mesa beneath it, two rivers meeting mid-valley and running south-east to the sea.

import { WORLD_W, WORLD_H, HOUSES } from "../config.js";
import { fbm, valueNoise, clamp, smoothstep, hash2 } from "../util/rng.js";

export const T = {
  GRASS: 0,
  GRASS_DRY: 1,
  SOIL: 2, // red Martian dust
  SAND: 3,
  ROCK: 4,
  ROCK_LIGHT: 5,
  PAVE: 6, // castle flagstones
  ROAD: 7, // packed dirt road
  FOREST: 8, // dark undergrowth
  RIVERBED: 9,
  SNOW: 10,
};

const W = WORLD_W, H = WORLD_H;

// Rivers as polylines in map space (u, v in 0..1), with half-widths in tiles.
export const RIVERS = [
  { pts: [[0.36, 0.06], [0.39, 0.16], [0.44, 0.27], [0.5, 0.36], [0.55, 0.42]], w: 1.7 },
  { pts: [[0.7, 0.05], [0.67, 0.15], [0.63, 0.27], [0.58, 0.37], [0.55, 0.42]], w: 1.7 },
  { pts: [[0.55, 0.42], [0.6, 0.52], [0.66, 0.6], [0.74, 0.67], [0.8, 0.74], [0.86, 0.8]], w: 2.8 },
];

// Bridges: tile spans that stay walkable across water. [u, v, along-x?]
export const BRIDGES = [
  { u: 0.445, v: 0.27, horizontal: true },
  { u: 0.625, v: 0.29, horizontal: true },
  { u: 0.635, v: 0.575, horizontal: true },
  { u: 0.755, v: 0.685, horizontal: false },
];

// Roads linking the houses, polylines in map space.
export const ROADS = [
  [[0.5, 0.245], [0.5, 0.29], [0.47, 0.3], [0.445, 0.27], [0.41, 0.3], [0.41, 0.42]],
  [[0.5, 0.29], [0.56, 0.3], [0.625, 0.29], [0.68, 0.3], [0.73, 0.22]],
  [[0.68, 0.3], [0.72, 0.36], [0.74, 0.4]],
  [[0.41, 0.42], [0.46, 0.5], [0.5, 0.56], [0.57, 0.57], [0.635, 0.575], [0.66, 0.5], [0.6, 0.44]],
  [[0.635, 0.575], [0.7, 0.63], [0.755, 0.66], [0.755, 0.72], [0.83, 0.69], [0.93, 0.61]],
  [[0.5, 0.56], [0.44, 0.62], [0.4, 0.66], [0.39, 0.78]],
  [[0.41, 0.42], [0.3, 0.38], [0.27, 0.27]],
  [[0.3, 0.38], [0.2, 0.44], [0.12, 0.46]],
  [[0.5, 0.56], [0.56, 0.68], [0.64, 0.76], [0.69, 0.88]],
];

// The wolf mesa the castle stands on, in tiles.
export const MESA = { cx: 90, cz: 18, rx: 21, rz: 10.5, h: 4 };
// The ramp from the castle gate down to the valley floor.
export const RAMP = { x0: 87, x1: 93, z0: 28, z1: 34 };

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1));
  const x = ax + dx * t, y = ay + dy * t;
  return Math.hypot(px - x, py - y);
}

// distance in tiles from tile (i, j) to a polyline in map space
function polyDist(i, j, pts) {
  let d = Infinity;
  for (let k = 0; k < pts.length - 1; k++) {
    d = Math.min(d, segDist(i, j, pts[k][0] * W, pts[k][1] * H, pts[k + 1][0] * W, pts[k + 1][1] * H));
  }
  return d;
}

function ellipse(u, v, cu, cv, ru, rv) {
  const x = (u - cu) / ru, y = (v - cv) / rv;
  return Math.sqrt(x * x + y * y);
}

const q = (h, step = 0.5) => Math.round(h / step) * step;

export function buildHeightmap() {
  const height = new Float32Array(W * H);
  const type = new Uint8Array(W * H);
  const water = new Uint8Array(W * H); // 1 river, 2 sea/lake
  const solid = new Uint8Array(W * H); // set later by structures
  const bridge = new Uint8Array(W * H);
  const forest = new Float32Array(W * H); // tree density 0..1
  const territory = new Int8Array(W * H).fill(-1);

  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const u = i / W, v = j / H;
      const n = fbm(i * 0.06, j * 0.06, 3);
      const n2 = fbm(i * 0.15, j * 0.15, 11);
      let h = 1;
      let t = n2 > 0.56 ? T.GRASS_DRY : T.GRASS;
      if (fbm(i * 0.05, j * 0.05, 41) > 0.64) t = T.SOIL;

      // gentle plains undulation
      h += fbm(i * 0.04, j * 0.04, 7) > 0.62 ? 0.5 : 0;

      // north canyon rim: a high red plateau with a broken cliff edge
      const rim = 0.075 + 0.03 * fbm(i * 0.08, 0, 5) - 0.02 * Math.exp(-Math.pow((u - 0.5) / 0.08, 2));
      if (v < rim) {
        h = 7.5 + q(n * 2, 1);
        t = n2 > 0.5 ? T.ROCK : T.SOIL;
      } else if (v < rim + 0.025) {
        h = Math.max(h, 4 + q(n * 2, 1));
        t = T.ROCK;
      }

      // western mountains (Jupiter's crags) and the south-west range (Vulcan's forge hills)
      const ridge = 1 - Math.abs(fbm(i * 0.07, j * 0.07, 9) * 2 - 1);
      const mtnMask = Math.max(
        1 - ellipse(u, v, 0.26, 0.31, 0.13, 0.16),
        1 - ellipse(u, v, 0.33, 0.5, 0.08, 0.09),
        0.8 * (1 - ellipse(u, v, 0.21, 0.56, 0.07, 0.07)),
        0.9 * (1 - ellipse(u, v, 0.4, 0.71, 0.09, 0.06)),
        0.6 * (1 - ellipse(u, v, 0.33, 0.66, 0.05, 0.05)),
      );
      // an open highland basin among the peaks, where Thunder Crag stands
      const basin = smoothstep(0.035, 0.075, Math.hypot(u - 0.27, (v - 0.255) * 0.8));
      if (mtnMask > 0) {
        const mh = smoothstep(0, 0.6, mtnMask) * (1.5 + ridge * 7) * basin;
        if (mh > 1.2) {
          h = Math.max(h, 1 + q(mh, 1));
          t = h > 7.5 ? T.SNOW : h > 4.5 ? T.ROCK_LIGHT : h > 2.5 ? T.ROCK : t;
        }
      }

      // north-east hills behind Owlwatch
      const hills = 1 - ellipse(u, v, 0.82, 0.24, 0.12, 0.1);
      if (hills > 0) h = Math.max(h, 1 + q(smoothstep(0, 0.7, hills) * (1 + n * 4), 0.5));

      // the dark hill with the Deep Door in its face
      const plutoHill = 1 - ellipse(u, v, 0.39, 0.755, 0.05, 0.035);
      if (plutoHill > 0) {
        h = Math.max(h, 1 + q(smoothstep(0, 0.5, plutoHill) * 4, 1));
        if (h > 2) t = T.ROCK;
      }

      // the wolf mesa: flat top, sheer sides
      const mesa = ellipse(i, j, MESA.cx, MESA.cz, MESA.rx + 3 * (n - 0.5), MESA.rz + 2 * (n - 0.5));
      if (mesa < 1) {
        h = MESA.h;
        t = n2 > 0.6 ? T.SOIL : T.GRASS_DRY;
      } else if (mesa < 1.35 && h < MESA.h) {
        // a broken skirt of rock around it
        h = Math.max(h, q(MESA.h - (mesa - 1) * 9, 1));
        t = T.ROCK;
      }

      // the ramp down from the gate
      if (i >= RAMP.x0 - 1 && i <= RAMP.x1 && j >= RAMP.z0 - 2 && j <= RAMP.z1) {
        const k = clamp((j - RAMP.z0) / (RAMP.z1 - RAMP.z0));
        h = q(MESA.h - k * (MESA.h - 1), 0.5);
        t = T.ROAD;
      }

      // sea and lake
      const coast =
        Math.min(
          ellipse(u, v, -0.06, 0.86, 0.17, 0.42),
          ellipse(u, v, 0.18, 1.08, 0.22, 0.14),
          ellipse(u, v, 1.04, 0.97, 0.17, 0.26),
          ellipse(u, v, 0.585, 0.84, 0.075, 0.055),
        ) + (valueNoise(i * 0.12, j * 0.12, 21) - 0.5) * 0.25;
      if (coast < 1) {
        h = 0;
        t = T.RIVERBED;
        water[j * W + i] = 2;
      } else if (coast < 1.12 && h <= 1.5) {
        h = 0.5;
        t = T.SAND;
      }

      // rivers
      for (const r of RIVERS) {
        const d = polyDist(i, j, r.pts) + (valueNoise(i * 0.2, j * 0.2, 33) - 0.5) * 1.2;
        if (d < r.w) {
          // rivers cut through everything except the rim plateau, which they fall from
          h = 0;
          t = T.RIVERBED;
          water[j * W + i] = 1;
        } else if (d < r.w + 1.6 && !water[j * W + i] && h <= 1.5) {
          h = 0.5;
          t = T.SAND;
        }
      }

      height[j * W + i] = h;
      type[j * W + i] = t;
    }
  }

  // roads
  for (const road of ROADS) {
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        if (water[k]) continue;
        const d = polyDist(i, j, road);
        // roads cut passes through high ground (but never up onto the canyon rim)
        if (d < 1.1) {
          type[k] = T.ROAD;
          height[k] = Math.max(1, Math.min(height[k], 1.5));
        }
      }
  }

  // bridges: make a walkable deck across the water
  for (const b of BRIDGES) {
    const ci = Math.round(b.u * W), cj = Math.round(b.v * H);
    for (let s = -8; s <= 8; s++) {
      for (let w = -1; w <= 0; w++) {
        const i = b.horizontal ? ci + s : ci + w;
        const j = b.horizontal ? cj + w : cj + s;
        const k = j * W + i;
        if (i < 0 || j < 0 || i >= W || j >= H) continue;
        if (water[k]) bridge[k] = 1;
      }
    }
  }

  // forests and territories
  const forests = [
    [0.41, 0.4, 0.07, 0.05, 1], // Juno
    [0.5, 0.53, 0.05, 0.04, 0.8], // Bacchus vineyard woods
    [0.73, 0.27, 0.07, 0.06, 1], // Minerva
    [0.75, 0.42, 0.09, 0.07, 1], // Diana
    [0.36, 0.6, 0.05, 0.05, 0.7],
    [0.62, 0.7, 0.04, 0.03, 0.5],
    [0.18, 0.4, 0.05, 0.04, 0.6],
    [0.88, 0.52, 0.05, 0.05, 0.6],
  ];
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const u = i / W, v = j / H;
      let f = 0;
      for (const [cu, cv, ru, rv, s] of forests) f = Math.max(f, s * (1 - ellipse(u, v, cu, cv, ru, rv)));
      f = clamp(f * 1.6) * (0.55 + 0.6 * fbm(i * 0.2, j * 0.2, 51));
      if (water[k] || type[k] === T.ROAD || type[k] === T.SAND || height[k] > 3.5) f = 0;
      // light scattering of trees on open ground
      if (f === 0 && !water[k] && type[k] !== T.ROAD && height[k] <= 2 && hash2(i, j, 77) < 0.012) f = 0.3;
      forest[k] = f;
      if (f > 0.45 && type[k] !== T.ROAD) type[k] = T.FOREST;

      // nearest house owns the tile (within reach)
      let best = -1, bd = 26;
      HOUSES.forEach((hs, idx) => {
        const d = Math.hypot(i - hs.u * W, j - hs.v * H);
        if (d < bd) { bd = d; best = idx; }
      });
      territory[k] = best;
    }

  const map = {
    W, H, height, type, water, solid, bridge, forest, territory,
    idx: (i, j) => j * W + i,
    inside: (i, j) => i >= 0 && j >= 0 && i < W && j < H,
    heightAt(i, j) {
      i = clamp(i | 0, 0, W - 1); j = clamp(j | 0, 0, H - 1);
      return height[j * W + i];
    },
  };
  return map;
}

/** Flatten a rectangle of tiles to a height and paint it (used by structures). */
export function flatten(map, x0, z0, x1, z1, h, t) {
  for (let j = z0; j <= z1; j++)
    for (let i = x0; i <= x1; i++) {
      if (!map.inside(i, j)) continue;
      const k = map.idx(i, j);
      map.height[k] = h;
      if (t !== undefined) map.type[k] = t;
      map.water[k] = 0;
      map.forest[k] = 0;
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
