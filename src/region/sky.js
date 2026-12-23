// The hours and the light. The sun rises over the eastern sea, crosses the south and goes down behind the
// west coast; after it the moon takes the same road. Each part of the country keeps its own look
// (world/climate.js), and dusk, night and weather are laid over it.

import * as THREE from "three";
import { LOOKS_AT, W, H, tile, S } from "./plan.js";
import { LOOKS } from "../world/climate.js";
import { B } from "../world/heightmap.js";
import { ENV } from "./env.js";

const { clamp, smoothstep, lerp } = THREE.MathUtils, C = (h) => new THREE.Color(h), DEG = Math.PI / 180;
const COLOURS = ["sun", "sky", "ground", "haze", "shallow", "deep"], NUMBERS = ["sunK", "hemiK", "sat", "exposure", "vignette"];
const copy = (L) => ({ ...Object.fromEntries(COLOURS.map((k) => [k, L[k].clone()])), ...Object.fromEntries(NUMBERS.map((k) => [k, L[k]])), low: new THREE.Vector3(...(L.low.isVector3 ? L.low.toArray() : L.low)), high: new THREE.Vector3(...(L.high.isVector3 ? L.high.toArray() : L.high)) });
const mix = (a, b, t) => { for (const k of COLOURS) a[k].lerp(b[k], t); for (const k of NUMBERS) a[k] = lerp(a[k], b[k], t); a.low.lerp(b.low, t); a.high.lerp(b.high, t); return a; };

// this country's own daylight: clearer and greener than the canyon's, with blue distance
const DAY = copy(LOOKS.autumn);
DAY.haze = C("#a9c3d8"); DAY.sky = C("#b2c8f0"); DAY.shallow = C("#3fc0c4"); DAY.deep = C("#0f5a9c"); DAY.high.set(1.03, 1, 0.95); DAY.vignette = 0.32; DAY.sunK = 3.6;
const LOOK = Object.fromEntries(Object.entries(LOOKS).map(([k, L]) => [k, copy(L)]));
LOOK.lava.sunK *= 1.35; LOOK.lava.haze = C("#8a6a78"); LOOK.winter.haze = C("#c9d0ea"); LOOK.oasis.haze = C("#d8cda0"); LOOK.wood.haze = C("#7f9a8c"); LOOK.oasis.shallow = C("#46bcae"); LOOK.oasis.deep = C("#0f6a84");
const NIGHT = copy(LOOKS.night);
Object.assign(NIGHT, { haze: C("#1a2760"), sun: C("#b4c0f4"), sky: C("#7284c4"), ground: C("#363c5c"), shallow: C("#2a4c78"), deep: C("#101f48"), sat: 0.98, sunK: 1.35, hemiK: 1.6, exposure: 1.02, vignette: 0.55 });
NIGHT.low.set(0.86, 0.9, 1.18); NIGHT.high.set(1, 0.98, 1.02);
const GOLD = { sun: C("#ff9a4a"), haze: C("#f0a878"), sky: C("#a898d8") };
const GREY = { haze: C("#8d99a6"), sky: C("#a4b0c0") };

