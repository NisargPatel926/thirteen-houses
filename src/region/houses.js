// The houses: cottages, tall town houses, shops with awnings, round houses with domes, and sheds, all drawn
// by one function from the few numbers the bake wrote down for each.

import { M, shade } from "./mason.js";
import { Rng } from "../util/rng.js";

const TIMBER = ["#5a3a26", "#6e4a30", "#4a3428"], SHUTTERS = ["#3f6e8a", "#6a8a4a", "#a84a3a", "#c08a3a", "#5a4a7a", "#e6dcc8"], AWNINGS = ["#c8443c", "#3f7ab0", "#d8982c", "#4a9a6a", "#8a4a8a"], BLOOMS = ["#e8607a", "#f0c040", "#f4f0f0", "#b070d0"];
const FLOOR = 2.6;

export function house(b, f, [x, z, y, yaw, w, d, storeys, kind, ri, wi, seed], st) {
  const r = new Rng(seed + 1), roof = shade(st.roofs[ri], 0.9 + r.next() * 0.2), wall = shade(st.walls[wi], 0.94 + r.next() * 0.1);
  const timber = r.pick(TIMBER), shut = r.next() < 0.6 ? r.pick(SHUTTERS) : null, trim = r.pick(["#efe6d4", "#d8c8ac", timber]);
  const glow = () => r.int(0, 254);
  b.frame(x, y, z, yaw);
  f.frame(x, y, z, yaw);
  if (kind === 4) { // a shed or workshop
    b.box(0, -0.6, 0, w, 2.8, d, M.wood, shade(r.pick(["#9a7450", "#8a6444", "#a88258"]), 0.95 + r.next() * 0.1));
    b.gable(0, 2.2, 0, w, d, d * 0.36, roof, "#8a6444", { wallM: M.wood });
    f.door(0, 0, d / 2, 0, { w: 1.6, h: 1.8, hex: timber });
    if (r.next() < 0.6) f.box(w / 2 + 0.5, 0, 0.4, 0.9, 0.9, 1.6, M.logs, "#8a6a4a");
    return;
  }
  if (kind === 3) { // round, under a dome
    const R = Math.min(w, d) / 2, h = storeys * FLOOR + 0.4;
    b.drum(0, -0.8, 0, R, R, h + 0.8, M.plain, wall, { seg: 18 });
    b.drum(0, h - 0.1, 0, R + 0.25, R + 0.25, 0.4, M.stone, "#d8d0c4", { seg: 18, cap: M.flag });
    b.dome(0, h + 0.3, 0, R + 0.05, R * 0.92, M.roof, roof, { seg: 18 });
    b.drum(0, h + 0.2 + R * 0.92, 0, 0.35, 0.28, 0.7, M.plain, "#efe6d4", { seg: 8 });
    b.cone(0, h + 0.9 + R * 0.92, 0, 0.45, 0.9, roof, 8);
    for (let s = 0; s < storeys; s++) for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      if (s === 0 && k === 0) continue;
      b.window(Math.sin(a) * R, 1.4 + s * FLOOR, Math.cos(a) * R, a, { trim, fine: f, seed: glow() });
    }
    f.door(0, 0, R, 0, { hex: timber });
    return;
  }
  if (kind === 5) { block(b, f, r, w, d, storeys, wall, trim, glow); return; }
  if (kind === 6) { cottage(b, f, r, w, d, roof, st.cottageWalls ? r.pick(st.cottageWalls) : wall, glow); return; }
  if (kind === 7) { arched(b, f, r, w + 0.8, d, Math.min(2, storeys), wall, glow); return; }
  if (kind === 8) { terrace(b, f, r, w, d, Math.min(3, storeys), roof, wall, glow); return; }
  const shop = kind === 2, stoneBase = st.dense > 0.7 || r.next() < 0.5;
  b.box(0, -0.9, 0, w + 0.24, 1.2, d + 0.24, M.stone, "#a89a8a"); // the footing
  // each storey leans out a little over the one below
  let hw = w, hd = d, top = 0.25;
  const jut = storeys > 1 ? 0.22 : 0;
  for (let s = 0; s < storeys; s++) {
    if (s) { hw += jut * 0.6; hd += jut; }
    const h = s ? FLOOR : FLOOR + 0.25, stone = s === 0 && stoneBase && storeys > 1;
    b.box(0, top, 0, hw, h, hd, stone ? M.stone : M.plain, stone ? shade(wall, 0.86) : wall);
    if (s) f.box(0, top - 0.12, 0, hw + 0.12, 0.24, hd + 0.12, M.wood, timber, { under: true });
    // timber frame on the plastered floors
    if (!stone && r.next() < 0.85) {
      for (const sx of [1, -1]) for (const sz of [1, -1]) f.box(sx * (hw / 2 - 0.08), top, sz * (hd / 2 - 0.08), 0.26, h, 0.26, M.wood, timber);
      if (s && hw > 5) for (const sz of [1, -1]) f.box(0, top, sz * (hd / 2), 0.18, h, 0.1, M.wood, timber);
    }
    const nx = Math.max(1, Math.floor((hw - 1) / 1.9)), nz = Math.max(1, Math.floor((hd - 1.4) / 2.2)), mid = top + h * 0.54;
    for (let k = 0; k < nx; k++) {
      const wx = ((k + 0.5) / nx - 0.5) * (hw - 0.7);
      if (s === 0 && (shop || Math.abs(wx - doorX(nx, hw)) < 0.7)) { /* the door, or the shop front */ } else b.window(wx, mid, hd / 2, 0, { trim, shutter: shut, fine: f, seed: glow(), box: s < 2 && r.next() < 0.22 ? r.pick(BLOOMS) : null });
      if (r.next() < 0.7) b.window(wx, mid, -hd / 2, Math.PI, { trim, fine: f, seed: glow() });
    }
    for (let k = 0; k < nz; k++) { const wz = ((k + 0.5) / nz - 0.5) * (hd - 0.8); for (const sx of [1, -1]) if (r.next() < 0.8) b.window(sx * hw / 2, mid, wz, (sx * Math.PI) / 2, { trim, fine: f, seed: glow() }); }
    top += h;
  }
  if (shop) {
    const a = r.pick(AWNINGS), n = Math.round((w - 0.6) / 0.55);
    for (const s of [1, -1]) b.window(s * w * 0.27, 1.35, d / 2, 0, { w: w * 0.32, h: 1.5, trim: timber, fine: f, seed: 20 });
    f.door(0, 0.2, d / 2, 0, { hex: a, trim: timber });
    for (let k = 0; k < n; k++) {
      const x0 = -((w - 0.6) / 2) + (k * (w - 0.6)) / n, x1 = x0 + (w - 0.6) / n;
      b.quad([x0, 2.2, d / 2 + 1.5], [x1, 2.2, d / 2 + 1.5], [x1, 2.8, d / 2], [x0, 2.8, d / 2], M.plain, k % 2 ? "#f4ecdc" : a);
      f.quad([x0, 1.95, d / 2 + 1.5], [x1, 1.95, d / 2 + 1.5], [x1, 2.2, d / 2 + 1.5], [x0, 2.2, d / 2 + 1.5], M.plain, k % 2 ? "#f4ecdc" : a);
    }
    f.box(w / 2 - 0.2, 2.9, d / 2 + 0.7, 0.08, 0.9, 0.9, M.wood, a);
  } else f.door(doorX(Math.max(1, Math.floor((w - 1) / 1.9)), w), 0.2, d / 2, 0, { hex: shut ?? timber, trim });
  // the roof: ridge along the street or gable to it, or hipped
  const steep = st.snow ? 0.72 : 0.5;
  let ridge;
  if (kind === 1) { ridge = Math.min(hw, hd) * steep; b.hip(0, top, 0, hw, hd, ridge, roof); }
  else {
    const axis = hw > hd * 1.05 ? (r.next() < 0.8 ? "x" : "z") : "z", span = axis === "x" ? hd : hw;
    ridge = span * steep;
    b.gable(0, top, 0, hw, hd, ridge, roof, wall, { axis, over: 0.5 });
    if (axis === "z") b.window(0, top + ridge * 0.36, hd / 2, 0, { w: 0.7, h: 0.8, trim, fine: f, seed: glow() });
    else if (storeys > 1 && r.next() < 0.6) { // a dormer
      const y0 = top + ridge * 0.22;
      b.box(0, y0, hd * 0.3, 1.4, 1.3, hd * 0.3, M.plain, wall);
      b.gable(0, y0 + 1.3, hd * 0.3, 1.4, hd * 0.3, 0.6, roof, wall, { axis: "z", over: 0.2, thick: 0.12 });
      b.window(0, y0 + 0.7, hd * 0.45, 0, { w: 0.7, h: 0.85, trim, fine: f, seed: glow() });
    }
  }
  if (r.next() < (st.chimneys ? 0.95 : 0.6)) {
    const cx = (r.next() < 0.5 ? 1 : -1) * hw * 0.27, cz = -hd * 0.2, h = ridge + 0.9;
    b.box(cx, top, cz, 0.75, h, 0.75, M.stone, "#9a7a68"); f.box(cx, top + h, cz, 0.95, 0.2, 0.95, M.stone, "#7a6458");
    if (r.next() < 0.5) b.puff(cx, top + h + 0.3, cz, 0.8);
  }
}

