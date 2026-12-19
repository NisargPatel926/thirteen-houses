// Low-poly 3D models for the valley's plants and stones, built in code: tiered conifers, lumpy broadleaf
// crowns, birches, dead trees, bushes, cacti, boulders, grass tufts and tall grass. Every model is one
// geometry with vertex colours (painted by height and by how much each face looks up toward the sun),
// so a whole forest is a handful of instanced draws.

import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash2 } from "../util/rng.js";

const C = (h) => new THREE.Color(h);

// smooth 3D noise from sines: cheap, deterministic, good enough to make spheres lumpy
function n3(x, y, z, s) {
  return (
    Math.sin(x * 3.1 + s * 1.7 + Math.sin(z * 2.3 + s)) * 0.5 +
    Math.sin(y * 2.7 + s * 0.9 + Math.sin(x * 1.9 - s)) * 0.3 +
    Math.sin(z * 3.7 - s * 1.3 + Math.sin(y * 2.1 + s * 2.0)) * 0.2
  );
}

/** Strip a geometry to non-indexed position + normal, so parts merge. */
function prep(g) {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (k !== "position" && k !== "normal") ng.deleteAttribute(k);
  return ng;
}

/** Smooth normals across shared corners (the colours stay per face, for a dappled, painted look). */
function smooth(g) {
  const n = g.attributes.normal;
  const bare = new THREE.BufferGeometry();
  bare.setAttribute("position", g.attributes.position.clone());
  const m = mergeVertices(bare, 1e-4);
  m.computeVertexNormals();
  const s = m.toNonIndexed();
  n.copy(s.attributes.normal);
  return g;
}

/** Push vertices along their direction from `c` by noise: organic, lumpy shapes. Faceted normals. */
function lumpy(g, amp, seed, c = [0, 0, 0]) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const dx = x - c[0], dy = y - c[1], dz = z - c[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const k = 1 + n3(x, y, z, seed) * amp;
    p.setXYZ(i, c[0] + (dx / len) * len * k, c[1] + (dy / len) * len * k, c[2] + (dz / len) * len * k);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Colour every vertex: `fn(y, ny, x, z)` returns a THREE.Color for a vertex at height y whose face
 * normal has up-component ny. Faces are coloured flat (per triangle) for a faceted, hand-painted look.
 */
function paint(g, fn) {
  const p = g.attributes.position, n = g.attributes.normal;
  const col = new Float32Array(p.count * 3);
  for (let t = 0; t < p.count; t += 3) {
    let y = 0, x = 0, z = 0, ny = 0;
    for (let v = t; v < t + 3; v++) { y += p.getY(v); x += p.getX(v); z += p.getZ(v); ny += n.getY(v); }
    const c = fn(y / 3, ny / 3, x / 3, z / 3, t / 3);
    for (let v = t; v < t + 3; v++) { col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b; }
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

function merge(parts) {
  const g = mergeGeometries(parts, false);
  g.computeBoundingSphere();
  return g;
}

/** A ramp lookup: t in 0..1 over an array of colours. */
function ramp(cols, t) {
  t = Math.max(0, Math.min(0.999, t)) * (cols.length - 1);
  const i = Math.floor(t);
  return cols[i].clone().lerp(cols[i + 1], t - i);
}

// ---- parts -----------------------------------------------------------------------------------------

function trunk(h, r0, r1, col, seed, lean = 0) {
  const g = prep(new THREE.CylinderGeometry(r1, r0, h, 6, 2));
  g.translate(0, h / 2, 0);
  if (lean) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.max(0, p.getY(i) / h) ** 1.5 * lean);
    g.computeVertexNormals();
  }
  const dark = col.clone().multiplyScalar(0.6);
  return paint(g, (y, ny, x, z, f) => (hash2(f, seed, 1) < 0.25 ? dark : col).clone().lerp(dark, 1 - y / h).multiplyScalar(0.8 + 0.2 * Math.min(1, y / h + 0.3)));
}

/** A lumpy foliage ball, lit from above: dark underneath, bright on top, flecks of highlight. */
function crown(cx, cy, cz, r, cols, seed, squash = 0.85, detail = 1) {
  const g = prep(new THREE.IcosahedronGeometry(r, detail));
  g.scale(1, squash, 1);
  g.translate(cx, cy, cz);
  lumpy(g, 0.2, seed, [cx, cy, cz]);
  paint(g, (y, ny, x, z, f) => {
    const up = ny * 0.5 + 0.5;
    const t = up * 0.7 + ((y - (cy - r)) / (2 * r)) * 0.2 + (hash2(f, seed, 9) - 0.5) * 0.22;
    return ramp(cols, t);
  });
  return smooth(g);
}

function cone(cx, cy, cz, r, h, cols, seed, segs = 8, snow = null) {
  const g = prep(new THREE.ConeGeometry(r, h, segs, 2));
  g.translate(cx, cy + h / 2, cz);
  // ragged hem: pull the lower rim's vertices in and out
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < cy + h * 0.05) {
      const x = p.getX(i) - cx, z = p.getZ(i) - cz;
      const k = 1 + n3(x * 3, y, z * 3, seed) * 0.18;
      p.setXYZ(i, cx + x * k, y - Math.abs(n3(z * 4, 0, x * 4, seed)) * 0.08, cz + z * k);
    }
  }
  g.computeVertexNormals();
  paint(g, (y, ny, x, z, f) => {
    const t = ((y - cy) / h) * 0.5 + (ny * 0.5 + 0.5) * 0.35 + (hash2(f, seed, 4) - 0.5) * 0.2;
    if (snow && ny > 0.35 && hash2(f, seed, 6) < 0.85) return snow.clone().multiplyScalar(0.9 + 0.1 * ny);
    return ramp(cols, t);
  });
  return segs >= 8 ? smooth(g) : g;
}

