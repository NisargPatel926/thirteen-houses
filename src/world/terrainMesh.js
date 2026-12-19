// Turns the tile grid into a diorama: flat ground tops and rocky cliff faces wherever the ground steps
// down. Edges follow the map's natural contours (map.surfaceSrc), drawn with marching squares on a fine
// grid inside each tile, so cliffs and shores wander instead of following tile squares. Plus the water.
//
// The ground is textured with patches rendered in Blender (tools/blender/ground.py), one per tile type,
// blended across tile edges in the shader; cliff faces are painted in the shader as stacked boulders.

import * as THREE from "three";
import { T, RIVERS } from "./heightmap.js";
import { WATER_LEVEL } from "../config.js";
import { hash2 } from "../util/rng.js";

export const CHUNK = 32;

// ground colours per tile type: shadow, mid, light, and a fleck colour for painterly detail
const GROUND = {
  [T.GRASS]: ["#4c6a26", "#76963a", "#9cb04a", "#c8cc72"],
  [T.GRASS_DRY]: ["#7a7432", "#a09448", "#c2b062", "#ddd090"],
  [T.SOIL]: ["#7a3e26", "#9c5636", "#b87048", "#d08e66"],
  [T.SAND]: ["#b8925a", "#d6b47c", "#ead09a", "#f6e6c2"],
  [T.ROCK]: ["#5e524a", "#7c6e62", "#998a7a", "#b8a896"],
  [T.ROCK_LIGHT]: ["#7a7068", "#988c80", "#b4a898", "#d0c6b8"],
  [T.PAVE]: ["#6e645c", "#8e8276", "#aa9e90", "#c6bcae"],
  [T.ROAD]: ["#8c6440", "#a87c52", "#c29866", "#d8b488"],
  [T.FOREST]: ["#2e4620", "#44622c", "#5c7c36", "#88a050"],
  [T.RIVERBED]: ["#4e4c44", "#66625a", "#7e786c", "#9a9484"],
  [T.SNOW]: ["#aebcd6", "#d4def0", "#f2f6fc", "#ffffff"],
  [T.TUNDRA]: ["#6c7656", "#8a9470", "#a8ae8a", "#c6c8a8"],
  [T.ICE]: ["#7ea6c2", "#a6c8de", "#cce4f2", "#f0faff"],
  [T.ASH]: ["#2e2a2e", "#423c40", "#585054", "#7a6c6a"],
  [T.DUNE]: ["#a85a32", "#c87444", "#e09058", "#f0b07a"],
  [T.FIELD]: ["#8c7424", "#b8982e", "#dcbe48", "#f0dc7a"],
};
// cliff rock per tile type: shadow, mid, light
const ROCK_DEFAULT = ["#5a4e46", "#86766a", "#b0a090"];
const ROCK = {
  [T.SNOW]: ["#5e6676", "#8c94a4", "#c0c8d4"], [T.ICE]: ["#5e6676", "#8c94a4", "#c0c8d4"],
  [T.TUNDRA]: ["#5c5e58", "#868a7e", "#b0b2a4"], [T.ASH]: ["#1c1a20", "#34303a", "#524c56"],
  [T.DUNE]: ["#6e3420", "#9a5436", "#c27a52"], [T.SOIL]: ["#6a3624", "#94543a", "#b87858"],
  [T.SAND]: ["#7a6248", "#a68a68", "#ccb290"],
};
const col3 = (h) => new THREE.Color(h);
/** The cliff stone colour for a ground type (its mid tone). */
export const rockTint = (t) => col3((ROCK[t] ?? ROCK_DEFAULT)[1]);

/**
 * Material shared by every terrain chunk. Ground tops look up the tile type under each fragment and blend
 * with neighbours at the same height through noise, so grass, sand and dirt meet in soft, ragged
 * patches; each type is painted from three tones over two scales of noise plus fine flecks. Cliff faces
 * are stacked boulders (a cell pattern with lit tops and dark joints) with the ground spilling over the
 * lip. Flagstones and crop fields keep crisp edges.
 */
