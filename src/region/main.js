// Sinnoh: a whole region to look around in, with no one in it. Entry point of region.html.

import "@fontsource-variable/nunito";
import * as THREE from "three";
import { W, H, TOWNS, SITES, tile } from "./plan.js";
import { ENV, initEnv, layGlow } from "./env.js";
import { loadLand, Ground, buildWater } from "./land.js";
import { Places } from "./places.js";
import { Forest } from "./trees.js";
import { Rig } from "./rig.js";
import { Sky } from "./sky.js";
import { Weather, WeatherSound } from "./weather.js";
import { Life } from "./life.js";
import { Ui } from "./ui.js";
import { loadKit } from "../world/kit.js";
import { loadBuildMats } from "../world/buildMats.js";
import { Post } from "../render/post.js";
import { Sound } from "../audio/sound.js";

const DEG = Math.PI / 180, DAY_SECONDS = 600, { clamp } = THREE.MathUtils;
const $ = (s) => document.querySelector(s), canvas = $("#view"), loading = $("#loading");
const progress = (p) => loading.style.setProperty("--p", p * 100 + "%");
const small = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 900;
const breathe = () => new Promise((r) => setTimeout(r, 0));

async function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the last pass of render/post.js does the display curve
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(22, 1, 1, 5000), post = new Post(renderer);
  initEnv();
  progress(0.08);
  let got = 0;
  const step = (p) => p.then((v) => (progress(0.08 + ++got * 0.13), v));
  const [land, kit, , data] = await Promise.all([step(loadLand("region/land.glb")), step(loadKit()), step(loadBuildMats()), step(fetch("region/places.json").then((r) => r.json()))]);
  await breathe();
  const ground = new Ground(land, kit, scene);
  buildWater(land, ground, scene);
  progress(0.68); await breathe();
  const places = new Places(data, land, kit, scene);
  layGlow(places.lamps);
  progress(0.8); await breathe();
  ENV.nearR.value = small ? 58 : 128;
  const forest = new Forest({ land, kit, scene, renderer, extra: places.trees, busy: (x, z, r) => land.roomAt(x, z) < r });
  progress(0.92); await breathe();
  const sky = new Sky(scene, land), weather = new Weather(scene, small), life = new Life({ scene, land, places, small });
  const rig = new Rig(camera, land, canvas), sound = new Sound(), airs = new WeatherSound(sound);
  weather.onThunder = (d) => airs.thunder(d);

  const sun = sky.sun, sc = sun.shadow.camera, SHADOW = small ? 2048 : 4096;
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW, SHADOW);
  sun.shadow.radius = 2.4;
  sun.shadow.intensity = 0.78; // the range throws a very long shadow, and there are towns in it

  // ---- places to go ------------------------------------------------------------------------------------------
  const spots = [
    ...TOWNS.map((t) => { const p = data.towns.find((q) => q.id === t.id); return { id: t.id, name: t.name, full: t.full ?? t.name, sub: t.sub, town: 1, big: 0, x: p.centre[0], z: p.centre[1], y: p.level, r: p.radius, top: 16, music: t.music, go: { view: p.radius * 1.55, tilt: 40 * DEG, yaw: (t.yaw ?? 0) * DEG } }; }),
    ...SITES.map((s) => { const [x, z] = tile(s.at); const tag = s.tag && tile(s.tag); return { id: s.id, tag: tag && { x: tag[0], y: land.topAt(...tag), z: tag[1] }, name: s.name, full: s.name, sub: s.sub, town: 0, big: ["coronet", "stark", "league"].includes(s.id) ? 1 : 0, x, z, y: land.topAt(x, z), r: s.view * 0.5, top: 14, music: s.music, go: { view: s.view, tilt: (s.tilt ?? 38) * DEG, yaw: (s.yaw ?? 0) * DEG } }; }),
  ];
  const whole = () => { const a = camera.aspect; return { x: W / 2, z: H / 2 + 120, view: clamp(a > 1.28 ? 1720 : 2050 / Math.max(0.6, a), 900, 3300), tilt: 62 * DEG, yaw: 0 }; };
  const go = (id) => { const s = spots.find((q) => q.id === id); const a = camera.aspect; rig.flyTo({ x: s.x, z: s.z, ...s.go, view: s.go.view * (a < 1 ? 1.35 : 1) }); ui.place(s.full, s.sub); };
  let running = true;
  const wake = () => { sound.unlock(); airs.start(); };
  const ui = new Ui($("#ui"), spots, {
    go, map: () => rig.flyTo(whole()),
    run: () => (running = !running),
    hour: (h) => { sky.hour = h; running = false; },
    sky: (k) => { if (k === "auto") weather.set(weather.kind, true); else weather.set(k); },
    sound: () => { wake(); ui.sound(sound.toggleMute()); },
  });
  weather.onChange = (k, a) => ui.weather(k, a);
  ui.weather(weather.kind, weather.auto);
  ui.sound(sound.muted);
  window.addEventListener("pointerdown", wake, { once: true });
  window.addEventListener("keydown", wake, { once: true });

  // ---- size and pace -----------------------------------------------------------------------------------------
  const maxPixels = small ? 1.5e6 : 2560 * 1440;
  let quality = 1, ratio = 1;
  const resize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    ratio = Math.min(devicePixelRatio, small ? 2 : 2, Math.sqrt(maxPixels / (w * h))) * quality;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    post.setSize(Math.round(w * ratio), Math.round(h * ratio));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    ui.em = null;
  };
  window.addEventListener("resize", resize);
  resize();
  // when frames come slowly, draw fewer pixels and fewer full trees; when there is room, put them back
  let slow = 0, fast = 0;
  const pace = (ms) => {
    if (document.hidden || ms > 400 || window.__still) return;
    slow = ms > 29 ? slow + 1 : Math.max(0, slow - 2); fast = ms < 15 ? fast + 1 : 0;
    if (slow > 50 && quality > 0.5) { quality *= 0.84; ENV.nearR.value = Math.max(40, ENV.nearR.value * 0.85); slow = 0; resize(); }
    else if (fast > 900 && quality < 1) { quality = Math.min(1, quality * 1.12); fast = 0; resize(); }
  };

  // ---- the shadow box: fitted to what is in view, snapped to its own texels ---------------------------------------
  const F = new THREE.Vector3(), L = new THREE.Vector3(), R = new THREE.Vector3(), U = new THREE.Vector3(), lastDir = new THREE.Vector3();
  let lastKey = "", lastShadow = 0;
  const shadows = (t) => {
    const n = rig.now, tilt = n.tilt + rig.lift, low = 1 - clamp((tilt - 14 * DEG) / (40 * DEG), 0, 1);
    let half = clamp(n.view * (0.95 + low * 1.5) * Math.max(1, camera.aspect * 0.72), 34, 1500);
    half = 2 ** (Math.ceil(Math.log2(half) * 4) / 4); // sizes change in steps, so the shadows don't shimmer while zooming
    F.set(n.x - Math.sin(n.yaw) * half * low * 0.55, rig.y, n.z - Math.cos(n.yaw) * half * low * 0.55);
    if (lastDir.angleTo(ENV.sunDir.value) > 0.004) lastDir.copy(ENV.sunDir.value);
    L.copy(lastDir);
    R.set(0, 1, 0).cross(L).normalize(); U.copy(L).cross(R);
    const tx = (half * 2) / SHADOW, a = Math.round(F.dot(R) / tx) * tx, b = Math.round(F.dot(U) / tx) * tx, reach = half * 1.3 + 420;
    const key = [half, a.toFixed(2), b.toFixed(2), L.x.toFixed(4), L.y.toFixed(4)].join();
    const moved = key !== lastKey;
    if (!moved && t - lastShadow < 0.5) return;
    lastKey = key; lastShadow = t;
    F.copy(R).multiplyScalar(a).addScaledVector(U, b).addScaledVector(L, n.x * L.x + rig.y * L.y + n.z * L.z);
    sun.target.position.copy(F); sun.position.copy(F).addScaledVector(L, reach);
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
    sc.left = sc.bottom = -half; sc.right = sc.top = half; sc.near = 1; sc.far = reach * 2 + 200;
    sc.updateProjectionMatrix();
    sun.shadow.normalBias = clamp(tx * 0.9, 0.03, 1.6); sun.shadow.bias = -0.0002 - tx * 0.0006;
    renderer.shadowMap.needsUpdate = true;
  };

  // ---- frame ---------------------------------------------------------------------------------------------------
  let t = 0, last = performance.now(), frames = 0, here = null;
  const draw = (dt, snap) => {
    t += dt; frames++;
    ENV.time.value = t;
    if (running) sky.hour = (sky.hour + (dt * 24) / DAY_SECONDS) % 24;
    rig.update(dt);
    const n = rig.now, look = sky.update(dt, rig, weather, snap), detail = small ? 0.75 : 1;
    weather.update(dt, rig, look, sky.w.winter, running ? 1 : 0.25);
    ground.colours.shallow.value.copy(look.shallow); ground.colours.deep.value.copy(look.deep);
    ground.update(camera, detail);
    places.update(dt, camera, small ? 190 : 300, ENV.wind.value);
    forest.update(camera, rig.y, small ? 0.8 : 1);
    life.near = scene.fog.near; life.far = scene.fog.far;
    life.update(dt, t, rig, look, ground.maps);
    shadows(t);

    post.setLook(look);
    const u = post.finalMat.uniforms, tilt = n.tilt + rig.lift, low = 1 - clamp((tilt - 12 * DEG) / (34 * DEG), 0, 1);
    u.focusBand.value = n.view * (0.42 + low * 2.4); u.focusRange.value = n.view * (1.5 + low * 9);
    u.shaftColor.value.multiplyScalar(clamp(1 - n.view / 420, 0, 1) * (1 - weather.now.cloud * 0.7));
    u.dofK.value = 0.9; u.bandK.value = (0.62 - 0.6 * low) * (n.view > 900 ? 0.45 : 1);
    post.aoMat.uniforms.aoRadius.value = clamp(n.view / 46, 0.8, 26); post.aoBlurMat.uniforms.edge.value = 4 / clamp(n.view / 46, 0.8, 26);
    u.aoK.value = n.view > 600 ? 1.1 : clamp(2.1 - n.view / 380, 1.3, 2.1);
    post.render(scene, camera, { focusDist: rig.dist, time: t });

    ui.layout(camera, rig, land, frames % 12 === 1);
    ui.time(sky.hour, running);
    if (frames % 15 === 0 && !rig.flight) {
      let best = null, bd = 1.25;
      if (n.view < 620) for (const s of spots) { const d = Math.hypot(s.x - n.x, s.z - n.z) / (s.r + n.view * 0.16); if (d < bd) { bd = d; best = s; } }
      if (best) ui.place(best.full, best.sub);
      else if (n.view >= 620) ui.place("Sinnoh", "One range, two coasts, eighteen towns");
      else if (rig.y > 60) ui.place("Mt. Coronet", "Nobody has ever walked all of it");
      else ui.place(land.topAt(n.x, n.z) < 0.5 ? "Open water" : rig.now.x < tile([566, 0])[0] ? "Western Sinnoh" : "Eastern Sinnoh", "");
      if (here !== best) { here = best; }
      if (sound.unlocked) sound.setScene(best?.music ?? (sky.w.winter > 0.5 ? "snow" : ENV.night.value > 0.6 ? "cold" : "field"));
    }
    airs.update(weather.now, t, clamp(n.view / 900, 0, 1));
    sound.update(dt);
  };
  const frame = (now) => {
    requestAnimationFrame(frame);
    if (window.__still) return;
    const ms = now - last;
    last = now;
    pace(ms);
    draw(Math.min(0.1, Math.max(0.001, ms / 1000)));
  };

  rig.jump({ ...whole(), view: whole().view * 1.12, tilt: 50 * DEG });
  sky.update(0, rig, weather, true);
  window.__game = { rig, sky, weather, ui, forest, places, ground, renderer, scene, camera, post, land, life, sun, ENV, spots, draw, go, whole, DEG, set running(v) { running = v; } };
  progress(1);
  if (window.__still === undefined) { draw(0.016, true); requestAnimationFrame(frame); rig.flyTo(whole(), 3.2); }
  loading.classList.add("gone");
  setTimeout(() => loading.remove(), 1000);
  ui.say(small ? "Drag to move, pinch to zoom, twist or slide two fingers to look around" : "Drag to move, scroll to zoom, right-drag to look around", 9000);
}

start().catch((e) => {
  console.error(e);
  loading.innerHTML = "<span>The map could not load. Reload the page to try again.</span>";
});
