// Wild boar battle sprite: side view facing right, lit from the upper left.
// Wedge of shoulder and bristly mane up front, lighter hindquarters, long snout with a disc nose and
// upturned tusks. Legs are jointed and mid-stride: near fore reaching, near hind pushing off, far legs
// darker and tucked behind the body.

import { Pix, blob, limb, eye, shade, INK, hash2, clamp } from "./paint.js";

export const DEFAULT_RAMP = ["#1e1216", "#3a2420", "#5a3a2c", "#7a5038", "#9a6a46", "#b88658"];

const W = 76, H = 54;
const GROUND = H - 2; // bottom row of the near hooves
const HOOF = ["#0e0a0c", "#241c20", "#3c3236", "#5a4c50"];
const TUSK = ["#8a7a62", "#c8b896", "#efe4c8", "#fffaf0"];
const NOSE = ["#2a1a1c", "#4a2e30", "#6e4a48", "#906864"];

// layer tags, so contour lines can be drawn where a nearer part overlaps a farther one
const FAR = 1, BODY = 2, NEAR = 3;

export function draw(ramp) {
  const p = new Pix(W, H);
  const tag = new Uint8Array(W * H);
  let cur = 0;
  const pen = { set(x, y, c) { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return; tag[y * W + x] = cur; p.set(x, y, c); } };
  const idx = (x, y) => { const c = p.get(x, y); if (!c) return -1; return ramp.findIndex((h) => sameHex(h, c)); };
  const darken = (x, y, n = 1) => { const i = idx(x, y); if (i > 0) p.set(x, y, ramp[Math.max(0, i - n)]); };
  const lighten = (x, y, n = 1) => { const i = idx(x, y); if (i >= 0) p.set(x, y, ramp[Math.min(ramp.length - 1, i + n)]); };

  const far = [ramp[0], ramp[0], ramp[1], ramp[1], ramp[2], ramp[3]];
  const legRamp = [ramp[0], ramp[1], ramp[2], ramp[3], ramp[4], ramp[4]];

  // ---- far-side legs (dark, partly hidden) ----------------------------------------------------------
  cur = FAR;
  // far fore: nearly vertical, planted, a little behind the near fore
  limb(pen, 43, 34, 42, 41, 4, 3, far, { light: -0.05 });
  limb(pen, 42, 41, 43, 46, 2.6, 2, far);
  limb(pen, 43, 46, 45, 49.5, 1.9, 1.5, far);
  hoof(pen, 43, GROUND - 1, false);
  // far hind: swinging forward under the belly, hock bent back
  limb(pen, 25, 34, 28, 40, 4.5, 3, far, { light: -0.05 });
  limb(pen, 28, 40, 25, 45, 2.8, 2, far);
  limb(pen, 25, 45, 27, 49.5, 1.9, 1.5, far);
  hoof(pen, 25, GROUND - 1, false);

  // ---- tail (behind the rump) --------------------------------------------------------------------------
  cur = BODY;
  limb(pen, 10, 21, 7, 27, 1.3, 1, legRamp, { light: 0.05 });
  limb(pen, 7, 27, 6, 31, 1, 0.8, legRamp);
  for (const [x, y, c] of [[5, 31, 1], [6, 32, 0], [5, 32, 1], [4, 33, 0], [6, 33, 0], [5, 34, 0], [4, 32, 0], [5, 35, 0]]) pen.set(x, y, ramp[c]);

  // ---- body ----------------------------------------------------------------------------------------------
  blob(pen, [
    [19, 28, 11, 10.5], // hindquarters
    [30, 27.5, 13, 11], // barrel
    [42, 23.5, 12, 14.5], // shoulder hump
    [52, 25, 9, 12],    // neck / jowl
  ], ramp, { seed: 3, fur: 0.06 });
  // near-side ham and shoulder masses that flow into the upper legs
  blob(pen, [[19, 33, 8, 7.5]], ramp, { seed: 5, fur: 0.08, light: 0.04 });
  blob(pen, [[47, 33, 6, 7.5]], ramp, { seed: 6, fur: 0.08, light: 0.02 });
  // head: jowl, then a straight tapering muzzle
  blob(pen, [[56, 24, 7, 9.5], [60, 28, 5.5, 6.5]], ramp, { seed: 7, fur: 0.08, light: 0.05 });
  muzzle(pen, ramp, 58, 73, (x) => lerp(18.5, 27.5, (x - 58) / 15), (x) => lerp(34, 33.5, (x - 58) / 15));
  // lower jaw
  blob(pen, [[64, 35, 5, 2.2], [60, 34.5, 4, 2.8]], ramp, { seed: 8, fur: 0.04, light: -0.25 });

  // near upper legs (blend into body masses)
  limb(pen, 47, 35, 46, 41, 4.5, 3.4, legRamp, { light: 0.05 }); // near fore upper arm
  limb(pen, 20, 35, 22, 40, 5, 3.6, legRamp, { light: 0.05 }); // near hind thigh -> stifle

  // ---- near-side lower legs ------------------------------------------------------------------------------
  cur = NEAR;
  // near fore: reaching forward, knee bent, pastern sloping
  limb(pen, 46, 41, 49, 46.5, 3.4, 2.3, legRamp, { light: 0.05 });
  limb(pen, 49, 46.5, 53, 49.8, 2, 1.6, legRamp);
  hoof(pen, 52, GROUND, true);
  // near hind: pushing off behind, hock sharply bent
  limb(pen, 22, 40, 16.5, 45, 3.4, 2.4, legRamp, { light: 0.05 });
  limb(pen, 16.5, 45, 13.5, 49.5, 2.1, 1.6, legRamp);
  hoof(pen, 11, GROUND, true);

  // ---- contour: dark line on farther parts where nearer parts overlap ------------------------------------
  const seps = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const t = tag[y * W + x];
      if (t !== FAR) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const u = x + dx, v = y + dy;
        if (u < 0 || v < 0 || u >= W || v >= H) continue;
        const tn = tag[v * W + u];
        if (tn > FAR) { seps.push([x, y, tn === NEAR ? INK : ramp[0]]); break; }
      }
    }
  for (const [x, y, c] of seps) p.set(x, y, c);

  // ---- belly shadow ---------------------------------------------------------------------------------------
  for (let x = 8; x < 58; x++) {
    let bot = -1;
    for (let y = H - 1; y >= 0; y--) if (tag[y * W + x] === BODY) { bot = y; break; }
    if (bot < 0 || bot < 30) continue;
    for (let k = 0; k < 4; k++) {
      const y = bot - k;
      if (tag[y * W + x] !== BODY) continue;
      if (k < 2 || hash2(x, y, 11) < 0.5) darken(x, y);
    }
  }

  // ---- anatomy creases: behind the elbow and in front of the ham (stifle fold) ---------------------------------
  for (const [x, y] of [[42, 37], [42, 38], [43, 39], [43, 40], [27, 32], [28, 33], [28, 34], [28, 35], [27, 36], [26, 37]]) darken(x, y, 2);
  for (const [x, y] of [[26, 31], [27, 31], [29, 34], [29, 35]]) lighten(x, y);
  // joints: a shadow behind the knee and under the hock, a glint on the front of each cannon
  for (const [x, y] of [[48, 46], [48, 47], [18, 45], [17, 46], [15, 44]]) darken(x, y);
  for (const [x, y] of [[51, 44], [52, 45], [52, 47], [53, 48], [16, 43], [17, 43]]) lighten(x, y);

  // ---- fur strokes: short streaks raking back and down ----------------------------------------------------
  for (let y = 10; y < 46; y++)
    for (let x = 8; x < 68; x++) {
      if (tag[y * W + x] !== BODY && tag[y * W + x] !== NEAR) continue;
      const h = hash2(x, y, 21);
      if (h < 0.045) { darken(x, y); darken(x - 1, y + 1); }
      else if (h > 0.955 && idx(x, y) >= 2 && y < 30) { lighten(x, y); lighten(x + 1, y - 1); }
    }

  // ---- mane: bristles along the spine, tallest over the shoulders ----------------------------------------
  const top = (x) => { for (let y = 0; y < H; y++) if (tag[y * W + x] === BODY) return y; return -1; };
  const tops = [];
  for (let x = 0; x < W; x++) tops.push(top(x));
  // rim light on the back behind the mane and on the brow
  for (let x = 9; x < 64; x++) {
    const y = tops[x];
    if (y < 0) continue;
    if (x < 20 || x > 55) { p.set(x, y, ramp[5]); if (x < 18 && hash2(x, 0, 4) < 0.5) p.set(x, y + 1, ramp[4]); }
    else if (x < 30 && hash2(x, 0, 5) < 0.5) p.set(x, y, ramp[4]);
  }
  // the bristles
  for (let x = 16; x <= 58; x++) {
    const y = tops[x];
    if (y < 0) continue;
    // crest height: grows from the rump to a peak over the withers, then falls toward the poll
    const h = x < 41 ? (x - 16) / 25 : 1 - (x - 41) / 30;
    const len = Math.round(clamp(h * 6.2 + (hash2(x, 1, 9) - 0.5) * 2.2, 0, 7));
    // dark band of coarse hair under the bristles
    const band = Math.round(h * 3);
    for (let k = 0; k < band; k++) if (tag[(y + k) * W + x] === BODY) p.set(x, y + k, k === 0 ? ramp[1] : shade(ramp, 0.22, x, y + k));
    if (len > 0 && (x % 2 === 0 || hash2(x, 2, 9) < 0.35)) {
      for (let k = 1; k <= len; k++) {
        const bx = x - Math.floor(k * 0.45), by = y - k;
        p.set(bx, by, k === len ? ramp[2] : ramp[k > len - 2 ? 1 : 0]);
      }
    }
  }
  // a darker cape over the shoulders fading down the flank
  for (let y = 12; y < 34; y++)
    for (let x = 36; x < 56; x++) {
      if (tag[y * W + x] !== BODY) continue;
      const d = Math.hypot((x - 46) / 10, (y - 16) / 11);
      if (d < 0.55 || (d < 1 && hash2(x, y, 31) < (1 - d) * 1.6)) darken(x, y);
    }

  // ---- ear: pointed, swept back -----------------------------------------------------------------------------
  p.rows(50, 6, [
    ".....a",
    "....ab",
    "...abd",
    "..abcd",
    ".abccd",
    "abccd.",
    "abbcd.",
    ".abb..",
  ], { a: ramp[0], b: ramp[1], c: ramp[2], d: ramp[4] });
  p.set(54, 8, ramp[5]);

  // ---- face ---------------------------------------------------------------------------------------------------
  // brow ridge and the eye, small and deep set
  for (const [x, y] of [[57, 18], [58, 18], [59, 18], [60, 19]]) p.set(x, y, ramp[1]);
  eye(p, 58, 19, "#d8502e", "#ffe8c8");
  p.set(57, 20, ramp[1]); p.set(58, 21, ramp[2]);
  // wrinkles across the muzzle
  for (const [x, y] of [[64, 24], [64, 25], [66, 25], [66, 26], [68, 27]]) darken(x, y);
  // rim light along the forehead and muzzle top
  for (let x = 55; x < 72; x++) { const y = tops[x]; if (y >= 0) p.set(x, y, ramp[x < 60 ? 4 : 5]); }
  // mouth line
  for (let x = 60; x <= 72; x++) p.set(x, Math.round(lerp(34, 32.4, (x - 60) / 12)), ramp[0]);
  // nose disc, a flat oval facing forward
  p.rows(72, 26, [
    ".bc",
    "bcd",
    "bcd",
    "acc",
    "aab",
    "aab",
    ".a.",
  ], { a: NOSE[0], b: NOSE[1], c: NOSE[2], d: NOSE[3] });
  p.set(74, 29, INK); p.set(74, 30, INK);

  // tusks: out of the mouth corner, curving up and back alongside the snout
  const tusk = [[64, 35, 0], [65, 35, 1], [66, 35, 2], [66, 34, 1], [67, 34, 2], [67, 33, 3], [68, 33, 2],
    [68, 32, 3], [68, 31, 2], [69, 31, 3], [69, 30, 3], [69, 29, 2], [68, 28, 3]];
  for (const [x, y, c] of tusk) p.set(x, y, TUSK[c]);
  p.set(65, 36, TUSK[0]); p.set(66, 36, TUSK[0]);
  // far tusk peeking out ahead
  p.set(71, 32, TUSK[1]); p.set(71, 31, TUSK[2]);

  // cheek bristle tuft
  for (const [x, y] of [[57, 32], [56, 33], [58, 33], [55, 34], [57, 34]]) darken(x, y);

  p.outline(0, 0, W, H, INK);
  return p.flush();
}