const DOORBLUE = "#2f6aa8", STONEY = "#d4ccc2";
/** A square block of rooms: rows of deep windows, a heavy parapet, something always standing on the roof. */
function block(b, f, r, w, d, n, wall, trim, glow) {
  const h = n * 2.7 + 0.8, dark = shade(wall, 0.6), pale = shade(wall, 1.22);
  b.box(0, -0.9, 0, w + 0.3, 1.5, d + 0.3, M.stone, dark);
  b.box(0, 0.6, 0, w, h, d, M.plain, wall);
  for (const sx of [1, -1]) for (const sz of [1, -1]) b.box(sx * (w / 2 - 0.2), 0.6, sz * (d / 2 - 0.2), 0.66, h, 0.66, M.stone, pale);
  b.box(0, 0.6 + h, 0, w + 0.7, 0.5, d + 0.7, M.plain, pale, { top: M.flag, topHex: shade(wall, 0.8), under: true });
  for (const s of [1, -1]) { b.box(0, 1.1 + h, s * (d / 2 + 0.2), w + 0.7, 0.55, 0.3, M.plain, dark); b.box(s * (w / 2 + 0.2), 1.1 + h, 0, 0.3, 0.55, d + 0.1, M.plain, dark); }
  const nx = Math.max(2, Math.round(w / 2)), nz = Math.max(2, Math.round(d / 2.2));
  for (let s = 0; s < n; s++) {
    const y = 2 + s * 2.7;
    if (s) f.box(0, 0.6 + s * 2.7, 0, w + 0.16, 0.16, d + 0.16, M.plain, dark, { under: true });
    for (let k = 0; k < nx; k++) { const x = ((k + 0.5) / nx - 0.5) * (w - 1); if (s || Math.abs(x) > 1) b.window(x, y, d / 2, 0, { w: 1, h: 1.35, trim: dark, fine: f, seed: glow() }); b.window(x, y, -d / 2, Math.PI, { w: 1, h: 1.35, trim: dark, fine: f, seed: glow() }); }
    for (let k = 0; k < nz; k++) for (const sx of [1, -1]) b.window((sx * w) / 2, y, ((k + 0.5) / nz - 0.5) * (d - 1), (sx * Math.PI) / 2, { w: 1, h: 1.35, trim: dark, fine: f, seed: glow() });
  }
  f.door(0, 0.4, d / 2, 0, { w: 1.5, h: 2, hex: DOORBLUE, trim: pale }); b.box(0, 2.6, d / 2 + 0.6, 2.4, 0.2, 1.2, M.plain, DOORBLUE, { under: true });
  const top = 1.1 + h, q = r.next();
  if (q < 0.45) { b.box(w * 0.18, top, -d * 0.16, w * 0.4, 1.7, d * 0.4, M.plain, wall, { top: M.flag, topHex: dark }); b.box(w * 0.18, top + 1.7, -d * 0.16, w * 0.46, 0.2, d * 0.46, M.plain, pale); }
  else if (q < 0.7) { for (const s of [1, -1]) f.box(-w * 0.2 + s * 0.5, top, 0, 0.14, 1, 0.14, M.wood, "#4a3a30"); b.drum(-w * 0.2, top + 0.8, 0, 1, 1, 1.5, M.wood, "#9a7450", { seg: 10 }); b.cone(-w * 0.2, top + 2.3, 0, 1.2, 0.8, "#5a6470", 10); }
  else b.box(0, top - 0.42, 0, w * 0.7, 0.5, d * 0.62, M.hedge, "#5a9a3c");
}
/** A steep front gable with pale timber along its edge and a blue door under it. */
function cottage(b, f, r, w, d, roof, wall, glow) {
  const h = 2.5, R = Math.min(w, 7) * 0.72, W = Math.min(w, 7);
  b.box(0, -0.9, 0, W + 0.3, 1.2, d + 0.3, M.stone, "#8a8494"); b.box(0, 0.2, 0, W, h, d, M.plain, wall);
  b.gable(0, 0.2 + h, 0, W, d, R, roof, wall, { axis: "z", over: 0.8, thick: 0.34 });
  for (const s of [1, -1]) { // pale boards up the front edge, and the ridge logs of an old roof
    const e = 0.8 * (R / (W / 2)), z = d / 2 + 0.69;
    for (const q of [1, -1]) { const p = [[q * (W / 2 + 0.8), 0.2 + h - e, s * z], [0, 0.2 + h + R, s * z], [0, 0.6 + h + R + 0.1, s * z], [q * (W / 2 + 0.8), 0.6 + h - e + 0.1, s * z]]; b.quad(...(q * s > 0 ? p : p.reverse()), M.plain, "#eeeaf4"); }
  }
  for (const z of [-0.3, 0.05, 0.4]) b.box(0, 0.5 + h + R, z * d, 1.1, 0.24, 0.3, M.wood, "#cfc8d4");
  f.box(0, 0.2 + h - 0.1, d / 2 + 0.03, W, 0.22, 0.12, M.wood, "#7a6a8a"); for (const s of [1, -1]) f.box(s * (W / 2 - 0.1), 0.2, d / 2, 0.3, h, 0.24, M.wood, "#7a6a8a");
  b.window(0, 0.2 + h + R * 0.34, d / 2, 0, { w: 1, h: 1, trim: "#7a6a8a", fine: f, seed: glow() });
  b.window(W * 0.27, 1.6, d / 2, 0, { w: 1.2, h: 1.2, trim: "#eeeaf4", fine: f, seed: glow() }); f.door(-W * 0.2, 0.2, d / 2, 0, { w: 1.2, hex: DOORBLUE, trim: "#eeeaf4" });
  for (const s of [1, -1]) for (const z of [-0.22, 0.22]) b.window((s * W) / 2, 1.5, z * d, (s * Math.PI) / 2, { w: 0.9, h: 1, trim: "#eeeaf4", fine: f, seed: glow() });
  b.window(0, 1.5, -d / 2, Math.PI, { trim: "#eeeaf4", fine: f, seed: glow() });
  if (r.next() < 0.6) { b.box(W * 0.27, 0.2 + h, -d * 0.24, 0.7, R + 0.7, 0.7, M.stone, "#8a7a78"); if (r.next() < 0.6) b.puff(W * 0.27, h + R + 1.2, -d * 0.24, 0.8); }
}
/** A half-barrel of a roof with ribs over it, from x to x: what inns, stores and lodging houses wear. */
export function barrel(b, y, w, d, h, hex, rib, { m = M.roof, z = 0, x = 0, seg = 10, ribs = 3, wall, over = 0.45 } = {}) {
  const D = d / 2 + over, L = w / 2 + over, rows = [], end = (s) => { const pts = []; for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI; pts.push([x + s * (L - 0.25), y + Math.sin(a) * h, z + Math.cos(a) * D]); } return pts; };
  for (const s of [-1, 1]) { const row = []; for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI, ny = Math.sin(a) * D, nz = Math.cos(a) * h, l = Math.hypot(ny, nz); row.push([x + s * L, y + Math.sin(a) * h, z + Math.cos(a) * D, 0, ny / l, nz / l]); } rows.push(row); }
  // the sheet runs along the curve, so its texture does too
  b.sheet(rows[0].map((p, k) => [p, rows[1][k]]), m, hex, { su: w / 2, sv: (Math.PI * D) / 2 / seg });
  for (const s of [1, -1]) { const e = end(s); for (let k = 0; k < seg; k++) { const p = [[x + s * (L - 0.25), y, z], e[k], e[k + 1]]; b.quad(...(s > 0 ? [p[0], p[1], p[2], p[2]] : [p[0], p[2], p[1], p[1]]), M.plain, wall ?? shade(hex, 0.8)); } }
  for (let q = 0; q < ribs; q++) { const X = x + (ribs === 1 ? 0 : (q / (ribs - 1) - 0.5) * (L * 2 - 0.4)); for (let k = 0; k < seg; k++) { const at = (j, e) => { const a = (j / seg) * Math.PI; return [y + Math.sin(a) * (h + e), z + Math.cos(a) * (D + e)]; }, [y0, z0] = at(k, 0.16), [y1, z1] = at(k + 1, 0.16), [y2, z2] = at(k, -0.02), [y3, z3] = at(k + 1, -0.02); b.quad([X - 0.22, y0, z0], [X + 0.22, y0, z0], [X + 0.22, y1, z1], [X - 0.22, y1, z1], M.plain, rib); for (const s of [1, -1]) b.quad([X + s * 0.22, y0, z0], [X + s * 0.22, y2, z2], [X + s * 0.22, y3, z3], [X + s * 0.22, y1, z1], M.plain, rib); } }
}
/** A lodging house under a ribbed brown arch. */
function arched(b, f, r, w, d, n, wall, glow) {
  const h = n * 2.6 + 0.3, tan = r.pick(["#b8713a", "#a8622e", "#c07c44"]), W = "#f0e8dc";
  b.box(0, -0.9, 0, w + 0.2, 1.4, d + 0.2, M.stone, "#9a8a80"); b.box(0, 0.4, 0, w, h, d, M.plain, W); b.box(0, 0.4 + h, 0, w + 0.7, 0.3, d + 0.7, M.plain, "#8a4a26", { under: true });
  barrel(b, 0.7 + h, w, d, d * 0.36, tan, "#8a4a26", { ribs: Math.max(3, Math.round(w / 2.2)), wall: W });
  const nx = Math.max(2, Math.round(w / 2)), nz = 2;
  for (let s = 0; s < n; s++) for (let k = 0; k < nx; k++) { const x = ((k + 0.5) / nx - 0.5) * (w - 0.8); if (s || Math.abs(x) > 1.1 || nx % 2 === 0) if (s || Math.abs(x) > 1.3) b.window(x, 1.8 + s * 2.6, d / 2, 0, { w: 1.1, h: 1.2, trim: "#8a6a50", fine: f, seed: glow() }); b.window(x, 1.8 + s * 2.6, -d / 2, Math.PI, { w: 1, h: 1.2, trim: "#8a6a50", fine: f, seed: glow() }); }
  for (let s = 0; s < n; s++) for (let k = 0; k < nz; k++) for (const q of [1, -1]) b.window((q * w) / 2, 1.8 + s * 2.6, (k - 0.5) * d * 0.45, (q * Math.PI) / 2, { trim: "#8a6a50", fine: f, seed: glow() });
  f.door(0, 0.3, d / 2, 0, { w: 1.7, h: 2, hex: DOORBLUE, trim: "#8a6a50" }); f.box(0, 2.6, d / 2 + 0.5, 2.6, 0.18, 1, M.plain, "#8a4a26");
}
/** Workshops and shops in a row: a blue footing, pale walls, a slate top set back behind a kerb. */
function terrace(b, f, r, w, d, n, roof, wall, glow) {
  const h = n * 2.6 + 0.4, base = r.pick(["#4a6a9a", "#5a6a86", "#7a5a50"]);
  b.box(0, -0.9, 0, w + 0.24, 1.9, d + 0.24, M.stone, base); b.box(0, 1, 0, w, h - 0.6, d, M.plain, wall); b.box(0, h + 0.4, 0, w + 0.5, 0.36, d + 0.5, M.plain, shade(wall, 1.12), { under: true });
  b.quad([-w / 2, h + 0.7, d / 2], [w / 2, h + 0.7, d / 2], [w / 2 - 0.9, h + 1.8, d / 2 - 1.3], [-w / 2 + 0.9, h + 1.8, d / 2 - 1.3], M.roof, roof); b.quad([w / 2, h + 0.7, -d / 2], [-w / 2, h + 0.7, -d / 2], [-w / 2 + 0.9, h + 1.8, -d / 2 + 1.3], [w / 2 - 0.9, h + 1.8, -d / 2 + 1.3], M.roof, roof);
  b.quad([w / 2, h + 0.7, d / 2], [w / 2, h + 0.7, -d / 2], [w / 2 - 0.9, h + 1.8, -d / 2 + 1.3], [w / 2 - 0.9, h + 1.8, d / 2 - 1.3], M.roof, roof); b.quad([-w / 2, h + 0.7, -d / 2], [-w / 2, h + 0.7, d / 2], [-w / 2 + 0.9, h + 1.8, d / 2 - 1.3], [-w / 2 + 0.9, h + 1.8, -d / 2 + 1.3], M.roof, roof);
  b.box(0, h + 1.3, 0, w - 1.7, 0.55, d - 2.5, M.plain, shade(roof, 0.8), { top: M.flag, topHex: shade(roof, 1.1) });
  if (r.next() < 0.5) { b.box(w * 0.2, h + 1.8, 0, 0.9, 1.3, 0.9, M.stone, "#7a6a68"); b.puff(w * 0.2, h + 3.2, 0, 0.8); } else b.box(-w * 0.18, h + 1.8, 0, 1.5, 0.7, 1.2, M.plain, "#c8ccd4");
  const nx = Math.max(2, Math.round(w / 1.9));
  for (let s = 0; s < n; s++) for (let k = 0; k < nx; k++) { const x = ((k + 0.5) / nx - 0.5) * (w - 0.7); if (s || k) b.window(x, 2 + s * 2.6, d / 2, 0, { w: 1.15, h: 1.15, trim: "#e8e8ee", fine: f, seed: glow() }); b.window(x, 2 + s * 2.6, -d / 2, Math.PI, { w: 1, trim: "#e8e8ee", fine: f, seed: glow() }); }
  for (let s = 0; s < n; s++) for (const q of [1, -1]) for (const z of [-0.24, 0.24]) b.window((q * w) / 2, 2 + s * 2.6, z * d, (q * Math.PI) / 2, { trim: "#e8e8ee", fine: f, seed: glow() });
  const x0 = (0.5 / nx - 0.5) * (w - 0.7); f.door(x0, 0.2, d / 2, 0, { w: 1.2, h: 2, hex: "#3a4a6a", trim: "#e8e8ee" }); f.box(x0, 2.45, d / 2 + 0.45, 1.7, 0.16, 0.9, M.plain, r.pick(AWNINGS));
}
const doorX = (nx, w) => (nx % 2 ? 0 : (0.5 / nx) * (w - 0.7));

