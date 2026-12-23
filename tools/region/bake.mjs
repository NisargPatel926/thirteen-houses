// Sculpts the region from src/region/plan.js: coasts, ranges (worn by simulated rain), lakes, rivers that run
// downhill, graded roads with their bridges and tunnels, and every house of every town. Writes
// public/region/land.glb (the ground, one sample to a tile) and public/region/places.json (what stands on it).
//
//   npm run region

import { writeFileSync, mkdirSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { hash2, valueNoise, fbm, clamp, lerp, smoothstep, Rng } from "../../src/util/rng.js";
import * as P from "../../src/region/plan.js";

const { W, H, S, OX, OZ, SEA, tile } = P;
const N = W * H;
const T = { GRASS: 0, GRASS_DRY: 1, SOIL: 2, SAND: 3, ROCK: 4, ROCK_LIGHT: 5, PAVE: 6, ROAD: 7, FOREST: 8, RIVERBED: 9, SNOW: 10, TUNDRA: 11, ICE: 12, ASH: 13, DUNE: 14, FIELD: 15 };
const B = { TEMPERATE: 0, COLD: 1, SNOW: 2, ASH: 3, DESERT: 4, FOREST: 5 };
const t0 = Date.now();
const log = (s) => console.log(((Date.now() - t0) / 1000).toFixed(1) + "s", s);
const idx = (x, z) => z * W + x;
const inside = (x, z) => x >= 0 && z >= 0 && x < W && z < H;

// ---- shapes ------------------------------------------------------------------------------------------------
function fillPoly(mask, poly, v = 1) {
  const pts = poly.map(tile);
  for (let z = 0; z < H; z++) {
    const xs = [];
    for (let k = 0; k < pts.length; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[(k + 1) % pts.length];
      if ((az <= z && bz > z) || (bz <= z && az > z)) xs.push(ax + ((z - az) / (bz - az)) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(W - 1, xs[k + 1]); x++) mask[idx(x, z)] = v;
  }
}
/** Distance to the nearest set cell (Felzenszwalb's exact transform). */
function distance(mask, on) {
  const INF = 1e12, f = new Float64Array(N);
  for (let k = 0; k < N; k++) f[k] = (mask[k] > 0) === on ? 0 : INF;
  const n = Math.max(W, H), v = new Int32Array(n), z = new Float64Array(n + 1), d = new Float64Array(n), g = new Float64Array(n);
  const pass = (len, get, set) => {
    for (let q = 0; q < len; q++) g[q] = get(q);
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = (g[q] + q * q - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = (g[q] + q * q - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + g[v[k]]; }
    for (let q = 0; q < len; q++) set(q, d[q]);
  };
  for (let x = 0; x < W; x++) pass(H, (q) => f[q * W + x], (q, a) => (f[q * W + x] = a));
  for (let y = 0; y < H; y++) pass(W, (q) => f[y * W + q], (q, a) => (f[y * W + q] = a));
  const out = new Float32Array(N);
  for (let k = 0; k < N; k++) out[k] = Math.sqrt(f[k]);
  return out;
}
/** A smooth line through points (tiles), one sample every `step`. */
function smoothLine(pts, step = 1, wiggle = 0, seed = 0) {
  const raw = [];
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[k], c = pts[k + 1], d = pts[Math.min(pts.length - 1, k + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 0.5));
    for (let q = 0; q < n; q++) {
      const t = q / n, t2 = t * t, t3 = t2 * t;
      const f = (i) => 0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t2 + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t3);
      raw.push([f(0), f(1), k + t]);
    }
  }
  raw.push([...pts.at(-1), pts.length - 1]);
  const out = [raw[0]];
  let left = step;
  for (let k = 1; k < raw.length; k++) {
    let [ax, az, au] = raw[k - 1];
    const [bx, bz, bu] = raw[k];
    let L = Math.hypot(bx - ax, bz - az);
    while (L >= left) {
      const t = left / L;
      ax += (bx - ax) * t; az += (bz - az) * t; au += (bu - au) * t;
      out.push([ax, az, au]);
      L -= left; left = step;
    }
    left -= L;
  }
  if (wiggle) {
    const M = out.length;
    return out.map(([x, z, u], k) => {
      const e = Math.min(1, k / 12, (M - 1 - k) / 12) * wiggle;
      return [x + (valueNoise(k / 13, seed, 5) - 0.5) * e * 2, z + (valueNoise(k / 13, seed, 6) - 0.5) * e * 2, u];
    });
  }
  return out;
}
/** Visit every sample within r of a line's points: f(k, distance, nearest point index). Nearest wins. */
function along(line, r, f) {
  const best = new Map();
  line.forEach(([x, z], n) => {
    const R = typeof r === "function" ? r(n) : r;
    for (let j = Math.ceil(z - R); j <= z + R; j++) for (let i = Math.ceil(x - R); i <= x + R; i++) {
      if (!inside(i, j)) continue;
      const d = Math.hypot(i - x, j - z);
      if (d > R) continue;
      const k = idx(i, j), b = best.get(k);
      if (!b || d < b[0]) best.set(k, [d, n]);
    }
  });
  for (const [k, [d, n]] of best) f(k, d, n);
}

// ---- towns grown to size ---------------------------------------------------------------------------------------
const towns = P.TOWNS.map((t) => {
  const [x0, y0, x1, y1] = t.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, g = t.grow * P.TOWN_GROW, sh = t.shift ?? [0, 0];
  const f = ([x, y]) => tile([cx + sh[0] + (x - cx) * g, cy + sh[1] + (y - cy) * g]);
  const a = f([x0, y0]), b = f([x1, y1]);
  return {
    ...t, f, box: [...a, ...b], centre: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], radius: Math.hypot(b[0] - a[0], b[1] - a[1]) / 2,
    streets: t.streets.map(([w, ...pts]) => ({ w, pts: pts.map(f) })), squares: t.squares.map(([x, y, r]) => [...f([x, y]), r]),
    marks: t.marks.map(([kind, x, y, turn, r, o]) => { const outside = x < x0 - 6 || y < y0 - 6 || x > x1 + 4 || y > y1 + 4; const at = outside && kind !== "sunmirrors" ? tile([x, y]) : f([x, y]); return { kind, x: at[0], z: at[1], turn, r, o: o ?? {} }; }),
    canal: t.canal && { w: t.canal.w, pts: t.canal.pts.map(f) },
  };
});
/** Signed distance to a town's rounded box, ragged by noise; negative inside. */
const townDist = (t, x, z, pad = 0) => {
  const [x0, z0, x1, z1] = t.box, r = 22;
  pad += (valueNoise(x / 21, z / 21, 7) - 0.5) * 17 + (valueNoise(x / 8, z / 8, 9) - 0.5) * 5; // no town ends in a straight line
  const qx = Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 - pad + r, qz = Math.abs(z - (z0 + z1) / 2) - (z1 - z0) / 2 - pad + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
};
const townBox = (t, pad, f) => {
  for (let z = Math.max(0, Math.floor(t.box[1] - pad)); z <= Math.min(H - 1, t.box[3] + pad); z++)
    for (let x = Math.max(0, Math.floor(t.box[0] - pad)); x <= Math.min(W - 1, t.box[2] + pad); x++) f(x, z, idx(x, z));
};

