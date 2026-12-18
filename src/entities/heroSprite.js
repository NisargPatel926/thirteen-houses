// Kael's sprite sheet, painted in code: chibi proportions (a big hooded head on a small body), 32x40 cells.
// A wolf pelt worn as a hood (ears up, the upper snout as a brim over the brow, fangs framing the face), a
// black eye mask with amber eyes glinting through, a white fur mantle and cloak, dark leathers under crossed
// straps, a red armband, fur-wrapped boots and a curved sickle. Lit from the upper left; every part gets a
// dark outline tinted by its own material (selective outlining), never pure black.
//
// Rows: down, up, right, left (walk 0-3, idle 4-5), then attack right/left (windup, swing, follow, recover)
// and hurt right/left (recoil, kneel). Feet stand on row CELL_H-2, with their outline on the last row.

import { Pix, pixelTexture, hexToRgb } from "../world/textures.js";

export const CELL_W = 32, CELL_H = 40, COLS = 6, ROWS = 8;
export const ROW = { down: 0, up: 1, right: 2, left: 3, attackRight: 4, attackLeft: 5, hurtRight: 6, hurtLeft: 7 };

// ---- palette: one letter per colour ------------------------------------------------------------------

const PAL = {
  // the wolf pelt, grey-brown, darkest to lightest
  0: "#1c161e", 1: "#2d252d", 2: "#443940", 3: "#5f5157", 4: "#7e6d6e", 5: "#a08c86", 6: "#c4b0a2",
  r: "#5c2e34", R: "#94545a", // inside the ears
  N: "#120e14", n: "#5a5260", // the wolf's nose
  // white fur of the mantle, cloak and boot wraps
  W: "#fdf8ee", w: "#e4dbd0", v: "#bfb4b4", u: "#958a98", t: "#686072",
  m: "#120c16", M: "#3c3246", // the black eye mask
  E: "#ffffff", e: "#f2b440", f: "#a8601e", // eyes: glint, amber, dark amber
  K: "#f4c49c", k: "#d89670", j: "#a6604c", i: "#64302e", // skin
  H: "#2c1e24", // hair in the brim's shadow
  L: "#5c4852", l: "#3e3038", h: "#2a2028", g: "#1b131a", // dark leather
  S: "#e0a050", q: "#9e5828", Q: "#603018", Y: "#f6dc80", y: "#a88234", // straps and buckle
  B: "#e8503e", b: "#a42022", X: "#62101a", // the red armband
  O: "#5a4034", o: "#34241e", // gloves
  A: "#56443a", a: "#3a2c24", z: "#221914", // trousers
  D: "#6a4a32", d: "#432c1e", c: "#24160f", // boots
  T: "#ffffff", s: "#d4dcea", 7: "#8a94aa", 8: "#4e5468", // sickle steel
  9: "#8a5432", G: "#4a2818", // its grip
  "*": "#eef4ff", "~": "#9cb4e4", // swing smear
};
const RGB = Object.fromEntries(Object.entries(PAL).map(([k, v]) => [k, hexToRgb(v)]));
const INK = hexToRgb("#1a0e18");
const mix = (a, b, f) => [0, 1, 2].map((i) => Math.round(a[i] * (1 - f) + b[i] * f)).concat(255);

// far-side limbs and the cloak's shadowed panels take these darker letters
const DARKER = {
  A: "a", a: "z", z: "z", D: "d", d: "c", c: "c", W: "v", w: "u", v: "u", u: "t", t: "t",
  L: "l", l: "h", h: "g", O: "o", o: "o", B: "b", b: "X", S: "q", q: "Q",
};

// ---- one frame being painted -------------------------------------------------------------------------

