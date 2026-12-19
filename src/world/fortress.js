// The strongholds of the twelve rival houses. One kit of parts (curtain walls, gatehouses, round and
// square towers, halls, roofs of several shapes) dressed per house: its own stone and roof colours,
// its own tower shapes and a signature building. Thunder Crag's spire, Owlwatch's observatory, the
// lighthouses of Wingport and Tidegate, the gardens and fountains of Peacock Court and Dovecote, the
// silos and fields of Granary Keep, Stag Hollow's palisade, the Vinehall's pergola, the Anvil's forge
// chimneys, Sunspire's colonnade and obelisk, and the black spires of the Deep Door.
// Every gate faces south, toward the camera and the road. Also builds the bridges.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HOUSES, PX, WORLD_W, WORLD_H } from "../config.js";
import { flatten, markSolid, clearSolid, T, B } from "./heightmap.js";
import { STONES } from "./textures.js";
import { buildMaterial } from "./buildMats.js";
import { box, cylinder, disc, crenels, ringCrenels, bannerTexture } from "./castle.js";

const ROOFS = {
  slate: ["#141a2e", "#1e2a48", "#2a3c66", "#3a5284", "#5070a4"],
  violet: ["#1e1030", "#32184a", "#4a2468", "#643486", "#8048a4"],
  sky: ["#1c2c40", "#2a4460", "#3c6084", "#5480a6", "#74a2c4"],
  teal: ["#0c2420", "#133a32", "#1c5448", "#2a7060", "#3e9078"],
  straw: ["#4a3410", "#6e5018", "#94702a", "#b8923c", "#dab456"],
  moss: ["#14200e", "#22341a", "#34502a", "#4a6a34", "#688a44"],
  tile: ["#3a120c", "#5e1e12", "#82301a", "#a44626", "#c46234"],
  iron: ["#141416", "#222428", "#34363c", "#4a4c54", "#62646e"],
  gold: ["#4a3008", "#6e4a10", "#9a6e1c", "#c8982c", "#ecc84a"],
  deep: ["#0a1426", "#12223e", "#1c3458", "#284a76", "#386496"],
  night: ["#0a0810", "#16101e", "#22182e", "#302240", "#422e56"],
  rose: ["#3a1424", "#5a2238", "#7e3450", "#a24a6a", "#c86a8a"],
  hedge: ["#0e2018", "#173424", "#22502e", "#34683a", "#4e8444"],
};

// ---- geometry helpers ------------------------------------------------------------------------------

function scaleUV(g, su, sv) {
  const uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * su, uv.getY(k) * sv);
  return g;
}

function cone(r, h, x, y, z, seg = 12) {
  const g = new THREE.CylinderGeometry(0.02, r, h, seg, 1, true);
  scaleUV(g, 2 * Math.PI * r, Math.hypot(r, h));
  return g.translate(x, y + h / 2, z);
}

function pyramid(hw, hd, h, x, y, z) {
  const g = new THREE.CylinderGeometry(0.02, Math.SQRT2, h, 4, 1, true);
  g.rotateY(Math.PI / 4);
  g.scale(hw, 1, hd);
  scaleUV(g, 4 * (hw + hd), Math.hypot(Math.max(hw, hd), h));
  return g.translate(x, y + h / 2, z);
}

function dome(r, x, y, z, squash = 1) {
  const g = new THREE.SphereGeometry(r, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2);
  g.scale(1, squash, 1);
  scaleUV(g, Math.PI * r, r * 1.6);
  return g.translate(x, y, z);
}

function taper(r0, r1, h, x, y, z, seg = 4) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, true);
  if (seg === 4) g.rotateY(Math.PI / 4);
  scaleUV(g, seg * r0 * 1.5, h / 2);
  return g.translate(x, y + h / 2, z);
}

