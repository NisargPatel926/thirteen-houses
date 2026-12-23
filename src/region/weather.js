// The weather: clear, cloudy, rain, storm, snow and fog, each eased into the next. Left to itself it changes
// every few minutes. Rain wets the ground and snow lies on it, and both linger after the sky has cleared.

import * as THREE from "three";
import { ENV } from "./env.js";

const { clamp } = THREE.MathUtils;
export const WEATHERS = {
  clear: { cloud: 0.22, rain: 0, snowfall: 0, fog: 0, wind: 0.9, dark: 0, storm: 0 },
  cloudy: { cloud: 0.68, rain: 0, snowfall: 0, fog: 0.08, wind: 1.3, dark: 0.1, storm: 0 },
  rain: { cloud: 0.92, rain: 0.7, snowfall: 0, fog: 0.22, wind: 1.6, dark: 0.35, storm: 0 },
  storm: { cloud: 1, rain: 1, snowfall: 0, fog: 0.25, wind: 2.7, dark: 0.6, storm: 1 },
  snow: { cloud: 0.85, rain: 0, snowfall: 1, fog: 0.35, wind: 0.9, dark: -0.1, storm: 0 },
  fog: { cloud: 0.5, rain: 0, snowfall: 0, fog: 1, wind: 0.4, dark: 0, storm: 0 },
};
const NEXT = { clear: ["cloudy", "cloudy", "clear", "fog"], cloudy: ["clear", "rain", "rain", "storm", "snow"], rain: ["cloudy", "storm", "clear"], storm: ["rain", "cloudy"], snow: ["cloudy", "clear"], fog: ["clear", "clear", "cloudy"] };

export class Weather {
  constructor(scene, small) {
    this.kind = "clear"; this.auto = true;
    this.now = { ...WEATHERS.clear };
    this.left = 100; this.boltIn = 4; this.flashT = 9;
    this.calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.onThunder = () => {}; this.onChange = () => {};
    const n = small ? 1600 : 3600;
    this.u = { time: ENV.time, box: { value: 40 }, eye: { value: new THREE.Vector3() }, amount: { value: 0 }, flake: { value: 0 }, blow: { value: 0 }, high: { value: 1 }, tint: { value: new THREE.Color() } };
    const g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(n * 4);
    for (let k = 0; k < n * 4; k++) seed[k] = Math.random();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = n;
    this.drops = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; uniform float time, box, amount, flake, blow, high; uniform vec3 eye; varying vec2 vQ; varying float vA;
        void main() {
          // a box of drops that travels with the eye: each falls through it and comes in again at the top
          vec3 v = mix(vec3(blow * 0.35, -1.6 - aSeed.w * 0.4, 0.1), vec3(blow * 0.12, -0.13 - aSeed.w * 0.07, 0.03), flake) * box;
          vec3 p = aSeed.xyz * box + v * time;
          p.xz += flake * vec2(sin(time * 1.3 + aSeed.w * 40.0), cos(time + aSeed.x * 40.0)) * 0.015 * box;
          p = mod(p - eye, box) - box * 0.5 + eye;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          vec3 dir = normalize(mat3(viewMatrix) * v), side = normalize(cross(dir, normalize(mv.xyz)));
          vec2 q = position.xy;
          vec3 rain = side * q.x * 0.00062 * box + dir * q.y * (0.013 + 0.014 * aSeed.x) * box, snow = vec3(q * (0.0022 + 0.0026 * aSeed.x) * box, 0.0);
          mv.xyz += mix(rain, snow, flake);
          vA = step(aSeed.w, amount) * smoothstep(0.1, 0.3, -mv.z / box) * high;
          vQ = q; gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: "varying vec2 vQ; varying float vA; uniform float flake; uniform vec3 tint; void main() { float a = mix((1.0 - abs(vQ.x)) * (1.0 - vQ.y * vQ.y) * 0.5, smoothstep(1.0, 0.3, length(vQ)) * 0.9, flake) * vA; if (a < 0.01) discard; gl_FragColor = vec4(tint, a); }",
    }));
    this.drops.frustumCulled = false; this.drops.renderOrder = 20; this.drops.visible = false;
    scene.add(this.drops);
    this.bolt = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3.2, 5), transparent: true, fog: false, side: THREE.DoubleSide, depthWrite: false }));
    this.bolt.frustumCulled = false; this.bolt.visible = false;
    scene.add(this.bolt);
  }

  set(kind, auto = false) { this.kind = kind; this.auto = auto; this.left = 90 + Math.random() * 120; this.onChange(kind, auto); }
  snap() { Object.assign(this.now, WEATHERS[this.kind]); ENV.wet.value = this.now.rain > 0.3 ? 1 : 0; ENV.snow.value = this.now.snowfall ? 0.85 : 0; }

  /** pace: how fast the clock runs, so a paused day keeps its weather. */
  update(dt, rig, look, cold, pace) {
    if (this.auto && (this.left -= dt * pace) < 0) { const l = NEXT[this.kind]; this.set(l[Math.floor(Math.random() * l.length)], true); }
    const to = WEATHERS[this.kind], n = this.now, e = 1 - Math.exp(-dt * 0.45);
    for (const k in n) n[k] += (to[k] - n[k]) * e;
    const hard = clamp((n.cloud - 0.7) * 5, 0, 1), rain = n.rain * hard, flakes = n.snowfall * hard;
    ENV.wind.value = n.wind; ENV.cloud.value = n.cloud;
    ENV.drift.value.x -= dt * (3 + n.wind * 5); ENV.drift.value.y -= dt * (1 + n.wind * 1.5);
    ENV.wet.value = clamp(ENV.wet.value + dt * (rain > 0.05 ? rain * 0.12 : -0.025), 0, 1);
    ENV.snow.value = clamp(ENV.snow.value + dt * (flakes > 0.05 ? flakes * 0.05 : -0.022 - rain * 0.05), 0, 0.9);

    // over the snow country it falls as snow whatever it does elsewhere, and there is always a little in the air
    const flake = flakes > rain ? 1 : cold > 0.5 ? 1 : 0, amount = Math.max(rain, flakes, cold > 0.5 ? (cold - 0.5) * 0.7 : 0);
    this.drops.visible = amount > 0.02;
    if (this.drops.visible) {
      const cam = rig.camera, box = clamp(rig.dist * 1.1, 26, 900), u = this.u;
      u.box.value = box; u.flake.value = flake; u.amount.value = amount; u.blow.value = n.wind; u.high.value = 1 - 0.7 * THREE.MathUtils.smoothstep(rig.now.view, 500, 1300);
      u.eye.value.copy(cam.position).addScaledVector(cam.getWorldDirection(this.v ??= new THREE.Vector3()), box * 0.42);
      u.tint.value.copy(look.haze).lerp(this.white ??= new THREE.Color("#ffffff"), flake ? 0.75 : 0.7).multiplyScalar(1.1 - ENV.night.value * 0.5);
    }

    // lightning: one soft swell of light at a time, and the thunder after it
    this.flashT += dt;
    if (n.storm > 0.6 && (this.boltIn -= dt) < 0) { this.boltIn = 5 + Math.random() * 11; this.strike(rig); }
    ENV.flash.value = this.calm ? 0 : Math.max(0, 1 - this.flashT / 0.55) ** 1.6 * 0.8;
    this.bolt.visible = this.flashT < 0.3; this.bolt.material.opacity = 1 - this.flashT / 0.3;
  }
  strike(rig) {
    this.flashT = 0;
    const a = rig.now.yaw + Math.PI + (Math.random() - 0.5) * 0.7, D = clamp(rig.dist * 0.6, 130, 900), x0 = rig.now.x + Math.sin(a) * D, z0 = rig.now.z + Math.cos(a) * D, y0 = rig.groundAt(x0, z0), top = y0 + 260 + rig.dist * 0.1;
    const pos = [], idx = [], c = Math.cos(rig.now.yaw), s = Math.sin(rig.now.yaw), line = (x, y, z, to, w, fork) => {
      while (y > to) { const l = 9 + Math.random() * 16, off = (Math.random() - 0.5) * 18, nx = x + off * c, nz = z - off * s, k = pos.length / 3; pos.push(x - w * c, y, z + w * s, x + w * c, y, z - w * s, nx - w * c, y - l, nz + w * s, nx + w * c, y - l, nz - w * s); idx.push(k, k + 1, k + 3, k, k + 3, k + 2); if (fork && Math.random() < 0.2) line(nx, y - l, nz, y - l - 60, w * 0.5, false); x = nx; z = nz; y -= l; }
    };
    line(x0, top, z0, y0, 0.5 + D * 0.0016, true);
    this.bolt.geometry.dispose(); this.bolt.geometry = new THREE.BufferGeometry();
    this.bolt.geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); this.bolt.geometry.setIndex(idx);
    this.onThunder(clamp(D / 340, 0.4, 2.6));
  }
}

