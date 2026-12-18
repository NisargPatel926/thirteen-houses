// Townsfolk sprite sheets, painted in code: chibi proportions (a 14 px head on a 21 px body) in 32x40
// cells. Four kinds (guard, villager, farmer, noble) dressed in a house's livery. Every material has a
// 4-5 tone ramp lit from the upper left; parts are shaded by their own shape, front parts drop a darker
// line onto what lies behind them, and the silhouette gets a coloured outline (a dark shade of the
// pixel it borders, never black).
//
// Rows: down, up, right, left (left mirrors right). Columns 0-3 walk (contact, passing, contact,
// passing), 4-5 idle (breathing).

import { Pix, pixelTexture } from "../world/textures.js";

export const NPC_W = 32, NPC_H = 40, NPC_COLS = 6, NPC_ROWS = 4;
export const NPC_ROW = { down: 0, up: 1, right: 2, left: 3 };
export const NPC_KINDS = ["guard", "villager", "farmer", "noble"];

const W = NPC_W, H = NPC_H, GROUND = 38;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---- colour ----------------------------------------------------------------------------------------

function rgb(h) {
  let s = h.slice(1);
  if (s.length === 3) s = [...s].map((c) => c + c).join("");
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}
const hex = (c) => "#" + c.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("");
const mix = (a, b, t) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
/** A darker shade that drifts toward violet, as shadows do. */
const shade = (h, f) => { const [r, g, b] = rgb(h); return hex([r * f + 6, g * f * 0.94 + 4, b * f + 14]); };
/** A lighter tint that drifts toward warm yellow, as lit surfaces do. */
const tint = (h, f) => { const [r, g, b] = rgb(h); return hex([r + (255 - r) * f, g + (238 - g) * f, b + (200 - b) * f * 0.8]); };

/** Five-tone livery ramp built from the house's two colours. */
function liveryRamp(primary, dark) {
  const [r, g, b] = rgb(primary);
  const bright = hex([r * 1.2 + 22, g * 1.2 + 16, b * 1.15 + 18]);
  return [shade(dark, 0.62), dark, mix(dark, primary, 0.5), primary, bright];
}

const PAL = {
  steel: ["#262a38", "#4e566a", "#808aa0", "#b6becf", "#eef2fa"],
  mail: ["#24283a", "#444a5c", "#646a7e", "#8a90a2", "#b4b8c6"],
  leather: ["#2a1610", "#4a2a18", "#6c4226", "#905e36", "#b27e4e"],
  boot: ["#1a1216", "#2c1e22", "#423036", "#5a444a", "#76605e"],
  linen: ["#6e5e52", "#a08c78", "#cbb89c", "#e6d8bc", "#faf2de"],
  white: ["#6a6a82", "#a2a2b8", "#d2d2de", "#eeeef4", "#ffffff"],
  straw: ["#6a4416", "#9a6e2a", "#c69a42", "#e4c266", "#f8e49c"],
  burlap: ["#4e3620", "#76583a", "#9c7c54", "#bea070", "#d8c08e"],
  wicker: ["#4a2c14", "#704620", "#9a6830", "#c08c48", "#dcb06a"],
  gold: ["#5e3e10", "#9a7020", "#d0a432", "#f0cc56", "#fff0a0"],
  wood: ["#3a2214", "#5e3a20", "#82562e", "#a67640", "#c69660"],
  ochre: ["#4e3010", "#7e5418", "#ac7c2a", "#d0a244", "#e8c470"],
  sage: ["#26301e", "#3e4c2e", "#5a6c40", "#7a8c58", "#9cae78"],
  felt: ["#16121c", "#262030", "#383044", "#4c4258", "#64586e"],
};
const PANTS = [
  ["#1e1a20", "#322a30", "#4a3e42", "#62545a", "#7c6c70"],
  ["#22201a", "#383226", "#504634", "#6a5c44", "#847458"],
  ["#1c2028", "#2e3440", "#444c5a", "#5c6676", "#788294"],
  ["#2a1c14", "#44301e", "#5e442a", "#7a5a38", "#967448"],
];
const HAIR = [
  ["#120e18", "#201a28", "#32283a", "#463a50", "#605268"], // black
  ["#24130c", "#422616", "#623a22", "#845430", "#a87444"], // brown
  ["#3a120c", "#62200f", "#8c3418", "#b45224", "#d87434"], // auburn
  ["#5e3e14", "#8e6424", "#bc903a", "#dcb658", "#f4dc90"], // blonde
  ["#3a3640", "#5e5862", "#86808a", "#aca6ac", "#d6d0d2"], // grey
  ["#2e1a10", "#4e3020", "#70482e", "#946440", "#b88656"], // light brown
];
const SKIN = [
  { r: ["#7c4434", "#c07a5e", "#eeb490", "#fcd8b6"], blush: "#f0927c", lip: "#b4584e" },
  { r: ["#6a3626", "#a86646", "#d4966a", "#eab88c"], blush: "#dc7a5c", lip: "#9a4a38" },
  { r: ["#4a2418", "#7e4430", "#a86848", "#c88a62"], blush: "#b85e48", lip: "#6e3424" },
  { r: ["#2e1612", "#542c20", "#7a4430", "#9a6040"], blush: "#8e4434", lip: "#4a2018" },
];
const IRIS = ["#4a2a1c", "#2a4880", "#2c6040", "#3a2a3a"];
const LASH = "#1e1218";
const CATCH = "#fffaf0";

// ---- tiny seeded rng ---------------------------------------------------------------------------------

function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- frame buffer, shapes and shading ---------------------------------------------------------------

class Buf {
  constructor() { this.px = new Array(W * H).fill(null); }
  set(x, y, c) { if (x >= 0 && y >= 0 && x < W && y < H && c) this.px[y * W + x] = c; }
  get(x, y) { return x >= 0 && y >= 0 && x < W && y < H ? this.px[y * W + x] : null; }
}

/** A set of pixels to be painted as one part. */
class Shape {
  constructor() { this.s = new Set(); }
  has(x, y) { return this.s.has(y * 64 + x); }
  add(x, y) { x = Math.round(x); y = Math.round(y); if (x >= -8 && x < W + 8 && y >= -8 && y < H + 8) this.s.add(y * 64 + x); return this; }
  del(x, y) { this.s.delete(y * 64 + x); return this; }
  rect(x, y, w, h) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.add(x + i, y + j); return this; }
  span(y, x0, x1) { for (let x = x0; x <= x1; x++) this.add(x, y); return this; }
  spans(y0, list) { list.forEach((s, j) => s && this.span(y0 + j, s[0], s[1])); return this; }
  ell(cx, cy, rx, ry) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.add(x, y);
      }
    return this;
  }
  /** A thick line from (x0,y0) to (x1,y1), w px wide horizontally. */
  limb(x0, y0, x1, y1, w) {
    const n = Math.max(1, y1 - y0);
    for (let y = y0; y <= y1; y++) { const x = Math.round(x0 + ((x1 - x0) * (y - y0)) / n); this.rect(x, y, w, 1); }
    return this;
  }
  cut(o) { for (const k of o.s) this.s.delete(k); return this; }
  clip(fn) { for (const k of [...this.s]) { const y = Math.floor((k + 8 * 64) / 64) - 8, x = k - y * 64; if (!fn(x, y)) this.s.delete(k); } return this; }
  *pts() { for (const k of this.s) { const y = Math.floor((k + 8 * 64) / 64) - 8; yield [k - y * 64, y]; } }
}

/**
 * Paint a shape with a ramp, shading each pixel by where it sits in its own shape: lit on the left and
 * top, shadowed on the right and bottom. opt: base tone, ls/ss light/shadow widths, shift, mod(x,y,t).
 */
