// CRAG RAM: a shaggy mountain ram in a head-lowered charging pose, side view facing right.
// Curly lumpy wool (recolourable ramp), a dark short-haired face, heavy ridged spiral horns and
// slender jointed legs: near legs lighter and in front, far legs darker; near foreleg raised, pawing.

import { Pix, limb, shade, dither, INK, hash2, clamp } from "./paint.js";

export const DEFAULT_RAMP = ["#6a6058", "#8a8076", "#aaa094", "#c8bfb2", "#e2dacc", "#f6f0e4"];

const W = 78, H = 64;
const FACE = ["#2a2026", "#3c3038", "#54464c", "#6a5c62", "#82747a"];
const LEG_NEAR = ["#2e242a", "#44383e", "#5e5056", "#7a6c70"];
const LEG_FAR = ["#1a1216", "#241a20", "#2e242a", "#3c3038"];
const HOOF = ["#140c0e", "#2a1e1c", "#4a3a30"];

/** Normalised ellipse distance (1 = on the rim). */
function ell(x, y, [cx, cy, rx, ry]) {
  const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
  return { d: dx * dx + dy * dy, dx, dy };
}

/**
 * Curly wool: a union of ellipses lit as big forms, broken into small Worley "curls" that each get
 * their own little highlight and a dark crease where they meet; curls poke past the rim for a lumpy edge.
 */
function wool(p, parts, ramp, { seed = 7, S = 4.6, curl = 3.3, light = 0, mask = null } = {}) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [cx, cy, rx, ry] of parts) {
    x0 = Math.min(x0, cx - rx); x1 = Math.max(x1, cx + rx);
    y0 = Math.min(y0, cy - ry); y1 = Math.max(y1, cy + ry);
  }
  const inside = (x, y) => parts.some((e) => ell(x - 0.5, y - 0.5, e).d <= 1);
  const curls = [], got = [];
  for (let gy = Math.floor(y0 / (S * 0.8)) - 1; gy <= y1 / (S * 0.8) + 1; gy++)
    for (let gx = Math.floor(x0 / S) - 1; gx <= x1 / S + 1; gx++) {
      const cx = gx * S + (gy & 1 ? S / 2 : 0) + (hash2(gx, gy, seed) - 0.5) * S * 0.6;
      const cy = gy * S * 0.8 + (hash2(gx, gy, seed + 1) - 0.5) * S * 0.5;
      if (!inside(cx, cy)) continue;
      curls.push([cx, cy, curl * (0.8 + 0.45 * hash2(gx, gy, seed + 2))]);
    }
  for (let y = Math.floor(y0) - 3; y <= y1 + 3; y++)
    for (let x = Math.floor(x0) - 3; x <= x1 + 3; x++) {
      if (mask && !mask(x, y)) continue;
      let best = null;
      for (const e of parts) {
        const r = ell(x, y, e);
        if (!best || r.d < best.d) best = r;
      }
      // the curl painted last wins: upper curls overlap the tops of the ones below, like scales,
      // so each curl's dark lower rim lies over the lit top of the next row
      let c1 = null, q1 = 0;
      for (const c of curls) {
        const q = Math.hypot(x + 0.5 - c[0], (y + 0.5 - c[1]) * 1.1) / c[2];
        if (q <= 1 && (!c1 || c[1] < c1[1])) { c1 = c; q1 = q; }
      }
      const inCurl = !!c1;
      if (best.d > 1 && !inCurl) continue;
      const k = best.d > 1 ? 1 / Math.sqrt(best.d) : 1;
      const dx = best.dx * k, dy = best.dy * k;
      const gy = (y + 0.5 - y0) / (y1 - y0); // 0 at the back, 1 under the belly
      let lit = 0.6 + light - dy * 0.3 - dx * 0.14 - Math.min(best.d, 1.2) * 0.1 - (gy - 0.35) * 0.55;
      if (c1) {
        const ux = (x + 0.5 - c1[0]) / c1[2], uy = (y + 0.5 - c1[1]) / c1[2];
        lit += (-ux * 0.45 - uy * 0.7) * 0.36;
        if (Math.hypot(ux + 0.3, uy + 0.35) < 0.3) lit += 0.16; // glossy top of the curl
        if (q1 > 0.72 && uy > 0.1) lit -= 0.34; // shadowed under-rim
        else if (q1 > 0.8 && ux > 0.2) lit -= 0.18;
      } else lit -= 0.3; // deep gaps between curls
      lit += (hash2(x, y, seed + 9) - 0.5) * 0.03;
      // clean clusters inside the curls (light dithering only right at band edges)
      const f = clamp(lit, 0, 1) * (ramp.length - 1);
      const band = Math.floor(f + (Math.abs(f - Math.round(f)) > 0.38 ? dither(x, y) : 0.5));
      p.set(x, y, ramp[clamp(band, 0, ramp.length - 1)]);
      got.push([x, y]);
    }
  // rim light along the back: the top two pixels of each column of fleece catch the sky
  const top = new Map();
  for (const [x, y] of got) if (!top.has(x) || y < top.get(x)) top.set(x, y);
  for (const [x, y] of top) {
    if (y > y0 + (y1 - y0) * 0.45) continue;
    p.set(x, y, ramp[5]);
    if ((x + y) & 1) p.set(x, y + 1, ramp[5]);
  }
}