/** Non-indexed geometry from a flat list of triangles [[a,b,c], uvs]. */
function tris(list) {
  const pos = [], uv = [];
  for (const [a, b, c, ua, ub, uc] of list) {
    pos.push(...a, ...b, ...c);
    uv.push(...ua, ...ub, ...uc);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Pitched roof with its ridge along x; returns [roof slopes, gable ends]. axis "z" turns it a quarter. */
function prism(x0, x1, z0, z1, y, rh, axis = "x", over = 0.35) {
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  let L, D;
  if (axis === "x") { L = x1 - x0; D = z1 - z0; } else { L = z1 - z0; D = x1 - x0; }
  // build around the origin with the ridge on x, then place
  const a0 = -L / 2 - over, a1 = L / 2 + over, b0 = -D / 2 - over, b1 = D / 2 + over;
  const yE = y - 0.12, top = y + rh;
  const slope = Math.hypot(rh, D / 2 + over);
  const LL = a1 - a0;
  const roofG = tris([
    [[a0, yE, b1], [a1, yE, b1], [a1, top, 0], [0, 0], [LL, 0], [LL, slope]],
    [[a0, yE, b1], [a1, top, 0], [a0, top, 0], [0, 0], [LL, slope], [0, slope]],
    [[a1, yE, b0], [a0, yE, b0], [a0, top, 0], [0, 0], [LL, 0], [LL, slope]],
    [[a1, yE, b0], [a0, top, 0], [a1, top, 0], [0, 0], [LL, slope], [0, slope]],
  ]);
  const g0 = -L / 2, g1 = L / 2, d0 = -D / 2, d1 = D / 2;
  const gable = tris([
    [[g0, y, d0], [g0, y, d1], [g0, top, 0], [0, 0], [D / 2, 0], [D / 4, rh / 2]],
    [[g1, y, d1], [g1, y, d0], [g1, top, 0], [0, 0], [D / 2, 0], [D / 4, rh / 2]],
  ]);
  for (const g of [roofG, gable]) {
    if (axis !== "x") g.rotateY(Math.PI / 2);
    g.translate(mx, 0, mz);
  }
  return [roofG, gable];
}

// ---- the kit: parts sorted by material, merged into a handful of meshes per stronghold --------------

class Kit {
  constructor() {
    this.p = { wall: [], top: [], roof: [], wood: [], logs: [], dark: [], accent: [], hedge: [] };
  }
  add(kind, ...gs) {
    for (const g of gs.flat()) {
      const n = g.index ? g.toNonIndexed() : g;
      if (!n.attributes.normal) n.computeVertexNormals();
      this.p[kind].push(n);
    }
  }
  build(mats) {
    const group = new THREE.Group();
    for (const [k, list] of Object.entries(this.p)) {
      if (!list.length) continue;
      const m = new THREE.Mesh(mergeGeometries(list), mats[k]);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
    return group;
  }
}

const SHARED = {};
function shared() {
  if (SHARED.wood) return SHARED;
  SHARED.wood = buildMaterial("wood");
  SHARED.logs = buildMaterial("logs");
  SHARED.dark = new THREE.MeshLambertMaterial({ color: "#140c12" });
  SHARED.accent = new THREE.MeshLambertMaterial({ color: "#d8a838", emissive: "#3a2408" });
  SHARED.hedge = buildMaterial("hedge");
  return SHARED;
}

// ---- parts -------------------------------------------------------------------------------------------

function curtain(c, X0, Z0, X1, Z1, H, gateHalf = 1.5, { crenel = true, palisade = false } = {}) {
  const { kit, y, cx, map } = c;
  const mx = (X0 + X1) / 2, mz = (Z0 + Z1) / 2;
  const runs = [
    [X0, Z0 + 0.5, X1, Z0 + 0.5],
    [X0 + 0.5, Z0, X0 + 0.5, Z1],
    [X1 - 0.5, Z0, X1 - 0.5, Z1],
    [X0, Z1 - 0.5, cx - gateHalf, Z1 - 0.5],
    [cx + gateHalf, Z1 - 0.5, X1, Z1 - 0.5],
  ];
  if (palisade) {
    // sharpened logs side by side
    for (const [x0, z0, x1, z1] of runs) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(len / 0.5));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
        const hh = H - 0.3 + ((k * 7) % 3) * 0.15;
        kit.add("logs", cylinder(0.27, hh, x, y, z, 8, 1));
        kit.add("logs", cone(0.27, 0.5, x, y + hh, z, 8));
      }
    }
  } else {
    kit.add("wall", box(X1 - X0, H, 1, mx, y, Z0 + 0.5));
    kit.add("wall", box(1, H, Z1 - Z0, X0 + 0.5, y, mz));
    kit.add("wall", box(1, H, Z1 - Z0, X1 - 0.5, y, mz));
    kit.add("wall", box(cx - gateHalf - X0, H, 1, (X0 + cx - gateHalf) / 2, y, Z1 - 0.5));
    kit.add("wall", box(X1 - cx - gateHalf, H, 1, (X1 + cx + gateHalf) / 2, y, Z1 - 0.5));
    kit.add("top", box(X1 - X0, 0.12, 1, mx, y + H, Z0 + 0.5, 1));
    kit.add("top", box(1, 0.12, Z1 - Z0, X0 + 0.5, y + H, mz, 1));
    kit.add("top", box(1, 0.12, Z1 - Z0, X1 - 0.5, y + H, mz, 1));
    kit.add("top", box(cx - gateHalf - X0, 0.12, 1, (X0 + cx - gateHalf) / 2, y + H, Z1 - 0.5, 1));
    kit.add("top", box(X1 - cx - gateHalf, 0.12, 1, (X1 + cx + gateHalf) / 2, y + H, Z1 - 0.5, 1));
    if (crenel) {
      kit.add("wall", crenels(X0, Z0 + 0.2, X1, Z0 + 0.2, y + H, 0.4));
      kit.add("wall", crenels(X0 + 0.2, Z0, X0 + 0.2, Z1, y + H, 0.4));
      kit.add("wall", crenels(X1 - 0.2, Z0, X1 - 0.2, Z1, y + H, 0.4));
      kit.add("wall", crenels(X0, Z1 - 0.2, cx - gateHalf - 1.1, Z1 - 0.2, y + H, 0.4));
      kit.add("wall", crenels(cx + gateHalf + 1.1, Z1 - 0.2, X1, Z1 - 0.2, y + H, 0.4));
    }
  }
  markSolid(map, X0, Z0, X1, Z0 + 1);
  markSolid(map, X0, Z0, X0 + 1, Z1);
  markSolid(map, X1 - 1, Z0, X1, Z1);
  markSolid(map, X0, Z1 - 1, cx - gateHalf, Z1);
  markSolid(map, cx + gateHalf, Z1 - 1, X1, Z1);
}

