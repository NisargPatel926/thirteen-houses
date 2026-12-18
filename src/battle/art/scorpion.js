// Giant scorpion: side view facing right, glossy segmented armour, tail arched over the back,
// pincers raised toward the hero and four pairs of jointed legs splayed so the body sits low.

import { Pix, INK, shade, clamp } from "./paint.js";

export const DEFAULT_RAMP = ["#1a0c0c", "#3a1614", "#5e221a", "#8a3420", "#b4502a", "#d8783a"];

const W = 88, H = 56;
const GROUND = H - 2; // leg tips stand on this row; the last row is left for the outline

// Light from the upper left, a little toward the viewer.
const LX = -0.55, LY = -0.68, LZ = 0.48;
// Half vector between the light and the viewer (0, 0, 1), for the specular glints.
const HN = Math.hypot(LX, LY, LZ + 1);
const HX = LX / HN, HY = LY / HN, HZ = (LZ + 1) / HN;

function hex(c) {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}
function mix(a, b, t) {
  const A = hex(a), B = hex(b);
  return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

/** A transparent scratch layer with the same set/get as Pix, stamped onto the sprite afterwards. */
class Layer {
  constructor() { this.d = new Array(W * H).fill(null); }
  set(x, y, c) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < W && y < H && c) this.d[y * W + x] = c; }
  get(x, y) { return x >= 0 && y >= 0 && x < W && y < H ? this.d[y * W + x] : null; }
}

/**
 * Copy a layer onto the sprite. Where the part lies over something already painted it gets a 1 px
 * dark seam on its edge, so overlapping legs, plates and claws stay readable instead of merging.
 */
function stamp(p, L, seam = INK) {
  if (seam) {
    const add = [];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (L.get(x, y) || !p.get(x, y)) continue;
        if (L.get(x + 1, y) || L.get(x - 1, y) || L.get(x, y + 1) || L.get(x, y - 1)) add.push([x, y]);
      }
    for (const [x, y] of add) p.set(x, y, seam);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = L.get(x, y); if (c) p.set(x, y, c); }
}

/** Light level and glint for a surface normal (nx, ny, nz), screen y pointing down. */
function lightOf(nx, ny, nz) {
  const n = Math.hypot(nx, ny, nz) || 1;
  nx /= n; ny /= n; nz /= n;
  const diff = Math.max(0, nx * LX + ny * LY + nz * LZ);
  const spec = Math.pow(Math.max(0, nx * HX + ny * HY + nz * HZ), 24);
  // a touch of warm bounce light from the ground on the underside
  const bounce = Math.max(0, ny) * 0.12;
  return { lit: 0.08 + diff * 0.95 + bounce, spec };
}

/**
 * A glossy armour shell: an ellipsoid with radii rx (along the angle) and ry, rotated by `ang`.
 * `bulge` flattens or rounds the profile; hard glints use `hi` (the palest shell tone).
 */
function shell(L, cx, cy, rx, ry, ang, ramp, hi, { light = 0, gloss = 1, cut = null } = {}) {
  const c = Math.cos(ang), s = Math.sin(ang), R = Math.max(rx, ry) + 1;
  for (let y = Math.floor(cy - R); y <= cy + R; y++)
    for (let x = Math.floor(cx - R); x <= cx + R; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const u = (dx * c + dy * s) / rx, v = (-dx * s + dy * c) / ry;
      const d = u * u + v * v;
      if (d > 1 || (cut && cut(x, y, u, v))) continue;
      const nz = Math.sqrt(1 - d) * 0.9;
      const nx = u * c - v * s, ny = u * s + v * c;
      const { lit, spec } = lightOf(nx, ny, nz);
      let col = shade(ramp, lit + light, x, y);
      if (spec * gloss > 0.55) col = hi;
      else if (spec * gloss > 0.3) col = ramp[5];
      L.set(x, y, col);
    }
}

/**
 * A thin tapered leg or claw segment from a to b (radius ra -> rb), rounded like a tube, with a hard
 * glint running along its lit upper edge.
 */