// ---- the shape of the land ----------------------------------------------------------------------------------
const rough = new Uint8Array(N), land = new Uint8Array(N);
for (const p of P.LAND) fillPoly(rough, p);
for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
  const wx = x + (fbm(x / 26, z / 26, 1, 4) - 0.5) * 17, wz = z + (fbm(x / 26, z / 26, 2, 4) - 0.5) * 17;
  const i = Math.round(wx), j = Math.round(wz);
  if (inside(i, j) && rough[idx(i, j)]) land[idx(x, z)] = 1;
}
const isletAt = new Float32Array(N);
const islets = [...P.ISLETS, ...P.STONES_AT.map(([x, y], n) => [x, y, 1.6 + hash2(n, 3) * 2.2, 2 + hash2(n, 4) * 4])];
for (const [x, y, r, h, sand] of islets) {
  if (!r) continue;
  const [cx, cz] = tile([x, y]), R = r * S;
  for (let j = Math.floor(cz - R * 1.5); j <= cz + R * 1.5; j++) for (let i = Math.floor(cx - R * 1.5); i <= cx + R * 1.5; i++) {
    if (!inside(i, j)) continue;
    const a = Math.atan2(j - cz, i - cx), rr = R * (0.8 + 0.4 * valueNoise(Math.cos(a) * 1.7 + cx, Math.sin(a) * 1.7 + cz, 8));
    if (Math.hypot(i - cx, (j - cz) * 1.15) < rr) { land[idx(i, j)] = 1; isletAt[idx(i, j)] = sand ? -h : h; }
  }
}
for (const t of towns) townBox(t, 6, (x, z, k) => { if (townDist(t, x, z, 5) < (valueNoise(x / 7, z / 7, 3) - 0.5) * 3) land[k] = 1; });
log("coasts");
const inland = distance(land, false), offshore = distance(land, true);
const beach = new Float32Array(N).fill(1e3);
for (const b of P.BEACHES) along(smoothLine(b.map(tile), 2), 26, (k, d) => (beach[k] = Math.min(beach[k], d)));

// lowland levels, a smooth sheet through the plan's spot heights
const LS = 8, LW = Math.ceil(W / LS) + 2, LH = Math.ceil(H / LS) + 2, low = new Float32Array(LW * LH);
const spots = [...P.LEVELS.map(([x, y, l]) => [...tile([x, y]), l]), ...towns.map((t) => [...t.centre, t.level])];
for (let j = 0; j < LH; j++) for (let i = 0; i < LW; i++) {
  let s = 0, w = 0;
  for (const [x, z, l] of spots) { const d2 = (x - i * LS) ** 2 + (z - j * LS) ** 2 + 90, q = 1 / (d2 * Math.sqrt(d2)); s += l * q; w += q; }
  low[j * LW + i] = s / w;
}
const lowAt = (x, z) => {
  const a = x / LS, b = z / LS, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, k = j * LW + i;
  return (low[k] * (1 - u) + low[k + 1] * u) * (1 - v) + (low[k + LW] * (1 - u) + low[k + LW + 1] * u) * v;
};

// ranges: a crest line with a height and a reach, folded by ridged noise
const mount = new Float32Array(N), spineness = new Float32Array(N);
const ridged = (x, z, s) => { let a = 0, amp = 0.55, f = 1; for (let o = 0; o < 4; o++) { a += (1 - Math.abs(2 * valueNoise(x * f, z * f, s + o * 9) - 1)) * amp; amp *= 0.5; f *= 2.07; } return a; };
for (const r of P.RIDGES) {
  const tall = r.spine && r.pts[0][0] < 800 ? P.SPINE : 1.12;
  const pts = r.pts.map(([x, y, h, w]) => [...tile([x, y]), h * tall, w * S * (tall === P.SPINE ? 1.12 : 1)]);
  const reach = Math.max(...pts.map((p) => p[3])) + 24, xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  for (let z = Math.max(0, Math.floor(Math.min(...zs) - reach)); z <= Math.min(H - 1, Math.max(...zs) + reach); z++)
    for (let x = Math.max(0, Math.floor(Math.min(...xs) - reach)); x <= Math.min(W - 1, Math.max(...xs) + reach); x++) {
      const big = r.spine ? 30 : 15;
      const px = x + (fbm(x / 44, z / 44, 31, 4) - 0.5) * big * 1.5, pz = z + (fbm(x / 44, z / 44, 32, 4) - 0.5) * big * 1.5;
      let best = 0, bq = 0, bs = 0, run = 0;
      for (let k = 0; k + 1 < pts.length; k++) {
        const a = pts[k], b = pts[k + 1], ex = b[0] - a[0], ez = b[1] - a[1], t = clamp(((px - a[0]) * ex + (pz - a[1]) * ez) / (ex * ex + ez * ez));
        const d = Math.hypot(px - a[0] - ex * t, pz - a[1] - ez * t), h = lerp(a[2], b[2], t), w = lerp(a[3], b[3], t);
        const q = 1 - d / w;
        const len = Math.hypot(ex, ez), m = q > 0 ? h * Math.pow(q, r.sharp ?? 1.1) : 0;
        if (m > best) { best = m; bq = q; bs = run + t * len + (ex * (pz - a[1]) - ez * (px - a[0]) > 0 ? 31 : 0); }
        run += len;
      }
      if (best <= 0) continue;
      // buttresses come down off the crest with deep ravines between them, forking towards the foot
      if (r.spine) {
        const gap = tall === P.SPINE ? 66 : 40, s = (bs + (valueNoise(x / 58, z / 58, 45) - 0.5) * 46) / gap;
        const v = Math.abs(Math.sin(s * Math.PI)) * 0.72 + Math.abs(Math.sin(s * Math.PI * 2 + 0.6)) * 0.28 * (1 - bq);
        best *= 1 - 0.56 * v * smoothstep(0, 0.22, bq) * (1 - 0.6 * smoothstep(0.6, 1, bq));
      }
      // the great range is no even wall: it heaves up into separate peaks with saddles between them
      if (tall === P.SPINE) best *= 0.8 + 0.44 * smoothstep(0.3, 0.75, valueNoise(x / 74, z / 74, 43));
      const k = idx(x, z), fold = ridged(x / 38, z / 38, 40);
      const m = best * (0.66 + 0.46 * fold) + Math.min(1, best / 25) * (ridged(x / 13, z / 13, 41) - 0.5) * 6;
      // where two ranges meet they pile up a little rather than just crossing
      mount[k] = Math.max(mount[k], m) + Math.min(mount[k], m) * 0.12;
      if (r.spine) spineness[k] = Math.max(spineness[k], Math.min(1, best / 30));
    }
}
// mountains keep back from the towns, and come down to them as slopes
const spans = P.SITES.filter((s) => s.span).map((s) => { const [a, b] = s.span.map((p) => tile(p)); return { box: [Math.min(a[0], b[0]) - 34, Math.min(a[1], b[1]) - 8, Math.max(a[0], b[0]) + 34, Math.max(a[1], b[1]) + 8] }; });
const townFade = (x, z) => { let f = 1; for (const t of [...towns, ...spans]) { const b = t.box, d = Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3])); if (d < 62) f = Math.min(f, 0.05 + 0.95 * smoothstep(3, 60, d)); } return f; };
const h = new Float32Array(N);
for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
  const k = idx(x, z);
  if (!land[k]) {
    const d = offshore[k], sandy = smoothstep(26, 8, beach[k]);
    h[k] = SEA - lerp(0.9 + d * 0.22, 0.1 + d * 0.07, sandy) - fbm(x / 20, z / 20, 51, 3) * Math.min(2, d * 0.1);
    h[k] = Math.max(-11, h[k]);
    continue;
  }
  const d = inland[k];
  let L = lowAt(x, z) + (fbm(x / 60, z / 60, 50, 4) - 0.5) * 9 * smoothstep(4, 40, d) + (fbm(x / 17, z / 17, 52, 3) - 0.5) * 1.6;
  if (isletAt[k]) L = Math.abs(isletAt[k]) * (0.7 + 0.6 * fbm(x / 9, z / 9, 53, 3));
  const sandy = Math.max(smoothstep(24, 9, beach[k]), isletAt[k] < 0 ? 1 : 0);
  // cliffs stand straight out of the sea and then climb on; beaches just walk up
  const cliffTop = Math.max(2, L * 0.62) + (fbm(x / 8, z / 8, 54, 3) - 0.5) * 2.2;
  const cliff = SEA + (cliffTop - SEA) * smoothstep(-0.3, 2.8, d) + (L - cliffTop) * smoothstep(3, 24, d);
  const shore = SEA - 0.1 + Math.min(d * 0.1, 1.3) + (L - 1.6) * smoothstep(12, 34, d);
  h[k] = lerp(cliff, Math.min(shore, Math.max(L, 1)), sandy);
  h[k] += mount[k] * smoothstep(0, 12, d + 3) * (1 - sandy * 0.8) * townFade(x, z);
}
for (const c of P.CONES) {
  const [cx, cz] = tile(c.at), R = c.r * S, cr = c.crater * S;
  for (let z = Math.floor(cz - R * 1.3); z <= cz + R * 1.3; z++) for (let x = Math.floor(cx - R * 1.3); x <= cx + R * 1.3; x++) {
    if (!inside(x, z) || !land[idx(x, z)]) continue;
    const a = Math.atan2(z - cz, x - cx), r = Math.hypot(x - cx, z - cz) * (1 + (valueNoise(Math.cos(a) * 3 + 9, Math.sin(a) * 3, 60) - 0.5) * 0.24);
    const k = idx(x, z), q = clamp(1 - (r - cr) / (R - cr));
    const gully = 1 - 0.14 * Math.abs(Math.sin(a * 9 + fbm(x / 12, z / 12, 61) * 5)) * smoothstep(cr, R * 0.7, r);
    if (q > 0) h[k] = Math.max(h[k], lowAt(x, z) + (c.h - 0) * Math.pow(q, 1.45) * gully);
  }
}
log("ranges");

