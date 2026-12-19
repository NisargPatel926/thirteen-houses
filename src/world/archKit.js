// The castle builder's kit, shared by Castra Martis (castle.js) and the twelve strongholds (fortress.js).
//
// Stone: one material per house that textures any shape from its world position (triplanar): Blender's
// coursed ashlar on the sides, its flagstones on the tops, both tinted to the house's stone. So bevelled
// boxes, cylinders and the Blender detail pieces (merlons, corbels, windows, buttresses, pillars, door
// arches) can be scaled and turned freely and their stone courses keep one size.
//
// Parts are collected per material in an ArchKit and merged into a handful of meshes.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { buildMaterial, buildTextures } from "./buildMats.js";

let MODULES = null; // name -> [geometry, ...] from kit.glb
let PROPS_MAT = null;

/** Hand over the kit (world/kit.js) before building castles. */
export function setArchModules(kit) {
  MODULES = kit.castle;
  PROPS_MAT = new THREE.MeshLambertMaterial({ map: kit.atlas, vertexColors: true });
}

export function propsMaterial() {
  return PROPS_MAT;
}

export function module(name, variant = 0) {
  const list = MODULES?.[name];
  if (!list?.length) throw new Error("castle kit: missing " + name);
  return list[variant % list.length];
}

/** Stone tinted to `side` (walls) and `top` (flagstones), textured by world position. */
export function stoneMaterial(side, top) {
  const { tex, mean } = buildTextures();
  const tint = (hex, m) => {
    const c = new THREE.Color(hex);
    return new THREE.Color(c.r / m.r, c.g / m.g, c.b / m.b);
  };
  const uniforms = {
    tWall: { value: tex.wall },
    tTop: { value: tex.top },
    wallTint: { value: tint(side, mean.wall) },
    topTint: { value: tint(top, mean.top) },
  };
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSWp;\nvarying vec3 vSWn;")
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        #ifdef USE_INSTANCING
          mat4 sm = modelMatrix * instanceMatrix;
        #else
          mat4 sm = modelMatrix;
        #endif
        vSWp = (sm * vec4(transformed, 1.0)).xyz;
        vSWn = normalize(mat3(sm) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vSWp;
        varying vec3 vSWn;
        uniform sampler2D tWall, tTop;
        uniform vec3 wallTint, topTint;`,
      )
      .replace(
        "#include <map_fragment>",
        `{
          vec3 n = normalize(vSWn);
          vec3 w = pow(abs(n), vec3(4.0));
          w /= (w.x + w.y + w.z);
          // ashlar: 2 x 2 units a patch, courses level whichever way the face turns
          vec3 sx = texture2D(tWall, vec2(-vSWp.z, vSWp.y) * 0.5).rgb;
          vec3 sz = texture2D(tWall, vec2(vSWp.x, vSWp.y) * 0.5).rgb;
          vec3 side = (sx * w.x + sz * w.z) / max(1e-4, w.x + w.z) * wallTint;
          vec3 topc = texture2D(tTop, vSWp.xz).rgb * topTint;
          float up = smoothstep(0.55, 0.85, n.y);
          diffuseColor.rgb *= mix(side, topc, up);
        }`,
      );
  };
  mat.customProgramCacheKey = () => "stone-triplanar";
  return mat;
}

/** Roof shingles, wood, logs, hedge: the UV-mapped Blender materials (world/buildMats.js). */
export { buildMaterial };

// ---- geometry ------------------------------------------------------------------------------------------

const WHITE = [1, 1, 1];

/** Non-indexed, with exactly position, normal, uv and color, so any parts can be merged. */
export function prep(g, color = WHITE) {
  let n = g.index ? g.toNonIndexed() : g;
  if (!n.attributes.normal) n.computeVertexNormals();
  if (!n.attributes.uv) n.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
  const src = n.attributes.color;
  const c = new Float32Array(n.attributes.position.count * 3);
  if (src) for (let k = 0; k < src.count; k++) c.set([src.getX(k), src.getY(k), src.getZ(k)], k * 3);
  else for (let k = 0; k < c.length; k += 3) c.set(color, k);
  n.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
  for (const a of ["position", "normal", "uv"]) {
    const at = n.attributes[a];
    if (at.normalized || !(at.array instanceof Float32Array)) {
      const f = new Float32Array(at.count * at.itemSize);
      for (let k = 0; k < at.count; k++) for (let i = 0; i < at.itemSize; i++) f[k * at.itemSize + i] = at.getComponent(k, i);
      n.setAttribute(a, new THREE.Float32BufferAttribute(f, at.itemSize));
    }
  }
  for (const k of Object.keys(n.attributes)) if (!["position", "normal", "uv", "color"].includes(k)) n.deleteAttribute(k);
  n.morphAttributes = {};
  return n;
}

/** A box with rounded edges, sitting on y, centred on (x, z); `r` is the edge radius. */
export function bbox(w, h, d, x, y, z, r = 0.07) {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2));
  g.translate(x, y + h / 2, z);
  return g;
}

/** A copy of a kit module turned by `yaw` (it faces +z at yaw 0), scaled, its foot at (x, y, z). */
export function placed(name, x, y, z, yaw = 0, scale = [1, 1, 1], variant = 0) {
  const g = module(name, variant).clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
    new THREE.Vector3(...(typeof scale === "number" ? [scale, scale, scale] : scale)),
  );
  g.applyMatrix4(m);
  return g;
}

/** Parts sorted by material, merged at the end. */
export class ArchKit {
  constructor() {
    this.p = {};
  }
  add(kind, ...gs) {
    for (const g of gs.flat()) (this.p[kind] ??= []).push(prep(g));
    return this;
  }
  /** mats: kind -> material. Returns a Group of one mesh per material. */
  build(mats, { shadows = true } = {}) {
    const group = new THREE.Group();
    for (const [k, list] of Object.entries(this.p)) {
      if (!list.length) continue;
      const mat = mats[k];
      if (!mat) throw new Error("castle kit: no material for " + k);
      const m = new THREE.Mesh(mergeGeometries(list), mat);
      m.castShadow = shadows;
      m.receiveShadow = true;
      m.name = k;
      group.add(m);
    }
    return group;
  }
}

// ---- roofs and shapes with UVs in world units (for the shingle, wood and hedge textures) ------------------------------------------------------------------------------

export function scaleUV(g, su, sv) {
  const uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * su, uv.getY(k) * sv);
  return g;
}

export function cone(r, h, x, y, z, seg = 24) {
  const g = new THREE.CylinderGeometry(0.02, r, h, seg, 1, true);
  scaleUV(g, 2 * Math.PI * r, Math.hypot(r, h));
  return g.translate(x, y + h / 2, z);
}

export function pyramid(hw, hd, h, x, y, z) {
  const g = new THREE.CylinderGeometry(0.02, Math.SQRT2, h, 4, 1, true);
  g.rotateY(Math.PI / 4);
  g.scale(hw, 1, hd);
  scaleUV(g, 4 * (hw + hd), Math.hypot(Math.max(hw, hd), h));
  return g.translate(x, y + h / 2, z);
}

export function dome(r, x, y, z, squash = 1) {
  const g = new THREE.SphereGeometry(r, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2);
  g.scale(1, squash, 1);
  scaleUV(g, Math.PI * r, r * 1.6);
  return g.translate(x, y, z);
}

export function taper(r0, r1, h, x, y, z, seg = 4) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, true);
  if (seg === 4) g.rotateY(Math.PI / 4);
  scaleUV(g, seg * r0 * 1.5, h / 2);
  return g.translate(x, y + h / 2, z);
}

/** Non-indexed geometry from a flat list of triangles [[a,b,c], uvs]. */
export function tris(list) {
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
export function prism(x0, x1, z0, z1, y, rh, axis = "x", over = 0.35) {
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

// ---- recurring pieces -------------------------------------------------------------------------------------

/** Merlons along a wall top from (x0, z0) to (x1, z1), standing on y, facing the outward side `out`
 * (a unit vector in xz); corbels underneath when `corbels`, carrying the parapet out. */
export function parapet(kit, x0, z0, x1, z1, y, out, { corbels = false, step = 1.0, variant = 0 } = {}) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.floor(len / step));
  const dx = (x1 - x0) / len, dz = (z1 - z0) / len;
  const yaw = Math.atan2(out[0], out[1]);
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) * (len / n);
    const x = x0 + dx * t, z = z0 + dz * t;
    kit.add("stone", placed("cMerlon", x, y, z, yaw, 1, variant + k));
    if (corbels) kit.add("stone", placed("cCorbel", x + out[0] * 0.05, y - 0.62, z + out[1] * 0.05, yaw));
  }
}

/** Merlons round a tower top of radius r (with corbels under the ring when `corbels`). */
export function ringParapet(kit, cx, cz, r, y, { corbels = true } = {}) {
  const n = Math.max(8, Math.round((2 * Math.PI * r) / 1.0));
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * Math.PI * 2;
    const ox = Math.cos(a), oz = Math.sin(a);
    const yaw = Math.atan2(ox, oz);
    kit.add("stone", placed("cMerlon", cx + ox * (r - 0.24), y, cz + oz * (r - 0.24), yaw, 1, k));
    if (corbels) kit.add("stone", placed("cCorbel", cx + ox * (r - 0.42), y - 0.95, cz + oz * (r - 0.42), yaw));
  }
}

/** A smooth stone cylinder (tower body), its foot on y. */
export function drum(r, h, x, y, z, seg = 28) {
  return new THREE.CylinderGeometry(r, r, h, seg, 1, true).translate(x, y + h / 2, z);
}

export function disc(r, x, y, z, seg = 28) {
  return new THREE.CircleGeometry(r, seg).rotateX(-Math.PI / 2).translate(x, y, z);
}

/** Windows (or slits) along a face from (x0, z0) to (x1, z1) at height y, spaced about `step`. */
export function windowsAlong(kit, x0, z0, x1, z1, y, out, { step = 2.2, name = "cWindow", skip = null, scale = 1 } = {}) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.floor(len / step);
  if (n < 1) return;
  const yaw = Math.atan2(out[0], out[1]);
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) * (len / n);
    const x = x0 + ((x1 - x0) * t) / len, z = z0 + ((z1 - z0) * t) / len;
    if (skip && skip(x, z)) continue;
    kit.add("stone", placed(name, x, y, z, yaw, scale, k));
  }
}

/** Buttresses along a wall face, every `step`, stretched to height h. */
export function buttresses(kit, x0, z0, x1, z1, y, h, out, step = 4) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.floor(len / step);
  const yaw = Math.atan2(out[0], out[1]);
  for (let k = 1; k < n; k++) {
    const t = k * (len / n);
    kit.add("stone", placed("cButtress", x0 + ((x1 - x0) * t) / len, y, z0 + ((z1 - z0) * t) / len, yaw, [1, h, 1]));
  }
}
