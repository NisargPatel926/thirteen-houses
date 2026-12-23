// What moves: chimney smoke, sailing boats, balloons, gulls and crows, fireflies, the lighthouse beam, lamp
// halos after dark, and the cloud that hangs about the high peaks.

import * as THREE from "three";
import { W, H, SEA, TOWNS, tile } from "./plan.js";
import { Mason, M } from "./mason.js";
import { Fire, setFireTime } from "../render/fires.js";
import { Rng, hash2 } from "../util/rng.js";
import { ENV } from "./env.js";

const QUAD = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
function sprites(n, attrs) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(QUAD, 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [k, a, size] of attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(a), size));
  g.instanceCount = n;
  return g;
}
const soft = (mesh, order) => { mesh.frustumCulled = false; mesh.renderOrder = order; return mesh; };

export class Life {
  constructor({ scene, land, places, small }) {
    this.land = land;
    this.u = { time: ENV.time, night: ENV.night, wind: ENV.wind, tNoise: ENV.tNoise, light: { value: new THREE.Color() }, haze: { value: new THREE.Color() }, sunAt: ENV.sunDir, sunCol: { value: new THREE.Color() }, near: { value: 1 }, far: { value: 1000 }, view: { value: 100 }, tall: { value: 800 }, down: { value: 0 }, cloud: ENV.cloud, focus: { value: new THREE.Vector3() } };
    this.group = new THREE.Group();
    scene.add(this.group);
    this.fires = places.fires.map(([kind, x, y, z, s]) => { const f = new Fire(kind, x, y, z, 420); f.group.scale.setScalar(s); f.group.traverse((o) => { if (o.isMesh) o.castShadow = false; }); this.group.add(f.group); return f; });
    this.group.add(this.smoke(places.smoke, small), (this.halo = this.halos(places.lamps)), (this.flies = this.fireflies(small ? 140 : 320)), (this.mist = this.peakCloud()), this.flocks());
    this.beams = places.beams.map(([x, y, z]) => this.beam(x, y, z));
    this.sail(places.boats);
    this.float();
  }

