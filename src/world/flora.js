// Trees, bushes, rocks and grass from the Blender kit (src/world/kit.js), instanced by the thousand.
// Each kind has a few modelled variants; every plant picks one, sways in the wind, casts and receives
// real shadows (cut out by the leaf cards' alpha) and stands at its own random turn.

import * as THREE from "three";
import { T, B, ROADS, nightAt, woodAt } from "./heightmap.js";
import { WATER_LEVEL, HOUSES } from "../config.js";
import { hash2 } from "../util/rng.js";
import { CHUNK } from "./terrainMesh.js";

function makeKind(name, { geo, sway, shadow }, atlas) {
  geo.computeBoundingBox();
  const h = Math.max(0.2, geo.boundingBox.max.y);
  const uniforms = { time: { value: 0 }, sway: { value: sway } };
  const mat = new THREE.MeshLambertMaterial({
    map: atlas, vertexColors: true, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide,
  });
  const swayChunk = `
    #include <begin_vertex>
    #ifdef USE_INSTANCING
      vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      float k = clamp(position.y / ${h.toFixed(3)}, 0.0, 1.0);
      float s = sin(time * 1.4 + ip.x * 0.7 + ip.z * 0.4) + 0.4 * sin(time * 3.1 + ip.z * 1.3);
      // leaves flutter on their own, a little, on top of the whole crown's sway
      float f = sin(time * 5.0 + position.x * 9.0 + position.z * 7.0 + ip.x) * 0.012 * k;
      transformed.x += s * sway * k * k + f;
      transformed.z += s * sway * 0.4 * k * k + f * 0.6;
    #endif
  `;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.time = uniforms.time;
    sh.uniforms.sway = uniforms.sway;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float time;\nuniform float sway;")
      .replace("#include <begin_vertex>", swayChunk);
    // the cards' normals describe the crown's shape: don't flip them on the back of a card
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""),
    );
  };
  mat.customProgramCacheKey = () => "plant-" + name;
  const mesh = new THREE.InstancedMesh(geo, mat, 1);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  // shadows cut out by the same alpha as the leaves
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas, alphaTest: 0.5 });
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.userData = { uniforms, name };
  return mesh;
}