function paint(B, sh, ramp, opt = {}) {
  const base = opt.base ?? 2, n = ramp.length;
  for (const [x, y] of sh.pts()) {
    let dl = 0, dr = 0, dt = 0, db = 0;
    while (sh.has(x - dl - 1, y)) dl++;
    while (sh.has(x + dr + 1, y)) dr++;
    while (sh.has(x, y - dt - 1)) dt++;
    while (sh.has(x, y + db + 1)) db++;
    const w = dl + dr + 1;
    const ls = opt.ls ?? Math.max(1, Math.round(w * 0.22));
    const ss = opt.ss ?? Math.max(1, Math.round(w * 0.26));
    let t = base;
    if (dr < ss && w > 1) t = base - 1;
    else if (dl < ls) t = base + 1;
    if (opt.top !== false && dt === 0 && dr >= ss) t = Math.max(t, base + 1);
    if (opt.bottom !== false && db === 0) t = Math.min(t, base - 1);
    if (opt.spec && dl === 0 && dt === 0) t = base + 2;
    t += opt.shift ?? 0;
    if (opt.mod) t = opt.mod(x, y, t, { dl, dr, dt, db, w });
    B.set(x, y, ramp[clamp(t, 0, n - 1)]);
  }
  if (opt.sep) sep(B, sh, opt.sep === true ? 0.66 : opt.sep);
  return sh;
}

/** Darken what lies just around a front part, so overlapping parts read apart. */
function sep(B, sh, f = 0.66) {
  const out = new Set();
  for (const [x, y] of sh.pts())
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const X = x + dx, Y = y + dy;
      if (!sh.has(X, Y) && B.get(X, Y)) out.add(Y * 64 + X);
    }
  for (const k of out) { const y = Math.floor(k / 64), x = k - y * 64; B.set(x, y, shade(B.get(x, y), f)); }
}

/** Plain stamp of a picture made of strings. Returns the pixels it covered. */
function stamp(B, x0, y0, rows, pal, sh = new Shape()) {
  rows.forEach((r, j) => [...r].forEach((ch, i) => {
    const c = pal[ch];
    if (ch !== "." && c) { B.set(x0 + i, y0 + j, c); sh.add(x0 + i, y0 + j); }
  }));
  return sh;
}

/** The silhouette outline: each empty pixel touching the figure takes a deep shade of what it touches. */
function outline(B) {
  const add = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (B.get(x, y)) continue;
      const nb = B.get(x, y + 1) || B.get(x, y - 1) || B.get(x + 1, y) || B.get(x - 1, y);
      if (nb) add.push([x, y, shade(nb, y < H - 1 && B.get(x, y + 1) ? 0.5 : 0.4)]);
    }
  for (const [x, y, c] of add) B.set(x, y, c);
}

// ---- heads ---------------------------------------------------------------------------------------------
// 16x14 boxes. Skin: A dark .. D light. Hair: h darkest .. l shine. e lash, w catchlight, v iris,
// r blush, m mouth, n nose shadow.

const FACE_F = [
  ".....CCCCCC.....",
  "...DCCCCCCCCB...",
  "..DCCCCCCCCCCB..",
  ".DCCCCCCCCCCCCB.",
  "DDCCCCCCCCCCCCBB",
  "DDCCCCCCCCCCCCBB",
  "DDCCCCCCCCCCCCBB",
  "DDDCCCCCCCCCCBBB",
  "DDCCeeCCCCeeCBBB",
  "DDCCweCCCCweCBBB",
  "DDCCvvCCCCvvCBBB",
  ".DCrCCCCnCCCrBB.",
  "..DCCCCmmCCCBB..",
  "....CCCCCBBB....",
];
const FACE_B = [
  ".....CCCCCC.....",
  "...DCCCCCCCCB...",
  "..DCCCCCCCCCCB..",
  ".DCCCCCCCCCCCCB.",
  "DDCCCCCCCCCCCCBB",
  "DDCCCCCCCCCCCCBB",
  "DDCCCCCCCCCCCCBB",
  "DDCCCCCCCCCCCCBB",
  "DCCCCCCCCCCCCCBB",
  "DCCCCCCCCCCCCCBB",
  "DCCCCCCCCCCCCBBB",
  ".CCCCCCCCCCCCBB.",
  "..CCCCCCCCCCBB..",
  "....BCCCCBBA....",
];
const FACE_S = [
  "....CCCCCCC.....",
  "..CCCCCCCCCCC...",
  ".CCCCCCCCCCCCC..",
  ".CCCCCCCCCCCCCD.",
  "CCCCCCCCCCCCCCD.",
  "CCCCCCCCCCCCCCD.",
  "CCCCCCCCCCCCCDD.",
  "CCCCCCCCCCDDDDD.",
  "CCCCCCCCCDCCeeD.",
  "CCCCCCBBCDCCweD.",
  ".CCCCCBACDCCvvDD",
  ".CCCCCCCCCDrCCnB",
  "..CCCCCCCCCCCmB.",
  "....BCCCCCCCBB..",
];

// hair overlays per style: [front, back, side], each { y: first row, rows }
const HAIRS = [
  { // 0: short and tousled
    f: { y: -1, rows: [
      "......ij........",
      ".....ijjjji.....",
      "...ijkkkkjjii...",
      "..ijkllkkjjiih..",
      ".ijkllkkkjjjiih.",
      "hijkkkkkjjjjiihh",
      "hijkjjkjjjjjiihh",
      "hijjj.jjj.jjiihh",
      "hii..j.....j.ihh",
      "hi............hh",
      "hi............hh",
      "h..............h",
    ] },
    b: { y: -1, rows: [
      "......ij........",
      ".....ijjjji.....",
      "...ijkkkkjjii...",
      "..ijkllkkjjiih..",
      ".ijkllkkkjjjiih.",
      "hijkkkkkjjjjiihh",
      "hijkkjjjjjjiiihh",
      "hijjjjjjjjjiiihh",
      "hiijjjjjjjiiiihh",
      "hiijjjjjjiiiihhh",
      "hiiijjjiiiiiihhh",
      "hhiiiiiiiiiihhhh",
      ".hhiiihiiihhhhh.",
      "..hh.hh.hhh.hh..",
    ] },
    s: { y: -1, rows: [
      ".......ij.......",
      "....ijjjjji.....",
      "..ijkkkkkjjjj...",
      ".ijkllkkkkjjjj..",
      ".ijkllkkkkjjjjj.",
      "hijkkkkkkkjjjjji",
      "hijkkjjjjjjjjjii",
      "hijjjjjjjjj.j.i.",
      "hiijjjjjjj......",
      "hiiijjjj........",
      "hhiiii..........",
      ".hhii...........",
      "..hh............",
    ] },
  },
  { // 1: long, parted in the middle
    f: { y: 0, rows: [
      ".....ijjjji.....",
      "...ijkklkjjii...",
      "..ijkllkjkjjih..",
      ".ijkllkjjkkjjih.",
      "hijkkkjiijkjjihh",
      "hijkjji..ijjjihh",
      "hijji......jjihh",
      "hiji........jihh",
      "hij..........ihh",
      "hij..........ihh",
      "hij..........ihh",
      "hij..........ihh",
      "hij..........ihh",
      "hij..........ihh",
      "hii..........ihh",
      "hii..........ihh",
      ".hh..........hh.",
    ] },
    b: { y: 0, rows: [
      ".....ijjjji.....",
      "...ijkkkkjjii...",
      "..ijkllkkjjiih..",
      ".ijkllkkkjjjiih.",
      "hijkkkkkjjjjiihh",
      "hijkkjjjkjjiiihh",
      "hijjjjjjkjjiiihh",
      "hijjjijjjijiiihh",
      "hiijjijjjijiiihh",
      "hiijjijjjiiiiihh",
      "hiijjhijjihiiihh",
      "hiijihijjihiiihh",
      "hiijihijiihiihhh",
      "hiijihijiihiihhh",
      "hhijihijiihiihhh",
      "hhiihhiiihhihhhh",
      ".hhh.hhhhh.hhh..",
    ] },
    s: { y: 0, rows: [
      "....ijjjjji.....",
      "..ijkkkkkjjjj...",
      ".ijkllkkkkjjjj..",
      ".ijkllkkkkkjjjj.",
      "hijkkkkkkkjjjjji",
      "hijkkjjjjjjjjjii",
      "hijjjjjjjjji.i..",
      "hiijjijjjji.....",
      "hiijjijjii......",
      "hiijhijii.......",
      "hiijhiji........",
      "hiiihij.........",
      "hiihiii.........",
      "hhihiii.........",
      "hhihiih.........",
      ".hhhhh..........",
    ] },
  },
  { // 2: swept fringe
    f: { y: -1, rows: [
      ".....ijjj.......",
      "....ijjjjji.....",
      "..ijkkkkkjjii...",
      ".ijkllkkkkjjiih.",
      ".ijkllkkkkkjjih.",
      "hijkkkkkkkkjjihh",
      "hijkkjjjjjjjjihh",
      "hijjjjjjjjji.ihh",
      "hi.jjjii.....ihh",
      "hi....j.......hh",
      "h.............hh",
      "h..............h",
    ] },
    b: { y: -1, rows: [
      ".....ijjj.......",
      "....ijjjjji.....",
      "...ijkkkkjjii...",
      "..ijkllkkjjiih..",
      ".ijkllkkkjjjiih.",
      "hijkkkkkjjjjiihh",
      "hijkkjjjjjjiiihh",
      "hijjjjjjjjjiiihh",
      "hiijjjjjjjiiiihh",
      "hiijjjjjjiiiihhh",
      "hiiijjjiiiiiihhh",
      "hhiiiiiiiiiihhhh",
      ".hhiiiiiiiihhhh.",
      "...hhhhhhhhh....",
    ] },
    s: { y: -1, rows: [
      "......ijjj......",
      "....ijjjjjji....",
      "..ijkkkkkjjjji..",
      ".ijkllkkkkjjjjj.",
      ".ijkllkkkkkjjjji",
      "hijkkkkkkkkjjjii",
      "hijkkjjjjjjjjj.i",
      "hijjjjjjjjji....",
      "hiijjjjjjj......",
      "hiiijjjj........",
      "hhiiii..........",
      ".hhii...........",
      "..hh............",
    ] },
  },
];

