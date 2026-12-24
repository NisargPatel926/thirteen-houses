// The forests. Close to the camera every tree is the full Blender model; past that it becomes a card, painted
// at load time from the same model (its colours and its shape, so the sun still lights it properly). The
// smaller growth (grass, flowers, bushes, stones, crags) is only ever drawn close by.

import * as THREE from "three";
import { W, H, SEA, OX, OZ, S } from "./plan.js";
import { T, B } from "../world/heightmap.js";
import { hash2, valueNoise } from "../util/rng.js";
import { CANOPY, GROWTH } from "./sizes.js";
import { ENV, ENV_GLSL, useEnv } from "./env.js";

const CELL = 32, CW = Math.ceil(W / CELL), CH = Math.ceil(H / CELL);
const TREES = ["oak", "oakVine", "lean", "birch", "autumn", "gold", "blossom", "pine", "boreal", "snowPine", "cypress", "dead", "ember", "palm", "bush", "goldBush"];
const SMALL = ["tuft", "tuftDry", "tuftFrost", "flowers", "scrubWhite", "scrubPink", "scrubViolet", "scrubRose", "rock", "rockSnow", "rockDark", "rockRed", "crag", "cragSnow", "cragDark", "cragRed", "cairn", "stump", "log", "mushroom", "brush_green", "brush_dry", "bush", "goldBush"];
const GRID = 10, PITCHES = [0.36, 0.9]; // the cards are painted from low and from high

/** Paint every tree onto two sheets, its colours and its normals, seen from each pitch. */
function paintCards(renderer, list, atlas) {
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(0, GRID, GRID, 0, -50, 50), size = 2048;
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { map: { value: atlas }, mode: { value: 0 } }, vertexColors: true,
    vertexShader: "varying vec2 vU; varying vec3 vC, vN; void main() { vU = uv; vC = color.rgb; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform sampler2D map; uniform float mode; varying vec2 vU; varying vec3 vC, vN; void main() { vec4 t = texture2D(map, vU); if (t.a < 0.5) discard; gl_FragColor = vec4(mode < 0.5 ? pow(t.rgb * vC, vec3(1.0 / 2.2)) : normalize(vN) * 0.5 + 0.5, 1.0); }",
  });
  const info = [];
  list.forEach((v, i) => {
    v.geo.computeBoundingBox();
    const bb = v.geo.boundingBox, h = bb.max.y, r = Math.max(bb.max.x, -bb.min.x, bb.max.z, -bb.min.z), R = Math.hypot(h / 2, r * 0.8) * 1.02;
    info.push({ R, cy: h / 2 });
    PITCHES.forEach((p, q) => {
      const k = i + q * list.length, m = new THREE.Mesh(v.geo, mat);
      m.scale.setScalar(0.49 / R);
      m.rotation.x = p;
      const c = new THREE.Vector3(0, h / 2, 0).applyEuler(m.rotation).multiplyScalar(0.49 / R);
      m.position.set((k % GRID) + 0.5 - c.x, Math.floor(k / GRID) + 0.5 - c.y, 0);
      m.frustumCulled = false;
      scene.add(m);
    });
  });
  const out = [0, 1].map((mode) => {
    const rt = new THREE.WebGLRenderTarget(size, size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
    mat.uniforms.mode.value = mode;
    const old = renderer.getClearColor(new THREE.Color()), a = renderer.getClearAlpha();
    renderer.setClearColor(mode ? new THREE.Color().setRGB(0.5, 0.7, 0.8) : new THREE.Color().setRGB(0.3, 0.38, 0.16), 0);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
    renderer.setClearColor(old, a);
    return rt.texture;
  });
  mat.dispose();
  return { colour: out[0], normal: out[1], info };
}