// Every plant is placed once for the whole valley, bucketed by terrain chunk; only the buckets near Kael
// are copied into the instanced meshes, so a valley of a few hundred thousand plants costs a few thousand.
export function buildFlora(map, scene, kit, reach = 1) {
  // one instanced mesh per variant ("oak0", "oak1", ...); each kind lists its variants' ids
  const kinds = {};
  const variants = {};
  for (const [kind, list] of Object.entries(kit.kinds)) {
    variants[kind] = list.map((m) => m.name);
    for (const m of list) kinds[m.name] = makeKind(m.name, m, kit.atlas);
  }
  const names = Object.keys(kinds);
  const kindId = Object.fromEntries(names.map((n, i) => [n, i]));

  // ---- placement into per-chunk buckets: flat [x, y, z, scale (signed for flip), yaw (NaN: random)] ----
  const { W, H } = map;
  const CW = Math.ceil(W / CHUNK), CHh = Math.ceil(H / CHUNK);
  const buckets = names.map(() => Array.from({ length: CW * CHh }, () => []));
  /** Stand a model on the ground at (x, z). o: scale, flip, yaw, variant, y (a height of its own). */
  function put(kind, x, z, o = {}) {
    const vs = variants[kind];
    if (!vs || x < 0 || z < 0 || x >= W || z >= H) return;
    const c = Math.floor(z / CHUNK) * CW + Math.floor(x / CHUNK);
    const v = vs[o.variant >= 0 ? o.variant % vs.length : Math.floor(hash2(Math.floor(x * 13), Math.floor(z * 17), 23) * vs.length)];
    const scale = o.scale ?? 1;
    buckets[kindId[v]][c].push(x, o.y ?? map.heightAt(x, z), z, o.flip ? -scale : scale, o.yaw ?? NaN);
  }
  // big things keep their distance so crowns overlap but trunks don't stack
  const taken = new Uint8Array(W * H);
  function free(i, j, r) {
    for (let b = j - r; b <= j + r; b++) for (let a = i - r; a <= i + r; a++) if (map.inside(a, b) && taken[map.idx(a, b)]) return false;
    return true;
  }
  function claim(i, j, r) {
    for (let b = j - r; b <= j + r; b++) for (let a = i - r; a <= i + r; a++) if (map.inside(a, b)) taken[map.idx(a, b)] = 1;
  }
  const near = (u, v, cu, cv, rr) => Math.hypot(u - cu, v - cv) < rr;
  const STONE = { [B.COLD]: "Snow", [B.SNOW]: "Snow", [B.ASH]: "Dark", [B.DESERT]: "Red" };
  const roadNear = (x, z) => map.road[Math.round(z * 2) * map.FW + Math.round(x * 2)];
  const onBridge = (x, z, pad = 1.2) => map.bridges.some((br) => {
    const dx = x - br.x, dz = z - br.z;
    return Math.abs(dx * br.dx + dz * br.dz) < br.len / 2 + pad && Math.abs(-dx * br.dz + dz * br.dx) < br.width / 2 + 0.3;
  });
  function treeKind(u, v, b, r2) {
    if (b === B.COLD || b === B.SNOW) return r2 < 0.93 ? "snowPine" : "dead";
    if (b === B.ASH) return r2 < 0.7 ? "ember" : "dead";
    if (b === B.DESERT) return r2 < 0.9 ? "palm" : "cactus";
    if (nightAt(u, v) > 0.35) return r2 < 0.5 ? "cypress" : r2 < 0.85 ? "boreal" : "dead";
    if (near(u, v, 0.69, 0.87, 0.09)) return r2 < 0.6 ? "blossom" : r2 < 0.8 ? "birch" : "goldBush";
    if (near(u, v, 0.5, 0.54, 0.05)) return r2 < 0.65 ? "vine" : r2 < 0.85 ? "goldBush" : "gold";
    if (near(u, v, 0.73, 0.27, 0.08)) return r2 < 0.4 ? "pine" : r2 < 0.62 ? "gold" : r2 < 0.8 ? "goldBush" : "autumn";
    if (near(u, v, 0.41, 0.4, 0.08)) return r2 < 0.3 ? "oakVine" : r2 < 0.5 ? "pine" : r2 < 0.65 ? "lean" : r2 < 0.85 ? "gold" : "goldBush";
    if (woodAt(u, v) > 0.2) return r2 < 0.4 ? "oak" : r2 < 0.65 ? "boreal" : r2 < 0.8 ? "lean" : r2 < 0.92 ? "gold" : "bush";
    return r2 < 0.45 ? "pine" : r2 < 0.65 ? "gold" : r2 < 0.86 ? "goldBush" : "autumn";
  }
  const BRUSH_FOR = (t, b) =>
    b === B.COLD || b === B.SNOW ? "brush_frost" : b === B.ASH ? "brush_ash" : b === B.DESERT ? "brush_red" : t === T.GRASS ? "brush_green" : "brush_dry";

  // ---- ruins of the valley's old halls: a broken window wall, walls running off it, pillars ------------
  const houseDist = (x, z) => Math.min(...HOUSES.map((h) => Math.hypot(h.u * W - x, h.v * H - z)));
  const SITE = 38;
  for (let sj = 0; sj * SITE < H; sj++)
    for (let si = 0; si * SITE < W; si++) {
      let spot = null;
      for (let n = 0; n < 14 && !spot; n++) {
        const x = (si + 0.15 + hash2(si, sj, 200 + n) * 0.7) * SITE, z = (sj + 0.15 + hash2(si, sj, 230 + n) * 0.7) * SITE;
        if (x < 12 || z < 34 || x > W - 12 || z > H - 12 || houseDist(x, z) < 36) continue;
        let ok = true;
        for (let dz = -7; dz <= 7 && ok; dz += 1.75) for (let dx = -7; dx <= 7 && ok; dx += 1.75) {
          const k = map.idx(Math.floor(x + dx), Math.floor(z + dz));
          if (map.water[k] || map.type[k] === T.ROAD || map.solid[k] || map.type[k] === T.FIELD || map.slopeAt(x + dx, z + dz) > 0.55 || roadNear(x + dx, z + dz) < 2.5) ok = false;
        }
        if (ok) spot = [x, z];
      }
      if (!spot || hash2(si, sj, 260) > 0.75) continue;
      const [cx, cz] = spot;
      const yaw = [0, 0.35, -0.5, Math.PI / 2][Math.floor(hash2(si, sj, 261) * 4)];
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const stand = (kind, lx, lz, turn, variant, half) => {
        const x = cx + lx * c + lz * s, z = cz - lx * s + lz * c, a = yaw + turn;
        put(kind, x, z, { yaw: a, variant, scale: 1.15, y: map.heightAt(x, z) - 0.08 });
        for (let q = -half; q <= half; q += 0.4) {
          const px = x + Math.cos(a) * q * 1.15, pz = z - Math.sin(a) * q * 1.15;
          const k = map.idx(Math.floor(px), Math.floor(pz));
          map.solid[k] = 1;
          map.brush[k] = 0;
          taken[k] = 1;
        }
      };
      stand("ruinWindow", 0, -4.6, 0, 0, 1.7);
      stand("ruinWall", -2.4, -2.2, Math.PI / 2, Math.floor(hash2(si, sj, 262) * 3), 1.6);
      stand("ruinWall", 2.6, -1.6, Math.PI / 2, Math.floor(hash2(si, sj, 263) * 3), 1.6);
      stand("ruinPillar", -2.4, 1.6, 0, 0, 0);
      stand("ruinPillar", 2.6, 2.3, 0, hash2(si, sj, 264) < 0.5 ? 0 : 1, 0);
      if (hash2(si, sj, 265) < 0.6) stand("ruinWall", -2.6, 4.2, Math.PI / 2 + 0.1, 0, 1.4);
      stand("ruinPillar", 0.2, 3.9, 0, 1, 0);
      for (let n = 0; n < 5; n++) put("scrubWhite", cx + (hash2(si, n, 266) - 0.5) * 7, cz + (hash2(sj, n, 267) - 0.5) * 8, { scale: 0.9 });
      claim(Math.floor(cx), Math.floor(cz), 5);
    }

  // ---- stones along every waterline, shoulder to shoulder, and a few standing in the stream -------------
  for (let b = 2; b < H * 2 - 2; b++)
    for (let a = 2; a < W * 2 - 2; a++) {
      const y0 = map.field[b * map.FW + a];
      if (y0 < -0.75 || y0 > 0.85) continue;
      const i = a >> 1, j = b >> 1, k = j * W + i;
      if (map.solid[k]) continue;
      const x = a / 2 + (hash2(a, b, 301) - 0.5) * 0.42, z = b / 2 + (hash2(a, b, 302) - 0.5) * 0.42;
      const y = map.heightAt(x, z), bio = map.biome[k], r = hash2(a, b, 303);
      if (onBridge(x, z)) continue;
      const molten = map.lava[k] || map.lava[k + 1] || map.lava[k - 1] || map.lava[k + W] || map.lava[k - W];
      const kind = "rock" + (molten ? "Dark" : STONE[bio] ?? "");
      if (y > WATER_LEVEL - 0.16 && y < WATER_LEVEL + 0.24) {
        // rivers are walled with stones; the sea shore only in stretches
        const sea = !molten && !nearRiver(i, j);
        const keep = sea ? 0.55 * hash2(a >> 4, b >> 4, 304) : bio === B.DESERT ? 0.6 : 0.92;
        if (r < keep * 0.75) put(kind, x, z, { scale: 0.5 + hash2(a, b, 305) ** 2 * 0.62, y: Math.max(y, WATER_LEVEL - 0.1) - 0.04, flip: r < keep / 3 });
      } else if (y <= WATER_LEVEL - 0.35 && r < 0.012 && !map.lava[k]) put(kind, x, z, { scale: 0.7 + hash2(a, b, 306) * 0.4, y: WATER_LEVEL - 0.42, variant: [0, 2, 5][a % 3] });
      else if (y >= WATER_LEVEL + 0.3 && r < 0.12 && nearRiver(i, j)) put(kind, x, z, { scale: 0.45 + hash2(a, b, 307) * 0.4, flip: a % 2 === 0 });
      if (bio === B.DESERT && y > WATER_LEVEL + 0.1 && !molten) {
        // an oasis: the river's edge is the one green thing in the dunes
        const g = hash2(a, b, 308);
        if (g < 0.34) put("bush", x, z, { scale: 0.45 + g });
        else if (g < 0.5) put("brush_green", x, z, { scale: 0.6 });
        else if (g < 0.56) put("scrubPink", x, z);
      }
    }
  function nearRiver(i, j) {
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if (map.inside(i + di, j + dj)) { const w = map.water[map.idx(i + di, j + dj)]; if (w === 1 || w === 3) return true; }
    return false;
  }

  // ---- everything else, tile by tile ---------------------------------------------------------------------
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (map.water[k] || map.solid[k]) continue;
      const t = map.type[k], b = map.biome[k];
      if (t === T.PAVE || t === T.ROAD || t === T.FIELD) continue;
      const r = hash2(i, j, 1), r2 = hash2(i, j, 2), r3 = hash2(i, j, 3), r4 = hash2(i, j, 4);
      const x = i + 0.25 + r2 * 0.5, z = j + 0.3 + r3 * 0.5;
      const u = i / W, v = j / H;
      if (onBridge(x, z, 3) || roadNear(x, z) < 1.5) continue;
      const h = map.heightAt(x, z);
      if (h < WATER_LEVEL + 0.25) continue;
      const f = map.forest[k], flip = r3 < 0.5, st = STONE[b] ?? "";
      const cold = b === B.COLD || b === B.SNOW, warm = !cold && b !== B.ASH && b !== B.DESERT;

      // steep ground breaks out in crags: whole flanks of standing stone
      const slope = map.slopeAt(x, z);
      if (slope > 0.62) {
        if (free(i, j, slope > 1.1 ? 0 : 1) && r < 0.35 + slope * 0.5) {
          put("crag" + st, x, z, { scale: 0.56 + Math.min(0.9, slope * 0.4) + r4 * 0.3, y: h - Math.min(1, slope * 0.55), flip });
          claim(i, j, 1);
          map.solid[k] = 1;
          map.brush[k] = 0;
        } else if (r2 < 0.3) put("rock" + st, x, z, { scale: 0.9 + r4 * 0.7, y: h - 0.2, flip });
        continue;
      }
      if (map.brush[k]) {
        // shrubbery: two clumps of tall grass per tile, and nothing else
        const kind = BRUSH_FOR(t, b);
        put(kind, i + 0.3 + r * 0.15, j + 0.35 + r2 * 0.1, { scale: 0.85 + r3 * 0.2, flip });
        put(kind, i + 0.7 - r3 * 0.15, j + 0.8 + r * 0.1, { scale: 0.8 + r2 * 0.2, flip: !flip });
        continue;
      }
      // outcrops: huddles of standing stones out in the open, often a few together
      const out = hash2(i >> 3, j >> 3, 11);
      if (out < 0.16 && f < 0.5 && r4 < 0.05 && free(i, j, 1)) {
        const big = hash2(i, j, 12) < 0.3;
        put((big ? "crag" : "cairn") + st, x, z, { scale: big ? 0.62 + r2 * 0.2 : 0.85 + r2 * 0.45, flip });
        claim(i, j, 1);
        map.solid[k] = 1;
        continue;
      }
      if (f > 0 && r >= f * 0.7 && r < f * 0.7 + 0.04 && warm) {
        // the forest floor between the trees: stumps, fallen logs, mushrooms
        const pick = hash2(i, j, 7);
        put(pick < 0.3 ? "stump" : pick < 0.55 ? "log" : "mushroom", x, z, { scale: 0.85 + r2 * 0.3, flip });
      }
      if (f > 0 && r < f * 0.7 && free(i, j, 1)) {
        const kind = treeKind(u, v, b, r2);
        put(kind, x, z, { scale: 0.85 + r3 * 0.35, flip });
        claim(i, j, kind === "bush" || kind === "goldBush" || kind === "cactus" || kind === "vine" ? 0 : 1);
        continue;
      }
      if (h > 3 && r < 0.03) put("rock" + st, x, z, { scale: 0.8 + r2 * 0.6, flip });
      if (b === B.DESERT) {
        if (r < 0.011 && free(i, j, 1)) { put("palm", x, z, { scale: 0.85 + r2 * 0.4, flip }); claim(i, j, 1); }
        else if (r < 0.016) put("cactus", x, z, { scale: 0.6 + r2 * 0.4 });
        else if (r < 0.022) put("scrub", x, z, { scale: 0.8 });
        continue;
      }
      // little flowering shrubs, in loose drifts
      const drift = hash2(i >> 2, j >> 2, 13);
      if (drift < 0.12 && r4 < 0.28) {
        const pick = hash2(i >> 2, j >> 2, 14);
        const kind = b === B.ASH ? "scrubPink" : cold ? (pick < 0.5 ? "scrubRose" : "scrubPink") : pick < 0.5 ? "scrubWhite" : pick < 0.8 ? "scrubViolet" : "scrubRose";
        put(kind, x, z, { scale: 0.8 + r2 * 0.5, flip });
      }
      if (cold) {
        if (r2 < 0.012) put("tuftFrost", x, z);
        continue;
      }
      if (b === B.ASH) continue;
      if ((t === T.GRASS || t === T.FOREST) && r2 < 0.1) put("tuft", i + r * 0.9 + 0.05, j + r3 * 0.9 + 0.05, { flip });
      if ((t === T.GRASS_DRY || t === T.SOIL) && r2 < 0.08) put("tuftDry", i + r * 0.9 + 0.05, j + r3 * 0.9 + 0.05, { flip });
      if (r3 < 0.006 && t !== T.SAND) put(woodAt(u, v) > 0.2 ? "bush" : "goldBush", x, z, { scale: 0.8, flip });
      if (t === T.GRASS || t === T.GRASS_DRY || t === T.FOREST) {
        // wildflowers in meadows: patches a few tiles across, one colour to a patch
        const pi = Math.floor(i / 5), pj = Math.floor(j / 5);
        if (hash2(i, j, 92) < (hash2(pi, pj, 91) < 0.14 ? 0.3 : 0.008))
          put("flowers", i + 0.2 + hash2(i, j, 93) * 0.6, j + 0.2 + hash2(i, j, 94) * 0.6, { scale: 0.75 + r * 0.3, flip, variant: Math.floor(hash2(pi, pj, 95) * 4) });
      }
    }

  // ---- split-rail fences: round the crop fields, and along stretches of road ------------------------------
  const clearFor = (x, z) => {
    const i = Math.floor(x), j = Math.floor(z);
    if (!map.inside(i, j)) return false;
    const k = map.idx(i, j), t = map.type[k];
    return !map.water[k] && !map.solid[k] && !map.brush[k] && !taken[k] && t !== T.PAVE && t !== T.ROAD && t !== T.FIELD && map.slopeAt(x, z) < 0.45;
  };
  for (let j = 1; j < H - 1; j++)
    for (let i = 1; i < W - 1; i++) {
      if (map.type[j * W + i] !== T.FIELD) continue;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (map.type[map.idx(i + di, j + dj)] === T.FIELD || !clearFor(i + 0.5 + di, j + 0.5 + dj)) continue;
        if (hash2(i * 2 + di, j * 2 + dj, 71) < 0.1) continue; // a gap now and then
        put("fence", i + 0.5 + di * 0.5, j + 0.5 + dj * 0.5, { yaw: di ? Math.PI / 2 : 0, variant: (i + j) & 1 });
      }
    }
  ROADS.forEach((road, ri) => {
    for (let s = 0; s + 1 < road.length; s++) {
      const ax = road[s][0] * W, az = road[s][1] * H, bx = road[s + 1][0] * W, bz = road[s + 1][1] * H;
      const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, yaw = -Math.atan2(dz, dx);
      for (let q = 1; q < L - 1; q++) {
        const run = Math.floor(q / 9), side = hash2(run, ri * 31 + s, 72) < 0.5 ? -1 : 1;
        if (hash2(run, ri * 31 + s, 73) > 0.24) continue;
        const x = ax + dx * q - dz * side * 2.3, z = az + dz * q + dx * side * 2.3;
        if (clearFor(x, z) && !onBridge(x, z, 3) && roadNear(x, z) > 1.9) put("fence", x, z, { yaw, variant: q & 1 });
      }
    }
  });

  // capacity: enough for the densest ACTIVE_MAX chunks of each kind
  const ACTIVE_MAX = Math.ceil(20 * reach * reach);
  const group = new THREE.Group();
  names.forEach((n, id) => {
    const counts = buckets[id].map((a) => a.length / 5).sort((a, b) => b - a);
    const cap = Math.max(1, counts.slice(0, ACTIVE_MAX).reduce((a, b) => a + b, 0));
    const mesh = kinds[n];
    resize(mesh, cap);
    group.add(mesh);
  });
  function resize(mesh, cap) {
    // InstancedMesh was made with room for one: swap in the real buffer
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
  }
  scene.add(group);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);

  let clear = null;
  let activeKey = "";
  return {
    group,
    /** Fill the instanced meshes with the plants of these chunks (chunk index = cj * CW + ci). */
    /** Keep a box of ground bare (a battlefield), or null to grow it back. Applied on the next setActive. */
    setClear(box) {
      clear = box;
      activeKey = null;
    },
    setActive(chunks) {
      const key = chunks.join(",");
      if (key === activeKey) return;
      activeKey = key;
      names.forEach((n, id) => {
        const mesh = kinds[n];
        const cap = mesh.instanceMatrix.count;
        let c = 0;
        for (const ch of chunks) {
          const a = buckets[id][ch];
          for (let p = 0; p < a.length && c < cap; p += 5, c++) {
            const x = a[p], y = a[p + 1], z = a[p + 2], sc = a[p + 3], scale = Math.abs(sc), yaw = a[p + 4];
            if (clear && x > clear.x0 && x < clear.x1 && z > clear.z0 && z < clear.z1) { c--; continue; }
            // each plant at its own turn and a little size variety; the sign of the scale picks a mirror
            q.setFromAxisAngle(yAxis, Number.isNaN(yaw) ? hash2(Math.floor(x * 97), Math.floor(z * 89), 17) * Math.PI * 2 : yaw);
            s.set(scale, scale * (sc < 0 ? 0.92 : 1.05), scale);
            m.compose(v.set(x, y, z), q, s);
            mesh.setMatrixAt(c, m);
          }
        }
        mesh.count = c;
        mesh.instanceMatrix.needsUpdate = true;
      });
    },
    update(t) {
      for (const mesh of Object.values(kinds)) mesh.userData.uniforms.time.value = t;
    },
  };
}