function skinPal(P, faceShadow = 0) {
  const s = P.skin.r;
  const pal = { A: s[0], B: s[1], C: s[2], D: s[3], e: LASH, w: CATCH, v: P.iris, r: P.skin.blush, m: P.skin.lip, n: s[1] };
  if (faceShadow) Object.assign(pal, { D: s[2], C: s[1], B: s[0], r: s[1] });
  return pal;
}
const hairPal = (r) => ({ h: r[0], i: r[1], j: r[2], k: r[3], l: r[4] });

/** Draw a head (skin, face, hair) with its box at (hx, hy). view: "f" | "b" | "s". */
function head(B, hx, hy, view, P, { hair = true, shadowRows = 0 } = {}) {
  const sh = new Shape();
  const face = view === "f" ? FACE_F : view === "b" ? FACE_B : FACE_S;
  stamp(B, hx, hy, face, skinPal(P), sh);
  if (shadowRows) {
    // the brim of a hat shades the brow and eyes
    const dark = skinPal(P, 1);
    stamp(B, hx, hy, face.map((r, j) => (j < shadowRows ? r : r.replace(/./g, "."))), dark);
    stamp(B, hx, hy, face.map((r, j) => (j < shadowRows ? r.replace(/[^ewv]/g, ".") : r.replace(/./g, "."))), skinPal(P));
  }
  if (hair) {
    const hh = HAIRS[P.hairStyle][view];
    stamp(B, hx, hy + hh.y, hh.rows, hairPal(P.hair), sh);
  }
  if (P.beard && view !== "b") {
    const bp = hairPal(P.hair);
    if (view === "f") stamp(B, hx, hy + 11, [
      "..j.........i...",
      "..jj.kjjjji.ii..",
      "...jjj.ii.jii...",
      "....ijjjjiih....",
      ".....hiiihh.....",
    ], bp, sh);
    else stamp(B, hx, hy + 10, [
      "........j.......",
      "........jj...j..",
      ".........jjjjih.",
      "..........jiih..",
      "...........hh...",
    ], bp, sh);
  }
  return sh;
}

// ---- headwear ------------------------------------------------------------------------------------------

function helmet(B, hx, hy, view) {
  const S = PAL.steel;
  const dome = new Shape().spans(hy - 2, [[7, 8], [5, 10], [3, 12], [2, 13], [1, 14], [0, 15], [0, 15], [0, 15], [0, 15]].map(([a, b]) => [hx + a, hx + b]));
  if (view === "s") dome.span(hy + 5, hx + 15, hx + 15).span(hy + 6, hx + 15, hx + 15);
  paint(B, dome, S, { ls: 4, ss: 4, mod: (x, y, t) => (x - hx === 4 && y - hy < 4 && y - hy >= 0 ? 4 : t) });
  // the rim band with rivets
  const rim = new Shape().rect(hx - 1, hy + 6, 18, 2);
  if (view === "s") rim.rect(hx + 16, hy + 6, 1, 2);
  paint(B, rim, S, { base: 1, ls: 3, ss: 4, mod: (x, y, t) => ((x - hx) % 4 === 1 && y === hy + 6 ? 3 : t) });
  if (view === "f") paint(B, new Shape().rect(hx + 7, hy + 8, 2, 3), S, { base: 2, ls: 1, ss: 1, sep: 0.8 });
  if (view === "s") paint(B, new Shape().rect(hx + 15, hy + 8, 1, 3), S, { base: 2 });
  if (view === "b") paint(B, new Shape().rect(hx + 1, hy + 8, 14, 3).span(hy + 11, hx + 2, hx + 13), PAL.mail, { mod: (x, y, t) => t - ((y & 1) ^ (x & 1) ? 1 : 0) });
}

function strawHat(B, hx, hy, view, band) {
  const S = PAL.straw;
  const weave = (x, y, t) => t + (((x + 2 * y) & 3) === 0 ? 1 : 0);
  if (view === "s") {
    paint(B, new Shape().ell(hx + 7.5, hy + 4, 11.5, 2.2), S, { ls: 6, ss: 6, mod: weave });
    const crown = new Shape().ell(hx + 6.5, hy + 2, 5.5, 3.9).clip((x, y) => y <= hy + 3);
    paint(B, crown, S, { ls: 3, ss: 3, mod: weave });
    paint(B, new Shape().rect(hx + 1, hy + 2, 12, 2).clip((x, y) => crown.has(x, y)), band, { base: 2, sep: 0.8 });
    return;
  }
  paint(B, new Shape().ell(hx + 8, hy + 4.5, 11.8, 3.2), S, { ls: 7, ss: 7, mod: weave });
  const crown = new Shape().ell(hx + 8, hy + 2.2, 5.5, 4.1).clip((x, y) => y <= hy + 4);
  paint(B, crown, S, { ls: 3, ss: 3, mod: weave, sep: 0.78 });
  paint(B, new Shape().rect(hx + 2, hy + 3, 12, 2).clip((x, y) => crown.has(x, y)), band, { base: 2 });
}

