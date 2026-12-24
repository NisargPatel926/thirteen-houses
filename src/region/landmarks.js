// The landmarks: one builder to each name used in plan.js, standing in its own frame with its front to +z.
// b takes the masonry, f the fine work that only shows close to; c is the world being built (see places.js):
// c.spin for sails and wheels, c.fire for flames, c.tree for planting, c.beam for lighthouse beams.

import { M, shade } from "./mason.js";
import { wheel, barrel } from "./houses.js";

const WHITE = "#f0ebe0", PALE = "#d8d0c4", GREY = "#a8a29c", TEAL = "#3a8f8a", TIMBER = "#6a4830", GOLD = "#d8a83a", DARK = "#3a3640", BRICK = "#a8624a";
const TAU = Math.PI * 2;

const windows = (b, f, x0, x1, y, z, yaw, n, o = {}) => { for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; b.window(yaw % Math.PI === 0 ? x0 + (x1 - x0) * t : z, y, yaw % Math.PI === 0 ? z : x0 + (x1 - x0) * t, yaw, { fine: f, seed: (k * 53 + Math.floor(y * 31)) % 250, ...o }); } };
/** A square tower: storeys of windows, a parapet, and a pointed roof if given one. */
function tower(b, f, x, y, z, w, h, { wall = WHITE, m = M.stone, roof, rh = w * 1.2, teeth = true, rows = Math.floor(h / 4) } = {}) {
  b.box(x, y - 1, z, w, h + 1, w, m, wall); b.box(x, y - 1, z, w + 0.7, 1.9, w + 0.7, M.stone, shade(wall, 0.8));
  for (let s = 0; s < rows; s++) for (const a of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) b.window(x + Math.round(Math.sin(a)) * w / 2, y + 3 + s * 4, z + Math.round(Math.cos(a)) * w / 2, a, { w: 0.6, h: 1.4, fine: f, seed: (s * 71 + 40) % 250 });
  b.box(x, y + h, z, w + 0.7, 0.5, w + 0.7, M.stone, shade(wall, 0.9), { top: M.flag, under: true });
  if (teeth) b.teeth(x, y + h + 0.5, z, w + 0.7, w + 0.7, M.stone, wall);
  if (roof) b.hip(x, y + h + (teeth ? 0.6 : 0.5), z, w, w, rh, roof, { over: teeth ? -0.3 : 0.7 });
}
function drumTower(b, f, x, y, z, r, h, { wall = WHITE, m = M.stone, roof, rh = r * 2.2, rows = Math.floor(h / 4.2), teeth = !roof } = {}) {
  b.drum(x, y - 1, z, r + 0.2, r, h + 1, m, wall, { seg: 18 }); b.drum(x, y + h, z, r, r + 0.45, 0.5, M.stone, shade(wall, 0.9), { seg: 18 });
  b.drum(x, y + h + 0.5, z, r + 0.45, r + 0.45, 0.4, M.stone, wall, { seg: 18, cap: M.flag });
  for (let s = 0; s < rows; s++) for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU + s * 0.6; b.window(x + Math.sin(a) * r, y + 2.8 + s * 4.2, z + Math.cos(a) * r, a, { w: 0.6, h: 1.3, fine: f, seed: (s * 71 + k * 43) % 250 }); }
  if (roof) { b.cone(x, y + h + 0.7, z, r + 0.8, rh, roof, 18); b.drum(x, y + h + 0.4 + rh, z, 0.12, 0.02, 1.2, M.plain, GOLD, { seg: 6 }); }
  if (teeth) b.ringTeeth(x, y + h + 0.9, z, r + 0.45, M.stone, wall);
}
/** A long hall with a pitched roof. */
function hallOf(b, f, x, y, z, w, d, h, { wall = WHITE, m = M.plain, roof = "#8a5a40", rh = d * 0.5, axis = "x", floors = 1, trim } = {}) {
  b.box(x, y - 1, z, w + 0.4, 1.6, d + 0.4, M.stone, GREY); b.box(x, y, z, w, h, d, m, wall);
  b.gable(x, y + h, z, w, d, rh, roof, wall, { axis, over: 0.7, thick: 0.3 });
  const nx = Math.max(1, Math.floor(w / 2.6)), nz = Math.max(1, Math.floor(d / 2.8));
  for (let s = 0; s < floors; s++) { const yy = y + (h / floors) * (s + 0.55), wh = Math.min(2.2, (h / floors) * 0.55); for (const q of [1, -1]) { windows(b, f, x - w / 2 + 0.6, x + w / 2 - 0.6, yy, z + (q * d) / 2, q > 0 ? 0 : Math.PI, nx, { h: wh, trim }); windows(b, f, z - d / 2 + 0.6, z + d / 2 - 0.6, yy, x + (q * w) / 2, (q * Math.PI) / 2, nz, { h: wh, trim }); } }
}
const steps = (b, x, y, z, w, n, hex = PALE, rise = 0.3, run = 0.5) => { for (let k = 0; k < n; k++) b.box(x, y - 0.6, z + (n - k) * run, w, (k + 1) * rise + 0.6, run + 0.02, M.flag, hex); };
const column = (b, x, y, z, h, r = 0.4, hex = PALE) => { b.box(x, y, z, r * 2.6, 0.35, r * 2.6, M.stone, hex); b.drum(x, y + 0.35, z, r, r * 0.86, h - 0.7, M.plain, hex, { seg: 10 }); b.box(x, y + h - 0.35, z, r * 2.6, 0.35, r * 2.6, M.stone, hex); };
const disc = (b, x, y, z, r, hex = "#4a9aa8") => b.disc(x, y, z, r, M.water, hex, 20);
const rock = (b, c, x, y, z, s, yaw = 0, hex = "#8a7864", v = 0) => b.model(c.kit.kinds.crag[v % 4].geo, x, y, z, yaw, s, M.plain, hex);
/** A cave mouth: a stone arch round a black opening. */
function mouth(b, x, y, z, yaw, w = 3.6, h = 3.8) {
  b.sub(x, y, z, yaw, () => {
    b.quad([-w / 2, -0.5, 0.1], [w / 2, -0.5, 0.1], [w / 2, h * 0.72, 0.1], [-w / 2, h * 0.72, 0.1], M.plain, "#08060a");
    b.quad([-w / 2, h * 0.72, 0.1], [w / 2, h * 0.72, 0.1], [w * 0.26, h, 0.1], [-w * 0.26, h, 0.1], M.plain, "#08060a");
    for (const s of [1, -1]) { b.box(s * (w / 2 + 0.35), -0.6, 0, 0.9, h * 0.72 + 0.8, 1.4, M.stone, "#a09484"); b.sub(s * w * 0.4, h * 0.78, 0, -s * 0.62, () => b.box(0, 0, 0, w * 0.5, 0.8, 1.35, M.stone, "#988c7c")); }
    b.box(0, h * 0.94, 0, w * 0.6, 0.9, 1.45, M.stone, "#aca090");
  });
}
const hedge = (b, x, z, w, d, h = 1.3, y = 0, hex = "#4e7a34") => b.box(x, y - 0.4, z, w, h + 0.4, d, M.hedge, hex);
const flowerbed = (b, x, z, w, d, hexes, y = 0) => { b.box(x, y - 0.3, z, w, 0.5, d, M.hedge, "#5a8238"); const nx = Math.max(1, Math.round(w / 0.75)), nz = Math.max(1, Math.round(d / 0.75)); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) b.box(x + ((i + 0.5) / nx - 0.5) * w, y + 0.18, z + ((j + 0.5) / nz - 0.5) * d, 0.44, 0.24, 0.44, M.plain, shade(hexes[(j + (i >> 2)) % hexes.length], 0.88 + ((i * 7 + j * 3) % 5) * 0.06)); };
function sails(c, b, x, y, z, yaw, r, speed) { c.spin({ at: b.at(x, y, z), yaw: b.yaw + yaw, speed, make: (s) => { s.box(0, -0.3, -0.3, 0.6, 0.6, 0.9, M.wood, TIMBER); for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU, C = Math.cos(a), S = Math.sin(a), p = (u, v, w) => [u * C - v * S, u * S + v * C, w]; s.quad(p(0, -0.1, 0.3), p(r, -0.1, 0.3), p(r, 0.1, 0.3), p(0, 0.1, 0.3), M.wood, TIMBER); s.quad(p(r * 0.18, 0.1, 0.26), p(r, 0.1, 0.26), p(r, r * 0.24, 0.42), p(r * 0.18, r * 0.24, 0.42), M.plain, "#f2ead8"); for (let q = 1; q < 6; q++) s.quad(p(r * 0.17 * q, 0, 0.44), p(r * 0.17 * q + 0.08, 0, 0.44), p(r * 0.17 * q + 0.08, r * 0.24, 0.44), p(r * 0.17 * q, r * 0.24, 0.44), M.wood, TIMBER); } } }); }
function mill(b, f, c, x, y, z, yaw, h = 10, roof = "#c4744a", wall = WHITE) {
  b.sub(x, y, z, yaw, () => {
    b.drum(0, -1, 0, h * 0.27, h * 0.19, h + 1, M.plain, wall, { seg: 12 }); b.drum(0, h * 0.3, 0, h * 0.27 + 0.6, h * 0.27 + 0.6, 0.25, M.wood, TIMBER, { seg: 12, cap: M.wood });
    b.dome(0, h, 0, h * 0.21, h * 0.2, M.roof, roof, { seg: 12, rings: 3 }); f.sub; b.door(0, 0, h * 0.262, 0, { fine: b });
    for (const s of [0.45, 0.72]) b.window(0, h * s, h * (0.262 - 0.08 * s), 0, { fine: b, seed: 60 });
    sails(c, b, 0, h * 0.94, h * 0.24, 0, h * 0.72, 0.5);
  });
}
const lampAt = (b, x, y, z) => { b.box(x, y, z, 0.14, 2.6, 0.14, M.plain, DARK); b.box(x, y + 2.6, z, 0.4, 0.46, 0.4, M.lamp, "#ffb45a"); b.lamp(x, y + 2.7, z, 7); };
const flag = (b, x, y, z, h, hex) => { b.box(x, y, z, 0.12, h, 0.12, M.wood, TIMBER); b.quad([x, y + h - 1.4, z], [x + 2, y + h - 1.2, z + 0.4], [x + 2, y + h - 0.3, z + 0.3], [x, y + h - 0.1, z], M.plain, hex); };

