// Trees, bushes, rocks and grass tufts as camera-facing pixel billboards, instanced by the thousand.
// They sway a little in the wind (snapped to the pixel grid) and cast real shadows.

import * as THREE from "three";
import { Pix, pixelTexture } from "./textures.js";
import { T, B } from "./heightmap.js";
import { PX, WATER_LEVEL } from "../config.js";
import { hash2 } from "../util/rng.js";
import { broadTree, leaningTree, birchTree, pineTree, cypressTree, bushSprite, deadTree, scrubSprite, cactusSprite, tallGrass, RAMPS, BRUSH_RAMPS } from "./trees.js";
import { CHUNK } from "./terrainMesh.js";

const OUT = "#14100c";

// shade a blob: each pixel's tone from how much it faces the upper-left light
function blob(p, circles, ramp, seed, dither = 0.18) {
  const L = [-0.6, -0.8];
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  for (const [cx, cy, r] of circles) {
    minX = Math.min(minX, cx - r); maxX = Math.max(maxX, cx + r);
    minY = Math.min(minY, cy - r); maxY = Math.max(maxY, cy + r);
  }
  for (let y = Math.floor(minY); y <= maxY; y++)
    for (let x = Math.floor(minX); x <= maxX; x++) {
      let best = null;
      for (const c of circles) {
        const dx = x + 0.5 - c[0], dy = y + 0.5 - c[1];
        const d = Math.hypot(dx, dy) / c[2];
        if (d <= 1 && (!best || d < best.d)) best = { d, dx: dx / c[2], dy: dy / c[2] };
      }
      if (!best) continue;
      const lit = -(best.dx * L[0] + best.dy * L[1]) * 0.8 + (1 - best.d) * 0.4;
      let tone = lit + (hash2(x, y, seed) - 0.5) * dither * 2;
      // leaf clumps: little crescents of highlight
      if (hash2(x >> 1, y >> 1, seed + 3) < 0.12) tone += 0.25;
      const n = ramp.length;
      const k = Math.max(0, Math.min(n - 1, Math.floor((tone + 0.55) * n * 0.75)));
      p.set(x, y, ramp[k]);
    }
}

function trunk(p, x, y0, y1, w = 3) {
  for (let y = y0; y <= y1; y++) {
    p.set(x, y, "#7a5434");
    for (let k = 1; k < w - 1; k++) p.set(x + k, y, "#5a3a22");
    p.set(x + w - 1, y, "#3a2416");
  }
  p.set(x - 1, y1, "#3a2416");
  p.set(x + w, y1, "#3a2416");
}

function rock(seed, R = ["#3a2c28", "#54403a", "#6e564c", "#8a6e60", "#a88a78"]) {
  const p = new Pix(18, 14);
  blob(p, [[9, 8, 6], [5, 10, 4], [13, 10, 4]], R, seed, 0.1);
  p.outline(0, 0, 18, 14, OUT);
  return p.flush();
}

function tuft(seed, ramp) {
  const p = new Pix(10, 8);
  for (let b = 0; b < 5; b++) {
    const x = 1 + b * 2, h = 3 + Math.floor(hash2(b, 0, seed) * 4);
    for (let y = 0; y < h; y++) p.set(x + (y > h / 2 && b % 2 ? 1 : 0), 7 - y, ramp[Math.min(ramp.length - 1, 1 + Math.floor((y / h) * (ramp.length - 1)))]);
  }
  return p.flush();
}