function featherHat(B, hx, hy, view, P) {
  const F = P.hatRamp, plume = P.plume;
  if (view === "s") {
    paint(B, new Shape().ell(hx + 7.5, hy + 3.6, 10, 2), F, { ls: 5, ss: 5 });
    const crown = new Shape().spans(hy - 2, [[3, 10], [2, 11], [2, 11], [2, 11], [2, 11], [2, 11]].map(([a, b]) => [hx + a, hx + b]));
    paint(B, crown, F, { ls: 3, ss: 3, sep: 0.8 });
    paint(B, new Shape().rect(hx + 2, hy + 1, 10, 2), PAL.gold, { base: 2 });
    // the plume sweeps back over the crown and droops behind
    const pl = new Shape().spans(hy - 2, [[2, 6], [0, 7], [-2, 2], [-3, 0], [-4, -2], [-4, -3]].map(([a, b]) => a !== undefined && [hx + a, hx + b]));
    paint(B, pl, plume, { ls: 2, ss: 1, sep: 0.8 });
    return;
  }
  paint(B, new Shape().ell(hx + 8, hy + 4, 11, 2.6), F, { ls: 6, ss: 6 });
  const crown = new Shape().spans(hy - 2, [[4, 11], [3, 12], [3, 12], [3, 12], [3, 12], [3, 12]].map(([a, b]) => [hx + a, hx + b]));
  paint(B, crown, F, { ls: 3, ss: 3, sep: 0.8 });
  paint(B, new Shape().rect(hx + 3, hy + 1, 10, 2), PAL.gold, { base: 2 });
  // plume tucked in the band on the right, curling over the brim
  const side = view === "b" ? -1 : 1;
  const pts = [[10, 13], [10, 15], [11, 16], [12, 17], [13, 18], [14, 19], [15, 19]];
  const pl = new Shape();
  pts.forEach(([a, b], j) => { const y = hy - 2 + j; if (side > 0) pl.span(y, hx + a, hx + b); else pl.span(y, hx + 15 - b, hx + 15 - a); });
  paint(B, pl, plume, { ls: 2, ss: 1, sep: 0.8 });
}

function headscarf(B, hx, hy, view, ramp) {
  // a printed cloth: small light dots on a loose grid
  const dots = (x, y, t, d) => (d.dl > 0 && d.dr > 0 && d.dt > 0 && d.db > 0 && ((y - hy) & 1) === 0 && ((x - hx) + (y - hy)) % 4 === 0 ? t + 2 : t);
  if (view === "f") {
    const s = new Shape().ell(hx + 8, hy + 4, 8.6, 5.4).clip((x, y) => y <= hy + 6);
    s.rect(hx - 1, hy + 4, 3, 7).rect(hx + 14, hy + 4, 3, 7);
    s.span(hy + 11, hx, hx + 2).span(hy + 11, hx + 13, hx + 15).span(hy + 12, hx + 1, hx + 3).span(hy + 12, hx + 12, hx + 14);
    paint(B, s, ramp, { ls: 4, ss: 4, mod: (x, y, t, d) => (y === hy + 6 && x > hx + 1 && x < hx + 14 ? t - 1 : dots(x, y, t, d)) });
    // tied under the chin
    paint(B, new Shape().span(hy + 13, hx + 4, hx + 11).span(hy + 14, hx + 6, hx + 9).span(hy + 15, hx + 6, hx + 7).span(hy + 15, hx + 9, hx + 9), ramp, { base: 2, ls: 2, ss: 2, sep: 0.75 });
  } else if (view === "b") {
    const s = new Shape().ell(hx + 8, hy + 5, 8.6, 6.6).clip((x, y) => y <= hy + 11);
    const kx = hx + 8, ky = hy + 11;
    paint(B, s, ramp, { ls: 4, ss: 4, mod: (x, y, t, d) => {
      const fx = Math.abs(x + 0.5 - kx), fy = ky - y;
      return (fy > 1 && fy < 7 && (Math.abs(fx - fy * 0.75) < 0.5 || Math.abs(fx - fy * 0.25) < 0.4)) ? t - 1 : dots(x, y, t, d);
    } });
    // knot and tails at the nape
    paint(B, new Shape().ell(hx + 8, hy + 11.5, 2.2, 1.6), ramp, { base: 2, sep: 0.75 });
    paint(B, new Shape().limb(hx + 6, hy + 13, hx + 5, hy + 16, 2), ramp, { base: 2, ls: 1, ss: 1 });
    paint(B, new Shape().limb(hx + 9, hy + 13, hx + 10, hy + 15, 2), ramp, { base: 1, ls: 1, ss: 1 });
  } else {
    const s = new Shape().ell(hx + 7, hy + 4.5, 8, 5.6).clip((x, y) => y <= hy + 7 && !(x > hx + 10 && y > hy + 5));
    s.rect(hx + 1, hy + 6, 6, 4).span(hy + 10, hx + 6, hx + 8).span(hy + 11, hx + 8, hx + 10).span(hy + 12, hx + 9, hx + 11);
    paint(B, s, ramp, { ls: 4, ss: 4, mod: dots });
    paint(B, new Shape().ell(hx + 1.5, hy + 10.5, 2, 1.6).limb(hx, hy + 12, hx - 1, hy + 15, 2), ramp, { base: 2, ls: 1, ss: 1 });
  }
}

function hood(B, hx, hy, view, ramp) {
  const fold = (x, y, t, d) => t - ((x - hx) % 5 === 2 && d.dt > 3 && d.db > 0 ? 1 : 0);
  if (view === "f") {
    const s = new Shape().ell(hx + 8, hy + 6.5, 9.2, 8).clip((x, y) => y <= hy + 14);
    const face = new Shape().ell(hx + 8, hy + 9.8, 6.2, 6.2).clip((x, y) => y <= hy + 14);
    s.cut(face);
    paint(B, s, ramp, { ls: 4, ss: 4, mod: (x, y, t) => (face.has(x - 1, y) || face.has(x + 1, y) || face.has(x, y + 1) ? 1 : t) });
  } else if (view === "b") {
    const s = new Shape().ell(hx + 8, hy + 6.5, 9.2, 8).clip((x, y) => y <= hy + 14).span(hy - 2, hx + 7, hx + 8);
    paint(B, s, ramp, { ls: 5, ss: 5, mod: (x, y, t, d) => (x === hx + 8 && y > hy && d.db > 1 ? t - 1 : x === hx + 7 && y > hy && d.db > 1 ? t + 1 : t) });
  } else {
    const s = new Shape().ell(hx + 6.5, hy + 6.5, 8.6, 8).clip((x, y) => y <= hy + 14).span(hy - 3, hx - 1, hx).span(hy - 2, hx - 2, hx + 2).span(hy - 1, hx - 2, hx + 4);
    const face = new Shape().ell(hx + 13.5, hy + 9.8, 4.4, 6);
    s.cut(face);
    paint(B, s, ramp, { ls: 4, ss: 3, mod: (x, y, t, d) => (face.has(x + 1, y) ? 1 : fold(x, y, t, d)) });
  }
}

/** The hood's short cape over the shoulders, drawn before the head. */
function capelet(B, top, view, ramp) {
  const s = new Shape();
  if (view === "s") {
    [[11, 19], [10, 20], [9, 20], [9, 21], [9, 21], [10, 20]].forEach(([a, b], j) => s.span(top - 1 + j, a, b));
  } else {
    [[9, 22], [8, 23], [7, 24], [6, 25], [6, 25], [7, 24]].forEach(([a, b], j) => s.span(top - 1 + j, a, b));
  }
  paint(B, s, ramp, { ls: 3, ss: 4, sep: 0.75, mod: (x, y, t, d) => (d.db === 0 ? t + 1 : (x === 12 || x === 19) && d.dt > 1 ? t - 1 : t) });
}

// ---- poses ---------------------------------------------------------------------------------------------

