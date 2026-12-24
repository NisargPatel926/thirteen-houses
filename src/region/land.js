// The ground and the water of the region, read from the file the bake wrote (tools/region/bake.mjs).
//
// The ground is drawn as blocks of one shared grid whose corners read their height from a texture, finer near
// the camera and coarser far off, so the whole region is always there down to the horizon. Its material paints
// the thirteen-houses ground (world/terrainMesh.js): four drifting hues to each kind of ground, Blender's
// detail over them, cart tracks and paving on top, and bare rock wherever it is steep.

import * as THREE from "three";
import { W, H, SEA } from "./plan.js";
import { GROUND, DETAIL, ROCK } from "../world/terrainMesh.js";
import { ENV, ENV_GLSL, useEnv } from "./env.js";

const N = W * H;
export const BLOCK = 64;

/** Fetch with progress, unpack, and answer questions about the ground. */
export async function loadLand(url, onProgress = () => {}) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("ground data: " + res.status);
  const buf = await res.arrayBuffer();
  onProgress(0.5);
  const view = new DataView(buf), jl = view.getUint32(12, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))).extras;
  if (meta.W !== W || meta.H !== H) throw new Error("ground data is out of date: run npm run region");
  const packed = new Uint8Array(buf, 28 + jl, meta.packed);
  const all = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
  const plane = (i) => all.subarray(i * N, (i + 1) * N);
  const dec = (hi, lo, f) => {
    const out = new Float32Array(N);
    for (let z = 0; z < H; z++) { let v = 0; for (let x = 0; x < W; x++) { const k = z * W + x, q = (hi[k] << 8) | lo[k]; v = (v + (q & 1 ? ~(q >> 1) : q >> 1)) & 65535; out[k] = f(v); } }
    return out;
  };
  const h = dec(plane(0), plane(1), (v) => v / 100 - 20), wl = dec(plane(2), plane(3), (v) => (v ? v / 100 - 20 : -99));
  const land = {
    h, wl, ground: plane(4), forest: plane(5), flow: plane(6), roadD: plane(7), paveD: plane(8), lava: plane(9), room: plane(10),
    heightAt(x, z) {
      x = Math.min(W - 1.001, Math.max(0, x)); z = Math.min(H - 1.001, Math.max(0, z));
      const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, k = j * W + i;
      return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + W] * (1 - u) + h[k + W + 1] * u) * v;
    },
    /** How far off the nearest built thing is, up to about six tiles. */
    roomAt(x, z) {
      x = Math.min(W - 1.001, Math.max(0, x)); z = Math.min(H - 1.001, Math.max(0, z));
      const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, k = j * W + i, r = this.room;
      return ((r[k] * (1 - u) + r[k + 1] * u) * (1 - v) + (r[k + W] * (1 - u) + r[k + W + 1] * u) * v) / 40;
    },
    slopeAt(x, z) { return Math.hypot(this.heightAt(x + 1, z) - this.heightAt(x - 1, z), this.heightAt(x, z + 1) - this.heightAt(x, z - 1)) / 2; },
    /** The surface you would stand or float on. */
    topAt(x, z) {
      if (x < 0 || z < 0 || x >= W || z >= H) return SEA;
      const k = Math.floor(z) * W + Math.floor(x);
      return Math.max(this.heightAt(x, z), wl[k] > -50 ? wl[k] : SEA);
    },
    idx: (x, z) => Math.min(H - 1, Math.max(0, Math.floor(z))) * W + Math.min(W - 1, Math.max(0, Math.floor(x))),
    type(x, z) { return this.ground[this.idx(x, z)] & 15; },
    biome(x, z) { return this.ground[this.idx(x, z)] >> 4; },
  };
  onProgress(0.7);
  return land;
}

