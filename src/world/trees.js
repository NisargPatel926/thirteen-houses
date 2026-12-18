// Tree and bush pixel art, painted in code. Canopies are stacks of leafy pads with scalloped edges, lit
// from the upper left with hue-shifted ramps (yellow-green tops, teal and indigo undersides), ordered
// dithering between tones, and stamped leaf clusters. Trunks are curved, tapered, barked and rooted.

import { Pix } from "./textures.js";
import { hash2, Rng } from "../util/rng.js";

const BAYER = [0, 0.5, 0.75, 0.25]; // 2x2 ordered dither

export const RAMPS = {
  oak: ["#141c34", "#173044", "#1b4a44", "#256238", "#3a7c32", "#5e9a30", "#94bc36", "#d0dc58"],
  birch: ["#16283a", "#1a3e40", "#22583c", "#367638", "#56943a", "#86b440", "#bcd658", "#e8ee86"],
  autumn: ["#261432", "#3e1a36", "#6a2632", "#963a26", "#c25a24", "#e08a2e", "#f2b844", "#fde27a"],
  blossom: ["#1c1838", "#2e2052", "#4e2c6e", "#763c8c", "#a050a6", "#c874ba", "#e8a2d2", "#fdd6ea"],
  pine: ["#0c1624", "#11262c", "#163a30", "#1e5034", "#2c6838", "#40823c", "#64a048"],
  cypress: ["#0a1218", "#0e1e1e", "#142e24", "#1c3e2a", "#285232", "#3a683a"],
  bush: ["#141e30", "#183640", "#1e503a", "#2c6a34", "#468632", "#6ea438", "#a4c848"],
};
const BARK = ["#1e1014", "#3a2218", "#583420", "#784a2c", "#96643a", "#b07e4c"];
const PALE = ["#2a2628", "#5a5650", "#9a968a", "#c8c4b4", "#e6e2d2", "#f8f6ea"];
const INK = "#0b0e18";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---- canopy ----------------------------------------------------------------------------------------

/** One leafy pad. bias lifts or darkens the whole pad (front pads catch more light). */
function pad(p, cx, cy, rx, ry, ramp, seed, bias = 0, bumps = 7) {
  const n = ramp.length;
  const phase = hash2(seed, 1, 7) * 6.28;
  const tone = (x, y) => {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
    const d = Math.hypot(dx, dy);
    const th = Math.atan2(dy, dx);
    const edge = 0.82 + 0.18 * Math.pow(Math.abs(Math.cos((th + phase) * bumps * 0.5)), 0.5);
    if (d > edge) return -1;
    let lit = 0.52 - dy * 0.5 - dx * 0.26 + bias;
    if (dy > 0.15) lit -= (dy - 0.15) * 1.0; // shaded underside, sinking into teal and indigo
    let k = Math.floor(lit * (n - 1) + BAYER[(y & 1) * 2 + (x & 1)]);
    // rim: a bright lip on the lit top-left, a dark seam along the bottom, so pads read apart
    if (edge - d < 0.1) k = dy > -0.25 ? k - 2 : k + (dx < 0.2 ? 1 : 0);
    return clamp(k, 0, n - 1);
  };
  for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++)
    for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
      const k = tone(x, y);
      if (k >= 0) p.set(x, y, ramp[k]);
    }
  // leaf clusters: little leaf shapes, brighter in the light, a shadow pixel beneath each
  const R = new Rng(seed * 97 + 13);
  const count = Math.round(rx * ry * 0.3);
  const LEAVES = [
    [".##.", "####", ".##."],
    ["##..", "###.", ".##."],
    [".#..", "###.", ".###"],
    [".##", "###", "#.."],
    ["##", ".#"],
  ];
  for (let s = 0; s < count; s++) {
    const lx = Math.round(cx + (R.next() - 0.5) * rx * 1.8);
    const ly = Math.round(cy + (R.next() - 0.65) * ry * 1.7);
    const k = tone(lx, ly);
    if (k < 0) continue;
    const g = R.pick(LEAVES);
    // lit leaves pop a step brighter; leaves in shadow stay a step darker, so the texture shows everywhere
    const lifted = clamp(k >= 3 ? k + 1 : k - 1, 0, n - 1);
    g.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        if (ch !== "#") return;
        const x = lx + i, y = ly + j;
        if (tone(x, y) < 0) return;
        const tip = i === 0 && j === 0;
        p.set(x, y, ramp[clamp(lifted + (tip && k >= 3 ? 1 : 0), 0, n - 1)]);
      }),
    );
    // shade under the leaf
    for (let i = 1; i < g[0].length; i++) {
      const sy = ly + g.length, sx = lx + i;
      if (tone(sx, sy) >= 0) p.set(sx, sy, ramp[clamp(k - 2, 0, n - 1)]);
    }
  }
}