function pose(frame) {
  const walk = frame < 4;
  return {
    walk,
    bob: walk ? [0, -1, 0, -1][frame] : [0, 1][frame - 4],
    // front/back: lift of [viewer-left leg, viewer-right leg]
    lift: walk ? [[0, 2], [0, 1], [2, 0], [1, 0]][frame] : [0, 0],
    // front/back: arm swing, +1 means the viewer-left arm reaches forward (longer)
    arm: walk ? [1, 0, -1, 0][frame] : 0,
    // side: foot offsets and lifts for the near and far leg
    near: walk ? [3, 0, -3, 1][frame] : 1,
    far: walk ? [-3, 1, 3, 0][frame] : -1,
    nearLift: walk ? [0, 0, 0, 2][frame] : 0,
    farLift: walk ? [0, 2, 0, 0][frame] : 0,
    sideArm: walk ? [-2, 0, 2, 0][frame] : 0,
    hem: walk ? [1, 0, -1, 0][frame] : 0,
  };
}

// ---- bodies: front and back ----------------------------------------------------------------------------

function legsFB(B, g, P, { pants, boots, bootH = 4, x = [11, 17] }) {
  const hipY = 30 + g.bob;
  x.forEach((lx, i) => {
    const bot = GROUND - g.lift[i];
    const bootTop = bot - bootH + 1;
    if (bootTop > hipY) paint(B, new Shape().rect(lx, hipY, 4, bootTop - hipY), pants, { ls: 1, ss: 1, bottom: false });
    const bt = new Shape().rect(lx, bootTop, 4, bootH);
    bt.add(i === 0 ? lx - 1 : lx + 4, bot); // toe flare
    paint(B, bt, boots, { ls: 1, ss: 1, sep: 0.8 });
  });
}

function armFB(B, side, g, P, { sleeve, cuff, len = 7, swing = 0, rolled = false, glove, x: ax }) {
  const top = 18 + g.bob;
  const L = len + swing;
  const x = ax ?? (side < 0 ? 7 : 22);
  // a forward-swinging arm brings its forearm in toward the body
  const inn = swing > 0 ? (side < 0 ? 1 : -1) : 0;
  const ox = (r) => (r >= Math.ceil(L / 2) ? inn : 0);
  const sh = new Shape().span(top, side < 0 ? x + 1 : x, side < 0 ? x + 2 : x + 1);
  for (let r = 0; r < L; r++) sh.rect(x + ox(r), top + 1 + r, 3, 1);
  const skinR = P.skin.r.concat([P.skin.r[3]]);
  if (rolled) {
    const fore = new Shape();
    for (let r = 3; r < L; r++) fore.rect(x + ox(r), top + 1 + r, 3, 1);
    paint(B, fore, skinR, { ls: 1, ss: 1, base: 2, sep: 0.85 });
    const up = new Shape().span(top, side < 0 ? x + 1 : x, side < 0 ? x + 2 : x + 1).rect(x, top + 1, 3, 3);
    paint(B, up, sleeve, { ls: 1, ss: 1, sep: true });
    paint(B, new Shape().rect(x + ox(3), top + 4, 3, 1), sleeve, { base: 3, ls: 1, ss: 1 });
  } else {
    paint(B, sh, sleeve, { ls: 1, ss: 1, sep: true });
    if (cuff) paint(B, new Shape().rect(x + ox(L - 1), top + L, 3, 1), cuff, { base: 2, ls: 1, ss: 1 });
  }
  const hy = top + 1 + L, hx = x + ox(L);
  const hs = new Shape().rect(hx, hy, 3, 2).del(side < 0 ? hx : hx + 2, hy + 1);
  paint(B, hs, glove || skinR, { ls: 1, ss: 1, base: 2 });
  return { hx: hx + 1, hy };
}

/** Torso block, rounded at the shoulders. */
const torsoFB = (top, bot = 29, x0 = 10, x1 = 21) => new Shape().span(top, x0 + 1, x1 - 1).rect(x0, top + 1, x1 - x0 + 1, bot - top);

function emblem(B, cx, cy, ramp) {
  stamp(B, cx - 1, cy, [".g.", "gGg", ".g."], { g: ramp[2], G: ramp[4] });
}

