// The living details of the world: fires and fountains (fires.js) with the lights they cast, and birds and
// butterflies on their rounds.

import * as THREE from "three";
import { Fire, setFireTime } from "./fires.js";

const POOL = 8; // real point lights, handed to the nearest fires each frame (a fixed count: no shader rebuilds)

/** A small 3D critter (bird or butterfly) with flapping wings. */
class Critter {
  constructor(kind, x, y, z, seed) {
    this.kind = kind;
    this.cull = 60;
    this.t = seed;
    const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
    this.group = new THREE.Group();
    this.group.position.set(x, y, z);
    const wing = (w, l, col, side) => {
      const p = new THREE.Group();
      const shape = new THREE.Shape();
      // a rounded wing outline, root at the origin, reaching out along +x (mirrored for the left side)
      if (kind === "butterfly") {
        shape.moveTo(0, 0.02); shape.bezierCurveTo(w * 0.4, l * 0.9, w * 1.1, l * 0.7, w, l * 0.1);
        shape.bezierCurveTo(w * 1.1, -l * 0.5, w * 0.4, -l * 0.8, 0, -0.02);
      } else {
        shape.moveTo(0, l * 0.5); shape.lineTo(w * 0.55, l * 0.35); shape.lineTo(w, -l * 0.1);
        shape.lineTo(w * 0.5, -l * 0.25); shape.lineTo(0, -l * 0.5);
      }
      const g = new THREE.ShapeGeometry(shape, 6).rotateX(-Math.PI / 2);
      if (side < 0) g.scale(-1, 1, 1);
      const m = new THREE.Mesh(g, lam(col, { side: THREE.DoubleSide }));
      m.castShadow = true;
      p.add(m);
      this.group.add(p);
      return p;
    };
    if (kind === "butterfly") {
      const hue = [["#f0a030", "#3a1e10"], ["#5ab0f0", "#14284a"], ["#f4f0e0", "#4a4a40"], ["#e86a8a", "#3a1420"]][Math.floor(seed * 7) % 4];
      this.group.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.09, 2, 5).rotateX(Math.PI / 2), lam(hue[1])));
      this.wings = [wing(0.16, 0.13, hue[0], 1), wing(0.16, 0.13, hue[0], -1)];
      this.rate = 18;
      this.amp = 1.1;
    } else {
      const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 1).scale(0.8, 0.7, 1.9), lam("#ece8e0"));
      const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 1).translate(0, 0.04, 0.17), lam("#f4f2ee"));
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.07, 4).rotateX(Math.PI / 2).translate(0, 0.035, 0.25), lam("#e8a030"));
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 4).rotateX(-Math.PI / 2).scale(1, 0.3, 1).translate(0, 0, -0.2), lam("#b8b4ac"));
      for (const m of [body, head, beak, tail]) { m.castShadow = true; this.group.add(m); }
      this.wings = [wing(0.42, 0.2, "#dedad2", 1), wing(0.42, 0.2, "#dedad2", -1)];
      this.rate = 7;
      this.amp = 0.6;
    }
    this.group.scale.setScalar(kind === "bird" ? 1.6 : 1.4);
    this.prev = new THREE.Vector3(x, y, z);
  }

  update(dt, focus) {
    const P = this.group.position;
    this.group.visible = Math.hypot(P.x - focus.x, P.z - focus.z) < this.cull;
    if (!this.group.visible) return;
    this.t += dt;
    // flap (birds glide now and then), and face where they're going
    const glide = this.kind === "bird" && Math.sin(this.t * 0.9) > 0.3;
    const a = glide ? 0.12 : Math.sin(this.t * this.rate) * this.amp;
    this.wings[0].rotation.z = a;
    this.wings[1].rotation.z = -a;
    const dx = P.x - this.prev.x, dz = P.z - this.prev.z;
    if (dx * dx + dz * dz > 1e-8) this.group.rotation.y = Math.atan2(dx, dz);
    this.prev.copy(P);
  }
}

export class FxLayer {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.sources = [];
    this.movers = [];
    this.pool = [];
    for (let k = 0; k < POOL; k++) {
      const l = new THREE.PointLight("#ff9a48", 0, 9, 1.6);
      scene.add(l);
      this.pool.push(l);
    }
  }

  add(kind, x, y, z, o = {}) {
    const s = new Fire(kind, x, y, z, o.cull);
    this.scene.add(s.group);
    this.items.push(s);
    if (o.light) {
      // a real light too (from the pool), so the fire lights the stone around it
      this.sources.push({
        x, y: y + (o.light.dy ?? 1.2), z: z + 0.4,
        color: new THREE.Color(o.light.color ?? "#ff9a48"),
        base: o.light.intensity ?? 14, distance: o.light.distance ?? 9,
        seed: Math.random() * 100, s, d: 0,
      });
    }
    return s;
  }

  /** A critter that wanders a loop around a point. */
  addMover(kind, cx, cy, cz, r, speed, o = {}) {
    const s = new Critter(kind, cx, cy, cz, (o.phase ?? 0) + this.movers.length * 0.37);
    if (o.cull) s.cull = o.cull;
    this.scene.add(s.group);
    this.items.push(s);
    this.movers.push({ s, cx, cy, cz, r, speed, a: o.phase ?? 0 });
    return s;
  }

  update(dt, t, focus) {
    setFireTime(t);
    for (const m of this.movers) {
      m.a += dt * m.speed;
      const x = m.cx + Math.cos(m.a) * m.r, z = m.cz + Math.sin(m.a * 0.7) * m.r * 0.5;
      m.s.group.position.set(x, m.cy + Math.sin(m.a * 2.3) * 0.6, z);
    }
    for (const s of this.items) s.update(dt, focus);
    // nearest visible fires get the pool's lights; the farthest of them fade out so nothing pops
    const live = [];
    for (const L of this.sources) {
      if (!L.s.group.visible) continue;
      L.d = Math.hypot(L.x - focus.x, L.z - focus.z);
      live.push(L);
    }
    live.sort((a, b) => a.d - b.d);
    this.pool.forEach((l, k) => {
      const L = live[k];
      if (!L) { l.intensity = 0; return; }
      const f = Math.sin(t * 13 + L.seed) * 0.08 + Math.sin(t * 7.3 + L.seed * 2) * 0.1;
      const fade = Math.min(1, Math.max(0, (L.s.cull - L.d) / 8));
      l.position.set(L.x, L.y, L.z);
      l.color.copy(L.color);
      l.distance = L.distance;
      l.intensity = L.base * (1 + f) * fade;
    });
  }
}