// ---- rain: droplets run downhill, cutting gullies and leaving fans -----------------------------------------------
{
  const rng = new Rng(77), R = 3, brush = [];
  let sum = 0;
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d = Math.hypot(i, j); if (d < R) { brush.push([j * W + i, R - d]); sum += R - d; } }
  for (const b of brush) b[1] /= sum;
  const hold = (k) => smoothstep(6, 26, inland[k]); // the sea cliffs stand
  const high = [];
  for (let z = 6; z < H - 6; z += 2) for (let x = 6; x < W - 6; x += 2) if (land[idx(x, z)] && mount[idx(x, z)] > 5) high.push(idx(x, z));
  const DROPS = Math.round(high.length * 8);
  for (let n = 0; n < DROPS; n++) {
    const s = high[Math.floor(rng.next() * high.length)];
    let x = (s % W) + rng.next() * 2, z = Math.floor(s / W) + rng.next() * 2, dx = 0, dz = 0, v = 1, water = 1, sed = 0;
    for (let life = 0; life < 46; life++) {
      const i = Math.floor(x), j = Math.floor(z), u = x - i, w = z - j, k = idx(i, j);
      const a = h[k], b = h[k + 1], c = h[k + W], d = h[k + W + 1];
      const gx = (b - a) * (1 - w) + (d - c) * w, gz = (c - a) * (1 - u) + (d - b) * u;
      const y = a * (1 - u) * (1 - w) + b * u * (1 - w) + c * (1 - u) * w + d * u * w;
      dx = dx * 0.08 - gx * 0.92; dz = dz * 0.08 - gz * 0.92;
      const L = Math.hypot(dx, dz);
      if (L < 1e-5) break;
      dx /= L; dz /= L;
      const nx = x + dx, nz = z + dz;
      if (nx < 5 || nz < 5 || nx > W - 6 || nz > H - 6) break;
      const ni = Math.floor(nx), nj = Math.floor(nz), nu = nx - ni, nw = nz - nj, m = idx(ni, nj);
      const y1 = (h[m] * (1 - nu) + h[m + 1] * nu) * (1 - nw) + (h[m + W] * (1 - nu) + h[m + W + 1] * nu) * nw, fall = y1 - y;
      const cap = Math.max(-fall * v * water * 3.2, 0.01);
      if (sed > cap || fall > 0) {
        const drop = fall > 0 ? Math.min(fall, sed) : (sed - cap) * 0.28;
        sed -= drop;
        h[k] += drop * (1 - u) * (1 - w); h[k + 1] += drop * u * (1 - w); h[k + W] += drop * (1 - u) * w; h[k + W + 1] += drop * u * w;
      } else {
        const cut = Math.min((cap - sed) * 0.32, -fall) * hold(k);
        for (const [o, q] of brush) h[k + o] -= cut * q;
        sed += cut;
      }
      v = Math.min(6, Math.sqrt(Math.max(0, v * v - fall * 4)));
      water *= 0.985;
      x = nx; z = nz;
      if (h[m] < SEA) break;
    }
  }
  log(`rain: ${DROPS} drops`);
}