function gatehouse(c, Z1, gh, { roof = "crenel", roofH = 1.6, mat = "wall", doorScale = 1 } = {}) {
  const { kit, y, cx, map } = c;
  kit.add(mat, box(1.6, gh, 2, cx - 2.3, y, Z1 - 0.3));
  kit.add(mat, box(1.6, gh, 2, cx + 2.3, y, Z1 - 0.3));
  kit.add(mat, box(3, gh - 3 * doorScale, 2, cx, y + 3 * doorScale, Z1 - 0.3));
  if (roof === "crenel") {
    kit.add("top", box(6.2, 0.12, 2, cx, y + gh, Z1 - 0.3, 1));
    kit.add(mat, crenels(cx - 3.1, Z1 + 0.55, cx + 3.1, Z1 + 0.55, y + gh, 0.4));
  } else {
    const [r, g] = prism(cx - 3.1, cx + 3.1, Z1 - 1.3, Z1 + 0.7, y + gh, roofH, "x", 0.25);
    kit.add("roof", r);
    kit.add(mat, g);
  }
  // the doors themselves are built by world/gates.js so they can swing open
  markSolid(map, cx - 3.1, Z1 - 1.3, cx - 1.5, Z1 + 0.7);
  markSolid(map, cx + 1.5, Z1 - 1.3, cx + 3.1, Z1 + 0.7);
  clearSolid(map, cx - 1.5, Z1 - 1.3, cx + 1.5, Z1 + 1);
  c.gate = { x: cx, y, z: Z1 + 0.75, door: Z1 + 0.71, scale: doorScale };
  c.gateTop = y + gh;
  c.banners.push([cx - 2.3, y + gh, Z1 + 0.72], [cx + 2.3, y + gh, Z1 + 0.72]);
  c.fx.push({ kind: "torch", x: cx - 1.25, y: y + 1.6, z: Z1 + 0.8, light: { intensity: 8, distance: 6, dy: 0.6 } });
  c.fx.push({ kind: "torch", x: cx + 1.25, y: y + 1.6, z: Z1 + 0.8, light: { intensity: 8, distance: 6, dy: 0.6 } });
}

/** A roof of some shape over (x, y, z): cone, spire, pyramid, dome, onion-ish "bulb" or none. */
function roofShape(c, kind, x, y, z, hw, hd, h, finial = false) {
  const { kit } = c;
  let apex = y;
  if (kind === "cone") { kit.add("roof", cone(hw, h, x, y, z)); apex = y + h; }
  else if (kind === "spire") { kit.add("roof", cone(hw * 0.85, h * 1.9, x, y, z, 10)); apex = y + h * 1.9; }
  else if (kind === "pyramid") { kit.add("roof", pyramid(hw, hd, h, x, y, z)); apex = y + h; }
  else if (kind === "tallpyramid") { kit.add("roof", pyramid(hw, hd, h * 2, x, y, z)); apex = y + h * 2; }
  else if (kind === "dome") { kit.add("roof", dome(Math.min(hw, hd), x, y, z, 0.9)); apex = y + Math.min(hw, hd) * 0.9; }
  else if (kind === "bulb") {
    kit.add("roof", dome(Math.min(hw, hd), x, y, z, 1.3));
    kit.add("roof", cone(Math.min(hw, hd) * 0.4, h * 0.8, x, y + Math.min(hw, hd) * 1.2, z, 8));
    apex = y + Math.min(hw, hd) * 1.2 + h * 0.8;
  }
  if (finial && kind !== "none") {
    kit.add("accent", box(0.12, 0.7, 0.12, x, apex - 0.1, z, 1));
    kit.add("accent", box(0.3, 0.3, 0.3, x, apex + 0.45, z, 1));
    apex += 0.75;
  }
  return apex;
}

function tower(c, x, z, s) {
  const { kit, y, map } = c;
  const { shape = "round", r = 2, h = 7, roof = "crenel", roofH = r * 1.8, mat = "wall", finial = false, slits = true } = s;
  let topY = y + h, apex = y + h;
  if (shape === "round") {
    kit.add(mat, cylinder(r, h, x, y, z));
    kit.add(mat, cylinder(r + 0.25, 0.6, x, y + h - 0.6, z));
    kit.add("top", disc(r + 0.25, x, y + h, z));
    if (roof === "crenel") kit.add(mat, ringCrenels(x, z, r + 0.25, y + h, r > 2 ? 14 : 10));
    else apex = roofShape(c, roof, x, y + h, z, r + 0.5, r + 0.5, roofH, finial);
  } else {
    kit.add(mat, box(2 * r, h, 2 * r, x, y, z));
    kit.add(mat, box(2 * r + 0.4, 0.5, 2 * r + 0.4, x, y + h - 0.5, z));
    const R = r + 0.2;
    kit.add("top", box(2 * R, 0.12, 2 * R, x, y + h, z, 1));
    if (roof === "crenel") {
      kit.add(mat, crenels(x - R, z + R - 0.2, x + R, z + R - 0.2, y + h, 0.4));
      kit.add(mat, crenels(x - R, z - R + 0.2, x + R, z - R + 0.2, y + h, 0.4));
      kit.add(mat, crenels(x - R + 0.2, z - R, x - R + 0.2, z + R, y + h, 0.4));
      kit.add(mat, crenels(x + R - 0.2, z - R, x + R - 0.2, z + R, y + h, 0.4));
    } else apex = roofShape(c, roof, x, y + h, z, R + 0.25, R + 0.25, roofH, finial);
  }
  if (slits) for (let k = 0; k < Math.floor((h - 1.5) / 2.8); k++) kit.add("dark", box(0.25, 0.9, 0.1, x, y + 2 + k * 2.8, z + r + 0.03, 1));
  markSolid(map, x - r, z - r, x + r, z + r);
  return { x, y: topY, z, apex, crenel: roof === "crenel" };
}