export function terrainMaterial(ground, map) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: false });
  // tile data: R = ground type, G = height in quarter units, B = biome
  const { W, H } = map;
  const data = new Uint8Array(W * H * 4);
  for (let k = 0; k < W * H; k++) {
    data[k * 4] = map.type[k];
    data[k * 4 + 1] = Math.max(0, Math.min(255, Math.round(map.height[k] * 4 + 8)));
    data[k * 4 + 2] = map.biome[k];
    data[k * 4 + 3] = 255;
  }
  const tiles = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tiles.magFilter = tiles.minFilter = THREE.NearestFilter;
  tiles.needsUpdate = true;
  const g0 = [], g1 = [], g2 = [], g3 = [], r0 = [], r1 = [], r2 = [];
  for (let t = 0; t < 16; t++) {
    const g = GROUND[t] ?? GROUND[T.GRASS];
    g0.push(col3(g[0])); g1.push(col3(g[1])); g2.push(col3(g[2])); g3.push(col3(g[3]));
    const r = ROCK[t] ?? ROCK_DEFAULT;
    r0.push(col3(r[0])); r1.push(col3(r[1])); r2.push(col3(r[2]));
  }
  const uniforms = {
    tGround: { value: ground },
    tTiles: { value: tiles },
    mapSize: { value: new THREE.Vector2(W, H) },
    g0: { value: g0 }, g1: { value: g1 }, g2: { value: g2 }, g3: { value: g3 },
    r0: { value: r0 }, r1: { value: r1 }, r2: { value: r2 },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aInfo;\nvarying vec3 vInfo;\nvarying vec3 vWp;\nvarying vec3 vNrm;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvInfo = aInfo;\nvWp = position;\nvNrm = normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vInfo; // walls: ground type, depth below the cliff top, shade
        varying vec3 vWp, vNrm;
        uniform sampler2D tTiles;
        uniform highp sampler2DArray tGround;
        uniform vec2 mapSize;
        vec2 gdx, gdy; // texture derivatives, taken once outside the branches
        uniform vec3 g0[16], g1[16], g2[16], g3[16], r0[16], r1[16], r2[16];
        float th(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        vec2 th2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(th(i), th(i + vec2(1, 0)), f.x), mix(th(i + vec2(0, 1)), th(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p) { return vnoise(p) * 0.55 + vnoise(p * 2.03 + 7.1) * 0.28 + vnoise(p * 4.1 + 3.3) * 0.17; }
        vec4 tileAt(vec2 t) { return texture2D(tTiles, (clamp(t, vec2(0.0), mapSize - 1.0) + 0.5) / mapSize); }
        bool crisp(float t) { return t == 6.0 || t == 15.0; } // flagstones, crop fields
        int ti(vec4 t) { return int(t.r * 255.0 + 0.5); }
        // F1 cell noise: distance to the nearest and second-nearest feature point, and that cell's id
        vec3 cells(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          float d1 = 8.0, d2 = 8.0; vec2 id = vec2(0.0);
          for (int y = -1; y <= 1; y++)
            for (int x = -1; x <= 1; x++) {
              vec2 o = vec2(float(x), float(y));
              vec2 r = o + th2(i + o) * 0.8 + 0.1 - f;
              float d = dot(r, r);
              if (d < d1) { d2 = d1; d1 = d; id = i + o; }
              else if (d < d2) d2 = d;
            }
          return vec3(sqrt(d1), sqrt(d2), th(id));
        }
        // a ground type at world point p (xz): its Blender-rendered patch (2 units across), sampled twice at
        // different turns and offsets and mixed through broad noise so the repeat doesn't show, then
        // tinted by broad patches of light and shade
        vec3 paint(int t, vec2 p, float big, float mid, float fine) {
          float L = float(t);
          vec2 u = p * 0.5;
          vec3 a = textureGrad(tGround, vec3(u, L), gdx, gdy).rgb;
          vec2 u2 = mat2(0.0, 1.0, -1.0, 0.0) * u + vec2(0.37, 0.61);
          vec3 b = textureGrad(tGround, vec3(u2, L), mat2(0.0, 1.0, -1.0, 0.0) * gdx, mat2(0.0, 1.0, -1.0, 0.0) * gdy).rgb;
          // rows (crop fields, roads, flagstone courses) must keep their direction: no turned copy
          vec3 c = (t == 15 || t == 7 || t == 6) ? a : mix(a, b, smoothstep(0.35, 0.65, mid));
          return c * (0.86 + 0.28 * big);
        }`,
      )
      .replace(
        "#include <map_fragment>",
        `
        vec2 p = vWp.xz;
        gdx = dFdx(p * 0.5); gdy = dFdy(p * 0.5);
        // derivatives for the cliff lip's texture too, taken here where every pixel of the quad runs them
        vec2 lipUv = vec2(vWp.x + vWp.z, vWp.y * 2.0) * 0.5;
        vec2 ldx = dFdx(lipUv), ldy = dFdy(lipUv);
        float big = fbm(p * 0.35), mid = fbm(p * 0.9 + 11.0), fine = th(floor(p * 22.0));
        if (vNrm.y > 0.9) {
          // ---- ground: the tile under this point (or the neighbour at this height, near a natural edge)
          vec2 own = floor(p);
          vec4 me = tileAt(own);
          float fy = floor(max(0.0, vWp.y * 4.0 + 8.0) + 0.5);
          if (abs(me.g * 255.0 - fy) > 0.5) {
            float bd = 9.0;
            for (int dj = -1; dj <= 1; dj++)
              for (int di = -1; di <= 1; di++) {
                vec2 c = own + vec2(float(di), float(dj));
                vec4 o = tileAt(c);
                float d = distance(p, c + 0.5) + (crisp(o.r * 255.0) ? 2.0 : 0.0);
                if (abs(o.g * 255.0 - fy) < 0.5 && d < bd) { bd = d; me = o; }
              }
          }
          int tm = ti(me);
          vec3 col = paint(tm, p, big, mid, fine);
          if (!crisp(float(tm))) {
            // blend with the four nearest tile centres at the same height, through noise
            vec2 q = p - 0.5 + (vec2(vnoise(p * 1.3), vnoise(p * 1.3 + 9.0)) - 0.5) * 0.9;
            vec2 b0 = floor(q), f = fract(q);
            vec3 acc = vec3(0.0); float wsum = 0.0;
            for (int k = 0; k < 4; k++) {
              vec2 o = vec2(float(k & 1), float(k >> 1));
              vec4 tt = tileAt(b0 + o);
              int tk = ti(tt);
              float w = (o.x > 0.5 ? f.x : 1.0 - f.x) * (o.y > 0.5 ? f.y : 1.0 - f.y);
              if (abs(tt.g * 255.0 - fy) > 0.5 || crisp(float(tk))) w = 0.0;
              w = pow(w, 2.5);
              acc += (tk == tm ? col : paint(tk, p, big, mid, fine)) * w;
              wsum += w;
            }
            if (wsum > 1e-4) col = acc / wsum;
          }
          diffuseColor.rgb *= col;
        } else {
          // ---- cliff: stacked boulders, the ground spilling over the top
          int tm = int(vInfo.x + 0.5);
          float along = vWp.x + vWp.z;
          vec3 s = cells(vec2(along * 2.4, vWp.y * 3.4));
          float joint = smoothstep(0.03, 0.12, s.y - s.x);
          float lit = clamp(1.0 - s.x * 1.4, 0.0, 1.0); // rounded: centres catch more light
          vec3 rc = mix(r0[tm], r1[tm], 0.35 + s.z * 0.5);
          rc = mix(rc, r2[tm], lit * lit * 0.55);
          rc *= 0.9 + fine * 0.15;
          rc = mix(r0[tm] * 0.45, rc, joint);
          // the lip: ground colour hanging over the top edge in a ragged band
          float lipEdge = 0.1 + vnoise(vec2(along * 3.0, 0.0)) * 0.14;
          float depth = vInfo.y;
          gdx = ldx; gdy = ldy;
          vec3 gc = paint(tm, vec2(along, vWp.y * 2.0), big, mid, fine) * 0.85;
          vec3 col = depth < lipEdge ? gc : rc;
          col *= mix(1.0, 0.75, smoothstep(lipEdge, lipEdge + 0.05, depth) * smoothstep(lipEdge + 0.25, lipEdge, depth)); // lip shadow
          diffuseColor.rgb *= col * vInfo.z;
        }
        `,
      );
  };
  mat.customProgramCacheKey = () => "terrain-paint";
  return mat;
}

const SUB = 4; // natural edges are drawn on a grid of SUB x SUB cells per tile (4 art pixels each)

/** The diorama mesh for one CHUNK x CHUNK block of tiles (ci, cj in chunk units). */
export function buildTerrainChunk(map, atlas, mat, ci, cj) {
  const it = buildTerrainChunkSteps(map, atlas, mat, ci, cj);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/**
 * The same, as a generator that yields every row or so, so the streamer can spread a chunk over
 * several frames. Returns the mesh.
 */
export function* buildTerrainChunkSteps(map, atlas, mat, ci, cj) {
  // vertex buffers, grown as needed: position, normal, and info (walls: ground type, depth below the
  // cliff top, shade; tops: unused)
  let cap = 4096, nv = 0;
  let pos = new Float32Array(cap * 3), nor = new Float32Array(cap * 3), inf = new Float32Array(cap * 3);
  const grow = () => {
    cap *= 2;
    const g3 = (a) => { const b = new Float32Array(cap * 3); b.set(a); return b; };
    pos = g3(pos); nor = g3(nor); inf = g3(inf);
  };
  const { W, H, height, type } = map;
  const TOP = [0, 0, 1];

  function vert(p, f, n) {
    const i3 = nv * 3;
    pos[i3] = p[0]; pos[i3 + 1] = p[1]; pos[i3 + 2] = p[2];
    nor[i3] = n[0]; nor[i3 + 1] = n[1]; nor[i3 + 2] = n[2];
    inf[i3] = f[0]; inf[i3 + 1] = f[1]; inf[i3 + 2] = f[2];
    nv++;
  }
  // a quad from 4 corners (counter-clockwise seen from the front), info per corner, normal
  function quad(a, b, c, d, fs, n) {
    if (nv + 6 > cap) grow();
    vert(a, fs[0], n); vert(b, fs[1], n); vert(c, fs[2], n);
    vert(a, fs[0], n); vert(c, fs[2], n); vert(d, fs[3], n);
  }
  function tri(a, b, c, n) {
    if (nv + 3 > cap) grow();
    vert(a, TOP, n); vert(b, TOP, n); vert(c, TOP, n);
  }
  const TOPS = [TOP, TOP, TOP, TOP];

  // which tile each cell takes its height from, with a one-cell border from the neighbouring chunks
  const i0 = ci * CHUNK, j0 = cj * CHUNK;
  const i1 = Math.min(W, i0 + CHUNK), j1 = Math.min(H, j0 + CHUNK);
  const GW = (i1 - i0) * SUB + 2, GH = (j1 - j0) * SUB + 2;
  const g = new Int32Array(GW * GH).fill(-2); // -2: not worked out yet
  const TW = i1 - i0, TH = j1 - j0;
  const uni = new Uint8Array(TW * TH); // tiles whose cells all keep the tile's own height
  const cell = (gx, gz) => {
    // cell centre in world units
    const x = i0 + (gx - 1 + 0.5) / SUB, z = j0 + (gz - 1 + 0.5) / SUB;
    if (x < 0 || z < 0 || x >= W || z >= H) return -1;
    return map.surfaceSrc(x, z);
  };
  for (let gz = 0; gz < GH; gz++, yield)
    for (let gx = 0; gx < GW; gx++) {
      const inner = gx > 0 && gz > 0 && gx < GW - 1 && gz < GH - 1;
      if (inner && (gx - 1) % SUB === 0 && (gz - 1) % SUB === 0) {
        // the first cell of a tile: fill the whole tile at once when it can't change
        const ti = i0 + (gx - 1) / SUB, tj = j0 + (gz - 1) / SUB;
        if (map.uniformTile(ti, tj)) {
          uni[(tj - j0) * TW + ti - i0] = 1;
          const k = tj * W + ti;
          for (let b = 0; b < SUB; b++) for (let a = 0; a < SUB; a++) g[(gz + b) * GW + gx + a] = k;
          continue;
        }
      }
      if (g[gz * GW + gx] !== -2) continue; // already filled by its tile
      g[gz * GW + gx] = cell(gx, gz);
    }
  const hOf = (k) => (k < 0 ? -1 : height[k]);
  // tidy up: a cell squeezed between two matching neighbours (a one-cell spike or sliver) joins them
  for (let pass = 0; pass < 2; pass++, yield)
    for (let gz = 1; gz < GH - 1; gz++)
      for (let gx = 1; gx < GW - 1; gx++) {
        if (uni[(((gz - 1) / SUB) | 0) * TW + (((gx - 1) / SUB) | 0)]) { gx += SUB - 1 - ((gx - 1) % SUB); continue; }
        const idx = gz * GW + gx;
        const k = g[idx];
        if (k < 0 || map.crisp(k)) continue;
        const l = g[idx - 1], r = g[idx + 1], u = g[idx - GW], d = g[idx + GW];
        if (l === r && l >= 0 && hOf(l) !== height[k] && !map.water[l]) g[idx] = l;
        else if (u === d && u >= 0 && hOf(u) !== height[k] && !map.water[u]) g[idx] = u;
      }

  const gh = new Float32Array(GW * GH);
  for (let n = 0; n < GW * GH; n++) gh[n] = g[n] < 0 ? -1 : height[g[n]];

  // The surface is drawn with marching squares over the cells: each square joins four neighbouring cell
  // centres, and where they differ in height the edge runs between edge midpoints, straight or at 45
  // degrees. So contours are smooth lines and cliffs follow them, instead of staircases of little blocks.
  const SW = TW * SUB, SH = TH * SUB; // squares owned by this chunk; square (a, b) joins cells a..a+1, b..b+1
  const cx = (a) => i0 + (a - 0.5) / SUB, cz = (b) => j0 + (b - 0.5) / SUB; // centre of cell a / row b
  const flat = new Float32Array(SW * SH); // the square's height if all four corners agree, else NaN
  for (let b = 0; b < SH; b++)
    for (let a = 0; a < SW; a++) {
      const n = b * GW + a;
      const h = gh[n];
      flat[b * SW + a] = gh[n + 1] === h && gh[n + GW] === h && gh[n + GW + 1] === h ? h : NaN;
    }

  // flat ground: greedy rectangles of level squares at the same height
  const used = new Uint8Array(SW * SH);
  const up = [0, 1, 0];
  for (let b = 0; b < SH; b++, yield)
    for (let a = 0; a < SW; a++) {
      const idx = b * SW + a;
      const h = flat[idx];
      if (used[idx] || h !== h || h < 0) continue;
      let w = 1;
      while (a + w < SW && !used[idx + w] && flat[idx + w] === h) w++;
      let hgt = 1;
      outer: while (b + hgt < SH) {
        for (let q = 0; q < w; q++) {
          const n = (b + hgt) * SW + a + q;
          if (used[n] || flat[n] !== h) break outer;
        }
        hgt++;
      }
      for (let r = 0; r < hgt; r++) for (let q = 0; q < w; q++) used[(b + r) * SW + a + q] = 1;
      const x0 = cx(a), x1 = cx(a + w), z0 = cz(b), z1 = cz(b + hgt);
      quad([x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0], TOPS, up);
    }

  // a cliff wall along (A -> B) from `top` down to `bot`, facing normal n. The shader paints it from the
  // world position; it needs the ground type above, how far below the cliff's top edge each corner is
  // (the ground spills over the lip only where this wall starts at a ledge), and a shade that darkens
  // toward the foot of tall cliffs.
  const walls = []; // every wall segment, for the cliff stones: ax, az, bx, bz, nx, nz, top, bot, type
  function wall(A, B, n, top, bot, lip, k, lowest, highest) {
    const t = type[k];
    walls.push(A[0], A[1], B[0], B[1], n[0], n[2], top, bot, t);
    const lipTop = lip ? top : top + 1;
    const shade = (y) => 0.72 + 0.28 * Math.min(1, (y - lowest) / Math.max(1, highest - lowest));
    const fb = [t, lipTop - bot, shade(bot)], ft = [t, lipTop - top, shade(top)];
    quad([A[0], bot, A[1]], [B[0], bot, B[1]], [B[0], top, B[1]], [A[0], top, A[1]], [fb, fb, ft, ft], n);
  }

  // squares where the ground changes height
  const hs = [0, 0, 0, 0], ks = [0, 0, 0, 0], P = [[0, 0], [0, 0], [0, 0], [0, 0]];
  const poly = [], tags = [];
  for (let b = 0; b < SH; b++, yield)
    for (let a = 0; a < SW; a++) {
      if (flat[b * SW + a] === flat[b * SW + a]) continue;
      const n = b * GW + a;
      // corners counter-clockwise seen from above: (a,b) (a+1,b) (a+1,b+1) (a,b+1)
      const ns = [n, n + 1, n + GW + 1, n + GW];
      const x0 = cx(a), x1 = cx(a + 1), z0 = cz(b), z1 = cz(b + 1);
      P[0][0] = x0; P[0][1] = z0; P[1][0] = x1; P[1][1] = z0; P[2][0] = x1; P[2][1] = z1; P[3][0] = x0; P[3][1] = z1;
      for (let i = 0; i < 4; i++) { hs[i] = gh[ns[i]]; ks[i] = g[ns[i]]; }
      const levels = [...new Set(hs)].sort((p, q) => p - q);
      const lowest = levels[0], highest = levels[levels.length - 1];
      // the lowest level covers the whole square (higher ground sits on top of it)
      if (lowest >= 0) quad([x0, lowest, z1], [x1, lowest, z1], [x1, lowest, z0], [x0, lowest, z0], TOPS, up);
      for (let li = 1; li < levels.length; li++) {
        const L = levels[li], Lp = levels[li - 1];
        // the part of the square at or above L: corners in, plus midpoints of edges that cross
        poly.length = 0; tags.length = 0;
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) & 3;
          const ii = hs[i] >= L, jj = hs[j] >= L;
          if (ii) { poly.push(P[i]); tags.push(-1); }
          if (ii !== jj) { poly.push([(P[i][0] + P[j][0]) / 2, (P[i][1] + P[j][1]) / 2]); tags.push(ii ? i : j); }
        }
        // its top
        for (let v = 1; v + 1 < poly.length; v++) {
          const A = poly[0], B = poly[v], C = poly[v + 1];
          tri([A[0], L, A[1]], [C[0], L, C[1]], [B[0], L, B[1]], up); // corners run clockwise from above
        }
        // its edge: consecutive midpoints, walled down to the next level, facing away from the middle
        let mx = 0, mz = 0;
        for (const p of poly) { mx += p[0]; mz += p[1]; }
        mx /= poly.length; mz /= poly.length;
        for (let v = 0; v < poly.length; v++) {
          const w2 = (v + 1) % poly.length;
          if (tags[v] < 0 || tags[w2] < 0) continue;
          let A = poly[v], B = poly[w2];
          let nx = B[1] - A[1], nz = A[0] - B[0]; // perpendicular
          const len = Math.hypot(nx, nz);
          if (len < 1e-6) continue;
          nx /= len; nz /= len;
          if (((A[0] + B[0]) / 2 - mx) * nx + ((A[1] + B[1]) / 2 - mz) * nz < 0) { nx = -nx; nz = -nz; }
          // order so that the face's front is outside: normal = (-dz, dx) of A -> B
          if (-(B[1] - A[1]) * nx + (B[0] - A[0]) * nz < 0) { const T2 = A; A = B; B = T2; }
          const ic = hs[tags[v]] === L ? tags[v] : tags[w2];
          const lip = hs[tags[v]] === L || hs[tags[w2]] === L;
          wall(A, B, [nx, 0, nz], L, Lp, lip, ks[ic], lowest, highest);
        }
      }
    }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos.slice(0, nv * 3), 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor.slice(0, nv * 3), 3));
  geo.setAttribute("aInfo", new THREE.BufferAttribute(inf.slice(0, nv * 3), 3));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.userData.walls = new Float32Array(walls);
  return mesh;
}

export function buildWater(map) {
  // one big sheet; the river beds and sea floor sit beneath it, so it only shows over water tiles
  const geo = new THREE.PlaneGeometry(map.W + 40, map.H + 40, 1, 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate(map.W / 2, WATER_LEVEL, map.H / 2);
  // distance from the shore, in tiles (0 at the bank, up to 6 out in open water), linearly filtered so
  // the shallows, the foam and the deep colour follow smooth contours
  const { W, H } = map;
  const dist = new Float32Array(W * H).fill(99);
  const q = [];
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (!map.water[k] || map.bridge[k]) { dist[k] = 0; q.push(k); }
    }
  for (let h = 0; h < q.length; h++) {
    const k = q[h], i = k % W, j = (k / W) | 0;
    if (dist[k] >= 6) continue;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const n = nj * W + ni;
      if (dist[n] > dist[k] + 1) { dist[n] = dist[k] + 1; q.push(n); }
    }
  }
  // the current: every river tile flows down its river (the polylines run from the source to the sea),
  // faster in the narrow upper reaches; lakes and the sea only drift
  const segs = [];
  for (const r of RIVERS)
    for (let k = 0; k + 1 < r.pts.length; k++) {
      const [u0, v0] = r.pts[k], [u1, v1] = r.pts[k + 1];
      segs.push({ x0: u0 * W, z0: v0 * H, x1: u1 * W, z1: v1 * H, w: r.w });
    }
  const flow = new Float32Array(W * H * 3); // dx, dz, speed
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (!map.water[k]) continue;
      const x = i + 0.5, z = j + 0.5;
      let best = 1e9, bx = 0, bz = 0, bw = 3;
      for (const sg of segs) {
        const ex = sg.x1 - sg.x0, ez = sg.z1 - sg.z0, L2 = ex * ex + ez * ez;
        const t = Math.max(0, Math.min(1, ((x - sg.x0) * ex + (z - sg.z0) * ez) / L2));
        const d = Math.hypot(x - sg.x0 - ex * t, z - sg.z0 - ez * t);
        if (d < best) { best = d; const L = Math.sqrt(L2); bx = ex / L; bz = ez / L; bw = sg.w; }
      }
      const inRiver = 1 - Math.min(1, Math.max(0, (best - bw - 2) / 4));
      const speed = inRiver * (bw < 3 ? 1.0 : 0.75);
      // out on the lake and the sea: a slow drift toward the south-east
      flow[k * 3] = bx * inRiver + 0.6 * (1 - inRiver);
      flow[k * 3 + 1] = bz * inRiver + 0.8 * (1 - inRiver);
      flow[k * 3 + 2] = Math.max(0.12, speed);
    }
  const data = new Uint8Array(W * H * 4);
  for (let k = 0; k < W * H; k++) {
    data[k * 4] = Math.round((Math.min(6, dist[k]) / 6) * 255);
    const fx = flow[k * 3], fz = flow[k * 3 + 1], L = Math.hypot(fx, fz) || 1;
    data[k * 4 + 1] = Math.round((0.5 + 0.5 * fx / L) * 255);
    data[k * 4 + 2] = Math.round((0.5 + 0.5 * fz / L) * 255);
    data[k * 4 + 3] = Math.round(flow[k * 3 + 2] * 255);
  }
  const shoreTex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  shoreTex.magFilter = shoreTex.minFilter = THREE.LinearFilter;
  shoreTex.needsUpdate = true;
  const uniforms = {
    time: { value: 0 },
    tShore: { value: shoreTex },
    mapSize: { value: new THREE.Vector2(W, H) },
    shallow: { value: new THREE.Color("#4dbaa8") },
    deep: { value: new THREE.Color("#145a70") },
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
        uniform sampler2D tShore;
        uniform vec2 mapSize;
        uniform vec3 shallow, deep;
        float wh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.743); }
        float wn(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y);
        }
        // the water surface: ripples of three sizes, slowly boiling in place
        float waves(vec2 p) {
          return wn(p * 1.3 + vec2(time * 0.07, 0.0)) * 0.5 + wn(p * 2.9 - vec2(0.0, time * 0.09)) * 0.32 + wn(p * 6.3 + time * 0.05) * 0.18;
        }
        // flow mapping: the surface is carried down the current by two copies half a cycle apart, each
        // fading out as it resets, so it streams endlessly without stretching
        const float CYCLE = 3.0;
        vec3 flowPhase() {
          float t = time / CYCLE;
          float a = fract(t), b = fract(t + 0.5);
          return vec3(a, b, abs(1.0 - 2.0 * a)); // phase of copy A, of copy B, weight of B
        }
        float flowWaves(vec2 p, vec2 v, vec3 ph) {
          float ha = waves(p - v * ph.x * CYCLE);
          float hb = waves(p - v * ph.y * CYCLE + vec2(3.7, 1.9));
          return mix(ha, hb, ph.z);
        }`)
      .replace(
        "#include <map_fragment>",
        `
        vec2 p = vWorldXZ;
        vec4 sh = texture2D(tShore, p / mapSize);
        float d = sh.r; // 0 at the shore .. 1 in open water
        vec2 dir = sh.gb * 2.0 - 1.0;
        float speed = sh.a;
        vec2 v = dir * speed * 1.7; // tiles per second
        vec3 ph = flowPhase();
        vec3 wc = mix(shallow, deep, smoothstep(0.0, 0.75, d));

        // ripples: shading and sun glints from the slope of the flowing surface
        float e = 0.07;
        float h0 = flowWaves(p, v, ph), hx = flowWaves(p + vec2(e, 0.0), v, ph), hz = flowWaves(p + vec2(0.0, e), v, ph);
        vec2 slope = vec2(hx - h0, hz - h0) / e;
        vec3 n = normalize(vec3(-slope.x * 0.6, 1.0, -slope.y * 0.6));
        float facing = dot(n, normalize(vec3(-0.6, 0.55, 0.25)));
        wc *= 0.8 + 0.32 * smoothstep(0.55, 1.0, facing);
        float glint = smoothstep(0.9, 0.985, facing);
        wc = mix(wc, vec3(0.88, 0.98, 1.0), glint * 0.75);

        // white water: flecks of foam riding the current, thickest in fast water and near the banks
        // (ridged noise: thin wandering crest lines rather than blobs)
        float fa = wn((p - v * ph.x * CYCLE) * vec2(1.6, 1.9) + 7.1) * 0.7 + wn((p - v * ph.x * CYCLE) * 4.1) * 0.3;
        float fb = wn((p - v * ph.y * CYCLE) * vec2(1.6, 1.9) + 2.3) * 0.7 + wn((p - v * ph.y * CYCLE) * 4.1 + 9.0) * 0.3;
        float ridge = 1.0 - abs(2.0 * mix(fa, fb, ph.z) - 1.0);
        float rough = clamp(speed * (1.0 - smoothstep(0.15, 0.8, d)) * 0.8 + speed * 0.4, 0.0, 1.0);
        float flecks = smoothstep(0.9 - rough * 0.05, 0.965, ridge) * rough;

        // foam where the water laps at the bank, pulsing and carried downstream
        float shoreLine = 1.0 - smoothstep(0.03, 0.13, d + (wn(p * 4.0 + time * 0.3) - 0.5) * 0.06);
        float pulse = smoothstep(0.55, 0.75, mix(wn((p - v * ph.x * CYCLE) * 2.5), wn((p - v * ph.y * CYCLE) * 2.5 + 5.0), ph.z) * 0.7 + (1.0 - d * 8.0) * 0.5);
        float foam = max(max(shoreLine * 0.9, pulse * (1.0 - smoothstep(0.08, 0.22, d)) * 0.55), flecks * 0.7);
        wc = mix(wc, vec3(0.94, 0.98, 1.0), foam);
        diffuseColor.rgb = wc;
        diffuseColor.a = mix(0.74, 0.94, smoothstep(0.0, 0.4, d)) + foam * 0.2;
        `,
      );
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.userData.uniforms = uniforms;
  mesh.renderOrder = 1;
  return mesh;
}