/** The things that stand about a town. */
export function prop(f, kit, kind, x, y, z, yaw, seed) {
  const r = new Rng(seed + 7), P = kit.castle;
  f.frame(x, y, z, yaw);
  if (kind === "stall") {
    const a = r.pick(AWNINGS);
    f.box(0, 0, 0, 2.6, 0.95, 1.1, M.wood, "#9a7048");
    for (const s of [1, -1]) { f.box(s * 1.35, 0, 0.6, 0.12, 2.3, 0.12, M.wood, "#6e4a30"); f.box(s * 1.35, 0, -0.7, 0.12, 2.8, 0.12, M.wood, "#6e4a30"); }
    for (let k = 0; k < 6; k++) f.quad([-1.6 + k * 0.533, 2.2, 1], [-1.067 + k * 0.533, 2.2, 1], [-1.067 + k * 0.533, 2.85, -0.9], [-1.6 + k * 0.533, 2.85, -0.9], M.plain, k % 2 ? "#f6efe0" : a);
    for (let k = 0; k < 9; k++) f.box(-1.05 + (k % 5) * 0.52, 0.95, k < 5 ? 0.25 : -0.2, 0.34, 0.2 + r.next() * 0.12, 0.3, M.plain, r.pick(["#d8523c", "#e8a030", "#7aa83c", "#e8d8a0", "#a85a8a", "#c87a3a"]));
    f.lamp(0, 2, 0.4, 4);
  } else if (kind === "fence") { // a paling, seed/100 long
    const L = seed / 100, n = Math.max(1, Math.round(L / 0.62)), hex = r.pick(["#e8e0d0", "#c8a878", "#d8cbb4"]);
    for (const h of [0.34, 0.78]) f.box(0, h, 0, L, 0.1, 0.08, M.wood, hex);
    for (let k = 0; k <= n; k++) f.box((k / n - 0.5) * L, -0.2, 0, k % 4 ? 0.13 : 0.2, k % 4 ? 1.24 : 1.4, 0.13, M.wood, hex);
  } else if (kind === "path") { const L = seed / 100, n = Math.max(1, Math.round(L / 0.95)); for (let k = 0; k < n; k++) f.box((k % 2 ? 0.07 : -0.07), -0.2, ((k + 0.5) / n - 0.5) * L, 1.15 + (k % 3) * 0.08, 0.27, L / n - 0.12, M.flag, "#c4b8a4");
  } else if (kind === "bench") f.model(P.pBench[0], 0, 0, 0, 0, 1.15, M.wood, "#9a7048");
  else if (kind === "barrel") { for (let k = 0; k < 1 + (seed % 3); k++) f.model(P.pBarrel[0], (k % 2) * 0.95, 0, k > 1 ? 0.9 : 0, 0, 1.1, M.wood, "#8a5e3c"); }
  else if (kind === "crate") { f.box(0, 0, 0, 0.95, 0.9, 0.95, M.wood, "#a87e52"); f.box(0.9, 0, 0.35, 0.75, 0.7, 0.75, M.wood, "#96704a"); if (seed % 2) f.box(0.2, 0.9, 0.1, 0.7, 0.65, 0.7, M.wood, "#b08a5c"); }
  else if (kind === "cart") {
    f.box(0, 0.65, 0, 1.4, 0.16, 2.4, M.wood, "#8a6240"); for (const s of [1, -1]) { f.box(s * 0.66, 0.8, 0, 0.1, 0.5, 2.4, M.wood, "#9a7048"); f.sub(s * 0.85, 0.6, -0.2, Math.PI / 2, () => { f.sub(0, 0, 0, 0, () => wheel(f, 0.6)); }); }
    f.box(0, 0.8, -0.2, 1.2, 0.5, 1.6, M.plain, r.pick(["#d8b050", "#8aa84a", "#c87a3a"])); for (const s of [1, -1]) f.box(s * 0.5, 0.6, 1.9, 0.1, 0.1, 1.6, M.wood, "#6e4a30");
  } else if (kind === "woodpile") { f.box(0, 0, 0, 2.2, 0.95, 0.9, M.logs, "#a07a54"); f.box(0, 0.95, 0, 2.4, 0.1, 1.1, M.wood, "#6e4a30"); }
}
export function wheel(f, r, hex = "#6e4a30") {
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2, b = ((k + 1) / 10) * Math.PI * 2, p = (t, q, z) => [Math.cos(t) * q, Math.sin(t) * q, z];
    f.quad(p(a, r * 0.8, 0.06), p(a, r, 0.06), p(b, r, 0.06), p(b, r * 0.8, 0.06), M.wood, hex); f.quad(p(a, r, -0.06), p(b, r, -0.06), p(b, r, 0.06), p(a, r, 0.06), M.wood, hex);
    if (k % 2 === 0) f.quad(p(a - 0.06, 0, 0.03), p(a - 0.06, r * 0.85, 0.03), p(a + 0.06, r * 0.85, 0.03), p(a + 0.06, 0, 0.03), M.wood, hex);
  }
}
export function lampPost(b, x, y, z, yaw) {
  b.frame(x, y, z, yaw);
  b.box(0, -0.2, 0, 0.42, 0.45, 0.42, M.stone, "#8a8078"); b.box(0, 0.2, 0, 0.14, 2.7, 0.14, M.plain, "#2e2a30");
  b.box(0, 2.9, 0, 0.36, 0.46, 0.36, M.lamp, "#ffb45a"); b.hip(0, 3.36, 0, 0.36, 0.36, 0.3, "#2e2a30", { over: 0.12, m: M.plain });
  b.lamp(0, 3, 0, 6.5);
}

/** One of the small houses beside the country roads, with a lamp at its corner. */
export function lone(b, f, q, at) {
  house(b, f, [q.x, q.z, at(q.x, q.z), q.turn, 7, 6, 1, 0, 0, 0, Math.round(q.x * 7) % 999], { roofs: [q.roof], walls: [q.wall], dense: 0.4, chimneys: true, snow: q.snow });
  const c = Math.cos(q.turn), s = Math.sin(q.turn), x = q.x + 4.9 * c + 3 * s, z = q.z - 4.9 * s + 3 * c;
  lampPost(b, x, at(x, z), z, q.turn);
}
