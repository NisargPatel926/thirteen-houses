// BEAR: the boss of the wilds. A heavy grizzly on all fours, side view facing right, head low and jaws
// open in a roar. Built back to front: far legs (dark, half hidden), barrel body with shoulder hump, hanging
// belly fur, near legs (jointed: shoulder, elbow, wrist, broad paw / thigh, knee, heel, flat foot), head.

import { Pix, blob, limb, eye, shade, INK, hash2, clamp } from "./paint.js";

export const DEFAULT_RAMP = ["#120c0c", "#24181a", "#3a2622", "#56382c", "#744c38", "#946648"];

const W = 100, H = 78;
const GROUND = 75; // bottom row of the planted feet
const CLAW = ["#8a8072", "#c8bca6", "#efe6d2"];
const MOUTH = ["#2a0c10", "#5a1a1e", "#8a3a3a"];
const TOOTH = ["#c8bca6", "#f4eee0"];

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Index of the ramp colour at (x, y), or -1 when empty / not a ramp colour. */
function level(p, R, x, y) {
  const c = p.get(x, y);
  if (!c) return -1;
  for (let i = 0; i < R.length; i++) if (R[i][0] === c[0] && R[i][1] === c[1] && R[i][2] === c[2]) return i;
  return -1;
}

/** Rotated shaded ellipses [cx, cy, rx, ry, angle]; like blob() but the parts can tilt. */
function rblob(p, parts, ramp, { seed = 1, fur = 0.12, light = 0, flatBottom = 1e9 } = {}) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [cx, cy, rx, ry] of parts) {
    const r = Math.max(rx, ry);
    x0 = Math.min(x0, cx - r); x1 = Math.max(x1, cx + r);
    y0 = Math.min(y0, cy - r); y1 = Math.max(y1, cy + r);
  }
  for (let y = Math.floor(y0); y <= y1 && y <= flatBottom; y++)
    for (let x = Math.floor(x0); x <= x1; x++) {
      let best = null;
      for (const [cx, cy, rx, ry, a = 0] of parts) {
        const ux = x + 0.5 - cx, uy = y + 0.5 - cy;
        const c = Math.cos(a), s = Math.sin(a);
        const lx = (ux * c + uy * s) / rx, ly = (-ux * s + uy * c) / ry;
        const d = lx * lx + ly * ly;
        if (d <= 1 && (!best || d < best.d)) best = { d, dx: ux / Math.max(rx, ry), dy: uy / Math.max(rx, ry) };
      }
      if (!best) continue;
      let lit = 0.55 + light - best.dy * 0.5 - best.dx * 0.18 - best.d * 0.2;
      lit += (hash2(x, y >> 1, seed) - 0.5) * fur;
      p.set(x, y, shade(ramp, lit, x, y));
    }
}

/**
 * Ragged fur hanging from the bottom edge of whatever is painted in columns x0..x1 (edge rows y0..y1):
 * pointed tufts that taper as they hang and sweep a little backward (left).
 */
function hangingFur(p, ramp, x0, x1, y0, y1, seed, len = 3) {
  const R = ramp.map(hex);
  const bottom = new Map();
  for (let x = x0; x <= x1; x++)
    for (let y = y1; y >= y0; y--)
      if (p.get(x, y) && !p.get(x, y + 1) && level(p, R, x, y) >= 0) { bottom.set(x, y); break; }
  const add = [];
  for (let x = x0 + 1; x <= x1; x += 2 + Math.floor(hash2(x, 1, seed) * 2)) {
    const y = bottom.get(x);
    if (y === undefined) continue;
    const k = level(p, R, x, y);
    const L = 1 + Math.floor(hash2(x, 7, seed) * len);
    for (let j = 1; j <= L; j++) {
      const w = j <= L / 2 ? 1 : 0;
      const c = x - Math.floor(j / 2);
      for (let i = -w; i <= w; i++) add.push([c + i, y + j, Math.max(0, k - 1 - (j > L / 2 ? 1 : 0) + (i > 0 && j === 1 ? 1 : 0))]);
    }
  }
  for (const [x, y, k] of add) if (!p.get(x, y) && y < H - 1) p.set(x, y, ramp[k]);
}

