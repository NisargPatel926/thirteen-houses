// Builds every town, site, bridge and tunnel. The walls and roofs of a place are one mesh, always there; its
// fine work (window frames, shutters, stalls, lamp posts) is made when the camera comes near and dropped again
// when it leaves.

import * as THREE from "three";
import { TOWNS, SITES, tile } from "./plan.js";
import { Mason } from "./mason.js";
import { house, prop, lampPost } from "./houses.js";
import { LANDMARKS, bridge, portal, span } from "./landmarks.js";

const nothing = { fire() {}, spin() {}, tree() {}, beam() {}, boat() {} };

export class Places {
  constructor(data, land, kit, scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.lamps = []; this.smoke = []; this.fires = []; this.trees = []; this.beams = []; this.boats = []; this.spins = [];
    this.occ = new Map();
    this.solid(data);
    const base = { kit, land, tile, busy: (x, z) => this.busy(x, z) };
    const world = {
      ...base,
      fire: (kind, x, y, z, s) => this.fires.push([kind, x, y, z, s]),
      tree: (kind, x, y, z, s) => this.trees.push([kind, x, z, s]),
      beam: (x, y, z) => this.beams.push([x, y, z]),
      boat: (x, y, z, yaw, s) => this.boats.push([x, y, z, yaw, s]),
      spin: ({ at, yaw, speed, make }) => {
        const m = new Mason();
        make(m);
        const mesh = m.build(), hub = new THREE.Group();
        hub.position.set(...at); hub.rotation.y = yaw; hub.add(mesh);
        this.group.add(hub);
        this.spins.push({ mesh, hub, speed });
      },
    };
    this.sets = [];
    const add = (centre, radius, draw) => {
      const b = new Mason(), f = new Mason();
      f.mute = true;
      draw(b, f, world);
      if (!b.empty) this.group.add(b.build());
      this.lamps.push(...b.lamps); this.smoke.push(...b.smoke);
      this.sets.push({ centre, radius, draw, fine: null, base });
    };
    for (const t of data.towns) {
      const plan = TOWNS.find((p) => p.id === t.id);
      for (const [kind, x, z, s] of t.trees) this.trees.push([kind, x, z, s]);
      for (const [x, z] of t.lamps) this.lamps.push([x, land.heightAt(x, z) + 3, z, 6.5, "#ffb45a"]);
      add(new THREE.Vector3(t.centre[0], t.level, t.centre[1]), t.radius, (b, f, c) => {
        for (const h of t.houses) house(b, f, h, plan.style);
        for (const m of t.marks) { b.frame(m.x, m.y, m.z, m.turn); f.frame(m.x, m.y, m.z, m.turn); LANDMARKS[m.kind](b, f, c, m.o ?? {}); }
        if (f.mute) return;
        const lamps = f.lamps.length;
        for (const [x, z, yaw] of t.lamps) lampPost(f, x, land.heightAt(x, z), z, yaw);
        for (const [kind, x, z, yaw, seed] of t.props) if (!["flowers", "scrubPink", "scrubViolet", "scrubWhite", "scrubRose"].includes(kind)) prop(f, kit, kind, x, land.heightAt(x, z), z, yaw, seed);
        f.lamps.length = lamps;
      });
    }
    for (const s of data.sites) if (s.mark && LANDMARKS[s.mark.kind]) add(new THREE.Vector3(s.x, s.y, s.z), 40, (b, f, c) => { const m = s.mark; b.frame(m.x, m.y, m.z, m.turn); f.frame(m.x, m.y, m.z, m.turn); LANDMARKS[m.kind](b, f, c, {}); });
    for (const q of data.lone) add(new THREE.Vector3(q.x, q.y, q.z), 10, (b, f) => { const g = land.heightAt(q.x, q.z); house(b, f, [q.x, q.z, g, q.turn, 7, 6, 1, 0, 0, 0, Math.round(q.x * 7) % 999], { roofs: [q.roof], walls: [q.wall], dense: 0.4, chimneys: true, snow: q.snow }); lampPost(b, q.x + 4.6, land.heightAt(q.x + 4.6, q.z + 3), q.z + 3, 0); });
    const long = SITES.find((s) => s.span), A = tile(long.span[0]), Z = tile(long.span[1]);
    add(new THREE.Vector3((A[0] + Z[0]) / 2, 25, (A[1] + Z[1]) / 2), 100, (b, f) => span(b, f, land, [A[0], long.span[0][2], A[1]], [Z[0], long.span[1][2], Z[1]]));
    add(new THREE.Vector3(1e6, 0, 0), 0, (b, f, c) => { for (const r of data.bridges) bridge(b, r); for (const p of data.portals) portal(b, c, p); });
  }

  /** Mark what is built on, so that nothing grows through a floor. */
  solid(data) {
    const mark = (x, z, r) => { for (let j = Math.floor(z - r); j <= z + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) if (Math.hypot(i - x, j - z) <= r) this.occ.set(j * 4096 + i, 1); };
    for (const t of data.towns) {
      for (const [x, z, , yaw, w, d] of t.houses) { const c = Math.cos(yaw), s = Math.sin(yaw); for (let b = -d / 2 - 0.5; b <= d / 2 + 0.9; b += 0.7) for (let a = -w / 2 - 0.5; a <= w / 2 + 0.5; a += 0.7) this.occ.set(Math.floor(z - a * s + b * c) * 4096 + Math.floor(x + a * c + b * s), 1); }
      for (const m of t.marks) if (m.r && m.kind !== "flowerfield") mark(m.x, m.z, m.r);
    }
    for (const q of data.lone) mark(q.x, q.z, 5);
    for (const p of data.portals) mark(p.x, p.z, 6);
    const R = { cavern: 7, summit: 14, windworks: 9, resthouse: 7, chateau: 13, ironworks: 15, league: 23, ironmine: 11, moonpool: 9, proving: 21, estate: 0, park: 0, starmeadow: 3, baths: 0, battlepark: 0 };
    for (const s of data.sites) if (s.mark) { mark(s.mark.x, s.mark.z, R[s.mark.kind] ?? 0); if (["estate", "battlepark"].includes(s.mark.kind)) for (let z = s.rect[1]; z < s.rect[3]; z++) for (let x = s.rect[0]; x < s.rect[2]; x++) this.occ.set(Math.floor(z) * 4096 + Math.floor(x), 1); }
  }
  busy(x, z) { return this.occ.has(Math.floor(z) * 4096 + Math.floor(x)); }

  /** Make or drop the fine work; at most one place a frame, nearest first. */
  update(dt, camera, reach, wind) {
    for (const s of this.spins) s.mesh.rotation.z += dt * s.speed * (0.5 + wind * 0.5);
    let best = null, close = reach;
    for (const s of this.sets) {
      const d = camera.position.distanceTo(s.centre) - s.radius;
      if (d < close && !s.fine) { best = s; close = d; }
      if (s.fine && d > reach * 1.35) { if (s.fine.geometry) { this.group.remove(s.fine); s.fine.geometry.dispose(); } s.fine = null; }
    }
    if (!best) return;
    const b = new Mason(), f = new Mason();
    b.mute = true;
    best.draw(b, f, { ...best.base, ...nothing });
    if (f.empty) best.fine = {}; else this.group.add((best.fine = f.build()));
  }
}