// ---- wood ------------------------------------------------------------------------------------------

function bez(a, b, c, d, t) {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}

/** A curved, tapering trunk along a cubic bezier (pts from base to top), shaded left-lit with bark. */
function trunk(p, pts, w0, w1, bark, seed, pale = false) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = pts;
  const steps = Math.ceil(Math.abs(y3 - y0) * 3 + 10);
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const cx = bez(x0, x1, x2, x3, t), y = Math.round(bez(y0, y1, y2, y3, t));
    let w = w0 + (w1 - w0) * Math.pow(t, 0.6);
    // root flare at the very base
    const fromBase = y0 - y;
    if (fromBase < 4) w += (4 - fromBase) * 1.1;
    const L = Math.round(cx - w / 2), Rr = Math.round(cx + w / 2);
    for (let x = L; x <= Rr; x++) {
      const f = (x - L) / Math.max(1, Rr - L);
      let k = f < 0.22 ? 4 : f < 0.5 ? 3 : f < 0.8 ? 2 : 1;
      if (pale) {
        // birch: pale bark with dark horizontal marks
        if (hash2(Math.floor(y / 2), Math.round(f * 3), seed) < 0.16) k = 1;
        else k = f < 0.3 ? 5 : f < 0.7 ? 4 : 3;
      } else {
        // furrowed bark: dark streaks that run along the grain
        const streak = hash2(Math.round(x - cx), Math.floor(y / 3), seed);
        if (streak < 0.18 && f > 0.15 && f < 0.9) k = Math.max(0, k - 2);
        if (hash2(x, y, seed + 2) < 0.06) k = Math.min(5, k + 1);
      }
      p.set(x, y, bark[k]);
    }
  }
}

/** Roots spreading from the base. */
function roots(p, x, y, bark, seed, spread = 1) {
  const R = new Rng(seed);
  for (const dir of [-1, 1, -1, 1]) {
    const len = Math.round((3 + R.next() * 4) * spread);
    let rx = x + dir * R.int(1, 3), ry = y - R.int(0, 2);
    for (let k = 0; k < len; k++) {
      p.set(rx, ry, bark[k < 2 ? 3 : 2]);
      p.set(rx, ry + 1, bark[1]);
      rx += dir;
      if (R.next() < 0.45) ry += 1;
    }
  }
}

/** A branch as a short thick line, lighter on top. */
function branch(p, x0, y0, x1, y1, w, bark) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
  for (let s = 0; s <= n; s++) {
    const t = s / n;
    const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    const ww = Math.max(1, w * (1 - t * 0.5));
    for (let k = 0; k < ww; k++) p.set(Math.round(x), Math.round(y) + k, bark[k === 0 ? 4 : k === ww - 1 ? 1 : 2]);
  }
}

/** Vines hanging from the underside of the canopy. */
function vines(p, spots, seed) {
  const C = ["#122a24", "#1e4430", "#2e6236", "#4a8040"];
  const R = new Rng(seed);
  for (const [x, y, len] of spots) {
    let vx = x;
    for (let k = 0; k < len; k++) {
      if (R.next() < 0.2) vx += R.next() < 0.5 ? -1 : 1;
      p.set(vx, y + k, C[k % 4 === 0 ? 3 : 1]);
      if (k % 3 === 1) p.set(vx + 1, y + k, C[2]);
    }
  }
}

// ---- trees -----------------------------------------------------------------------------------------