/** Cloven hoof standing on row `y`, toe pointing right; `near` hooves are a little bigger and lit. */
function hoof(p, x, y, near) {
  const rows = near
    ? ["..dcb.", ".dccbb", "ccbbab", "bbbaaa"]
    : [".cb..", "cbba.", "bbaaa"];
  rows.forEach((r, j) => [...r].forEach((ch, i) => {
    if (ch === ".") return;
    p.set(x + i, y - rows.length + 1 + j, HOOF["abcd".indexOf(ch)]);
  }));
  // the cleft between the two toes and a dew claw behind
  if (near) { p.set(x + 4, y, HOOF[0]); p.set(x + 4, y - 1, HOOF[1]); p.set(x, y - 3, HOOF[1]); }
}

const lerp = (a, b, t) => a + (b - a) * t;

/** Straight, tapering muzzle between top(x) and bottom(x), lit from above. */
function muzzle(p, ramp, x0, x1, top, bot) {
  for (let x = x0; x <= x1; x++) {
    const yt = Math.round(top(x)), yb = Math.round(bot(x));
    for (let y = yt; y <= yb; y++) {
      if (x === x1 && (y === yt || y === yb)) continue;
      const t = (y - yt) / Math.max(1, yb - yt);
      const lit = 0.82 - t * 0.7 + (hash2(x >> 1, y, 13) - 0.5) * 0.08;
      p.set(x, y, shade(ramp, lit, x, y));
    }
  }
}

function sameHex(h, c) {
  const n = parseInt(h.slice(1), 16);
  return ((n >> 16) & 255) === c[0] && ((n >> 8) & 255) === c[1] && (n & 255) === c[2];
}
