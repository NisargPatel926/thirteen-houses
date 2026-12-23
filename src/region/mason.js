// Building with quads. A Mason collects walls, roofs, windows and lamps into one compact mesh per place, and a
// single material draws them all: each face names the Blender texture it wears (stone, shingles, planks...),
// its tint, and whether it lights up after dark.

import * as THREE from "three";
import { buildTextures } from "../world/buildMats.js";
import { ENV, ENV_GLSL, useEnv } from "./env.js";

// layers of the texture array; the last three are not textures
export const M = { stone: 0, flag: 1, roof: 2, wood: 3, hedge: 4, logs: 5, plain: 6, glass: 7, lamp: 8, water: 9 };
let MAT = null;

export function masonMaterial() {
  if (MAT) return MAT;
  const { tex, mean } = buildTextures(), names = ["wall", "top", "roof", "wood", "hedge", "logs"];
  const n = tex.wall.image.width, data = new Uint8Array(n * n * 4 * 6), means = [];
  names.forEach((k, i) => {
    data.set(tex[k].image.getContext("2d").getImageData(0, 0, n, n).data, i * n * n * 4);
    means.push(new THREE.Vector3(mean[k].r, mean[k].g, mean[k].b));
  });
  const arr = new THREE.DataArrayTexture(data, n, n, 6);
  arr.wrapS = arr.wrapT = THREE.RepeatWrapping;
  arr.magFilter = THREE.LinearFilter;
  arr.minFilter = THREE.LinearMipmapLinearFilter;
  arr.generateMipmaps = true;
  arr.anisotropy = 8;
  arr.colorSpace = THREE.SRGBColorSpace;
  arr.needsUpdate = true;
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tCells: { value: arr }, cellMean: { value: means } });
    useEnv(sh);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aTint; attribute vec4 aMat; varying vec3 vTint; varying vec2 vUvw; varying vec3 vWp, vWn; flat varying int vLayer; flat varying float vSeed;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vTint = pow(aTint.rgb, vec3(2.2)); vUvw = uv; vLayer = int(aMat.x + 0.5); vSeed = aMat.y / 255.0;
        #ifdef USE_INSTANCING
          mat4 im = modelMatrix * instanceMatrix;
        #else
          mat4 im = modelMatrix;
        #endif
        vWp = (im * vec4(position, 1.0)).xyz; vWn = normalize(mat3(im) * normal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vTint; varying vec2 vUvw; varying vec3 vWp, vWn; flat varying int vLayer; flat varying float vSeed;
        uniform highp sampler2DArray tCells; uniform vec3 cellMean[6];
        ${ENV_GLSL}`)
      .replace("#include <map_fragment>", `
        vec3 col = vTint;
        vec2 gx = dFdx(vUvw), gy = dFdy(vUvw);
        float grain = texture2D(tNoise, vWp.xz / 9.0 + vWp.y / 7.0).b;
        if (vLayer < 6) col *= textureGrad(tCells, vec3(vUvw, float(vLayer)), gx, gy).rgb / cellMean[vLayer];
        else if (vLayer == 6) col *= 0.88 + 0.24 * grain;
        else if (vLayer == 7) {
          // a window: by day it holds a little sky, after dark someone may be home
          float on = step(vSeed, lit) * night;
          float bars = 1.0;
          col = mix(vec3(0.05, 0.09, 0.14), vec3(0.2, 0.3, 0.4), smoothstep(0.2, 0.8, grain)) * (1.0 - night * 0.6);
          vec3 glow = mix(vec3(1.0, 0.5, 0.16), vec3(1.0, 0.72, 0.36), fract(vSeed * 17.0));
          totalEmissiveRadiance += glow * on * (1.5 + 0.5 * fract(vSeed * 31.0));
        } else if (vLayer == 8) { totalEmissiveRadiance += vTint * (0.12 + night * 3.0); }
        else { col *= 0.7 + 0.5 * texture2D(tNoise, vWp.xz / 5.0 + time * 0.05).g; }
        if (vLayer != 7 && vLayer != 8) {
          float up = smoothstep(0.35, 0.8, vWn.y * (gl_FrontFacing ? 1.0 : -1.0));
          col = mix(col, vec3(0.86, 0.89, 0.97), up * smoothstep(0.1, 0.6, snow * 1.2 - grain * 0.4));
          col *= mix(1.0, 0.7, wet * 0.8);
        }
        diffuseColor.rgb = col * cloudShade(vWp.xz);
        if (vLayer != 7 && vLayer != 8) totalEmissiveRadiance += col * glowAt(vWp.xz + vWn.xz) * (vWn.y > 0.3 ? 0.2 : 0.75);`)
      .replace("vec3 totalEmissiveRadiance = emissive;", "")
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( diffuse, opacity );\nvec3 totalEmissiveRadiance = emissive;");
  };
  mat.customProgramCacheKey = () => "region-mason";
  return (MAT = mat);
}

const RGB = new Map();
const rgb = (hex) => {
  let c = RGB.get(hex);
  if (!c) { const v = parseInt(hex.slice(1), 16); RGB.set(hex, (c = [v >> 16, (v >> 8) & 255, v & 255])); }
  return c;
};
/** A colour nudged lighter (k > 1) or darker. */
export const shade = (hex, k) => "#" + rgb(hex).map((v) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, "0")).join("");

export class Mason {
  constructor() {
    this.pos = []; this.nor = []; this.uv = []; this.tint = []; this.mat = []; this.idx = [];
    this.frame(0, 0, 0, 0);
    this.lamps = []; this.smoke = []; this.fires = [];
  }
  /** Work in a frame of its own: origin and turn (0 faces +z). */
  frame(x, y, z, yaw = 0) { this.o = [x, y, z]; this.c = Math.cos(yaw); this.s = Math.sin(yaw); this.yaw = yaw; return this; }
  at(x, y, z) { return [this.o[0] + x * this.c + z * this.s, this.o[1] + y, this.o[2] - x * this.s + z * this.c]; }

  /** Four corners, anticlockwise seen from outside; uv in world units (one texture patch is 2 units). */
  quad(a, b, c, d, m, hex, { uv, seed = 0 } = {}) {
    if (this.mute) return this;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (Math.abs(nx) + Math.abs(ny) + Math.abs(nz) < 1e-9) { const wx = c[0] - b[0], wy = c[1] - b[1], wz = c[2] - b[2]; nx = uy * wz - uz * wy; ny = uz * wx - ux * wz; nz = ux * wy - uy * wx; }
    const L = Math.hypot(nx, ny, nz) || 1;
    nx /= L; ny /= L; nz /= L;
    const n = [nx * this.c + nz * this.s, ny, -nx * this.s + nz * this.c];
    const U = Math.hypot(ux, uy, uz) / 2, V = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) / 2;
    const t = uv ?? [[0, 0], [U, 0], [U, V], [0, V]], k = this.pos.length / 3, col = rgb(hex);
    [a, b, c, d].forEach((p, i) => { this.pos.push(...this.at(...p)); this.nor.push(...n); this.uv.push(t[i][0], t[i][1]); this.tint.push(...col, 255); this.mat.push(m, seed, 0, 0); });
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    return this;
  }
  tri(a, b, c, m, hex) { return this.quad(a, b, c, c, m, hex, { uv: [[a[0] / 2, a[1] / 2], [b[0] / 2 + b[2] / 2, b[1] / 2], [c[0] / 2, c[1] / 2], [c[0] / 2, c[1] / 2]] }); }
  /** Bare vertices with smooth normals, for round things: rows of [x, y, z, nx, ny, nz]. */
  sheet(rows, m, hex, { su = 0.5, sv = 0.5, seed = 0 } = {}) {
    if (this.mute) return this;
    const base = this.pos.length / 3, w = rows[0].length, col = rgb(hex);
    rows.forEach((r, j) => r.forEach(([x, y, z, nx, ny, nz], i) => {
      this.pos.push(...this.at(x, y, z)); this.nor.push(nx * this.c + nz * this.s, ny, -nx * this.s + nz * this.c);
      this.uv.push(i * su, j * sv); this.tint.push(...col, 255); this.mat.push(m, seed, 0, 0);
    }));
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < w; i++) { const k = base + j * w + i; this.idx.push(k, k + 1, k + w + 1, k, k + w + 1, k + w); }
    return this;
  }
  /** A box on y, centred on (x, z). `top` and `side` may differ. */
  box(x, y, z, w, h, d, m, hex, { top, topHex, under = false } = {}) {
    const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, t = y + h;
    this.quad([a, y, e], [b, y, e], [b, t, e], [a, t, e], m, hex); this.quad([b, y, c], [a, y, c], [a, t, c], [b, t, c], m, hex);
    this.quad([b, y, e], [b, y, c], [b, t, c], [b, t, e], m, hex); this.quad([a, y, c], [a, y, e], [a, t, e], [a, t, c], m, hex);
    this.quad([a, t, e], [b, t, e], [b, t, c], [a, t, c], top ?? m, topHex ?? hex);
    if (under) this.quad([a, y, c], [b, y, c], [b, y, e], [a, y, e], m, hex);
    return this;
  }
  /** A round wall from radius r0 to r1. */
  drum(x, y, z, r0, r1, h, m, hex, { seg = 14, cap, capHex, squash = 1 } = {}) {
    const rows = [[], []], sl = (r0 - r1) / h;
    for (let i = 0; i <= seg; i++) {
      const a = (-i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), l = Math.hypot(1, sl);
      rows[0].push([x + c * r0, y, z + s * r0 * squash, c / l, sl / l, s / l]); rows[1].push([x + c * r1, y + h, z + s * r1 * squash, c / l, sl / l, s / l]);
    }
    this.sheet(rows, m, hex, { su: Math.max(1, Math.round(Math.PI * Math.max(r0, r1))) / seg, sv: h / 2 });
    if (cap !== undefined) this.disc(x, y + h, z, r1, cap, capHex ?? hex, seg, squash);
    return this;
  }
  disc(x, y, z, r, m, hex, seg = 14, squash = 1) {
    for (let i = 0; i < seg; i += 2) {
      const p = (k) => { const a = (-k / seg) * Math.PI * 2; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r * squash]; }, u = (q) => [q[0] / 2, q[2] / 2];
      const o = [x, y, z], a = p(i), b = p(i + 1), c = p(Math.min(seg, i + 2));
      this.quad(o, a, b, c, m, hex, { uv: [u(o), u(a), u(b), u(c)] });
    }
    return this;
  }
  cone(x, y, z, r, h, hex, seg = 14, m = M.roof) { return this.drum(x, y, z, r, 0.03, h, m, hex, { seg }); }
  dome(x, y, z, r, h, m, hex, { seg = 16, rings = 5, top = 0.98 } = {}) {
    const rows = [];
    for (let j = 0; j <= rings; j++) {
      const b = (j / rings) * (Math.PI / 2) * top, row = [];
      for (let i = 0; i <= seg; i++) { const a = (-i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); row.push([x + c * r * Math.cos(b), y + h * Math.sin(b), z + s * r * Math.cos(b), c * Math.cos(b), Math.sin(b), s * Math.cos(b)]); }
      rows.push(row);
    }
    return this.sheet(rows, m, hex, { su: Math.max(1, Math.round(Math.PI * r)) / seg, sv: (h * 0.8) / rings });
  }
  /** A pitched roof over a w x d plan with its ridge along x (or z), eaves out by `over`; gables take the wall. */
  gable(x, y, z, w, d, h, hex, wall, { axis = "x", over = 0.5, m = M.roof, wallM = M.plain, thick = 0.22 } = {}) {
    const L = (axis === "x" ? w : d) / 2, D = (axis === "x" ? d : w) / 2;
    const p = (a, b, c) => (axis === "x" ? [x + a, y + b, z + c] : [x + c, y + b, z - a]);
    const e = over * (h / D), l = L + over * 0.8, q = D + over, t = thick;
    const dark = shade(hex, 0.62);
    // two slopes, each with an edge you can see the thickness of
    this.quad(p(-l, -e + t, q), p(l, -e + t, q), p(l, h + t, 0), p(-l, h + t, 0), m, hex);
    this.quad(p(l, -e + t, -q), p(-l, -e + t, -q), p(-l, h + t, 0), p(l, h + t, 0), m, hex);
    this.quad(p(-l, -e, q), p(l, -e, q), p(l, -e + t, q), p(-l, -e + t, q), M.wood, dark);
    this.quad(p(l, -e, -q), p(-l, -e, -q), p(-l, -e + t, -q), p(l, -e + t, -q), M.wood, dark);
    for (const s of [1, -1]) {
      const g = [[s * l, -e, s * q], [s * l, -e, -s * q]];
      this.quad(p(s * l, -e, s * q), p(s * l, h, 0), p(s * l, h + t, 0), p(s * l, -e + t, s * q), M.wood, dark);
      this.quad(p(s * l, h, 0), p(s * l, -e, -s * q), p(s * l, -e + t, -s * q), p(s * l, h + t, 0), M.wood, dark);
      this.tri(p(s * L, 0, s * D), p(s * L, 0, -s * D), p(s * L, h, 0), wallM, wall);
    }
    // the ridge
    this.quad(p(-l, h + t - 0.08, 0.16), p(l, h + t - 0.08, 0.16), p(l, h + t + 0.1, 0), p(-l, h + t + 0.1, 0), M.roof, shade(hex, 0.8));
    this.quad(p(l, h + t - 0.08, -0.16), p(-l, h + t - 0.08, -0.16), p(-l, h + t + 0.1, 0), p(l, h + t + 0.1, 0), M.roof, shade(hex, 0.8));
    return this;
  }
  /** Four slopes meeting in a ridge (or a point, on a square plan). */
  hip(x, y, z, w, d, h, hex, { over = 0.5, m = M.roof } = {}) {
    const a = w / 2 + over, b = d / 2 + over, r = Math.max(0, w - d) / 2, s = Math.max(0, d - w) / 2, e = y - over * 0.5, t = y + h, dark = shade(hex, 0.62);
    this.quad([x - a, e, z + b], [x + a, e, z + b], [x + r, t, z + s], [x - r, t, z + s], m, hex);
    this.quad([x + a, e, z - b], [x - a, e, z - b], [x - r, t, z - s], [x + r, t, z - s], m, hex);
    this.quad([x + a, e, z + b], [x + a, e, z - b], [x + r, t, z - s], [x + r, t, z + s], m, hex);
    this.quad([x - a, e, z - b], [x - a, e, z + b], [x - r, t, z + s], [x - r, t, z - s], m, hex);
    this.quad([x - a, e, z - b], [x + a, e, z - b], [x + a, e, z + b], [x - a, e, z + b], M.wood, dark);
    return this;
  }
  /** Teeth along the top of a wall, on all four sides of a box. */
  teeth(x, y, z, w, d, m, hex, size = 0.7) {
    const run = (n, f) => { for (let k = 0; k < n; k++) f((k + 0.5) / n - 0.5); };
    const nx = Math.max(2, Math.round(w / (size * 2))), nz = Math.max(2, Math.round(d / (size * 2)));
    for (const s of [1, -1]) {
      run(nx, (t) => this.box(x + t * w, y, z + s * (d / 2 - 0.18), size, size * 0.9, 0.36, m, hex));
      run(nz, (t) => this.box(x + s * (w / 2 - 0.18), y, z + t * d, 0.36, size * 0.9, size, m, hex));
    }
    return this;
  }
  ringTeeth(x, y, z, r, m, hex, size = 0.6) {
    const n = Math.max(6, Math.round((Math.PI * r) / size)), F = [this.o, this.yaw];
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, p = this.at(x + Math.cos(a) * (r - 0.15), y, z + Math.sin(a) * (r - 0.15)); this.frame(...p, F[1] + Math.PI / 2 - a); this.box(0, 0, 0, size, size * 0.9, 0.34, m, hex); this.frame(...F[0], F[1]); }
    return this;
  }
  /** Run f in a frame nested in this one. */
  sub(x, y, z, yaw, f) { const o = this.o, w = this.yaw; this.frame(...this.at(x, y, z), w + yaw); f(this); this.frame(...o, w); return this; }
  /** A lit pane on a wall facing `yaw` (0: +z), its middle at (x, y, z). `fine` takes the frame and shutters. */
  window(x, y, z, yaw, { w = 0.85, h = 1.15, trim = "#efe6d4", shutter, fine = this, seed = Math.floor(Math.random() * 255), box } = {}) {
    const o = this.o, yw = this.yaw, p = this.at(x, y, z);
    this.frame(...p, yw + yaw);
    this.quad([-w / 2, -h / 2, 0.05], [w / 2, -h / 2, 0.05], [w / 2, h / 2, 0.05], [-w / 2, h / 2, 0.05], M.glass, "#ffffff", { seed });
    this.frame(...o, yw);
    const fo = fine.o, fy = fine.yaw;
    fine.frame(...p, yw + yaw);
    fine.box(0, -h / 2 - 0.12, 0.09, w + 0.3, 0.14, 0.22, M.plain, trim); fine.box(0, h / 2, 0.07, w + 0.26, 0.14, 0.16, M.plain, trim);
    for (const s of [1, -1]) fine.quad([s * w / 2 - 0.06, -h / 2, 0.08], [s * w / 2 + 0.06, -h / 2, 0.08], [s * w / 2 + 0.06, h / 2, 0.08], [s * w / 2 - 0.06, h / 2, 0.08], M.plain, trim);
    fine.quad([-0.035, -h / 2, 0.075], [0.035, -h / 2, 0.075], [0.035, h / 2, 0.075], [-0.035, h / 2, 0.075], M.plain, trim);
    fine.quad([-w / 2, -0.035, 0.075], [w / 2, -0.035, 0.075], [w / 2, 0.035, 0.075], [-w / 2, 0.035, 0.075], M.plain, trim);
    if (shutter) for (const s of [1, -1]) fine.box(s * (w / 2 + 0.28), -h / 2, 0.06, 0.38, h, 0.08, M.wood, shutter);
    if (box) { fine.box(0, -h / 2 - 0.34, 0.2, w + 0.2, 0.24, 0.3, M.wood, "#7a5234"); for (let k = 0; k < 4; k++) fine.box((k - 1.5) * 0.24, -h / 2 - 0.12, 0.2, 0.2, 0.18, 0.24, M.plain, k % 2 ? box : "#5a8a3a"); }
    fine.frame(...fo, fy);
    return this;
  }
  door(x, y, z, yaw, { w = 1.05, h = 1.9, hex = "#6a4028", trim = "#d8c8ac", fine = this } = {}) {
    const p = this.at(x, y, z), o = fine.o, yw = fine.yaw, turn = this.yaw + yaw;
    fine.frame(...p, turn);
    fine.quad([-w / 2, 0, 0.06], [w / 2, 0, 0.06], [w / 2, h, 0.06], [-w / 2, h, 0.06], M.wood, hex);
    fine.box(0, h, 0.08, w + 0.44, 0.2, 0.24, M.plain, trim);
    for (const s of [1, -1]) fine.box(s * (w / 2 + 0.11), 0, 0.07, 0.2, h, 0.2, M.plain, trim);
    fine.box(0, -0.25, 0.42, w + 0.7, 0.3, 0.8, M.flag, "#b8aa98");
    fine.frame(...o, yw);
    return this;
  }
  /** Any kit geometry, stood in this frame; its own colours are dropped for one tint. */
  model(geo, x, y, z, yaw, scale, m, hex) {
    if (this.mute) return this;
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, K = g.attributes.normal, c = Math.cos(yaw), s = Math.sin(yaw), base = this.pos.length / 3, col = rgb(hex), sc = typeof scale === "number" ? [scale, scale, scale] : scale;
    for (let k = 0; k < P.count; k++) {
      const a = P.getX(k) * sc[0], b = P.getY(k) * sc[1], d = P.getZ(k) * sc[2], q = this.at(x + a * c + d * s, y + b, z - a * s + d * c);
      const i = K.getX(k), j = K.getY(k), l = K.getZ(k), e = i * c + l * s, f = -i * s + l * c;
      this.pos.push(...q); this.nor.push(e * this.c + f * this.s, j, -e * this.s + f * this.c);
      if (Math.abs(j) > 0.7) this.uv.push(q[0] / 2, q[2] / 2); else this.uv.push((q[0] + q[2]) / 2, q[1] / 2);
      this.tint.push(...col, 255); this.mat.push(m, 0, 0, 0); this.idx.push(base + k);
    }
    return this;
  }
  lamp(x, y, z, reach = 5, hex = "#ffb45a") { this.lamps.push([...this.at(x, y, z), reach, hex]); return this; }
  puff(x, y, z, size = 1, hex = "#d8d4d0") { this.smoke.push([...this.at(x, y, z), size, hex]); return this; }

  get empty() { return !this.idx.length; }
  build({ shadow = true } = {}) {
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3;
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(Int8Array.from(this.nor, (v) => Math.round(v * 127)), 3, true));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute("aTint", new THREE.BufferAttribute(new Uint8Array(this.tint), 4, true));
    g.setAttribute("aMat", new THREE.BufferAttribute(new Uint8Array(this.mat), 4, false));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, masonMaterial());
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    this.pos = this.nor = this.uv = this.tint = this.mat = this.idx = null;
    return mesh;
  }
}