/** A broad, layered tree: wide crown of pads on a gently bent trunk with two limbs. */
export function broadTree(ramp, seed, { vine = false } = {}) {
  const W = 72, H = 76;
  const p = new Pix(W, H);
  const lean = (hash2(seed, 0, 3) - 0.5) * 8;
  trunk(p, [[36, 74], [34, 60], [40 + lean, 50], [36 + lean, 34]], 7, 4, BARK, seed);
  roots(p, 36, 74, BARK, seed);
  branch(p, 36 + lean, 44, 18, 34, 3, BARK);
  branch(p, 38 + lean, 42, 56, 33, 3, BARK);
  branch(p, 36 + lean, 38, 30, 26, 2, BARK);
  const pads = [
    [22, 24, 14, 10, -0.16], [50, 22, 15, 10, -0.16], [36, 14, 16, 11, 0.02],
    [12, 34, 10, 7, -0.1], [60, 34, 10, 7, -0.1],
    [26, 33, 14, 9, 0.06], [47, 32, 14, 9, 0.06], [36, 22, 13, 9, 0.16],
  ];
  pads.forEach(([x, y, rx, ry, b], i) => pad(p, x, y, rx, ry, ramp, seed * 31 + i, b));
  if (vine) vines(p, [[16, 40, 9], [22, 41, 5], [52, 40, 11], [44, 41, 6], [58, 39, 7]], seed);
  p.outline(0, 0, W, H, INK);
  return p.flush();
}

/** A windswept tree: trunk twisting to one side, crown in drifting tiers, a pad hung out on a limb. */
export function leaningTree(ramp, seed) {
  const W = 76, H = 72;
  const p = new Pix(W, H);
  trunk(p, [[46, 70], [52, 56], [34, 50], [36, 32]], 8, 4, BARK, seed);
  roots(p, 46, 70, BARK, seed, 1.3);
  branch(p, 38, 44, 18, 38, 3, BARK);
  branch(p, 40, 40, 62, 34, 2, BARK);
  const pads = [
    [30, 16, 16, 9, -0.1], [52, 18, 14, 8, -0.1], [16, 24, 12, 8, -0.05],
    [40, 26, 18, 9, 0.02], [18, 36, 10, 6, 0.0], [64, 32, 10, 6, 0.0], [30, 29, 12, 7, 0.08],
  ];
  pads.forEach(([x, y, rx, ry, b], i) => pad(p, x, y, rx, ry, ramp, seed * 17 + i, b, 6));
  p.outline(0, 0, W, H, INK);
  return p.flush();
}

/** Twin pale trunks rising together under a tall, open crown. */
export function birchTree(seed) {
  const W = 52, H = 80;
  const p = new Pix(W, H);
  trunk(p, [[24, 78], [22, 60], [16, 44], [18, 26]], 4, 3, PALE, seed, true);
  trunk(p, [[27, 78], [29, 58], [33, 44], [31, 22]], 4, 3, PALE, seed + 1, true);
  roots(p, 25, 78, PALE.map((c, k) => PALE[Math.max(0, k - 1)]), seed, 0.8);
  branch(p, 18, 38, 8, 32, 2, PALE);
  const R = RAMPS.birch;
  const pads = [
    [24, 14, 13, 10, -0.08], [13, 24, 10, 8, -0.05], [37, 22, 11, 9, -0.05],
    [22, 30, 12, 8, 0.04], [36, 34, 9, 6, 0.04], [26, 21, 10, 7, 0.12],
  ];
  pads.forEach(([x, y, rx, ry, b], i) => pad(p, x, y, rx, ry, R, seed * 13 + i, b));
  p.outline(0, 0, W, H, INK);
  return p.flush();
}