class Frame {
  constructor() {
    this.px = new Array(CELL_W * CELL_H).fill(null);
  }
  get(x, y) {
    return x < 0 || y < 0 || x >= CELL_W || y >= CELL_H ? null : this.px[y * CELL_W + x];
  }
  set(x, y, ch) {
    if (x < 0 || y < 0 || x >= CELL_W || y >= CELL_H || !ch || ch === "." || ch === " ") return;
    this.px[y * CELL_W + x] = typeof ch === "string" ? RGB[ch] : ch;
  }
  /** Paint a picture given as rows of palette letters ("." is clear). Options: flip it, remap letters,
   * and outline it where it lies over parts already painted (in a dark shade of its own colour). */
  stamp(rows, x0, y0, { flip = false, map = null, over = false } = {}) {
    const mine = [];
    const w = Math.max(...rows.map((r) => r.length));
    rows.forEach((r, j) => {
      for (let i = 0; i < r.length; i++) {
        let ch = r[i];
        if (ch === "." || ch === " ") continue;
        if (map) ch = map[ch] ?? ch;
        const x = x0 + (flip ? w - 1 - i : i), y = y0 + j;
        mine.push([x, y, RGB[ch]]);
      }
    });
    this.paint(mine, over);
  }
  /** Paint a list of [x, y, letter] points. */
  points(pts, over = false) {
    this.paint(pts.map(([x, y, ch]) => [x, y, RGB[ch]]), over);
  }
  paint(mine, over) {
    const key = new Set(mine.map(([x, y]) => y * 64 + x));
    if (over) {
      for (const [x, y, col] of mine)
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (key.has(ny * 64 + nx) || !this.get(nx, ny)) continue;
          this.set(nx, ny, mix(col, INK, dx < 0 || dy < 0 ? 0.62 : 0.74));
        }
    }
    for (const [x, y, col] of mine) this.set(x, y, col);
  }
  /** Key light catching the top edges, with a touch of warmth. */
  rim() {
    const warm = [255, 236, 200];
    const hit = [];
    for (let y = 1; y < CELL_H; y++)
      for (let x = 1; x < CELL_W; x++) {
        const c = this.get(x, y);
        if (!c || this.get(x, y - 1)) continue;
        const lum = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
        if (lum > 40 && lum < 225) hit.push([x, y, mix(c, warm, this.get(x - 1, y) ? 0.18 : 0.26)]);
      }
    for (const [x, y, c] of hit) this.set(x, y, c);
  }
  /** Outline the silhouette: each edge pixel takes a deep shade of the material it borders, a little
   * lighter on the lit upper-left edges. */
  outline() {
    const add = [];
    for (let y = 0; y < CELL_H; y++)
      for (let x = 0; x < CELL_W; x++) {
        if (this.get(x, y)) continue;
        // neighbours: the material below/right of an outline pixel means we are on its lit side
        const lit = this.get(x + 1, y) || this.get(x, y + 1);
        const dark = this.get(x - 1, y) || this.get(x, y - 1);
        if (dark) add.push([x, y, mix(dark, INK, 0.8)]);
        else if (lit) add.push([x, y, mix(lit, INK, 0.68)]);
      }
    for (const [x, y, c] of add) this.set(x, y, c);
  }
  blit(p, ox, oy, mirror = false) {
    for (let y = 0; y < CELL_H; y++)
      for (let x = 0; x < CELL_W; x++) {
        const c = this.px[y * CELL_W + x];
        if (c) p.set(ox + (mirror ? CELL_W - 1 - x : x), oy + y, c);
      }
  }
}

// ---- the head ----------------------------------------------------------------------------------------

const HEAD_FRONT = [
  "..5..............2..",
  "..55............22..",
  "..5R5..........2r2..",
  "..5RR5.454443.2rr2..",
  ".45RR5566665543rr32.",
  ".455112666655211332.",
  ".344432566554233321.",
  ".23443255nN44233221.",
  "3233321Wwwvvu1222112",
  ".231mMEemmmmEemm121.",
  ".331mmeemmmmeemm111.",
  ".3321mffmKKmffm1111.",
  "23321KKKKKjkkkj11112",
  "..321kKKKjjkkjj111..",
  "...221kkkkjjjj111...",
  "....2211jjjj1122....",
];

const HEAD_BACK = [
  "..4..............3..",
  "..54............32..",
  "..554..........332..",
  "..5545.455443.3432..",
  "..5556666666555443..",
  ".455665566655544332.",
  ".455655566554543322.",
  ".345545455454433221.",
  ".345444454443433221.",
  ".344434344343322211.",
  ".234333433332322111.",
  ".233323323221221111.",
  ".233222322221211110.",
  "..2322122121121110..",
  "..21.221.211.10.....",
  "....................",
];