function drawFB(B, kind, g, P, back) {
  const top = 18 + g.bob, hipY = 30 + g.bob, hx = 8, hy = 4 + g.bob;
  const view = back ? "b" : "f";
  const Lv = P.livery;
  const swingL = back ? -g.arm : g.arm;

  // things carried behind the body
  if (kind === "farmer" && P.prop === "sack" && !back) paint(B, new Shape().ell(24.5, top - 1, 4.2, 5), PAL.burlap, { ls: 2, ss: 3 });
  if (kind === "guard") {
    const sx = back ? 25 : 6;
    paint(B, new Shape().rect(sx, 6 + g.bob, 1, GROUND - 6 - g.bob - 1), PAL.wood, { ls: 0, ss: 0, base: 2, mod: (x, y, t) => t + ((y & 3) === 0 ? 1 : 0) });
  }

  if (kind === "noble" && P.gown) {
    // gown: feet peek from under the hem
    legsFB(B, g, P, { pants: PAL.boot, boots: PAL.boot, bootH: 2, x: [12, 16] });
  } else if (kind === "noble") {
    legsFB(B, g, P, { pants: PAL.white, boots: PAL.boot, bootH: 6 });
  } else if (kind === "villager" && P.skirt) {
    legsFB(B, g, P, { pants: P.pants, boots: PAL.leather, bootH: 2, x: [12, 16] });
  } else {
    legsFB(B, g, P, { pants: P.pants, boots: kind === "guard" ? PAL.leather : PAL.boot, bootH: kind === "guard" ? 4 : 3 });
  }

  const tor = torsoFB(top, 29 + g.bob);
  if (kind === "guard") {
    paint(B, tor, PAL.mail, { mod: (x, y, t) => t - (((y + (x >> 1)) & 1) ? 1 : 0) });
    // mail skirt below the tabard
    paint(B, new Shape().rect(10, hipY, 12, 3), PAL.mail, { mod: (x, y, t) => t - (((y + (x >> 1)) & 1) ? 1 : 0) });
    const tab = new Shape().span(top + 1, 12, 19).rect(11, top + 2, 10, 13);
    tab.span(top + 15, 12, 14).span(top + 15, 17, 19);
    paint(B, tab, Lv, { base: 3, ls: 2, ss: 3, sep: 0.8, mod: (x, y, t, d) => (d.dl === 0 || d.dr === 0 ? 1 : t) });
    if (!back) emblem(B, 16, top + 4, PAL.gold);
    paint(B, new Shape().rect(10, top + 9, 12, 2), PAL.leather, { base: 2, ls: 3, ss: 3, sep: 0.8 });
    if (!back) paint(B, new Shape().rect(15, top + 9, 2, 2), PAL.gold, { base: 3, ls: 1, ss: 1 });
  } else if (kind === "villager") {
    paint(B, tor, Lv, { base: 3 });
    if (P.skirt) {
      const sk = new Shape();
      for (let j = 0; j < 9; j++) sk.span(top + 10 + j, 10 - (j >> 2), 21 + (j >> 2));
      paint(B, sk, Lv, { base: 2, ls: 3, ss: 3, sep: 0.8 });
    } else paint(B, new Shape().rect(10, hipY, 12, 3), Lv, { base: 2, ls: 3, ss: 3 });
    if (!back) {
      const ap = new Shape().rect(12, top + 3, 8, 5);
      for (let j = 0; j < (P.skirt ? 10 : 8); j++) ap.span(top + 8 + j, 11, 20);
      paint(B, ap, PAL.linen, { base: 3, ls: 2, ss: 3, sep: 0.75 });
      // straps
      paint(B, new Shape().rect(12, top, 1, 3).rect(19, top, 1, 3), PAL.linen, { base: 2, ls: 0, ss: 0 });
      paint(B, new Shape().rect(11, top + 8, 10, 1), PAL.linen, { base: 1, ls: 2, ss: 2 });
    } else {
      paint(B, new Shape().rect(10, top + 8, 12, 1), PAL.linen, { base: 1, ls: 2, ss: 2 });
      paint(B, new Shape().ell(16, top + 8.5, 1.6, 1).rect(14, top + 9, 1, 4).rect(17, top + 9, 1, 3), PAL.linen, { base: 2, ls: 1, ss: 1 });
    }
  } else if (kind === "farmer") {
    paint(B, tor, PAL.linen, { base: 2 });
    paint(B, new Shape().rect(10, hipY, 12, 2), P.pants, { base: 2 });
    // open vest in livery
    const vest = new Shape().rect(10, top + 1, 5, 10).rect(17, top + 1, 5, 10).span(top, 11, 13).span(top, 18, 20);
    if (back) vest.rect(15, top + 1, 2, 10).span(top, 14, 17);
    paint(B, vest, Lv, { base: 3, ls: 2, ss: 2, sep: 0.8 });
    if (!back) paint(B, new Shape().span(top, 13, 18).span(top + 1, 14, 17).span(top + 2, 15, 16), P.trimRamp, { base: 3, ls: 2, ss: 2 });
    paint(B, new Shape().rect(10, top + 10, 12, 1), PAL.burlap, { base: 1, ls: 3, ss: 3 });
    if (P.prop === "sack" && !back) paint(B, new Shape().limb(20, top, 12, top + 9, 1), PAL.burlap, { base: 1, ls: 0, ss: 0 });
  } else if (kind === "noble") {
    if (P.gown) {
      paint(B, tor, Lv, { base: 3 });
      const sk = new Shape();
      for (let j = 0; j <= GROUND - 1 - hipY + 2; j++) {
        const y = hipY - 2 + j, sp = Math.min(4, j >> 1) + (j > 8 ? 1 : 0);
        sk.span(y, 10 - sp + (y > GROUND - 3 ? g.hem : 0), 21 + sp + (y > GROUND - 3 ? g.hem : 0));
      }
      paint(B, sk, Lv, { base: 3, ls: 4, ss: 4, sep: 0.8, mod: (x, y, t, d) => (d.db === 0 ? 1 : d.db === 1 ? 4 : t - ((x & 3) === 1 && d.db > 2 && d.dt > 2 ? 1 : 0)) });
      if (!back) paint(B, new Shape().rect(14, top + 1, 4, 9).span(top + 10, 15, 16), PAL.gold, { base: 2, ls: 1, ss: 1, mod: (x, y, t) => t + ((y + x) & 1 ? -1 : 1) });
      paint(B, new Shape().rect(10, top + 9, 12, 1), PAL.gold, { base: 2, ls: 2, ss: 2 });
    } else {
      // coat skirts
      const sk = new Shape();
      for (let j = 0; j < 7; j++) sk.span(hipY - 1 + j, 10 - (j >> 2) + (j > 4 ? g.hem : 0), 21 + (j >> 2) + (j > 4 ? g.hem : 0));
      if (!back) sk.clip((x, y) => !(x >= 14 && x <= 17 && y >= hipY));
      if (back) sk.clip((x, y) => !(x === 16 && y >= hipY + 1));
      paint(B, sk, Lv, { base: 3, ls: 3, ss: 3, sep: 0.8, mod: (x, y, t, d) => (d.db === 0 ? 4 : t) });
      paint(B, tor, Lv, { base: 3 });
      if (!back) {
        paint(B, new Shape().rect(14, top + 1, 4, 10), P.trimRamp, { base: 2, ls: 1, ss: 1, sep: 0.85 });
        for (const y of [top + 4, top + 6, top + 8]) B.set(15, y, PAL.gold[3]), B.set(16, y, PAL.gold[2]);
        paint(B, new Shape().span(top, 14, 17).rect(14, top + 1, 4, 2).span(top + 3, 15, 16), PAL.white, { base: 3, ls: 1, ss: 1 });
        // gold edging on the lapels
        paint(B, new Shape().rect(13, top + 1, 1, 10).rect(18, top + 1, 1, 10), PAL.gold, { base: 2, ls: 0, ss: 0 });
      }
      paint(B, new Shape().rect(10, top + 9, 12, 1), P.trimRamp, { base: 1, ls: 3, ss: 3 });
    }
  }

  // arms
  const armOpt = (sw) => {
    if (kind === "guard") return { sleeve: PAL.mail, glove: PAL.steel, swing: sw };
    if (kind === "farmer") return { sleeve: PAL.linen, rolled: true, swing: sw };
    if (kind === "noble") return { sleeve: Lv, cuff: PAL.white, swing: sw };
    return { sleeve: Lv, swing: sw };
  };
  const spearSide = back ? 1 : -1;
  for (const side of [-1, 1]) {
    const sw = kind === "guard" && side === spearSide ? 0 : side < 0 ? swingL : -swingL;
    const o = armOpt(sw);
    if (kind === "guard" && side === spearSide) o.len = 5;
    const hnd = armFB(B, side, g, P, o);
    if (kind === "guard" && side === spearSide) {
      // the hand grips the shaft; the spearhead rides above
      const sx = back ? 25 : 6;
      paint(B, new Shape().rect(back ? hnd.hx - 1 : hnd.hx - 2, hnd.hy - 1, 4, 3).del(back ? hnd.hx + 2 : hnd.hx - 2, hnd.hy + 1), PAL.steel, { base: 2, ls: 1, ss: 1, sep: 0.8 });
      const tip = new Shape().spans(2 + g.bob, [[sx, sx], [sx - 1, sx + 1], [sx - 1, sx + 1], [sx - 1, sx + 1], [sx, sx]]);
      paint(B, tip, PAL.steel, { base: 3, ls: 1, ss: 1 });
      paint(B, new Shape().rect(sx - 1, 7 + g.bob, 3, 1), PAL.livery ? Lv : PAL.wood, { base: 3, ls: 1, ss: 1 });
    }
  }
  if (kind === "guard") {
    // steel pauldrons
    for (const side of [-1, 1]) paint(B, new Shape().ell(side < 0 ? 9 : 22, top + 1.2, 3, 2.2), PAL.steel, { ls: 2, ss: 2, sep: 0.8 });
  }
  if (kind === "noble" && !P.gown) for (const side of [-1, 1]) paint(B, new Shape().rect(side < 0 ? 7 : 22, top + 7 + (side < 0 ? swingL : -swingL), 3, 1), P.trimRamp, { base: 2, ls: 1, ss: 1 });

  if (kind === "villager" && P.headwear === "hood") capelet(B, top, view, P.scarfRamp);

  // head and headwear
  const brim = kind === "farmer" ? 8 : kind === "noble" ? 7 : 0;
  const longHair = P.hairStyle === 1;
  const hd = head(B, hx, hy, view, P, { shadowRows: brim, hair: !(kind === "villager" && P.headwear === "hood") || true });
  sep(B, hd, 0.7);
  if (longHair) {
    // keep the long tresses over the shoulders by redrawing the hair after the body
    stamp(B, hx, hy + HAIRS[1][view].y, HAIRS[1][view].rows, hairPal(P.hair));
  }
  if (kind === "guard") helmet(B, hx, hy, view);
  else if (kind === "farmer") strawHat(B, hx, hy, view, P.trimRamp);
  else if (kind === "noble") featherHat(B, hx, hy, view, P);
  else if (P.headwear === "scarf") headscarf(B, hx, hy, view, P.scarfRamp);
  else if (P.headwear === "hood") hood(B, hx, hy, view, P.scarfRamp);

  // carried in front
  if (kind === "farmer" && P.prop === "sack" && back) {
    paint(B, new Shape().ell(16, top + 6, 6, 6.5), PAL.burlap, { ls: 3, ss: 4, sep: 0.8 });
    paint(B, new Shape().ell(16, top - 0.5, 2, 1.5), PAL.burlap, { base: 1 });
  }
  if (kind === "farmer" && P.prop === "basket") basketFB(B, back ? 4 : 21, top + 9, P);
}