function textures(land) {
  const { h, wl } = land;
  const tex = (data, format, type, filter) => {
    const t = new THREE.DataTexture(data, W, H, format, type);
    t.magFilter = t.minFilter = filter;
    t.needsUpdate = true;
    return t;
  };
  // slopes as half floats, so snowfields shade without steps
  const half = new Uint16Array(N * 2), toHalf = new Uint16Array(4097);
  for (let i = 0; i <= 4096; i++) toHalf[i] = THREE.DataUtils.toHalfFloat(i / 2048 - 1);
  const surf = new Uint8Array(N * 4), tiles = new Uint8Array(N * 4), water = new Uint8Array(N * 4);
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const k = z * W + x, l = h[x ? k - 1 : k], r = h[x < W - 1 ? k + 1 : k], u = h[z ? k - W : k], d = h[z < H - 1 ? k + W : k];
    const dx = l - r, dz = u - d, L = Math.hypot(dx, 2, dz);
    half[k * 2] = toHalf[Math.round((dx / L + 1) * 2048)];
    half[k * 2 + 1] = toHalf[Math.round((dz / L + 1) * 2048)];
    surf[k * 4] = land.roadD[k]; surf[k * 4 + 1] = land.paveD[k]; surf[k * 4 + 2] = land.forest[k]; surf[k * 4 + 3] = land.lava[k] * 255;
    tiles[k * 4] = land.ground[k] & 15; tiles[k * 4 + 1] = land.ground[k] >> 4; tiles[k * 4 + 3] = 255;
    const level = wl[k] > -50 ? wl[k] : SEA, f = land.flow[k], a = ((f - 1) / 254) * Math.PI * 2;
    water[k * 4] = f ? 128 + Math.cos(a) * 127 : 128 + 60; water[k * 4 + 1] = f ? 128 + Math.sin(a) * 127 : 128 + 90;
    water[k * 4 + 2] = f ? 210 : 24;
    water[k * 4 + 3] = Math.max(0, Math.min(255, 128 + (level - h[k]) * 32)); // depth, 4 units either way
  }
  return {
    tHeight: { value: tex(h, THREE.RedFormat, THREE.FloatType, THREE.NearestFilter) },
    tSlope: { value: tex(half, THREE.RGFormat, THREE.HalfFloatType, THREE.LinearFilter) },
    tSurf: { value: tex(surf, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter) },
    tTiles: { value: tex(tiles, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.NearestFilter) },
    tWater: { value: tex(water, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter) },
    mapSize: { value: new THREE.Vector2(W, H) },
  };
}

// the water's colours by depth, shared by the sea, the rivers and the far ground that stands in for them
const WATER_LOOK = /* glsl */ `
  uniform vec3 shallow, deep;
  vec3 waterHue(float depth) { return mix(shallow, deep, smoothstep(0.1, 3.6, depth)); }
`;

export class Ground {
  constructor(land, kit, scene) {
    this.land = land;
    this.maps = textures(land);
    this.colours = { shallow: { value: new THREE.Color("#3f9c96") }, deep: { value: new THREE.Color("#0f4a6c") } };
    this.group = new THREE.Group();
    scene.add(this.group);
    this.mat = this.material(kit.ground);
    this.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    this.depth.onBeforeCompile = (sh) => {
      sh.uniforms.tHeight = this.maps.tHeight;
      sh.vertexShader = this.vertex(sh.vertexShader);
    };
    // four grids over the same block, each half as fine as the last
    this.levels = [1, 2, 4, 8].map((step) => {
      const n = BLOCK / step, base = this.grid(n, step);
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = base.index;
      geo.setAttribute("position", base.attributes.position);
      geo.setAttribute("normal", base.attributes.normal);
      const at = new THREE.InstancedBufferAttribute(new Float32Array(Math.ceil(W / BLOCK) * Math.ceil(H / BLOCK) * 2), 2).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute("aAt", at);
      const mesh = new THREE.Mesh(geo, this.mat);
      mesh.customDepthMaterial = this.depth;
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      return { step, mesh, geo, at };
    });
    // how high and low each block reaches
    this.blocks = [];
    for (let j = 0; j * BLOCK < H; j++) for (let i = 0; i * BLOCK < W; i++) {
      let lo = 1e9, hi = -1e9;
      for (let z = j * BLOCK; z <= Math.min(H - 1, (j + 1) * BLOCK); z += 2) for (let x = i * BLOCK; x <= Math.min(W - 1, (i + 1) * BLOCK); x += 2) { const y = land.h[z * W + x]; lo = Math.min(lo, y); hi = Math.max(hi, y); }
      if (hi < SEA - 7) continue; // open sea: nothing to see of the bed
      this.blocks.push({ x: i * BLOCK, z: j * BLOCK, box: new THREE.Box3(new THREE.Vector3(i * BLOCK, lo - 4, j * BLOCK), new THREE.Vector3((i + 1) * BLOCK, hi + 4, (j + 1) * BLOCK)) });
    }
    this.frustum = new THREE.Frustum();
    this.m = new THREE.Matrix4();
  }