// ---- levelled ground, lakes and rivers ---------------------------------------------------------------------------
const wl = new Float32Array(N).fill(-99); // water level where there is a river or a lake
const flow = new Uint8Array(N); // the current: 0 still, else an angle
const wet = new Float32Array(N).fill(99); // distance past the water's edge (negative in the water)
const lava = new Uint8Array(N);
const siteDist = new Float32Array(N).fill(99); // how far outside levelled ground
const level = (k, y, sd, margin) => {
  siteDist[k] = Math.min(siteDist[k], sd);
  if (sd >= margin) return;
  if (!land[k]) return;
  h[k] = lerp(h[k], y, 1 - smoothstep(0, margin, sd));
};
const sites = P.SITES.map((s) => {
  const at = tile(s.at);
  return { ...s, x: at[0], z: at[1], rect: s.rect && [...tile([s.rect[0], s.rect[1]]), ...tile([s.rect[2], s.rect[3]])] };
});
{ // the summit's broken temple stands on whatever peak the rain left tallest
  const s = sites.find((q) => q.id === "coronet"), [cx, cz] = tile(P.SITES.find((q) => q.id === "coronet").at);
  let top = 0;
  for (let z = Math.floor(cz - 60); z < cz + 90; z++) for (let x = Math.floor(cx - 70); x < cx + 70; x++) if (h[idx(x, z)] > top) { top = h[idx(x, z)]; s.x = x; s.z = z; }
  s.level = top + 4;
  // and shoulders are built up under it, so that it crowns a mountain and not a post
  const R = 190;
  for (let z = Math.floor(s.z - R); z < s.z + R; z++) for (let x = Math.floor(s.x - R); x < s.x + R; x++) {
    const d = Math.hypot(x - s.x, z - s.z), a = Math.atan2(z - s.z, x - s.x), k = idx(x, z), spur = 0.74 + 0.5 * valueNoise(Math.cos(a) * 2.6 + 20, Math.sin(a) * 2.6 + 20, 91), run = Math.max(0, d - 13), q = 1 - run / (R * spur - 13);
    if (q <= 0 || !land[k]) continue;
    const foot = Math.min(24, lowAt(x, z));
    h[k] = Math.max(h[k], foot + (s.level - foot) * Math.pow(q, 1.35) * townFade(x, z) - ridged(x / 21, z / 21, 92) * Math.min(16, run * 0.5) + 4 * Math.min(1, run / 20));
  }
}
for (const t of towns) townBox(t, 30, (x, z, k) => level(k, t.level + (valueNoise(x / 24, z / 24, 70) - 0.5) * 0.5, townDist(t, x, z, 3), clamp((h[k] - t.level) * 0.5, 13, 30)));
for (const s of sites) {
  if (s.level === undefined) continue;
  if (s.id === "palpark") s.rect = [...tile([398, 742]), ...tile([540, 836])];
  const pad = s.id === "coronet" ? 10 : 12;
  const b = s.rect ?? [s.x - s.r, s.z - s.r, s.x + s.r, s.z + s.r];
  for (let z = Math.max(0, Math.floor(b[1] - 30)); z <= Math.min(H - 1, b[3] + 30); z++) for (let x = Math.max(0, Math.floor(b[0] - 30)); x <= Math.min(W - 1, b[2] + 30); x++) {
    const sd = s.rect ? Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3])) : Math.hypot(x - s.x, z - s.z) - s.r + (valueNoise(x / 6, z / 6, 71) - 0.5) * 2;
    level(idx(x, z), s.level, sd, pad);
  }
}
for (const l of P.LAKES) {
  const [cx, cz] = tile(l.at), rx = l.rx * S, rz = l.ry * S, m = 16;
  const isle = l.isle ? [...tile(l.isleAt ?? l.at), l.isle * S] : null;
  for (let z = Math.floor(cz - rz - m); z <= cz + rz + m; z++) for (let x = Math.floor(cx - rx - m); x <= cx + rx + m; x++) {
    if (!inside(x, z)) continue;
    const k = idx(x, z), a = Math.atan2(z - cz, x - cx), e = Math.hypot((x - cx) / rx, (z - cz) / rz) || 1e-3;
    const rim = 1 + (valueNoise(Math.cos(a) * 2 + cx, Math.sin(a) * 2 + cz, 80) - 0.5) * 0.3, r = Math.hypot(x - cx, z - cz), sd = r - (r / e) * rim;
    if (sd > 12) continue;
    siteDist[k] = Math.min(siteDist[k], Math.max(0, sd));
    if (sd < 0) h[k] = l.level - Math.min(5.5, 0.25 - sd * 0.28);
    else h[k] = lerp(Math.max(l.level + 0.5 + sd * 0.12, l.level + 0.5), Math.max(h[k], l.level + 0.6), smoothstep(1, 12, sd));
    if (sd < 3.5) wl[k] = l.level;
    wet[k] = Math.min(wet[k], sd);
    if (isle) {
      const q = Math.hypot(x - isle[0], z - isle[1]) - isle[2] * (0.85 + 0.3 * valueNoise(Math.cos(a) * 2, Math.sin(a) * 2, 81));
      if (q < 0) { h[k] = l.level + Math.min(1.5, -q * 0.9); wet[k] = Math.max(wet[k], -q); }
      else if (q < 5) h[k] = Math.max(h[k], l.level - 0.2 - q * 0.6);
    }
  }
}
for (const c of P.CONES) {
  const [cx, cz] = tile(c.at), R = c.crater * S;
  for (let z = Math.floor(cz - R * 2); z <= cz + R * 2; z++) for (let x = Math.floor(cx - R * 2); x <= cx + R * 2; x++) {
    const k = idx(x, z), r = Math.hypot(x - cx, z - cz) * (1 + (valueNoise(x / 5, z / 5, 82) - 0.5) * 0.2);
    if (r < R) { h[k] = c.level - 3 + 3 * Math.pow(r / R, 3) + 5 * smoothstep(R * 0.75, R, r); wl[k] = c.level; wet[k] = r - R * 0.86; if (c.fill === "lava") lava[k] = 1; }
    else if (r < R * 1.6) h[k] = Math.max(h[k], c.level + 5);
  }
}
const at = (x, z) => {
  const i = clamp(Math.floor(x), 0, W - 2), j = clamp(Math.floor(z), 0, H - 2), u = clamp(x - i), v = clamp(z - j), k = idx(i, j);
  return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + W] * (1 - u) + h[k + W + 1] * u) * v;
};
const riverLines = [];
const runRiver = (pts, w, { from, wiggle = 5, seed = 0, flat } = {}) => {
  const line = smoothLine(pts, 1, wiggle, seed), M = line.length, y = new Float32Array(M);
  const end = line[M - 1], ek = idx(clamp(Math.round(end[0]), 0, W - 1), clamp(Math.round(end[1]), 0, H - 1));
  const mouth = flat ?? (wl[ek] > -50 ? wl[ek] : SEA - 0.05);
  let run = from ?? 1e9;
  for (let n = 0; n < M; n++) {
    const [x, z] = line[n], k = idx(clamp(Math.round(x), 0, W - 1), clamp(Math.round(z), 0, H - 1));
    let g = at(x, z);
    for (let a = 0; a < 6; a++) g = Math.min(g, at(x + Math.cos(a * 1.05) * (w + 2), z + Math.sin(a * 1.05) * (w + 2)));
    if (wl[k] > -50) g = Math.min(g, wl[k] + 0.7);
    run = Math.min(run, g - 0.7);
    y[n] = Math.max(mouth, flat ?? run);
  }
  // arrive at the mouth's level, and let the falls keep their edge but the runs be smooth
  for (let n = 0; n < M; n++) y[n] = Math.min(y[n], mouth + (M - 1 - n) * 0.6);
  for (let p = 0; p < 2; p++) for (let n = 1; n < M - 1; n++) y[n] = (y[n - 1] + y[n] * 2 + y[n + 1]) / 4;
  const wide = line.map((_, n) => w * (0.62 + 0.38 * Math.min(1, n / 60)) * (0.85 + 0.3 * valueNoise(n / 17, seed, 83)) * (n > M - 30 && mouth < SEA + 0.1 ? 1 + ((n - M + 30) / 30) * 0.5 : 1));
  riverLines.push({ line, y, wide });
  along(line, (n) => wide[n] + 9, (k, d, n) => {
    const e = d - wide[n];
    if (!land[k] && e < 0) { h[k] = Math.min(h[k], y[n] - 0.8); return; }
    if (e < 0) {
      h[k] = Math.min(h[k], y[n] - 0.3 - Math.min(2.6, -e * 0.75));
      const a = line[Math.max(0, n - 3)], b = line[Math.min(M - 1, n + 3)];
      flow[k] = 1 + Math.floor(((Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI * 2) + 1) % 1) * 254);
    } else if (wet[k] > 0 && land[k]) h[k] = lerp(Math.max(y[n] + 0.35 + e * 0.25, Math.min(h[k], y[n] + 0.6 + e * 1.15)), h[k], smoothstep(4, 9, e));
    if (e < 2.6 && e < wet[k] && (wl[k] < -50 || e < 0)) wl[k] = y[n];
    wet[k] = Math.min(wet[k], e);
  });
};
P.RIVERS.forEach((r, n) => runRiver(r.pts.map(tile), r.w, { from: r.from, seed: n * 7 }));
for (const t of towns) if (t.canal) runRiver([...t.canal.pts].reverse(), t.canal.w, { flat: SEA - 0.05, wiggle: 0 });
for (let k = 0; k < N; k++) if (wl[k] > -50 && wl[k] < SEA + 0.03) wl[k] = -98; // the sea's own sheet covers these
log("water");

