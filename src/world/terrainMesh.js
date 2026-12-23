// The ground and the water. The ground is one smooth surface (map.field, two samples to a tile) built in
// chunks; its material paints each ground type from four hues that drift into each other across the
// valley, with the fine detail taken from patches rendered in Blender (tools/blender/ground.py), lays the
// roads over it as rutted cart tracks, and turns steep ground to bare rock. The water is one sheet whose
// shader reads the river beds: colour by depth, streaks carried by the current, foam at the banks, and
// molten rock where the map says lava.

import * as THREE from "three";
import { T, B, RIVERS, LAVA } from "./heightmap.js";
import { WATER_LEVEL } from "../config.js";

export const CHUNK = 32;

// Four hues per ground type. The first two mix over broad patches (tens of tiles), the third over patches
// a few tiles across, the fourth in small blotches: together the painterly drift of a watercolour ground.
export const GROUND = {
  [T.GRASS]: ["#87902c", "#6f8a2c", "#a8962e", "#527624"],
  [T.GRASS_DRY]: ["#a8983a", "#8f8f30", "#b89c3a", "#728028"],
  [T.SOIL]: ["#96843a", "#868432", "#a88a40", "#6a7a2a"],
  [T.SAND]: ["#dcb868", "#cfa858", "#e8ca84", "#b89a50"],
  [T.ROCK]: ["#8a7458", "#75664c", "#9c8668", "#6a6a3a"],
  [T.ROCK_LIGHT]: ["#a8967e", "#968672", "#b8a890", "#867e5c"],
  [T.PAVE]: ["#b0a08a", "#a09280", "#beb098", "#8e8468"],
  [T.ROAD]: ["#b8884c", "#a87c46", "#c49858", "#987042"],
  [T.FOREST]: ["#6a7628", "#566c24", "#8c7c28", "#3e5c20"],
  [T.RIVERBED]: ["#6a7a5c", "#5c6e58", "#7c8664", "#4a5e50"],
  [T.SNOW]: ["#f4e4ea", "#e4def2", "#fcf4f4", "#d0daf0"],
  [T.TUNDRA]: ["#eedce2", "#dcd6ea", "#f6eaec", "#c8cee4"],
  [T.ICE]: ["#a8c4ec", "#92b2e4", "#c8dcf4", "#7c9cd8"],
  [T.ASH]: ["#4e2632", "#432030", "#5c2c34", "#361a2a"],
  [T.DUNE]: ["#f2c04a", "#e8b440", "#f8d064", "#dca438"],
  [T.FIELD]: ["#c89a30", "#b88a28", "#dcb040", "#9a7a24"],
};
// how strongly the Blender patch's detail shows through, per type
export const DETAIL = {
  [T.GRASS]: 0.55, [T.GRASS_DRY]: 0.5, [T.FOREST]: 0.42, [T.SOIL]: 0.6, [T.SAND]: 0.9, [T.ROCK]: 0.6, [T.ROCK_LIGHT]: 0.6, [T.PAVE]: 1,
  [T.ROAD]: 0.8, [T.RIVERBED]: 0.7, [T.SNOW]: 0.8, [T.TUNDRA]: 0.35, [T.ICE]: 0.2, [T.ASH]: 0.7, [T.DUNE]: 1, [T.FIELD]: 1,
};
// bare rock on steep ground, per biome: shaded, lit
export const ROCK = {
  [B.TEMPERATE]: ["#7c6650", "#c2a88a"], [B.FOREST]: ["#6c6250", "#a89c86"], [B.COLD]: ["#7a625c", "#c8b4b8"],
  [B.SNOW]: ["#6e5c60", "#c4b4c0"], [B.ASH]: ["#1e161e", "#40303a"], [B.DESERT]: ["#8a3e22", "#cc6c3a"],
};
const col3 = (h) => new THREE.Color(h);