/** The inn and the store: one shape in two colours, so a traveller knows them anywhere. */
function wayhouse(b, f, roof, edge, sign, tall) {
  const w = 8.6, d = 6.4, h = tall ? 3.6 : 3;
  b.box(0, -0.8, 0, w + 0.6, 1.2, d + 0.6, M.stone, "#a8a4b0"); b.box(0, 0.4, 0, w, h, d, M.plain, "#f4f1f4"); b.box(0, 0.4, 0, w + 0.14, 0.9, d + 0.14, M.plain, "#8e9cc0");
  b.box(0, 0.4 + h, 0, w + 1.1, 0.85, d + 1.1, M.plain, edge, { under: true }); b.box(0, 0.62 + h, 0, w + 1.2, 0.2, d + 1.2, M.plain, "#f8f4ee", { under: true });
  barrel(b, 1.2 + h, w, d, tall ? 2.6 : 1.9, roof, shade(roof, 0.8), { ribs: 5, over: 0.2, wall: edge });
  if (tall) b.sub(0, 0, 0, Math.PI / 2, () => barrel(b, 1.5 + h, d * 0.62, w * 0.36, 2.1, shade(roof, 1.1), edge, { ribs: 2, over: 0.1, x: -d * 0.3, wall: edge }));
  // a lit sign over the door, and glass you can see the lamps through
  b.drum; b.sub(0, h + 0.8, d / 2 + 0.62, 0, () => { b.sub(0, 0, 0, 0, () => { for (let k = 0; k < 12; k++) { const p = (j, q) => { const a = (j / 12) * TAU; return [Math.cos(a) * q, Math.sin(a) * q, 0]; }; b.quad([0, 0, 0.02], p(k, 0.62), p(k + 1, 0.62), p(k + 1, 0.62), M.lamp, sign); b.quad(p(k, 0.6), p(k, 0.8), p(k + 1, 0.8), p(k + 1, 0.6), M.plain, "#ffffff"); } }); });
  b.quad([-1.5, 0.4, d / 2 + 0.09], [1.5, 0.4, d / 2 + 0.09], [1.5, 3, d / 2 + 0.09], [-1.5, 3, d / 2 + 0.09], M.glass, "#ffffff", { seed: 3 }); for (const x of [-1.6, 0, 1.6]) b.box(x, 0.4, d / 2 + 0.1, 0.18, 2.7, 0.16, M.plain, "#5a86c8"); b.box(0, 3, d / 2 + 0.4, 3.8, 0.22, 1, M.plain, edge, { under: true });
  for (const s of [1, -1]) { b.window(s * 3, 2.3, d / 2, 0, { w: 1.5, h: 1.3, trim: "#5a86c8", fine: f, seed: 5 }); for (const z of [-1.6, 1.6]) b.window((s * w) / 2, 2.3, z, (s * Math.PI) / 2, { w: 1.5, h: 1.3, trim: "#5a86c8", fine: f, seed: 5 }); hedge(b, s * 3.1, d / 2 + 0.8, 2.4, 0.7, 0.7); }
  steps(b, 0, 0, d / 2 + 0.1, 3.4, 2); b.lamp(0, 2, d / 2 + 1.8, 9);
}

