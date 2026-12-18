// Turns the tile grid into a diorama: flat ground tops and stacked rock faces wherever the ground steps
// down. Edges follow the map's natural contours (map.surfaceSrc), drawn on a fine grid inside each tile,
// so cliffs and shores wander instead of following tile squares. Plus an animated water sheet.

import * as THREE from "three";
import { SLOT } from "./textures.js";
import { T } from "./heightmap.js";
import { WATER_LEVEL } from "../config.js";
import { hash2 } from "../util/rng.js";

// lip (the top band of a cliff face, with the ground's colour spilling over the edge) per ground type
const LIP_FOR = {
  [T.GRASS]: SLOT.cliffLip.grass, [T.GRASS_DRY]: SLOT.cliffLip.dry, [T.SOIL]: SLOT.cliffLip.soil,
  [T.SAND]: SLOT.cliffLip.sand, [T.FOREST]: SLOT.cliffLip.forest, [T.SNOW]: SLOT.cliffLip.snow,
  [T.ROCK]: SLOT.cliffLip.rock, [T.ROCK_LIGHT]: SLOT.cliffLip.rock, [T.ROAD]: SLOT.cliffLip.dry, [T.PAVE]: SLOT.cliffLip.rock,
  [T.TUNDRA]: SLOT.cliffLip2.tundra, [T.ICE]: SLOT.cliffLip2.ice, [T.ASH]: SLOT.cliffLip2.ash,
  [T.DUNE]: SLOT.cliffLip2.dune, [T.FIELD]: SLOT.cliffLip2.field,
};

export const CHUNK = 32;

/**
 * Material shared by every terrain chunk. On tile tops, each art pixel looks up its ground type at a
 * noise-jittered spot, so grass, sand, dirt and snow meet along ragged, organic edges (still on the pixel
 * grid) instead of square tile seams. Neighbours at a different height don't bleed across cliff edges, and
 * flagstones and crop fields keep their crisp borders. Cliff faces use their atlas slots as before.
 */
