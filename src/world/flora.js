// Trees, bushes, rocks and grass from the Blender kit (src/world/kit.js), instanced by the thousand.
// Each kind has a few modelled variants; every plant picks one, sways in the wind, casts and receives
// real shadows (cut out by the leaf cards' alpha) and stands at its own random turn.

import * as THREE from "three";
import { T, B } from "./heightmap.js";
import { WATER_LEVEL } from "../config.js";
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

  // ---- placement into per-chunk buckets: flat [x, y, z, scale(signed for flip)] -------------------
  const { W, H } = map;
  const CW = Math.ceil(W / CHUNK), CHh = Math.ceil(H / CHUNK);
  const buckets = names.map(() => Array.from({ length: CW * CHh }, () => []));
  function put(kind, x, y, z, scale = 1, flip = false, wet = false, yaw = NaN, variant = -1) {
    // near a natural edge the ground under the plant may belong to the next tile over: sit on it,
    // and skip plants that would stand in the water (bank boulders may: they sit half in it)
    const i = Math.floor(x), j = Math.floor(z);
    if (map.inside(i, j) && !map.uniformTile(i, j)) {
      const s = map.surfaceSrc(x, z);
      if (map.water[s] && !wet) return;
      y = map.water[s] ? Math.max(map.height[s], WATER_LEVEL - 0.15) : map.height[s];
    }
    const c = Math.floor(z / CHUNK) * CW + Math.floor(x / CHUNK);
    const vs = variants[kind];
    if (!vs) return;
    const v = vs[variant >= 0 ? variant % vs.length : Math.floor(hash2(Math.floor(x * 13), Math.floor(z * 17), 23) * vs.length)];
    buckets[kindId[v]][c].push(x, y, z, flip ? -scale : scale, yaw);
  }
  // big trees keep their distance so crowns overlap but trunks don't stack
  const taken = new Uint8Array(W * H);
  function free(i, j, r) {
    for (let b = j - r; b <= j + r; b++) for (let a = i - r; a <= i + r; a++) if (map.inside(a, b) && taken[map.idx(a, b)]) return false;
    return true;
  }
  function claim(i, j, r) {
    for (let b = j - r; b <= j + r; b++) for (let a = i - r; a <= i + r; a++) if (map.inside(a, b)) taken[map.idx(a, b)] = 1;
  }
  const near = (u, v, cu, cv, rr) => Math.hypot(u - cu, v - cv) < rr;
  function treeKind(u, v, b, r2) {
    if (b === B.COLD || b === B.SNOW) return r2 < 0.6 ? "snowPine" : r2 < 0.94 ? "boreal" : "dead";
    if (b === B.ASH) return r2 < 0.75 ? "dead" : "scrub";
    if (b === B.DESERT) return r2 < 0.5 ? "cactus" : "scrub";
    if (near(u, v, 0.38, 0.83, 0.07)) return "cypress";
    if (near(u, v, 0.69, 0.87, 0.09)) return r2 < 0.6 ? "blossom" : "birch";
    if (near(u, v, 0.5, 0.54, 0.05)) return r2 < 0.75 ? "vine" : "lean";
    if (near(u, v, 0.73, 0.27, 0.08)) return r2 < 0.3 ? "pine" : r2 < 0.75 ? "autumn" : "autumnLean";
    if (near(u, v, 0.41, 0.4, 0.08)) return r2 < 0.4 ? "oakVine" : r2 < 0.7 ? "oak" : r2 < 0.85 ? "lean" : "birch";
    if (near(u, v, 0.76, 0.43, 0.11)) return r2 < 0.35 ? "pine" : r2 < 0.65 ? "oak" : r2 < 0.85 ? "birch" : "lean";
    if (near(u, v, 0.9, 0.2, 0.1)) return r2 < 0.8 ? "boreal" : "birch";
    return r2 < 0.25 ? "pine" : r2 < 0.45 ? "oak" : r2 < 0.6 ? "birch" : r2 < 0.72 ? "lean" : "bush";
  }
  const BRUSH_FOR = (t, b) =>
    b === B.COLD || b === B.SNOW ? "brush_frost" : b === B.ASH ? "brush_ash" : b === B.DESERT ? "brush_red" : t === T.GRASS_DRY || t === T.SOIL ? "brush_dry" : "brush_green";

  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (map.water[k] || map.solid[k] || map.bridge[k]) continue;
      const h = map.height[k], t = map.type[k], b = map.biome[k];
      if (t === T.PAVE || t === T.ROAD || t === T.FIELD) continue;
      const r = hash2(i, j, 1), r2 = hash2(i, j, 2), r3 = hash2(i, j, 3);
      const x = i + 0.25 + r2 * 0.5, z = j + 0.3 + r3 * 0.5;
      const u = i / W, v = j / H;
      const f = map.forest[k];
      const flip = r3 < 0.5;
      // boulders line the banks of rivers, lakes and the sea, leaning out over the water
      let wx = 0, wz = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di, nj = j + dj;
        if (map.inside(ni, nj) && map.water[map.idx(ni, nj)] && !map.bridge[map.idx(ni, nj)]) { wx += di; wz += dj; }
      }
      if ((wx || wz) && t !== T.ICE) {
        const stone = b === B.SNOW || b === B.COLD ? "rockPale" : b === B.ASH ? "rockDark" : "rock";
        const n = r < 0.55 ? 2 : r < 0.85 ? 1 : 0;
        for (let e = 0; e < n; e++) {
          const along = hash2(i, j, 30 + e) - 0.5;
          const bx = i + 0.5 + wx * 0.42 + (wz ? along * 0.9 : (hash2(i, j, 40 + e) - 0.5) * 0.3);
          const bz = j + 0.5 + wz * 0.42 + (wx ? along * 0.9 : (hash2(i, j, 41 + e) - 0.5) * 0.3);
          put(stone, bx, h, bz, 0.85 + hash2(i, j, 50 + e) * 0.7, e % 2 === 0, true);
        }
        // and pebbles all along the waterline, so the banks read as one continuous rocky edge
        for (let e = 0; e < 3; e++) {
          const along = (e + hash2(i, j, 60 + e)) / 3 - 0.5;
          const px = i + 0.5 + wx * 0.36 + (wz ? along : (hash2(i, j, 63 + e) - 0.5) * 0.5);
          const pz = j + 0.5 + wz * 0.36 + (wx ? along : (hash2(i, j, 66 + e) - 0.5) * 0.5);
          put(stone, px, h, pz, 0.28 + hash2(i, j, 69 + e) * 0.2, e % 2 === 1, true);
        }
        if (r2 < 0.4) continue;
      }
      if (map.brush[k]) {
        // shrubbery: two clumps of tall grass per tile, and nothing else
        const kind = BRUSH_FOR(t, b);
        put(kind, i + 0.3 + r * 0.15, h, j + 0.35 + r2 * 0.1, 0.95 + r3 * 0.15, flip);
        put(kind, i + 0.7 - r3 * 0.15, h, j + 0.8 + r * 0.1, 0.9 + r2 * 0.15, !flip);
        continue;
      }
      const warm = b !== B.COLD && b !== B.SNOW && b !== B.ASH && b !== B.DESERT;
      if (f > 0 && r >= f * 0.7 && r < f * 0.7 + 0.07 && warm) {
        // the forest floor between the trees: stumps, fallen logs, mushrooms
        const pick = hash2(i, j, 7);
        if (pick < 0.3) put("stump", x, h, z, 0.85 + r2 * 0.3, flip);
        else if (pick < 0.55) put("log", x, h, z, 0.8 + r2 * 0.3, flip);
        else put("mushroom", x, h, z, 1 + r2 * 0.4, flip);
      }
      if (f > 0 && r < f * 0.7 && free(i, j, 1)) {
        const kind = treeKind(u, v, b, r2);
        put(kind, x, h, z, 0.9 + r3 * 0.2, flip);
        claim(i, j, kind === "bush" || kind === "scrub" || kind === "cactus" ? 0 : 1);
        continue;
      }
      if ((t === T.ROCK || t === T.ROCK_LIGHT) && r < 0.05) put(b === B.SNOW ? "rockPale" : b === B.ASH ? "rockDark" : "rock", x, h, z, 0.8 + r2 * 0.6, flip);
      else if ((t === T.SNOW || t === T.TUNDRA) && r < 0.015) put("rockPale", x, h, z, 0.7 + r2 * 0.5, flip);
      else if (t === T.ASH && r < 0.03) put("rockDark", x, h, z, 0.7 + r2 * 0.6, flip);
      else if (t === T.DUNE && r < 0.008) put(r2 < 0.4 ? "cactus" : "scrub", x, h, z, 0.9, flip);
      if (t === T.SNOW || t === T.ICE) continue;
      if (h > 3.5 && t !== T.GRASS && b !== B.DESERT && r < 0.02 && free(i, j, 1)) {
        put(b === B.ASH ? "dead" : b === B.COLD || b === B.SNOW ? "snowPine" : "pine", x, h, z, 0.85, flip);
        claim(i, j, 1);
      }
      const tx = i + r * 0.9 + 0.05, tz = j + r3 * 0.9 + 0.05;
      if ((t === T.GRASS || t === T.FOREST) && r2 < 0.28) put("tuft", tx, h, tz, 1, r < 0.5);
      if ((t === T.GRASS_DRY || t === T.SOIL) && r2 < 0.16) put("tuftDry", tx, h, tz, 1, r < 0.5);
      if (t === T.TUNDRA && r2 < 0.22) put("tuftFrost", tx, h, tz, 1, r < 0.5);
      if (t === T.ASH && r2 < 0.03) put("tuftDry", tx, h, tz, 0.8, r < 0.5);
      if ((t === T.GRASS || t === T.GRASS_DRY) && r3 < 0.012) put("bush", x, h, z, 0.9, flip);
      // wildflowers in meadows: patches a few tiles across, one colour to a patch
      if ((t === T.GRASS || t === T.GRASS_DRY || t === T.FOREST) && warm) {
        const pi = Math.floor(i / 5), pj = Math.floor(j / 5);
        const meadow = hash2(pi, pj, 91);
        const dense = meadow < 0.35 ? 0.45 : 0.04;
        if (hash2(i, j, 92) < dense) {
          const fx = i + 0.2 + hash2(i, j, 93) * 0.6, fz = j + 0.2 + hash2(i, j, 94) * 0.6;
          const colour = t === T.GRASS_DRY ? 1 : Math.floor(hash2(pi, pj, 95) * 4);
          put("flowers", fx, h, fz, 0.9 + r * 0.4, flip, false, NaN, colour);
        }
      }
      if (t === T.SAND && r < 0.02 && h > WATER_LEVEL) put("rock", x, h, z, 0.6, flip);
    }

  // split-rail fences round the fields, and along stretches of road through grassland
  const typeAt = (i, j) => (map.inside(i, j) ? map.type[map.idx(i, j)] : -1);
  const openGround = (i, j) => {
    if (!map.inside(i, j)) return false;
    const k = map.idx(i, j);
    if (map.water[k] || map.solid[k] || map.bridge[k] || map.brush[k]) return false;
    const t = map.type[k];
    return t === T.GRASS || t === T.GRASS_DRY || t === T.SOIL || t === T.FOREST;
  };
  const fenceAt = (i, j, di, dj) => {
    // the edge between tile (i, j) and its neighbour (i + di, j + dj)
    const x = i + 0.5 + di * 0.5, z = j + 0.5 + dj * 0.5;
    const h = Math.max(map.height[map.idx(i, j)], map.height[map.idx(i + di, j + dj)]);
    if (Math.abs(map.height[map.idx(i, j)] - map.height[map.idx(i + di, j + dj)]) > 0.3) return;
    put("fence", x, h, z, 1, false, false, di ? Math.PI / 2 : 0, (i + j) & 1);
  };
  for (let j = 1; j < H - 1; j++)
    for (let i = 1; i < W - 1; i++) {
      const t = map.type[j * W + i];
      if (t !== T.FIELD && t !== T.ROAD) continue;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di, nj = j + dj;
        if (!openGround(ni, nj)) continue;
        if (t === T.FIELD) {
          if (hash2(i * 2 + di, j * 2 + dj, 71) < 0.1) continue; // a gap now and then
          fenceAt(i, j, di, dj);
        } else {
          if (typeAt(ni, nj) === T.FIELD) continue;
          // a fenced stretch of road: whole runs of about eight tiles, one side at a time
          const keep = di ? hash2(Math.floor(j / 8), i * 4 + di + 1, 72) : hash2(Math.floor(i / 8), j * 4 + dj + 2, 73);
          if (keep > 0.22) continue;
          if (map.height[map.idx(i, j)] > 6) continue;
          fenceAt(i, j, di, dj);
        }
      }
    }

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