// ---- roads ---------------------------------------------------------------------------------------------------
const roadD = new Float32Array(N).fill(99);
const bridges = [], portals = [];
const nearestStreet = (x, z) => {
  let best = null;
  for (const t of towns) {
    if (townDist(t, x, z, 0) > 26) continue;
    for (const s of t.streets) for (let k = 0; k + 1 < s.pts.length; k++) {
      const [ax, az] = s.pts[k], [bx, bz] = s.pts[k + 1], ex = bx - ax, ez = bz - az, u = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez));
      const p = [ax + ex * u, az + ez * u], d = Math.hypot(p[0] - x, p[1] - z);
      if (!best || d < best.d) best = { d, p };
    }
  }
  return best && best.d > 1 && best.d < 46 ? best.p : null;
};
for (const r of P.ROADS) {
  const pts = r.pts.map(tile), a = nearestStreet(...pts[0]), b = nearestStreet(...pts.at(-1));
  let off = 0;
  if (a) { pts.unshift(a); off = 1; }
  if (b) pts.push(b);
  const line = smoothLine(pts, 1), M = line.length, y = new Float32Array(M), over = new Uint8Array(M);
  const deep = (n) => { const [x, z] = line[n], k = idx(Math.round(x), Math.round(z)); return h[k] < (wl[k] > -50 ? wl[k] : SEA) - 0.12; };
  const tun = r.tunnel ? [r.tunnel[0] + off, r.tunnel[1] + off] : null, under = (n) => tun && line[n][2] > tun[0] && line[n][2] < tun[1];
  for (let n = 0; n < M; n++) { y[n] = at(line[n][0], line[n][1]); over[n] = deep(n) && !under(n) ? 1 : 0; }
  for (let n = 1; n < M - 1; n++) if (!over[n] && over[n - 1] && (over[n + 1] || over[Math.min(M - 1, n + 2)])) over[n] = 1;
  // across water and under mountains the road runs straight from side to side
  for (let n = 0; n < M; n++) {
    const gap = (m) => over[m] || under(m);
    if (!gap(n)) continue;
    let e = n; while (e < M - 1 && gap(e)) e++;
    const s = Math.max(0, n - 1), water = Math.max(...Array.from({ length: e - s + 1 }, (_, q) => { const [x, z] = line[s + q]; return wl[idx(Math.round(x), Math.round(z))]; }), SEA);
    const need = over[n] ? water + 1.7 : -1e9;
    for (let q = s; q <= e; q++) y[q] = Math.max(need, lerp(y[s], y[e], (q - s) / Math.max(1, e - s)));
    n = e;
  }
  const y0 = y[0], y1 = y[M - 1], keep = Float32Array.from(y);
  for (let p = 0; p < 60; p++) for (let n = 1; n < M - 1; n++) if (!over[n]) y[n] = (y[n - 1] + y[n] + y[n + 1]) / 3;
  for (let p = 0; p < 3; p++) {
    for (let n = 1; n < M; n++) y[n] = clamp(y[n], y[n - 1] - 0.42, y[n - 1] + 0.42);
    for (let n = M - 2; n >= 0; n--) y[n] = clamp(y[n], y[n + 1] - 0.42, y[n + 1] + 0.42);
  }
  if (a) y[0] = y0; if (b) y[M - 1] = y1;
  along(line, 24, (k, d, n) => {
    if (under(n) || over[n]) return;
    if (wet[k] < 0.8 || !land[k]) return;
    const cut = Math.abs(h[k] - y[n]), edge = 2.3, spread = 3 + Math.min(18, cut * 0.62);
    const inTown = siteDist[k] < 1.5;
    if (!inTown || d < 3) h[k] = lerp(h[k], y[n], 1 - smoothstep(edge, edge + spread, d));
    if (d < 6) roadD[k] = Math.min(roadD[k], d);
  });
  for (let n = 0; n < M; n++) if (over[n]) {
    let e = n; while (e < M - 1 && over[e]) e++;
    const s = Math.max(0, n - 3), f = Math.min(M - 1, e + 3);
    if (e - n > 1) bridges.push({ a: [line[s][0], y[s], line[s][1]], b: [line[f][0], y[f], line[f][1]], w: 3.4 });
    n = e;
  }
  if (tun) for (const [end, dir] of [[tun[0], -1], [tun[1], 1]]) {
    let n = line.findIndex((p) => p[2] >= end); if (n < 0) n = M - 1;
    // walk out until the mountain no longer covers the way in
    const o = line[clamp(n + dir * 6, 0, M - 1)];
    portals.push({ x: line[n][0], y: y[n], z: line[n][1], turn: Math.atan2(o[0] - line[n][0], o[1] - line[n][1]) });
  }
}
log(`roads: ${bridges.length} bridges, ${portals.length} portals`);

// ---- streets ---------------------------------------------------------------------------------------------------
// the ground a town is built on: flagstones between the houses of a city, swept sand in a mining town
const floor = new Uint8Array(N);
for (const t of towns) if (t.style.floor) {
  const [kind, share] = t.style.floor;
  townBox(t, 4, (x, z, k) => { if (townDist(t, x, z, -2) < 0 && valueNoise(x / 13, z / 13, 640) * 0.7 + valueNoise(x / 5, z / 5, 641) * 0.3 < 0.25 + share * 0.45 + (share >= 1 ? 1 : 0)) floor[k] = kind === "sand" ? T.ROAD : T.PAVE; });
}
const paveD = new Float32Array(N).fill(-9); // how far inside the paving (negative: outside)
const cliffy = (x, z) => Math.hypot(at(x + 1, z) - at(x - 1, z), at(x, z + 1) - at(x, z - 1)) / 2;
const occ = new Uint8Array(N); // 1 street or square, 2 landmark, 3 house, 4 garden thing
for (const t of towns) {
  const paved = t.style.pave === "pave";
  for (const s of t.streets) {
    const line = smoothLine(s.pts, 0.7);
    along(line, s.w + 4, (k, d) => {
      if (wet[k] < 0.5) return;
      if (paved) paveD[k] = Math.max(paveD[k], s.w - d); else roadD[k] = Math.min(roadD[k], Math.max(0, d - (s.w - 1.4)));
      if (d < s.w + 0.7) occ[k] = 1;
    });
  }
  for (const [x, z, r] of t.squares) along([[x, z]], r + 4, (k, d) => { if (wet[k] < 0.5) return; if (paved) paveD[k] = Math.max(paveD[k], r - d); else roadD[k] = Math.min(roadD[k], Math.max(0, d - r + 1.6)); if (d < r + 0.6) occ[k] = 1; });
  for (const m of t.marks) if (m.r) along([[m.x, m.z]], m.r, (k) => { if (occ[k] !== 1) occ[k] = 2; });
}

