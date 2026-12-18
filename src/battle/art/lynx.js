// LYNX: a big wild cat, side view facing right, crouched and coiled to pounce. Shoulders ride above the
// lowered head, the bobbed tail flicks behind, and the legs are jointed feline legs: heavy hind thighs over a
// backward hock and long metatarsals (the cat's "Z"), front legs with elbow and wrist, all ending in big
// snowshoe paws. Far-side legs are painted darker and partly hidden; near-side legs are lighter, in front,
// and carry a contour line against the body so every joint reads.

import { Pix, limb, shade, INK, hash2, clamp } from "./paint.js";

export const DEFAULT_RAMP = ["#2a1a14", "#4a3020", "#6e4a2c", "#946a3c", "#bc9054", "#dcb878"];

const W = 76, H = 54;
const TUFT = "#16100e";
const NOSE = "#7a3e34";
const IRIS = "#b8c83c", IRIS_L = "#eef08a";
const WHISKER = "#f4ecd8";

/** Paint into a fresh layer so the part can be composited with a contour line against what lies behind. */
function layer(fn) {
  const q = new Pix(W, H);
  fn(q);
  return q;
}

/**
 * Copy layer q onto p. Layer pixels that border something already painted in p (but not in q) become the
 * contour colour, separating a near limb from the body behind it. `sides` limits which edges get the line.
 */
function stamp(p, q, line, sides = "ltrb", minY = 0) {
  const dirs = [];
  if (sides.includes("l")) dirs.push([-1, 0]);
  if (sides.includes("r")) dirs.push([1, 0]);
  if (sides.includes("t")) dirs.push([0, -1]);
  if (sides.includes("b")) dirs.push([0, 1]);
  const out = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const c = q.get(x, y);
      if (!c) continue;
      let edge = false;
      if (line && y >= minY) for (const [dx, dy] of dirs) if (!q.get(x + dx, y + dy) && p.get(x + dx, y + dy)) edge = true;
      out.push([x, y, edge ? line : c]);
    }
  for (const [x, y, c] of out) p.set(x, y, c);
}

const inEll = ([cx, cy, rx, ry], x, y) => {
  const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
  return dx * dx + dy * dy <= 1;
};

/**
 * Fill a union of ellipses as ONE smooth form: each pixel is lit by where it sits between the top and bottom
 * of its column (a cylinder lit from above) and between the left and right of its row (light from the left),
 * so the ellipses melt together without seams. Returns the mask.
 */
function fill(q, parts, ramp, { seed = 1, fur = 0.1, light = 0, top = 0.42, side = 0.16 } = {}) {
  const m = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (parts.some((e) => inEll(e, x, y))) m[y * W + x] = 1;
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && m[y * W + x];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!at(x, y)) continue;
      let t = y, b = y, l = x, r = x;
      while (at(x, t - 1)) t--;
      while (at(x, b + 1)) b++;
      while (at(l - 1, y)) l--;
      while (at(r + 1, y)) r++;
      const v = b > t ? (y - t) / (b - t) : 0.5, u = r > l ? (x - l) / (r - l) : 0.5;
      let lit = 0.56 + light + (0.5 - v) * 2 * top + (0.5 - u) * 2 * side;
      lit -= Math.max(0, Math.abs(u - 0.5) - 0.35) * 0.8; // roll off at the ends of each row
      lit += (hash2(x, y >> 1, seed) - 0.5) * fur;
      q.set(x, y, shade(ramp, lit, x, y));
    }
  return m;
}

/** A big padded paw: a flattened oval, toe gaps on the front, pale fluffy top. */
function paw(q, cx, cy, rx, ramp, toes, light = 0) {
  fill(q, [[cx, cy, rx, 2.6], [cx + rx * 0.3, cy + 0.5, rx * 0.75, 2.2]], ramp, { seed: cx * 7, fur: 0.04, light: light + 0.06, top: 0.5 });
  const base = Math.round(cy + 1.6);
  for (let k = 0; k < toes; k++) {
    const x = Math.round(cx + rx * 0.2 + k * 2);
    q.set(x, base, ramp[0]);
    q.set(x, base - 1, ramp[1]);
  }
}