function blade(x, z, h, lean, ang, w, base, tip) {
  // a single grass blade: a thin triangle bent outward
  const g = new THREE.BufferGeometry();
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const tx = x + ca * lean, tz = z + sa * lean;
  const px = -sa * w, pz = ca * w;
  const pos = new Float32Array([x - px, 0, z - pz, x + px, 0, z + pz, tx, h, tz]);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // grass lights like the ground under it: normals point up
  const n = g.attributes.normal;
  for (let i = 0; i < 3; i++) n.setXYZ(i, ca * 0.25, 0.95, sa * 0.25);
  const col = new Float32Array([base.r, base.g, base.b, base.r, base.g, base.b, tip.r, tip.g, tip.b]);
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

// ---- palettes --------------------------------------------------------------------------------------

const BARK = C("#6b4a32"), BARK_DARK = C("#4a3424"), BIRCH = C("#e8e2d4");
export const LEAVES = {
  oak: ["#223e18", "#335a20", "#4c782a", "#6e9834", "#94b246"].map(C),
  autumn: ["#5e1e0e", "#8e3612", "#bc561a", "#d87a22", "#e8a238"].map(C),
  gold: ["#5a420e", "#8a6614", "#b8901e", "#d4ac2c", "#e4c650"].map(C),
  blossom: ["#6a3048", "#9a4c6a", "#c47290", "#dc98b0", "#ecc0d0"].map(C),
  birch: ["#36501a", "#527424", "#76962e", "#9cb43e", "#c0cc5c"].map(C),
  pine: ["#12301e", "#1c4628", "#285e30", "#3c783a", "#5a9446"].map(C),
  boreal: ["#0e2622", "#16362c", "#204a34", "#2e603c", "#467a48"].map(C),
  cypress: ["#0c2218", "#143222", "#1e4428", "#2c5a30", "#40743a"].map(C),
  bush: ["#22441a", "#356022", "#4e7e2c", "#74a03a", "#a0c050"].map(C),
  vine: ["#1c3618", "#2a4c1e", "#3c6426", "#56802e", "#7aa03a"].map(C),
  scrub: ["#3a3a1c", "#56542a", "#767036", "#968c46", "#b6aa5e"].map(C),
  cactus: ["#1c3a22", "#2a5230", "#3c6c3a", "#5a8a48", "#86aa5e"].map(C),
};
const STONE = {
  rock: ["#5a5048", "#786c60", "#968878", "#b4a690", "#ccc0a8"].map(C),
  rockPale: ["#5e6474", "#7e8696", "#a0a8b6", "#c4cad4", "#e6eaf0"].map(C),
  rockDark: ["#18161c", "#26232a", "#36323a", "#4a444e", "#605a64"].map(C),
};
const SNOW = C("#eef3fa");

// ---- the models (each about the size it should stand in the world, base at y = 0) --------------------

function broadleaf(cols, seed, { lean = 0, h = 1.3, spread = 0.75, vine = false } = {}) {
  const parts = [trunk(h, 0.13, 0.07, BARK, seed, lean)];
  // branches up into the crown
  const top = [lean, h, 0];
  const k2 = spread / 0.75;
  // a dark inner mass, then clumps of leaves around and over it
  parts.push(crown(top[0], top[1] + 0.45, top[2], 0.7 * k2, cols.map((c) => c.clone().multiplyScalar(0.7)), seed * 13, 0.8));
  const n = 8;
  for (let k = 0; k < n; k++) {
    const a = (k / 6) * Math.PI * 2 + hash2(seed, k, 1) * 0.7;
    const ring = k < 6;
    const rr = ring ? spread * (0.62 + hash2(seed, k, 2) * 0.25) : spread * 0.25;
    const r = (ring ? 0.36 + hash2(seed, k, 3) * 0.12 : 0.42) * k2;
    const y = top[1] + (ring ? 0.3 + hash2(seed, k, 4) * 0.3 : 0.85 + (k - 6) * 0.12);
    parts.push(crown(top[0] + Math.cos(a) * rr, y, top[2] + Math.sin(a) * rr * 0.9, r, cols, seed * 13 + k + 1));
  }
  if (vine) for (let k = 0; k < 4; k++) parts.push(crown(top[0] + (k - 1.5) * 0.3, 0.5 + k * 0.2, 0.15, 0.12, LEAVES.vine, seed + k * 3, 1, 0));
  return merge(parts);
}

function conifer(cols, seed, { tiers = 5, h = 2.6, r = 0.85, snow = null, narrow = 1 } = {}) {
  const parts = [trunk(0.5, 0.1, 0.07, BARK_DARK, seed)];
  for (let k = 0; k < tiers; k++) {
    const f = k / tiers;
    const rr = r * (1 - f * 0.75) * narrow;
    const y0 = 0.3 + f * (h - 0.85);
    // each tier a little darker underneath: the one above shades it
    const tc = cols.map((c, i) => c.clone().multiplyScalar(0.85 + 0.15 * f + i * 0.02));
    parts.push(cone(0, y0, 0, rr, (h - 0.3) * 0.38 * (1 - f * 0.2), tc, seed * 7 + k, 12, snow));
  }
  return merge(parts);
}

function cypress(seed) {
  const parts = [trunk(0.35, 0.08, 0.06, BARK_DARK, seed)];
  parts.push(crown(0, 1.35, 0, 0.42, LEAVES.cypress, seed, 2.6, 1));
  parts.push(crown(0.04, 2.1, 0, 0.26, LEAVES.cypress, seed + 3, 2.0, 1));
  return merge(parts);
}

function birch(seed) {
  const parts = [];
  const t = trunk(1.7, 0.08, 0.05, BIRCH, seed, 0.15);
  // dark bands on the white bark
  const p = t.attributes.position, c = t.attributes.color;
  for (let i = 0; i < p.count; i += 3) {
    if (hash2(Math.floor(p.getY(i) * 8), seed, 5) < 0.3) for (let v = i; v < i + 3; v++) c.setXYZ(v, 0.18, 0.16, 0.14);
  }
  parts.push(t);
  for (let k = 0; k < 4; k++) {
    const a = k * 1.7 + seed;
    parts.push(crown(0.15 + Math.cos(a) * 0.3, 1.75 + k * 0.12, Math.sin(a) * 0.25, 0.42 - k * 0.04, LEAVES.birch, seed * 5 + k, 1.1));
  }
  return merge(parts);
}

function deadTree(seed) {
  const parts = [trunk(1.5, 0.12, 0.05, C("#5a4a40"), seed, 0.1)];
  for (let k = 0; k < 5; k++) {
    const a = k * 2.3 + seed;
    const len = 0.45 + hash2(seed, k, 1) * 0.4;
    const b = trunk(len, 0.045, 0.015, C("#5a4a40"), seed + k);
    b.rotateZ(0.7 + hash2(seed, k, 2) * 0.5);
    b.rotateY(a);
    b.translate(0.05, 0.7 + k * 0.17, 0);
    parts.push(b);
  }
  return merge(parts);
}

function bush(cols, seed, scale = 1, berries = null) {
  const parts = [];
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1 + seed;
    parts.push(crown(Math.cos(a) * 0.22 * scale, 0.22 * scale, Math.sin(a) * 0.18 * scale, (0.3 - k * 0.03) * scale, cols, seed * 3 + k, 0.8, 1));
  }
  if (berries) for (let k = 0; k < 6; k++) parts.push(crown(Math.cos(k * 1.3) * 0.3, 0.3 + (k % 3) * 0.08, 0.22 + Math.sin(k * 1.3) * 0.08, 0.06, berries, seed + k, 1, 0));
  return merge(parts);
}