/** A hall or keep block with a roof: prism (ridge along the long side), hip, dome, crenel or flat. */
function hall(c, x0, z0, x1, z1, h, roof = "prism", roofH = 2, o = {}) {
  const { kit, y, map } = c;
  const yb = y + (o.base ?? 0);
  const mat = o.mat ?? "wall";
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  kit.add(mat, box(w, h, d, mx, yb, mz));
  const top = yb + h;
  if (roof === "prism") {
    const [r, g] = prism(x0, x1, z0, z1, top, roofH, o.axis ?? (w >= d ? "x" : "z"));
    kit.add("roof", r);
    kit.add(mat, g);
  } else if (roof === "hip") kit.add("roof", pyramid(w / 2 + 0.35, d / 2 + 0.35, roofH, mx, top - 0.1, mz));
  else if (roof === "dome") kit.add("roof", dome(Math.min(w, d) / 2, mx, top, mz, 0.9));
  else if (roof === "crenel" || roof === "flat") {
    kit.add("top", box(w, 0.12, d, mx, top, mz, 1));
    if (roof === "crenel") {
      kit.add(mat, crenels(x0, z1 - 0.2, x1, z1 - 0.2, top, 0.4));
      kit.add(mat, crenels(x0, z0 + 0.2, x1, z0 + 0.2, top, 0.4));
      kit.add(mat, crenels(x0 + 0.2, z0, x0 + 0.2, z1, top, 0.4));
      kit.add(mat, crenels(x1 - 0.2, z0, x1 - 0.2, z1, top, 0.4));
    }
  }
  // windows along the front, a door in the middle
  if (o.windows !== false) {
    const rows = h > 4.5 ? [1.6, h - 1.4] : h > 3 ? [h - 1.4] : [];
    for (const wy of rows)
      for (let wx = x0 + 1; wx <= x1 - 1; wx += 1.6) {
        if (Math.abs(wx - mx) < 1.2 && wy < 2.5) continue;
        kit.add("dark", box(0.42, 0.8, 0.08, wx, yb + wy - 0.4, z1 + 0.02, 1));
      }
  }
  if (o.door !== false && !o.base) kit.add("wood", box(1.4, 2.1, 0.14, mx, yb, z1 + 0.04, 1));
  markSolid(map, x0, z0, x1, z1);
  return { top, mx, mz };
}

function column(c, x, z, h, o = {}) {
  const { kit, y, map } = c;
  const yb = y + (o.base ?? 0);
  kit.add("top", box(0.6, 0.25, 0.6, x, yb, z, 1));
  kit.add(o.mat ?? "top", cylinder(0.2, h - 0.5, x, yb + 0.25, z, 8, 1));
  kit.add("top", box(0.6, 0.25, 0.6, x, yb + h - 0.25, z, 1));
  if (o.solid !== false) markSolid(map, x - 0.2, z - 0.2, x + 0.2, z + 0.2);
}

function fountainBasin(c, x, z) {
  // the pixelfx fountain draws its own basin; give it a raised stone kerb and block the tiles
  c.fx.push({ kind: "fountain", x, y: c.y + 0.02, z, cull: 30 });
  markSolid(c.map, x - 2, z - 1, x + 2, z + 1);
}

function hedge(c, x0, z0, x1, z1, h = 0.8) {
  c.kit.add("hedge", box(x1 - x0, h, z1 - z0, (x0 + x1) / 2, c.y, (z0 + z1) / 2, 1));
  markSolid(c.map, x0, z0, x1, z1);
}

function setFields(map, x0, z0, x1, z1) {
  for (let j = Math.floor(z0); j <= z1; j++)
    for (let i = Math.floor(x0); i <= x1; i++) {
      if (!map.inside(i, j)) continue;
      const k = map.idx(i, j);
      if (map.water[k] || map.solid[k] || map.bridge[k] || map.type[k] === T.ROAD || map.type[k] === T.PAVE) continue;
      if (map.height[k] > 3) continue;
      map.type[k] = T.FIELD;
      map.forest[k] = 0;
      map.brush[k] = 0;
    }
}

// ---- the twelve designs ----------------------------------------------------------------------------
// Each gets c = { kit, map, cx, cz, y, fx, banners } and returns its tower tops for braziers.

function standard(c, o) {
  const { cx, cz } = c;
  const X0 = cx - o.hw, X1 = cx + o.hw, Z0 = cz - o.bz, Z1 = cz + o.fz;
  c.bounds = { X0, X1, Z0, Z1 };
  curtain(c, X0, Z0, X1, Z1, o.wallH, 1.5, { crenel: o.crenel !== false, palisade: o.palisade });
  gatehouse(c, Z1, o.gateH ?? o.wallH + 1.4, o.gate ?? {});
  const tops = [];
  const fr = o.front, bk = o.back ?? o.front;
  tops.push(tower(c, X0 + 0.5, Z1 - 0.5, fr), tower(c, X1 - 0.5, Z1 - 0.5, fr));
  if (bk) tops.push(tower(c, X0 + 0.5, Z0 + 0.5, bk), tower(c, X1 - 0.5, Z0 + 0.5, bk));
  return { X0, X1, Z0, Z1, tops };
}

