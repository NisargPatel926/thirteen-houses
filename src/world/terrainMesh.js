// Turns the tile grid into a diorama: one textured quad per tile top, and stacked rock faces wherever a
// tile stands above its neighbour. Plus an animated water sheet.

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
      .replace("#include <common>", "#include <common>\nvarying vec3 vTerr;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTerr = vec3(position.x, position.z, normal.y);");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vTerr;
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
          // the art pixel this fragment belongs to, and the tile it sits on
          vec2 q = (floor(vTerr.xy * tilePx) + 0.5) / tilePx;
          vec2 own = floor(q);
          vec4 me = tileAt(own);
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

/** The diorama mesh for one CHUNK x CHUNK block of tiles (ci, cj in chunk units). */
export function buildTerrainChunk(map, atlas, mat, ci, cj) {
  const pos = [], nor = [], uv = [], col = [];
  const { cols, rows, tile } = atlas;
  const aw = cols * tile, ah = rows * tile;
  const inset = 0.02; // in texels, against bleeding

  function slotUV([c, r], u0, v0, u1, v1, flipX = false) {
    // u/v in 0..1 inside the slot; atlas v runs top-down in the canvas, three's runs bottom-up
    const x0 = (c * tile + inset + (tile - 2 * inset) * u0) / aw;
    const x1 = (c * tile + inset + (tile - 2 * inset) * u1) / aw;
    const y0 = 1 - (r * tile + inset + (tile - 2 * inset) * v0) / ah;
    const y1 = 1 - (r * tile + inset + (tile - 2 * inset) * v1) / ah;
    return flipX ? [x1, y0, x0, y1] : [x0, y0, x1, y1];
  }

  // a quad from 4 corners (counter-clockwise seen from the front), uv rect, normal, brightness
  function quad(a, b, c, d, [x0, y0, x1, y1], n, shade = 1) {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    uv.push(x0, y1, x1, y1, x1, y0, x0, y1, x1, y0, x0, y0);
    for (let k = 0; k < 6; k++) { nor.push(...n); col.push(shade, shade, shade); }
  }

  const { W, H, height, type, biome } = map;
  const sides = [
    [0, 1, [0, 0, 1]],
    [-1, 0, [-1, 0, 0]],
    [1, 0, [1, 0, 0]],
    [0, -1, [0, 0, -1]],
  ];
  const i0 = ci * CHUNK, j0 = cj * CHUNK;
  const i1 = Math.min(W, i0 + CHUNK), j1 = Math.min(H, j0 + CHUNK);
  for (let j = j0; j < j1; j++)
    for (let i = i0; i < i1; i++) {
      const k = j * W + i;
      const h = height[k];
      const t = type[k];
      // top: mirror variants so tiling doesn't show
      const r = hash2(i, j, 99);
      const slot = SLOT.top[t] ?? SLOT.top[T.GRASS];
      const shade = 0.94 + hash2(i, j, 5) * 0.08;
      quad([i, h, j + 1], [i + 1, h, j + 1], [i + 1, h, j], [i, h, j], slotUV(slot, 0, 0, 1, 1, r < 0.5), [0, 1, 0], shade);

      // sides toward lower neighbours, stacked in 1-unit bands from the top so the texture keeps its scale
      const basalt = biome[k] === 3;
      for (const [di, dj, n] of sides) {
        const ni = i + di, nj = j + dj;
        const nh = ni < 0 || nj < 0 || ni >= W || nj >= H ? -1 : height[nj * W + ni];
        if (nh >= h) continue;
        let top = h;
        let first = true;
        while (top > nh + 1e-4) {
          const bot = Math.max(nh, top - 1);
          const frac = top - bot;
          let s;
          if (first && LIP_FOR[t]) s = LIP_FOR[t];
          else if (basalt) s = SLOT.cliffBasalt;
          else s = t === T.SOIL || t === T.DUNE ? SLOT.cliffSoil : bot < 0.6 ? SLOT.cliffDark : SLOT.cliff;
          const flip = hash2(i * 3 + di, j * 3 + dj, Math.round(top * 2)) < 0.5;
          const uvr = slotUV(s, 0, 0, 1, frac, flip);
          let a, b, c, d;
          if (dj === 1) { a = [i, bot, j + 1]; b = [i + 1, bot, j + 1]; c = [i + 1, top, j + 1]; d = [i, top, j + 1]; }
          else if (dj === -1) { a = [i + 1, bot, j]; b = [i, bot, j]; c = [i, top, j]; d = [i + 1, top, j]; }
          else if (di === -1) { a = [i, bot, j]; b = [i, bot, j + 1]; c = [i, top, j + 1]; d = [i, top, j]; }
          else { a = [i + 1, bot, j + 1]; b = [i + 1, bot, j]; c = [i + 1, top, j]; d = [i + 1, top, j + 1]; }
          // faces lower down get a little darker: reads as depth and ambient occlusion
          const sh = 0.75 + 0.25 * Math.min(1, (top - nh) / Math.max(1, h - nh));
          quad(a, b, c, d, uvr, n, sh);
          top = bot;
          first = false;
        }
      }
    }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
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