/** A tuft of wool hanging down from (x, y): a short tapering clump with a ragged pointed end. */
function tuft(p, x, y, len, ramp, seed) {
  for (let j = 0; j < len; j++) {
    const w = Math.max(0, Math.round((1 - j / len) * 2.2 + 0.4));
    const sway = Math.round(Math.sin(j * 0.9 + seed) * 0.6);
    for (let i = -w; i <= w - 1; i++) {
      const lit = 0.28 - j * 0.03 - (i > 0 ? 0.1 : -0.05) + (hash2(x + i, y + j, seed) - 0.5) * 0.15;
      p.set(x + i + sway, y + j, shade(ramp, lit, x + i, y + j));
    }
  }
}

/** A small split hoof whose bottom sits on row `by`, toe pointing right. */
function hoof(p, x, by, col) {
  p.rect(x, by - 1, 4, 2, col[1]);
  p.set(x + 1, by - 2, col[1]); p.set(x + 2, by - 2, col[2]);
  p.set(x, by, col[0]); p.set(x + 3, by, col[0]); p.set(x + 4, by, col[0]);
  p.set(x + 4, by - 1, col[0]);
  p.set(x + 2, by, INK); p.set(x + 2, by - 1, col[0]); // the split
}

/** A jointed leg through the given joints [x, y, r], each segment tapered and shaded. */
function legChain(p, pts, ramp, light = 0) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay, ra] = pts[i], [bx, by, rb] = pts[i + 1];
    limb(p, ax, ay, bx, by, ra, rb, ramp, { light });
  }
}

/** Heavy spiral horn: a tapering tube along a spiral, lit from the upper left, with growth rings. */
function horn(p, cx, cy, a0, a1, r0, r1, t0, t1, col, sy = 1.08) {
  const N = 260, pts = [], mine = new Set();
  let s = 0;
  for (let i = 0; i <= N; i++) {
    const t = i / N, a = a0 + (a1 - a0) * t, r = r0 + (r1 - r0) * t;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * sy;
    if (i) s += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
    pts.push([x, y, t0 + (t1 - t0) * Math.pow(t, 0.9), s]);
  }
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y, th] of pts) {
    x0 = Math.min(x0, x - th); x1 = Math.max(x1, x + th);
    y0 = Math.min(y0, y - th); y1 = Math.max(y1, y + th);
  }
  for (let y = Math.floor(y0); y <= y1; y++)
    for (let x = Math.floor(x0); x <= x1; x++) {
      let best = null, bq = 1e9;
      for (const q of pts) {
        const d = Math.hypot(x + 0.5 - q[0], y + 0.5 - q[1]);
        if (d <= q[2] && d / q[2] < bq) { bq = d / q[2]; best = q; }
      }
      if (!best) continue;
      const nx = (x + 0.5 - best[0]) / best[2], ny = (y + 0.5 - best[1]) / best[2];
      let lit = 0.5 + (-nx * 0.6 - ny * 0.8) * 0.45 - bq * bq * 0.2;
      const ring = (best[3] % 2.7) / 2.7;
      if (ring < 0.3) lit -= 0.3; else if (ring < 0.55) lit += 0.08;
      p.set(x, y, shade(col, lit, x, y));
      mine.add(x + "," + y);
    }
  // ink edge where the horn lies over fleece or face, so it reads as a separate heavy mass
  const edge = [];
  for (const k of mine) {
    const [x, y] = k.split(",").map(Number);
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
      if (!mine.has(x + ox + "," + (y + oy)) && p.get(x + ox, y + oy)) edge.push([x + ox, y + oy]);
  }
  for (const [x, y] of edge) p.set(x, y, INK);
}

/** Union of rotated ellipses [cx, cy, rx, ry, angle], shaded like paint.blob (lit from the upper left). */
function tblob(p, parts, ramp, { light = 0, seed = 3, fur = 0.06 } = {}) {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let best = null;
      for (const [cx, cy, rx, ry, a = 0] of parts) {
        const px = x + 0.5 - cx, py = y + 0.5 - cy, c = Math.cos(a), s = Math.sin(a);
        const u = (px * c + py * s) / rx, v = (-px * s + py * c) / ry;
        const d = u * u + v * v;
        if (d <= 1 && (!best || d < best.d)) best = { d, dx: (u * c - v * s), dy: (u * s + v * c) };
      }
      if (!best) continue;
      const lit = 0.55 + light - best.dy * 0.45 - best.dx * 0.2 - best.d * 0.15 + (hash2(x, y >> 1, seed) - 0.5) * fur;
      p.set(x, y, shade(ramp, lit, x, y));
    }
}