const HEAD_SIDE = [
  "......5.............",
  "......54...3........",
  ".....5RR4..32.......",
  ".....5RRr5432.......",
  "...4555r566543......",
  "..45556666655443....",
  ".345566665511456665.",
  ".35445545544334555nN",
  ".234454444332wWWwwvN",
  ".234434433210W00W...",
  ".2334334321Hjjjj....",
  ".2334233221mmmEem...",
  "22332332211mmmefmk..",
  "22322322111jKKKKk...",
  ".2212211111jkKKi....",
  "..21.211111jkkj.....",
];

// the hurt face: eye squeezed shut, mouth open
const HURT_SIDE_PATCH = [
  [14, 10, "m"], [15, 10, "m"], [13, 11, "f"], [14, 11, "e"], [15, 11, "f"], [15, 13, "i"], [16, 13, "i"], [15, 14, "i"],
];

// ---- the white fur mantle over the shoulders ---------------------------------------------------------

const MANTLE_FRONT = [
  "...wWWWwwwvvvvuu...",
  ".wWWWwwWWwwvvvuuut.",
  "wWWWwvwWWwvvuvvuutt",
  "wWwwvuwWwvvuuvuuttt",
  "vwv.uvwv.vu.uvu.tt.",
  ".v...u.....u...t...",
];

const MANTLE_BACK = [
  "...wWWWwwwvvvvuu...",
  ".wWWWwwWWwwvvvuuut.",
  "wWWWwvwWWwvvuvvuutt",
  "wWwwvuwWwvvuuvuuttt",
  "vwvwuvwvwvuvuvututt",
  ".vw.uv.wv.uv.uu.t..",
];

const MANTLE_SIDE = [
  "..wWWWwvvu....",
  ".wWWwwWWwvvu..",
  "wWWwvwWwwvvuu.",
  "wWwvuwWwvvuut.",
  "vwvuvwvuvuu.t.",
  ".v..u.v..u....",
];

// ---- legs --------------------------------------------------------------------------------------------

// one leg seen from the front: trousers, fur wrap, boot; foot is the last row
function legFront(F, x, footY, hipY, shade, lift) {
  const map = shade ? DARKER : null;
  const bootTop = footY - 3, wrapTop = bootTop - 3;
  const pants = shade ? "aazz" : "AAaz";
  for (let y = hipY; y < wrapTop; y++) F.stamp([pants], x, y, { map: null });
  F.stamp(["WWwv", "wWvu", "vwuu", ".v.u"], x, wrapTop, { map });
  if (lift) F.stamp(["DDdc", "Dddc", "dddc", ".cc."], x, bootTop, { map });
  else F.stamp(["DDdc.", "Dddcc", "Ddddc", "ddccc"], x, bootTop, { map });
}

// side-view legs (facing right), drawn from the hip (row 0 = hip row); far legs are darker
const LEG = {
  stand: [
    "AAaz....",
    "AAaz....",
    "AAaz....",
    "WWwv....",
    "wWvu....",
    "Wwvuu...",
    "DDddd...",
    "DDdddd..",
    "ddcccc..",
  ],
  fwd: [
    "AAaz.....",
    ".AAaz....",
    ".AAaaz...",
    "..WWwv...",
    "..wWvvu..",
    "...Wwvu..",
    "...DDddd.",
    "...DDdddd",
    "...ddcc..",
  ],
  back: [
    "....AAaz",
    "...AAaz.",
    "..AAaz..",
    ".WWwv...",
    ".wWvu...",
    "Wwvu....",
    "DDdc....",
    ".Dddc...",
    "..dccc..",
  ],
  lift: [
    "AAaz..",
    "AAaaz.",
    ".AAaz.",
    ".WWwv.",
    "WWvvu.",
    "Dwvu..",
    "DDddd.",
    "ddccc.",
  ],
  kneelNear: [
    "AAAAaaaz....",
    "AAaaaaazz...",
    "....WWwwv...",
    "....wWwvu...",
    "....DDdddd..",
    "....ddcccc..",
  ],
  kneelFar: [
    ".....AAaz",
    "....AAaz.",
    "...AAaz..",
    "..vwWwz..",
    "DDdvwuu..",
    "dcccccc..",
  ],
};

// ---- the sickle --------------------------------------------------------------------------------------

