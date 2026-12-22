// Thirteen Houses: The Proving. Boots the valley, House Mars's castle, Kael, and the diorama renderer.

import "@fontsource-variable/nunito";
import * as THREE from "three";
import { CAMERA, PX, WORLD_W, WORLD_H, HOUSES } from "./config.js";
import { buildHeightmap } from "./world/heightmap.js";
import { buildWater } from "./world/terrainMesh.js";
import { buildCastle } from "./world/castle.js";
import { buildFortresses, buildBridges } from "./world/fortress.js";
import { ChunkStreamer } from "./world/chunks.js";
import { Gates } from "./world/gates.js";
import { buildFlora } from "./world/flora.js";
import { Climate } from "./world/climate.js";
import { loadKit } from "./world/kit.js";
import { loadBuildMats } from "./world/buildMats.js";
import { setArchModules } from "./world/archKit.js";
import { FxLayer } from "./render/fxLayer.js";
import { Post } from "./render/post.js";
import { Motes } from "./render/motes.js";
import { loadCreatures } from "./entities/models.js";
import { Player } from "./entities/player.js";
import { Townsfolk } from "./entities/npcs.js";
import { Hud } from "./ui/hud.js";
import { Battle } from "./battle/battle.js";
import { Sound } from "./audio/sound.js";
import { BattleStage } from "./battle/stage.js";
import { rollEncounter, makeBeast } from "./battle/beasts.js";
import { PLAYER } from "./config.js";

const pitch = THREE.MathUtils.degToRad(CAMERA.pitchDeg);
const YAW = THREE.MathUtils.degToRad(CAMERA.yawDeg);
// ?zoom=2 renders twice as many pixels (sees twice as far): handy for looking over a castle
const ZOOM = +(new URLSearchParams(location.search).get("zoom") ?? 1) || 1;
const view = document.getElementById("view");