/** A texture of the surface itself, two texels to a tile: R road distance, G depth under water, B lava. */
function fieldTexture(map) {
  const { FW, FH, W, H, field, road, lava } = map;
  const data = new Uint8Array(FW * FH * 4);
  for (let b = 0; b < FH; b++)
    for (let a = 0; a < FW; a++) {
      const n = b * FW + a;
      data[n * 4] = Math.min(255, road[n] * 50);
      data[n * 4 + 1] = Math.max(0, Math.min(255, 128 + (WATER_LEVEL - field[n]) * 80));
      // lava within a few tiles of this sample (the banks hide the rest)
      let l = 0;
      const i = a >> 1, j = b >> 1;
      for (let dj = -4; dj <= 3; dj++) for (let di = -4; di <= 3; di++) {
        const ii = i + di, jj = j + dj;
        if (ii >= 0 && jj >= 0 && ii < W && jj < H && lava[jj * W + ii]) l = 1;
      }
      data[n * 4 + 2] = l * 255;
      data[n * 4 + 3] = 255;
    }
  const t = new THREE.DataTexture(data, FW, FH, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
let FIELD_TEX = null;
const fieldTex = (map) => (FIELD_TEX ??= fieldTexture(map));

const NOISE = /* glsl */ `
  float th(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(th(i), th(i + vec2(1, 0)), f.x), mix(th(i + vec2(0, 1)), th(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return vnoise(p) * 0.55 + vnoise(p * 2.03 + 7.1) * 0.28 + vnoise(p * 4.1 + 3.3) * 0.17; }
`;

/** The material shared by every terrain chunk. */
export function terrainMaterial(ground, map) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: false });
  // tile data: R = ground type under any road, B = biome
  const { W, H } = map;
  const data = new Uint8Array(W * H * 4);
  for (let k = 0; k < W * H; k++) {
    data[k * 4] = map.type[k] === T.ROAD ? map.under[k] : map.type[k];
    data[k * 4 + 2] = map.biome[k];
    data[k * 4 + 3] = 255;
  }
  const tiles = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tiles.magFilter = tiles.minFilter = THREE.NearestFilter;
  tiles.needsUpdate = true;
  const g = [[], [], [], []], detail = [], r0 = [], r1 = [];
  for (let t = 0; t < 16; t++) {
    GROUND[t].forEach((c, i) => g[i].push(col3(c)));
    detail.push(DETAIL[t] ?? 0.6);
  }
  for (let b = 0; b < 6; b++) { r0.push(col3(ROCK[b][0])); r1.push(col3(ROCK[b][1])); }
  const uniforms = {
    tGround: { value: ground }, tTiles: { value: tiles }, tField: { value: fieldTex(map) },
    meanK: { value: ground.userData.mean },
    mapSize: { value: new THREE.Vector2(W, H) }, fieldSize: { value: new THREE.Vector2(map.FW, map.FH) },
    g0: { value: g[0] }, g1: { value: g[1] }, g2: { value: g[2] }, g3: { value: g[3] }, detailK: { value: detail },
    r0: { value: r0 }, r1: { value: r1 },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWp;\nvarying vec3 vNrm;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWp = position;\nvNrm = normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vWp, vNrm;
        uniform sampler2D tTiles, tField;
        uniform highp sampler2DArray tGround;
        uniform vec2 mapSize, fieldSize;
        uniform vec3 g0[16], g1[16], g2[16], g3[16], r0[6], r1[6], meanK[16];
        uniform float detailK[16];
        vec2 gdx, gdy; // texture derivatives, taken once outside the branches
        ${NOISE}
        vec4 tileAt(vec2 t) { return texture2D(tTiles, (clamp(t, vec2(0.0), mapSize - 1.0) + 0.5) / mapSize); }
        vec4 drift; // the noise that mixes the hues, worked out once per pixel
        // the Blender patch's detail about its own mean, sampled twice at different turns so it never repeats
        vec3 detailOf(int t, vec2 p) {
          float L = float(t);
          vec2 u = p * 0.4;
          vec3 a = textureGrad(tGround, vec3(u, L), gdx, gdy).rgb;
          vec3 b = textureGrad(tGround, vec3(vec2(u.y, -u.x) * 0.83 + vec2(0.37, 0.61), L), vec2(gdx.y, -gdx.x), vec2(gdy.y, -gdy.x)).rgb;
          vec3 c = (t == 15 || t == 6 || t == 14 || t == 3) ? a : mix(a, b, smoothstep(0.38, 0.62, drift.z));
          return c / meanK[t];
        }
        vec3 paint(int t, vec2 p) {
          vec3 base = mix(g0[t], g1[t], smoothstep(0.32, 0.68, drift.x));
          base = mix(base, g2[t], smoothstep(0.45, 0.75, drift.y) * 0.75);
          base = mix(base, g3[t], smoothstep(0.48, 0.78, drift.z) * 0.6);
          vec3 d = detailOf(t, p);
          return base * mix(vec3(1.0), d, detailK[t]) * (0.9 + 0.2 * drift.w);
        }`,
      )
      .replace(
        "#include <map_fragment>",
        `
        vec2 p = vWp.xz;
        gdx = dFdx(p * 0.4); gdy = dFdy(p * 0.4);
        drift = vec4(fbm(p * 0.055 + 3.0), fbm(p * 0.16 + 21.0), fbm(p * 0.55 + 11.0), fbm(p * 1.7 + 5.0));
        vec4 fd = texture2D(tField, (p * 2.0 + 0.5) / fieldSize);

        // the four nearest tiles' grounds, blended through noise so they meet in soft ragged patches
        vec2 q = p - 0.5 + (vec2(fbm(p * 0.7), fbm(p * 0.7 + 9.0)) - 0.5) * 2.2;
        vec4 own = tileAt(floor(p));
        if (int(own.r * 255.0 + 0.5) == 6) q = p - 0.5; // paving keeps its line
        vec2 b0 = floor(q), f = fract(q);
        vec3 col = vec3(0.0); float wsum = 0.0; int biome = int(own.b * 255.0 + 0.5);
        int seen = -1; vec3 seenCol = vec3(0.0);
        for (int k = 0; k < 4; k++) {
          vec2 o = vec2(float(k & 1), float(k >> 1));
          int tk = int(tileAt(b0 + o).r * 255.0 + 0.5);
          float w = (o.x > 0.5 ? f.x : 1.0 - f.x) * (o.y > 0.5 ? f.y : 1.0 - f.y);
          w = w * w + 1e-4;
          if (tk != seen) { seen = tk; seenCol = paint(tk, p); }
          col += seenCol * w;
          wsum += w;
        }
        col /= wsum;

        // cart tracks: two worn ruts either side of a grassy crown, ragged at the edges
        float rd = fd.r * 5.1 + (drift.z - 0.5) * 0.75 + (drift.w - 0.5) * 0.35;
        if (rd < 1.9 && int(own.r * 255.0 + 0.5) != 6) {
          vec3 rc = biome == 1 || biome == 2 ? mix(vec3(0.62, 0.5, 0.62), vec3(0.72, 0.62, 0.74), drift.w)
                  : biome == 3 ? mix(vec3(0.3, 0.13, 0.1), vec3(0.42, 0.2, 0.14), drift.w) : paint(7, p);
          float track = 1.0 - smoothstep(1.15, 1.6, rd);
          float rut = smoothstep(0.32, 0.52, rd) * (1.0 - smoothstep(0.72, 0.98, rd));
          float crown = 1.0 - smoothstep(0.2, 0.42, rd);
          rc *= mix(1.06, 0.72, rut);
          track *= 1.0 - crown * 0.45 * smoothstep(0.35, 0.6, drift.z);
          col = mix(col, rc, track * 0.92);
        }

        // damp ground right at the water, and the scorched lip of a lava channel
        float under = (fd.g * 255.0 - 128.0) / 80.0;
        if (fd.b > 0.02) {
          float heat = smoothstep(-0.55, 0.0, under) * smoothstep(0.1, 0.7, fd.b);
          col = mix(col, vec3(0.03, 0.015, 0.02), heat * 0.8);
        } else {
          col *= mix(1.0, 0.62, smoothstep(-0.28, 0.02, under));
          col = mix(col, vec3(0.05, 0.2, 0.18), smoothstep(0.1, 0.9, under) * 0.6);
        }

        // steep ground is bare rock, broken in upright facets
        float steep = 1.0 - normalize(vNrm).y;
        float bare = smoothstep(0.16, 0.34, steep + (drift.w - 0.5) * 0.14);
        if (bare > 0.0) {
          float along = vWp.x * 0.8 - vWp.z * 0.6;
          float facet = th(vec2(floor(along * 1.6 + vnoise(p * 1.1) * 1.4), 3.0));
          vec3 rc = mix(r0[biome], r1[biome], clamp(facet * 0.7 + drift.w * 0.5 - 0.1, 0.0, 1.0));
          col = mix(col, rc, bare);
        }
        diffuseColor.rgb *= col;
        `,
      );
  };
  mat.customProgramCacheKey = () => "terrain-smooth";
  return mat;
}

/** The mesh for one CHUNK x CHUNK block of tiles (ci, cj in chunk units). */
export function buildTerrainChunk(map, mat, ci, cj) {
  const { FW, FH, field } = map;
  const i0 = ci * CHUNK * 2, j0 = cj * CHUNK * 2;
  const nx = Math.min(CHUNK * 2, FW - 1 - i0), nz = Math.min(CHUNK * 2, FH - 1 - j0);
  const row = nx + 1;
  const pos = new Float32Array(row * (nz + 1) * 3), nor = new Float32Array(row * (nz + 1) * 3);
  const at = (a, b) => field[Math.min(FH - 1, Math.max(0, b)) * FW + Math.min(FW - 1, Math.max(0, a))];
  for (let b = 0; b <= nz; b++)
    for (let a = 0; a <= nx; a++) {
      const n = (b * row + a) * 3, A = i0 + a, C = j0 + b;
      pos[n] = A / 2; pos[n + 1] = at(A, C); pos[n + 2] = C / 2;
      const dx = at(A - 1, C) - at(A + 1, C), dz = at(A, C - 1) - at(A, C + 1);
      const L = Math.hypot(dx, 2, dz) || 1;
      nor[n] = dx / L; nor[n + 1] = 2 / L; nor[n + 2] = dz / L;
      // (the samples are half a unit apart, so rise over the 1-unit span is dx; 2 softens the shading a little)
    }
  const index = new Uint32Array(nx * nz * 6);
  let k = 0;
  for (let b = 0; b < nz; b++)
    for (let a = 0; a < nx; a++) {
      const n = b * row + a;
      // split each square along its flatter diagonal
      const y00 = pos[n * 3 + 1], y10 = pos[n * 3 + 4], y01 = pos[(n + row) * 3 + 1], y11 = pos[(n + row) * 3 + 4];
      if (Math.abs(y00 - y11) < Math.abs(y10 - y01)) index.set([n, n + row, n + row + 1, n, n + row + 1, n + 1], k);
      else index.set([n, n + row, n + 1, n + 1, n + row, n + row + 1], k);
      k += 6;
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

export function buildWater(map) {
  // one big sheet at the water level; the ground hides it everywhere but over the river beds and the sea
  const { W, H } = map;
  const sheet = new THREE.PlaneGeometry(W + 40, H + 40, 1, 1).rotateX(-Math.PI / 2).translate(W / 2, WATER_LEVEL, H / 2);
  // the current: every river tile flows down its river (the polylines run from the source to the sea),
  // faster in the narrow upper reaches; lakes and the sea only drift, and lava crawls
  const segs = [];
  for (const r of [...RIVERS, ...LAVA])
    for (let k = 0; k + 1 < r.pts.length; k++) {
      const [u0, v0] = r.pts[k], [u1, v1] = r.pts[k + 1];
      segs.push({ x0: u0 * W, z0: v0 * H, x1: u1 * W, z1: v1 * H, w: r.w });
    }
  const data = new Uint8Array(W * H * 4).fill(128);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      let near = map.water[k];
      if (!near) for (const n of [k - 1, k + 1, k - W, k + W]) near ||= map.water[n];
      if (!near) continue;
      const x = i + 0.5, z = j + 0.5;
      let best = 1e9, bx = 0, bz = 0, bw = 3;
      for (const sg of segs) {
        const ex = sg.x1 - sg.x0, ez = sg.z1 - sg.z0, L2 = ex * ex + ez * ez;
        const t = Math.max(0, Math.min(1, ((x - sg.x0) * ex + (z - sg.z0) * ez) / L2));
        const d = Math.hypot(x - sg.x0 - ex * t, z - sg.z0 - ez * t);
        if (d < best) { best = d; const L = Math.sqrt(L2); bx = ex / L; bz = ez / L; bw = sg.w; }
      }
      const inRiver = 1 - Math.min(1, Math.max(0, (best - bw - 2) / 4));
      const speed = Math.max(0.12, inRiver * (bw < 3.5 ? 1.0 : 0.75));
      const fx = bx * inRiver + 0.6 * (1 - inRiver), fz = bz * inRiver + 0.8 * (1 - inRiver), L = Math.hypot(fx, fz) || 1;
      data[k * 4] = Math.round((0.5 + 0.5 * fx / L) * 255);
      data[k * 4 + 1] = Math.round((0.5 + 0.5 * fz / L) * 255);
      data[k * 4 + 2] = Math.round(speed * 255);
    }
  const flow = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  flow.magFilter = flow.minFilter = THREE.LinearFilter;
  flow.needsUpdate = true;
  const uniforms = {
    time: { value: 0 },
    tFlow: { value: flow }, tField: { value: fieldTex(map) },
    mapSize: { value: new THREE.Vector2(W, H) }, fieldSize: { value: new THREE.Vector2(map.FW, map.FH) },
    shallow: { value: new THREE.Color("#3f9c86") },
    deep: { value: new THREE.Color("#0f4a4c") },
  };
  const mat = new THREE.MeshLambertMaterial({ color: "#ffffff", transparent: true, depthWrite: false });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vWorldXZ;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWorldXZ = (modelMatrix * vec4(transformed,1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec2 vWorldXZ;
        uniform float time;
        uniform sampler2D tFlow, tField;
        uniform vec2 mapSize, fieldSize;
        uniform vec3 shallow, deep;
        ${NOISE}
        // the surface: ripples of three sizes, slowly boiling in place
        float waves(vec2 p) {
          return vnoise(p * 1.1 + vec2(time * 0.07, 0.0)) * 0.5 + vnoise(p * 2.6 - vec2(0.0, time * 0.09)) * 0.32 + vnoise(p * 6.3 + time * 0.05) * 0.18;
        }
        // streaks drawn out along the current: noise in a frame turned to the flow
        float streaks(vec2 p, vec2 dir) {
          vec2 s = vec2(dot(p, dir), dot(p, vec2(-dir.y, dir.x)));
          s.y += (vnoise(p * 0.9) - 0.5) * 0.7;
          float a = vnoise(s * vec2(0.9, 5.5)) * 0.6 + vnoise(s * vec2(2.4, 13.0) + 4.0) * 0.4;
          return a;
        }
        // flow mapping: the surface is carried down the current by two copies half a cycle apart, each
        // fading out as it resets, so it streams endlessly without stretching
        const float CYCLE = 3.0;`)
      .replace(
        "#include <map_fragment>",
        `
        vec2 p = vWorldXZ;
        vec4 fd = texture2D(tField, (p * 2.0 + 0.5) / fieldSize);
        vec4 fl = texture2D(tFlow, p / mapSize);
        float depth = (fd.g * 255.0 - 128.0) / 80.0; // units of water over the bed
        vec2 dir = normalize(fl.rg * 2.0 - 1.0 + 1e-4);
        bool molten = fd.b > 0.5;
        float speed = fl.b * (molten ? 0.25 : 1.0);
        vec2 v = dir * speed * 1.7; // tiles per second
        float ta = fract(time / CYCLE), tb = fract(time / CYCLE + 0.5), wb = abs(1.0 - 2.0 * ta);
        vec2 pa = p - v * ta * CYCLE, pb = p - v * tb * CYCLE + vec2(3.7, 1.9);
        float st = mix(streaks(pa, dir), streaks(pb, dir), wb);
        vec3 wc; float alpha;
        if (molten) {
          // molten rock: a bright stream veined with cooling crust, dark islands of it drifting along
          float crust = mix(fbm(pa * 1.1), fbm(pb * 1.1), wb);
          float vein = 1.0 - abs(2.0 * mix(vnoise(pa * 2.2), vnoise(pb * 2.2), wb) - 1.0);
          vec3 hot = mix(vec3(0.55, 0.03, 0.0), vec3(1.0, 0.13, 0.0), smoothstep(0.3, 0.7, crust));
          hot = mix(hot, vec3(1.0, 0.42, 0.04), smoothstep(0.66, 0.82, st) * 0.85);
          hot = mix(hot, vec3(1.0, 0.6, 0.12), smoothstep(0.95, 0.995, vein) * 0.6);
          hot *= mix(0.12, 1.0, smoothstep(0.24, 0.36, crust));
          hot *= mix(0.25, 1.0, smoothstep(0.02, 0.35, depth));
          wc = vec3(0.0);
          totalEmissiveRadiance += hot * 1.15;
          alpha = 1.0;
        } else {
          wc = mix(shallow, deep, smoothstep(0.05, 1.0, depth));
          float e = 0.08;
          float h0 = mix(waves(pa), waves(pb), wb);
          float hx = mix(waves(pa + vec2(e, 0.0)), waves(pb + vec2(e, 0.0)), wb), hz = mix(waves(pa + vec2(0.0, e)), waves(pb + vec2(0.0, e)), wb);
          vec3 n = normalize(vec3(-(hx - h0) / e * 0.6, 1.0, -(hz - h0) / e * 0.6));
          float facing = dot(n, normalize(vec3(-0.6, 0.55, 0.25)));
          wc *= 0.72 + 0.42 * smoothstep(0.5, 1.0, facing);
          wc *= 0.86 + 0.3 * st; // long soft bands along the current
          // fine white streaks riding the current, and the odd bright fleck
          float fine = smoothstep(0.7, 0.8, st) * (0.35 + 0.65 * speed);
          float fleck = smoothstep(0.93, 0.99, facing) * 0.8;
          // foam where the water laps at the bank and round the stones
          float lap = depth + (vnoise(p * 5.0 + time * 0.4) - 0.5) * 0.12 + (vnoise(p * 1.6 - time * 0.12) - 0.5) * 0.1;
          float foam = (1.0 - smoothstep(0.05, 0.16, lap)) * 0.75;
          float white = max(max(fine * 0.75, fleck * 0.6), foam);
          wc = mix(wc, vec3(0.86, 0.97, 0.96), white);
          alpha = mix(0.72, 0.96, smoothstep(0.0, 0.6, depth)) + white * 0.2;
        }
        diffuseColor.rgb = wc;
        diffuseColor.a = min(1.0, alpha);
        `,
      )
      // the emissive term must exist before the colour is worked out
      .replace("vec3 totalEmissiveRadiance = emissive;", "")
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( diffuse, opacity );\nvec3 totalEmissiveRadiance = emissive;");
  };
  const group = new THREE.Group();
  const add = (geo) => {
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    m.renderOrder = 1;
    group.add(m);
  };
  add(sheet);
  // the lava lake up in the volcano's crater
  const c = map.crater;
  add(new THREE.CircleGeometry(c.r + 1.6, 40).rotateX(-Math.PI / 2).translate(c.i, c.y, c.j));
  group.userData.uniforms = uniforms;
  return group;
}