/** Fur strands inside the painted area of a box: short down-and-back strokes a shade darker / lighter. */
function strands(p, ramp, x0, y0, x1, y1, seed, density = 0.07) {
  const R = ramp.map(hex);
  const marks = [];
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const h = hash2(x, y, seed);
      if (h > density) continue;
      const k = level(p, R, x, y);
      if (k < 1) continue;
      const dark = h < density * 0.7;
      for (let j = 0; j < 3; j++) {
        const sx = x - (j >> 1), sy = y + j;
        const kk = level(p, R, sx, sy);
        if (kk < 0) break;
        marks.push([sx, sy, dark ? Math.max(0, kk - 1) : Math.min(ramp.length - 1, kk + 1)]);
        if (!dark) break; // highlights are single flecks
      }
    }
  for (const [x, y, k] of marks) p.set(x, y, ramp[k]);
}

/** Jagged tufts on the top edge (pointing up and back), for the hump and back. */
function topTufts(p, ramp, x0, x1, seed) {
  const R = ramp.map(hex);
  for (let x = x0; x <= x1; x++) {
    let y = 0;
    while (y < H && !p.get(x, y)) y++;
    if (y >= H) continue;
    const k = level(p, R, x, y);
    if (k < 0) continue;
    const h = hash2(x, 3, seed);
    if (h < 0.28) { p.set(x, y - 1, ramp[k]); if (h < 0.1) p.set(x - 1, y - 2, ramp[Math.max(0, k - 1)]); }
  }
}

/** A broad plantigrade paw / foot: flat-bottomed pad with toes and pale curved claws at the front. */
function paw(p, ramp, x, y, len, ht, { light = 0, claws = true, seed = 1, tilt = 0 } = {}) {
  // x,y = heel-bottom corner; paw extends right by len, up by ht
  rblob(p, [[x + len * 0.5, y - ht * 0.5 + 0.5, len * 0.55, ht * 0.62, tilt], [x + len * 0.75, y - ht * 0.4, len * 0.35, ht * 0.55, tilt]],
    ramp, { seed, fur: 0.1, light, flatBottom: y });
  // toe separations
  const tx = x + len;
  for (let t = 0; t < 3; t++) p.set(tx - 2 - t * 3, y - 1 - Math.round(t * tilt * 3), ramp[0]);
  if (!claws) return;
  const C = light < -0.1 ? [CLAW[0], CLAW[0], CLAW[1]] : CLAW;
  // three visible claws curving down-forward off the toes
  for (let t = 0; t < 3; t++) {
    const cx = tx - 1 - t * 3 + 1, cy = y - 2 - Math.round(t * tilt * 3) + (t === 0 ? 0 : 0);
    p.set(cx, cy - 1, C[2]); p.set(cx + 1, cy, C[1]); p.set(cx + 2, cy + 1, C[0]);
    if (t === 0) p.set(cx + 1, cy - 1, C[2]);
  }
}

/** A fresh transparent layer the size of the sprite (paint a part on it, then stamp it). */
const layer = () => new Pix(W, H);

/**
 * Copy layer q onto p. Where q's edge meets something already painted on p below row rimY, darken
 * that pixel of p to `rim`: a contour that separates a near limb from the body behind it.
 */