function tube(L, ax, ay, bx, by, ra, rb, ramp, hi, { light = 0, gloss = 1 } = {}) {
  const x0 = Math.floor(Math.min(ax - ra, bx - rb)) - 1, x1 = Math.ceil(Math.max(ax + ra, bx + rb)) + 1;
  const y0 = Math.floor(Math.min(ay - ra, by - rb)) - 1, y1 = Math.ceil(Math.max(ay + ra, by + rb)) + 1;
  const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1, len = Math.sqrt(L2);
  // the normal that points up-left (toward the light)
  let nx = -vy / len, ny = vx / len;
  if (nx * LX + ny * LY < 0) { nx = -nx; ny = -ny; }
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay;
      const t = clamp((px * vx + py * vy) / L2, 0, 1);
      const r = ra + (rb - ra) * t;
      const ex = px - vx * t, ey = py - vy * t;
      const dd = Math.hypot(ex, ey);
      if (dd > r) continue;
      const side = (ex * nx + ey * ny) / r; // +1 on the lit edge, -1 on the shadow edge
      const nz = Math.sqrt(Math.max(0, 1 - side * side));
      const { lit, spec } = lightOf(nx * side, ny * side, nz);
      let col = shade(ramp, lit + light, x, y);
      if (spec * gloss > 0.5 && r > 0.9) col = hi;
      else if (spec * gloss > 0.28) col = ramp[Math.min(5, ramp.length - 1)];
      L.set(x, y, col);
    }
  // never lose the end pixels of very thin segments
  if (rb < 0.8 && !L.get(Math.floor(bx), Math.floor(by))) L.set(bx, by, ramp[1]);
}

/**
 * One jointed walking leg: coxa at the body, femur rising up and out to a high knee, tibia dropping
 * to the ankle, then a thin tarsus to a pointed tip on the ground.
 */
function leg(p, base, knee, ankle, tip, ramp, hi, { light = 0, thick = 1 } = {}) {
  const L = new Layer();
  tube(L, base[0], base[1], knee[0], knee[1], 1.45 * thick, 1.2 * thick, ramp, hi, { light, gloss: 0.7 });
  tube(L, knee[0], knee[1], ankle[0], ankle[1], 1.15 * thick, 0.9 * thick, ramp, hi, { light: light - 0.04, gloss: 0.6 });
  tube(L, ankle[0], ankle[1], tip[0], tip[1], 0.85 * thick, 0.5, ramp, hi, { light: light - 0.08, gloss: 0.4 });
  // knobbly joints: a swollen glossy knee with a lit cap and a dark crease under it
  const kx = Math.floor(knee[0]), ky = Math.floor(knee[1]);
  shell(L, knee[0] + 0.5, knee[1] + 0.2, 1.7 * thick, 1.5 * thick, 0, ramp, hi, { light: light + 0.1, gloss: 0.8 });
  L.set(kx - 1, ky - 1, ramp[4]); L.set(kx, ky - 1, hi);
  if (L.get(kx + 1, ky + 1)) L.set(kx + 1, ky + 1, ramp[1]);
  const ax = Math.floor(ankle[0]), ay = Math.floor(ankle[1]);
  if (L.get(ax + 1, ay)) L.set(ax + 1, ay, ramp[1]);
  L.set(ax - 1, ay, ramp[3]);
  // a sharp claw tip right on the ground
  L.set(tip[0], tip[1], ramp[0]);
  stamp(p, L);
}