/** A swaying plant from the kit: as world/flora.js makes them, with the region's weather on top. */
function plant({ geo, name, sway, shadow }, atlas) {
  geo.computeBoundingBox();
  const h = Math.max(0.2, geo.boundingBox.max.y);
  const mat = new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    useEnv(sh);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float time, wind; varying vec3 vWp; varying float vUp;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vec3 ip = vec3(instanceMatrix[3]);
        float k = clamp(position.y / ${h.toFixed(3)}, 0.0, 1.0), sw = ${sway.toFixed(3)} * wind;
        float s = sin(time * (1.1 + wind * 0.3) + ip.x * 0.23 + ip.z * 0.14) + 0.4 * sin(time * 3.1 + ip.z * 1.3) + max(0.0, wind - 1.0) * 0.8;
        float f = sin(time * 5.0 + position.x * 9.0 + position.z * 7.0 + ip.x) * 0.012 * k * wind;
        transformed.x += s * sw * k * k + f; transformed.z += s * sw * 0.4 * k * k + f * 0.6;
        vWp = (instanceMatrix * vec4(position, 1.0)).xyz; vUp = normal.y;`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vWp; varying float vUp;\n${ENV_GLSL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        diffuseColor.rgb = leaf(diffuseColor.rgb);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.97), smoothstep(-0.1, 0.7, vUp + snow - 0.9) * smoothstep(0.05, 0.5, snow));
        diffuseColor.rgb *= cloudShade(vWp.xz) * mix(1.0, 0.8, wet);
        totalEmissiveRadiance += diffuseColor.rgb * glowAt(vWp.xz) * 0.6;`)
      .replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""));
  };
  mat.customProgramCacheKey = () => "region-plant-" + name;
  const mesh = new THREE.InstancedMesh(geo, mat, 1);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas, alphaTest: 0.5 });
  mesh.count = 0;
  mesh.frustumCulled = false;
  return mesh;
}

export class Forest {
  /** extra: trees planted by hand [kind, x, z, scale]; busy(x, z, r): is something built within r. */
  constructor({ land, kit, scene, renderer, extra, busy }) {
    this.land = land;
    this.busy = busy;
    this.variants = TREES.flatMap((k) => kit.kinds[k].map((v) => ({ ...v, kind: k })));
    this.of = Object.fromEntries(TREES.map((k) => [k, this.variants.map((v, i) => (v.kind === k ? i : -1)).filter((i) => i >= 0)]));
    this.cards = paintCards(renderer, this.variants, kit.atlas);
    this.small = SMALL.flatMap((k) => kit.kinds[k].map((v) => ({ ...v, kind: k })));
    this.smallOf = Object.fromEntries(SMALL.map((k) => [k, this.small.map((v, i) => (v.kind === k ? i : -1)).filter((i) => i >= 0)]));
    this.group = new THREE.Group();
    scene.add(this.group);
    this.models = this.variants.map((v) => plant(v, kit.atlas));
    this.littles = this.small.map((v) => plant(v, kit.atlas));
    this.group.add(...this.models, ...this.littles);
    this.plantAll(extra);
    this.buildCards();
    this.growth = new Map(); // small plants by cell, worked out when first seen
    this.last = new THREE.Vector3(1e9, 0, 0);
    this.lastDir = new THREE.Vector3();
  }