const DESIGNS = {
  // Thunder Crag: grey granite in the snows; square towers under slate pyramids, a great spire keep.
  jupiter(c) {
    const b = standard(c, {
      hw: 10, bz: 8, fz: 6, wallH: 3.6,
      front: { shape: "square", r: 1.7, h: 8, roof: "pyramid", roofH: 2.6, finial: true },
      back: { shape: "square", r: 1.4, h: 6.5, roof: "pyramid", roofH: 2.2 },
    });
    hall(c, c.cx - 6, b.Z0 + 1, c.cx + 6, b.Z0 + 5, 4.5, "prism", 2.2);
    // the spire: a tall square tower rising out of the hall
    const sp = tower(c, c.cx, b.Z0 + 3, { shape: "square", r: 2, h: 14, roof: "tallpyramid", roofH: 3.6, finial: true, slits: true });
    c.fx.push({ kind: "brazier", x: c.cx, y: sp.y + 0.05, z: b.Z0 + 3 + 2.5, light: { intensity: 30, distance: 12, dy: 1.4, color: "#a8c4ff" }, cull: 70 });
    c.lightColor = "#a8c4ff";
    return b.tops;
  },
  // Owlwatch: pale stone, violet cones, an observatory dome and a slender owl tower.
  minerva(c) {
    const b = standard(c, {
      hw: 10, bz: 8, fz: 6, wallH: 3.2,
      front: { shape: "round", r: 2, h: 8, roof: "cone", roofH: 3.4, finial: true },
      back: { shape: "round", r: 1.5, h: 6, roof: "cone", roofH: 2.6 },
    });
    const k = hall(c, c.cx - 5, b.Z0 + 1, c.cx + 3, b.Z0 + 6, 5, "crenel");
    c.kit.add("wall", cylinder(2.2, 2.4, c.cx - 1, k.top, b.Z0 + 3.5));
    c.kit.add("roof", dome(2.4, c.cx - 1, k.top + 2.4, b.Z0 + 3.5, 0.95));
    c.kit.add("dark", box(0.7, 1.6, 0.1, c.cx - 1, k.top + 2.1, b.Z0 + 3.5 + 2.35, 1)); // the telescope slit
    tower(c, c.cx + 5.5, b.Z0 + 3, { shape: "round", r: 1.2, h: 13, roof: "spire", roofH: 2.4, finial: true });
    return b.tops;
  },
  // Wingport: white stone, sky-blue roofs, square crenelated towers and a lighthouse.
  mercury(c) {
    const b = standard(c, {
      hw: 9, bz: 7, fz: 6, wallH: 3,
      front: { shape: "square", r: 1.6, h: 6.5 },
      back: { shape: "square", r: 1.3, h: 5.5, roof: "pyramid", roofH: 2 },
    });
    hall(c, c.cx - 5, b.Z0 + 1, c.cx + 2, b.Z0 + 5, 4, "prism", 2.4);
    const lh = tower(c, c.cx + 5, b.Z0 + 3, { shape: "round", r: 1.5, h: 12, roof: "crenel" });
    c.kit.add("accent", cylinder(0.9, 1.3, lh.x, lh.y, lh.z, 8, 1));
    roofShape(c, "cone", lh.x, lh.y + 1.3, lh.z, 1.3, 1.3, 1.5, true);
    c.fx.push({ kind: "brazier", x: lh.x, y: lh.y + 0.1, z: lh.z + 1.0, light: { intensity: 36, distance: 16, dy: 1, color: "#ffe2a0" }, cull: 70 });
    return b.tops;
  },
  // Peacock Court: green marble, teal domes, low walls, a palace with a colonnade, a garden and fountain.
  juno(c) {
    const b = standard(c, {
      hw: 11, bz: 9, fz: 7, wallH: 2.6, gateH: 4,
      front: { shape: "round", r: 1.8, h: 6.5, roof: "dome", roofH: 2, finial: true },
      back: { shape: "round", r: 1.4, h: 5, roof: "dome", roofH: 1.6, finial: true },
    });
    hall(c, c.cx - 6, b.Z0 + 1, c.cx + 6, b.Z0 + 5, 5, "hip", 2.6);
    for (let x = c.cx - 5; x <= c.cx + 5; x += 2) column(c, x, b.Z0 + 6, 3.4);
    c.kit.add("roof", box(12.6, 0.3, 1.6, c.cx, c.y + 3.4, b.Z0 + 5.6, 1));
    fountainBasin(c, c.cx, b.Z1 - 4);
    hedge(c, b.X0 + 2, b.Z1 - 3, c.cx - 4, b.Z1 - 2);
    hedge(c, c.cx + 4, b.Z1 - 3, b.X1 - 2, b.Z1 - 2);
    return b.tops;
  },
  // Granary Keep: warm sandstone, straw roofs, a barn-like hall, silos and fields all round.
  ceres(c) {
    const b = standard(c, {
      hw: 9, bz: 7, fz: 6, wallH: 2.8,
      front: { shape: "round", r: 1.7, h: 6, roof: "cone", roofH: 2.8 },
      back: { shape: "round", r: 1.4, h: 5, roof: "cone", roofH: 2.4 },
      gate: { roof: "prism", roofH: 1.4 },
    });
    hall(c, c.cx - 6, b.Z0 + 1, c.cx + 6, b.Z0 + 6, 4, "prism", 3);
    for (const [dx, dz] of [[-3, -3.5], [-3, 0], [-3, 3.5]]) {
      const x = b.X0 + dx, z = c.cz + dz;
      c.kit.add("wall", cylinder(1.3, 5, x, c.y, z));
      roofShape(c, "cone", x, c.y + 5, z, 1.5, 1.5, 1.6);
      markSolid(c.map, x - 1.3, z - 1.3, x + 1.3, z + 1.3);
    }
    setFields(c.map, b.X1 + 3, c.cz - 14, b.X1 + 22, c.cz + 14);
    setFields(c.map, b.X0 - 22, c.cz + 6, b.X0 - 5, c.cz + 16);
    return b.tops;
  },
  // Stag Hollow: a log palisade in the deep forest, wooden watchtowers and a mossy longhouse.
  diana(c) {
    const b = standard(c, {
      hw: 9, bz: 7, fz: 6, wallH: 3, palisade: true,
      front: { shape: "square", r: 1.4, h: 6, roof: "pyramid", roofH: 2, mat: "wood", slits: false },
      back: { shape: "square", r: 1.2, h: 5, roof: "pyramid", roofH: 1.8, mat: "wood", slits: false },
      gate: { roof: "prism", roofH: 1.4, mat: "wood" },
    });
    hall(c, c.cx - 6, b.Z0 + 1.5, c.cx + 6, b.Z0 + 5.5, 3, "prism", 3.2, { mat: "wood" });
    // antlers over the longhouse door
    c.kit.add("top", box(0.2, 1.2, 0.2, c.cx - 0.6, c.y + 3.2, b.Z0 + 5.7, 1), box(0.2, 1.2, 0.2, c.cx + 0.6, c.y + 3.2, b.Z0 + 5.7, 1));
    c.kit.add("top", box(0.9, 0.2, 0.2, c.cx - 0.9, c.y + 4, b.Z0 + 5.7, 1), box(0.9, 0.2, 0.2, c.cx + 0.9, c.y + 4, b.Z0 + 5.7, 1));
    c.fx.push({ kind: "campfire", x: c.cx, y: c.y, z: c.cz + 2, light: { intensity: 18, distance: 9, dy: 0.8 } });
    markSolid(c.map, c.cx - 0.5, c.cz + 1.5, c.cx + 0.5, c.cz + 2.5);
    return [];
  },
  // The Vinehall: terracotta and red tile, a long villa with a pergola, barrels and vineyards.
  bacchus(c) {
    const b = standard(c, {
      hw: 10, bz: 8, fz: 6, wallH: 2.6, crenel: false,
      front: { shape: "round", r: 1.6, h: 5.5, roof: "cone", roofH: 2.4 },
      back: { shape: "round", r: 1.3, h: 4.5, roof: "cone", roofH: 2 },
      gate: { roof: "prism", roofH: 1.4 },
    });
    hall(c, c.cx - 7, b.Z0 + 1, c.cx + 7, b.Z0 + 5, 4, "prism", 2.4);
    // pergola: two rows of columns carrying beams
    for (let x = c.cx - 6; x <= c.cx + 6; x += 3) {
      column(c, x, b.Z0 + 7, 3, { mat: "wall" });
      c.kit.add("wood", box(0.18, 0.18, 2.6, x, c.y + 3, b.Z0 + 6, 1));
    }
    c.kit.add("wood", box(13, 0.2, 0.2, c.cx, c.y + 3.15, b.Z0 + 7, 1));
    for (let k = 0; k < 4; k++) {
      const x = b.X0 + 2.5 + (k % 2) * 1.2, z = b.Z1 - 2.5 - Math.floor(k / 2) * 1.2;
      const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, true).rotateZ(Math.PI / 2).translate(x, c.y + 0.5, z);
      c.kit.add("wood", g);
      markSolid(c.map, x - 0.5, z - 0.5, x + 0.5, z + 0.5);
    }
    setFields(c.map, b.X1 + 3, c.cz - 4, b.X1 + 16, c.cz + 12);
    return b.tops;
  },
  // The Anvil: black basalt, iron roofs, squat towers and a forge hall with fire-topped chimneys.
  vulcan(c) {
    const b = standard(c, {
      hw: 10, bz: 8, fz: 6, wallH: 3.8,
      front: { shape: "square", r: 2, h: 6.5 },
      back: { shape: "square", r: 1.6, h: 5.5 },
    });
    const k = hall(c, c.cx - 6, b.Z0 + 1, c.cx + 6, b.Z0 + 6, 5, "prism", 2);
    for (const dx of [-4, 0, 4]) {
      const h = 4 + (dx === 0 ? 1.5 : 0);
      c.kit.add("wall", box(1.3, h, 1.3, c.cx + dx, k.top, b.Z0 + 2.5));
      c.kit.add("dark", box(0.9, 0.1, 0.9, c.cx + dx, k.top + h, b.Z0 + 2.5, 1));
      c.fx.push({ kind: "brazier", x: c.cx + dx, y: k.top + h - 0.1, z: b.Z0 + 3.2, light: dx === 0 ? { intensity: 30, distance: 12, dy: 1, color: "#ff7a2a" } : null, cull: 60 });
    }
    // the anvil itself, in the yard
    c.kit.add("dark", box(1.6, 0.4, 0.8, c.cx + 4, c.y + 0.6, c.cz + 2, 1), box(0.8, 0.6, 0.6, c.cx + 4, c.y, c.cz + 2, 1));
    markSolid(c.map, c.cx + 3.2, c.cz + 1.6, c.cx + 4.8, c.cz + 2.4);
    c.lightColor = "#ff8a3a";
    return b.tops;
  },
  // Sunspire: white stone and gold, domed towers, a columned temple and a gilded obelisk.
  apollo(c) {
    const b = standard(c, {
      hw: 10, bz: 9, fz: 6, wallH: 3,
      front: { shape: "round", r: 1.8, h: 7, roof: "dome", finial: true },
      back: { shape: "round", r: 1.4, h: 5.5, roof: "dome", finial: true },
    });
    // temple on a plinth, columns all round its front
    c.kit.add("top", box(12, 0.6, 7, c.cx, c.y, b.Z0 + 4.5, 1));
    hall(c, c.cx - 5, b.Z0 + 1.5, c.cx + 5, b.Z0 + 5.5, 4, "prism", 1.8, { base: 0.6, windows: false });
    for (let x = c.cx - 5.4; x <= c.cx + 5.5; x += 1.8) column(c, x, b.Z0 + 7.3, 4, { base: 0.6 });
    const [r, g] = prism(c.cx - 5.8, c.cx + 5.8, b.Z0 + 5.5, b.Z0 + 7.8, c.y + 4.6, 1.2, "x", 0.2);
    c.kit.add("roof", r);
    c.kit.add("top", g);
    markSolid(c.map, c.cx - 6, b.Z0 + 1, c.cx + 6, b.Z0 + 8);
    // the obelisk
    const ox = c.cx, oz = b.Z1 - 3.5;
    c.kit.add("top", box(2, 0.8, 2, ox, c.y, oz, 1));
    c.kit.add("wall", taper(0.9, 0.55, 10, ox, c.y + 0.8, oz));
    c.kit.add("accent", pyramid(0.55, 0.55, 1.2, ox, c.y + 10.8, oz));
    markSolid(c.map, ox - 1, oz - 1, ox + 1, oz + 1);
    c.fx.push({ kind: "halo", x: ox, y: c.y + 11.4, z: oz + 0.1, light: { intensity: 16, distance: 10, dy: 0, color: "#ffe08a" }, cull: 60 });
    return b.tops;
  },
  // Tidegate: sea-green stone, deep blue cones, a sea lighthouse.
  neptune(c) {
    const b = standard(c, {
      hw: 9, bz: 8, fz: 6, wallH: 3.4,
      front: { shape: "round", r: 2, h: 7.5, roof: "cone", roofH: 3, finial: true },
      back: { shape: "round", r: 1.5, h: 5.5, roof: "cone", roofH: 2.4 },
    });
    hall(c, c.cx - 6, b.Z0 + 1, c.cx + 1, b.Z0 + 6, 5, "prism", 2.6);
    const lh = tower(c, c.cx + 4.5, b.Z0 + 3, { shape: "round", r: 1.7, h: 13, roof: "crenel" });
    c.kit.add("accent", cylinder(1, 1.4, lh.x, lh.y, lh.z, 8, 1));
    roofShape(c, "dome", lh.x, lh.y + 1.4, lh.z, 1.3, 1.3, 1, true);
    c.fx.push({ kind: "brazier", x: lh.x, y: lh.y + 0.1, z: lh.z + 1.1, light: { intensity: 36, distance: 16, dy: 1, color: "#bfe4ff" }, cull: 70 });
    fountainBasin(c, c.cx - 3, b.Z1 - 3.5);
    return b.tops;
  },
  // The Deep Door: obsidian, black spires, a tall keep and a huge door under the hill; cold blue fire.
  pluto(c) {
    const b = standard(c, {
      hw: 9, bz: 8, fz: 6, wallH: 4,
      front: { shape: "square", r: 1.5, h: 8, roof: "tallpyramid", roofH: 3, finial: true },
      back: { shape: "square", r: 1.2, h: 7, roof: "tallpyramid", roofH: 2.6 },
      gateH: 6, gate: { doorScale: 1.4 },
    });
    hall(c, c.cx - 4, b.Z0 + 1, c.cx + 4, b.Z0 + 5, 9, "crenel");
    tower(c, c.cx - 2.5, b.Z0 + 3, { shape: "square", r: 1, h: 13, roof: "tallpyramid", roofH: 2.6, finial: true, slits: false });
    tower(c, c.cx + 2.5, b.Z0 + 3, { shape: "square", r: 1, h: 13, roof: "tallpyramid", roofH: 2.6, finial: true, slits: false });
    for (const dx of [-2.3, 2.3])
      c.fx.push({ kind: "spirit", x: c.cx + dx, y: c.gateTop + 0.1, z: b.Z1 + 0.2, light: { intensity: 14, distance: 9, dy: 1, color: "#5ae0e0" }, cull: 60 });
    c.lightColor = "#5ae0e0";
    return [];
  },
  // Dovecote: pale stone and rose cones, a round dovecote tower pocked with nest holes, a garden.
  venus(c) {
    const b = standard(c, {
      hw: 10, bz: 8, fz: 7, wallH: 2.8,
      front: { shape: "round", r: 1.7, h: 7, roof: "cone", roofH: 3.2, finial: true },
      back: { shape: "round", r: 1.3, h: 5.5, roof: "cone", roofH: 2.6 },
    });
    hall(c, c.cx - 7, b.Z0 + 1, c.cx + 1, b.Z0 + 5, 4.5, "hip", 2.4);
    const dx = c.cx + 5, dz = b.Z0 + 3.5;
    c.kit.add("wall", cylinder(2.3, 7, dx, c.y, dz, 16));
    roofShape(c, "cone", dx, c.y + 7, dz, 2.7, 2.7, 2.6, true);
    for (let row = 0; row < 4; row++)
      for (let k = -2; k <= 2; k++) {
        const a = Math.PI / 2 + k * 0.32 + (row % 2) * 0.16;
        c.kit.add("dark", box(0.26, 0.3, 0.1, dx + Math.cos(a) * 2.32, c.y + 2.4 + row * 1.1, dz + Math.sin(a) * 2.32, 1));
      }
    markSolid(c.map, dx - 2.3, dz - 2.3, dx + 2.3, dz + 2.3);
    fountainBasin(c, c.cx - 2, b.Z1 - 4);
    hedge(c, b.X0 + 2, b.Z1 - 2.6, b.X0 + 6, b.Z1 - 1.8);
    hedge(c, b.X1 - 6, b.Z1 - 2.6, b.X1 - 2, b.Z1 - 1.8);
    return b.tops;
  },
};