// held point-down at rest: grip from the fist, then the blade hooking forward (+x) and up
const SICKLE = [
  [0, 1, "9"], [0, 2, "G"], [0, 3, "8"],
  [0, 4, "7"], [1, 4, "s"], [1, 5, "7"], [2, 5, "s"], [2, 6, "8"], [3, 5, "T"], [3, 6, "7"], [4, 5, "s"], [4, 6, "8"],
  [5, 4, "s"], [5, 5, "7"], [6, 3, "s"], [6, 4, "7"], [7, 2, "s"], [7, 3, "7"], [7, 1, "T"],
];
/** The sickle with its grip at (hx, hy), turned by a 2x2 matrix [a, b, c, d]: (dx, dy) -> (a dx + b dy, c dx + d dy). */
function sickle(F, hx, hy, m = [1, 0, 0, 1], over = true) {
  F.points(SICKLE.map(([dx, dy, ch]) => [hx + m[0] * dx + m[1] * dy, hy + m[2] * dx + m[3] * dy, ch]), over);
}

// ---- the cloak ---------------------------------------------------------------------------------------

const FUR = ["t", "u", "v", "w", "W"];
/** One row-span of white fur cloak with vertical folds, lit from the left. */
function cloakSpan(F, y, x0, x1, light, folds, dark = 0) {
  for (let x = x0; x <= x1; x++) {
    const t = x1 === x0 ? 0.5 : (x - x0) / (x1 - x0);
    let k = Math.floor(light - t * 2.4) - dark;
    for (const fx of folds) {
      if (x === fx) k -= 1;
      if (x === fx - 1) k += 1;
    }
    F.set(x, y, FUR[Math.max(0, Math.min(4, k))]);
  }
}

// ---- views -------------------------------------------------------------------------------------------

const ARM_FRONT = ["LLl", "LLl", "BBb", "bbX", "Llh", "Llh", "OOo", "Ooo"];

function frontView(F, f, idle) {
  const b = idle ? (f === 1 ? 1 : 0) : f === 1 || f === 3 ? -1 : 0;
  const sway = idle ? f : [0, 1, 0, -1][f];
  // cloak panels behind the body, flaring to the hem
  for (let j = 0; j < 15; j++) {
    const y = 21 + j + b, spread = Math.floor(j / 3);
    const hemL = j >= 13 ? (j - 13) * 2 + (sway > 0 ? 1 : 0) : 0, hemR = j >= 13 ? (j - 13) * 2 + (sway < 0 ? 1 : 0) : 0;
    cloakSpan(F, y, 8 - spread + hemL, 11, 4.4 - j * 0.1, [], 0);
    cloakSpan(F, y, 20, 23 + spread - hemR, 2.6 - j * 0.08, [22], 0);
  }
  // legs
  const lf = idle ? [38, 38] : [[38, 37], [38, 36], [37, 38], [36, 38]][f];
  legFront(F, 11, lf[0], 29, false, lf[0] < 37);
  legFront(F, 17, lf[1], 29, true, lf[1] < 37);
  // torso: leather, crossed straps, belt
  for (let y = 21; y <= 29; y++) F.stamp(["LLLllllllhhg"], 10, y + b);
  const st = [];
  for (let k = 0; k < 7; k++) {
    st.push([11 + k, 22 + k + b, "S"], [12 + k, 22 + k + b, "q"]);
    st.push([20 - k, 22 + k + b, "S"], [19 - k, 22 + k + b, "q"]);
  }
  st.push([15, 25 + b, "Y"], [16, 25 + b, "y"]);
  F.points(st);
  F.stamp(["QqqqqqYyqqqQ"], 10, 28 + b);
  F.stamp(["..hlg..lhg.."], 10, 29 + b); // tasset flaps
  // arms: Kael's right (viewer's left, with the armband and the sickle) and left
  const a = idle ? 0 : [0, 1, 0, -1][f];
  F.stamp(ARM_FRONT, 7, 20 + b + a, { over: true });
  F.stamp(ARM_FRONT, 22, 20 + b - a, { over: true, map: { ...DARKER, B: "h", b: "g", X: "g" } });
  sickle(F, 9, 27 + b + a, [-1, 0, 0, 1]);
  F.stamp(MANTLE_FRONT, 6, 17 + b);
  F.stamp(HEAD_FRONT, 6, 2 + b);
}