function scrub(seed) {
  const parts = [];
  for (let k = 0; k < 7; k++) {
    const a = k * 0.9 + seed;
    const c = cone(Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14, 0.12, 0.45 + hash2(seed, k, 1) * 0.2, LEAVES.scrub, seed + k, 5);
    c.rotateZ(Math.cos(a) * 0.35);
    c.rotateX(-Math.sin(a) * 0.35);
    parts.push(c);
  }
  return merge(parts);
}

function cactus(seed) {
  const col = LEAVES.cactus;
  const body = (h, r, x, y, z) => {
    const g = prep(new THREE.CapsuleGeometry(r, h, 3, 8));
    g.translate(x, y + h / 2 + r, z);
    return paint(g, (yy, ny, xx, zz, f) => ramp(col, 0.25 + ny * 0.3 + (f % 2) * 0.22));
  };
  const parts = [body(1.0, 0.14, 0, 0, 0)];
  const arm = (side) => {
    const out = body(0.18, 0.09, 0, 0, 0);
    out.rotateZ(side * Math.PI / 2);
    out.translate(side * 0.12, 0.45 + (side > 0 ? 0.1 : 0), 0);
    const up = body(0.35, 0.09, side * 0.33, 0.43 + (side > 0 ? 0.1 : 0), 0);
    return [out, up];
  };
  parts.push(...arm(1), ...arm(-1));
  return merge(parts);
}