function makeKind(name, c, opts = {}) {
  const count = 1;
  const tex = pixelTexture(c);
  const w = c.width / PX, h = c.height / PX;
  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(0, h / 2 - (opts.sink ?? 0.06), 0);
  const uniforms = { time: { value: 0 }, sway: { value: opts.sway ?? 0.05 } };
  const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  const swayChunk = `
    #include <begin_vertex>
    #ifdef USE_INSTANCING
      vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      float k = clamp(position.y / ${h.toFixed(3)}, 0.0, 1.0);
      float s = sin(time * 1.6 + ip.x * 0.7 + ip.z * 0.4) * sway * k * k;
      transformed.x += floor(s * ${PX}.0 + 0.5) / ${PX}.0;
    #endif
  `;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.time = uniforms.time;
    sh.uniforms.sway = uniforms.sway;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float time;\nuniform float sway;")
      .replace("#include <begin_vertex>", swayChunk);
    // mirrored instances are back-facing: keep their normal facing the camera so they light the same
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0"),
    );
  };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.customDepthMaterial = depth;
  mesh.castShadow = opts.castShadow === true;
  mesh.receiveShadow = false;
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.userData = { uniforms, name };

  // ground shadow: the same silhouette laid flat and stretched away from the sun, drawn as a
  // translucent decal so it reads clearly in the fixed camera (billboards cast thin shadow-map slivers)
  if (opts.decal !== false) {
    const sgeo = new THREE.PlaneGeometry(w, h);
    sgeo.translate(0, h / 2 - (opts.sink ?? 0.06) - (opts.decalLift ?? 0.12), 0);
    const smat = new THREE.MeshBasicMaterial({
      color: "#0c0414", map: tex, transparent: true, opacity: opts.decalOpacity ?? 0.6, alphaTest: 0.1,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide,
    });
    smat.onBeforeCompile = (sh) => {
      // keep only the silhouette: flat colour, texture alpha
      sh.fragmentShader = sh.fragmentShader.replace(
        "#include <map_fragment>",
        "#ifdef USE_MAP\n diffuseColor.a *= texture2D(map, vMapUv).a;\n#endif",
      );
    };
    const shadow = new THREE.InstancedMesh(sgeo, smat, count);
    shadow.count = 0;
    shadow.frustumCulled = false;
    shadow.renderOrder = 1;
    mesh.userData.shadow = shadow;
  }
  return mesh;
}

const BOREAL = ["#0a1420", "#0e2028", "#13302e", "#1a4232", "#245436", "#34683c", "#4e8044"];