function stamp(p, q, rim = null, rimY = 0, soft = null) {
  const edge = [];
  if (soft) {
    // above rimY: a softer, dithered one-step darkening (a shadow fold rather than a hard line)
    const R = soft.ramp.map(hex);
    for (let y = soft.y; y < rimY; y++)
      for (let x = 0; x < W; x++) {
        if (q.get(x, y) || !p.get(x, y) || (x + y) & 1) continue;
        if (q.get(x + 1, y) || q.get(x - 1, y) || q.get(x, y - 1)) {
          const k = level(p, R, x, y);
          if (k > 0) edge.push([x, y, soft.ramp[k - 1]]);
          if (k > 1 && !q.get(x - 1, y)) edge.push([x - 1, y, soft.ramp[k - 1]]);
        }
      }
  }
  if (rim)
    for (let y = rimY; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (q.get(x, y) || !p.get(x, y)) continue;
        if (q.get(x + 1, y) || q.get(x - 1, y) || q.get(x, y - 1)) edge.push([x, y]);
      }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const c = q.get(x, y);
      if (c) p.set(x, y, c);
    }
  for (const [x, y, c] of edge) p.set(x, y, c || rim);
}

/**
 * Shade a union of (optionally tilted) ellipses [cx, cy, rx, ry, angle] as ONE mass: the surface normal
 * comes mostly from where the pixel sits in its column and row of the whole silhouette (so the parts
 * read as one rounded body), plus a little from its own ellipse (muscle bumps).
 */
function volume(p, parts, ramp, { seed = 1, fur = 0.16, light = 0, local = 0.3, flatBottom = 1e9 } = {}) {
  const inside = (x, y) => {
    if (y > flatBottom) return null;
    let best = null;
    for (const [cx, cy, rx, ry, a = 0] of parts) {
      const ux = x + 0.5 - cx, uy = y + 0.5 - cy;
      const c = Math.cos(a), s = Math.sin(a);
      const lx = (ux * c + uy * s) / rx, ly = (-ux * s + uy * c) / ry;
      const d = lx * lx + ly * ly;
      if (d <= 1 && (!best || d < best.d)) best = { d, dx: ux / rx, dy: uy / ry };
    }
    return best;
  };
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [cx, cy, rx, ry] of parts) {
    const r = Math.max(rx, ry);
    x0 = Math.min(x0, Math.floor(cx - r)); x1 = Math.max(x1, Math.ceil(cx + r));
    y0 = Math.min(y0, Math.floor(cy - r)); y1 = Math.max(y1, Math.ceil(cy + r));
  }
  const m = new Map();
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const b = inside(x, y); if (b) m.set(y * 1000 + x, b); }
  const has = (x, y) => m.has(y * 1000 + x);
  for (const [key, b] of m) {
    const y = Math.floor(key / 1000), x = key - y * 1000;
    let t = y, bt = y, l = x, r = x;
    while (has(x, t - 1)) t--;
    while (has(x, bt + 1)) bt++;
    while (has(l - 1, y)) l--;
    while (has(r + 1, y)) r++;
    const ny = bt > t ? ((y - t) / (bt - t)) * 2 - 1 : 0;
    const nx = r > l ? ((x - l) / (r - l)) * 2 - 1 : 0;
    const gy = ny * (1 - local) + b.dy * local, gx = nx * (1 - local) + b.dx * local;
    let lit = 0.6 + light - gy * 0.5 - gx * 0.16 - (gx * gx + gy * gy) * 0.12;
    lit += (hash2(x, y >> 1, seed) - 0.5) * fur;
    p.set(x, y, shade(ramp, lit, x, y));
  }
}