function backView(F, f, idle) {
  const b = idle ? (f === 1 ? 1 : 0) : f === 1 || f === 3 ? -1 : 0;
  const sway = idle ? f : [0, 1, 0, -1][f];
  const a = idle ? 0 : [0, 1, 0, -1][f];
  // arms first: they hang at the sides, the cloak covers the shoulders
  F.stamp(ARM_FRONT, 7, 20 + b - a, { map: { ...DARKER, B: "l", b: "h", X: "h" } });
  F.stamp(ARM_FRONT, 22, 20 + b + a, { map: { ...DARKER } });
  sickle(F, 23, 27 + b + a, [1, 0, 0, 1]);
  const lf = idle ? [38, 38] : [[38, 37], [38, 36], [37, 38], [36, 38]][f];
  legFront(F, 11, lf[0], 29, false, lf[0] < 37);
  legFront(F, 17, lf[1], 29, true, lf[1] < 37);
  // the cloak covers the back, hem swinging, folds fanning out from the shoulders
  for (let j = 0; j < 14; j++) {
    const y = 20 + j + b, spread = Math.floor(j / 2.4);
    const x0 = 10 - spread, x1 = 21 + spread, wd = x1 - x0;
    const folds = [0.3, 0.56, 0.8].map((q, i) => x0 + Math.round(wd * q) + (j > 6 && i === 1 ? sway : 0));
    cloakSpan(F, y, x0, x1, 3.9 - j * 0.06, folds);
  }
  // jagged fur hem
  const hem = [];
  for (let x = 4; x <= 27; x++) {
    const len = [1, 2, 1, 0, 2, 1, 0][(x + sway + 7) % 7];
    for (let k = 0; k < len; k++) hem.push([x, 34 + b + k, k ? "t" : "u"]);
  }
  F.points(hem.filter(([x, y]) => F.get(x, y - 1)));
  F.stamp(MANTLE_BACK, 6, 17 + b);
  // the wolf pelt runs on from the hood down the back, tapering to a tufted point
  const pelt = [];
  for (let j = 0; j < 12; j++) {
    const hw = Math.max(1, 4 - Math.floor(j / 3)) + (j % 3 === 1 ? 1 : 0);
    for (let x = 16 - hw; x <= 15 + hw; x++) {
      const edge = x === 16 - hw || x === 15 + hw;
      const ch = x === 16 ? "2" : x === 15 ? "3" : x < 15 ? (edge ? "4" : j < 4 ? "5" : "4") : edge ? "2" : "3";
      pelt.push([x, 16 + j + b, ch]);
    }
  }
  F.points(pelt, true);
  F.stamp(HEAD_BACK, 6, 2 + b);
}

/** Side view facing right. Options choose the leg pose, the near arm and the lean. */
function sideView(F, o) {
  const b = o.bob ?? 0, lean = o.lean ?? 0, dy = o.drop ?? 0;
  const ux = 0 + lean, uy = b + dy; // upper body offset
  // the cloak trails behind (to the left), fluttering
  const fl = o.flutter ?? 0;
  for (let j = 0; j < 12; j++) {
    const y = 20 + j + uy;
    const back = 10 + ux - Math.floor(j / 2) - (j > 6 ? fl : 0);
    const front = 15 + ux - Math.floor(j / 3);
    cloakSpan(F, y, back, front, 3.9 - j * 0.08, [back + 3, back + 6]);
  }
  const hem = [];
  for (let x = 2; x <= 14; x++) {
    const len = [1, 0, 2, 1, 0, 1][(x + fl + 6) % 6];
    for (let k = 0; k < len; k++) hem.push([x, 32 + uy + k, k ? "t" : "u"]);
  }
  F.points(hem.filter(([x, y]) => F.get(x, y - 1)));
  // the far arm, just its hand peeking behind
  if (o.farArm !== false) F.stamp(["hl", "hl", "lg", "oo"], 18 + ux + (o.farSwing ?? 0), 22 + uy, { map: DARKER });
  // legs: far then near, each from its hip
  const legs = o.legs ?? [["stand", 13, 0], ["stand", 15, 0]];
  const [far, near] = legs;
  const hipY = 30 + (o.legDrop ?? 0);
  F.stamp(LEG[far[0]], far[1], hipY + (far[2] ?? 0), { map: DARKER });
  F.stamp(LEG[near[0]], near[1], hipY + (near[2] ?? 0), { over: true });
  // torso
  for (let y = 21; y <= 29; y++) F.stamp(["LLLlllhg"], 12 + ux, y + uy);
  const st = [];
  for (let k = 0; k < 7; k++) st.push([13 + Math.floor(k * 0.6) + ux, 22 + k + uy, "S"], [14 + Math.floor(k * 0.6) + ux, 22 + k + uy, "q"]);
  F.points(st);
  F.stamp(["QqqYyqqQ"], 12 + ux, 28 + uy);
  F.stamp(["hlg.hlg."], 12 + ux, 29 + uy);
  F.stamp(MANTLE_SIDE, 8 + ux, 17 + uy);
  // head
  F.stamp(HEAD_SIDE, 6 + ux + (o.headX ?? 0), 2 + uy + (o.headY ?? 0));
  if (o.hurt) F.points(HURT_SIDE_PATCH.map(([x, y, ch]) => [x + 6 + ux + (o.headX ?? 0), y + 2 + uy + (o.headY ?? 0), ch]));
  // the near arm with the sickle goes last
  if (o.arm) o.arm(F, ux, uy);
}