// ---- houses -----------------------------------------------------------------------------------------------------
const r2 = (v) => Math.round(v * 100) / 100;
let houseCount = 0;
const outTowns = towns.map((t, ti) => {
  const rng = new Rng(1000 + ti * 77), st = t.style, houses = [], lamps = [], props = [], trees = [];
  const rect = (x, z, yaw, w, d, f) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let b = -d / 2; b <= d / 2 + 0.01; b += Math.min(0.8, d / 4)) for (let a = -w / 2; a <= w / 2 + 0.01; a += Math.min(0.8, w / 4)) if (f(Math.round(x + a * c + b * s), Math.round(z - a * s + b * c)) === false) return false;
    return true;
  };
  const ok = (x, z, yaw, w, d) => rect(x, z, yaw, w, d, (i, j) => inside(i, j) && !occ[idx(i, j)] && land[idx(i, j)] && wet[idx(i, j)] > 1.2 && inland[idx(i, j)] > 1.5 && townDist(t, i, j) < 1 && Math.abs(h[idx(i, j)] - t.level) < 1.1);
  const mark = (x, z, yaw, w, d, v) => rect(x, z, yaw, w, d, (i, j) => { if (inside(i, j)) occ[idx(i, j)] = v; });
  const middle = (x, z) => clamp(1 - Math.hypot(x - t.centre[0], z - t.centre[1]) / t.radius);
  const KINDS = { gable: 0, hip: 1, shop: 2, dome: 3, shed: 4, tower: 5, cottage: 6, arch: 7, row: 8 };
  const choose = (z) => { // each town builds in its own way; an old one keeps its cottages at one end
    if (st.domes && rng.next() < st.domes) return 3;
    if (st.tall > 1 && rng.next() < 0.13) return 2;
    let q = rng.next(), last = "gable";
    if (st.north) { const f = (z - t.box[1]) / (t.box[3] - t.box[1]); if (f < st.north && rng.next() < 0.8) return 6; if (rng.next() < 0.7) return 5; }
    for (const [k, w] of Object.entries(st.mix)) { last = k; if ((q -= w) < 0) break; }
    return KINDS[last];
  };
  const build = (x, z, yaw, w, d, o = {}) => {
    const near = middle(x, z), storeys = Math.max(1, Math.min(st.tall, Math.round(1 + (st.tall - 1) * (near * 0.85 + rng.next() * 0.6) - 0.2)));
    const kind = o.kind ?? choose(z), flats = kind === 5 ? Math.max(2, storeys) : kind === 6 ? 1 : storeys;
    houses.push([r2(x), r2(z), r2(at(x, z)), r2(yaw), r2(w), r2(d), o.storeys ?? flats, kind, rng.int(0, st.roofs.length - 1), rng.int(0, st.walls.length - 1), rng.int(0, 9999)]);
    mark(x, z, yaw, w + (st.dense > 0.8 ? 0.2 : 1), d + 0.6, 3);
    houseCount++;
  };
  // the two buildings every traveller looks for, an inn and a store, on a street near the middle
  for (const kind of ["inn", "store"]) {
    const [cx, cz] = t.squares[0] ?? t.centre, W0 = 9.5, D0 = 7.5;
    let best = null, bd = 1e9;
    for (const s of t.streets) {
      const line = smoothLine(s.pts, 0.5);
      for (let n = 12; n < line.length - 12; n += 3) for (const side of [1, -1]) {
        const a = line[n - 4], b = line[n + 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / L) * side, nz = ((b[0] - a[0]) / L) * side;
        const x = line[n][0] + nx * (s.w + 1.4 + D0 / 2), z = line[n][1] + nz * (s.w + 1.4 + D0 / 2), q = Math.hypot(x - cx, z - cz) + (nz > 0.5 ? 22 : Math.abs(nz) < 0.5 ? 9 : 0); // best facing the usual view
        if (q < bd && ok(x, z, Math.atan2(-nx, -nz), W0, D0)) { bd = q; best = [x, z, Math.atan2(-nx, -nz)]; }
      }
    }
    if (!best) { log(`${t.id}: no room for the ${kind}`); continue; }
    mark(...best, W0 + 0.6, D0 + 0.6, 3);
    t.marks.push({ kind, x: best[0], z: best[1], turn: (best[2] * 180) / Math.PI, r: 5.5 });
  }
  // fronts along the streets
  const order = [...t.streets].sort((a, b) => b.w - a.w);
  for (const s of order) {
    const line = smoothLine(s.pts, 0.5), M = line.length;
    for (const side of [1, -1]) {
      let n = Math.floor(rng.next() * 6) + 2;
      while (n < M - 2) {
        const big = st.tall > 1, w = big ? rng.range(5, 8.4) : rng.range(5.6, 8), d = big ? rng.range(5.4, 7.6) : rng.range(5, 6.6);
        const m = Math.min(M - 1, n + Math.round(w)), [x, z] = line[Math.min(M - 1, n + Math.round(w / 1))];
        const a = line[Math.max(0, m - 3)], b = line[Math.min(M - 1, m + 3)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = (-(b[1] - a[1]) / L) * side, nz = ((b[0] - a[0]) / L) * side;
        const set = s.w + 0.9 + (st.dense > 0.75 ? 0.2 : rng.range(0.6, 2.2)), hx = x + nx * (set + d / 2), hz = z + nz * (set + d / 2);
        const yaw = Math.atan2(-nx, -nz); // the front (+z) looks at the street
        if (rng.next() < 0.45 + st.dense * 0.6 && ok(hx, hz, yaw, w, d)) {
          build(hx, hz, yaw, w, d);
          n += Math.round((w + (st.dense > 0.8 ? rng.range(0.3, 1.2) : rng.range(1.5, 6))) * 2);
        } else n += 3;
      }
    }
  }
  // then the insides of the blocks
  const bx = t.box, area = (bx[2] - bx[0]) * (bx[3] - bx[1]);
  for (let q = 0; q < area * 0.12 * st.dense; q++) {
    const x = rng.range(bx[0], bx[2]), z = rng.range(bx[1], bx[3]);
    const w = rng.range(4.6, 7.4), d = rng.range(4.6, 6.6);
    let dir = 0, best = 1e9;
    for (const s of t.streets) for (let k = 0; k + 1 < s.pts.length; k++) {
      const [ax, az] = s.pts[k], [cx, cz] = s.pts[k + 1], ex = cx - ax, ez = cz - az, u = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez));
      const px = ax + ex * u - x, pz = az + ez * u - z, dd = Math.hypot(px, pz);
      if (dd < best) { best = dd; dir = Math.atan2(px, pz); }
    }
    if (rng.next() < st.yards * 0.6 || !ok(x, z, dir, w + 1.4, d + 1.4)) continue;
    build(x, z, dir, w, d, rng.next() < 0.18 ? { kind: 4, storeys: 1 } : {});
  }
  // lamps down both sides, turn about
  for (const s of t.streets) {
    const line = smoothLine(s.pts, 0.5);
    for (let n = 8, q = 0; n < line.length - 4; n += st.dense > 0.7 ? 17 : 24, q++) {
      const a = line[n - 2], b = line[n + 2], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, side = q % 2 ? 1 : -1;
      const x = line[n][0] - ((b[1] - a[1]) / L) * side * (s.w + 0.15), z = line[n][1] + ((b[0] - a[0]) / L) * side * (s.w + 0.15), k = idx(Math.round(x), Math.round(z));
      if (!inside(Math.round(x), Math.round(z)) || wet[k] < 0.8 || occ[k] > 1 || t.squares.some(([sx, sz, r]) => Math.hypot(sx - x, sz - z) < r - 0.5)) continue;
      lamps.push([r2(x), r2(z), r2(Math.atan2(((b[1] - a[1]) / L) * side, (-(b[0] - a[0]) / L) * side))]);
    }
  }
  for (const [x, z, r] of t.squares) for (let q = 0; q < 6; q++) { const a = q * 1.047 + 0.5; lamps.push([r2(x + Math.cos(a) * r), r2(z + Math.sin(a) * r), 0]); }
  // squares: stalls, benches and barrels
  const centreMarks = t.marks.filter((m) => m.r);
  for (const [x, z, r] of t.squares) {
    if (r < 5) continue;
    const n = st.tall > 1 ? 5 : 3;
    for (let q = 0; q < n; q++) {
      const a = (q / n) * Math.PI * 2 + rng.range(0, 0.5), px = x + Math.cos(a) * r * 0.72, pz = z + Math.sin(a) * r * 0.72;
      if (centreMarks.some((m) => Math.hypot(m.x - px, m.z - pz) < m.r + 1.2)) continue;
      props.push([rng.next() < 0.68 ? "stall" : "bench", r2(px), r2(pz), r2(Math.atan2(x - px, z - pz)), rng.int(0, 99)]);
    }
  }
  // gardens: trees, bushes and flowers in whatever is left, barrels by the walls
  const greens = st.snow ? ["snowPine"] : st.palms ? ["palm", "palm", "bush"] : t.id === "floaroma" ? ["blossom", "bush", "blossom"] : ["oak", "birch", "gold", "bush", "autumn"];
  for (let q = 0; q < area * 0.05; q++) {
    const x = rng.range(bx[0] - 2, bx[2] + 2), z = rng.range(bx[1] - 2, bx[3] + 2), i = Math.round(x), j = Math.round(z);
    if (!inside(i, j) || !land[idx(i, j)] || inland[idx(i, j)] < 2 || wet[idx(i, j)] < 1.6) continue;
    let free = true;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (occ[idx(i + a, j + b)]) free = false;
    if (!free) continue;
    const pick = rng.next();
    if (pick < 0.34) { trees.push([rng.pick(greens), r2(x), r2(z), r2(rng.range(0.7, 1.05))]); mark(x, z, 0, 2.4, 2.4, 4); }
    else if (pick < 0.7) props.push([st.snow ? "scrubRose" : rng.pick(["flowers", "flowers", "scrubPink", "scrubViolet", "scrubWhite"]), r2(x), r2(z), r2(rng.range(0, 6)), rng.int(0, 99)]);
    else if (pick < 0.86) { props.push([rng.pick(["barrel", "crate", "barrel", "cart", "woodpile"]), r2(x), r2(z), r2(rng.range(0, 6)), rng.int(0, 99)]); occ[idx(i, j)] = 4; }
  }
  return { id: t.id, level: t.level, centre: t.centre.map(r2), radius: r2(t.radius), box: t.box.map(r2), houses, lamps, props, trees, marks: t.marks.map((m) => ({ ...m, x: r2(m.x), z: r2(m.z), y: r2(at(m.x, m.z)), turn: r2((m.turn * Math.PI) / 180) })) };
});
log(`${houseCount} houses`);