/** A pincer (pedipalp): femur and patella reaching forward and up, a swollen glossy hand, two fingers. */
function pincer(p, o, ramp, hi, { light = 0, scale = 1 } = {}) {
  const [sx, sy] = o.shoulder, [ex, ey] = o.elbow, [wx, wy] = o.wrist;
  // arm segments, each stamped separately so the joints read
  let L = new Layer();
  tube(L, sx, sy, ex, ey, 2.0 * scale, 1.7 * scale, ramp, hi, { light: light - 0.05 });
  stamp(p, L);
  L = new Layer();
  tube(L, ex, ey, wx, wy, 1.9 * scale, 2.2 * scale, ramp, hi, { light });
  stamp(p, L);
  // the hand (chela) and its two fingers
  const [hx, hy] = o.hand;
  const ang = o.angle;
  const c = Math.cos(ang), s = Math.sin(ang);
  const rx = 6.2 * scale, ry = 4.3 * scale;
  // fixed (upper) finger: thick at the hand, curving down to a hooked tip
  const fx = hx + c * rx * 0.55 + s * ry * 0.5, fy = hy + s * rx * 0.55 - c * ry * 0.5;
  const [ux, uy] = o.upper, [lx, ly] = o.lower;
  const umx = (fx + ux) / 2 + s * 1.6, umy = (fy + uy) / 2 - c * 1.6;
  // movable (lower) finger, slightly open
  const gx = hx + c * rx * 0.55 - s * ry * 0.55, gy = hy + s * rx * 0.55 + c * ry * 0.55;
  const lmx = (gx + lx) / 2 - s * 1.2, lmy = (gy + ly) / 2 + c * 1.2;
  L = new Layer();
  tube(L, gx, gy, lmx, lmy, 1.6 * scale, 1.15 * scale, ramp, hi, { light: light - 0.06 });
  tube(L, lmx, lmy, lx, ly, 1.15 * scale, 0.55, ramp, hi, { light: light - 0.06 });
  L.set(lx, ly, o.tipCol);
  stamp(p, L);
  L = new Layer();
  tube(L, fx, fy, umx, umy, 1.9 * scale, 1.4 * scale, ramp, hi, { light });
  tube(L, umx, umy, ux, uy, 1.4 * scale, 0.55, ramp, hi, { light });
  L.set(ux, uy, o.tipCol);
  // a few teeth along the cutting edge
  for (let i = 1; i <= 3; i++) {
    const t = i / 4.5, tx = umx + (ux - umx) * t, ty = umy + (uy - umy) * t;
    const bx = Math.floor(tx - s * 1.5 * scale), by = Math.floor(ty + c * 1.5 * scale);
    if (!L.get(bx, by)) L.set(bx, by, o.tipCol);
  }
  stamp(p, L);
  // the hand goes over the finger roots
  L = new Layer();
  shell(L, hx, hy, rx, ry, ang, ramp, hi, { light: light + 0.05 });
  stamp(p, L);
}