export const LANDMARKS = {
  inn(b, f) { wayhouse(b, f, "#ee7a24", "#d8402c", "#ffd878", true); },
  store(b, f) { wayhouse(b, f, "#3f86e0", "#2a56b0", "#bfe4ff", false); },
  // a round white hall with fluted sides and a yellow rim
  ribdome(b, f, c) {
    b.drum(0, -0.6, 0, 7.4, 7.2, 1, M.stone, PALE, { seg: 28, cap: M.flag }); b.drum(0, 0.4, 0, 5.6, 5.6, 3.6, M.plain, "#f2f0ea", { seg: 28 }); b.drum(0, 4, 0, 5.8, 7.2, 1, M.plain, "#e8c83c", { seg: 28 }); b.drum(0, 5, 0, 7.2, 6.9, 0.5, M.plain, "#f4e070", { seg: 28 }); b.dome(0, 5.5, 0, 6.8, 3.4, M.plain, "#f6f6f4", { seg: 28, rings: 5 });
    for (let k = 0; k < 14; k++) { const a = (k / 14) * TAU; b.sub(0, 0, 0, a, () => { for (let j = 0; j < 5; j++) { const p = (u, x) => { const e = (u / 5) * 1.45; return [x, 5.55 + Math.sin(e) * 3.42, Math.cos(e) * 6.86]; }; b.quad(p(j, -0.16), p(j, 0.16), p(j + 1, 0.1), p(j + 1, -0.1), M.plain, "#b8bcc8"); } b.box(0, 0.4, 5.6, 0.5, 3.6, 0.5, M.plain, "#d8d4cc"); }); }
    b.drum(0, 8.6, 0, 1.1, 0.9, 1, M.lamp, "#fff0b0", { seg: 12 }); f.door(0, 0.4, 5.75, 0, { w: 2.2, h: 2.8, hex: "#2f6aa8" });
  },
  // a flat-topped lodge the road runs through, roofed in violet glass
  gatelodge(b, f, c, { gap = 2.4 } = {}) { // two lodges and the roof between them, as wide as the street it bridges
    const x = gap + 1.2, W = gap * 2 + 5.2, n = Math.max(3, Math.round(W / 2.4));
    for (const s of [1, -1]) { b.box(s * x, -0.8, 0, 2.4, 4.8, 6, M.stone, "#b88a78"); for (const [z, a] of [[3, 0], [-3, Math.PI]]) b.window(s * x, 2, z, a, { w: 1, h: 1.4, trim: "#e8dcd4", fine: f, seed: 10 }); }
    b.box(0, 4, 0, W, 1.1, 6.8, M.plain, "#d8c4b8", { under: true }); b.box(0, 5.1, 0, W - 1.2, 0.4, 5.6, M.plain, "#5a5a9a");
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const q = (W - 1.6) / n, x0 = -(W - 1.6) / 2 + i * q; b.quad([x0 + 0.1, 5.56, j * 2.6], [x0 + q - 0.1, 5.56, j * 2.6], [x0 + q - 0.1, 5.56, j * 2.6 - 2.4], [x0 + 0.1, 5.56, j * 2.6 - 2.4], M.plain, "#7a7ac8"); }
    b.box(0, 3.2, 3.1, 1, 0.5, 0.3, M.lamp, "#ffd890"); b.lamp(0, 2, 3.6, 8); b.lamp(0, 2, -3.6, 8);
  },
  // the elder's great thatched hall
  elderhall(b, f, c) {
    const T = "#8a5c34"; b.box(0, -0.9, 0, 12.6, 1.5, 9.6, M.stone, "#8a8494"); b.box(0, 0.6, 0, 11.6, 3, 8.4, M.wood, "#a8764a"); b.gable(0, 3.4, 0, 11.6, 8.4, 6.4, T, "#b88454", { axis: "z", over: 1.2, thick: 0.7, wallM: M.wood });
    for (const s of [1, -1]) b.sub(0, 0, 0, 0, () => { b.box(0, 5.8, s * 4.24, 8, 0.4, 0.24, M.wood, "#5a3a24"); b.box(0, 3.4, s * 4.24, 11.6, 0.5, 0.3, M.wood, "#5a3a24"); }); for (const z of [-0.4, -0.13, 0.13, 0.4]) b.box(0, 10.2, z * 9, 1.8, 0.5, 0.6, M.wood, "#6a4628");
    f.door(0, 0.6, 4.2, 0, { w: 2, h: 2.4, hex: "#2f6aa8", trim: "#5a3a24" }); for (const s of [1, -1]) { b.window(s * 3.4, 2.2, 4.2, 0, { w: 1.6, h: 1.3, trim: "#f0e8dc", fine: f, seed: 5 }); b.window(s * 1.2, 7.1, 4.2, 0, { w: 1, h: 1, trim: "#f0e8dc", fine: f, seed: 60 }); } steps(b, 0, 0.2, 4.8, 3.4, 2); b.puff(0, 10.6, -3, 1.2);
  },
  // the small red shrine in the hollow, with the land stepped down to it
  redshrine(b, f, c) {
    const R = "#c8342c"; b.box(0, -0.4, 0, 4.4, 0.9, 4.4, M.stone, PALE, { top: M.flag }); for (const s of [1, -1]) for (const q of [1, -1]) b.box(s * 1.2, 0.5, q * 1.2, 0.34, 2.8, 0.34, M.wood, "#f0ece4"); b.box(0, 0.5, 0, 1.9, 2.6, 1.9, M.wood, "#8a4a34"); b.gable(0, 3.2, 0, 3.4, 3.4, 2, R, "#f0ece4", { axis: "z", over: 0.7, thick: 0.4 }); for (const s of [1, -1]) b.sub(0, 5.3, s * 2.2, 0, () => { b.sub(-0.4, 0, 0, 0.7, () => b.box(0, 0, 0, 0.16, 1.2, 0.16, M.wood, "#f0ece4")); });
    f.door(0, 0.5, 0.96, 0, { w: 1, h: 1.8, hex: "#5a2a20" }); for (const s of [1, -1]) { c.fire("spirit", ...b.at(s * 2.8, 0, 2.6), 0.9); lampAt(b, s * 4.4, 0, 1.6); }
  },
  // the marsh-warden's grey dome on its brick drum
  observatory(b, f) {
    b.box(0, -0.8, 0, 11, 5, 9, M.stone, "#c0714c"); b.box(0, 4.2, 0, 11.8, 0.7, 9.8, M.plain, "#e6e0d8", { under: true, top: M.flag }); b.drum(0, 4.9, 0, 4.7, 4.6, 1.4, M.plain, "#d8dade", { seg: 26 }); b.dome(0, 6.3, 0, 4.6, 4.4, M.plain, "#c2c8d0", { seg: 26, rings: 6 }); b.box(0, 7.4, 3.4, 1.2, 3, 1.6, M.plain, "#8a94a4"); f.door(0, 0, 4.5, 0, { w: 2.4, h: 2.8, hex: "#4a5a7a" }); for (const s of [1, -1]) { b.window(s * 3.6, 2, 4.5, 0, { w: 1.5, h: 1.6, trim: "#e6e0d8", fine: f, seed: 8 }); b.box(s * 4.8, 4.9, 3.6, 0.9, 1.5, 0.9, M.stone, "#c0714c"); }
  },
  // ---- in the towns ----------------------------------------------------------------------------------------
  well(b, f, c) { b.drum(0, -0.4, 0, 1.3, 1.3, 1.3, M.stone, PALE, { seg: 14 }); disc(b, 0, 0.6, 0, 1.2); for (const s of [1, -1]) b.box(s * 1.2, 0, 0, 0.2, 2.8, 0.2, M.wood, TIMBER); b.gable(0, 2.7, 0, 3, 2.2, 0.9, "#a85a3c", TIMBER, { over: 0.3 }); },
  fountain(b, f, c) {
    b.drum(0, -0.4, 0, 3.6, 3.6, 1.1, M.stone, PALE, { seg: 24 }); b.drum(0, 0.7, 0, 3.6, 3.1, 0.12, M.flag, WHITE, { seg: 24 }); disc(b, 0, 0.55, 0, 3.2);
    b.drum(0, 0, 0, 0.6, 0.45, 2.2, M.plain, PALE, { seg: 10 }); b.drum(0, 2, 0, 0.5, 1.6, 0.6, M.plain, WHITE, { seg: 18 }); disc(b, 0, 2.5, 0, 1.45); b.drum(0, 2.4, 0, 0.3, 0.2, 1.1, M.plain, PALE, { seg: 8 });
    c.fire("fountain", ...b.at(0, 2.1, 0), 1.6);
  },
  laboratory(b, f, c) {
    hallOf(b, f, 0, 0, 0, 12, 8, 4.4, { roof: "#3f74b8", wall: WHITE, rh: 3 }); hallOf(b, f, -7.5, 0, 0.6, 5, 6, 3.2, { roof: "#3a64a4", axis: "z", rh: 2.2 }); f.door(0, 0, 4, 0, { w: 1.8, h: 2.4, hex: "#3a64a4" });
    drumTower(b, f, 6, 0, -1, 2.2, 7, { m: M.plain, teeth: false }); b.dome(6, 7.9, -1, 2.3, 2.3, M.plain, "#8ab0c8"); b.sub(6, 9.4, -1, 0.4, () => b.box(0, 0, 1.2, 0.5, 0.5, 3, M.plain, GOLD));
  },
  pier(b, f, c) {
    // out over the water, on posts; a boat or two tied up
    for (let k = 0; k < 9; k++) { b.box(0, 0.35, k * 2 - 2, 2.6, 0.2, 1.94, M.wood, shade("#9a7850", 0.92 + (k % 3) * 0.06), { under: true }); if (k % 2) for (const s of [1, -1]) b.box(s * 1.2, -4, k * 2 - 2, 0.28, 5.2, 0.28, M.wood, "#6a5038"); }
    b.box(0, 0.35, 15.5, 7, 0.2, 3, M.wood, "#9a7850", { under: true }); lampAt(b, 1.6, 0.5, 16.4); for (const s of [1, -1]) c.boat(...b.at(s * 3.8, 0, 8 + s * 3), b.yaw + 0.1 * s, s > 0 ? 0.8 : 1);
  },
  broadcast(b, f, c) {
    b.box(0, -0.6, 0, 17, 1, 13, M.flag, PALE); hallOf(b, f, 0, 0.4, 0, 14, 10, 7, { wall: PALE, m: M.stone, roof: "#6f7c92", floors: 2, rh: 3.4 }); steps(b, 0, 0, 6.4, 5, 3); f.door(0, 0.4, 5, 0, { w: 2.2, h: 3, hex: "#4a5a7a" });
    tower(b, f, 0, 8, -1, 6, 14, { wall: "#e0dace", teeth: false }); tower(b, f, 0, 22, -1, 4, 9, { wall: "#e0dace", teeth: false, roof: "#5a6c8c", rh: 7 });
    b.sub(0, 26, -1, 0, () => { for (const a of [0, 1, 2, 3]) b.sub(0, 0, 0, (a * Math.PI) / 2, () => { b.disc; b.quad([-1.4, 0, 2.06], [1.4, 0, 2.06], [1.4, 2.8, 2.06], [-1.4, 2.8, 2.06], M.lamp, "#fff0c8"); f.box(0.02, 1.3, 2.12, 0.14, 1.1, 0.06, M.plain, DARK); f.box(0.4, 1.3, 2.12, 0.8, 0.14, 0.06, M.plain, DARK); }); });
    b.drum(0, 38, -1, 0.14, 0.04, 6, M.plain, GOLD, { seg: 6 });
  },
  hall(b, f, c, o) {
    b.box(0, -0.6, 0, 16, 1.1, 12, M.flag, PALE); hallOf(b, f, 0, 0.5, 0, 13, 9, 6.4, { wall: PALE, m: M.stone, roof: o.roof, floors: 2, rh: 3.6 });
    for (let k = 0; k < 6; k++) column(b, -5 + k * 2, 0.5, 5.4, 5); b.box(0, 5.5, 5.2, 12, 0.6, 1.8, M.stone, PALE, { under: true }); b.gable(0, 6.1, 5.2, 12, 1.8, 1.8, o.roof, PALE, { axis: "z", over: 0.3 }); steps(b, 0, 0, 6, 9, 3);
    if (o.dome) { b.drum(0, 8, 0, 3, 3, 2.4, M.stone, PALE, { seg: 18 }); b.dome(0, 10.4, 0, 3.2, 3.2, M.roof, "#7f94b0", { seg: 18 }); b.cone(0, 13.4, 0, 0.5, 2, GOLD, 8, M.plain); }
  },
  clock(b, f, c) { tower(b, f, 0, 0, 0, 4.4, 17, { wall: "#d8c8b0", teeth: false, roof: "#9a5a44", rh: 6 }); for (const a of [0, 1, 2, 3]) b.sub(0, 0, 0, (a * Math.PI) / 2, () => { b.drum; b.quad([-1.3, 13.4, 2.26], [1.3, 13.4, 2.26], [1.3, 16, 2.26], [-1.3, 16, 2.26], M.lamp, "#fff0c8"); f.box(0, 14.6, 2.32, 0.12, 1, 0.05, M.plain, DARK); f.box(0.32, 14.6, 2.32, 0.66, 0.12, 0.05, M.plain, DARK); }); },
  gatehouse(b, f, c, { gap = 3.4 } = {}) { for (const s of [1, -1]) tower(b, f, s * (gap + 2.4), 0, 0, 4, 9, { wall: PALE, roof: "#6f7c92" }); b.box(0, 6, 0, gap * 2 + 1.4, 3, 3, M.stone, PALE, { under: true, top: M.flag }); b.teeth(0, 9, 0, gap * 2 + 1.4, 3, M.stone, PALE); flag(b, 0, 9, 0, 5, "#4a78b0"); },
  canalBridge(b, f, c) {
    // a high arch, so the ships can pass
    const n = 14, L = 23, up = (t) => 0.1 + Math.sin(t * Math.PI) * 5.2;
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n, x0 = (t0 - 0.5) * L, x1 = (t1 - 0.5) * L, y0 = up(t0), y1 = up(t1);
      b.quad([x0, y0, 1.9], [x1, y1, 1.9], [x1, y1, -1.9], [x0, y0, -1.9], M.flag, PALE);
      for (const s of [1, -1]) { const lo = (t) => Math.max(-4, up(t) - 0.9 - 9 * Math.abs(t - 0.5) ** 3 * 8), A = [x0, lo(t0), s * 1.9], B = [x1, lo(t1), s * 1.9], C = [x1, y1 + 1, s * 1.9], D = [x0, y0 + 1, s * 1.9]; if (s > 0) b.quad(A, B, C, D, M.stone, WHITE); else b.quad(B, A, D, C, M.stone, WHITE); const e = s * 1.62; if (s > 0) b.quad([x1, y1, e], [x0, y0, e], [x0, y0 + 1, e], [x1, y1 + 1, e], M.stone, WHITE); else b.quad([x0, y0, e], [x1, y1, e], [x1, y1 + 1, e], [x0, y0 + 1, e], M.stone, WHITE); }
      b.quad([x0, y0 - 0.9, -1.9], [x1, y1 - 0.9, -1.9], [x1, y1 - 0.9, 1.9], [x0, y0 - 0.9, 1.9], M.stone, GREY);
    }
    for (const s of [1, -1]) for (const q of [1, -1]) { b.box(s * L * 0.5, -1, q * 2, 1, 3.2, 1, M.stone, WHITE); b.box(s * L * 0.5, 2.2, q * 2, 0.6, 0.6, 0.6, M.lamp, "#ffb45a"); b.lamp(s * L * 0.5, 2, q * 2, 5); }
  },
  beacon(b, f, c) { b.drum(0, -4, 0, 3.4, 3, 5, M.stone, PALE, { seg: 16, cap: M.flag }); b.drum(0, 1, 0, 1.9, 1.3, 11, M.plain, WHITE, { seg: 14 }); b.drum(0, 6, 0, 1.68, 1.55, 1.8, M.plain, "#3f6c9c", { seg: 14 }); b.drum(0, 12, 0, 1.9, 1.9, 0.3, M.stone, PALE, { seg: 14, cap: M.flag }); b.drum(0, 12.3, 0, 0.9, 0.9, 1.5, M.lamp, "#fff0c0", { seg: 10 }); b.dome(0, 13.8, 0, 1.3, 1.1, M.roof, "#3f6c9c", { seg: 14 }); b.lamp(0, 12, 0, 12); },
  library(b, f, c) { hallOf(b, f, 0, 0, 0, 11, 9, 8, { wall: "#e6e4e2", m: M.stone, roof: "#3f6c9c", floors: 2, rh: 4 }); for (const s of [1, -1]) drumTower(b, f, s * 5.6, 0, 4, 1.7, 10, { wall: "#e6e4e2", roof: "#3f6c9c" }); f.door(0, 0, 4.5, 0, { w: 2.2, h: 3.2 }); steps(b, 0, 0, 4.6, 5, 3); },
  flowerfield(b, f, c, o) {
    // ribbons of colour laid over the slope in rings
    const hues = ["#e85a7a", "#f2c040", "#f6f2f4", "#b070d8", "#f08a4a", "#7a8ae8", "#f4a0c0"], R = o.r;
    for (let i = -R; i <= R; i += 1.05) for (let j = -R; j <= R; j += 1.05) { const d = Math.hypot(i, j * 1.15), a = Math.atan2(j, i); if (d > R - 1 || d < 1.5 || Math.abs((d + Math.sin(a * 3) * 1.6) % 5.4) < 1) continue; const w = b.at(i, 0, j), y = c.land.heightAt(w[0], w[2]); if (c.busy(w[0], w[2], 1.45)) continue; const h = hues[Math.floor((d + Math.sin(a * 3) * 1.6) / 5.4 + 40) % 7]; b.box(i, y - b.o[1] - 0.2, j, 0.95, 0.45 + ((i * 13 + j * 7) & 3) * 0.05, 0.95, M.hedge, "#5a8a3a", { top: M.plain, topHex: shade(h, 0.9 + (Math.abs(Math.round(i * 5 + j * 3)) % 4) * 0.05) }); }
  },
  florist(b, f, c) { hallOf(b, f, 0, 0, 0, 8, 6, 3.4, { roof: "#b84a66", wall: "#f6ead8", rh: 3 }); f.door(0, 0, 3, 0, { w: 1.6, hex: "#5a8a4a" }); for (const s of [1, -1]) flowerbed(f, s * 3, 4.2, 2.6, 1.4, ["#e85a7a", "#f2c040", "#b070d8"]); },
  mine(b, f, c) {
    // a headframe over the shaft, its winding house, tubs on rails, and the hill's black mouth
    for (const [x, z] of [[-2.4, -2.4], [2.4, -2.4], [-2.4, 2.4], [2.4, 2.4]]) { const n = 10; for (let k = 0; k < n; k++) { const t = k / n; b.box(x * (1 - t * 0.55), k * 1.3, z * (1 - t * 0.55), 0.5, 1.4, 0.5, M.wood, TIMBER); } }
    for (const y of [4, 8, 12]) b.box(0, y, 0, 4.6 - y * 0.2, 0.35, 4.6 - y * 0.2, M.wood, TIMBER, { under: true }); c.spin({ at: b.at(0, 14.4, 0), yaw: b.yaw, speed: 0.9, make: (s) => { wheel(s, 1.9, "#4a3a34"); } });
    b.gable(0, 15.6, 0, 3.4, 4, 1.4, "#6c5a50", TIMBER, { axis: "z" }); hallOf(b, f, 8, 0, 2, 7, 8, 4.6, { wall: BRICK, m: M.stone, roof: "#5a4a44", axis: "z" }); b.box(9.5, 0, -1, 1.5, 12, 1.5, M.stone, BRICK); b.puff(9.5, 12, -1, 2, "#8a8480");
    for (let k = 0; k < 12; k++) f.box(-6, 0, k * 1.2 - 4, 2, 0.12, 0.3, M.wood, "#5a4030"); for (const s of [1, -1]) f.box(-6 + s * 0.6, 0.1, 2.6, 0.12, 0.14, 14, M.plain, "#6a6a72"); for (const z of [-2, 0.4, 5]) { f.box(-6, 0.5, z, 1.5, 1, 1.9, M.wood, "#7a5a44"); f.box(-6, 1.4, z, 1.3, 0.35, 1.6, M.plain, "#1c1a20"); }
    for (const [x, z, r] of [[-10, 3, 2.6], [-9, -3, 2]]) b.drum(x, -0.3, z, r, 0.2, r * 0.9, M.plain, "#2a262c", { seg: 9 });
  },
  furnace(b, f, c) { b.box(0, -0.6, 0, 9, 1, 9, M.flag, GREY); b.drum(0, 0.4, 0, 3, 2.2, 9, M.stone, BRICK, { seg: 16 }); b.drum(0, 9.4, 0, 2.2, 2.6, 1, M.stone, "#6a4a40", { seg: 16 }); b.disc(0, 10, 0, 2.1, M.lamp, "#ff7a2a", 16); for (const a of [0, 2.1, 4.2]) b.sub(0, 0.4, 0, a, () => b.quad([-0.8, 0, 2.98], [0.8, 0, 2.98], [0.7, 1.9, 2.8], [-0.7, 1.9, 2.8], M.lamp, "#ff8a30")); b.lamp(0, 1.5, 3.4, 9, "#ff8a40"); b.puff(0, 11, 0, 3, "#6a6264"); hallOf(b, f, 5.6, 0, -1, 4.5, 7, 4, { wall: BRICK, m: M.stone, roof: "#5a4a44", axis: "z" }); },
  museum(b, f, c) { LANDMARKS.hall(b, f, c, { roof: "#6c5a50" }); b.model(c.kit.kinds.crag[0].geo, 0, 0, 10, 0.5, 1.2, M.plain, "#c8a060"); },
  statue(b, f, c) {
    // a great horned beast on a plinth, for whoever founded the place
    b.box(0, -0.4, 0, 5, 1, 5, M.flag, PALE); b.box(0, 0.6, 0, 3, 2, 3.8, M.stone, GREY); const g = "#6f8a80";
    b.box(0, 4, -0.1, 1.3, 1.5, 2.8, M.plain, g, { under: true }); for (const [x, z] of [[-0.45, 1], [0.45, 1], [-0.45, -1.2], [0.45, -1.2]]) b.box(x, 2.6, z, 0.42, 1.6, 0.42, M.plain, g); b.box(0, 5, 1.4, 0.8, 1.9, 0.8, M.plain, g); b.box(0, 6.4, 1.9, 0.75, 0.8, 1.5, M.plain, g); for (const s of [1, -1]) b.sub(s * 0.4, 7, 1.5, 0, () => { b.box(s * 0.4, 0, -0.1, 0.9, 0.25, 0.25, M.plain, GOLD); b.box(s * 0.8, 0.1, -0.1, 0.22, 1, 0.22, M.plain, GOLD); });
  },
  manor(b, f, c) { hallOf(b, f, 0, 0, -1, 14, 8, 7, { wall: "#e0d2ba", roof: "#6a4a7a", floors: 2, rh: 4.4 }); for (const s of [1, -1]) hallOf(b, f, s * 6.6, 0, 1.4, 5, 9, 7.6, { wall: "#e0d2ba", roof: "#6a4a7a", floors: 2, axis: "z", rh: 4 }); tower(b, f, 0, 0, 2, 3.6, 11, { wall: "#d8c8b0", teeth: false, roof: "#6a4a7a", rh: 5 }); f.door(0, 0, 3.8, 0, { w: 1.8, h: 2.8 }); },
  cathedral(b, f, c) {
    hallOf(b, f, 0, 0, -1, 7.4, 15, 9, { wall: "#f4f4f6", m: M.stone, roof: "#9aa8bc", axis: "z", rh: 5 }); for (const s of [1, -1]) { hallOf(b, f, s * 5, 0, -1, 3, 13, 4.6, { wall: "#f4f4f6", m: M.stone, roof: "#9aa8bc", axis: "z", rh: 2 }); tower(b, f, s * 4.4, 0, 6.4, 3.4, 15, { wall: "#f4f4f6", teeth: false, roof: "#9aa8bc", rh: 8 }); }
    b.quad([-1.7, 7, 6.56], [1.7, 7, 6.56], [1.7, 10.4, 6.56], [-1.7, 10.4, 6.56], M.lamp, "#c89aff"); f.door(0, 0, 6.5, 0, { w: 2.4, h: 4, hex: "#5a3a26" }); steps(b, 0, 0, 6.6, 7, 3); for (const y of [1, 2, 3]) b.window(0, 0, 0, 0, { fine: f });
  },
  garden(b, f, c) { for (const s of [1, -1]) for (const q of [1, -1]) { hedge(b, s * 4.2, q * 4.2, 5, 0.8); hedge(b, s * 6.4, q * 2.4, 0.8, 3.4); flowerbed(f, s * 3.6, q * 2.2, 3.4, 1.8, ["#e85a7a", "#f6f2f4", "#f2c040"]); c.tree("blossom", ...b.at(s * 5.4, 0, q * 5.8), 1.1); } LANDMARKS.well(b, f, c); },
  shrine(b, f, c) {
    b.drum(0, -0.5, 0, 6.4, 6.2, 0.9, M.stone, PALE, { seg: 24, cap: M.flag }); b.drum(0, 0.4, 0, 4.8, 4.6, 0.5, M.stone, PALE, { seg: 24, cap: M.flag }); for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + 0.39; column(b, Math.cos(a) * 3.9, 0.9, Math.sin(a) * 3.9, 4, 0.34); }
    b.drum(0, 4.9, 0, 4.7, 4.7, 0.5, M.stone, PALE, { seg: 24 }); b.cone(0, 5.3, 0, 5.3, 3.4, "#c98f2c", 24); b.drum(0, 8.5, 0, 0.3, 0.1, 1.4, M.plain, GOLD, { seg: 8 }); b.drum(0, 0.9, 0, 0.9, 0.7, 1.2, M.stone, GREY, { seg: 10 }); c.fire("spirit", ...b.at(0, 2, 0), 1.8); b.lamp(0, 2, 0, 9, "#6ae0d8"); steps(b, 0, 0, 6, 3.4, 3);
  },
  icetemple(b, f, c) {
    const I = "#cfdcf0", K = "#a8bee0"; b.box(0, -0.6, 0, 22, 1.4, 17, M.stone, I, { top: M.flag }); b.box(0, 0.8, -1, 18, 1, 13, M.stone, I, { top: M.flag }); steps(b, 0, 0, 8.4, 7, 6);
    for (let k = 0; k < 6; k++) for (const q of [1, -1]) column(b, -7.5 + k * 3, 1.8, -1 + q * 5.4, 7, 0.55, I); b.box(0, 1.8, -1, 11, 7, 7.4, M.stone, K); b.box(0, 8.8, -1, 18, 0.9, 13, M.stone, I, { under: true }); b.gable(0, 9.7, -1, 18, 13, 4.4, "#eef2fa", I, { axis: "z", over: 0.8, m: M.plain });
    mouth(b, 0, 2, 2.75, 0, 3, 4.6); for (const s of [1, -1]) { b.cone(s * 9.6, 0.8, 6.6, 1.1, 6, "#b8d4f4", 5, M.plain); b.cone(s * 10.2, 0.8, 5.2, 0.7, 4, "#cfe2fa", 5, M.plain); c.fire("spirit", ...b.at(s * 4.2, 1.8, 7), 1.6); b.lamp(s * 4.2, 2, 7, 7, "#7ac8f0"); }
  },
  dome(b, f, c) {
    // the great dome where the contests are held
    b.drum(0, -0.6, 0, 14.6, 14.4, 1.2, M.stone, PALE, { seg: 36, cap: M.flag }); b.drum(0, 0.6, 0, 11.4, 11.4, 7, M.stone, "#ece4d4", { seg: 36 });
    for (let k = 0; k < 20; k++) { const a = (k / 20) * TAU; if (Math.abs(((a + Math.PI) % TAU) - Math.PI) < 0.3) continue; b.window(Math.sin(a) * 11.4, 4.2, Math.cos(a) * 11.4, a, { w: 1.3, h: 3.2, fine: f, seed: (k * 13) % 200 }); } for (let k = 0; k < 24; k++) { const a = ((k + 0.5) / 24) * TAU; column(b, Math.sin(a) * 13, 0.6, Math.cos(a) * 13, 6.6, 0.4, WHITE); }
    b.drum(0, 7.2, 0, 14, 14, 1.1, M.stone, WHITE, { seg: 36 }); b.drum(0, 8.3, 0, 14.2, 11, 0.5, M.flag, PALE, { seg: 36 }); b.drum(0, 8.6, 0, 11, 10.8, 2, M.stone, "#ece4d4", { seg: 36 }); b.dome(0, 10.5, 0, 11, 9.4, M.plain, "#f6f4ee", { seg: 36, rings: 8 });
    for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; for (let j = 0; j < 7; j++) { const e0 = (j / 7) * 1.5, e1 = ((j + 1) / 7) * 1.5, p = (e, da) => [Math.sin(a + da / Math.max(0.12, Math.cos(e))) * 11.08 * Math.cos(e), 10.5 + 9.5 * Math.sin(e), Math.cos(a + da / Math.max(0.12, Math.cos(e))) * 11.08 * Math.cos(e)]; b.quad(p(e0, -0.022), p(e0, 0.022), p(e1, 0.022), p(e1, -0.022), M.plain, "#b0a890"); } }
    b.drum(0, 19.6, 0, 1.6, 1.4, 2.4, M.lamp, "#ffe8b0", { seg: 14 }); b.cone(0, 22, 0, 2, 2.6, "#d8a83a", 14); b.box(0, 0.6, 12.6, 7, 8.6, 4.4, M.stone, WHITE); b.gable(0, 9.2, 12.6, 7, 4.4, 2.6, "#c8743a", WHITE, { axis: "z" }); f.door(0, 0.6, 14.8, 0, { w: 3, h: 4.6, hex: "#8a3a2c" }); steps(b, 0, 0, 14.8, 8, 3); for (const s of [1, -1]) { flag(b, s * 5.2, 0, 15.6, 9, "#d8503c"); lampAt(b, s * 3.2, 0, 17); }
  },
  oldtower(b, f, c) { const w = "#a89c8c"; for (let s = 0; s < 5; s++) { b.box(0, s * 4.2 - (s ? 0 : 1), 0, 7.6 - s, 4.3 + (s ? 0 : 1), 7.6 - s, M.stone, shade(w, 1 - s * 0.03)); b.box(0, s * 4.2 + 4, 0, 8 - s, 0.4, 8 - s, M.stone, GREY, { under: true }); for (const a of [0, 1, 2, 3]) b.sub(0, 0, 0, (a * Math.PI) / 2, () => b.window(0, s * 4.2 + 2.2, (7.6 - s) / 2, 0, { w: 0.7, h: 1.7, fine: f, seed: 200 - s * 30 })); } b.hip(0, 21.4, 0, 3.4, 3.4, 5, "#6a5a7a"); mouth(b, 0, 0, 3.82, 0, 1.8, 2.8); for (let k = 0; k < 9; k++) f.box(-6 + (k % 5) * 3, 0, 6.6 + (k > 4 ? 2.4 : 0), 0.7, 1.1, 0.24, M.stone, GREY); },
  pasture(b, f, c, o) { const { w, d } = o; for (const s of [1, -1]) { for (let x = -w / 2; x <= w / 2; x += 1.6) if (Math.abs(x) > 1.6 || s < 0) b.box(x, -0.2, (s * d) / 2, 0.2, 1.3, 0.2, M.wood, "#7a5a3c"); for (const y of [0.45, 0.9]) { b.box(0, y, (-d) / 2, w, 0.12, 0.1, M.wood, "#8a6844"); b.box((s * (w / 2 + 1.6)) / 2, y, d / 2, w / 2 - 1.6, 0.12, 0.1, M.wood, "#8a6844"); b.box((s * w) / 2, y, 0, 0.1, 0.12, d, M.wood, "#8a6844"); } for (let z = -d / 2; z <= d / 2; z += 1.6) b.box((s * w) / 2, -0.2, z, 0.2, 1.3, 0.2, M.wood, "#7a5a3c"); } for (let k = 0; k < 4; k++) b.drum(-w * 0.3 + k * w * 0.2, -0.1, Math.sin(k * 3) * d * 0.25, 1.1, 1.1, 1.5, M.plain, "#d8b452", { seg: 12, cap: M.plain }); f.box(w * 0.3, 0, -d * 0.3, 2.6, 0.6, 0.9, M.wood, TIMBER); disc(f, w * 0.3, 0.62, -d * 0.3, 0.4); },
  mill(b, f, c) { mill(b, f, c, 0, 0, 0, 0.3, 11); },
  barn(b, f, c) { b.box(0, -0.5, 0, 8, 4.6, 11, M.wood, "#a84a38"); b.gable(0, 4.1, 0, 8, 11, 3.6, "#6a4a3a", "#a84a38", { axis: "z", wallM: M.wood }); f.door(0, 0, 5.5, 0, { w: 3, h: 3.2, hex: "#e8dcc4", trim: "#e8dcc4" }); b.drum(5.8, -0.5, -3, 1.7, 1.7, 8, M.wood, "#c8b090", { seg: 14 }); b.dome(5.8, 7.5, -3, 1.8, 1.4, M.roof, "#6a4a3a", { seg: 14, rings: 3 }); },
  emporium(b, f, c) {
    // the great store, all glass and banners, and the wheel of fortune beside it
    b.box(0, -0.6, 0, 32, 1, 22, M.flag, PALE); for (const [x, w, h, n] of [[-7, 14, 15, 4], [7.6, 13, 11, 3]]) { b.box(x, 0, -2, w, h, 12, M.stone, "#dcd0d0", { top: M.flag }); b.box(x, h, -2, w + 0.8, 0.7, 12.8, M.stone, "#8a5a86", { top: M.flag, under: true }); b.teeth(x, h + 0.7, -2, w + 0.8, 12.8, M.stone, "#dcd0d0"); for (let s = 0; s < n; s++) for (const q of [0, Math.PI]) windows(b, f, x - w / 2 + 0.8, x + w / 2 - 0.8, 2.4 + s * 3.6, -2 + (q ? -6 : 6), q, 6, { w: 1.4, h: 2 }); for (let s = 0; s < n; s++) windows(b, f, -7, 3, 2.4 + s * 3.6, x + (x < 0 ? -w / 2 : w / 2), x < 0 ? -Math.PI / 2 : Math.PI / 2, 4, { w: 1.2, h: 2 }); }
    b.box(-7, 15.7, -2, 6, 3, 6, M.plain, "#8a5a86"); b.dome(-7, 18.7, -2, 3.4, 3, M.roof, "#d8a83a", { seg: 16 }); for (let k = 0; k < 7; k++) b.quad([-13.6 + k * 2, 3.2, 6], [-11.6 + k * 2, 3.2, 6], [-11.6 + k * 2, 4, 4.1], [-13.6 + k * 2, 4, 4.1], M.plain, k % 2 ? "#f6efe0" : "#a84a7a"); f.door(-7, 0, 4, 0, { w: 3, h: 3, hex: "#a84a7a" });
    c.spin({ at: b.at(8, 14, 6.6), yaw: b.yaw, speed: 0.25, make: (s) => { wheel(s, 5, "#d8a83a"); for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; s.box(Math.cos(a) * 5, Math.sin(a) * 5 - 0.3, 0, 0.6, 0.6, 0.6, M.lamp, ["#ff7a9a", "#ffd060", "#8ad0ff"][k % 3]); } } }); for (const s of [1, -1]) b.box(8 + s * 1.4, 0, 6.2, 0.5, 14, 0.5, M.wood, "#6a4a5a"); b.lamp(8, 10, 8, 10, "#ffa0c0");
  },
  starstone(b, f, c) { b.drum(0, -1.6, 0, 7, 4, 1.9, M.plain, "#5a4a44", { seg: 20 }); for (const [x, z, s, y] of [[0, 0, 2.6, 0.4], [3, 1.6, 1.2, 1], [-3, -1, 1.4, 2]]) b.model(c.kit.kinds.crag[1].geo, x, -0.4, z, y, s, M.plain, "#7a5a9a"); c.fire("spirit", ...b.at(0.6, 1.6, 2.6), 1.6); b.lamp(0, 2, 0, 9, "#a080ff"); for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU; b.box(Math.cos(a) * 7.6, -0.3, Math.sin(a) * 7.6, 0.5, 1.4, 0.5, M.stone, GREY); } },
  boardwalk(b, f, c) {
    // planks from pool to pool across the marsh, with lamps to steer by
    const deck = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 1.6), yaw = Math.atan2(x1 - x0, z1 - z0); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; b.sub(x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t, yaw, () => { b.box(0, 0.75 + ((k * 7) % 3) * 0.03, 0, 2.2, 0.16, L / n - 0.08, M.wood, shade("#9a7850", 0.9 + (k % 3) * 0.07), { under: true }); if (k % 3 === 0) { for (const s of [1, -1]) b.box(s * 1, -2, 0, 0.2, 3.8, 0.2, M.wood, "#6a5038"); } if (k % 9 === 4) lampAt(b, 1, 0.9, 0); }); } };
    const Z = 26; deck(0, Z + 4, 0, -30); deck(-38, 6, 38, 6); deck(-38, 6, -38, -22); deck(38, 6, 38, -20); deck(-38, -22, 0, -22); for (const [x, z] of [[-38, -22], [38, -20], [0, -30]]) { b.box(x, 0.7, z, 5, 0.2, 5, M.wood, "#9a7850", { under: true }); for (const s of [1, -1]) for (const q of [1, -1]) b.box(x + s * 2.2, -2, z + q * 2.2, 0.24, 5.4, 0.24, M.wood, TIMBER); b.hip(x, 3.3, z, 5, 5, 1.8, "#b89a5a"); }
  },
  lookout(b, f, c) { hallOf(b, f, 0, 0, 0, 8, 6, 3.6, { roof: "#a8522e", wall: "#d8b88a" }); for (const [x, z] of [[-1.6, -6.6], [1.6, -6.6], [-1.6, -3.6], [1.6, -3.6]]) b.box(x, -1, z, 0.4, 12, 0.4, M.wood, TIMBER); b.box(0, 11, -5.1, 5, 0.3, 5, M.wood, "#9a7850", { under: true }); for (const s of [1, -1]) { b.box(s * 2.4, 11.3, -5.1, 0.14, 1, 5, M.wood, TIMBER); b.box(0, 11.3, -5.1 + s * 2.4, 5, 1, 0.14, M.wood, TIMBER); for (const q of [1, -1]) b.box(s * 2.2, 11.3, -5.1 + q * 2.2, 0.2, 2.8, 0.2, M.wood, TIMBER); } b.hip(0, 14, -5.1, 5, 5, 2.2, "#a8522e"); f.door(0, 0, 3, 0); b.lamp(0, 12, -5, 6); },
  lighthouse(b, f, c) {
    b.drum(0, -5, 0, 8, 7, 6, M.stone, GREY, { seg: 22, cap: M.flag }); for (let s = 0; s < 5; s++) b.drum(0, 1 + s * 4.6, 0, 3.5 - s * 0.3, 3.2 - s * 0.3, 4.6, M.plain, s % 2 ? "#c8443c" : WHITE, { seg: 20 }); for (let s = 0; s < 4; s++) b.window(0, 4 + s * 4.6, 3.35 - s * 0.3, 0, { w: 0.7, h: 1.4, fine: f, seed: 30 });
    b.drum(0, 24, 0, 1.9, 3, 0.8, M.stone, PALE, { seg: 20 }); b.drum(0, 24.8, 0, 3, 3, 0.2, M.stone, PALE, { seg: 20, cap: M.flag }); b.drum(0, 25, 0, 1.5, 1.5, 2.6, M.lamp, "#fff2c8", { seg: 14 }); b.cone(0, 27.6, 0, 2.3, 2.2, "#c8443c", 18); b.drum(0, 25, 0, 2.9, 2.9, 0.9, M.plain, DARK, { seg: 14 }); c.beam(...b.at(0, 26.3, 0)); hallOf(b, f, 5, 1, 2, 5, 4, 3, { roof: "#c86a3c" }); f.door(0, 1, 3.5, 0);
  },
  skywalk(b, f, c, { decks = [], posts = [], stair }) {
    // the raised ways over the streets, on posts at the kerbs (the bake finds their places)
    const top = 7.6, W = 3.2;
    decks.forEach(([x0, z0, x1, z1], n) => {
      const L = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(x1 - x0, z1 - z0), more = n + 1 < decks.length ? W : 0;
      b.sub((x0 + x1) / 2, 0, (z0 + z1) / 2, yaw, () => { b.box(0, top + n * 0.012, more / 4, W, 0.5, L + more / 2, M.stone, "#e4d8c4", { top: M.wood, topHex: "#c89a5a", under: true }); for (const s of [1, -1]) b.box(s * (W / 2 - 0.1), top + 0.5, 0, 0.16, 0.9, L - W, M.plain, "#c8803c"); });
    });
    for (const [x0, z0, x1, z1] of posts) {
      for (const [x, z] of [[x0, z0], [x1, z1]]) b.box(x, -2, z, 0.6, top + 2, 0.6, M.stone, "#d8ccba");
      const L = Math.hypot(x1 - x0, z1 - z0); b.sub((x0 + x1) / 2, top - 0.5, (z0 + z1) / 2, Math.atan2(x1 - x0, z1 - z0), () => b.box(0, 0, 0, 0.6, 0.5, L + 0.6, M.stone, "#d8ccba", { under: true }));
    }
    if (stair) b.sub(stair[0], 0, stair[1], stair[2], () => { b.box(0, -1, 0, 4, top + 1.45, 3, M.stone, "#e4d8c4", { top: M.flag }); for (let k = 0; k < 10; k++) b.box(0, -0.4, 1.8 + k * 0.72, 3, (top + 0.4) * (1 - (k + 0.6) / 10) + 0.4, 0.73, M.stone, PALE, { top: M.flag }); lampAt(b, 1.6, top + 0.45, -1.1); });
  },
  sunmirrors(b, f, c) { for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const x = (i - 1.5) * 4.2, z = (j - 1) * 5; b.box(x, 0, z, 0.3, 1.6, 0.3, M.plain, DARK); b.quad([x - 1.8, 0.9, z + 1.5], [x + 1.8, 0.9, z + 1.5], [x + 1.8, 3, z - 1.3], [x - 1.8, 3, z - 1.3], M.plain, "#2a4a8a"); f.quad([x - 1.8, 1.99, z + 0.12], [x + 1.8, 1.99, z + 0.12], [x + 1.8, 2.08, z], [x - 1.8, 2.08, z], M.plain, "#c8d8f0"); f.quad([x - 0.06, 0.94, z + 1.5], [x + 0.06, 0.94, z + 1.5], [x + 0.06, 3.04, z - 1.3], [x - 0.06, 3.04, z - 1.3], M.plain, "#c8d8f0"); } },
  arena() {},
  villa(b, f, c) { b.box(0, -0.5, 0, 17, 0.9, 13, M.flag, "#f0e4d0"); hallOf(b, f, -2, 0.4, -1, 10, 8, 6.6, { roof: "#a05aa0", wall: "#faf2e4", floors: 2, rh: 3 }); hallOf(b, f, 5.6, 0.4, 0, 5, 7, 3.6, { roof: "#a05aa0", wall: "#faf2e4", axis: "z", rh: 2 }); for (let k = 0; k < 5; k++) column(b, -6 + k * 2, 0.4, 4.4, 3, 0.24, WHITE); b.box(-2, 3.4, 4, 9.6, 0.3, 2.6, M.wood, "#c89a6a", { under: true }); f.door(-2, 0.4, 3, 0, { w: 1.8, h: 2.4, hex: "#8a4a92" }); },
  pool(b, f, c) { b.box(0, -0.6, 0, 11, 0.8, 7, M.flag, "#f4ead8"); b.quad([-4.5, 0.24, 2.6], [4.5, 0.24, 2.6], [4.5, 0.24, -2.6], [-4.5, 0.24, -2.6], M.water, "#4ab8c8"); for (const s of [-3, 0, 3]) { f.box(s, 0.2, 4.4, 0.9, 0.35, 2, M.wood, "#e8dcc4"); f.box(s + 1.2, 0, 4.4, 0.1, 2.4, 0.1, M.wood, TIMBER); f.cone(s + 1.2, 2.2, 4.4, 1.4, 0.7, "#e87a5a", 8, M.plain); } },

  // ---- out in the country ----------------------------------------------------------------------------------
  cavern(b, f, c) { for (const [x, z, s, y, v] of [[0, -2, 4.2, 0.3, 0], [-4.4, 0, 2.6, 1.6, 1], [4.2, -0.6, 2.9, 2.6, 2], [0.6, -4.4, 3.4, 4, 3], [-2.4, 2.8, 1.3, 0.8, 0]]) rock(b, c, x, -0.8, z, s, y, "#8a7c70", v); mouth(b, 0, 0.1, 2.2, 0, 2.4, 3); c.fire("spirit", ...b.at(2.4, 0.4, 4), 1); b.lamp(1, 1, 4, 6, "#6ae0d8"); },
  summit(b, f, c) {
    // a broken ring of pillars and a stair to nowhere
    const S = "#d8dcea"; b.drum(0, -2, 0, 12, 11.4, 2.5, M.stone, S, { seg: 28, cap: M.flag }); b.drum(0, 0.5, 0, 8, 7.8, 0.6, M.stone, S, { seg: 24, cap: M.flag }); b.drum(0, 1.1, 0, 4, 3.9, 0.6, M.stone, S, { seg: 20, cap: M.flag });
    for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU, h = [11, 11, 4, 11, 7, 11, 11, 2.6, 11, 9, 11, 5][k]; b.sub(Math.cos(a) * 9.8, 0.4, Math.sin(a) * 9.8, -a, () => { b.box(0, 0, 0, 2, 0.6, 2, M.stone, S); b.drum(0, 0.6, 0, 0.75, 0.66, h, M.stone, S, { seg: 12, cap: M.flag }); if (h > 10) b.box(0, h + 0.6, 0, 2, 0.6, 2, M.stone, S, { under: true }); }); }
    for (const k of [0, 5, 10]) { const a = ((k + 0.5) / 12) * TAU; b.sub(Math.cos(a) * 9.8, 12, Math.sin(a) * 9.8, -a, () => b.box(0, 0, 0, 1.8, 1, 6.6, M.stone, S, { under: true })); } b.sub(5, 0.5, 6, 0.7, () => b.box(0, 0, 0, 1.4, 1.4, 7, M.stone, S)); for (let k = 0; k < 9; k++) b.box(0, 1.7, 0 - k * 0.8, 3.4, 0.5 + k * 0.55, 0.82, M.stone, S, { top: M.flag });
    c.fire("halo", ...b.at(0, 8.4, -6), 3); b.lamp(0, 3, 0, 14, "#a8c8ff");
  },
  windworks(b, f, c) {
    b.box(0, -0.5, 0, 13, 1, 10, M.flag, PALE); hallOf(b, f, 0, 0.5, 0, 9, 7, 4.6, { wall: "#e4dccc", roof: "#4a78a0" }); b.drum(0, 5, -0.4, 2.6, 2.6, 3, M.plain, WHITE, { seg: 16 }); b.dome(0, 8, -0.4, 2.7, 2.6, M.plain, "#a8d0e0"); f.door(0, 0.5, 3.5, 0, { w: 1.8, h: 2.6 });
    for (const [x, z, h] of [[-26, 27, 15], [-15, 7, 13], [2, 27, 15], [16, 6, 13], [30, 5, 15], [-28, 4, 13], [28, 27, 12]]) { const w = b.at(x, 0, z), y = c.land.heightAt(w[0], w[2]); if (y < c.land.topAt(w[0], w[2]) - 0.1) continue; mill(b, f, c, x, y - b.o[1], z, -0.25 + (x % 5) * 0.06, h, "#4a78a0"); }
  },
  span() {},
  // three furnace halls side by side, each with its stack
  ironworks(b, f) {
    for (const x of [-9, 0, 9]) {
      hallOf(b, f, x, 0, 0, 7.4, 13, 5, { wall: "#6e6a70", m: M.stone, roof: "#4a4650", axis: "z" }); b.box(x, -0.5, 0, 8.2, 1, 13.8, M.stone, "#8a8490");
      b.box(x + 2, 0, -4.4, 2, 13, 2, M.stone, BRICK); b.puff(x + 2, 13.4, -4.4, 2.4, "#7a7274");
      f.door(x, 0.4, 6.5, 0, { w: 2.2, h: 2.8 }); for (const s of [1, -1]) b.quad([x + s * 2.4 - 0.7, 1, 6.6], [x + s * 2.4 + 0.7, 1, 6.6], [x + s * 2.4 + 0.7, 3, 6.6], [x + s * 2.4 - 0.7, 3, 6.6], M.lamp, "#ff8a30"); b.lamp(x, 2, 8.4, 9, "#ff9a4a");
    }
  },
  resthouse(b, f) { hallOf(b, f, 0, 0, 0, 9, 7, 4, { wall: "#e2ccac", roof: "#c8683a" }); b.box(2.6, 3, -1.4, 1.1, 5, 1.1, M.stone, BRICK); b.puff(2.6, 8.4, -1.4, 1); f.door(0, 0, 3.5, 0, { w: 1.6, h: 2.4 }); b.lamp(1.8, 2.4, 4.4, 8); },
  chateau(b, f, c) {
    const w = "#b8a878", R = "#6a5426"; hallOf(b, f, 0, 0, -1, 18, 9, 8.6, { wall: w, m: M.stone, roof: R, floors: 2, rh: 5 }); for (const s of [1, -1]) { drumTower(b, f, s * 9, 0, 3, 2.6, 12, { wall: w, roof: R }); hallOf(b, f, s * 5.4, 0, 3.4, 4.6, 5, 9, { wall: w, m: M.stone, roof: R, axis: "z", floors: 2 }); } f.door(0, 0, 3.6, 0, { w: 2.2, h: 3.4, hex: "#4a2c1c" });
    for (const s of [1, -1]) { for (let k = 0; k < 8; k++) b.box(s * (3 + k * 1.6), -0.2, 11, 0.16, 2.4, 0.16, M.plain, DARK); b.box(s * 8.6, 1.9, 11, 11.4, 0.12, 0.12, M.plain, DARK); b.box(s * 2, -0.3, 11, 1, 3.4, 1, M.stone, GREY); c.tree("dead", ...b.at(s * 7, 0, 8.4), 1.7); }
  },
  park(b, f, c) {
    // hedged lawns, a lakeside pavilion, the gatehouse and the drowned tower
    const G = (x, z) => { const w = b.at(x, 0, z); return c.land.heightAt(w[0], w[2]) - b.o[1]; }, dry = (x, z) => { const w = b.at(x, 0, z); return c.land.heightAt(w[0], w[2]) > c.land.topAt(w[0], w[2]) - 0.05 && c.land.roadD[c.land.idx(w[0], w[2])] > 90; };
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const x = -88 + i * 27, z = -52 + j * 27; for (const s of [1, -1]) { for (let q = -10; q <= 10; q += 4) { if (Math.abs(q) > 3 && dry(x + q, z + s * 11)) hedge(b, x + q, z + s * 11, 4.05, 1.3, 1.6, G(x + q, z + s * 11)); if (Math.abs(q) > 3 && dry(x + s * 11, z + q)) hedge(b, x + s * 11, z + q, 1.3, 4.05, 1.6, G(x + s * 11, z + q)); } } if (!dry(x, z)) continue; const k = (i + j * 2) % 4, y = G(x, z); if (k === 0) flowerbed(f, x, z, 9, 9, ["#e85a7a", "#f4a0c0", "#f6f2f4"], y); else if (k === 1) for (const s of [1, -1]) for (const q of [1, -1]) c.tree("blossom", ...b.at(x + s * 5, 0, z + q * 5), 1.4); else if (k === 2) { flowerbed(f, x - 4, z, 3, 12, ["#b070d8", "#7a8ae8"], y); flowerbed(f, x + 4, z, 3, 12, ["#f2c040", "#f08a4a"], y); } else b.sub(x, y, z, 0, () => LANDMARKS.fountain(b, f, c)); }
    b.sub(-60, G(-60, 50), 50, 0, () => { hallOf(b, f, 0, 0, 0, 13, 9, 5, { roof: "#d9a233", wall: "#ecdcc2", floors: 1 }); for (const s of [1, -1]) tower(b, f, s * 8, 0, 0, 3.6, 8, { wall: "#e0d0b4", roof: "#d9a233", teeth: false }); f.door(0, 0, 4.5, 0, { w: 2.2, h: 3 }); });
    const w = c.tile([497, 786]), y = c.land.heightAt(...w), F = [b.o, b.yaw]; b.frame(w[0], y, w[1], 0); f.frame(w[0], y, w[1], 0); b.drum(0, -2, 0, 7, 6.6, 3, M.stone, "#8a8890", { seg: 20, cap: M.flag }); drumTower(b, f, 0, 1, 0, 4, 14, { wall: "#8a8890", roof: "#4a4a60", rh: 7 }); for (const s of [0.8, 2.4, 4, 5.6]) drumTower(b, f, Math.cos(s) * 5, 0, Math.sin(s) * 5, 1.2, 7, { wall: "#8a8890", roof: "#4a4a60", rows: 1 }); b.frame(...F[0], F[1]); f.frame(...F[0], F[1]);
    // the grey terraces against the mountain
    for (let k = 0; k < 5; k++) { const x = 48 + k * 6, z = -58; b.box(x, G(x, z) - 1, z, 6.2, 4 + k * 2.4, 26 - k * 3, M.stone, "#8e8a90", { top: M.flag }); } b.sub(62, G(62, -58) + 9, -58, 0, () => { b.quad([-4, 0.1, 6], [4, 0.1, 6], [4, 0.1, -6], [-4, 0.1, -6], M.water, "#3f8ab8"); });
  },
  estate(b, f, c) {
    // the manor at the head of its long garden, walled all round
    const W = "#e8dcc4", X = 27, Z0 = -60, Z1 = 58; for (const s of [1, -1]) { b.box(s * X, -1, (Z0 + Z1) / 2, 1.4, 4.4, Z1 - Z0, M.stone, PALE, { top: M.flag }); b.teeth(s * X, 3.4, (Z0 + Z1) / 2, 1.4, Z1 - Z0, M.stone, PALE); for (const z of [Z0, Z1]) tower(b, f, s * X, 0, z, 4, 7, { wall: PALE, roof: TEAL }); b.box(s * (X / 2 + 2), -1, Z1, X - 4, 4.4, 1.4, M.stone, PALE, { top: M.flag }); } b.box(0, -1, Z0, X * 2, 4.4, 1.4, M.stone, PALE, { top: M.flag }); for (const s of [1, -1]) { tower(b, f, s * 5, 0, Z1, 3.4, 7.6, { wall: PALE, roof: TEAL }); }
    hallOf(b, f, 0, 0, -30, 30, 12, 9.6, { wall: W, roof: "#c86a34", floors: 2, rh: 5.4 }); for (const s of [1, -1]) { hallOf(b, f, s * 15, 0, -28, 9, 17, 9.6, { wall: W, roof: "#c86a34", floors: 2, axis: "z", rh: 5 }); drumTower(b, f, s * 6, 0, -23.6, 1.9, 13, { wall: W, roof: "#c86a34" }); } b.box(0, 0, -23, 8, 11, 4, M.stone, W); b.gable(0, 11, -23, 8, 4, 3, "#c86a34", W, { axis: "z" }); f.door(0, 0, -21, 0, { w: 2.6, h: 4, hex: "#5a3020" }); steps(b, 0, 0, -21, 8, 3); for (const x of [-9, 9]) { b.box(x, 13, -32, 1.4, 5, 1.4, M.stone, BRICK); b.puff(x, 18, -32, 1.2); }
    b.box(0, -0.35, 18, 4, 0.5, 78, M.flag, PALE); b.box(0, -0.35, 14, 40, 0.5, 3.6, M.flag, PALE); b.sub(0, 0.1, 14, 0, () => LANDMARKS.fountain(b, f, c)); for (const s of [1, -1]) for (let k = 0; k < 5; k++) { const z = -10 + k * 14 + (k > 1 ? 0 : -2); if (Math.abs(z - 14) < 4) continue; hedge(b, s * 5, z, 0.9, 9, 1.1); hedge(b, s * 22, z, 0.9, 9, 1.1); flowerbed(f, s * 13.5, z, 12, 2.4, [["#e85a7a", "#f6f2f4"], ["#f2c040", "#f08a4a"], ["#b070d8", "#f4a0c0"]][k % 3]); for (const x of [8.5, 18.5]) b.cone(s * x, 0, z - 4.4, 1.2, 4, "#4e7a34", 10, M.hedge); }
  },
  league(b, f, c) {
    // the last castle, stepped up its rock over the falls
    const S = "#d8c8b4", R = "#b8584a", mid = "#c8b8a4"; b.box(0, -3, 0, 40, 4.4, 22, M.stone, mid, { top: M.flag }); b.box(0, 1.4, -4, 30, 8, 15, M.stone, S, { top: M.flag }); b.teeth(0, 9.4, -4, 30, 15, M.stone, S); b.teeth(0, 1.4, 0, 40, 22, M.stone, mid);
    for (const s of [1, -1]) { drumTower(b, f, s * 18.6, 1, 9.4, 3, 11, { wall: S, roof: R }); drumTower(b, f, s * 14.6, 1, 3.4, 2.8, 17, { wall: S, roof: R }); drumTower(b, f, s * 14.4, 1, -11, 3, 22, { wall: S, roof: R }); flag(b, s * 5, 9.4, 3, 7, "#d8a83a"); for (let k = 0; k < 4; k++) b.window(s * (4.4 + k * 2.4), 5.4, 3.5, 0, { w: 0.9, h: 2.6, fine: f, seed: 20 + k * 20 }); }
    b.box(0, 9.4, -6, 17, 9, 9, M.stone, S, { top: M.flag }); b.gable(0, 18.4, -6, 17, 9, 5, R, S, { over: 0.8 }); windows(b, f, -7.6, 7.6, 14, -1.5, 0, 6, { h: 3 }); tower(b, f, 0, 9.4, -7, 7, 24, { wall: S, teeth: true, roof: R, rh: 11 }); for (const s of [1, -1]) drumTower(b, f, s * 5.6, 18, -2, 1.5, 9, { wall: S, roof: R });
    mouth(b, 0, 1.6, 3.6, 0, 4, 6); b.quad([-1.4, 28, -3.44], [1.4, 28, -3.44], [1.4, 31, -3.44], [-1.4, 31, -3.44], M.lamp, "#ffd878"); steps(b, 0, 1.4, 4.6, 8, 4); for (const s of [1, -1]) { c.fire("brazier", ...b.at(s * 5, 1.4, 6.6), 1.6); b.lamp(s * 5, 3, 6.6, 9); }
  },
  starmeadow(b, f, c) { LANDMARKS.flowerfield(b, f, c, { r: 13 }); for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU; b.box(Math.cos(a) * 14, -0.6, Math.sin(a) * 14, 1.2, 3.6, 0.9, M.stone, GREY); } c.fire("halo", ...b.at(0, 1.6, 0), 2); },
  ironmine(b, f, c) { rock(b, c, 0, -1, -4, 4.4, 0.4, "#7a6a60", 0); rock(b, c, 6, -1, -3, 3, 2, "#7a6a60", 2); mouth(b, 0, 0, 1.4, 0, 3.4, 3.8); hallOf(b, f, -9, 0, 1, 6, 5, 3.2, { wall: "#a89080", m: M.stone, roof: "#5a4a44" }); for (let k = 0; k < 9; k++) f.box(0, 0, 2 + k * 1.2, 2, 0.12, 0.3, M.wood, "#5a4030"); for (const s of [1, -1]) f.box(s * 0.6, 0.1, 7, 0.12, 0.14, 11, M.plain, "#6a6a72"); f.box(0, 0.5, 6, 1.5, 1, 1.9, M.wood, "#7a5a44"); f.box(0, 1.4, 6, 1.3, 0.35, 1.6, M.plain, "#8a5a3a"); lampAt(b, 3, 0, 4); },
  moonpool(b, f, c) { b.drum(0, -0.6, 0, 6.6, 6.4, 0.9, M.stone, "#c8ccd8", { seg: 24 }); b.drum(0, 0.3, 0, 6.4, 5.4, 0.1, M.flag, "#d8dcea", { seg: 24 }); disc(b, 0, 0.2, 0, 5.5, "#6a90d0"); for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU; b.box(Math.cos(a) * 8, -0.4, Math.sin(a) * 8, 0.8, 2.4 + (k % 3), 0.8, M.stone, "#b8bccc"); } b.lamp(0, 1, 0, 11, "#9ab8ff"); c.fire("spirit", ...b.at(0, 0.3, 0), 2); },
  proving(b, f, c) {
    // the tower on its walled court
    const S = "#d4d0d8", R = "#5a5a86"; for (const s of [1, -1]) { b.box(s * 17, -1, 0, 1.6, 5, 34, M.stone, S, { top: M.flag }); b.teeth(s * 17, 4, 0, 1.6, 34, M.stone, S); for (const z of [-17, 17]) tower(b, f, s * 17, 0, z, 4.6, 8, { wall: S, roof: R }); b.box(s * 10.6, -1, 17, 11, 5, 1.6, M.stone, S, { top: M.flag }); } b.box(0, -1, -17, 34, 5, 1.6, M.stone, S, { top: M.flag }); b.box(0, -0.5, 0, 30, 0.8, 30, M.flag, PALE);
    b.box(0, 0.3, -4, 17, 7, 14, M.stone, S, { top: M.flag }); b.teeth(0, 7.3, -4, 17, 14, M.stone, S); for (let s = 0; s < 6; s++) { const w = 10.5 - s * 1.1, y = 7.3 + s * 5.4; b.box(0, y, -4, w, 5.4, w, M.stone, S); b.hip(0, y + 5.2, -4, w + 0.4, w + 0.4, 1.4, R, { over: 0.7 }); for (const a of [0, 1, 2, 3]) b.sub(0, y, -4, (a * Math.PI) / 2, () => windows(b, f, -w / 2 + 0.6, w / 2 - 0.6, 2.8, w / 2, 0, Math.max(2, 5 - s), { w: 0.8, h: 1.8 })); } b.hip(0, 40, -4, 4.6, 4.6, 7, R); b.drum(0, 46.6, -4, 0.14, 0.04, 4, M.plain, GOLD, { seg: 6 }); mouth(b, 0, 0.3, 3.05, 0, 3, 4.4); for (const s of [1, -1]) { c.fire("brazier", ...b.at(s * 4, 0.3, 6), 1.4); b.lamp(s * 4, 2, 6, 8); flag(b, s * 6.6, 7.3, 1.8, 6, "#d8503c"); }
    b.sub(0, 0.3, 11, 0, () => { b.box(0, 0, 0, 11, 0.12, 6, M.flag, "#c8a878"); for (const s of [1, -1]) b.box(s * 2.7, 0.13, 0, 0.14, 0.03, 6, M.plain, WHITE); });
  },
  battlepark(b, f, c) {
    // terraces inside terraces, a moat, and stairs that dare you
    const S = "#b8a48e"; for (const [w, d, h, z] of [[56, 40, 3, -26], [44, 30, 6, -28], [28, 18, 9, -30]]) { b.box(0, -1, z, w, h + 1, d, M.stone, shade(S, 0.92 + h * 0.012), { top: M.flag }); b.teeth(0, h, z, w, d, M.stone, S, 0.9); } b.quad([-9, 9.06, -26], [9, 9.06, -26], [9, 9.06, -34], [-9, 9.06, -34], M.water, "#3f8ab8"); for (let k = 0; k < 10; k++) b.box(0, -0.5, -5.6 + k * -0 + (10 - k) * 0.7 - 1, 6, 0.4 + k * 0.32, 0.72, M.flag, PALE);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const x = -22 + i * 22, z = 12 + j * 22; for (const s of [1, -1]) { hedge(b, x, z + s * 8, 14, 1.2, 1.7); hedge(b, x + s * 8, z, 1.2, 14, 1.7); } if ((i + j) % 2) { b.box(x, -0.3, z, 9, 0.5, 9, M.flag, "#c8a878"); f.box(x, 0.21, z, 0.16, 0.03, 9, M.plain, WHITE); } else { b.drum(x, -0.4, z, 3.6, 3.4, 1.2, M.stone, S, { seg: 16 }); disc(b, x, 0.6, z, 3.3); } } hallOf(b, f, -21, 3, -40, 7, 6, 4, { roof: "#7a4a92" });
  },
  baths(b, f, c) { for (let k = 0; k < 14; k++) { const a = (k / 14) * TAU, r = 16.5, p = b.at(Math.cos(a) * r, 0, Math.sin(a) * r * 0.8), y = c.land.heightAt(p[0], p[2]) - b.o[1]; if (k === 3 || k === 4) continue; rock(b, c, Math.cos(a) * r, y - 0.4, Math.sin(a) * r * 0.8, 0.9 + (k % 3) * 0.3, k, "#9a8c80", k); } const p = b.at(-19, 0, -3), y = c.land.heightAt(p[0], p[2]) - b.o[1]; hallOf(b, f, -19, y, -3, 6, 9, 3.6, { roof: "#4a8a72", wall: "#d8c4a0", axis: "z" }); for (const [x, z] of [[-4, 0], [4, -3], [2, 4], [-3, -5]]) b.puff(x, 1.2, z, 2.2, "#f4f6fa"); },
};
/** Road-builders' pieces: a bridge over water, the mouth of a tunnel, and the Long Span. */
export function bridge(b, { a, b: e, w }) {
  const L = Math.hypot(e[0] - a[0], e[2] - a[2]), yaw = Math.atan2(e[0] - a[0], e[2] - a[2]), n = Math.max(4, Math.ceil(L / 1.4)), S = "#c4b49c", arch = Math.min(1.4, L * 0.05);
  b.frame(a[0], 0, a[2], yaw);
  const top = (t) => a[1] + (e[1] - a[1]) * t + Math.sin(t * Math.PI) * arch + 0.12, spans = Math.max(1, Math.round(L / 11)), low = (t) => { const q = (t * spans) % 1, up = Math.sqrt(Math.max(0, 1 - ((q - 0.5) / 0.42) ** 2)); return top(t) - 0.8 - (1 - up) * 6; };
  for (let k = 0; k < n * 3; k++) {
    const t0 = k / (n * 3), t1 = (k + 1) / (n * 3), z0 = t0 * L, z1 = t1 * L, h = w / 2;
    b.quad([-h, top(t0), z0], [-h, top(t1), z1], [h, top(t1), z1], [h, top(t0), z0], M.flag, S);
    b.quad([h, low(t0), z0], [-h, low(t0), z0], [-h, low(t1), z1], [h, low(t1), z1], M.stone, "#8a7e70");
    for (const s of [1, -1]) { const o = s * h, i = s * (h - 0.32), p = [[o, low(t0), z0], [o, low(t1), z1], [o, top(t1) + 0.9, z1], [o, top(t0) + 0.9, z0]], q = [[i, top(t0), z0], [i, top(t1), z1], [i, top(t1) + 0.9, z1], [i, top(t0) + 0.9, z0]], r = [[o, top(t0) + 0.9, z0], [o, top(t1) + 0.9, z1], [i, top(t1) + 0.9, z1], [i, top(t0) + 0.9, z0]]; if (s < 0) { b.quad(...p, M.stone, S); b.quad(...q.reverse(), M.stone, S); b.quad(...r.reverse(), M.stone, S); } else { b.quad(...p.reverse(), M.stone, S); b.quad(...q, M.stone, S); b.quad(...r, M.stone, S); } }
  }
  for (const z of [0, L]) for (const s of [1, -1]) { b.box((s * w) / 2, top(z / L) - 3, z, 0.9, 4.6, 0.9, M.stone, S); b.box((s * w) / 2, top(z / L) + 1.6, z, 0.5, 0.5, 0.5, M.lamp, "#ffb45a"); b.lamp((s * w) / 2, top(z / L) + 1, z, 5); }
}
export function portal(b, c, { x, y, z, turn }) {
  b.frame(x, y, z, turn);
  mouth(b, 0, 0, 0, 0, 4.4, 5); b.box(0, 5.2, -1, 9, 1.6, 3, M.stone, "#a09484", { top: M.flag }); for (const s of [1, -1]) { b.box(s * 4, -1, -0.6, 2.4, 6.4, 2.6, M.stone, "#988c7c"); b.box(s * 3.1, 2.6, 0.9, 0.4, 0.5, 0.4, M.lamp, "#ffb45a"); rock(b, c, s * 6.4, -1, -1.6, 3, s, "#8a7864", s > 0 ? 1 : 2); } rock(b, c, 0, 4, -4, 3.6, 1, "#8a7864", 0); b.lamp(0, 2.6, 2, 8);
}
export function span(b, f, land, A, B) {
  // piers sixty paces apart, and the straightest road in the land
  const L = Math.hypot(B[0] - A[0], B[2] - A[2]), yaw = Math.atan2(B[0] - A[0], B[2] - A[2]), S = "#d8d2c8", R = "#c8402f", n = Math.round(L / 14), top = (t) => A[1] + (B[1] - A[1]) * t;
  b.frame(A[0], 0, A[2], yaw); f.frame(A[0], 0, A[2], yaw);
  for (let k = 0; k < n; k++) for (let q = 0; q < 8; q++) {
    const t0 = (k + q / 8) / n, t1 = (k + (q + 1) / 8) / n, z0 = t0 * L, z1 = t1 * L, h = 3.6, lo = (t, u) => top(t) - 1.4 - (1 - Math.sin(u * Math.PI) ** 0.6) * 5.5;
    b.quad([-h, top(t0), z0], [-h, top(t1), z1], [h, top(t1), z1], [h, top(t0), z0], M.flag, "#e8e4dc"); b.quad([h, lo(t0, q / 8), z0], [-h, lo(t0, q / 8), z0], [-h, lo(t1, (q + 1) / 8), z1], [h, lo(t1, (q + 1) / 8), z1], M.stone, "#a8a094");
    for (const s of [1, -1]) { const p = [[s * h, lo(t0, q / 8), z0], [s * h, lo(t1, (q + 1) / 8), z1], [s * h, top(t1) + 1, z1], [s * h, top(t0) + 1, z0]], i = [[s * 3.2, top(t0), z0], [s * 3.2, top(t1), z1], [s * 3.2, top(t1) + 1, z1], [s * 3.2, top(t0) + 1, z0]], r = [[s * h, top(t0) + 1, z0], [s * h, top(t1) + 1, z1], [s * 3.2, top(t1) + 1, z1], [s * 3.2, top(t0) + 1, z0]]; if (s < 0) { b.quad(...p, M.stone, S); b.quad(...i.reverse(), M.stone, S); b.quad(...r.reverse(), M.stone, S); } else { b.quad(...p.reverse(), M.stone, S); b.quad(...i, M.stone, S); b.quad(...r, M.stone, S); }
      b.sub(s * 3.4, top((t0 + t1) / 2) + 1, (z0 + z1) / 2, 0, () => { b.box(0, 0.55, 0, 0.3, 0.3, z1 - z0 + 0.04, M.plain, R, { under: true }); b.box(0, 0, 0, 0.24, 0.6, 0.3, M.plain, R); }); }
  }
  for (let k = 0; k <= n; k++) { const t = k / n, z = t * L, w = b.at(0, 0, z), g = land.heightAt(w[0], w[2]) - 3, y = top(t) - 1.2; if (y > g) b.box(0, g, z, 6.6, y - g, 2.4, M.stone, S); for (const s of [1, -1]) { b.box(s * 3.5, top(t), z, 0.8, 1.6, 0.8, M.stone, S); if (k % 2 === 0) { b.box(s * 3.5, top(t) + 1.6, z, 0.12, 2.2, 0.12, M.plain, DARK); b.box(s * 3.5, top(t) + 3.8, z, 0.4, 0.46, 0.4, M.lamp, "#ffb45a"); b.lamp(s * 3.5, top(t) + 0.3, z, 7); } } }
  for (const [t, d] of [[0, -1], [1, 1]]) for (const s of [1, -1]) { const z = t * L - d * 3; tower(b, f, s * 5.4, top(t) - 6, z, 4, 17, { wall: S, roof: "#6f7c92", rows: 3 }); }
}