// ---- what grows and what lies on the ground ------------------------------------------------------------------------
const type = new Uint8Array(N), biome = new Uint8Array(N), forest = new Uint8Array(N);
const meadows = P.MEADOWS.map(([x, y, r, a, f]) => [...tile([x, y]), r * S, a, f]);
const fields = [[838, 512, 856, 540], [742, 484, 752, 520], [834, 530, 850, 552], [340, 520, 356, 544], [160, 784, 180, 812], [806, 756, 834, 772], [366, 800, 386, 826], [236, 762, 258, 776], [688, 612, 704, 634]].map((f) => [...tile([f[0], f[1]]), ...tile([f[2], f[3]])]);
const cut = [[1008, 182], [1014, 205], [1012, 232], [1020, 256], [1022, 268]];
const gorgeD = (x, y) => Math.min(...cut.slice(1).map((b, n) => { const a = cut[n], ex = b[0] - a[0], ey = b[1] - a[1], t = clamp(((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey)); return Math.hypot(x - a[0] - ex * t, y - a[1] - ey * t); }));
const volcano = tile(P.CONES[1].at), marsh = sites.find((s) => s.marsh);
for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
  const k = idx(x, z), px = (x - OX) / S, py = (z - OZ) / S, y = h[k];
  const n1 = fbm(x / 40, z / 40, 90, 4), n2 = fbm(x / 11, z / 11, 91, 3), slope = cliffy(x, z);
  // the snowfields reach down the west coast and give way sooner on the east
  const north = px > 335 && px < 760 && !isletAt[k] ? smoothstep(26, -26, py + (n1 - 0.5) * 60 + (n2 - 0.5) * 14 - (268 - Math.max(0, px - 430) * 0.32)) : 0;
  const snowline = 128 + (n2 - 0.5) * 44 + (n1 - 0.5) * 40;
  let b = B.TEMPERATE, t = n1 > 0.56 ? T.GRASS_DRY : n1 < 0.4 ? T.SOIL : T.GRASS;
  const wood = Math.max(smoothstep(74, 40, Math.hypot(px - 640, (py - 690) * 0.5)), smoothstep(50, 26, Math.hypot(px - 640, py - 520)), smoothstep(54, 30, Math.hypot(px - 330, py - 385)));
  if (wood > 0.4 + (n2 - 0.5) * 0.5) b = B.FOREST;
  if (north > 0.3) { b = B.COLD; t = T.TUNDRA; }
  if (north > 0.55 || (y > snowline && !(px > 820 && py < 180))) { b = B.SNOW; t = T.SNOW; }
  const vd = Math.hypot(x - volcano[0], z - volcano[1]) / S;
  if (vd < 34 + (n2 - 0.5) * 24) { b = B.ASH; t = T.ASH; }
  const gorge = px > 980 && px < 1050 && py > 160 && py < 290 && gorgeD(px, py) < 11 + (n2 - 0.5) * 14 && y < 26;
  if (gorge) { b = B.DESERT; t = T.DUNE; }
  if (y > 62 + (n2 - 0.5) * 26 && b !== B.SNOW && b !== B.ASH) t = slope > 0.5 ? T.ROCK : T.GRASS_DRY;
  if (b === B.TEMPERATE || b === B.FOREST) {
    const sandy = smoothstep(26, 10, beach[k]);
    if ((sandy > 0.3 && y < 3) || isletAt[k] < 0) t = T.SAND;
    else if (inland[k] < 2.5 && y < 2.2) t = T.SAND;
  }
  if (marsh && x > marsh.rect[0] - 4 && x < marsh.rect[2] + 4 && z > marsh.rect[1] - 4 && z < marsh.rect[3] + 4) {
    // the marsh: a level bog of pools
    const e = Math.min(x - marsh.rect[0], marsh.rect[2] - x, z - marsh.rect[1], marsh.rect[3] - z);
    if (e > -3) {
      const pool = fbm(x / 9, z / 9, 95, 3);
      if (pool > 0.52 && e > 0) { h[k] = marsh.level - 0.35 - (pool - 0.52) * 5; }
      if (pool > 0.47 && e > -2) wl[k] = marsh.level - 0.1, wet[k] = Math.min(wet[k], (0.52 - pool) * 20);
      t = T.SOIL;
    }
  }
  if (wl[k] > -50 && h[k] < wl[k] || h[k] < SEA) t = b === B.SNOW || b === B.COLD ? T.TUNDRA : h[k] < SEA && inland[k] === 0 ? T.SAND : T.RIVERBED;
  let f = 0;
  if (land[k] && b !== B.DESERT && t !== T.SAND && t !== T.RIVERBED) {
    f = 0.92 * smoothstep(0.3, 0.5, fbm(x / 28, z / 28, 92, 3) + (b === B.FOREST ? 0.2 : 0.06));
    f *= smoothstep(1.35, 0.75, slope) * smoothstep(92, 56, y + (n2 - 0.5) * 24);
    f *= smoothstep(1, 9, siteDist[k] + (n2 - 0.5) * 9) * smoothstep(3.2, 10, roadD[k] > 90 ? 20 : roadD[k] + 1) * smoothstep(0.6, 3, wet[k]) * smoothstep(1.2, 4, inland[k]);
    for (const [mx, mz, r, a] of meadows) { const d = Math.hypot(x - mx, z - mz); if (d < r * 1.3) f *= 1 - a * smoothstep(r * 1.25, r * 0.7, d + (n2 - 0.5) * r * 0.7); }
    if (b === B.ASH) f *= 0.35;
    if (isletAt[k]) f *= 0.7;
    if (f > 0.45 && (b === B.TEMPERATE || b === B.FOREST) && t !== T.ROCK) t = T.FOREST;
  }
  for (const q of fields) if (x > q[0] && x < q[2] && z > q[1] && z < q[3] && slope < 0.5 && wet[k] > 2 && roadD[k] > 3 && siteDist[k] > 5) { t = T.FIELD; f = 0; }
  if (floor[k] && t !== T.SAND) t = floor[k];
  type[k] = t; biome[k] = b; forest[k] = Math.round(f * 255);
}
// level the crop fields a little
log("ground cover");

