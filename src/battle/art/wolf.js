// Wolf battle sprite: side view facing right, hunting stance (head low, deep chest, tucked waist),
// long digitigrade legs with clear wrist and hock joints, near legs light and far legs dark.

import { Pix, limb, shade, INK, hash2, clamp } from "./paint.js";

export const DEFAULT_RAMP = ["#16141e", "#2a2832", "#44404a", "#625c62", "#86807e", "#b0a89e"];

const W = 84, H = 58;
const GROUND = 56; // bottom row of the paws (the outline goes on row 57)

const EYE = "#f6c445", EYE_HI = "#fff2b0", NOSE = "#0c0a10";
const TOOTH = "#f2ead6", TOOTH_SH = "#bcb29c", GUM = "#5a1c22";

const inEll = (x, y, [cx, cy, rx, ry]) => {
  const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
  return dx * dx + dy * dy <= 1;
};

function inPoly(x, y, pts) {
  const px = x + 0.5, py = y + 0.5;
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const inShape = (x, y, s) => (typeof s[0] === "number" ? inEll(x, y, s) : inPoly(x, y, s));

// tags: which layer owns a pixel (used for contour lines between near and far parts)
const FAR = 0, TAIL = 1, BODY = 2, NEAR = 3, HEAD = 4, RUFF = 5;

export function draw(ramp) {
  const p = new Pix(W, H);
  const tag = new Int8Array(W * H).fill(-1);
  const put = (x, y, col, t) => {
    if (x < 0 || y < 0 || x >= W || y >= H || !col) return;
    p.set(x, y, col);
    tag[y * W + x] = t;
  };
  const tagAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : tag[y * W + x]);
  const R = (i) => ramp[clamp(i, 0, ramp.length - 1)];
  const farPal = [R(0), R(0), R(1), R(1), R(2), R(3)];
  const nearPal = [R(1), R(2), R(3), R(4), R(4), R(5)];
  // soft fur grain: cells stretched along the fur flow (back and down)
  const grain = (x, y, s) => hash2(Math.floor((x + (y >> 1)) / 3), y, s) - 0.5;

  /** Shaded mass: mask from ellipses/polygons, each pixel lit by its position in its column/row run. */
  function mass(t, shapes, toneFn) {
    const m = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        if (shapes.some((s) => inShape(x, y, s))) m[y * W + x] = 1;
    const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && m[y * W + x] === 1;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (!at(x, y)) continue;
        let top = y, bot = y, lf = x, rt = x;
        while (at(x, top - 1)) top--;
        while (at(x, bot + 1)) bot++;
        while (at(lf - 1, y)) lf--;
        while (at(rt + 1, y)) rt++;
        const u = bot > top ? (y - top) / (bot - top) : 0.5;
        const v = rt > lf ? (x - lf) / (rt - lf) : 0.5;
        const lit = toneFn({ x, y, u, v, top, bot, lf, rt, dTop: y - top, dBot: bot - y });
        if (lit === null) continue;
        put(x, y, typeof lit === "string" ? lit : shade(ramp, lit, x, y), t);
      }
    return at;
  }

  const leg = (segs, pal, t, light = 0) => {
    const tgt = { set: (x, y, c) => put(x, y, c, t) };
    for (const [ax, ay, bx, by, ra, rb] of segs) limb(tgt, ax, ay, bx, by, ra, rb, pal, { light });
  };
  // compact paw, toes forward (right), sitting on GROUND; x = heel column
  const paw = (x, pal, t) => {
    const rows = ["0110.", "12221", "22221"];
    rows.forEach((r, j) =>
      [...r].forEach((ch, i) => {
        if (ch === ".") return;
        const lit = [0.72, 0.5, 0.3][+ch];
        put(x + i, GROUND - 2 + j, shade(pal, lit, x + i, GROUND - 2 + j), t);
      }));
    put(x + 2, GROUND, pal[0], t); // toe split
    put(x + 4, GROUND - 1, pal[2], t);
  };

  // ---------------- far-side legs (dark, behind the body) ----------------
  // far hind: stepping forward under the belly
  leg([[31, 27, 32, 36, 4.5, 3], [32, 36, 27, 45, 2.6, 1.5], [27, 45, 28.5, 53.5, 1.5, 1.2]], farPal, FAR);
  paw(27, farPal, FAR);
  // far front: reaching forward
  leg([[52, 27, 53, 36, 3.6, 2.4], [53, 36, 57, 46, 2.1, 1.6], [57, 46, 60, 53, 1.5, 1.2]], farPal, FAR);
  paw(59, farPal, FAR);

  // ---------------- tail: held low, bushy, darker tip ----------------
  const tailPts = [[17, 21, 2.6], [13, 23.5, 3.4], [10, 28, 4.1], [8.6, 33, 4.1], [8.8, 38, 3.2], [10, 42.5, 1.4]];
  const tailShapes = [];
  for (let i = 0; i < tailPts.length - 1; i++) {
    const [ax, ay, ar] = tailPts[i], [bx, by, br] = tailPts[i + 1];
    for (let k = 0; k < 4; k++) {
      const f = k / 4, r = ar + (br - ar) * f;
      tailShapes.push([ax + (bx - ax) * f, ay + (by - ay) * f, r, r]);
    }
  }
  tailShapes.push([10, 42.5, 1.4, 1.4]);
  mass(TAIL, tailShapes, ({ x, y, v, dTop }) => {
    let lit = 0.5 + (0.5 - v) * 0.5;
    if (y < 27 && dTop === 0) lit += 0.3;
    if (y > 38) lit -= 0.3; // dark tip
    else if (v > 0.55 && y > 27) lit += 0.12; // paler underside
    return lit + grain(x, y, 5) * 0.3;
  });

  // ---------------- torso ----------------
  const bodyAt = mass(BODY, [
    [24, 24, 9.5, 8], // hip / rump
    [34, 24, 7.5, 6], // waist, tucked up
    [45.5, 24.5, 9.5, 9.5], // deep chest
    [44, 18.5, 9, 4.6], // shoulders / withers
    [50.5, 29, 5.5, 5.5], // brisket
    [55, 22, 6.5, 7.5], // neck base
  ], ({ x, y, u, v, dTop, dBot }) => {
    let lit = 0.62 - u * 0.35 - (v - 0.5) * 0.1;
    // dark saddle over the back, ragged lower edge
    const sad = clamp(1 - Math.abs(x - 35) / 22, 0, 1);
    const sadEdge = 0.42 * Math.min(1, sad * 1.6) + grain(x, 0, 9) * 0.12;
    if (u < sadEdge) lit = 0.24 + u * 0.3;
    if (dTop === 0) lit += 0.42; // rim light along the back
    else if (dTop === 1) lit += 0.16;
    // belly: shadow band, then a pale fringe
    if (dBot <= 1) lit = 0.84;
    else if (dBot <= 3) lit = Math.min(lit, 0.3);
    // pale throat / chest blaze
    const blaze = x + (y - 24) * 0.6 - 51;
    if (blaze > 0 && u > 0.3) lit = Math.max(lit, 0.58 + blaze * 0.035 - (u > 0.85 ? 0.2 : 0));
    return lit + grain(x, y, 2) * 0.16;
  });

  // near hind thigh: big rounded muscle, lit on its front/top
  const thigh = [[23.5, 28.5, 6.8, 8.2], [28, 34, 3.6, 3.6]];
  mass(NEAR, thigh, ({ x, y, u, v }) => {
    let lit = 0.74 - u * 0.35 + (v - 0.5) * 0.18;
    if (v < 0.25 && u > 0.3) lit -= 0.25; // back of the thigh in shadow
    return lit + grain(x, y, 3) * 0.2;
  });

  // shadow line behind / under the thigh
  for (let y = 27; y < H; y++)
    for (let x = 0; x < W; x++) {
      const t = tagAt(x, y);
      if ((t === BODY || t === TAIL) && (tagAt(x + 1, y) === NEAR || tagAt(x, y - 1) === NEAR)) put(x, y, R(1), t);
    }

  // ---------------- near-side legs ----------------
  // near hind: stifle forward, gaskin back to a sharp hock, long metatarsal
  leg([[28, 34, 28.5, 37, 3.6, 3.2], [28.5, 37, 21, 45.5, 3.3, 1.6], [20.5, 45.5, 22, 53.5, 1.7, 1.3]], nearPal, NEAR);
  put(19, 45, R(2), NEAR); put(19, 46, R(1), NEAR); // hock point
  paw(20, nearPal, NEAR);
  // near front: elbow behind the chest, straight forearm, wrist bend, pastern angled forward
  leg([[45.8, 35.4, 45.8, 35.4, 1.9, 1.9]], nearPal, NEAR, 0.1); // elbow point
  leg([[48.6, 31, 46.5, 36, 3.6, 3], [46.5, 36, 47, 47.5, 2.8, 1.6], [47, 47.5, 47, 47.5, 2, 2], [47, 47.5, 50, 53.5, 1.6, 1.3]], nearPal, NEAR);
  put(46, 48, R(2), NEAR); // carpal pad
  paw(48, nearPal, NEAR);

  // contour: far legs darken where the near parts and body overlap them
  const edge = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (tagAt(x, y) !== FAR) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const t = tagAt(x + dx, y + dy);
        if (t === NEAR || t === BODY || t === TAIL) { edge.push([x, y]); break; }
      }
    }
  for (const [x, y] of edge) put(x, y, R(0), FAR);
  // a thin dark line where the near legs cross the body/thigh low down
  for (let y = 33; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (tagAt(x, y) !== BODY) continue;
      if (tagAt(x, y + 1) === NEAR || tagAt(x + 1, y) === NEAR || tagAt(x - 1, y) === NEAR) put(x, y, R(1), BODY);
    }

  // ---------------- head ----------------
  // far ear (dark, just behind)
  mass(HEAD, [[[59.2, 20], [61, 10], [64, 18.5]]], ({ v }) => 0.12 + v * 0.15);
  // pale cheek ruff flaring back behind the jaw, jagged edge
  mass(RUFF, [[[61, 17.5], [57.5, 19], [59, 20.5], [55.5, 22.5], [57.8, 23.8], [55, 26.5], [57.8, 27.2], [56, 30.6],
    [59, 29.8], [59.4, 32.6], [61.6, 30.4], [64.5, 31.5], [64, 26], [62.5, 19]]],
    ({ x, y, v }) => 0.6 + v * 0.25 + grain(x, y, 6) * 0.12);
  mass(HEAD, [
    [62.8, 23, 6.3, 5.8], // skull
    [65.5, 19.6, 3.6, 2.6], // forehead dome
    [[66, 19.6], [70, 20.4], [76, 21.6], [79.6, 23.2], [80.6, 25.6], [79.5, 27.2], [67, 28.2]], // muzzle
    [[63.5, 27], [74, 28], [76.5, 29], [74, 30.5], [66, 31.5]], // lower jaw
  ], ({ x, y, u, v, dTop }) => {
    let lit = 0.62 - u * 0.3 - (v - 0.5) * 0.08;
    if (x > 68 && y < 25) lit = 0.44 + (dTop === 0 ? 0.3 : 0); // darker bridge of the muzzle
    if (dTop === 0 && x <= 68) lit += 0.35;
    if (x >= 66 && x <= 69 && y >= 22 && y <= 24) lit -= 0.18; // shadow under the eye
    if (y >= 25 && y <= 26 && x > 66) lit = 0.84 - (x - 66) * 0.012; // pale upper lip
    if (y >= 28) lit = 0.76 - (y - 28) * 0.12; // pale lower jaw
    return lit + grain(x, y, 4) * 0.12;
  });
  // head casts a shadow on the ruff
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (tagAt(x, y) === RUFF && (tagAt(x + 1, y) === HEAD || tagAt(x, y - 1) === HEAD)) put(x, y, R(2), RUFF);

  // neck ruff: jagged tufts hanging over the throat and behind the cheek
  const tuft = (x, y, dx, dy, n, lit) => {
    for (let i = 0; i < n; i++) put(x + Math.round(dx * i), y + Math.round(dy * i), shade(ramp, lit - i * 0.05, x + i, y + i), BODY);
  };
  tuft(56, 30, -0.4, 1, 3, 0.8); tuft(58, 31, -0.3, 1, 3, 0.85); tuft(60, 31, 0, 1, 2, 0.85); tuft(54, 31, -0.5, 1, 2, 0.75);
  tuft(57, 28, -1, 0.6, 2, 0.88); tuft(58, 26, -1, 0.5, 2, 0.88);
  // fur tufts on the back and belly silhouette
  tuft(20, 15, -1, 0, 2, 0.6); tuft(28, 17, -1, -0.5, 2, 0.6); tuft(37, 14, -1, 0, 2, 0.7); tuft(46, 13, -1, 0.5, 2, 0.8);
  tuft(52, 15, -1, -0.5, 2, 0.6); tuft(56, 15, -1, -0.5, 2, 0.55); tuft(58, 16, -1, -1, 2, 0.5);
  tuft(36, 30, -0.5, 1, 2, 0.8); tuft(40, 32, -0.5, 1, 2, 0.8); tuft(31, 31, -0.5, 1, 2, 0.75);

  // near ear: lit outer rim, dark inner, pale fur tuft at the base
  mass(HEAD, [[[61, 20], [64.6, 8.4], [68.6, 19.6]]], ({ v, dTop }) => (dTop === 0 ? 0.7 : 0.72 - v * 0.35));
  mass(HEAD, [[[63.2, 18.6], [64.8, 11.6], [66.8, 18.6]]], ({ y }) => (y > 16 ? 0.3 : 0.08));
  put(64, 18, R(5), HEAD); put(65, 18, R(4), HEAD); put(64, 17, R(4), HEAD);

  // eye under a heavy, angry brow
  put(67, 20, R(0), HEAD); put(68, 20, R(0), HEAD); put(69, 20, R(1), HEAD); put(70, 21, R(0), HEAD);
  put(67, 21, INK, HEAD); put(68, 21, EYE, HEAD); put(69, 21, EYE_HI, HEAD); put(70, 22, R(1), HEAD);
  put(68, 22, R(1), HEAD);
  // snarl wrinkles on the muzzle bridge
  put(72, 21, R(1), HEAD); put(73, 22, R(1), HEAD); put(75, 22, R(2), HEAD);
  // nose
  for (const [x, y] of [[79, 23], [80, 23], [80, 24], [81, 24], [79, 24], [80, 25], [81, 25]]) put(x, y, NOSE, HEAD);
  put(79, 23, R(2), HEAD);
  // mouth: lip corner, lifted lip baring the front teeth, jaw slightly open
  for (let x = 66; x <= 72; x++) put(x, 27 + (x < 69 ? 1 : 0), INK, HEAD);
  for (let x = 73; x <= 79; x++) put(x, 27, x >= 79 ? INK : GUM, HEAD);
  for (let x = 72; x <= 78; x++) put(x, 28, INK, HEAD);
  put(78, 28, TOOTH, HEAD); put(78, 29, TOOTH_SH, HEAD); // upper fang
  put(76, 28, TOOTH, HEAD); put(74, 28, TOOTH_SH, HEAD);
  put(75, 29, TOOTH, HEAD); // lower fang
  put(79, 28, INK, HEAD);

  p.outline(0, 0, W, H, INK);
  return p.flush();
}