  /** Which tree stands here: by climate first, then in groves. */
  kindAt(x, z, y, r) {
    const { land } = this, b = land.biome(x, z), px = (x - OX) / S, py = (z - OZ) / S;
    if (b === B.COLD || b === B.SNOW) return r < 0.95 ? "snowPine" : "dead";
    if (b === B.ASH) return r < 0.6 ? "ember" : "dead";
    if ((px > 1000 && py > 262 && py < 380) || (px > 940 && py > 640 && y < 8 && land.type(x, z) !== T.FOREST) || (px > 1140 && py < 300)) return r < 0.6 ? "palm" : r < 0.8 ? "bush" : "lean";
    const grove = valueNoise(x / 46, z / 46, 201), odd = valueNoise(x / 31, z / 31, 202), high = y > 26 || py < 330;
    if (b === B.FOREST) return r < 0.36 ? "boreal" : r < 0.62 ? "oak" : r < 0.76 ? "lean" : r < 0.88 ? "cypress" : "pine";
    if (high || grove < 0.2) return r < 0.6 ? "pine" : r < 0.86 ? "boreal" : "oak";
    if (grove > 0.86) return r < 0.45 ? "gold" : r < 0.8 ? "autumn" : "birch";
    if (odd > 0.84) return r < 0.7 ? "blossom" : "birch";
    if (odd < 0.2) return r < 0.7 ? "birch" : "oak";
    return r < 0.52 ? "oak" : r < 0.66 ? "oakVine" : r < 0.78 ? "lean" : r < 0.84 ? "pine" : r < 0.97 ? "bush" : "gold";
  }

  plantAll(extra) {
    const { land } = this, near = new Uint8Array(W * H), cells = Array.from({ length: CW * CH }, () => []);
    const add = (kind, x, z, y, s) => {
      const list = this.of[kind];
      cells[Math.floor(z / CELL) * CW + Math.floor(x / CELL)].push(list[Math.floor(hash2(x * 13, z * 17, 23) * list.length)], x, y, z, s);
    };
    for (const [kind, x, z, s] of extra) add(kind, x, z, land.heightAt(x, z), s * 1.35);
    for (let j = 2; j < H - 2; j++) for (let i = 2; i < W - 2; i++) {
      const k = j * W + i, f = land.forest[k];
      if (!f || near[k] || hash2(i, j, 1) > (f / 255) * 0.34) continue;
      const x = i + hash2(i, j, 2) * 0.8 - 0.4, z = j + hash2(i, j, 3) * 0.8 - 0.4;
      const y = land.heightAt(x, z), kind = this.kindAt(x, z, y, hash2(i, j, 4)), bushy = kind === "bush", size = (1.12 + hash2(i, j, 5) * 0.62) * (y > 60 ? 0.85 : 1) * (kind === "gold" || kind === "autumn" ? 1.35 : 1);
      if (this.busy(x, z, Math.max(1.7, CANOPY[kind] * size * 0.95))) continue;
      if (land.wl[k] > y || y < SEA + 0.4) continue;
      add(kind, x, z, y - 0.12, size);
      const r = bushy ? 1 : 2;
      for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (a * a + b * b <= r * r + 1) near[k + b * W + a] = 1;
    }
    this.cells = cells.map((c) => new Float32Array(c));
    this.count = this.cells.reduce((a, c) => a + c.length / 5, 0);
  }