const LOOK = {
  jupiter: { stone: "granite", roof: "slate" },
  minerva: { stone: "pale", roof: "violet" },
  mercury: { stone: "white", roof: "sky" },
  juno: { stone: "marble", roof: "teal" },
  ceres: { stone: "sandstone", roof: "straw" },
  diana: { stone: "timber", roof: "moss" },
  bacchus: { stone: "terracotta", roof: "tile" },
  vulcan: { stone: "basalt", roof: "iron" },
  apollo: { stone: "white", roof: "gold" },
  neptune: { stone: "seastone", roof: "deep" },
  pluto: { stone: "obsidian", roof: "night" },
  venus: { stone: "white", roof: "rose" },
};

// ---- site preparation: level ground for the castle, a forecourt and a road down to the valley -----

function groundFor(map, i, j) {
  const b = map.biome[map.idx(i, j)];
  return b === B.SNOW ? T.SNOW : b === B.COLD ? T.TUNDRA : b === B.ASH ? T.ASH : b === B.DESERT ? T.SOIL : T.GRASS_DRY;
}

function prepareSite(map, cx, cz, hw, bz, fz) {
  // site height: the mean of the ground it stands on, in half steps, never below the banks
  let sum = 0, n = 0;
  for (let j = cz - bz; j <= cz + fz; j++)
    for (let i = cx - hw; i <= cx + hw; i++) if (map.inside(i, j)) { sum += map.height[map.idx(i, j)]; n++; }
  const y = Math.max(1, Math.round((sum / n) * 2) / 2);
  const g = groundFor(map, cx, cz);
  flatten(map, cx - hw - 3, cz - bz - 3, cx + hw + 3, cz + fz + 4, y, g);
  flatten(map, cx - hw + 1, cz - bz + 1, cx + hw - 1, cz + fz - 1, y, T.PAVE);
  flatten(map, cx - 3, cz + fz - 1, cx + 3, cz + fz + 3, y, T.PAVE);
  // the approach: a road stepping down (or up) half a unit at most per tile toward the valley road
  let h = y;
  for (let j = cz + fz + 4; j <= cz + 22 && j < map.H; j++) {
    const orig = map.height[map.idx(cx, j)];
    const target = map.water[map.idx(cx, j)] ? Math.max(1, orig) : orig;
    h += Math.max(-0.5, Math.min(0.5, target - h));
    for (let i = cx - 2; i <= cx + 2; i++) {
      const k = map.idx(i, j);
      map.height[k] = h;
      map.type[k] = T.ROAD;
      map.water[k] = 0;
      map.bridge[k] = 0;
      map.forest[k] = 0;
      map.brush[k] = 0;
    }
    if (Math.abs(orig - h) < 0.01 && j > cz + fz + 8) break;
  }
  return y;
}

