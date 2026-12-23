// The free camera. It looks at a spot on the ground from a distance, a turn and a tilt. High up it sees with
// a long lens, like the rest of thirteen-houses, so the land reads as a model on a table; as it tilts towards
// the horizon the lens widens, and the mountains stand up over you.

import * as THREE from "three";
import { W, H } from "./plan.js";

const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, DEG = Math.PI / 180;
export const TILT = [5 * DEG, 84 * DEG], VIEW = [16, 1750];
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export class Rig {
  constructor(camera, land, el) {
    this.camera = camera;
    this.land = land;
    // where we are and where we are heading: view = how many units tall the picture is at the target
    this.now = { x: W / 2, z: H / 2, view: 1500, yaw: 0, tilt: 58 * DEG };
    this.goal = { ...this.now };
    this.y = 0; this.lift = 0; this.vel = { x: 0, z: 0 };
    this.keys = new Set();
    this.el = el;
    this.touched = () => {};
    this.listen(el);
  }

  listen(el) {
    const ptr = new Map();
    let mode = null, pinch = null, tap = null;
    const two = () => { const [a, b] = [...ptr.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x) }; };
    el.addEventListener("pointerdown", (e) => {
      el.setPointerCapture(e.pointerId);
      ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.flight = null; this.vel.x = this.vel.z = 0;
      this.touched();
      mode = e.pointerType === "mouse" && (e.button === 2 || e.button === 1 || e.shiftKey || e.ctrlKey) ? "turn" : "pan";
      pinch = ptr.size === 2 ? two() : null;
      const t = performance.now();
      if (ptr.size === 1 && tap && t - tap.t < 320 && Math.hypot(tap.x - e.clientX, tap.y - e.clientY) < 24) { this.zoom(0.5, e.clientX, e.clientY); tap = null; } else tap = { t, x: e.clientX, y: e.clientY };
      e.preventDefault();
    });
    el.addEventListener("pointermove", (e) => {
      const p = ptr.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (ptr.size === 1) { if (mode === "turn") this.turn(-dx * 0.005, dy * 0.004); else this.pan(dx, dy, true); return; }
      if (ptr.size !== 2) return;
      const q = two();
      if (pinch) {
        let da = q.a - pinch.a;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        this.zoom(pinch.d / Math.max(20, q.d), q.x, q.y);
        this.pan(q.x - pinch.x, 0, false);
        this.turn(da, (q.y - pinch.y) * 0.005);
      }
      pinch = q;
    });
    const up = (e) => { ptr.delete(e.pointerId); pinch = null; };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    el.addEventListener("wheel", (e) => { e.preventDefault(); this.flight = null; this.touched(); this.zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 30 : 1), -120, 120) * 0.0022), e.clientX, e.clientY); }, { passive: false });
    const typing = (e) => e.target.closest?.("input, textarea, [role=dialog]");
    window.addEventListener("keydown", (e) => { if (e.ctrlKey || e.metaKey || e.altKey || typing(e)) return; const k = e.key.toLowerCase(); if ("wasdqerf+-=".includes(k) || k.startsWith("arrow")) { this.keys.add(k); this.flight = null; this.touched(); if (k.startsWith("arrow")) e.preventDefault(); } });
    window.addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener("blur", () => this.keys.clear());
  }

  /** Drag the land by so many pixels. */
  pan(dx, dy, fling) {
    const g = this.goal, k = this.now.view / this.el.clientHeight, f = 1 / Math.max(0.42, Math.sin(this.now.tilt)), c = Math.cos(g.yaw), s = Math.sin(g.yaw);
    const a = -dx * k, b = -dy * k * f, mx = a * c + b * s, mz = -a * s + b * c;
    g.x += mx; g.z += mz;
    if (fling) { this.vel.x = lerp(this.vel.x, mx * 60, 0.35); this.vel.z = lerp(this.vel.z, mz * 60, 0.35); this.flung = performance.now(); }
    this.hold();
  }
  turn(a, b) { this.goal.yaw += a; this.goal.tilt = clamp(this.goal.tilt + b, ...TILT); }
  /** Zoom by a factor, keeping the land beneath (px, py) where it is. */
  zoom(f, px, py) {
    const g = this.goal, v = clamp(g.view * f, ...VIEW), k = (g.view - v) / this.el.clientHeight;
    if (px !== undefined) {
      const a = (px - this.el.clientWidth / 2) * k, b = ((py - this.el.clientHeight / 2) * k) / Math.max(0.5, Math.sin(g.tilt)), c = Math.cos(g.yaw), s = Math.sin(g.yaw);
      g.x += a * c + b * s; g.z += -a * s + b * c;
    }
    g.view = v;
    this.hold();
  }
  hold() { this.goal.x = clamp(this.goal.x, -40, W + 40); this.goal.z = clamp(this.goal.z, -40, H + 40); }

  /** Go somewhere, rising on the way in proportion to how far it is. */
  flyTo({ x, z, view, tilt = this.goal.tilt, yaw }, seconds) {
    const from = { ...this.now }, d = Math.hypot(x - from.x, z - from.z);
    let to = yaw ?? 0;
    to = from.yaw + Math.atan2(Math.sin(to - from.yaw), Math.cos(to - from.yaw));
    this.flight = { from, to: { x, z, view, tilt, yaw: to }, t: 0, T: seconds ?? clamp(1.3 + d / 520, 1.5, 3.6), bump: Math.max(0, d * 0.85 - Math.max(from.view, view)) };
    this.vel.x = this.vel.z = 0;
  }
  jump(o) { Object.assign(this.now, o); Object.assign(this.goal, o); this.flight = null; this.y = this.groundAt(this.now.x, this.now.z); this.settle = true; }
  groundAt(x, z) { return x < 0 || z < 0 || x >= W || z >= H ? 0.3 : this.land.topAt(x, z); }

  update(dt) {
    const g = this.goal, n = this.now;
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / f.T);
      const e = ease(f.t), B = f.bump * Math.sin(Math.PI * e);
      for (const k of ["x", "z", "yaw", "tilt"]) g[k] = lerp(f.from[k], f.to[k], e);
      g.view = Math.exp(lerp(Math.log(f.from.view), Math.log(f.to.view), e)) + B;
      Object.assign(n, g);
      if (f.t === 1) this.flight = null;
    } else {
      const k = (...a) => a.some((q) => this.keys.has(q)) ? 1 : 0, sp = n.view * dt * 0.9, c = Math.cos(g.yaw), s = Math.sin(g.yaw);
      const a = (k("d", "arrowright") - k("a", "arrowleft")) * sp, b = (k("s", "arrowdown") - k("w", "arrowup")) * sp;
      g.x += a * c + b * s; g.z += -a * s + b * c;
      if (this.keys.size) { this.turn((k("e") - k("q")) * dt * 1.3, (k("r") - k("f")) * dt * 0.8); const z = k("-") - k("+", "="); if (z) this.zoom(1 + z * dt * 1.4); }
      if (performance.now() - (this.flung ?? 0) > 24) { g.x += this.vel.x * dt; g.z += this.vel.z * dt; const q = Math.exp(-dt * 4.2); this.vel.x *= q; this.vel.z *= q; }
      this.hold();
      const e = 1 - Math.exp(-dt * 14);
      for (const q of ["x", "z", "yaw", "tilt", "view"]) n[q] += (g[q] - n[q]) * e;
    }
    this.place(dt);
  }

  place(dt) {
    const n = this.now, cam = this.camera, snap = this.settle ? 1 : null;
    const ty = this.groundAt(n.x, n.z);
    this.y += (ty - this.y) * (snap ?? 1 - Math.exp(-dt * 5));
    const portrait = clamp(1.25 - cam.aspect, 0, 0.6);
    const lensAt = (tilt) => lerp(46, 21, THREE.MathUtils.smoothstep(tilt, 8 * DEG, 52 * DEG)) + portrait * 14;
    const put = (tilt) => {
      const fov = lensAt(tilt), d = n.view / (2 * Math.tan((fov * DEG) / 2)), h = Math.cos(tilt) * d;
      return { fov, d, x: n.x + Math.sin(n.yaw) * h, y: this.y + Math.min(6, n.view * 0.05) + Math.sin(tilt) * d, z: n.z + Math.cos(n.yaw) * h };
    };
    // rise over whatever stands between us and the place we are looking at
    const blocked = (p) => { for (let k = 1; k <= 28; k++) { const t = k / 28, x = lerp(n.x, p.x, t), z = lerp(n.z, p.z, t), y = lerp(this.y + 2, p.y, t); if (this.groundAt(x, z) + (k === 28 ? 1.6 : 0.2) > y + (k < 3 ? 3 : 0)) return true; } return false; };
    let want = 0;
    while (want < 80 * DEG && n.tilt + want < TILT[1] && blocked(put(n.tilt + want))) want += 3 * DEG;
    this.lift += (want - this.lift) * (snap ?? 1 - Math.exp(-dt * (want > this.lift ? 6 : 2)));
    const p = put(Math.min(TILT[1], n.tilt + this.lift));
    this.settle = false;
    p.y = Math.max(p.y, this.groundAt(p.x, p.z) + 1.6);
    cam.position.set(p.x, p.y, p.z);
    cam.up.set(0, 1, 0);
    cam.lookAt(n.x, this.y + Math.min(6, n.view * 0.05), n.z);
    cam.fov = p.fov;
    this.dist = p.d;
    cam.near = clamp(p.d * 0.04, 0.6, 160);
    cam.far = p.d * 1.6 + 6500;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