// near-arm poses for the side view (x is the shoulder column)
const ARM_SIDE = {
  down: ["LLl", "BBb", "bbX", "LLh", "Llh", "OOo", "Ooo"],
  fwd: ["LLl.", "BBb.", "bbXl", ".LLh", ".Llh", "..OO", "..Oo"],
  back: [".LLl", ".BBb", "bbX.", "LLh.", "Llh.", "OO..", "Oo.."],
};
function nearArm(pose) {
  return (F, ux, uy) => {
    const t = ARM_SIDE[pose];
    const x = 14 + ux, y = 21 + uy;
    F.stamp(t, x, y, { over: true });
    const hx = pose === "fwd" ? x + 3 : pose === "back" ? x : x + 1;
    // carried low with the blade hooked back, clear of the striding legs
    sickle(F, hx, y + 6, [-1, 0, 0, 1]);
  };
}

// down on one knee: the arm hangs, the sickle's point rests on the ground behind
function kneelArm(F, ux, uy) {
  F.stamp(ARM_SIDE.back, 14 + ux, 21 + uy, { over: true });
  sickle(F, 14 + ux, 27 + uy, [-1, 0, 0, 1]);
}

// ---- attack: the near arm and the sickle --------------------------------------------------------------

function attackArm(pose) {
  return (F, ux, uy) => {
    if (pose === 0) {
      // windup: the arm cocked up and back, the blade raised behind the head
      F.stamp(["Oo...", "OoL..", ".lLL.", "..BBb", "..bbX", "...Ll"], 9 + ux, 15 + uy, { over: true });
      sickle(F, 9 + ux, 15 + uy, [-1, 0, 0, -1]);
    } else if (pose === 1) {
      // the swing: arm straight out at the shoulder, the blade sweeping down in front, a smear behind it
      const arc = [];
      for (let k = 0; k <= 40; k++) {
        const ang = -2.3 + (k / 40) * 2.45;
        for (const [r, ch] of [[13, "*"], [12, "~"], [11, "~"]]) {
          const x = Math.round(16 + ux + Math.cos(ang) * r), y = Math.round(21 + uy + Math.sin(ang) * r);
          if (r === 11 && (k % 3 === 0 || k < 12)) continue;
          arc.push([x, y, ch]);
        }
      }
      F.points(arc.filter(([x, y]) => !F.get(x, y)));
      F.stamp(["LBBbLlOOo", "hbbXlhOoo"], 14 + ux, 21 + uy, { over: true });
      sickle(F, 22 + ux, 21 + uy, [0, 1, 1, 0]);
    } else if (pose === 2) {
      // follow-through: arm swept low and forward, the blade trailing down and back
      const arc = [];
      for (let k = 0; k <= 16; k++) {
        const ang = 0.5 + (k / 16) * 0.9;
        for (const [r, ch] of [[12, "*"], [11, "~"]]) {
          if (ch === "~" && k % 2) continue;
          arc.push([Math.round(14 + ux + Math.cos(ang) * r), Math.round(22 + uy + Math.sin(ang) * r), ch]);
        }
      }
      F.points(arc.filter(([x, y]) => !F.get(x, y) && y < 39));
      F.stamp(["LLl..", ".BBb.", ".bbXl", "..LLh", "...OO", "...Oo"], 15 + ux, 21 + uy, { over: true });
      sickle(F, 19 + ux, 26 + uy, [-1, 0, 0, 1]);
    } else {
      F.stamp(ARM_SIDE.fwd, 14 + ux, 21 + uy, { over: true });
      sickle(F, 17 + ux, 27 + uy, [1, 0, 0, 1]);
    }
  };
}