// ---- build them all ----------------------------------------------------------------------------------

export function buildFortresses(map, scene) {
  const S = shared();
  const out = [];
  const group = new THREE.Group();
  for (const h of HOUSES) {
    if (h.player) continue;
    const cx = Math.round(h.u * WORLD_W), cz = Math.round(h.v * WORLD_H);
    const y = prepareSite(map, cx, cz, 12, 10, 8);
    const kit = new Kit();
    const c = { kit, map, cx, cz, y, fx: [], banners: [], house: h };
    const tops = DESIGNS[h.id](c);
    const look = LOOK[h.id];
    const mats = {
      wall: buildMaterial("wall", STONES[look.stone][3]),
      top: buildMaterial("top", STONES[look.stone][4]),
      roof: buildMaterial("roof", ROOFS[look.roof][3]),
      wood: S.wood, logs: S.logs, dark: S.dark, accent: S.accent, hedge: S.hedge,
    };
    const g = kit.build(mats);

    // banners with the house sigil on the gatehouse
    const banMat = new THREE.MeshLambertMaterial({ map: bannerTexture(h.color, h.dark, h.sigil), alphaTest: 0.5, side: THREE.DoubleSide });
    for (const [bx, by, bz] of c.banners) {
      const bg = new THREE.PlaneGeometry(14 / PX, 30 / PX);
      bg.translate(bx, by - 30 / PX / 2 - 0.15, bz);
      const m = new THREE.Mesh(bg, banMat);
      m.castShadow = true;
      g.add(m);
    }
    // braziers on crenelated front towers
    for (const t of tops.slice(0, 2))
      if (t.crenel) c.fx.push({ kind: "brazier", x: t.x, y: t.y + 0.05, z: t.z + 0.6, light: { intensity: 22, distance: 10, dy: 1.4, color: c.lightColor }, cull: 60 });
    group.add(g);
    out.push({ house: h, gate: c.gate, bounds: c.bounds, fx: c.fx, y, cx, cz });
  }
  scene.add(group);
  return { group, list: out };
}

