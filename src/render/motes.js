// Things drifting in the air around Kael, one pixel each: gold dust motes in the meadows, snow in the
// cold north, rising embers over the ash wastes, blown sand in the dunes. They wrap around a box that
// follows the player, so a few hundred points fill the view.

import * as THREE from "three";
import { B } from "../world/heightmap.js";

const N = 520;
const BOX = { x: 26, y: 9, z0: -24, z1: 10 };

const MODES = {
  dust: { color: "#ffe2a0", count: 160, fall: -0.05, drift: 0.25, twinkle: 1, add: true },
  snow: { color: "#eef4ff", count: 520, fall: 1.1, drift: 0.5, twinkle: 0, add: false },
  ember: { color: "#ff8a3a", count: 220, fall: -0.6, drift: 0.35, twinkle: 1, add: true },
  sand: { color: "#f0b880", count: 260, fall: 0.15, drift: 2.2, twinkle: 0, add: false },
};

export class Motes {
  constructor(scene) {
    this.pos = new Float32Array(N * 3);
    this.col = new Float32Array(N * 4); // rgba: three reads vertex alpha when colour has four components
    this.seed = new Float32Array(N);
    for (let k = 0; k < N; k++) {
      this.pos[k * 3] = (Math.random() * 2 - 1) * BOX.x;
      this.pos[k * 3 + 1] = Math.random() * BOX.y;
      this.pos[k * 3 + 2] = BOX.z0 + Math.random() * (BOX.z1 - BOX.z0);
      this.seed[k] = Math.random() * 100;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.PointsMaterial({ size: 1, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    scene.add(this.points);
    this.mode = "dust";
    this.mix = 0; // fades between modes
    this.base = new THREE.Color();
    this.origin = new THREE.Vector3();
  }

  modeFor(map, x, z) {
    const k = map.idx(Math.floor(x), Math.floor(z));
    const b = map.biome[k];
    return b === B.COLD || b === B.SNOW ? "snow" : b === B.ASH ? "ember" : b === B.DESERT ? "sand" : "dust";
  }

  update(dt, t, center, map) {
    const want = this.modeFor(map, center.x, center.z);
    if (want !== this.mode) {
      this.mix -= dt * 1.5;
      if (this.mix <= 0) { this.mode = want; this.mix = 0; }
    } else this.mix = Math.min(1, this.mix + dt * 0.8);
    const M = MODES[this.mode];
    this.mat.blending = M.add ? THREE.AdditiveBlending : THREE.NormalBlending;
    this.base.set(M.color);
    this.origin.copy(center);
    const p = this.pos;
    for (let k = 0; k < N; k++) {
      const s = this.seed[k];
      const on = k < M.count ? this.mix : 0;
      let x = p[k * 3], y = p[k * 3 + 1], z = p[k * 3 + 2];
      x += (Math.sin(t * 0.7 + s) * M.drift + (this.mode === "sand" ? M.drift : 0)) * dt;
      y -= M.fall * dt * (0.6 + (s % 1) * 0.8);
      z += Math.cos(t * 0.5 + s * 1.3) * M.drift * 0.4 * dt;
      // wrap inside the box around the player
      const lx = x - center.x, lz = z - center.z;
      if (lx > BOX.x) x -= BOX.x * 2; else if (lx < -BOX.x) x += BOX.x * 2;
      if (lz > BOX.z1) z -= BOX.z1 - BOX.z0; else if (lz < BOX.z0) z += BOX.z1 - BOX.z0;
      if (y < center.y - 1) y += BOX.y; else if (y > center.y + BOX.y) y -= BOX.y;
      p[k * 3] = x; p[k * 3 + 1] = y; p[k * 3 + 2] = z;
      const tw = M.twinkle ? Math.max(0, Math.sin(t * (1.5 + (s % 2)) + s * 7)) : 0.8 + 0.2 * Math.sin(s);
      const a = on * tw;
      this.col[k * 4] = this.base.r; this.col[k * 4 + 1] = this.base.g; this.col[k * 4 + 2] = this.base.b; this.col[k * 4 + 3] = a;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}