function basketFB(B, x, y, P) {
  paint(B, new Shape().span(y - 3, x + 2, x + 4).add(x + 1, y - 2).add(x + 5, y - 2).add(x + 1, y - 1).add(x + 5, y - 1), PAL.wicker, { base: 2, ls: 0, ss: 0 });
  // produce
  paint(B, new Shape().ell(x + 2.2, y, 1.5, 1.3), P.produce[0], { base: 2, ls: 1, ss: 1, spec: true });
  paint(B, new Shape().ell(x + 4.6, y + 0.2, 1.5, 1.3), P.produce[1], { base: 2, ls: 1, ss: 1, spec: true });
  const b = new Shape().span(y + 1, x, x + 6).span(y + 2, x, x + 6).span(y + 3, x, x + 6).span(y + 4, x + 1, x + 5);
  paint(B, b, PAL.wicker, { ls: 2, ss: 2, sep: 0.8, mod: (X, Y, t) => t + (((X + Y) & 1) ? 0 : 1) - (Y === y + 1 ? -1 : 0) });
}

// ---- bodies: side view (facing right) ------------------------------------------------------------------

function legSide(B, foot, lift, hipY, pants, boots, bootH, far) {
  const bot = GROUND - lift;
  const shift = far ? -1 : 0;
  const leg = new Shape().limb(13 + shift, hipY, 13 + shift + foot, bot - bootH, 4);
  paint(B, leg, pants, { ls: 1, ss: 1, shift: far ? -1 : 0, bottom: false });
  const bt = new Shape().rect(13 + shift + foot, bot - bootH + 1, 4, bootH).span(bot, 13 + shift + foot, 18 + shift + foot).span(bot - 1, 13 + shift + foot, 17 + shift + foot);
  paint(B, bt, boots, { ls: 1, ss: 1, shift: far ? -1 : 0, sep: 0.8 });
}

function armSide(B, g, P, sw, o, far) {
  const top = 18 + g.bob;
  const len = o.len ?? 7;
  const x0 = far ? 13 : 14;
  const arm = new Shape().rect(x0, top, 3, 2).limb(x0, top + 1, x0 + sw, top + len, 3);
  const skinR = P.skin.r.concat([P.skin.r[3]]);
  if (o.rolled) {
    paint(B, new Shape().limb(x0, top + 4, x0 + sw, top + len, 3), skinR, { ls: 1, ss: 1, shift: far ? -1 : 0, sep: far ? 0 : 0.8 });
    paint(B, new Shape().rect(x0, top, 3, 4), o.sleeve, { ls: 1, ss: 1, shift: far ? -1 : 0, sep: far ? 0 : 0.7 });
  } else paint(B, arm, o.sleeve, { ls: 1, ss: 1, shift: far ? -1 : 0, sep: far ? 0 : 0.7 });
  const hx = x0 + sw, hy = top + len + 1;
  if (o.cuff) paint(B, new Shape().rect(hx, hy - 1, 3, 1), o.cuff, { base: 2, ls: 1, ss: 1 });
  paint(B, new Shape().rect(hx, hy, 3, 2).del(hx + 2, hy + 1), o.glove || skinR, { ls: 1, ss: 1, shift: far ? -1 : 0 });
  return { hx, hy };
}