const renderer = new THREE.WebGLRenderer({ canvas: view, antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(1); // sizes below are in device pixels
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const HAZE = new THREE.Color(); // the distance: light and haze follow the region (world/climate.js)
scene.background = HAZE;
scene.fog = new THREE.Fog(HAZE, 60, 130);

// --- light: a sun from the south-west and a sky fill, both coloured by the region Kael is in
const hemi = new THREE.HemisphereLight();
scene.add(hemi);
const sun = new THREE.DirectionalLight();
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
const sc = sun.shadow.camera;
sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 1; sc.far = 160;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
sun.shadow.radius = 3; // soft shadow edges
scene.add(sun, sun.target);
const SUN_OFFSET = new THREE.Vector3(-46, 40, 10); // about 40 degrees up: long, crisp shadows

// --- world
const map = buildHeightmap();
const [kit] = await Promise.all([loadKit(), loadBuildMats(), loadCreatures()]);
setArchModules(kit);
const castle = buildCastle(map, scene);
const forts = buildFortresses(map, scene);
// sound: everything is synthesised; the browser lets it start on the first key or click
const sound = new Sound();
sound.setScene("field");
const unlockSound = () => sound.unlock();
window.addEventListener("keydown", unlockSound);
window.addEventListener("pointerdown", unlockSound);
// every castle gate swings open when someone walks up to it
const gates = new Gates(scene);
gates.add(castle.gate.x, castle.gate.y, castle.gate.door, castle.gate.scale, "mars", castle.gate.width);
for (const f of forts.list) gates.add(f.gate.x, f.gate.y, f.gate.door, f.gate.scale, f.house.id, f.gate.width);
// every site is levelled: lay the smooth ground over the valley, then the water, bridges and plants
map.settle();
const water = buildWater(map);
scene.add(water);
buildBridges(map, scene, kit);
const flora = buildFlora(map, scene, kit, ZOOM);
const chunks = new ChunkStreamer(map, kit.ground, scene, flora, ZOOM, YAW);
const climate = new Climate(map);

// --- living details: braziers on the two great towers, torches at the gate, a campfire in the court,
//     birds over the castle, butterflies in the woods, and the fires of every rival stronghold
const fx = new FxLayer(scene);
const motes = new Motes(scene);
for (const t of castle.towerTops) {
  if (t.big) fx.add("brazier", t.x, t.y + 0.05, t.z + 0.6, { light: { intensity: 40, distance: 12, dy: 1.6 }, cull: 60 });
}
for (const e of castle.fx) fx.add(e.kind, e.x, e.y, e.z, { light: e.light ?? undefined, cull: e.cull ?? 40 });
fx.add("campfire", castle.courtyard.x + 3, castle.courtyard.y, castle.courtyard.z, { light: { intensity: 24, distance: 9, dy: 0.8 } });
fx.addMover("bird", castle.gate.x, castle.gate.y + 9, castle.gate.z - 4, 9, 0.35, { cull: 60 });
fx.addMover("bird", castle.gate.x + 6, castle.gate.y + 11, castle.gate.z - 2, 12, 0.27, { phase: 2, cull: 60 });
for (const [u, v] of [[0.41, 0.4], [0.75, 0.42], [0.73, 0.26], [0.5, 0.53]]) {
  fx.addMover("butterfly", u * WORLD_W, map.heightAt(u * WORLD_W, v * WORLD_H) + 1.4, v * WORLD_H, 3, 0.5, { phase: u * 10 });
}
for (const f of forts.list)
  for (const e of f.fx) fx.add(e.kind, e.x, e.y, e.z, { light: e.light ?? undefined, cull: e.cull ?? 40 });
for (const [u, v] of [[0.69, 0.86], [0.11, 0.42], [0.93, 0.55]]) fx.addMover("bird", u * WORLD_W, 9, v * WORLD_H, 8, 0.3, { phase: v * 9, cull: 50 });

// --- player
const params = new URLSearchParams(location.search);
const saved = window.claude?.hot?.data?.pos;
const visitFort = forts.list.find((f) => f.house.id === params.get("visit"));
const spawn = params.has("x")
  ? { x: +params.get("x"), z: +params.get("z") }
  : visitFort ? { x: visitFort.gate.x + 0.5, z: visitFort.gate.z + 4 } : saved ?? castle.spawn;
const player = new Player(scene, map, pitch, spawn);
player.yaw = YAW;
// guards at every gate, and townsfolk in each house's livery walking in and out
const folk = new Townsfolk(scene, map, pitch, [
  { house: HOUSES.find((h) => h.id === "mars"), gate: castle.gate, people: castle.people },
  ...forts.list.map((f) => ({ house: f.house, gate: f.gate })),
]);
player.stats = window.claude?.hot?.data?.stats;
chunks.update(player.pos.x, player.pos.z, true);

// --- camera: a fixed tilt, far enough back to show CAMERA.viewH world units top to bottom
const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 1, 200);
let camDist = 34;
let camBase = 34; // the explore distance; fights pull in closer
let camYaw = YAW; // fights face due north, the way their layout expects
const BATTLE_ZOOM = 0.54;
const camTarget = new THREE.Vector3().copy(player.pos);

const post = new Post(renderer);
const hud = new Hud(document.getElementById("ui"), map, {
  muted: () => sound.muted,
  opened: () => sound.ui("map"),
});

// --- wild encounters: walking through tall grass, every so many tiles a beast springs out
const stage = new BattleStage(scene, pitch, map, camera, flora);
const battle = new Battle(document.getElementById("fight"), document.getElementById("fx"), stage, sound);
const homeX = castle.spawn.x, homeZ = castle.spawn.z;
const nextEncounter = () => PLAYER.encounterEvery[0] + Math.random() * (PLAYER.encounterEvery[1] - PLAYER.encounterEvery[0]);
let encounterAt = nextEncounter();
let calm = 2; // seconds of peace after a fight (and at the start)
function checkEncounter(dt) {
  calm = Math.max(0, calm - dt);
  if (!player.moving || calm > 0 || params.has("peace")) return;
  const k = map.idx(Math.floor(player.pos.x), Math.floor(player.pos.z));
  if (!map.brush[k]) return;
  player.brushWalked += player.stepped;
  if (player.brushWalked < encounterAt) return;
  startBattle(rollEncounter(map.biome[k], map.forest[k] > 0.2, Math.hypot(player.pos.x - homeX, player.pos.z - homeZ)));
}
function startBattle(pack) {
  player.brushWalked = 0;
  encounterAt = nextEncounter();
  keys.clear();
  player.moving = false;
  player.sprinting = false;
  battle.start(player, pack);
}
battle.onEnd = (result) => {
  calm = 3;
  if (result === "defeat") {
    player.hp = player.maxHp;
    player.stamina = player.maxStamina;
    window.__game.teleport(castle.spawn.x, castle.spawn.z);
  }
};

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  // render at the device's resolution, capped for slow GPUs
  const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(CAMERA.maxPixels / (w * h)));
  const fw = Math.round(w * dpr), fh = Math.round(h * dpr);
  renderer.setSize(fw, fh, false);
  view.style.width = w + "px";
  view.style.height = h + "px";
  post.setSize(fw, fh);
  motes.mat.size = Math.max(1.5, fh / 400);
  camera.aspect = w / h;
  camBase = (CAMERA.viewH * ZOOM) / (2 * Math.tan(THREE.MathUtils.degToRad(CAMERA.fov / 2)));
  setCamDist(battle.showing ? camBase * BATTLE_ZOOM : camBase);
}
/** Stand the camera this far back, with its depth range and the haze to match. */
function setCamDist(d) {
  camDist = d;
  camera.near = Math.max(1, d - 30);
  camera.far = d + 140 * ZOOM;
  scene.fog.near = d + 18 * ZOOM;
  scene.fog.far = d + 90 * ZOOM;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// --- input
const keys = new Set();
window.addEventListener("keydown", (e) => {
  if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
  if (battle.active) {
    if (!e.repeat) battle.key(e.code);
    return;
  }
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === "KeyM") hud.toggle("map");
  if (e.code === "KeyH" || e.key === "?") hud.toggle("help");
  if (e.code === "Escape" && hud.panel) hud.toggle(null);
  if (e.code === "KeyN") sound.toggleMute();
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => keys.clear());

// keep Kael where they stood across a page reload or a new version
window.claude?.hot?.snapshot?.(() => ({ pos: { x: player.pos.x, z: player.pos.z }, stats: player.stats }));
window.addEventListener("pointerdown", () => window.focus());

// --- loop
const timer = new THREE.Timer();
timer.connect(document);
let time = 0;
let framing = false;

// what plays where: castle airs near any stronghold's gate, otherwise the region's own theme
const BIOME_MUSIC = ["field", "cold", "snow", "ash", "desert", "field"];
const allGates = [castle.gate, ...forts.list.map((f) => f.gate)];
function musicFor() {
  const P = player.pos;
  if (allGates.some((g) => Math.abs(g.x - P.x) < 20 && Math.abs(g.z - 4 - P.z) < 16)) return "castle";
  const i = Math.floor(P.x), j = Math.floor(P.z);
  return map.inside(i, j) ? BIOME_MUSIC[map.biome[map.idx(i, j)]] ?? "field" : "field";
}
let lastX = -1e9, lastZ = -1e9;
function applyLook(dt) {
  const P = player.pos;
  const L = climate.update(dt, P.x, P.z, Math.hypot(P.x - lastX, P.z - lastZ) > 12); // cut after a teleport
  lastX = P.x; lastZ = P.z;
  sun.color.copy(L.sun); sun.intensity = L.sunK;
  hemi.color.copy(L.sky); hemi.groundColor.copy(L.ground); hemi.intensity = L.hemiK;
  HAZE.copy(L.haze);
  scene.fog.color.copy(L.haze);
  water.userData.uniforms.shallow.value.copy(L.shallow);
  water.userData.uniforms.deep.value.copy(L.deep);
  post.setLook(L);
}
function frame() {
  timer.update();
  const dt = Math.min(0.05, timer.getDelta());
  time += dt;

  sound.update(dt);
  battle.update(dt);
  if (!battle.active) {
    sound.setScene(musicFor());
    player.update(dt, keys);
    for (const e of player.events) {
      if (e.type === "step") sound.step(e.surface);
      else if (e.type === "jump") sound.jump();
      else if (e.type === "land") sound.land(e.surface, e.hard);
    }
    player.events.length = 0;
    checkEncounter(dt);
  }
  hud.update(dt, player, battle.showing);

  // camera eases after the player; in a fight it cuts (under the wipe) to frame Kael and the beasts
  if (battle.showing) {
    if (!framing) { camTarget.copy(stage.center); setCamDist(camBase * BATTLE_ZOOM); camYaw = 0; }
    framing = true;
  } else {
    if (framing) { camTarget.set(player.pos.x, player.pos.y + 1, player.pos.z); setCamDist(camBase); camYaw = YAW; }
    framing = false;
    camTarget.lerp(new THREE.Vector3(player.pos.x, player.pos.y + 1, player.pos.z), Math.min(1, dt * 6));
  }
  const flat = Math.cos(pitch) * camDist;
  camera.position.set(
    camTarget.x + Math.sin(camYaw) * flat + battle.shakeX / PX,
    camTarget.y + Math.sin(pitch) * camDist,
    camTarget.z + Math.cos(camYaw) * flat,
  );
  camera.lookAt(camTarget);

  // shadow box follows the player, snapped to its texels so shadows don't crawl
  const texel = (sc.right - sc.left) / sun.shadow.mapSize.x;
  const sx = Math.round(player.pos.x / texel) * texel, sz = Math.round(player.pos.z / texel) * texel;
  sun.target.position.set(sx, 0, sz);
  sun.position.set(sx + SUN_OFFSET.x, SUN_OFFSET.y, sz + SUN_OFFSET.z);

  // inside the keep, its roof and upper walls lift away
  castle.keep.setInside(!battle.showing && castle.keep.contains(player.pos.x, player.pos.z));
  water.userData.uniforms.time.value = time;
  applyLook(dt);
  chunks.update(player.pos.x, player.pos.z);
  folk.update(dt, player.pos);
  gates.update(dt, [player.pos, ...folk.positions()], (g, open) => {
    // only creak where Kael can hear it
    if (Math.hypot(g.x - player.pos.x, g.z - player.pos.z) < 24) sound.door(open);
  });
  flora.update(time);
  fx.update(dt, time, player.pos);
  motes.update(dt, time, player.pos, map);

  post.render(scene, camera, { focusDist: camDist, time });
  battle.draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// handy in the console: __game.player.pos, __game.teleport(x, z)
window.__game = {
  player, map, castle, forts, folk, gates, sound, scene, camera, renderer, fx, chunks, battle, stage, hud, flora, post,
  /** Start a fight now: __game.fight("wolf", "wolf") */
  fight(...kinds) {
    startBattle(kinds.map((k) => makeBeast(k, 1)));
  },
  teleport(x, z) {
    player.pos.set(x, map.heightAt(x, z), z);
    camTarget.copy(player.pos);
    hud.place = ""; // name the new place at once
    chunks.update(x, z, true);
  },
  /** Stand in front of a house's gate: __game.visit("apollo") */
  visit(id) {
    if (id === "mars") return this.teleport(castle.spawn.x, castle.spawn.z);
    const f = forts.list.find((f) => f.house.id === id);
    this.teleport(f.gate.x + 0.5, f.gate.z + 4);
  },
};