/** A fir: tiers of drooping fronds with needle strokes, darker and bluer toward the core. */
export function pineTree(seed, { snow = false, ramp = RAMPS.pine } = {}) {
  const W = 40, H = 70;
  const p = new Pix(W, H);
  trunk(p, [[20, 68], [20, 64], [20, 60], [20, 54]], 4, 3, BARK, seed);
  roots(p, 20, 68, BARK, seed, 0.6);
  const R = ramp, n = R.length;
  const SN = ["#8a9ab4", "#b4c2d6", "#dce6f0", "#f6fafc"];
  const tiers = 6;
  for (let t = 0; t < tiers; t++) {
    const top = 2 + t * 9, h = 14, half = 4 + t * 2.7;
    for (let y = 0; y < h; y++) {
      const yy = top + y;
      const w = half * Math.pow(y / h, 0.85);
      for (let x = -Math.ceil(w); x <= Math.ceil(w); x++) {
        // drooping frond tips: the bottom edge is a row of points
        const tipRow = y >= h - 3;
        if (tipRow && Math.abs(x) % 3 === (y === h - 1 ? 1 : 0) && Math.abs(x) > 1) continue;
        if (Math.abs(x) > w) continue;
        const f = x / Math.max(1, half);
        let lit = 0.62 - f * 0.45 - (y / h) * 0.35;
        // needle strokes: diagonals running down and out from the trunk
        const stroke = x < 0 ? (x + yy) % 3 === 0 : (x - yy) % 3 === 0;
        if (stroke) lit += 0.16;
        if (Math.abs(x) < 2) lit -= 0.15;
        const k = clamp(Math.floor(lit * (n - 1) + BAYER[(yy & 1) * 2 + (x & 1)]), 0, n - 1);
        // snow load: lies on the upper rows of each tier, thicker on the lit side
        if (snow && (y < 3 + (x < 0 ? 2 : 0) - Math.abs(x) * 0.08 || (y < 6 && hash2(x, yy, seed) < 0.25))) {
          p.set(20 + x, yy, SN[clamp(Math.floor((lit + 0.2) * 3.2), 0, 3)]);
          continue;
        }
        p.set(20 + x, yy, R[k]);
      }
    }
  }
  p.outline(0, 0, W, H, INK);
  return p.flush();
}

/** A cypress: a tall dark flame of tight foliage. */
export function cypressTree(seed) {
  const W = 20, H = 58;
  const p = new Pix(W, H);
  trunk(p, [[10, 56], [10, 54], [10, 52], [10, 50]], 3, 2, BARK, seed);
  const R = RAMPS.cypress;
  for (let k = 0; k < 7; k++) {
    const y = 8 + k * 6.2, rx = 3 + Math.sin((k / 6) * Math.PI * 0.85 + 0.2) * 5, ry = 6;
    pad(p, 10, y, rx, ry, R, seed * 7 + k, 0.05, 5);
  }
  pad(p, 10, 6, 3, 5, R, seed + 99, 0.1, 4);
  p.outline(0, 0, W, H, INK);
  return p.flush();
}

/** A round shrub; with berries for the vineyards. */
export function bushSprite(seed, berries = false) {
  const W = 28, H = 20;
  const p = new Pix(W, H);
  const R = RAMPS.bush;
  pad(p, 9, 12, 7, 6, R, seed, -0.05, 6);
  pad(p, 19, 12, 7, 6, R, seed + 1, -0.05, 6);
  pad(p, 14, 9, 8, 7, R, seed + 2, 0.08, 6);
  if (berries) {
    const Rr = new Rng(seed);
    for (let k = 0; k < 9; k++) {
      const x = Rr.int(5, 22), y = Rr.int(7, 16);
      p.set(x, y, "#3a1a52"); p.set(x + 1, y, "#6a3a8a"); p.set(x, y + 1, "#22103a"); p.set(x, y - 1, "#9a6ab8");
    }
  }
  p.outline(0, 0, W, H, INK);
  return p.flush();
}

/** A dead, leafless tree: grey bark, twisted limbs. For the ash wastes and the high cold. */
export function deadTree(seed) {
  const W = 48, H = 64;
  const p = new Pix(W, H);
  const G = ["#14100e", "#2a2220", "#443834", "#5e504a", "#7a6a62", "#988680"];
  const R = new Rng(seed);
  trunk(p, [[24, 62], [23, 48], [26, 36], [24, 22]], 5, 2, G, seed);
  roots(p, 24, 62, G, seed, 0.8);
  const limbs = [[24, 40, 10, 28], [25, 36, 40, 24], [24, 30, 14, 14], [24, 26, 34, 10], [24, 22, 22, 4]];
  for (const [x0, y0, x1, y1] of limbs) {
    branch(p, x0, y0, x1, y1, 2, G);
    // twigs at the tips
    for (let k = 0; k < 3; k++) {
      const tx = x1 + R.int(-4, 4), ty = y1 - R.int(2, 6);
      branch(p, x1, y1, tx, ty, 1, G);
    }
  }
  p.outline(0, 0, W, H, INK);
  return p.flush();
}