function drawSide(B, kind, g, P) {
  const top = 18 + g.bob, hipY = 30 + g.bob, hx = 8, hy = 4 + g.bob;
  const Lv = P.livery;
  const armOpt = () => {
    if (kind === "guard") return { sleeve: PAL.mail, glove: PAL.steel };
    if (kind === "farmer") return { sleeve: PAL.linen, rolled: true };
    if (kind === "noble") return { sleeve: Lv, cuff: PAL.white };
    return { sleeve: Lv };
  };

  if (kind === "farmer" && P.prop === "sack") paint(B, new Shape().ell(9.5, top + 4, 4.5, 6), PAL.burlap, { ls: 2, ss: 3 });
  if (kind === "guard") paint(B, new Shape().rect(25, 6 + g.bob, 1, GROUND - 7 - g.bob), PAL.wood, { ls: 0, ss: 0, base: 2, mod: (x, y, t) => t + ((y & 3) === 0 ? 1 : 0) });
  if (kind === "farmer" && P.prop === "basket") basketFB(B, 7, top + 9, P);

  // far side
  armSide(B, g, P, -g.sideArm, armOpt(), true);
  let pants = P.pants, boots = kind === "guard" ? PAL.leather : PAL.boot, bootH = kind === "guard" ? 4 : 3;
  if (kind === "noble" && !P.gown) { pants = PAL.white; bootH = 6; }
  if ((kind === "noble" && P.gown) || (kind === "villager" && P.skirt)) { pants = PAL.boot; bootH = 2; }
  legSide(B, g.far, g.farLift, hipY, pants, boots, bootH, true);
  legSide(B, g.near, g.nearLift, hipY, pants, boots, bootH, false);

  const tor = new Shape().span(top, 12, 18).rect(11, top + 1, 9, 11 + 0);
  if (kind === "guard") {
    paint(B, tor, PAL.mail, { mod: (x, y, t) => t - (((y + (x >> 1)) & 1) ? 1 : 0) });
    paint(B, new Shape().rect(11, hipY, 9, 3), PAL.mail, { mod: (x, y, t) => t - (((y + (x >> 1)) & 1) ? 1 : 0) });
    const tab = new Shape().rect(12, top + 1, 8, 15);
    paint(B, tab, Lv, { base: 3, ls: 2, ss: 2, sep: 0.8, mod: (x, y, t, d) => (d.dr === 0 || d.db === 0 ? 1 : t) });
    paint(B, new Shape().rect(11, top + 9, 9, 2), PAL.leather, { base: 2, ls: 3, ss: 3, sep: 0.8 });
  } else if (kind === "villager") {
    paint(B, tor, Lv, { base: 3 });
    const sk = new Shape();
    const rows = P.skirt ? 9 : 3;
    for (let j = 0; j < rows; j++) sk.span(top + 10 + j, 11 - (j >> 2) + (j > 5 ? g.hem : 0), 19 + (j >> 2) + (j > 5 ? g.hem : 0));
    paint(B, sk, Lv, { base: 2, ls: 3, ss: 3, sep: 0.8 });
    const ap = new Shape().rect(19, top + 3, 1, 6);
    for (let j = 0; j < (P.skirt ? 9 : 7); j++) { const e = (P.skirt ? 19 + (j >> 2) + (j > 5 ? g.hem : 0) : 19 + (j > 4 ? 1 : 0)); ap.span(top + 9 + j, e - 1, e); }
    paint(B, ap, PAL.linen, { base: 2, ls: 1, ss: 0, sep: 0.75 });
    paint(B, new Shape().rect(12, top, 1, 1).limb(13, top + 1, 18, top + 3, 1), PAL.linen, { base: 1, ls: 0, ss: 0 });
    paint(B, new Shape().rect(11, top + 9, 9, 1), PAL.linen, { base: 1, ls: 2, ss: 2 });
    paint(B, new Shape().rect(10, top + 9, 1, 1).add(10, top + 10).add(9, top + 9), PAL.linen, { base: 1, ls: 0, ss: 0 });
  } else if (kind === "farmer") {
    paint(B, tor, PAL.linen);
    paint(B, new Shape().rect(11, hipY, 9, 2), P.pants);
    paint(B, new Shape().span(top, 12, 17).rect(11, top + 1, 7, 10), Lv, { base: 3, ls: 2, ss: 2, sep: 0.8 });
    paint(B, new Shape().span(top, 17, 19).span(top + 1, 18, 19), P.trimRamp, { base: 3, ls: 1, ss: 1 });
    paint(B, new Shape().rect(11, top + 10, 9, 1), PAL.burlap, { base: 1, ls: 3, ss: 3 });
  } else if (kind === "noble") {
    if (P.gown) {
      paint(B, tor, Lv, { base: 3 });
      const sk = new Shape();
      for (let j = 0; j <= GROUND - hipY + 2; j++) {
        const y = hipY - 2 + j, sp = Math.min(4, j >> 1) + (j > 8 ? 1 : 0), h = y > GROUND - 4 ? g.hem : 0;
        sk.span(y, 11 - sp + h, 19 + sp + h + (j > 4 ? 1 : 0));
      }
      paint(B, sk, Lv, { base: 3, ls: 4, ss: 4, sep: 0.8, mod: (x, y, t, d) => (d.db === 0 ? 1 : d.db === 1 ? 4 : t - ((x & 3) === 1 && d.db > 2 && d.dt > 2 ? 1 : 0)) });
      paint(B, new Shape().rect(11, top + 9, 9, 1), PAL.gold, { base: 2, ls: 2, ss: 2 });
    } else {
      const sk = new Shape();
      for (let j = 0; j < 7; j++) sk.span(hipY - 1 + j, 10 - (j >> 1) + (j > 3 ? g.hem : 0), 18 + (j > 3 ? g.hem : 0));
      paint(B, sk, Lv, { base: 3, ls: 3, ss: 3, sep: 0.8, mod: (x, y, t, d) => (d.db === 0 ? 4 : t) });
      paint(B, tor, Lv, { base: 3 });
      paint(B, new Shape().rect(19, top + 1, 1, 10), PAL.gold, { base: 2, ls: 0, ss: 0 });
      paint(B, new Shape().span(top, 18, 19).rect(19, top + 1, 2, 2), PAL.white, { base: 3, ls: 1, ss: 1 });
      paint(B, new Shape().rect(11, top + 9, 8, 1), P.trimRamp, { base: 1, ls: 3, ss: 3 });
    }
  }

  if (kind === "villager" && P.headwear === "hood") capelet(B, top, "s", P.scarfRamp);

  // head
  const brim = kind === "farmer" ? 8 : kind === "noble" ? 7 : 0;
  const hd = head(B, hx, hy, "s", P, { shadowRows: brim });
  sep(B, hd, 0.7);
  if (kind === "guard") helmet(B, hx, hy, "s");
  else if (kind === "farmer") strawHat(B, hx, hy, "s", P.trimRamp);
  else if (kind === "noble") featherHat(B, hx, hy, "s", P);
  else if (P.headwear === "scarf") headscarf(B, hx, hy, "s", P.scarfRamp);
  else if (P.headwear === "hood") hood(B, hx, hy, "s", P.scarfRamp);

  // near arm last
  if (kind === "guard") {
    // arm bent forward, the fist round the upright shaft
    const arm = new Shape().rect(14, top, 3, 5).rect(15, top + 5, 8, 2);
    paint(B, arm, PAL.mail, { ls: 1, ss: 1, sep: 0.7, mod: (x, y, t) => t - (((y + (x >> 1)) & 1) ? 1 : 0) });
    paint(B, new Shape().rect(23, top + 4, 3, 3).add(26, top + 5), PAL.steel, { base: 2, ls: 1, ss: 1, sep: 0.8 });
    paint(B, new Shape().ell(15.5, top + 1.2, 2.6, 2.2), PAL.steel, { ls: 2, ss: 2, sep: 0.8 });
    const sx = 25;
    paint(B, new Shape().spans(2 + g.bob, [[sx, sx], [sx - 1, sx + 1], [sx - 1, sx + 1], [sx - 1, sx + 1], [sx, sx]]), PAL.steel, { base: 3, ls: 1, ss: 1 });
    paint(B, new Shape().rect(sx - 1, 7 + g.bob, 3, 1), Lv, { base: 3, ls: 1, ss: 1 });
  } else {
    armSide(B, g, P, g.sideArm, armOpt(), false);
  }
  if (kind === "farmer" && P.prop === "sack") paint(B, new Shape().limb(11, top, 17, top + 9, 1), PAL.burlap, { base: 1, ls: 0, ss: 0 });
}

// ---- sheet -----------------------------------------------------------------------------------------------

function resolve(kind, { primary, dark, skin, seed }) {
  const R = rng(seed * 7 + NPC_KINDS.indexOf(kind) * 131 + 3);
  const pick = (a) => a[Math.floor(R() * a.length) % a.length];
  const livery = liveryRamp(primary, dark);
  const trimRamp = [shade(dark, 0.5), shade(dark, 0.75), dark, mix(dark, primary, 0.45), mix(dark, primary, 0.8)];
  const P = {
    livery, trimRamp,
    skin: SKIN[((skin % 4) + 4) % 4],
    hair: pick(HAIR),
    hairStyle: Math.floor(R() * 3),
    iris: pick(IRIS),
    pants: pick(PANTS),
    beard: false,
  };
  const r2 = R(), r3 = R();
  if (kind === "guard") { P.beard = r2 < 0.45; if (P.hairStyle === 1) P.hairStyle = 0; }
  if (kind === "farmer") { P.beard = r2 < 0.35; P.prop = r3 < 0.5 ? "sack" : "basket"; P.produce = [pick([["#3a0a0e", "#7a1418", "#b42a24", "#e05a40", "#ff9a7a"], ["#4a2a06", "#8a5010", "#c8801c", "#eeaa34", "#ffd47a"]]), ["#18320e", "#2c5418", "#467a24", "#6a9e34", "#9cc65a"]]; }
  if (kind === "villager") {
    P.skirt = r2 < 0.55;
    P.headwear = r3 < 0.4 ? "scarf" : r3 < 0.75 ? "hood" : "none";
    P.scarfRamp = P.headwear === "hood" ? P.trimRamp : pick([P.trimRamp, PAL.ochre, PAL.sage, P.livery]);
    if (P.headwear === "none" && P.skirt) P.hairStyle = 1;
  }
  if (kind === "noble") {
    P.gown = r2 < 0.5;
    if (P.gown) P.hairStyle = 1;
    else if (P.hairStyle === 1) P.hairStyle = 2;
    P.hatRamp = R() < 0.5 ? PAL.felt : P.trimRamp;
    P.plume = r3 < 0.6 ? PAL.white : [shade(primary, 0.6), dark, primary, livery[4], tint(primary, 0.55)];
  }
  return P;
}

/** One sheet: columns 0-3 a 4-frame walk cycle, columns 4-5 a 2-frame idle, for each facing row. */
export function buildNpcSheet(kind, { primary = "#a3222a", dark = "#5c1014", skin = 0, seed = 1 } = {}) {
  if (!NPC_KINDS.includes(kind)) kind = "villager";
  const P = resolve(kind, { primary, dark, skin, seed });
  const p = new Pix(W * NPC_COLS, H * NPC_ROWS);
  for (const dir of ["down", "up", "right"])
    for (let f = 0; f < NPC_COLS; f++) {
      const B = new Buf();
      const g = pose(f);
      if (dir === "right") drawSide(B, kind, g, P);
      else drawFB(B, kind, g, P, dir === "up");
      outline(B);
      const row = NPC_ROW[dir];
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const c = B.get(x, y);
          if (!c) continue;
          p.set(f * W + x, row * H + y, c);
          if (dir === "right") p.set(f * W + (W - 1 - x), NPC_ROW.left * H + y, c);
        }
    }
  const canvas = p.flush();
  return { canvas, tex: pixelTexture(canvas) };
}