// ---- frames ------------------------------------------------------------------------------------------

function sideWalk(f) {
  // contact, passing, contact, passing
  const legs = [
    [["back", 9, 0], ["fwd", 14, 0]],
    [["lift", 12, 0], ["stand", 13, 0]],
    [["fwd", 12, 0], ["back", 11, 0]],
    [["stand", 12, 0], ["lift", 14, 0]],
  ][f];
  return { legs, bob: f % 2 ? -1 : 0, arm: nearArm(["back", "down", "fwd", "down"][f]), flutter: f % 2, farSwing: [1, 0, -1, 0][f] };
}

function drawCell(p, col, row, build) {
  const F = new Frame();
  build(F);
  F.rim();
  F.outline();
  F.blit(p, col * CELL_W, row * CELL_H);
}

function mirrorRow(p, from, to) {
  for (let c = 0; c < COLS; c++)
    for (let y = 0; y < CELL_H; y++)
      for (let x = 0; x < CELL_W; x++) {
        const src = p.get(c * CELL_W + x, from * CELL_H + y);
        if (src) p.set(c * CELL_W + (CELL_W - 1 - x), to * CELL_H + y, src);
      }
}

export function buildHeroSheet() {
  const p = new Pix(CELL_W * COLS, CELL_H * ROWS);
  for (let f = 0; f < 4; f++) {
    drawCell(p, f, ROW.down, (F) => frontView(F, f, false));
    drawCell(p, f, ROW.up, (F) => backView(F, f, false));
    drawCell(p, f, ROW.right, (F) => sideView(F, sideWalk(f)));
  }
  for (let k = 0; k < 2; k++) {
    drawCell(p, 4 + k, ROW.down, (F) => frontView(F, k, true));
    drawCell(p, 4 + k, ROW.up, (F) => backView(F, k, true));
    drawCell(p, 4 + k, ROW.right, (F) => sideView(F, { bob: k, arm: nearArm("down"), flutter: k, legs: [["stand", 11, 0], ["stand", 14, 0]] }));
  }
  // attack: windup, swing, follow-through, recover
  const stance = [["back", 9, 0], ["fwd", 15, 0]];
  const atk = [
    { lean: -1, legs: [["back", 9, 0], ["stand", 14, 0]], arm: attackArm(0), headX: -1 },
    { lean: 1, bob: 1, legs: stance, arm: attackArm(1), farArm: false },
    { lean: 1, bob: 1, legs: stance, arm: attackArm(2), farArm: false },
    { lean: 0, legs: [["back", 10, 0], ["stand", 14, 0]], arm: attackArm(3) },
  ];
  atk.forEach((o, f) => drawCell(p, f, ROW.attackRight, (F) => sideView(F, o)));
  for (let k = 0; k < 2; k++)
    drawCell(p, 4 + k, ROW.attackRight, (F) => sideView(F, { bob: k, arm: nearArm("down"), flutter: k, legs: [["stand", 11, 0], ["stand", 14, 0]] }));
  // hurt: recoil, then down on one knee
  const hurt = [
    { lean: -2, headX: -1, hurt: true, legs: [["back", 8, 0], ["stand", 13, 0]], arm: nearArm("back"), flutter: 1 },
    { lean: -1, drop: 5, headY: 1, hurt: true, legs: [["kneelFar", 7, 0], ["kneelNear", 13, 0]], legDrop: 3, arm: kneelArm },
  ];
  for (let c = 0; c < COLS; c++) drawCell(p, c, ROW.hurtRight, (F) => sideView(F, hurt[c === 0 ? 0 : 1]));
  mirrorRow(p, ROW.right, ROW.left);
  mirrorRow(p, ROW.attackRight, ROW.attackLeft);
  mirrorRow(p, ROW.hurtRight, ROW.hurtLeft);
  const canvasEl = p.flush();
  return { canvas: canvasEl, tex: pixelTexture(canvasEl) };
}