// ---- write -----------------------------------------------------------------------------------------------------------
const enc16 = (f) => { // two bytes apart, each row as differences: packs far better
  const hi = new Uint8Array(N), lo = new Uint8Array(N);
  for (let z = 0; z < H; z++) { let prev = 0; for (let x = 0; x < W; x++) { const v = f(idx(x, z)) & 65535, d = (v - prev) & 65535; prev = v; const q = d & 32768 ? ((~d << 1) | 1) & 65535 : (d << 1) & 65535; hi[idx(x, z)] = q >> 8; lo[idx(x, z)] = q & 255; } }
  return [hi, lo];
};
const parts = [
  ...enc16((k) => Math.round((h[k] + 20) * 100)), ...enc16((k) => (wl[k] > -50 ? Math.round((wl[k] + 20) * 100) : 0)),
  type.map((t, k) => t | (biome[k] << 4)), forest, flow,
  Uint8Array.from(roadD, (d) => Math.min(255, Math.round(d * 40))), Uint8Array.from(paveD, (d) => clamp(Math.round((d + 2) * 50), 0, 255)), lava,
];
const all = new Uint8Array(N * parts.length);
parts.forEach((p, i) => all.set(p, i * N));
const packed = deflateRawSync(all, { level: 9 });
// a plain GLB whose buffer is the packed ground
const pad4 = (b, v) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, v)]);
const json = pad4(Buffer.from(JSON.stringify({ asset: { version: "2.0", generator: "tools/region/bake.mjs" }, buffers: [{ byteLength: packed.length }], extras: { W, H, planes: parts.length, packed: packed.length } })), 32), bin = pad4(packed, 0);
const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
head.write("glTF", 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + bin.length, 8);
jh.writeUInt32LE(json.length, 0); jh.write("JSON", 4); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
mkdirSync(new URL("../../public/region/", import.meta.url), { recursive: true });
writeFileSync(new URL("../../public/region/land.glb", import.meta.url), Buffer.concat([head, jh, json, bh, bin]));
const round = (o) => JSON.parse(JSON.stringify(o, (_, v) => (typeof v === "number" ? r2(v) : v)));
const places = {
  towns: outTowns, bridges, portals,
  sites: sites.map((s) => ({ id: s.id, x: s.x, z: s.z, y: at(s.x, s.z), rect: s.rect, level: s.level, mark: s.mark && { kind: s.mark[0], ...(([x, z]) => ({ x, z, y: at(x, z) }))(s.id === "coronet" ? [s.x, s.z] : tile([s.mark[1], s.mark[2]])), turn: (s.mark[3] * Math.PI) / 180 } })),
  lone: P.LONE.map(([x, y, turn, roof, wall, snow]) => { const [a, b] = tile([x, y]); return { x: a, z: b, y: at(a, b), turn: (turn * Math.PI) / 180, roof, wall, snow }; }),
  spots: { volcano: [...volcano, P.CONES[1].level] },
};
writeFileSync(new URL("../../public/region/places.json", import.meta.url), JSON.stringify(round(places)));
let top = 0; for (let k = 0; k < N; k++) top = Math.max(top, h[k]);
log(`land.glb ${(packed.length / 1e6).toFixed(2)} MB, highest ${top.toFixed(0)}`);

// a flat picture of the result, for looking it over: node tools/region/bake.mjs --preview out.ppm
const pv = process.argv.indexOf("--preview");
if (pv > 0) {
  const C = { 0: [120, 150, 50], 1: [160, 160, 70], 2: [130, 130, 60], 3: [225, 205, 150], 4: [150, 130, 110], 6: [190, 180, 170], 8: [60, 100, 40], 9: [90, 120, 100], 10: [245, 245, 252], 11: [220, 220, 235], 13: [80, 50, 60], 14: [240, 200, 100], 15: [210, 170, 60] };
  const out = Buffer.alloc(N * 3);
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const k = idx(x, z), w = wl[k] > -50 ? wl[k] : SEA;
    let c = h[k] < w ? [40, 110 - clamp((w - h[k]) * 8, 0, 60), 170] : C[type[k]] ?? [255, 0, 255];
    if (lava[k] && h[k] < w) c = [255, 90, 0];
    if (h[k] >= w) { if (paveD[k] > 0) c = [200, 190, 180]; else if (roadD[k] < 1.5) c = [210, 170, 110]; if (occ[k] === 3) c = [170, 60, 50]; if (occ[k] === 2) c = [150, 60, 160]; }
    const l = clamp(0.85 + (at(x - 1, z - 1) - at(x + 1, z + 1)) * -0.16, 0.35, 1.4);
    for (let i = 0; i < 3; i++) out[k * 3 + i] = clamp(c[i] * (h[k] < w ? 1 : l), 0, 255);
  }
  writeFileSync(process.argv[pv + 1], Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), out]));
}