// Every plant is placed once for the whole valley, bucketed by terrain chunk; only the buckets near Kael
// are copied into the instanced meshes, so a valley of a few hundred thousand plants costs a few thousand.
export function buildFlora(map, scene, pitch, sunDir, reach = 1) {
  const kinds = {
    oak: makeKind("oak", broadTree(RAMPS.oak, 1)),
    oakVine: makeKind("oakVine", broadTree(RAMPS.oak, 5, { vine: true })),
    lean: makeKind("lean", leaningTree(RAMPS.oak, 7)),
    birch: makeKind("birch", birchTree(3)),
    autumn: makeKind("autumn", broadTree(RAMPS.autumn, 4)),
    autumnLean: makeKind("autumnLean", leaningTree(RAMPS.autumn, 9)),
    blossom: makeKind("blossom", leaningTree(RAMPS.blossom, 11)),
    pine: makeKind("pine", pineTree(2), { sway: 0.03 }),
    boreal: makeKind("boreal", pineTree(6, { ramp: BOREAL }), { sway: 0.03 }),
    snowPine: makeKind("snowPine", pineTree(4, { snow: true, ramp: BOREAL }), { sway: 0.02 }),
    cypress: makeKind("cypress", cypressTree(3), { sway: 0.02 }),
    dead: makeKind("dead", deadTree(5), { sway: 0.01 }),
    bush: makeKind("bush", bushSprite(5), { sway: 0.02, decalLift: 0.05 }),
    vine: makeKind("vine", bushSprite(6, true), { sway: 0.02, decalLift: 0.05 }),
    scrub: makeKind("scrub", scrubSprite(7), { sway: 0.02, decalLift: 0.05 }),
    cactus: makeKind("cactus", cactusSprite(3), { sway: 0, decalLift: 0.05 }),
    rock: makeKind("rock", rock(8), { sway: 0, sink: 0.15, decalLift: 0.02, decalOpacity: 0.45 }),
    rockPale: makeKind("rockPale", rock(12, ["#3c4050", "#5a6072", "#7c8496", "#a4acbc", "#d4dae4"]), { sway: 0, sink: 0.15, decalLift: 0.02, decalOpacity: 0.45 }),
    rockDark: makeKind("rockDark", rock(14, ["#121014", "#221e24", "#36303a", "#4c4450", "#665c66"]), { sway: 0, sink: 0.15, decalLift: 0.02, decalOpacity: 0.45 }),
    tuft: makeKind("tuft", tuft(9, ["#1b4a44", "#256238", "#3a7c32", "#5e9a30", "#94bc36"]), { sway: 0.06, decal: false }),
    tuftDry: makeKind("tuftDry", tuft(10, ["#4a4220", "#6b6432", "#9b8e48", "#c8b670"]), { sway: 0.06, decal: false }),
    tuftFrost: makeKind("tuftFrost", tuft(11, ["#2c4250", "#46626a", "#8ca69a", "#c4d4cc"]), { sway: 0.05, decal: false }),
  };
  for (const [name, ramp] of Object.entries(BRUSH_RAMPS))
    kinds["brush_" + name] = makeKind("brush_" + name, tallGrass(20 + name.length, ramp), { sway: 0.08, decalLift: 0.06, decalOpacity: 0.4 });
  const names = Object.keys(kinds);
  const kindId = Object.fromEntries(names.map((n, i) => [n, i]));

  // ---- placement into per-chunk buckets: flat [x, y, z, scale(signed for flip)] -------------------
  const { W, H } = map;
  const CW = Math.ceil(W / CHUNK), CHh = Math.ceil(H / CHUNK);
  const buckets = names.map(() => Array.from({ length: CW * CHh }, () => []));
  function put(kind, x, y, z, scale = 1, flip = false) {
    // near a natural edge the ground under the plant may belong to the next tile over: sit on it,
    // and skip plants that would stand in the water
    const i = Math.floor(x), j = Math.floor(z);
    if (!map.uniformTile(i, j)) {
      const s = map.surfaceSrc(x, z);
      if (map.water[s]) return;
      y = map.height[s];
    }
    const c = Math.floor(z / CHUNK) * CW + Math.floor(x / CHUNK);
    buckets[kindId[kind]][c].push(x, y, z, flip ? -scale : scale);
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
      if (map.brush[k]) {
        // shrubbery: two clumps of tall grass per tile, and nothing else
        const kind = BRUSH_FOR(t, b);
        put(kind, i + 0.3 + r * 0.15, h, j + 0.35 + r2 * 0.1, 0.95 + r3 * 0.15, flip);
        put(kind, i + 0.7 - r3 * 0.15, h, j + 0.8 + r * 0.1, 0.9 + r2 * 0.15, !flip);
        continue;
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
      if (t === T.SAND && r < 0.02 && h > WATER_LEVEL) put("rock", x, h, z, 0.6, flip);
    }

  // capacity: enough for the densest ACTIVE_MAX chunks of each kind
  const ACTIVE_MAX = Math.ceil(20 * reach * reach);
  const group = new THREE.Group();
  names.forEach((n, id) => {
    const counts = buckets[id].map((a) => a.length / 4).sort((a, b) => b - a);
    const cap = Math.max(1, counts.slice(0, ACTIVE_MAX).reduce((a, b) => a + b, 0));
    const mesh = kinds[n];
    resize(mesh, cap);
    group.add(mesh);
    if (mesh.userData.shadow) {
      resize(mesh.userData.shadow, cap);
      group.add(mesh.userData.shadow);
    }
  });
  function resize(mesh, cap) {
    // InstancedMesh was made with room for one: swap in the real buffer
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
  }
  scene.add(group);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3();
  q.setFromEuler(new THREE.Euler(-pitch, 0, 0));
  // shadows fall away from the sun (which sits to the south-west): up and to the right on screen
  const sd = new THREE.Vector2(sunDir.x, sunDir.z).normalize().negate();
  const shadowLen = 0.85;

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
        const mesh = kinds[n], sh = mesh.userData.shadow;
        const cap = mesh.instanceMatrix.count;
        let c = 0;
        for (const ch of chunks) {
          const a = buckets[id][ch];
          for (let p = 0; p < a.length && c < cap; p += 4, c++) {
            const x = a[p], y = a[p + 1], z = a[p + 2], sc = a[p + 3], scale = Math.abs(sc);
            if (clear && x > clear.x0 && x < clear.x1 && z > clear.z0 && z < clear.z1) { c--; continue; }
            s.set(sc, scale, scale);
            m.compose(v.set(x, y, z), q, s);
            mesh.setMatrixAt(c, m);
            if (sh) {
              // columns: texture x across the ground, texture up along the shadow, plane normal up
              const sy = scale * shadowLen;
              m.set(-sd.y * sc, sd.x * sy, 0, x, 0, 0, 1, y + 0.03, sd.x * sc, sd.y * sy, 0, z, 0, 0, 0, 1);
              sh.setMatrixAt(c, m);
            }
          }
        }
        mesh.count = c;
        mesh.instanceMatrix.needsUpdate = true;
        if (sh) {
          sh.count = c;
          sh.instanceMatrix.needsUpdate = true;
        }
      });
    },
    update(t) {
      for (const mesh of Object.values(kinds)) mesh.userData.uniforms.time.value = t;
    },
  };
}