  buildCards() {
    const n = this.count, at = new Float32Array(n * 4), inf = new Float32Array(n * 4);
    let k = 0;
    for (const c of this.cells) for (let i = 0; i < c.length; i += 5, k++) {
      const v = c[i], { R, cy } = this.cards.info[v];
      at.set([c[i + 1], c[i + 2], c[i + 3], c[i + 4]], k * 4);
      inf.set([v, R * (hash2(c[i + 1] * 7, c[i + 3] * 7, 9) < 0.5 ? -1 : 1), cy, hash2(c[i + 1] * 3, c[i + 3] * 3, 10)], k * 4);
    }
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute("aAt", new THREE.InstancedBufferAttribute(at, 4));
    geo.setAttribute("aInf", new THREE.InstancedBufferAttribute(inf, 4));
    geo.instanceCount = n;
    this.row = { value: 0 };
    const uniforms = { tCard: { value: this.cards.colour }, tBump: { value: this.cards.normal }, row: this.row, tall: (this.tall = { value: 0 }), viewer: ENV.viewer, nearR: ENV.nearR, sunDir: ENV.sunDir };
    const vertex = (src, shaded) => src
      .replace("#include <common>", "#include <common>\nattribute vec4 aAt, aInf; uniform vec3 viewer, sunDir; uniform float nearR, row; varying vec2 vCard; varying float vHue, vFrost; varying vec3 vWp;")
      .replace("#include <begin_vertex>", `
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float R = abs(aInf.y) * aAt.w;
        vec3 mid = aAt.xyz + vec3(0.0, aInf.z * aAt.w, 0.0);
        // its whole cell is drawn as models when it is close: then the card folds away
        vec2 cc = (floor(aAt.xz / ${CELL}.0) + 0.5) * ${CELL}.0;
        float here = step(nearR, length(vec3(cc.x - viewer.x, viewer.y, cc.y - viewer.z)));
        vec3 transformed = mid + (right * position.x + up * position.y) * R * here;
        float cell = aInf.x + row * ${this.variants.length}.0;
        vec2 q = position.xy * 0.49 * vec2(sign(aInf.y), 1.0) + 0.5;
        vCard = (vec2(mod(cell, ${GRID}.0), floor(cell / ${GRID}.0)) + q) / ${GRID}.0;
        vHue = aInf.w; vWp = mid; vFrost = step(${Math.min(...this.of.snowPine)}.0 - 0.5, aInf.x) * step(aInf.x, ${Math.max(...this.of.snowPine)}.5);`)
      .replace("#include <worldpos_vertex>", shaded ? "#include <worldpos_vertex>\nworldPosition = vec4(mid + sunDir * R * 1.5, 1.0);" : "#include <worldpos_vertex>");
    const mat = new THREE.MeshLambertMaterial();
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      useEnv(sh);
      sh.vertexShader = vertex(sh.vertexShader, true);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying vec2 vCard; varying float vHue, vFrost; varying vec3 vWp; uniform sampler2D tCard, tBump; uniform float tall; vec3 bump;\n${ENV_GLSL}`)
        .replace("#include <map_fragment>", `
          vec4 card = texture2D(tCard, vCard);
          if (card.a < 0.4) discard;
          bump = normalize(texture2D(tBump, vCard).xyz * 2.0 - 1.0);
          float up = dot(bump, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
          vec3 col = leaf(pow(card.rgb, vec3(2.2))) * (0.92 + 0.3 * vHue) * (1.0 + 0.6 * tall);
          col = mix(col, canopy(vWp.xz) * (0.8 + 0.4 * vHue), tall * 0.85 * smoothstep(0.0, 0.2, (col.g - max(col.r, col.b)) / (col.g + 0.001)));
          col = mix(col, vec3(0.42, 0.52, 0.7) * (0.85 + 0.3 * vHue), tall * 0.9 * vFrost);
          bump = normalize(mix(bump, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), tall * 0.7));
          col = mix(col, vec3(0.86, 0.89, 0.97), smoothstep(-0.1, 0.7, up + snow - 0.9) * smoothstep(0.05, 0.5, snow));
          diffuseColor.rgb = col * cloudShade(vWp.xz) * mix(1.0, 0.8, wet);
          totalEmissiveRadiance += diffuseColor.rgb * glowAt(vWp.xz) * 0.6;`)
        .replace("#include <normal_fragment_begin>", "vec3 normal = bump;\nvec3 nonPerturbedNormal = normal;");
    };
    mat.customProgramCacheKey = () => "region-card";
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = vertex(sh.vertexShader, false);
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vCard; uniform sampler2D tCard;")
        .replace("#include <map_fragment>", "if (texture2D(tCard, vCard).a < 0.4) discard;");
    };
    const mesh = (this.cardMesh = new THREE.Mesh(geo, mat));
    mesh.customDepthMaterial = depth;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /** The small growth of one cell, as [variant, x, y, z, scale, turn]. */
  grow(ci, cj) {
    const key = cj * CW + ci, had = this.growth.get(key);
    if (had) return had;
    const { land } = this, out = [];
    const put = (kind, x, z, s, y = land.heightAt(x, z)) => { if (this.busy(x, z, GROWTH[kind] * s > 0.7 ? Math.max(1.7, GROWTH[kind] * s) : 0.4)) return; const l = this.smallOf[kind]; out.push(l[Math.floor(hash2(x * 31, z * 37, 41) * l.length)], x, y, z, s, hash2(x * 97, z * 89, 17) * 6.283); };
    for (let j = cj * CELL; j < Math.min(H - 2, (cj + 1) * CELL); j++) for (let i = ci * CELL; i < Math.min(W - 2, (ci + 1) * CELL); i++) {
      const k = j * W + i, y = land.h[k], t = land.ground[k] & 15, b = land.ground[k] >> 4;
      if (y < SEA - 0.3 || land.paveD[k] > 60) continue;
      const r = hash2(i, j, 61), r2 = hash2(i, j, 62), r3 = hash2(i, j, 63), x = i + r2, z = j + r3, cold = b === B.COLD || b === B.SNOW;
      const st = cold || (b !== B.ASH && b !== B.DESERT && y > 115) ? "Snow" : b === B.ASH ? "Dark" : b === B.DESERT ? "Red" : "";
      const slope = land.slopeAt(i, j), level = land.wl[k] > -50 ? land.wl[k] : SEA;
      if (Math.abs(y - level) < 0.55 && level > -50) { if (r < 0.42) put("rock" + st, x, z, 0.6 + r2 * 0.9, y - 0.05); else if (r < 0.6 && y > level && !cold && b !== B.DESERT) put(r3 < 0.5 ? "brush_green" : "tuft", x, z, 0.9 + r2 * 0.4); continue; }
      if (y < level) continue;
      if (slope > 0.8) { if (r < 0.05 + slope * 0.03) put("crag" + st, x, z, 0.8 + Math.min(2.2, slope * 0.8) * (0.5 + r3 * 0.8), land.heightAt(x, z) - 0.6); else if (r < 0.12) put("rock" + st, x, z, 0.9 + r2 * 1.2); continue; }
      if (land.roadD[k] < 80) continue;
      if (r3 < 0.007) put(r2 < 0.5 ? "rock" + st : "cairn" + (st === "Snow" ? "" : ""), x, z, 0.9 + r2 * 0.6);
      if (cold) { if (r < 0.03) put("tuftFrost", x, z, 1); continue; }
      if (b === B.ASH || t === T.SAND || t === T.DUNE) { if (r < 0.01) put(t === T.SAND ? "tuftDry" : "rock" + st, x, z, 0.8); continue; }
      const f = land.forest[k] / 255;
      if (t === T.FIELD) { if (((i + j * 0) & 1) === 0) put("brush_dry", i + 0.5, z, 1 + r * 0.2); continue; }
      if (r < 0.2) put(t === T.GRASS || t === T.FOREST ? "tuft" : "tuftDry", x, z, 0.9 + r2 * 0.5);
      else if (r < 0.2 + f * 0.05) put(r2 < 0.4 ? "bush" : r2 < 0.6 ? "stump" : r2 < 0.8 ? "log" : "mushroom", x, z, 1.1 + r3 * 0.4);
      else if (r < 0.27) { const p = hash2(i >> 2, j >> 2, 64); if (p < 0.24) put("flowers", x, z, 1 + r2 * 0.4); else if (p < 0.34) put(["scrubWhite", "scrubPink", "scrubViolet"][Math.floor(p * 97) % 3], x, z, 1 + r2 * 0.4); else if (p < 0.42) put("goldBush", x, z, 1 + r2 * 0.5); else if (p < 0.6) put(t === T.GRASS_DRY ? "brush_dry" : "brush_green", x, z, 1); }
    }
    if (this.growth.size > 500) this.growth.clear();
    const a = new Float32Array(out);
    this.growth.set(key, a);
    return a;
  }

  /** Choose what is close enough to be drawn as models. Only runs when the view has really moved. */
  update(camera, groundY, detail) {
    const c = camera.position, dir = camera.getWorldDirection(new THREE.Vector3());
    ENV.viewer.value.set(c.x, c.y - groundY, c.z);
    this.row.value = dir.y < -0.6 ? 1 : 0;
    this.tall.value = THREE.MathUtils.smoothstep(c.y - groundY, 500, 2000); // seen from very far up the woods would go to black
    const R = ENV.nearR.value, high = c.y - groundY > R;
    if (high) { if (!this.bare) { for (const m of [...this.models, ...this.littles]) m.count = 0; this.bare = true; this.last.x = 1e9; } return; }
    if (this.last.distanceTo(c) < 4 && this.lastDir.dot(dir) > 0.997 && this.lastR === R) { if (this.last.distanceTo(c) < 0.01) return; }
    else { this.last.copy(c); this.lastDir.copy(dir); this.lastR = R; this.dirty = true; }
    if (!this.dirty && this.key !== undefined) { /* the set is only rebuilt if a cell came or went */ }
    this.dirty = false;
    this.bare = false;
    camera.updateMatrixWorld();
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const sphere = new THREE.Sphere(new THREE.Vector3(), 40), cells = [], reach = Math.ceil(R / CELL) + 1, h = c.y - groundY;
    const ci = Math.floor(c.x / CELL), cj = Math.floor(c.z / CELL);
    let key = "";
    for (let j = Math.max(0, cj - reach); j <= Math.min(CH - 1, cj + reach); j++) for (let i = Math.max(0, ci - reach); i <= Math.min(CW - 1, ci + reach); i++) {
      const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL, d = Math.hypot(x - c.x, h, z - c.z);
      if (d >= R) continue;
      sphere.center.set(x, this.land.heightAt(x, z), z);
      if (!fr.intersectsSphere(sphere)) continue;
      cells.push([i, j, d]);
      key += i + "," + j + (d < R * 0.86 * detail ? "a " : "b ");
    }
    if (key === this.key) return;
    this.key = key;
    const big = this.models.map(() => []), little = this.littles.map(() => []);
    for (const [i, j, d] of cells) {
      const a = this.cells[j * CW + i];
      for (let p = 0; p < a.length; p += 5) big[a[p]].push(a[p + 1], a[p + 2], a[p + 3], a[p + 4], hash2(a[p + 1] * 97, a[p + 3] * 89, 17) * 6.283);
      if (d < R * 0.86 * detail) { const g = this.grow(i, j); for (let p = 0; p < g.length; p += 6) little[g[p]].push(g[p + 1], g[p + 2], g[p + 3], g[p + 4], g[p + 5]); }
    }
    this.models.forEach((m, i) => this.fill(m, big[i]));
    this.littles.forEach((m, i) => this.fill(m, little[i]));
  }
  fill(mesh, list) {
    const n = list.length / 5;
    if (n > mesh.instanceMatrix.count) { mesh.dispose(); mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(Math.ceil(n * 1.4) * 16), 16).setUsage(THREE.DynamicDrawUsage); }
    const a = mesh.instanceMatrix.array;
    for (let k = 0, p = 0; p < list.length; k += 16, p += 5) {
      const s = list[p + 3], c = Math.cos(list[p + 4]) * s, q = Math.sin(list[p + 4]) * s;
      a[k] = c; a[k + 1] = 0; a[k + 2] = -q; a[k + 3] = 0; a[k + 4] = 0; a[k + 5] = s; a[k + 6] = 0; a[k + 7] = 0; a[k + 8] = q; a[k + 9] = 0; a[k + 10] = c; a[k + 11] = 0;
      a[k + 12] = list[p]; a[k + 13] = list[p + 1]; a[k + 14] = list[p + 2]; a[k + 15] = 1;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  }
}