  /** An n x n grid of corners in tiles, with a skirt hung round it to hide the joins between levels. */
  grid(n, step) {
    const pos = [], idx = [], row = n + 1;
    for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) pos.push(a * step, 0, b * step);
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const k = b * row + a;
      if ((a + b) & 1) idx.push(k, k + row, k + 1, k + 1, k + row, k + row + 1); else idx.push(k, k + row, k + row + 1, k, k + row + 1, k + 1);
    }
    const ring = [];
    for (let a = 0; a < n; a++) ring.push(a);
    for (let b = 0; b < n; b++) ring.push(b * row + n);
    for (let a = n; a > 0; a--) ring.push(n * row + a);
    for (let b = n; b > 0; b--) ring.push(b * row);
    const base = pos.length / 3;
    for (const k of ring) pos.push(pos[k * 3], step * 1.6 + 0.6, pos[k * 3 + 2]);
    ring.forEach((k, i) => { const q = (i + 1) % ring.length; idx.push(k, ring[q], base + i, ring[q], base + q, base + i); });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx);
    return g;
  }

  vertex(src) {
    return src.replace("#include <common>", `#include <common>
        attribute vec2 aAt;
        uniform highp sampler2D tHeight;
        varying vec3 vWp;`)
      .replace("#include <begin_vertex>", `
        vec2 g = position.xz + aAt;
        ivec2 last = textureSize(tHeight, 0) - 1;
        vec3 transformed = vec3(g.x, texelFetch(tHeight, min(ivec2(g + 0.5), last), 0).r - position.y, g.y);
        vWp = transformed;`);
  }

  material(ground) {
    const mat = new THREE.MeshLambertMaterial();
    const col = (h) => new THREE.Color(h), g = [[], [], [], []], detail = [], r0 = [], r1 = [];
    // the valley's own hues, a shade greener: this is a wetter country
    const lush = { 0: ["#8cb03a", "#74a83a", "#b2bc4c", "#569a38"], 1: ["#a4b048", "#8caa42", "#bcb850", "#6c9a3a"], 2: ["#98a64a", "#84a044", "#b0ac54", "#669238"], 6: ["#c4bcb4", "#b4b0ae", "#d0c8bc", "#a4a2a6"], 7: ["#d0b078", "#c4a26a", "#dcc08a", "#b0905c"], 8: ["#4f8a38", "#3c7a34", "#6c9438", "#286428"] };
    for (let t = 0; t < 16; t++) {
      (lush[t] ?? GROUND[t]).forEach((c, i) => g[i].push(col(c)));
      detail.push(DETAIL[t] ?? 0.6);
    }
    for (let b = 0; b < 6; b++) { r0.push(col(ROCK[b][0])); r1.push(col(ROCK[b][1])); }
    const uniforms = { ...this.maps, ...this.colours, tGround: { value: ground }, meanK: { value: ground.userData.mean }, g0: { value: g[0] }, g1: { value: g[1] }, g2: { value: g[2] }, g3: { value: g[3] }, detailK: { value: detail }, r0: { value: r0 }, r1: { value: r1 } };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      useEnv(sh);
      sh.vertexShader = this.vertex(sh.vertexShader);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>
        varying vec3 vWp;
        uniform sampler2D tTiles, tSurf, tWater, tSlope;
        uniform highp sampler2DArray tGround;
        uniform vec2 mapSize;
        uniform vec3 g0[16], g1[16], g2[16], g3[16], r0[6], r1[6], meanK[16];
        uniform float detailK[16];
        vec2 gdx, gdy; vec4 mixer; vec3 wn;
        ${ENV_GLSL} ${WATER_LOOK}
        vec4 tileAt(vec2 t) { return texture2D(tTiles, (clamp(t, vec2(0.0), mapSize - 1.0) + 0.5) / mapSize); }
        vec3 detailOf(int t, vec2 p) {
          vec2 u = p * 0.4;
          vec3 a = textureGrad(tGround, vec3(u, float(t)), gdx, gdy).rgb;
          vec3 b = textureGrad(tGround, vec3(vec2(u.y, -u.x) * 0.83 + vec2(0.37, 0.61), float(t)), vec2(gdx.y, -gdx.x), vec2(gdy.y, -gdy.x)).rgb;
          return ((t == 15 || t == 6 || t == 14 || t == 3) ? a : mix(a, b, smoothstep(0.38, 0.62, mixer.z))) / meanK[t];
        }
        // broad slabs, the beds of rock running through them on a slant, and grit
        vec3 rockAt(vec2 u) {
          vec2 w = u + (texture2D(tNoise, u / 410.0).ba - 0.5) * 60.0; // bent first, so that nothing is seen to repeat
          return vec3(texture2D(tNoise, w / vec2(290.0, 460.0)).r * 0.6 + texture2D(tNoise, w / vec2(97.0, 170.0) + 0.3).g * 0.4, texture2D(tNoise, vec2(w.x / 520.0, (w.y + w.x * 0.22) / 150.0)).b, texture2D(tNoise, u / vec2(43.0, 61.0)).a);
        }
        vec3 paint(int t, vec2 p) {
          vec3 base = mix(g0[t], g1[t], smoothstep(0.32, 0.68, mixer.x));
          base = mix(base, g2[t], smoothstep(0.5, 0.8, mixer.y) * 0.75);
          base = mix(base, g3[t], smoothstep(0.5, 0.8, mixer.z) * 0.6);
          return base * mix(vec3(1.0), detailOf(t, p), detailK[t]) * (0.9 + 0.2 * mixer.w);
        }`)
        .replace("#include <map_fragment>", `
        vec2 p = vWp.xz, uvw = (p + 0.5) / mapSize;
        gdx = dFdx(p * 0.4); gdy = dFdy(p * 0.4);
        mixer = vec4(texture2D(tNoise, p / 212.0).r * 0.7 + texture2D(tNoise, p / 905.0 + 0.4).g * 0.3, texture2D(tNoise, p / 74.0).g, texture2D(tNoise, p / 23.0).b, texture2D(tNoise, p / 7.3).a);
        vec2 sl = texture2D(tSlope, uvw).rg;
        wn = vec3(sl.x, sqrt(max(0.0, 1.0 - dot(sl, sl))), sl.y);
        vec4 sf = texture2D(tSurf, uvw);

        vec2 q = p + (vec2(mixer.z, texture2D(tNoise, p / 19.0 + 0.5).r) - 0.5) * 3.2;
        vec4 own = tileAt(floor(p + 0.5));
        vec2 b0 = floor(q), f = fract(q);
        vec3 col = vec3(0.0); float wsum = 0.0; int biome = int(own.g * 255.0 + 0.5);
        int seen = -1; vec3 seenCol = vec3(0.0);
        for (int k = 0; k < 4; k++) {
          vec2 o = vec2(float(k & 1), float(k >> 1));
          int tk = int(tileAt(b0 + o).r * 255.0 + 0.5);
          float w = (o.x > 0.5 ? f.x : 1.0 - f.x) * (o.y > 0.5 ? f.y : 1.0 - f.y);
          w = w * w + 1e-4;
          if (tk != seen) { seen = tk; seenCol = paint(tk, p); }
          col += seenCol * w; wsum += w;
        }
        col /= wsum;
        // the forest floor lies in its own shade
        float off = length(vWp - cameraPosition), afar = smoothstep(700.0, 2600.0, off);
        col *= mix(vec3(1.0), vec3(0.66, 0.74, 0.62), sf.b * (0.7 + 0.3 * mixer.w) * (1.0 - afar));
        if (biome == 0 || biome == 5) col = mix(col, canopy(p), smoothstep(0.1, 0.5, sf.b) * afar * 0.9);

        // cart tracks: two worn ruts and a grassy crown
        float rd = sf.r * 6.375 + (mixer.z - 0.5) * 0.7 + (mixer.w - 0.5) * 0.3;
        if (rd < 2.0) {
          bool cold = biome == 1 || biome == 2;
          vec3 rc = cold ? mix(vec3(0.6, 0.5, 0.62), vec3(0.72, 0.64, 0.76), mixer.w) : biome == 3 ? mix(vec3(0.3, 0.16, 0.14), vec3(0.42, 0.24, 0.2), mixer.w) : paint(7, p);
          float rut = smoothstep(0.3, 0.55, rd) * (1.0 - smoothstep(0.75, 1.0, rd)), crown = 1.0 - smoothstep(0.2, 0.42, rd);
          float track = 1.0 - smoothstep(1.35, 1.9, rd);
          rc *= mix(1.06, 0.76, rut);
          col = mix(col, rc, track * (1.0 - crown * 0.4 * smoothstep(0.35, 0.6, mixer.z)) * 0.94);
        }
        // paving, with a kerb along its edge
        float pv = sf.g * 5.1 - 2.0;
        if (pv > -0.4) {
          float on = smoothstep(-0.12, 0.06, pv);
          vec3 stone = paint(6, p) * vec3(0.8, 0.82, 0.88) * mix(vec3(1.0), vec3(0.86, 0.9, 1.05), biome == 2 ? 1.0 : 0.0);
          stone *= mix(0.72, 1.0, smoothstep(0.0, 0.5, pv)) + smoothstep(0.24, 0.3, pv) * (1.0 - smoothstep(0.42, 0.5, pv)) * 0.35;
          col = mix(col, stone, on);
        }

        vec2 fa = vWp.xy * 0.34, fb = vWp.zy * 0.34, fax = dFdx(fa), fay = dFdy(fa), fbx = dFdx(fb), fby = dFdy(fb);
        // steep ground is bare rock, in leaning slabs with ledges running through them
        float bare = smoothstep(0.14, 0.32, 1.0 - wn.y + (mixer.w - 0.5) * 0.12 - max(0.0, pv > -0.4 ? 1.0 : 0.0));
        if (bare > 0.0) {
          // painted from the side, once for each way a face can look, and blended where they meet
          float side = smoothstep(0.3, 0.7, abs(wn.x) / (abs(wn.x) + abs(wn.z) + 1e-4));
          vec3 ra = rockAt(vWp.xy + vWp.z * vec2(0.31, 0.0)), rb = rockAt(vWp.zy + vWp.x * vec2(0.31, 0.0) + 57.0), rk = mix(ra, rb, side);
          float slab = rk.x, ledge = rk.y, grain = rk.z;
          wn = normalize(wn + (vec3(texture2D(tNoise, vWp.zy / 31.0 + 0.2).g, slab, texture2D(tNoise, vWp.xy / 31.0).b) - 0.5) * vec3(0.9, 0.5, 0.9) * bare);
          // cream where a face looks to the west, violet where it turns away
          float west = smoothstep(-0.25, 0.7, dot(normalize(wn.xz + 1e-4), vec2(-0.86, 0.51)) + (slab - 0.5) * 0.5);
          bool odd = biome >= 3;
          vec3 lo = odd ? r0[biome] : mix(vec3(0.115, 0.092, 0.185), vec3(0.34, 0.26, 0.21), west), hi = odd ? r1[biome] : mix(vec3(0.24, 0.19, 0.31), vec3(0.64, 0.54, 0.43), west);
          vec3 rc = mix(lo, hi, clamp(slab * 1.1 - 0.1 + (ledge - 0.5) * 0.55 + (grain - 0.5) * 0.3, 0.0, 1.0));
          rc *= 0.86 + 0.28 * smoothstep(0.4, 0.62, ledge);
          vec3 stone = mix(textureGrad(tGround, vec3(fa, 4.0), fax, fay).rgb * textureGrad(tGround, vec3(fa * 0.21 + 0.4, 4.0), fax * 0.21, fay * 0.21).rgb, textureGrad(tGround, vec3(fb, 4.0), fbx, fby).rgb * textureGrad(tGround, vec3(fb * 0.21 + 0.4, 4.0), fbx * 0.21, fby * 0.21).rgb, side);
          rc *= mix(vec3(1.0), stone / (meanK[4] * meanK[4]), mix(0.7, 0.0, smoothstep(50.0, 260.0, off)));
          // the heights go violet and grey, and snow keeps to every ledge that will hold it
          rc = mix(rc, rc * vec3(0.9, 0.95, 1.18), smoothstep(90.0, 260.0, vWp.y));
          float hold = smoothstep(100.0, 215.0, vWp.y + (mixer.y - 0.5) * 80.0) * smoothstep(0.34, 0.5, wn.y + (ledge - 0.5) * 0.55 + (grain - 0.5) * 0.2 + smoothstep(160.0, 340.0, vWp.y) * 0.22);
          rc = mix(rc, mix(vec3(0.5, 0.64, 0.92), vec3(0.93, 0.94, 0.97), west), hold);
          col = mix(col, rc, bare);
        }

        // weather: snow settling on whatever faces up, rain darkening everything
        float settle = smoothstep(0.05, 0.75, snow * 1.25 - mixer.z * 0.45 - (1.0 - wn.y) * 1.1);
        col = mix(col, vec3(0.86, 0.89, 0.97) * (0.92 + 0.12 * mixer.w), settle * 0.94);
        col *= mix(1.0, 0.68, wet * (0.55 + 0.45 * smoothstep(0.35, 0.65, mixer.y)));

        // damp at the water's edge, and water itself wherever the ground lies under it
        float under = (texture2D(tWater, uvw).a * 255.0 - 128.0) / 32.0;
        if (sf.a > 0.4) col = mix(col, vec3(0.03, 0.015, 0.02), 0.8);
        else {
          col *= mix(1.0, 0.7, smoothstep(-0.35, 0.02, under));
          col = mix(col, waterHue(under) * (0.85 + 0.3 * mixer.z), smoothstep(0.02, 0.5, under));
        }
        diffuseColor.rgb = col * cloudShade(p);
        totalEmissiveRadiance += col * glowAt(p);`)
        .replace("#include <normal_fragment_begin>", "vec3 normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);\nvec3 nonPerturbedNormal = normal;");
    };
    mat.customProgramCacheKey = () => "region-ground";
    return mat;
  }

  /** Hand each block to the level of detail its distance calls for. Blocks behind the camera only cast shadows. */
  update(camera, detail = 1) {
    this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.m);
    const n = [0, 0, 0, 0], c = camera.position;
    for (const b of this.blocks) {
      const d = b.box.distanceToPoint(c);
      if (d > 260 && !this.frustum.intersectsBox(b.box) && b.box.max.y < 60) continue;
      const l = d < 170 * detail ? 0 : d < 420 * detail ? 1 : d < 1250 * detail ? 2 : 3;
      const a = this.levels[l].at.array;
      a[n[l] * 2] = b.x; a[n[l]++ * 2 + 1] = b.z;
    }
    this.levels.forEach((L, i) => { L.geo.instanceCount = n[i]; L.mesh.visible = n[i] > 0; L.at.needsUpdate = true; });
  }
}

/** The sea, the rivers, the lakes and one lake of fire. */
export function buildWater(land, ground, scene) {
  const { h, wl, lava } = land;
  const uniforms = { ...ground.maps, ...ground.colours, night2: ENV.night };
  const make = (sea) => {
    const mat = new THREE.MeshLambertMaterial({ transparent: true, polygonOffset: !sea, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms, { sunDir: ENV.sunDir });
      useEnv(sh);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWp = (modelMatrix * vec4(position, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>
        varying vec3 vWp;
        uniform sampler2D tWater, tSurf;
        uniform vec2 mapSize;
        uniform vec3 sunDir;
        ${ENV_GLSL} ${WATER_LOOK}
        float nz(vec2 p, float s) { return texture2D(tNoise, p / s).g; }
        float waves(vec2 p) { return nz(p + vec2(time * 0.5, 0.0), 21.0) * 0.5 + nz(p - vec2(0.0, time * 0.6), 9.0) * 0.32 + nz(p.yx + time * 0.4, 4.0) * 0.18; }
        float streaks(vec2 p, vec2 dir) {
          vec2 s = vec2(dot(p, dir), dot(p, vec2(-dir.y, dir.x)));
          return texture2D(tNoise, s * vec2(0.035, 0.2)).r * 0.6 + texture2D(tNoise, s * vec2(0.09, 0.5) + 0.3).b * 0.4;
        }`)
        .replace("#include <map_fragment>", `
        vec2 p = vWp.xz, uvw = (p + 0.5) / mapSize;
        bool out_ = uvw.x < 0.002 || uvw.y < 0.002 || uvw.x > 0.998 || uvw.y > 0.998;
        vec4 wd = texture2D(tWater, clamp(uvw, 0.0, 1.0));
        float depth = out_ ? 4.0 : (wd.a * 255.0 - 128.0) / 32.0;
        ${sea ? "if (depth < -0.03) discard;" : ""}
        // the bed falls away for good out at sea: keep darkening past what the texture can hold
        float far = smoothstep(3.0, 4.0, depth);
        vec2 dir = normalize(wd.rg * 2.0 - 1.0 + 1e-4);
        float speed = ${sea ? "0.12" : "wd.b"}, fallK = ${sea ? "0.0" : "clamp(length(vec2(dFdx(vWp.y), dFdy(vWp.y))) / max(1e-4, length(vec2(length(dFdx(p)), length(dFdy(p))))) * 1.5, 0.0, 1.0)"};
        vec2 v = dir * speed * (2.4 + fallK * 5.0);
        float ta = fract(time / 3.0), wb = abs(1.0 - 2.0 * ta);
        vec2 pa = p - v * ta * 3.0, pb = p - v * fract(time / 3.0 + 0.5) * 3.0 + vec2(3.7, 1.9);
        float st = mix(streaks(pa, dir), streaks(pb, dir), wb);
        vec3 wc; float alpha;
        if (${sea ? "false" : "texture2D(tSurf, uvw).a > 0.4"}) {
          float crust = nz(pa, 30.0), vein = 1.0 - abs(2.0 * nz(pa + time * 0.3, 14.0) - 1.0);
          vec3 hot = mix(vec3(0.5, 0.03, 0.0), vec3(1.0, 0.16, 0.0), smoothstep(0.3, 0.7, crust));
          hot = mix(hot, vec3(1.0, 0.6, 0.12), smoothstep(0.86, 0.98, vein) * 0.8) * mix(0.14, 1.0, smoothstep(0.24, 0.42, crust));
          wc = vec3(0.0); totalEmissiveRadiance += hot * 1.6; alpha = 1.0;
        } else {
          float soft = clamp(1.0 - length(fwidth(p)) * 0.35, 0.0, 1.0); // ripples blur away with distance
          wc = waterHue(depth);
          vec2 pr = mat2(0.8, 0.6, -0.6, 0.8) * p + (texture2D(tNoise, p / 1300.0).rg - 0.5) * 420.0;
          wc = mix(wc, shallow * 0.72, far * (0.55 * smoothstep(0.46, -0.05, uvw.x) + 0.3 * smoothstep(0.5, 0.85, texture2D(tNoise, pr / 2100.0).g))); // the western sea is turquoise
          wc = mix(wc, wc * vec3(0.7, 0.8, 0.94), far * smoothstep(0.4, 0.75, texture2D(tNoise, pr / 1500.0 + 0.3).r) * 0.6);
          float e = 0.35, h0 = waves(pa), hx = waves(pa + vec2(e, 0.0)), hz = waves(pa + vec2(0.0, e));
          vec3 n = normalize(vec3(-(hx - h0) / e * 1.6 * soft, 1.0, -(hz - h0) / e * 1.6 * soft));
          vec3 toEye = normalize(cameraPosition - vWp);
          float facing = max(0.0, dot(reflect(-toEye, n), sunDir));
          wc *= 0.82 + 0.36 * h0;
          wc *= 0.9 + 0.2 * st;
          // the sky lies on the water where it is seen edge on
          wc = mix(wc, fogColor * 0.9, pow(1.0 - max(0.0, dot(toEye, n)), 4.0) * 0.65);
          float lap = depth * 1.3 + (nz(p + time * 1.2, 11.0) - 0.5) * 0.35 + sin(time * 0.7 + nz(p, 60.0) * 9.0) * 0.07;
          float foam = (1.0 - smoothstep(0.05, 0.3, lap)) * 0.75;
          foam = max(foam, smoothstep(0.5, 0.62, lap) * (1.0 - smoothstep(0.62, 0.85, lap)) * 0.22 * soft);
          float white = max(foam, max(smoothstep(0.62, 0.74, st) * speed * 0.6, smoothstep(0.35, 0.6, st) * smoothstep(0.12, 0.5, fallK)));
          ${sea ? "white = max(white, smoothstep(0.62, 0.74, nz(p + drift * 0.5, 33.0) * 0.5 + texture2D(tNoise, (p + drift * 0.4) / vec2(26.0, 9.0)).b * 0.5) * smoothstep(1.2, 2.4, wind) * 0.5 * soft);" : ""}
          white = max(white, wet * soft * smoothstep(0.8, 0.86, texture2D(tNoise, p / 2.3 + floor(time * 9.0) * 0.37).a) * 0.3);
          wc = mix(wc, vec3(0.86, 0.96, 0.97), clamp(white, 0.0, 1.0));
          totalEmissiveRadiance += directionalLights[0].color * pow(facing, 90.0) * 0.5 * (1.0 - cloud * 0.8);
          alpha = mix(mix(0.66, 0.97, smoothstep(0.0, 1.1, depth)), 1.0, smoothstep(2.4, 3.6, depth)) + white * 0.3;
          wc *= mix(1.0, cloudShade(p), 0.8);
        }
        diffuseColor = vec4(wc, min(1.0, alpha));`)
        .replace("vec3 totalEmissiveRadiance = emissive;", "")
        .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( diffuse, opacity );\nvec3 totalEmissiveRadiance = emissive;");
    };
    mat.customProgramCacheKey = () => "region-water" + sea;
    return mat;
  };
  const group = new THREE.Group();
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000, 24, 24).rotateX(-Math.PI / 2), make(true));
  sheet.position.set(W / 2, SEA, H / 2);
  sheet.renderOrder = 1;
  sheet.receiveShadow = true;
  group.add(sheet);
  // rivers and lakes: a skin over just the tiles that hold water
  const river = make(false), CELL = 128;
  for (let cj = 0; cj * CELL < H; cj++) for (let ci = 0; ci * CELL < W; ci++) {
    const at = new Map(), pos = [], idx = [];
    const vert = (x, z) => { const k = z * W + x; let v = at.get(k); if (v === undefined) { at.set(k, (v = pos.length / 3)); pos.push(x, wl[k], z); } return v; };
    for (let z = cj * CELL; z < Math.min(H - 1, (cj + 1) * CELL); z++) for (let x = ci * CELL; x < Math.min(W - 1, (ci + 1) * CELL); x++) {
      const k = z * W + x;
      if (wl[k] < -50 || wl[k + 1] < -50 || wl[k + W] < -50 || wl[k + W + 1] < -50) continue;
      if (h[k] > wl[k] + 2 && h[k + 1] > wl[k + 1] + 2 && h[k + W] > wl[k + W] + 2) continue;
      const a = vert(x, z), b = vert(x + 1, z), c = vert(x, z + 1), d = vert(x + 1, z + 1);
      idx.push(a, c, b, b, c, d);
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, river);
    m.renderOrder = 2;
    m.receiveShadow = true;
    group.add(m);
  }
  scene.add(group);
  return group;
}