/** Wind, rain and thunder, made from noise. It borrows the game's audio context once there is one. */
export class WeatherSound {
  constructor(sound) { this.sound = sound; }
  start() {
    const ctx = this.sound.ctx;
    if (this.ctx || !ctx) return;
    this.ctx = ctx;
    const n = ctx.sampleRate * 4, buf = (this.buf = ctx.createBuffer(1, n, ctx.sampleRate)), d = buf.getChannelData(0);
    let b = 0;
    for (let k = 0; k < n; k++) { const w = Math.random() * 2 - 1; b = b * 0.97 + w * 0.03; d[k] = w * 0.35 + b * 2.4; }
    for (let k = 0; k < 4000; k++) { const t = k / 4000; d[k] = d[k] * t + d[n - 4000 + k] * (1 - t); }
    this.out = ctx.createGain(); this.out.gain.value = 0; this.out.connect(ctx.destination);
    const loop = (type, f, q) => { const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf; s.loop = true; s.loopEnd = 4 - 4000 / ctx.sampleRate; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl).connect(g).connect(this.out); s.start(0, Math.random() * 3); return { fl, g }; };
    this.rain = loop("highpass", 1400, 0.4); this.patter = loop("bandpass", 480, 0.8); this.wind = loop("bandpass", 260, 1.4);
  }
  update(n, t, high) {
    if (!this.ctx) return this.start();
    const c = this.ctx.currentTime, far = clamp(1 - high * 0.6, 0.3, 1), set = (p, v) => p.setTargetAtTime(v, c, 0.4);
    set(this.out.gain, this.sound.muted ? 0 : 0.5);
    set(this.rain.g.gain, n.rain * 0.16 * far); set(this.patter.g.gain, n.rain * 0.2 * far);
    set(this.wind.g.gain, clamp((n.wind - 0.7) * 0.22 + high * 0.1, 0.02, 0.5) * (0.7 + 0.3 * Math.sin(t * 0.5) * Math.sin(t * 0.23)));
    set(this.wind.fl.frequency, 210 + n.wind * 90 + Math.sin(t * 0.37) * 70);
  }
  thunder(delay) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.buf; f.type = "lowpass"; f.frequency.setValueAtTime(420, t); f.frequency.exponentialRampToValueAtTime(70, t + 3);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.06); g.gain.exponentialRampToValueAtTime(0.25, t + 0.7); g.gain.linearRampToValueAtTime(0.4, t + 1.1); g.gain.exponentialRampToValueAtTime(0.001, t + 3.6);
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 0.3, 3.7);
  }
}