export function draw(ramp = DEFAULT_RAMP) {
  const p = new Pix(W, H);
  const R = ramp.map(hex);
  const deep = ramp.slice(0, 5);
  const far = { light: -0.4 };

  // ---- far-side legs (darker, behind the body, offset so they peek out between the near legs) ----
  limb(p, 36, 44, 40, 59, 9, 6.5, ramp, far);          // far thigh -> knee
  limb(p, 40, 59, 36, 70, 6.5, 4.5, ramp, far);        // shin back to the heel
  paw(p, deep, 32, GROUND, 14, 5, { light: -0.3, seed: 21 });
  limb(p, 57, 44, 54, 59, 9, 6.5, ramp, far);          // far upper arm -> elbow
  limb(p, 54, 59, 55, 70, 6.5, 5, ramp, far);          // forearm, planted back under the chest
  paw(p, deep, 51, GROUND, 14, 5, { light: -0.3, seed: 22 });

  // ---- body: barrel, rump, grizzly shoulder hump ----
  volume(p, [
    [42, 37, 26, 14],        // barrel
    [18, 32, 13, 14],        // rump
    [34, 28, 17, 11, -0.12], // back, rising toward the shoulders
    [44, 21, 13, 7, -0.3],   // slope up to the hump
    [53, 23, 13, 13],        // hump
    [52, 15, 9, 6, -0.15],   // hump peak
    [63, 36, 12, 13],        // chest
    [63, 27, 7, 7],          // withers, easing the hump down into the neck
    [42, 45, 22, 8],         // belly
  ], ramp, { seed: 11, fur: 0.15, local: 0.25, light: 0.05 });
  blob(p, [[6, 26, 3, 2.5]], ramp, { seed: 12, fur: 0.1, light: 0.05 }); // short tail
  // belly shadow: darker dithered band underneath
  for (let y = 42; y < 56; y++)
    for (let x = 12; x < 72; x++) {
      const k = level(p, R, x, y);
      if (k > 0 && hash2(x, y, 5) < (y - 41) / 9) p.set(x, y, ramp[Math.max(0, k - 1)]);
    }
  strands(p, ramp, 4, 6, 76, 56, 13, 0.045);
  hangingFur(p, ramp, 18, 72, 40, 56, 14, 4);
  topTufts(p, ramp, 8, 66, 15);
  // rim light along the hump and back
  for (let x = 14; x <= 64; x++) {
    let y = 0;
    while (y < H && !p.get(x, y)) y++;
    if (y >= H) continue;
    const s = x < 36 ? 0.3 : 0.9;
    if (hash2(x, 9, 16) < s) p.set(x, y, ramp[5]);
    if (x > 38 && x < 63) {
      p.set(x, y + 1, ramp[hash2(x, 10, 16) < 0.6 ? 5 : 4]);
      if ((x + y) & 1) p.set(x, y + 2, ramp[4]);
    }
  }

  // ---- near hind leg: heavy thigh, knee, shin back to the heel, flat foot ----
  const hind = layer();
  volume(hind, [[22, 42, 13, 15], [27, 53, 8, 7]], ramp, { seed: 31, fur: 0.2, light: 0.1, local: 0.35 });
  limb(hind, 27, 56, 21, 68, 7.5, 5.5, ramp, { light: 0.14 });   // shin, angled back
  limb(hind, 21, 68, 18, 72, 5.5, 4.5, ramp, { light: 0.1 });    // heel
  paw(hind, ramp, 13, GROUND, 17, 6, { seed: 32, light: 0.08 });
  // knee: crease where the thigh muscle meets the shin, a lit kneecap, the hock jutting back at the heel
  for (const [x, y] of [[33, 54], [32, 55], [31, 56], [30, 57], [29, 58]]) hind.set(x, y, ramp[1]);
  for (const [x, y] of [[33, 56], [32, 57], [33, 57]]) hind.set(x, y, ramp[3]);
  blob(hind, [[16.5, 68, 2.5, 3]], ramp, { seed: 35, light: 0.05 });
  hangingFur(hind, ramp, 12, 36, 50, 66, 33, 3);
  strands(hind, ramp, 9, 28, 36, 74, 34, 0.04);
  stamp(p, hind, ramp[0], 44, { ramp, y: 30 });

  // ---- near front leg: shoulder mass, elbow, bent wrist, broad paw stepping forward (a little raised) ----
  const fore = layer();
  volume(fore, [[66, 40, 11, 14], [64, 52, 9, 7]], ramp, { seed: 41, fur: 0.2, light: 0.08, local: 0.35 });
  limb(fore, 63, 53, 66, 64, 8, 6.5, ramp, { light: 0.15 });     // forearm
  limb(fore, 66, 64, 71, 69, 6.5, 5.5, ramp, { light: 0.15 });   // wrist bending forward
  paw(fore, ramp, 67, GROUND - 2, 17, 6, { seed: 42, light: 0.08 });
  blob(fore, [[57.5, 56, 3, 3]], ramp, { seed: 43, light: -0.12 }); // elbow point
  hangingFur(fore, ramp, 53, 64, 52, 66, 44, 4);
  strands(fore, ramp, 54, 28, 84, 72, 45, 0.05);
  stamp(p, fore, ramp[0], 46, { ramp, y: 26 });

  // ---- head: low and thrust forward, jaws open in a roar ----
  // neck ruff blends straight into the shoulder (no contour), shaggy underneath
  volume(p, [[73, 41, 9, 10], [70, 36, 7, 8]], ramp, { seed: 51, fur: 0.25, local: 0.5 });
  hangingFur(p, ramp, 66, 80, 44, 54, 56, 3);
  const head = layer();
  // mouth interior (a dark wedge, painted first so the jaws cover its edges)
  for (let y = 43; y <= 58; y++)
    for (let x = 80; x <= 97; x++) {
      const t = (x - 80) / 17;
      if (y >= 45.5 + t * 0.5 && y <= 47 + t * 10) head.set(x, y, MOUTH[y > 48 + t * 6 || x < 83 ? 0 : 1]);
    }
  // lower jaw, dropped open
  rblob(head, [[87, 55, 9.5, 3.2, 0.5], [80, 51, 5, 4.5, 0.3]], ramp, { seed: 52, fur: 0.1, light: -0.1 });
  for (const [x, y] of [[85, 52], [86, 52], [87, 53], [88, 53], [86, 51]]) head.set(x, y, MOUTH[2]); // tongue
  // skull, cheek and long snout (dished between brow and muzzle)
  volume(head, [
    [79, 38, 9.5, 9],        // cranium
    [83, 41, 7, 6.5, 0.15],  // cheek
    [91, 43.5, 8, 4.3, 0.16],// snout
  ], ramp, { seed: 53, fur: 0.12, local: 0.4 });
  for (const [x, y] of [[87, 37], [88, 38], [87, 38]]) head.set(x, y, ramp[2]); // dish
  for (let x = 89; x <= 95; x++) head.set(x, Math.round(40 + (x - 89) * 0.35), ramp[4]); // muzzle ridge
  // nose
  for (const [x, y] of [[96, 41], [97, 41], [97, 42], [98, 42], [96, 42], [97, 43], [98, 43], [97, 44]]) head.set(x, y, INK);
  head.set(96, 41, "#5a4a4a");
  // teeth: upper fang and incisors, lower fang
  for (const [x, y, k] of [[95, 46, 1], [95, 47, 1], [95, 48, 0], [92, 46, 1], [93, 46, 0], [90, 46, 0],
    [94, 54, 1], [94, 53, 1], [93, 53, 0], [91, 52, 0]]) head.set(x, y, TOOTH[k]);
  // ears: small and round, the far one darker
  blob(head, [[80.5, 29.5, 2.8, 2.6]], ramp, { seed: 54, light: -0.35 });
  blob(head, [[75, 28.5, 3.2, 3]], ramp, { seed: 55, light: 0.2 });
  head.set(75, 28, ramp[1]); head.set(76, 29, ramp[1]); head.set(75, 29, ramp[2]);
  for (const [x, y] of [[83, 35], [84, 35], [85, 36]]) head.set(x, y, ramp[1]); // brow
  eye(head, 84, 37, "#e8a040", "#fff0c8");
  stamp(p, head, ramp[0], 45);

  p.outline(0, 0, W, H, INK);
  return p.flush();
}