function boulder(cols, seed, squash = 0.7) {
  const parts = [];
  const n = 1 + Math.floor(hash2(seed, 1, 1) * 3);
  for (let k = 0; k < n; k++) {
    const r = k === 0 ? 0.38 : 0.18 + hash2(seed, k, 2) * 0.12;
    const a = k * 2.4 + seed;
    const d = k === 0 ? 0 : 0.36;
    const g = prep(new THREE.DodecahedronGeometry(r, 0));
    g.scale(1.15, squash, 1);
    g.translate(Math.cos(a) * d, r * squash * 0.75, Math.sin(a) * d);
    lumpy(g, 0.18, seed * 3 + k, [Math.cos(a) * d, r * squash * 0.75, Math.sin(a) * d]);
    parts.push(paint(g, (y, ny, x, z, f) => ramp(cols, 0.2 + (ny * 0.5 + 0.5) * 0.7 + (hash2(f, seed, 3) - 0.5) * 0.15)));
  }
  return merge(parts);
}

function tuft(base, tip, seed, n = 7, h = 0.28) {
  const parts = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + hash2(seed, k, 1);
    const r = 0.04 + hash2(seed, k, 2) * 0.06;
    const hh = h * (0.6 + hash2(seed, k, 3) * 0.6);
    parts.push(blade(Math.cos(a) * r, Math.sin(a) * r, hh, 0.06 + hash2(seed, k, 4) * 0.08, a, 0.025, base, tip.clone().offsetHSL(0, 0, (hash2(seed, k, 5) - 0.5) * 0.12)));
  }
  return merge(parts);
}