/** Small dark spots, each with a lighter fleck above it, on opaque pixels of q that pass `ok`. */
function spots(q, list, col, hi, ok = () => true) {
  for (const [x, y, big] of list) {
    if (!q.get(x, y) || !ok(x, y)) continue;
    q.set(x, y, col);
    if (big && q.get(x + 1, y)) q.set(x + 1, y, col);
    if (hi && q.get(x, y - 1) && hash2(x, y, 3) > 0.4) q.set(x, y - 1, hi);
  }
}

export function draw(ramp, spot = "#2a1a14") {
  const R = ramp;
  const n = R.length;
  const pale = R[n - 1], pale2 = R[n - 2];
  const p = new Pix(W, H);
  // far-side legs live in shadow: the dark end of the ramp
  const far = [R[0], R[0], R[1], R[1], R[2], R[3]];
  const near = R;

  // ---------------- far legs (behind everything) ----------------
  stamp(p, layer((q) => {
    // far hind: hip -> stifle (forward) -> hock (back, high) -> long metatarsal -> paw
    limb(q, 29, 27, 34, 36, 5.5, 3.4, far);
    limb(q, 34, 36, 25, 40.5, 3.2, 2.2, far);
    limb(q, 25, 40.5, 29, 49.5, 2.2, 2.2, far);
    paw(q, 31.5, 50, 4, far, 2, -0.05);
  }), null);
  stamp(p, layer((q) => {
    // far fore: shoulder -> elbow (back) -> forearm down -> wrist -> paw, planted under the chest
    limb(q, 45, 26, 40.5, 35.5, 4.6, 3, far);
    limb(q, 40.5, 35.5, 41, 46, 3, 2.3, far);
    limb(q, 41, 46, 42.5, 49.5, 2.3, 2.3, far);
    paw(q, 44.5, 50, 4.2, far, 2, -0.05);
  }), null);

  // ---------------- tail: short bob flicked out behind the rump, black tip ----------------
  stamp(p, layer((q) => {
    limb(q, 14, 22, 6.5, 18.5, 3, 2.5, R, { light: 0.1 });
    for (let y = 0; y < H; y++)
      for (let x = 0; x < 9; x++) if (q.get(x, y) && x + (y - 18) * 0.5 < 7.5) q.set(x, y, TUFT);
    for (const [x, y] of [[9, 22], [10, 22], [11, 23]]) if (q.get(x, y)) q.set(x, y, pale2);
  }), null);

  // ---------------- body ----------------
  const BODY = [
    [20.5, 25, 9.5, 8], // haunch / rump
    [32, 25.5, 9, 6], // waist: tucked up, the back dips a little
    [43.5, 25, 7.5, 7.8], // chest
    [46, 19.8, 5, 4.2], // raised shoulder blades, the highest point
    [52.5, 27, 5.5, 5.5], // neck sloping down to the lowered head
  ];
  const bellyLine = (x) => 28.5 + Math.sin(clamp((x - 13) / 40, 0, 1) * Math.PI) * 1.5;
  stamp(p, layer((q) => {
    fill(q, BODY, R, { seed: 11, fur: 0.14, light: 0.02 });
    // pale belly in shadow, with a ragged fringe of fur hanging below
    for (let y = 24; y < 36; y++)
      for (let x = 12; x < 58; x++) {
        if (!q.get(x, y) || y < bellyLine(x)) continue;
        const edge = !q.get(x, y + 1);
        q.set(x, y, edge ? R[2] : shade(R, 0.66 - (y - bellyLine(x)) * 0.05, x, y));
      }
    for (let x = 22; x < 52; x++) {
      let y = 40;
      while (y > 20 && !q.get(x, y)) y--;
      if (y > 20 && hash2(x, 3, 21) > 0.5) q.set(x, y + 1, (x & 1) ? R[2] : R[3]);
    }
    // rim light along the back
    for (let x = 10; x < 58; x++) {
      let y = 0;
      while (y < H && !q.get(x, y)) y++;
      if (y >= H) continue;
      q.set(x, y, x < 49 ? pale : pale2);
      if (x < 46 && hash2(x, 2, 31) > 0.5) q.set(x, y + 1, pale2);
    }
    // fur strands: short darker flicks sloping back
    for (let k = 0; k < 26; k++) {
      const x = 14 + Math.floor(hash2(k, 1, 41) * 40), y = 19 + Math.floor(hash2(k, 2, 41) * 8);
      if (!q.get(x, y) || !q.get(x - 1, y + 1) || y >= bellyLine(x) - 1) continue;
      q.set(x - 1, y + 1, R[2]);
    }
    // dappled spots on the flank and shoulder
    spots(q, [
      [34, 21, 1], [37, 23, 0], [31, 23, 0], [35, 26, 1], [39, 21, 0], [40, 25, 0], [28, 21, 0], [27, 18, 0],
      [42, 19, 1], [44, 22, 0], [32, 19, 0], [38, 27, 0], [36, 19, 0], [41, 28, 1], [29, 26, 0],
    ], spot, null, (x, y) => y < bellyLine(x) - 1);
  }), R[0], "b");

  // ---------------- near hind leg: big thigh, stifle, backward hock, long metatarsal, big paw ----------
  stamp(p, layer((q) => {
    // metatarsal (long, from the raised hock down-forward to the paw)
    limb(q, 14, 39.5, 19, 49, 2.6, 2.5, near, { light: 0.08 });
    paw(q, 21.5, 50, 5, near, 3, 0.08);
    // shin running back from the stifle to the hock
    limb(q, 28.5, 35.5, 14, 39.5, 3.8, 2.4, near, { light: 0.04 });
    // point of the hock sticks out behind
    q.set(11, 39, R[2]); q.set(11, 40, R[1]);
  }), R[0], "lrb");
  stamp(p, layer((q) => {
    // the muscular thigh, tapering down to the stifle
    fill(q, [[21.5, 27, 8, 7.5], [26, 31, 6, 5.5], [28.5, 34.5, 3.6, 2.6]], near, { seed: 61, fur: 0.12, light: 0.1 });
    spots(q, [[18, 25, 0], [21, 23, 1], [24, 27, 0], [19, 29, 0], [23, 31, 0], [27, 30, 0], [16, 27, 0]], spot, null);
  }), R[0], "rb", 26);

  // ---------------- near fore leg: shoulder, elbow, forearm, wrist, big paw, reaching forward --------
  stamp(p, layer((q) => {
    paw(q, 56, 50, 5.2, near, 3, 0.08);
    limb(q, 52, 45.5, 54, 49.5, 2.5, 2.6, near, { light: 0.08 }); // wrist / pastern
    limb(q, 45, 36, 52, 45.5, 3.4, 2.4, near, { light: 0.06 }); // forearm, elbow -> wrist
    // pale fur down the back of the forearm
    for (let t = 1; t < 8; t++) {
      const x = Math.round(44.6 + t * 0.88), y = Math.round(38.4 + t * 1.15);
      if (q.get(x, y)) q.set(x, y, shade(R, 0.62, x, y));
    }
    spots(q, [[48, 39, 0], [50, 42, 0]], spot, null);
  }), R[0], "lrb");
  stamp(p, layer((q) => {
    // upper arm / shoulder muscle sweeping down and back to the elbow
    fill(q, [[48.5, 27.5, 4.6, 6], [46, 33, 3.6, 3.4]], near, { seed: 81, fur: 0.1, light: 0.1 });
    q.set(42, 34, R[2]); q.set(42, 35, R[1]); // elbow point
    spots(q, [[47, 26, 0], [50, 29, 1], [46, 31, 0]], spot, null);
  }), R[1], "lb");

  // ---------------- head (lowered, facing right) ----------------
  const HEAD = [
    [60.5, 27, 6.8, 6.2], // skull, domed
    [66.5, 30, 4.4, 3.3], // short muzzle
    [64, 32.4, 4.2, 2.6], // chin / jaw
  ];
  const CHEEK = [66.5, 32.5, 6, 3.6]; // pale muzzle and chin
  stamp(p, layer((q) => {
    fill(q, HEAD, R, { seed: 91, fur: 0.08, light: 0.08, side: 0.1 });
    for (let y = 26; y < 37; y++)
      for (let x = 58; x < 73; x++)
        if (q.get(x, y) && inEll(CHEEK, x, y)) q.set(x, y, shade(R, 1.0 - (y - 30) * 0.06, x, y));
    // nose bridge catches the light; dark forehead lines
    for (const [x, y] of [[65, 26], [66, 26], [67, 27], [68, 27]]) q.set(x, y, pale);
    for (const [x, y] of [[58, 22], [59, 23], [61, 22], [61, 23]]) q.set(x, y, R[2]);
  }), R[0], "lb");

  // flared cheek ruff: a pale beard sweeping down and back from the jaw to two points, barred with black
  stamp(p, layer((q) => {
    const rows = [
      [29, 55, 57], [30, 54, 58], [31, 53, 59], [32, 53, 61], [33, 53, 62], [34, 53, 62], [35, 54, 61], [36, 54, 59], [37, 55, 57],
    ];
    for (const [y, a, b] of rows) for (let x = a; x <= b; x++) q.set(x, y, shade(R, 1.02 - (y - 29) * 0.04 - (b - x) * 0.025, x, y));
    // jagged tips pointing down and back
    for (const [x, y] of [[52, 34], [53, 36], [54, 37], [55, 38], [58, 37], [59, 37], [56, 39]]) q.set(x, y, shade(R, 0.7, x, y));
    // two dark bars curving down the ruff
    for (const [x, y] of [[57, 31], [58, 32], [58, 33], [55, 33], [56, 34], [56, 35]]) q.set(x, y, TUFT);
  }), R[0], "lb");

  // ears: tall pointed triangles, dark-rimmed and black-tipped, with long black tufts
  const ear = (q, bx, by, h, rm, lean) => {
    for (let j = 0; j < h; j++) {
      const w = Math.max(0, Math.round(((h - 1 - j) / (h - 1)) * 2.8));
      const ox = bx + Math.round(j * lean);
      for (let i = -w; i <= w; i++) {
        const x = ox + i, y = by - j;
        let c = shade(rm, 0.62 - j * 0.02 - (i + w) * 0.03, x, y);
        if (i === -w) c = rm[1]; // back rim
        else if (i === w && w > 0) c = rm[rm.length - 1]; // pale inner fur on the front edge
        if (j >= h - 2) c = TUFT;
        q.set(x, y, c);
      }
    }
    const tx = bx + Math.round((h - 1) * lean), ty = by - h + 1;
    for (let k = 1; k <= 5; k++) q.set(tx + (k > 3 ? 1 : 0), ty - k, TUFT);
  };
  stamp(p, layer((q) => ear(q, 63, 22, 6, far, 0.35)), null);
  stamp(p, layer((q) => ear(q, 57, 23, 8, R, 0.3)), R[0], "lrb");

  // face: almond eye with a pale rim, tear line, nose, mouth, whisker pads
  for (const [x, y] of [[61, 25], [62, 24], [63, 24], [64, 24], [65, 25]]) p.set(x, y, INK);
  p.set(62, 25, IRIS); p.set(63, 25, IRIS_L); p.set(64, 25, INK);
  p.set(61, 26, R[1]); p.set(62, 26, pale); p.set(63, 26, pale); p.set(64, 26, pale2);
  p.set(60, 27, R[1]); p.set(60, 28, R[1]); p.set(61, 29, R[1]); // dark tear line
  p.set(70, 27, NOSE); p.set(70, 28, NOSE); p.set(69, 27, R[2]);
  p.set(70, 29, R[0]); p.set(69, 30, R[0]); p.set(68, 31, R[0]); p.set(67, 31, R[1]); p.set(66, 31, R[1]);
  for (const [x, y] of [[67, 29], [68, 29]]) p.set(x, y, R[3]);

  p.outline(0, 0, W, H, INK);

  // whiskers after the outline so they stay fine
  for (const [x, y] of [[72, 29], [73, 29], [74, 28], [72, 31], [73, 32], [74, 32]]) if (!p.get(x, y)) p.set(x, y, WHISKER);
  return p.flush();
}