export function draw(ramp = DEFAULT_RAMP) {
  const p = new Pix(W, H);
  const hi = mix(ramp[5], "#fff2dc", 0.55); // hard specular glints on the shell
  const far = [ramp[0], ramp[0], ramp[1], ramp[1], ramp[2], ramp[3]]; // far-side legs and claw in shadow
  const farHi = ramp[3];
  const tipCol = mix(ramp[5], "#f4e6c0", 0.6);

  // ---- far-side legs: darker, behind the body, filling the gaps between the near ones ----
  const farLegs = [
    // base, knee, ankle, tip: splayed less than the near legs, so they fan out between them
    [[45, 42], [39, 38], [34, 45], [31, GROUND - 2]],
    [[50, 42], [47, 38], [44, 45], [43, GROUND - 2]],
    [[54, 42], [57, 38], [60, 45], [59, GROUND - 2]],
    [[58, 42], [64, 37], [69, 45], [72, GROUND - 2]],
  ];
  for (const [b, k, a, t] of farLegs) leg(p, b, k, a, t, far, farHi, { light: 0.02, thick: 0.8 });

  // ---- far pincer, raised high behind the near one ----
  pincer(p, {
    shoulder: [62, 35], elbow: [65, 28], wrist: [68, 23], hand: [72, 19.5], angle: -0.45,
    upper: [81, 11], lower: [82, 17], tipCol: ramp[3],
  }, far, farHi, { light: 0.02, scale: 0.82 });

  // ---- tail: five segments arching high over the back, then the venom gland and sting ----
  const pts = [[26, 35], [18, 30], [13, 22], [13, 13], [18, 6], [26, 3.5]];
  const thick = [5.0, 4.7, 4.4, 4.1, 3.8];
  for (let i = 0; i < 5; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const ang = Math.atan2(by - ay, bx - ax);
    const len = Math.hypot(bx - ax, by - ay);
    const L = new Layer();
    shell(L, (ax + bx) / 2, (ay + by) / 2, len / 2 + 1.6, thick[i], ang, ramp, hi, { light: 0.02 });
    stamp(p, L);
  }
  // venom gland (vesicle)
  {
    const L = new Layer();
    shell(L, 31, 6, 5.2, 4.0, 0.35, ramp, hi, { light: 0.06 });
    stamp(p, L);
    // sting (aculeus): hooked down and forward, pale at the point
    const S = new Layer();
    const sting = [mix(ramp[1], "#000000", 0.2), ramp[2], ramp[3], tipCol, mix(tipCol, "#ffffff", 0.5), "#ffffff"];
    tube(S, 35, 8, 38.5, 11.5, 1.9, 1.2, ramp, hi, { light: 0 });
    tube(S, 38.5, 11.5, 39.6, 15.5, 1.2, 0.7, sting, "#ffffff", { light: 0.1 });
    S.set(39, 16, tipCol); S.set(38, 17, "#f6f0d8");
    stamp(p, S);
    // a bead of venom hanging from the point
    p.set(38, 18, "#eaf6a8"); p.set(38, 19, "#c8e04a"); p.set(37, 19, "#9ab82c");
  }

  // ---- body: abdomen (seven overlapping tergite plates) and the head shield ----
  {
    const B = new Layer();
    const plates = 7, x0 = 24, x1 = 57;
    const cx = 41, cy = 39, rx = 18.5, ry = 7;
    for (let y = 28; y < 48; y++)
      for (let x = 20; x < 64; x++) {
        const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry;
        // the abdomen narrows toward the tail
        const taper = 1 - clamp((cx - (x + 0.5)) / rx, 0, 1) * 0.28;
        const vv = v / taper;
        const d = u * u + vv * vv;
        if (d > 1) continue;
        // plate index and position within it (0 = rear edge, 1 = front edge)
        const f = clamp((x + 0.5 - x0) / (x1 - x0), 0, 0.999) * plates;
        const k = Math.floor(f), t = f - k;
        // each plate bulges on its own, leaning forward, on top of the body's roundness
        const nz = Math.sqrt(Math.max(0, 1 - d)) * 0.9;
        const bulge = (t - 0.55) * 0.9;
        const { lit, spec } = lightOf(u * 0.6 + bulge * 0.6, vv, nz);
        let col = shade(ramp, lit + 0.02, x, y);
        if (spec > 0.5 && t > 0.25 && t < 0.85) col = hi;
        else if (spec > 0.26 && t > 0.15) col = ramp[5];
        // seam: the rear edge of each plate laps over the next one, casting a dark line
        if (t < 1 / ((x1 - x0) / plates) && k > 0) col = v < -0.55 ? ramp[1] : ramp[0];
        else if (t < 2 / ((x1 - x0) / plates) && k > 0 && v < 0.4) col = shade(ramp, lit + 0.3, x, y);
        // the soft pleated side membrane low on the flank
        if (vv > 0.45 && vv < 0.62) col = shade(ramp, lit - 0.25, x, y);
        B.set(x, y, col);
      }
    stamp(p, B);

    // head shield (prosoma), a domed plate in front, slightly overlapping the abdomen
    const Hh = new Layer();
    shell(Hh, 61.5, 38.5, 7.2, 6.2, -0.12, ramp, hi, { light: 0.05 });
    stamp(p, Hh);
    // a crease marking the eye mound
    p.set(60, 33, ramp[1]); p.set(61, 33, ramp[1]);
    // eyes: a central pair on the mound and a cluster at the front corner
    p.set(61, 32, "#ff5a3a"); p.set(62, 32, "#ffd08a"); p.set(63, 32, INK);
    p.set(67, 35, "#ff5a3a"); p.set(68, 36, "#ff5a3a"); p.set(67, 36, INK); p.set(68, 35, "#ffd08a");
    // little mouthparts (chelicerae) under the front edge
    p.set(68, 41, ramp[3]); p.set(69, 41, ramp[2]); p.set(69, 42, ramp[1]);
  }

  // ---- near-side legs: lighter, in front of the body, splayed out to the ground ----
  const nearLegs = [
    [[43, 45], [35, 40], [27, 46], [20, GROUND]],
    [[48, 46], [43, 41], [37, 47], [32, GROUND]],
    [[56, 46], [61, 41], [67, 47], [71, GROUND]],
    [[61, 45], [68, 40], [76, 46], [82, GROUND]],
  ];
  for (const [b, k, a, t] of nearLegs) leg(p, b, k, a, t, ramp, hi, { light: 0.04 });

  // ---- near pincer, held forward and raised toward the hero ----
  pincer(p, {
    shoulder: [66, 40], elbow: [70, 33], wrist: [73, 31], hand: [77, 28.5], angle: -0.3,
    upper: [86, 20], lower: [85, 29], tipCol,
  }, ramp, hi, { light: 0.04, scale: 1 });

  p.outline(0, 0, W, H, INK);
  return p.flush();
}