/** Desert scrub: a low thorny shrub with sun-baked leaves. */
export function scrubSprite(seed) {
  const W = 26, H = 18;
  const p = new Pix(W, H);
  const R = ["#2a1a1a", "#4a2c1e", "#6e4426", "#946030", "#b68040", "#d4a454", "#ecc878"];
  pad(p, 8, 11, 6, 5, R, seed, -0.05, 9);
  pad(p, 17, 11, 7, 5, R, seed + 1, 0, 9);
  pad(p, 13, 8, 6, 5, R, seed + 2, 0.1, 9);
  const Rr = new Rng(seed);
  for (let k = 0; k < 8; k++) {
    const x = Rr.int(3, 22), y = Rr.int(4, 12);
    p.set(x, y - 1, "#2a1a1a");
    p.set(x, y - 2, "#2a1a1a");
  }
  p.outline(0, 0, W, H, INK);
  return p.flush();
}

/** A spiny column cactus with an arm or two. */
export function cactusSprite(seed) {
  const W = 22, H = 34;
  const p = new Pix(W, H);
  const C = ["#10201c", "#1c3a2a", "#2c5634", "#44743a", "#66924a", "#94b464"];
  const col = (x0, y0, x1, y1) => {
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const f = (x - x0) / Math.max(1, x1 - x0);
        let k = f < 0.25 ? 4 : f < 0.55 ? 3 : f < 0.8 ? 2 : 1;
        if ((x - x0) % 2 === 1 && hash2(x, y, seed) < 0.3) k = Math.max(0, k - 1);
        if (y === y0) k = Math.min(5, k + 1);
        p.set(x, y, C[k]);
      }
  };
  col(8, 4, 13, 33);
  col(2, 12, 6, 20); col(4, 19, 8, 21);
  if (seed % 2) { col(15, 9, 19, 18); col(13, 17, 17, 19); }
  p.set(10, 3, "#e8608a"); p.set(11, 3, "#f4a0b8"); p.set(10, 2, "#c04068");
  p.outline(0, 0, W, H, INK);
  return p.flush();
}

/** Tall grass for the shrubbery where wild beasts lurk: a dense clump of blades, tinted per biome. */
export const BRUSH_RAMPS = {
  green: ["#0e2a2a", "#174236", "#22603a", "#3a7e34", "#62a038", "#9cc84a", "#d2e874"],
  dry: ["#2a2214", "#463a1c", "#6a5a26", "#8e7c34", "#b2a046", "#d4c264", "#eee08e"],
  frost: ["#1c2a3a", "#2c4250", "#46626a", "#668480", "#8ca69a", "#b8ccc0", "#e4eee6"],
  ash: ["#141016", "#241c22", "#3a2c2e", "#54403a", "#725644", "#986e4e", "#c08a5a"],
  red: ["#2a1014", "#4a1c1a", "#6e2c1e", "#963e22", "#b85a2a", "#d6803a", "#eeac5a"],
};
export function tallGrass(seed, ramp) {
  const W = 20, H = 22;
  const p = new Pix(W, H);
  const R = new Rng(seed);
  const n = ramp.length;
  // back blades darker, front blades lighter: draw back to front
  for (let row = 0; row < 3; row++) {
    for (let b = 0; b < 9; b++) {
      const x0 = 1 + b * 2 + R.int(0, 1) + (row % 2);
      const base = H - 1 - (2 - row);
      const h = 9 + R.int(0, 9) - row * 2;
      const lean = (R.next() - 0.5) * 0.5;
      for (let y = 0; y < h; y++) {
        const x = Math.round(x0 + lean * y + (y > h * 0.7 ? lean * 2 : 0));
        const t = y / h;
        let k = Math.floor((0.15 + t * 0.7 + row * 0.12) * (n - 1));
        if (y === h - 1) k = n - 1;
        p.set(x, base - y, ramp[clamp(k, 0, n - 1)]);
        if (y < h * 0.5) p.set(x + 1, base - y, ramp[clamp(k - 1, 0, n - 1)]);
      }
    }
  }
  p.outline(0, 0, W, H, INK);
  return p.flush();
}