export function terrainMaterial(atlas, map) {
  const mat = new THREE.MeshLambertMaterial({ map: atlas.tex, vertexColors: true });
  // tile data: R = ground type, G = height in quarter units
  const { W, H } = map;
  const data = new Uint8Array(W * H * 4);
  for (let k = 0; k < W * H; k++) {
    data[k * 4] = map.type[k];
    data[k * 4 + 1] = Math.max(0, Math.min(255, Math.round(map.height[k] * 4 + 8)));
    data[k * 4 + 3] = 255;
  }
  const tiles = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tiles.magFilter = tiles.minFilter = THREE.NearestFilter;
  tiles.needsUpdate = true;
  const slots = [];
  for (let t = 0; t < 16; t++) slots.push(new THREE.Vector2(...(SLOT.top[t] ?? SLOT.top[T.GRASS])));
  const uniforms = {
    tTiles: { value: tiles },
    mapSize: { value: new THREE.Vector2(W, H) },
    atlasGrid: { value: new THREE.Vector2(atlas.cols, atlas.rows) },
    tilePx: { value: atlas.tile },
    slots: { value: slots },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTerr;\nvarying float vY;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTerr = vec3(position.x, position.z, normal.y);\nvY = position.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vTerr;
        varying float vY;
        uniform sampler2D tTiles;
        uniform vec2 mapSize, atlasGrid, slots[16];
        uniform float tilePx;
        float th(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(th(i), th(i + vec2(1, 0)), f.x), mix(th(i + vec2(0, 1)), th(i + vec2(1, 1)), f.x), f.y);
        }
        vec4 tileAt(vec2 t) { return texture2D(tTiles, (t + 0.5) / mapSize); }
        bool crisp(float t) { return t == 6.0 || t == 15.0; } // flagstones, crop fields`,
      )
      .replace(
        "#include <map_fragment>",
        `#ifdef USE_MAP
        if (vTerr.z > 0.9) {
          // the art pixel this fragment belongs to, the tile under it, and the tile its ground comes from
          // (near a natural edge the ground can belong to a neighbouring tile)
          vec2 q = (floor(vTerr.xy * tilePx) + 0.5) / tilePx;
          vec2 own = floor(q);
          vec4 me = tileAt(own);
          float fy = floor(max(0.0, vY * 4.0 + 8.0) + 0.5); // this ground's height, coded like the tile data
          if (abs(me.g * 255.0 - fy) > 0.5) {
            // the ground here belongs to a neighbouring tile: the nearest one at this height
            float bd = 9.0;
            for (int dj = -1; dj <= 1; dj++)
              for (int di = -1; di <= 1; di++) {
                vec2 c = own + vec2(float(di), float(dj));
                vec4 o = tileAt(c);
                float d = distance(q, c + 0.5) + (crisp(o.r * 255.0) ? 2.0 : 0.0);
                if (abs(o.g * 255.0 - fy) < 0.5 && d < bd) { bd = d; me = o; }
              }
          }
          vec2 n = vec2(vnoise(q * 1.7), vnoise(q * 1.7 + 31.7)) * 0.75 + vec2(vnoise(q * 4.1 + 7.3), vnoise(q * 4.1 + 19.1)) * 0.35 - 0.55;
          vec2 pick = floor(q + n);
          vec4 other = tileAt(pick);
          float t = me.r * 255.0;
          if (abs(other.g - me.g) < 0.001 && !crisp(t) && !crisp(other.r * 255.0) && all(greaterThanEqual(pick, vec2(0.0))) && all(lessThan(pick, mapSize)))
            t = other.r * 255.0;
          vec2 slot = slots[int(t + 0.5)];
          vec2 f = fract(q);
          if (th(own * 1.31) < 0.5) f.x = 1.0 - f.x; // mirrored variants hide the repeat
          vec2 uvA = vec2((slot.x + f.x) / atlasGrid.x, 1.0 - (slot.y + f.y) / atlasGrid.y);
          diffuseColor *= texture2D(map, uvA);
        } else {
          #include <map_fragment>
        }
        #else
        #include <map_fragment>
        #endif`,
      );
  };
  mat.customProgramCacheKey = () => "terrain-blend";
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
  // vertex buffers, grown as needed (6 vertices per quad)
  let cap = 4096, nv = 0;
  let pos = new Float32Array(cap * 3), nor = new Float32Array(cap * 3), uv = new Float32Array(cap * 2);
  let col = new Float32Array(cap * 3);
  const grow = () => {
    cap *= 2;
    const g3 = (a) => { const b = new Float32Array(cap * 3); b.set(a); return b; };
    const g2 = (a) => { const b = new Float32Array(cap * 2); b.set(a); return b; };
    pos = g3(pos); nor = g3(nor); col = g3(col); uv = g2(uv);
  };
  const { cols, rows, tile } = atlas;
  const aw = cols * tile, ah = rows * tile;
  const inset = 0.02; // in texels, against bleeding
  const u0 = [0, 0]; // the shader works out the ground texture from the world position: top uvs are unused
  const { W, H, height, type, biome } = map;

  function vert(p, t, n, shade) {
    const i3 = nv * 3, i2 = nv * 2;
    pos[i3] = p[0]; pos[i3 + 1] = p[1]; pos[i3 + 2] = p[2];
    nor[i3] = n[0]; nor[i3 + 1] = n[1]; nor[i3 + 2] = n[2];
    col[i3] = col[i3 + 1] = col[i3 + 2] = shade;
    uv[i2] = t[0]; uv[i2 + 1] = t[1];
    nv++;
  }
  // a quad from 4 corners (counter-clockwise seen from the front), uv per corner, normal, brightness
  function quad(a, b, c, d, uvs, n, shade) {
    if (nv + 6 > cap) grow();
    vert(a, uvs[0], n, shade); vert(b, uvs[1], n, shade); vert(c, uvs[2], n, shade);
    vert(a, uvs[0], n, shade); vert(c, uvs[2], n, shade); vert(d, uvs[3], n, shade);
  }
  function tri(a, b, c, n, shade) {
    if (nv + 3 > cap) grow();
    vert(a, u0, n, shade); vert(b, u0, n, shade); vert(c, u0, n, shade);
  }
  // atlas uv of (u, v) inside a slot, u/v in 0..1 with v from the top of the slot
  function suv([c, r], u, v) {
    return [(c * tile + inset + (tile - 2 * inset) * u) / aw, 1 - (r * tile + inset + (tile - 2 * inset) * v) / ah];
  }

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
      quad([x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0], [u0, u0, u0, u0], up, 1);
    }

  // a cliff wall along (A -> B) from `top` down to `bot`, facing normal n, its texture continuing along
  // the dominant axis; split where it crosses a tile border so each tile-width shows one cliff texture
  function wall(A, B, n, top, bot, lip, k, lowest, highest) {
    const ax = Math.abs(B[0] - A[0]) >= Math.abs(B[1] - A[1]) ? 0 : 1;
    const c0 = A[ax], c1 = B[ax];
    const lo = Math.min(c0, c1), hi = Math.max(c0, c1);
    const cut = Math.floor(lo + 1e-6) + 1;
    if (cut < hi - 1e-6) {
      const t = (cut - c0) / (c1 - c0);
      const M = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
      wall(A, M, n, top, bot, lip, k, lowest, highest);
      wall(M, B, n, top, bot, lip, k, lowest, highest);
      return;
    }
    const tileC = Math.floor((lo + hi) / 2);
    const fwd = c1 >= c0; // u grows from A to B as seen from outside
    let ua = fwd ? c0 - tileC : tileC + 1 - c0, ub = fwd ? c1 - tileC : tileC + 1 - c1;
    const t = type[k], basalt = biome[k] === 3;
    const other = Math.floor((ax ? A[0] : A[1]) * SUB + 0.5);
    const face = Math.round(n[0] * 2) + 5 * Math.round(n[2] * 2);
    let first = lip;
    for (let tp = top; tp > bot + 1e-4; ) {
      const bt = Math.max(bot, tp - 1);
      const frac = tp - bt;
      let s;
      if (first && LIP_FOR[t]) s = LIP_FOR[t];
      else if (basalt) s = SLOT.cliffBasalt;
      else s = t === T.SOIL || t === T.DUNE ? SLOT.cliffSoil : bt < 0.6 ? SLOT.cliffDark : SLOT.cliff;
      let pa = ua, pb = ub;
      if (hash2(tileC * 2 + ax, other, face * 31 + Math.round(tp * 2)) < 0.5) { pa = 1 - pa; pb = 1 - pb; }
      const uvs = [suv(s, pa, frac), suv(s, pb, frac), suv(s, pb, 0), suv(s, pa, 0)];
      const sh = 0.75 + 0.25 * Math.min(1, (tp - lowest) / Math.max(1, highest - lowest));
      quad([A[0], bt, A[1]], [B[0], bt, B[1]], [B[0], tp, B[1]], [A[0], tp, A[1]], uvs, n, sh);
      tp = bt;
      first = false;
    }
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
      if (lowest >= 0) quad([x0, lowest, z1], [x1, lowest, z1], [x1, lowest, z0], [x0, lowest, z0], [u0, u0, u0, u0], up, 1);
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
          tri([A[0], L, A[1]], [C[0], L, C[1]], [B[0], L, B[1]], up, 1); // corners run clockwise from above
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
  geo.setAttribute("uv", new THREE.BufferAttribute(uv.slice(0, nv * 2), 2));
  geo.setAttribute("color", new THREE.BufferAttribute(col.slice(0, nv * 3), 3));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

export function buildWater(map, tex) {
  // one big sheet; the river beds and sea floor sit beneath it, so it only shows over water tiles
  const geo = new THREE.PlaneGeometry(map.W + 40, map.H + 40, 1, 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate(map.W / 2, WATER_LEVEL, map.H / 2);
  // where the water laps at the land: a soft mask, high on water tiles that touch dry ground
  const { W, H } = map;
  const shore = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (!map.water[k]) continue;
      let dry = 0;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const ni = i + di, nj = j + dj;
          if (ni >= 0 && nj >= 0 && ni < W && nj < H && !map.water[nj * W + ni] && !map.bridge[nj * W + ni]) dry++;
        }
      shore[k * 4] = Math.min(255, dry * 70);
      shore[k * 4 + 3] = 255;
    }
  const shoreTex = new THREE.DataTexture(shore, W, H, THREE.RGBAFormat);
  shoreTex.magFilter = shoreTex.minFilter = THREE.LinearFilter;
  shoreTex.needsUpdate = true;
  const uniforms = {
    map: { value: tex },
    time: { value: 0 },
    tShore: { value: shoreTex },
    mapSize: { value: new THREE.Vector2(W, H) },
  };
  const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, opacity: 0.82, depthWrite: false });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.time = uniforms.time;
    shader.uniforms.tShore = uniforms.tShore;
    shader.uniforms.mapSize = uniforms.mapSize;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vWorldXZ;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWorldXZ = (modelMatrix * vec4(transformed,1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec2 vWorldXZ;
        uniform float time;
        uniform sampler2D tShore;
        uniform vec2 mapSize;
        float wh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.743); }`)
      .replace(
        "#include <map_fragment>",
        `
        // two layers of the pixel texture drifting against each other, snapped to the 16 px grid
        vec2 p = vWorldXZ * 0.5;
        vec2 a = floor((p + vec2(time * 0.05, time * 0.11)) * 32.0) / 32.0;
        vec2 b = floor((p * 0.75 + vec2(-time * 0.07, time * 0.04)) * 32.0) / 32.0;
        vec4 ca = texture2D(map, a);
        vec4 cb = texture2D(map, b);
        vec4 sampledDiffuseColor = vec4(max(ca.rgb, cb.rgb * 0.95), 1.0);
        diffuseColor *= sampledDiffuseColor;
        `,
      )
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
        {
          // on the 16 px grid: sun glints that twinkle on and off, and surf that breaks along the shore
          vec2 px = floor(vWorldXZ * 16.0);
          float g = wh(px);
          float tw = sin(time * (2.0 + g * 3.0) + g * 40.0);
          float glint = step(0.985, g) * smoothstep(0.6, 1.0, tw);
          float sh = texture2D(tShore, vWorldXZ / mapSize).r;
          float wave = sin(sh * 9.0 - time * 1.6 + wh(floor(vWorldXZ * 2.0)) * 2.0);
          float foam = step(0.35, sh) * step(0.55, wave + wh(px + 7.0) * 0.5) ;
          gl_FragColor.rgb += vec3(1.0, 0.96, 0.86) * glint * 1.6;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.92, 0.96, 1.0), foam * 0.75);
          gl_FragColor.a = max(gl_FragColor.a, foam * 0.9);
        }`,
      );
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.userData.uniforms = uniforms;
  mesh.renderOrder = 1;
  return mesh;
}