  smoke(list, small) {
    const P = small ? 6 : 10, at = [], inf = [];
    for (const [x, y, z, size, hex] of list) { const c = new THREE.Color(hex); for (let k = 0; k < P; k++) { at.push(x, y, z, size); inf.push(k / P + hash2(x, z, 3), c.r, c.g, c.b); } }
    return soft(new THREE.Mesh(sprites(at.length / 4, [["aAt", at, 4], ["aInf", inf, 4]]), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: `attribute vec4 aAt, aInf; uniform float time, wind; varying vec2 vQ; varying float vA; varying vec3 vC;
        void main() { float t = fract(time * 0.09 + aInf.x), s = aAt.w; vec4 mv = viewMatrix * vec4(aAt.xyz + vec3(t * t * 3.0 * wind + sin(t * 9.0 + aInf.x * 20.0) * 0.3, t * 7.5, t * 1.5 * wind) * s, 1.0);
          mv.xy += position.xy * (0.4 + t * 2.1) * s; vQ = position.xy; vA = smoothstep(0.0, 0.1, t) * (1.0 - t) * (1.0 - smoothstep(520.0, 760.0, -mv.z / max(1.0, s * 0.8))); vC = aInf.yzw; gl_Position = vA < 0.01 ? vec4(9.0) : projectionMatrix * mv; }`,
      fragmentShader: "varying vec2 vQ; varying float vA; varying vec3 vC; uniform vec3 light; void main() { float a = smoothstep(1.0, 0.1, length(vQ)) * vA * 0.34; if (a < 0.01) discard; gl_FragColor = vec4(vC * light, a); }",
    })), 6);
  }

  /** A soft bloom round every lamp, big enough to be seen from the clouds. */
  halos(lamps) {
    const at = [], inf = [];
    for (const [x, y, z, r, hex] of lamps) { const c = new THREE.Color(hex); at.push(x, y, z, r); inf.push(c.r, c.g, c.b, hash2(x, z, 5)); }
    return soft(new THREE.Mesh(sprites(lamps.length, [["aAt", at, 4], ["aInf", inf, 4]]), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.u,
      vertexShader: `attribute vec4 aAt, aInf; uniform float time, night, tall; varying vec2 vQ; varying vec3 vC;
        void main() { vec4 mv = viewMatrix * vec4(aAt.xyz, 1.0); float px = 2.0 * -mv.z / (projectionMatrix[1][1] * tall), r = max(aAt.w * 0.3, px * 2.4), dim = aAt.w * 0.3 / r; mv.xy += position.xy * r; mv.z += 0.8; vQ = position.xy;
          vC = aInf.rgb * night * mix(0.55, 1.0, 1.0 - dim) * (0.6 + 0.4 * dim) * (0.92 + 0.08 * sin(time * 5.0 + aInf.w * 60.0)); gl_Position = night < 0.02 ? vec4(9.0) : projectionMatrix * mv; }`,
      fragmentShader: "varying vec2 vQ; varying vec3 vC; void main() { float d = length(vQ), a = max(0.0, 1.0 - d); gl_FragColor = vec4(vC * a * a * a * 1.1, 1.0); }",
    })), 7);
  }

  fireflies(n) {
    const seed = Array.from({ length: n * 4 }, () => Math.random());
    return soft(new THREE.Mesh(sprites(n, [["aSeed", seed, 4]]), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...this.u, tHeight: { value: null }, on: { value: 0 } },
      vertexShader: `attribute vec4 aSeed; uniform float time, on; uniform vec3 focus; uniform highp sampler2D tHeight; varying vec2 vQ; varying float vA;
        void main() { float B = 110.0; vec2 p = aSeed.xy * B + vec2(sin(time * 0.31 + aSeed.z * 40.0), cos(time * 0.27 + aSeed.w * 40.0)) * 2.6; p = mod(p - focus.xz, B) - B * 0.5 + focus.xz;
          float y = texelFetch(tHeight, clamp(ivec2(p), ivec2(0), textureSize(tHeight, 0) - 1), 0).r; vec4 mv = viewMatrix * vec4(p.x, y + 0.7 + aSeed.z * 2.4 + sin(time * 0.9 + aSeed.x * 30.0) * 0.4, p.y, 1.0); mv.xy += position.xy * 0.42; vQ = position.xy;
          vA = on * smoothstep(0.2, 0.9, sin(time * (0.8 + aSeed.w) + aSeed.y * 50.0)) * step(0.35, y) * step(y, 60.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: "varying vec2 vQ; varying float vA; void main() { float d = length(vQ); gl_FragColor = vec4(vec3(0.85, 1.0, 0.35) * (smoothstep(0.24, 0.1, d) * 2.0 + pow(max(0.0, 1.0 - d), 3.0) * 0.6) * vA, 1.0); }",
    })), 8);
  }

  /** Banks of cloud clinging to the range and drifting along it; thinner when seen from straight above. */
  peakCloud() {
    const r = new Rng(77), at = [], inf = [], spots = [], towns = TOWNS.map((t) => tile([(t.box[0] + t.box[2]) / 2, (t.box[1] + t.box[3]) / 2]));
    for (let k = 0; k < 9000 && spots.length < 220; k++) { const x = r.next() * W, z = r.next() * H, y = this.land.heightAt(x, z); if (y > 80 && y < 190 && r.next() < 0.5 && !towns.some(([a, b]) => Math.hypot(a - x, b - z) < 150)) spots.push([x, y, z]); }
    for (const [x, y, z] of spots) for (let k = 0; k < 2; k++) { at.push(x + (r.next() - 0.5) * 60, y + 16 + r.next() * 40, z + (r.next() - 0.5) * 60, 20 + r.next() * 34); inf.push(r.next(), r.next(), 0.26 + r.next() * 0.26, r.next()); }
    return soft(new THREE.Mesh(sprites(at.length / 4, [["aAt", at, 4], ["aInf", inf, 4]]), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: `attribute vec4 aAt, aInf; uniform float time, down, cloud; varying vec2 vQ; varying float vA; varying vec4 vI; varying float vD;
        void main() { float t = fract(aInf.x + time * 0.0035); vec4 mv = viewMatrix * vec4(aAt.xyz + vec3((t - 0.5) * 190.0, sin(t * 6.0) * 6.0, (t - 0.5) * 50.0), 1.0); mv.xy += position.xy * vec2(1.7, 0.72) * aAt.w; vQ = position.xy; vI = aInf; vD = -mv.z;
          vA = sin(t * 3.14159) * aInf.z * mix(1.0, 0.16, down) * (0.7 + cloud * 0.5) * smoothstep(aAt.w * 0.8, aAt.w * 3.2, -mv.z); gl_Position = vA < 0.01 ? vec4(9.0) : projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vQ; varying float vA, vD; varying vec4 vI; uniform sampler2D tNoise; uniform vec3 light, haze; uniform float near, far, time;
        void main() { float d = length(vQ), n = texture2D(tNoise, vQ * vec2(0.17, 0.09) + vI.yw + time * 0.002).r * 0.65 + texture2D(tNoise, vQ * 0.31 + vI.wy).g * 0.35; float a = smoothstep(1.0, 0.25, d + (0.55 - n) * 1.3) * vA * smoothstep(1.0, 0.8, d); if (a < 0.004) discard;
          vec3 c = light * mix(0.82, 1.12, clamp(vQ.y * 0.5 + 0.5 + (n - 0.5) * 0.6, 0.0, 1.0)); gl_FragColor = vec4(mix(c, haze, smoothstep(near, far, vD) * 0.8), a); }`,
    })), 9);
  }

  /** Birds: gulls round the harbours, crows over the woods, eagles about the peaks. */
  flocks() {
    const r = new Rng(41), at = [], inf = [];
    const flock = (x, y, z, R, n, dark, big = 1) => { for (let k = 0; k < n; k++) { at.push(x + (r.next() - 0.5) * 8, y + r.next() * 7, z + (r.next() - 0.5) * 8, R * (0.7 + r.next() * 0.5)); inf.push(r.next() * 6.283 * (n > 9 ? 0.2 : 1) + (n > 9 ? n : 0), 0.7 + r.next() * 0.25, dark, big * (0.8 + r.next() * 0.4)); } };
    for (const [px, py] of [[288, 760], [156, 602], [1180, 660], [860, 735], [1055, 325], [980, 690], [210, 795], [580, 100]]) { const [x, z] = tile([px, py]); flock(x, 26, z, 34, 9, 1); }
    for (const [px, py] of [[400, 700], [640, 640], [330, 480], [790, 500], [930, 440], [700, 450], [480, 520]]) { const [x, z] = tile([px, py]); flock(x, this.land.heightAt(x, z) + 32, z, 46, 14, 0.12); }
    for (const [px, py] of [[582, 482], [600, 330], [570, 540], [566, 690]]) { const [x, z] = tile([px, py]); flock(x, this.land.heightAt(x, z) + 38, z, 90, 4, 0.3, 2.6); }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.55, 0, 0, -0.55, -1.5, 0, -0.35, 0, 0, 0.55, 1.5, 0, -0.35, 0, 0, -0.55], 3));
    g.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
    g.setAttribute("aInf", new THREE.InstancedBufferAttribute(new Float32Array(inf), 4));
    g.instanceCount = at.length / 4;
    return soft(new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: `attribute vec4 aAt, aInf; uniform float time, night; varying vec3 vC; uniform vec3 light;
        void main() { float a = aInf.x + time * aInf.y * 9.0 / aAt.w, gl = smoothstep(-0.2, 0.5, sin(time * 0.6 + aInf.x * 3.0)); float flap = sin(time * 9.0 / sqrt(aInf.w) + aInf.x * 20.0) * mix(0.75, 0.08, gl) + 0.12;
          vec3 p = position * aInf.w * 0.8; p.y += abs(position.x) * flap * aInf.w * 0.6; vec2 f = vec2(-sin(a), cos(a)); vec3 w = vec3(p.x * f.y + p.z * f.x, p.y, -p.x * f.x + p.z * f.y);
          vC = mix(vec3(0.05, 0.05, 0.07), vec3(0.95), aInf.z) * light; gl_Position = night > 0.7 ? vec4(9.0) : projectionMatrix * viewMatrix * vec4(aAt.xyz + vec3(cos(a) * aAt.w, sin(a * 2.0) * 3.0, sin(a) * aAt.w) + w, 1.0); }`,
      fragmentShader: "varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }",
    })), 0);
  }

  beam(x, y, z) {
    const g = new THREE.BufferGeometry(), L = 190, pos = [], uv = [];
    for (const s of [1, -1]) for (const [a, b] of [[0, 1], [1, 0], [0.7, 0.7], [-0.7, 0.7]]) { pos.push(-a * 1.4, -b * 1.4, 0, a * 1.4, b * 1.4, 0, a * 13, b * 13, s * L, -a * 1.4, -b * 1.4, 0, a * 13, b * 13, s * L, -a * 13, -b * 13, s * L); uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1); }
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    const m = soft(new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: this.u, vertexShader: "varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: "varying vec2 vU; uniform float night; void main() { float a = (1.0 - vU.y) * (1.0 - vU.y) * pow(1.0 - abs(vU.x * 2.0 - 1.0), 1.5); gl_FragColor = vec4(vec3(1.0, 0.9, 0.62) * a * night * 0.4, 1.0); }" })), 10);
    m.position.set(x, y, z);
    this.group.add(m);
    return m;
  }

  /** Sailing boats on rounds of their own, wherever a loop of open sea can be found for them. */
  sail(moored) {
    const r = new Rng(9), hues = [["#f4ecdc", "#c8543c"], ["#e8c878", "#3f6c9c"], ["#f4ecdc", "#4a7a5a"], ["#d8745a", "#6a4a34"]];
    const make = ([cloth, hull], big) => {
      const m = new Mason();
      const pt = (z, y, s) => [s * (y > 0.5 ? 1 : 0.62) * Math.cos((z / 2.7) * 1.45) ** 0.8, y, z];
      for (let k = 0; k < 8; k++) { const a = -2.6 + k * 0.65, b = a + 0.65; for (const s of [1, -1]) { const p = [pt(a, -0.3, s), pt(b, -0.3, s), pt(b, 0.95, s), pt(a, 0.95, s)]; m.quad(...(s > 0 ? p.reverse() : p), M.wood, hull); } m.quad(pt(a, 0.6, -1), pt(a, 0.6, 1), pt(b, 0.6, 1), pt(b, 0.6, -1), M.wood, "#a87e52"); }
      if (big) { m.box(0, 0.5, 0.3, 0.16, 7, 0.16, M.wood, "#6a4830"); for (let k = 0; k < 5; k++) { const y0 = 1.6 + k * 1.05, y1 = y0 + 1.05, l = (y) => (7.2 - y) * 0.52, bow = (y) => Math.sin(((y - 1.6) / 5.6) * Math.PI) * 0.5; m.quad([0, y0, 0.2], [bow(y0), y0, 0.2 - l(y0)], [bow(y1), y1, 0.2 - l(y1)], [0, y1, 0.2], M.plain, cloth); m.quad([0, y0, 0.5], [bow(y0) * 0.7, y0, 0.5 + l(y0) * 0.55], [bow(y1) * 0.7, y1, 0.5 + l(y1) * 0.55], [0, y1, 0.5], M.plain, cloth); } m.box(0, 0.9, -2.2, 0.3, 0.4, 0.3, M.lamp, "#ffb45a"); }
      return m.build();
    };
    const kinds = hues.map((h) => make(h, true)), row = make(hues[3], false);
    for (const [x, y, z, yaw, s] of moored) { const b = new THREE.Mesh(row.geometry, row.material); b.castShadow = true; b.position.set(x, this.land.topAt(x, z), z); b.rotation.y = yaw; b.scale.setScalar(s); this.group.add(b); }
    this.fleet = [];
    const wet = (x, z) => x < 0 || z < 0 || x >= W || z >= H || (this.land.heightAt(x, z) < SEA - 1.1 && this.land.wl[this.land.idx(x, z)] < -50);
    const near = (cx, cz, R) => { for (let k = 0; k < 12; k++) { const a = k * 0.524; if (!wet(cx + Math.cos(a) * R, cz + Math.sin(a) * R)) return true; } return false; };
    for (let k = 0; k < 6000 && this.fleet.length < 34; k++) {
      const cx = r.next() * W, cz = r.next() * H, rx = 14 + r.next() * 60, rz = 14 + r.next() * 50;
      if (this.fleet.some((f) => Math.hypot(f.cx - cx, f.cz - cz) < 90) || !near(cx, cz, 110)) continue;
      let ok = true;
      for (let q = 0; ok && q < 28; q++) { const a = (q / 28) * 6.283; for (const e of [0.9, 1.12]) ok &&= wet(cx + Math.cos(a) * rx * e, cz + Math.sin(a) * rz * e); }
      if (!ok) continue;
      const K = kinds[this.fleet.length % 4], mesh = new THREE.Mesh(K.geometry, K.material);
      mesh.castShadow = true; mesh.scale.setScalar(1.25 + r.next() * 0.6);
      this.group.add(mesh);
      this.fleet.push({ mesh, cx, cz, rx, rz, a: r.next() * 6.283, v: (2.2 + r.next()) * (r.next() < 0.5 ? 1 : -1) });
    }
  }

  float() {
    this.balloons = [[[455, 640], ["#d8503c", "#f6ead0"]], [[760, 480], ["#3f7ab0", "#f2c040"]], [[400, 520], ["#e8a030", "#a84a7a"]], [[930, 590], ["#4a9a7a", "#f6ead0"]], [[1050, 610], ["#8a4a9a", "#f0b0c0"]]].map(([p, [a, b]], i) => {
      const m = new Mason(), R = 4.6, N = 16;
      for (let j = 0; j < 9; j++) for (let k = 0; k < N; k++) { const P = (u, v) => { const e = (u / 9) * Math.PI, q = (-v / N) * 6.283, w = Math.sin(e) * R * (e < 1.4 ? 0.72 + 0.28 * (e / 1.4) : 1); return [Math.cos(q) * Math.max(0.9, w), 8.6 - Math.cos(e) * R * 1.12 - (e < 1.4 ? (1.4 - e) * 1.1 : 0), Math.sin(q) * Math.max(0.9, w)]; }; m.quad(P(j, k), P(j, k + 1), P(j + 1, k + 1), P(j + 1, k), M.plain, (k >> 1) % 2 ? a : b); }
      m.disc(0, 13.7, 0, 1, M.plain, a, 12); m.box(0, 0, 0, 1.5, 1.2, 1.5, M.wood, "#9a7048", { under: true }); for (const s of [1, -1]) for (const q of [1, -1]) m.box(s * 0.68, 1.2, q * 0.68, 0.06, 2.2, 0.06, M.plain, "#3a3230"); m.box(0, 2, 0, 0.5, 0.5, 0.5, M.lamp, "#ff9a40");
      const mesh = m.build(), [x, z] = tile(p);
      this.group.add(mesh);
      return { mesh, x, z, i, y: 60 };
    });
  }

  update(dt, t, rig, look, maps) {
    const u = this.u, n = rig.now, day = 1 - ENV.night.value * 0.82;
    setFireTime(t);
    u.focus.value.set(n.x, 0, n.z); u.view.value = n.view; u.tall.value = rig.el.clientHeight; u.down.value = Math.max(THREE.MathUtils.smoothstep(rig.now.tilt + rig.lift, 0.55, 1.0), THREE.MathUtils.smoothstep(n.view, 500, 1100) * 1.19);
    u.light.value.copy(look.sun).multiplyScalar(look.sunK * 0.17).add(this.c ??= new THREE.Color()).lerp(look.sky, 0.45).multiplyScalar(1.0 + 0.35 * day);
    u.haze.value.copy(look.haze);
    for (const f of this.fires) f.update(dt, n);
    this.flies.material.uniforms.tHeight.value = maps.tHeight.value;
    this.flies.material.uniforms.on.value = ENV.night.value * THREE.MathUtils.clamp((190 - n.view) / 80, 0, 1) * (1 - ENV.wet.value);
    this.flies.visible = this.flies.material.uniforms.on.value > 0.01;
    this.mist.material.uniforms.near.value = this.near; this.mist.material.uniforms.far.value = this.far;
    this.beams.forEach((b, i) => { b.rotation.y = t * 0.45 + i; b.visible = ENV.night.value > 0.05; });
    for (const b of this.fleet) {
      b.a += (dt * b.v * (0.6 + ENV.wind.value * 0.4)) / Math.max(b.rx, b.rz);
      const x = b.cx + Math.cos(b.a) * b.rx, z = b.cz + Math.sin(b.a) * b.rz, s = Math.sign(b.v);
      b.mesh.position.set(x, SEA + Math.sin(t * 1.3 + b.cx) * 0.1, z);
      b.mesh.rotation.set(Math.sin(t * 0.9 + b.cz) * 0.05, Math.atan2(-Math.sin(b.a) * b.rx * s, Math.cos(b.a) * b.rz * s), Math.sin(t * 1.1 + b.cx) * 0.06 + 0.05 * ENV.wind.value);
    }
    for (const b of this.balloons) {
      const a = t * 0.02 + b.i * 1.7, x = b.x + Math.cos(a) * 70, z = b.z + Math.sin(a) * 50, y = Math.max(0, this.land.heightAt(x, z)) + 44 + Math.sin(t * 0.2 + b.i) * 4;
      b.y += (y - b.y) * Math.min(1, dt * 0.4);
      b.mesh.position.set(x, b.y, z); b.mesh.rotation.y = t * 0.05 + b.i;
    }
  }
}