function tallGrass(base, tip, seed) {
  const parts = [];
  for (let k = 0; k < 22; k++) {
    const a = hash2(seed, k, 1) * Math.PI * 2;
    const r = Math.sqrt(hash2(seed, k, 2)) * 0.32;
    const hh = 0.55 + hash2(seed, k, 3) * 0.4;
    parts.push(blade(Math.cos(a) * r, Math.sin(a) * r, hh, 0.12 + hash2(seed, k, 4) * 0.12, a, 0.035, base, tip.clone().offsetHSL(0, 0, (hash2(seed, k, 5) - 0.5) * 0.14)));
  }
  return merge(parts);
}

/**
 * Every plant and stone kind, by name: { geo, sway, shadow, double }. `sway` is how far the top moves in
 * the wind; `shadow` whether it casts one; `double` for flat blades seen from both sides.
 */
export function plantModels() {
  const kinds = {
    oak: { geo: broadleaf(LEAVES.oak, 1), sway: 0.05, shadow: true },
    oakVine: { geo: broadleaf(LEAVES.oak, 5, { vine: true }), sway: 0.05, shadow: true },
    lean: { geo: broadleaf(LEAVES.oak, 7, { lean: 0.4, spread: 0.65 }), sway: 0.05, shadow: true },
    birch: { geo: birch(3), sway: 0.06, shadow: true },
    autumn: { geo: broadleaf(LEAVES.autumn, 4), sway: 0.05, shadow: true },
    autumnLean: { geo: broadleaf(LEAVES.gold, 9, { lean: 0.35, spread: 0.65 }), sway: 0.05, shadow: true },
    blossom: { geo: broadleaf(LEAVES.blossom, 11, { lean: 0.25, spread: 0.7 }), sway: 0.05, shadow: true },
    pine: { geo: conifer(LEAVES.pine, 2), sway: 0.03, shadow: true },
    boreal: { geo: conifer(LEAVES.boreal, 6, { tiers: 5, h: 3.0, r: 0.75 }), sway: 0.03, shadow: true },
    snowPine: { geo: conifer(LEAVES.boreal, 4, { tiers: 5, h: 2.8, r: 0.8, snow: SNOW }), sway: 0.02, shadow: true },
    cypress: { geo: cypress(3), sway: 0.02, shadow: true },
    dead: { geo: deadTree(5), sway: 0.01, shadow: true },
    bush: { geo: bush(LEAVES.bush, 5), sway: 0.02, shadow: true },
    vine: { geo: bush(LEAVES.vine, 6, 1.1, ["#2a1430", "#4a2050", "#6a3070", "#8a4890", "#a868b0"].map(C)), sway: 0.02, shadow: true },
    scrub: { geo: scrub(7), sway: 0.03, shadow: true },
    cactus: { geo: cactus(3), sway: 0, shadow: true },
    rock: { geo: boulder(STONE.rock, 8), sway: 0, shadow: true },
    rockPale: { geo: boulder(STONE.rockPale, 12), sway: 0, shadow: true },
    rockDark: { geo: boulder(STONE.rockDark, 14), sway: 0, shadow: true },
    tuft: { geo: tuft(C("#3a6020"), C("#9cc040"), 9), sway: 0.08, shadow: false, double: true },
    tuftDry: { geo: tuft(C("#6a6024"), C("#d6c060"), 10), sway: 0.08, shadow: false, double: true },
    tuftFrost: { geo: tuft(C("#56685c"), C("#c8d6cc"), 11), sway: 0.06, shadow: false, double: true },
    brush_green: { geo: tallGrass(C("#2a4a18"), C("#8ab83a"), 20), sway: 0.12, shadow: true, double: true },
    brush_dry: { geo: tallGrass(C("#5a5020"), C("#d8c262"), 21), sway: 0.12, shadow: true, double: true },
    brush_frost: { geo: tallGrass(C("#3e5258"), C("#c4d8d8"), 22), sway: 0.1, shadow: true, double: true },
    brush_ash: { geo: tallGrass(C("#2a2428"), C("#8a7c74"), 23), sway: 0.1, shadow: true, double: true },
    brush_red: { geo: tallGrass(C("#5a2818"), C("#d88850"), 24), sway: 0.12, shadow: true, double: true },
  };
  return kinds;
}
