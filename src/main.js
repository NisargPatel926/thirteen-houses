// Thirteen Houses: The Proving. Boots the valley, House Mars's castle, Kael, and the HD-2D renderer.

import * as THREE from "three";
import { CAMERA, PX, WORLD_W, WORLD_H } from "./config.js";
import { buildHeightmap } from "./world/heightmap.js";
import { buildTerrainAtlas, waterTexture } from "./world/textures.js";
import { buildTerrainMesh, buildWater } from "./world/terrainMesh.js";
import { buildCastle } from "./world/castle.js";
import { buildCamps } from "./world/camps.js";
import { buildFlora } from "./world/flora.js";
import { FxLayer } from "./render/fxLayer.js";
import { Post } from "./render/post.js";
import { Player } from "./entities/player.js";
import { Hud } from "./ui/hud.js";

const pitch = THREE.MathUtils.degToRad(CAMERA.pitchDeg);
const view = document.getElementById("view");
const hudCanvas = document.getElementById("hud");

const renderer = new THREE.WebGLRenderer({ canvas: view, antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const HAZE = new THREE.Color("#c99a78");
scene.background = HAZE;
scene.fog = new THREE.Fog(HAZE, 60, 130);

// --- light: a low afternoon sun from the south-west, warm sky, rust-red bounce from the ground
const hemi = new THREE.HemisphereLight("#ffe6c8", "#6a3a2a", 1.35);
scene.add(hemi);
const sun = new THREE.DirectionalLight("#ffd8a6", 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera;
sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 120;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
const SUN_OFFSET = new THREE.Vector3(-36, 40, 9);

// --- world
const map = buildHeightmap();
const castle = buildCastle(map, scene);
const camps = buildCamps(map, scene);
const atlas = buildTerrainAtlas();
scene.add(buildTerrainMesh(map, atlas));
const water = buildWater(map, waterTexture());
scene.add(water);
const flora = buildFlora(map, scene, pitch, SUN_OFFSET);

// --- pixelfx: braziers on the two great towers, torches at the gate, a campfire in the court,
//     birds over the castle, butterflies in the woods, and a brazier at every rival camp
const fx = new FxLayer(scene, pitch);
for (const t of castle.towerTops) {
  if (t.big) fx.add("brazier", t.x, t.y + 0.05, t.z + 0.6, { light: { intensity: 40, distance: 12, dy: 1.6 }, cull: 60 });
}
fx.add("torch", castle.gate.x - 1.25, castle.gate.y + 1.6, castle.gate.z + 0.05, { light: { intensity: 10, distance: 6, dy: 0.6 } });
fx.add("torch", castle.gate.x + 1.25, castle.gate.y + 1.6, castle.gate.z + 0.05, { light: { intensity: 10, distance: 6, dy: 0.6 } });
fx.add("campfire", castle.courtyard.x + 3, castle.courtyard.y, castle.courtyard.z, { light: { intensity: 24, distance: 9, dy: 0.8 } });
fx.addMover("bird", castle.gate.x, castle.gate.y + 9, castle.gate.z - 4, 9, 0.35, { cull: 60 });
fx.addMover("bird", castle.gate.x + 6, castle.gate.y + 11, castle.gate.z - 2, 12, 0.27, { phase: 2, cull: 60 });
for (const [u, v] of [[0.41, 0.4], [0.75, 0.42], [0.73, 0.26], [0.5, 0.53]]) {
  fx.addMover("butterfly", u * WORLD_W, 2.2, v * WORLD_H, 3, 0.5, { phase: u * 10 });
}
for (const e of camps.emitters) fx.add("brazier", e.x, e.y, e.z, { light: { intensity: 18, distance: 8, dy: 1.4 } });

// --- player
const params = new URLSearchParams(location.search);
const saved = window.claude?.hot?.data?.pos;
const spawn = params.has("x") ? { x: +params.get("x"), z: +params.get("z") } : saved ?? castle.spawn;
const player = new Player(scene, map, pitch, spawn);

// --- camera, sized so one texel is one internal pixel at the player's depth
const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 1, 200);
let camDist = 34;
const camTarget = new THREE.Vector3().copy(player.pos);

const post = new Post(renderer);
const hud = new Hud(hudCanvas, map);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  const scale = Math.max(1, Math.floor(h / CAMERA.minInternalH));
  const iw = Math.ceil(w / scale), ih = Math.ceil(h / scale);
  post.setSize(iw, ih);
  hud.resize(iw, ih);
  camera.aspect = iw / ih;
  camDist = ih / PX / (2 * Math.tan(THREE.MathUtils.degToRad(CAMERA.fov / 2)));
  camera.far = camDist + 140;
  scene.fog.near = camDist + 22;
  scene.fog.far = camDist + 95;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// --- input
const keys = new Set();
window.addEventListener("keydown", (e) => {
  keys.add(e.code);
  if (e.code === "KeyM") hud.showMap = !hud.showMap;
  if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => keys.clear());

// keep Kael where they stood across a page reload or a new version
window.claude?.hot?.snapshot?.(() => ({ pos: { x: player.pos.x, z: player.pos.z } }));
window.addEventListener("pointerdown", () => window.focus());

// --- loop
const clock = new THREE.Clock();
let time = 0;
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  time += dt;

  player.update(dt, keys);
  hud.update(dt, player);

  // camera eases after the player, a little ahead of where they're heading
  camTarget.lerp(new THREE.Vector3(player.pos.x, player.pos.y + 1, player.pos.z), Math.min(1, dt * 6));
  camera.position.set(camTarget.x, camTarget.y + Math.sin(pitch) * camDist, camTarget.z + Math.cos(pitch) * camDist);
  camera.lookAt(camTarget);

  // shadow box follows the player, snapped to its texels so shadows don't crawl
  const texel = (sc.right - sc.left) / sun.shadow.mapSize.x;
  const sx = Math.round(player.pos.x / texel) * texel, sz = Math.round(player.pos.z / texel) * texel;
  sun.target.position.set(sx, 0, sz);
  sun.position.set(sx + SUN_OFFSET.x, SUN_OFFSET.y, sz + SUN_OFFSET.z);

  water.userData.uniforms.time.value = time;
  flora.update(time);
  fx.update(dt, time, player.pos);

  post.render(scene, camera, { focusDist: camDist, time });
  hud.draw(player, time);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// handy in the console: __game.player.pos, __game.teleport(x, z)
window.__game = {
  player, map, castle, scene, camera, renderer, fx,
  teleport(x, z) { player.pos.set(x, map.heightAt(x, z), z); camTarget.copy(player.pos); },
};