export function draw(ramp = DEFAULT_RAMP, hornCol = ["#3a2a1e", "#6a5040", "#9a8064", "#c8b08c"]) {
  const p = new Pix(W, H);
  const G = 62; // ground row (hoof bottoms)

  // ---- far legs (darker, behind) ----
  // far hind: planted, stifle forward, hock pointing back
  legChain(p, [[29, 41, 2.2], [28, 46, 2], [24, 51, 1.5], [25, 57, 1.1], [26, 59, 1.1]], LEG_FAR);
  p.set(23, 51, LEG_FAR[1]);
  hoof(p, 25, G, HOOF);
  // far fore: braced forward under the chest
  legChain(p, [[51, 41, 2.4], [53, 46, 1.8], [55, 51, 1.6], [56, 57, 1.1], [58, 59, 1.1]], LEG_FAR);
  hoof(p, 57, G, HOOF);

  // ---- near legs (lighter, in front; tops tucked under the wool) ----
  // near hind: pushing off behind, gaskin down-back to a sharp hock, cannon angled back
  legChain(p, [[21, 41, 3], [20, 46, 2.4], [14, 51, 1.6], [12, 57, 1.15], [13, 59.5, 1.15]], LEG_NEAR, 0.1);
  p.set(12, 51, LEG_NEAR[2]); p.set(12, 50, LEG_NEAR[1]); // point of hock
  hoof(p, 12, G, HOOF);
  // near fore: raised and pawing, knee lifted forward, cannon folded back under
  legChain(p, [[42, 41, 2.8], [45, 46, 2], [49, 49, 1.7], [46, 54, 1.15], [47, 56, 1.15]], LEG_NEAR, 0.1);
  hoof(p, 46, 58, HOOF);

  // ---- body: shaggy woolly mass, high shoulders, rump behind, clumps hanging under the belly ----
  const body = [
    [18, 31, 11, 10], [30, 28, 12, 12], [41, 25, 10, 11], [48, 32, 8, 10],
    [26, 37, 11, 7], [40, 37, 9, 7], [8, 27, 3.5, 3.5],
    [13, 40, 2.6, 4], [18, 43, 2.4, 3.6], [24, 44, 2.2, 3.4], [30, 44, 2.6, 3.8], [35, 44, 2.2, 3.2],
    [40, 43, 2.6, 4], [45, 43, 2.4, 3.8], [50, 41, 2.4, 3.6],
  ];
  wool(p, body, ramp, { seed: 11 });
  // ragged fringe: pointed locks hanging over the leg tops and under the belly
  [[11, 41, 4], [16, 45, 4], [21, 46, 5], [27, 47, 4], [33, 47, 5], [38, 46, 4], [43, 46, 5], [48, 44, 4], [52, 43, 3]]
    .forEach(([x, y, l], i) => tuft(p, x, y, l, ramp, i * 3 + 1));

  // ---- head: lowered, forehead forward, muzzle pointing down; cheek and ear fill the horn's curl ----
  tblob(p, [[56, 32, 6.5, 6.5]], FACE, { light: -0.05 });
  tblob(p, [
    [63, 28, 4.6, 4.4], [66, 34, 7, 3.3, 1.15], [69, 40, 2.6, 2.4], [62, 37, 4, 3],
  ], FACE, { light: 0.06 });
  // ear: a short pale leaf pointing back out of the curl, dark inside
  limb(p, 59, 29, 50, 32, 2, 0.8, ["#54464c", "#6a5c62", "#82747a", "#9a8c90"], { light: 0.1 });
  for (const [x, y] of [[52, 32], [53, 31], [54, 31], [55, 31], [56, 30]]) p.set(x, y, "#3a2a2e");
  // short-hair streaks on the cheek
  for (const [x, y] of [[58, 35], [59, 36], [57, 37], [60, 38], [55, 36]]) p.set(x, y, FACE[1]);
  // pale nose and lips, a dark nostril and mouth line
  for (const [x, y] of [[69, 39], [70, 39], [69, 40], [70, 40], [71, 40], [68, 41], [69, 41], [70, 41]]) p.set(x, y, FACE[4]);
  p.set(70, 39, "#9a8c90");
  p.set(71, 39, FACE[3]); p.set(70, 40, FACE[0]); // nostril
  for (const x of [67, 68, 69]) p.set(x, 42, FACE[0]); // mouth
  // small beard hanging under the chin
  for (const [x, y, k] of [[64, 42, 1], [65, 42, 2], [66, 42, 1], [64, 43, 0], [65, 43, 2], [66, 43, 1], [64, 44, 1], [65, 44, 0], [64, 45, 0]])
    p.set(x, y, ramp[k]);

  // ---- horn: thick spiral from the top of the skull, back, down and forward past the cheek ----
  horn(p, 56, 31, -0.85, 0.35 - Math.PI * 2, 10.5, 6.8, 4.8, 1.2, hornCol);

  // eye: yellow with a horizontal pupil, under a heavy brow
  const ex = 65, ey = 30;
  for (let i = -1; i <= 2; i++) p.set(ex + i, ey - 1, FACE[0]);
  p.set(ex, ey, "#f4d870"); p.set(ex + 1, ey, INK); p.set(ex + 2, ey, "#e8b840");
  p.set(ex, ey + 1, "#c8962c"); p.set(ex + 1, ey + 1, "#e8b840");

  p.outline(0, 0, W, H, INK);
  return p.flush();
}