// ---- bridges: the Blender deck, rail, post and pile pieces (tools/blender/kit.py), instanced ----------

export function buildBridges(map, scene, kit) {
  const deckY = 1.0; // the walking surface
  const isB = (i, j) => map.inside(i, j) && map.bridge[map.idx(i, j)];
  const openWater = (i, j) => map.inside(i, j) && map.water[map.idx(i, j)] && !map.bridge[map.idx(i, j)];
  const put = { deck: [], rail: [], post: [], pile: [] };
  const posts = new Set();
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  const at = (list, x, z, yaw, variant = 0) => list.push([new THREE.Matrix4().compose(new THREE.Vector3(x, deckY, z), q.setFromAxisAngle(up, yaw).clone(), one), variant]);
  for (let j = 0; j < map.H; j++)
    for (let i = 0; i < map.W; i++) {
      if (!isB(i, j)) continue;
      const eastWest = isB(i - 1, j) || isB(i + 1, j);
      // planks lie across the way over: a quarter turn on bridges that run east-west
      at(put.deck, i + 0.5, j + 0.5, eastWest ? Math.PI / 2 : 0, (i * 7 + j * 3) % 3);
      for (const [di, dj] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        if (!openWater(i + di, j + dj)) continue;
        const ex = i + 0.5 + di * 0.44, ez = j + 0.5 + dj * 0.44;
        at(put.rail, ex, ez, di === 0 ? 0 : Math.PI / 2);
        // a post at each end of the rail (shared between neighbours), a pile under every other one
        const ends = di === 0 ? [[i, ez], [i + 1, ez]] : [[ex, j], [ex, j + 1]];
        for (const [px, pz] of ends) {
          const key = `${px.toFixed(2)},${pz.toFixed(2)}`;
          if (posts.has(key)) continue;
          posts.add(key);
          at(put.post, px, pz, 0);
          if ((Math.round(px) + Math.round(pz)) % 2 === 0) at(put.pile, px, pz, 0);
        }
      }
    }
  if (!put.deck.length) return null;
  const mat = new THREE.MeshLambertMaterial({ map: kit.atlas, vertexColors: true });
  const group = new THREE.Group();
  for (const [kind, list] of Object.entries(put)) {
    const geos = kit.bridge[kind];
    if (!geos?.length || !list.length) continue;
    geos.forEach((geo, v) => {
      const mine = list.filter(([, variant]) => variant % geos.length === v);
      if (!mine.length) return;
      const im = new THREE.InstancedMesh(geo, mat, mine.length);
      mine.forEach(([mm], k) => im.setMatrixAt(k, mm));
      im.castShadow = im.receiveShadow = true;
      im.computeBoundingSphere();
      group.add(im);
    });
  }
  scene.add(group);
  return group;
}
