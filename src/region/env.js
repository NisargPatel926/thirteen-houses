// What every material in the region shares: the hour, the weather, the drifting cloud shadows and a noise
// texture. sky.js and weather.js write these values each frame; the shaders read them.

import * as THREE from "three";
import { valueNoise } from "../util/rng.js";
import { W, H } from "./plan.js";

/** Four different tileable noises in one small texture: cheaper than working noise out in every pixel. */
function noiseTexture(n = 256) {
  const data = new Uint8Array(n * n * 4);
  const wrap = (x, y, p, s) => { // value noise that repeats every p cells
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, f = (a) => a * a * (3 - 2 * a), m = (a) => ((a % p) + p) % p;
    const g = (a, b) => valueNoise(m(a), m(b), s);
    return (g(i, j) * (1 - f(u)) + g(i + 1, j) * f(u)) * (1 - f(v)) + (g(i, j + 1) * (1 - f(u)) + g(i + 1, j + 1) * f(u)) * f(v);
  };
  for (let c = 0; c < 4; c++) {
    let lo = 1, hi = 0;
    const f = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let a = 0, amp = 0.5, p = 6;
      for (let o = 0; o < 4; o++) { a += wrap((x / n) * p, (y / n) * p, p, c * 31 + o * 7) * amp; amp *= 0.5; p *= 2; }
      f[y * n + x] = a; lo = Math.min(lo, a); hi = Math.max(hi, a);
    }
    for (let k = 0; k < n * n; k++) data[k * 4 + c] = ((f[k] - lo) / (hi - lo)) * 255;
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export const ENV = {
  time: { value: 0 },
  tNoise: { value: null },
  tGlow: { value: null }, // the light every lamp throws on what is round it, laid over the map
  flash: { value: 0 }, // lightning
  night: { value: 0 }, // 0 by day, 1 in full dark: lamps, windows, fireflies
  lit: { value: 0 }, // how many windows are lit, 0..1 (people go to bed)
  wet: { value: 0 }, // rain on the ground
  snow: { value: 0 }, // fresh snow lying
  wind: { value: 1 },
  cloud: { value: 0.3 }, // cover, 0..1
  drift: { value: new THREE.Vector2() }, // how far the clouds have blown
  sunDir: { value: new THREE.Vector3(0, 1, 0) },
  viewer: { value: new THREE.Vector3() }, // the real camera (shadow passes have their own)
  nearR: { value: 120 }, // inside this, trees are full models; outside, cards
};
export const initEnv = () => (ENV.tNoise.value = noiseTexture());

/** Declarations and helpers for a fragment shader. */
export const ENV_GLSL = /* glsl */ `
  uniform float time, night, lit, wet, snow, wind, cloud;
  uniform vec2 drift;
  uniform sampler2D tNoise, tGlow;
  // the shadow of the clouds passing over: 1 in the open, darker beneath one
  float cloudShade(vec2 p) {
    vec2 q = (p + drift) / 560.0;
    float n = texture2D(tNoise, q).r * 0.65 + texture2D(tNoise, q * 2.7 + 0.31).g * 0.35;
    float c = smoothstep(0.72 - cloud * 0.5, 0.92 - cloud * 0.42, n);
    return 1.0 - c * mix(0.5, 0.3, cloud) * (1.0 - night * 0.6);
  }
  // this country's leaves are emerald, not olive
  vec3 leaf(vec3 c) { return mix(c, c * vec3(0.66, 1.16, 1.12), smoothstep(0.0, 0.25, (c.g - max(c.r, c.b)) / (c.g + 0.001))) * 1.12; }
  // from far off the woods run together into rounded masses, lime where they face the sun and teal where they don't
  vec3 canopy(vec2 p) {
    vec2 q = p + (texture2D(tNoise, p / 61.0).rg - 0.5) * 16.0;
    float a = texture2D(tNoise, q / 330.0).g, b = texture2D(tNoise, (q + vec2(-7.0, 6.0)) / 330.0).g, c = texture2D(tNoise, p / 95.0).r - texture2D(tNoise, (p + vec2(-3.0, 3.0)) / 95.0).r;
    return mix(vec3(0.012, 0.13, 0.095), vec3(0.17, 0.43, 0.07), clamp(0.46 + (a - b) * 3.4 + c * 1.6, 0.0, 1.0));
  }
  vec3 glowAt(vec2 p) { vec3 g = texture2D(tGlow, p / vec2(${W}.0, ${H}.0)).rgb; return g * g * night * 4.5; }
`;
export function useEnv(shader) {
  for (const k of ["time", "night", "lit", "wet", "snow", "wind", "cloud", "drift", "tNoise", "tGlow"]) shader.uniforms[k] = ENV[k];
}

/** Lay every lamp ([x, y, z, reach, colour]) on one small map of the whole region. */
export function layGlow(lamps) {
  const w = W >> 1, h = H >> 1, f = new Float32Array(w * h * 3), c = new THREE.Color();
  for (const [x, , z, reach, hex] of lamps) {
    c.set(hex);
    const r = reach * 1.5, R = Math.ceil(r / 2), ci = Math.round(x / 2 - 0.5), cj = Math.round(z / 2 - 0.5);
    for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
      if (i < 0 || j < 0 || i >= w || j >= h) continue;
      const d = Math.hypot((i + 0.5) * 2 - x, (j + 0.5) * 2 - z) / r, k = Math.max(0, 1 - d) ** 2, p = (j * w + i) * 3;
      f[p] += c.r * k; f[p + 1] += c.g * k; f[p + 2] += c.b * k;
    }
  }
  const data = new Uint8Array(w * h * 4);
  for (let k = 0; k < w * h; k++) for (let q = 0; q < 3; q++) data[k * 4 + q] = Math.min(1, Math.sqrt(f[k * 3 + q] * 0.6)) * 255;
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  ENV.tGlow.value = t;
}