export class Sky {
  constructor(scene, land) {
    this.land = land;
    this.hour = 13.6;
    this.under = 0;
    this.look = copy(DAY); this.local = copy(DAY);
    this.sun = new THREE.DirectionalLight();
    this.hemi = new THREE.HemisphereLight();
    scene.add(this.sun, this.sun.target, this.hemi);
    scene.fog = new THREE.Fog("#a9c3d8", 100, 4000);
    this.scene = scene;
    this.dir = ENV.sunDir.value;
    this.spots = LOOKS_AT.map(([k, x, y, r, w]) => { const [a, b] = tile([x, y]); return [k, a, b, r * S, w]; });
    this.u = { top: { value: C("#5a8ad0") }, low: { value: C("#a9c3d8") }, glow: { value: C("#ffd0a0") }, sunAt: { value: new THREE.Vector3() }, moonAt: { value: new THREE.Vector3() }, tNoise: ENV.tNoise, time: ENV.time, night: ENV.night, cloud: ENV.cloud, drift: ENV.drift, flash: ENV.flash };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.u,
      vertexShader: "varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww * vec4(1.0, 1.0, 0.99999, 1.0); }",
      fragmentShader: /* glsl */ `
        varying vec3 vD; uniform vec3 top, low, glow, sunAt, moonAt; uniform sampler2D tNoise; uniform float time, night, cloud, flash; uniform vec2 drift;
        void main() {
          vec3 d = normalize(vD);
          float up = max(d.y, 0.0), s = max(0.0, dot(d, sunAt)), m = dot(d, moonAt);
          vec3 c = mix(low, top, 1.0 - exp(-up * 4.2));
          c += glow * (pow(s, 6.0) * 0.35 + pow(s, 60.0) * 0.6) * (1.0 - cloud * 0.8);
          c += vec3(1.0, 0.86, 0.6) * smoothstep(0.9993, 0.9997, s) * 5.0 * (1.0 - cloud);
          // stars, and a moon with its seas
          vec3 q = d * 90.0, cell = floor(q);
          float h = fract(sin(dot(cell, vec3(12.99, 78.23, 37.72))) * 43758.5);
          float st = smoothstep(0.28, 0.0, length(fract(q) - 0.5 - (vec3(fract(h * 7.0), fract(h * 13.0), fract(h * 29.0)) - 0.5) * 0.4)) * step(0.965, h);
          c += vec3(0.9, 0.95, 1.1) * st * night * smoothstep(0.02, 0.25, up) * (1.0 - cloud) * (0.7 + 0.5 * sin(time * 2.0 + h * 400.0));
          c += vec3(0.75, 0.82, 1.0) * (smoothstep(0.99955, 0.9997, m) * 1.6 + pow(max(0.0, m), 260.0) * 0.25) * night * (1.0 - cloud * 0.85);
          // clouds on a high ceiling
          if (up > 0.015) {
            vec2 p = d.xz / (d.y + 0.12) * 0.24 + drift / 9000.0;
            float n = texture2D(tNoise, p).r * 0.6 + texture2D(tNoise, p * 2.9 + 0.2).g * 0.28 + texture2D(tNoise, p * 8.0).b * 0.12;
            float k = smoothstep(0.66 - cloud * 0.5, 0.92 - cloud * 0.45, n) * smoothstep(0.015, 0.16, up);
            vec3 lit = mix(low * 1.05 + glow * 0.18, low * 0.62, cloud) * mix(1.12, 0.72, smoothstep(0.55, 0.95, n) * cloud);
            c = mix(c, lit + flash * vec3(0.7, 0.75, 1.0), k * 0.9);
          }
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    scene.add(this.dome);
  }

  /** How much of each look the ground round (x, z) asks for. */
  weigh(x, z, view) {
    const w = { autumn: 0, wood: 0, winter: 0, oasis: 0, lava: 0 }, r = clamp(view * 0.25, 20, 220);
    let n = 0;
    for (let k = 0; k < 13; k++) {
      const a = k * 2.4, d = r * Math.sqrt(k / 13), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, b = this.land.biome(px, pz), y = this.land.heightAt(px, pz);
      n++;
      if (b === B.COLD || b === B.SNOW || (y > 120 && b !== B.ASH)) w.winter++; else if (b === B.ASH) w.lava++; else if (b === B.DESERT) w.oasis++; else if (b === B.FOREST) w.wood++; else w.autumn++;
    }
    for (const k in w) w[k] /= n;
    for (const [k, a, b, R, s] of this.spots) { const t = smoothstep(R * 1.5 - Math.hypot(x - a, z - b), 0, R * 0.8) * s; w[k] = Math.max(w[k], t); }
    const wide = 1 - smoothstep(view, 380, 900); // from high up it is all one country
    for (const k of ["wood", "winter", "oasis", "lava"]) w[k] *= wide * 0.85;
    return w;
  }

  update(dt, rig, weather, snap) {
    const n = rig.now, w = (this.w = this.weigh(n.x, n.z, n.view)), local = this.local, T = copy(DAY), e = snap ? 1 : 1 - Math.exp(-dt * 1.2);
    for (const k of ["wood", "winter", "oasis", "lava"]) if (w[k] > 0) mix(T, LOOK[k], w[k]);
    mix(local, T, e);

    // where the sun and the moon stand
    const at = (h, out) => { const a = ((h - 6) / 12) * Math.PI, el = Math.sin(a) * 58 * DEG, az = a; return out.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(Math.abs(Math.sin(az)) * 0.9 + 0.12) * Math.cos(el)).normalize(); };
    const sun = at(this.hour, this.u.sunAt.value), moon = at((this.hour + 12) % 24, this.u.moonAt.value);
    moon.y = Math.max(moon.y, -1); moon.x *= 0.8; moon.normalize();
    const el = Math.asin(sun.y), day = smoothstep(el, -7 * DEG, 5 * DEG), gold = smoothstep(el, -9 * DEG, 0) * (1 - smoothstep(el, 6 * DEG, 26 * DEG));
    ENV.night.value = 1 - day;
    const h = this.hour;
    ENV.lit.value = 0.88 * smoothstep(h, 16.6, 19) * (1 - smoothstep(h, 22, 24)) + 0.1 * (h < 6 || h > 22 ? 1 : 0) + 0.45 * smoothstep(h, 4.6, 5.6) * (1 - smoothstep(h, 6.4, 7.6));

    const L = this.look;
    mix(L, local, 1);
    const night = 1 - day;
    if (gold > 0) { L.sun.lerp(GOLD.sun, gold * 0.72); L.haze.lerp(GOLD.haze, gold * 0.68); L.sky.lerp(GOLD.sky, gold * 0.5); L.high.x += gold * 0.05; L.high.z -= gold * 0.05; }
    if (night > 0) { mix(L, NIGHT, night * (1 - w.lava * 0.35)); }
    // one light does for both: it fades out as the sun sets and comes back as the moon
    const bySun = el > -1.5 * DEG;
    this.dir.copy(bySun ? sun : moon);
    this.dir.y = Math.max(this.dir.y, 0.12); this.dir.normalize();
    const strength = bySun ? smoothstep(el, -1.5 * DEG, 7 * DEG) : smoothstep(-el, 1.5 * DEG, 9 * DEG);
    const veil = weather.now.cloud * 0.55 + weather.now.fog * 0.4 + weather.now.dark * 0.3;
    L.sunK *= strength * (1 - Math.min(0.88, veil));
    const wide = smoothstep(n.view, 420, 1100); // a whole country of small shadows would read as gloom
    L.hemiK *= (1 + veil * 0.55 - weather.now.dark * 0.2) * (1 + wide * 0.45); L.sunK *= 1 + wide * 0.12;
    const grey = clamp(weather.now.cloud * 0.55 + weather.now.fog * 0.5 + weather.now.dark * 0.25, 0, 1), dim = lerp(1, 0.16, night) * (1 - weather.now.dark * 0.3);
    this.g ??= C("#000");
    L.haze.lerp(this.g.copy(GREY.haze).multiplyScalar(dim), grey * 0.85);
    L.sky.lerp(this.g.copy(GREY.sky).multiplyScalar(lerp(1, 0.5, night)), grey * 0.7);
    L.shallow.lerp(this.g.copy(GREY.haze).multiplyScalar(0.45 * dim), grey * 0.4); L.deep.multiplyScalar(1 - grey * 0.25);
    L.sat *= 1 - grey * 0.16;
    L.hemiK *= 1 + gold * 0.45 * (1 - night * 0.5); // the sky goes on glowing after the sun has gone
    // the eye opens in the shadow of the mountains
    const sh = this.dir, y0 = this.land.topAt(n.x, n.z) + 3, flat = Math.max(0.05, Math.hypot(sh.x, sh.z));
    let hid = 0;
    for (let k = 1; k <= 26 && !hid; k++) { const s = k * 16, x = n.x + (sh.x / flat) * s, z = n.z + (sh.z / flat) * s; if (x > 0 && z > 0 && x < W && z < H && this.land.heightAt(x, z) > y0 + (sh.y / flat) * s) hid = 1; }
    this.under += (hid * (1 - night) * (1 - wide) - this.under) * (snap ? 1 : 1 - Math.exp(-dt * 1.1));
    L.exposure *= 1 + this.under * 0.5;
    const F = ENV.flash.value;

    this.sun.color.copy(L.sun); this.sun.intensity = L.sunK;
    this.hemi.color.copy(L.sky); this.hemi.groundColor.copy(L.ground); this.hemi.intensity = L.hemiK + F * 2.2;
    this.u.low.value.copy(L.haze); this.u.top.value.copy(L.sky).multiplyScalar(lerp(0.52, 0.2, night)).lerp(L.haze, grey * 0.6);
    this.u.top.value.b *= 1.12;
    this.u.glow.value.copy(L.sun).multiplyScalar(strength * (bySun ? 1 : 0));

    // haze: deep and blue on a clear day, close in fog and rain
    const f = this.scene.fog, thick = Math.max(weather.now.fog, weather.now.rain * 0.4, weather.now.snowfall * 0.55), d = rig.dist;
    f.color.copy(L.haze);
    f.near = d * lerp(1, 0.72, thick) + lerp(220, 0, thick);
    f.far = d * lerp(1.35, 1.12, thick) + lerp(3600, 320, thick);
    this.dome.position.copy(rig.camera.position);
    return L;
  }
}
