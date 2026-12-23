// The people of the thirteen strongholds: at every gate a guard keeps watch, and townsfolk in their
// house's livery stroll from the courtyard out through the gate (which swings open for them) and back.
// Only the people near Kael are animated; the rest stand still until Kael comes close.

import * as THREE from "three";
import { buildPerson, animatePerson } from "./models.js";
import { softShadowTexture } from "./player.js";

const WALK = 1.5; // tiles per second
const ACTIVE = 48; // only people this close to Kael move

export class Townsfolk {
  /** castles: [{ house: {id, color, dark}, gate: {x, y, z} }] */
  constructor(scene, map, pitch, castles) {
    this.map = map;
    this.list = [];
    const shadowMat = new THREE.MeshBasicMaterial({ map: softShadowTexture(), transparent: true, depthWrite: false });
    const shadowGeo = new THREE.PlaneGeometry(0.85, 0.85);
    this.scene = scene;
    let seed = 1;

    /** Someone of this kind (models.js) in a house's colours; `route` null for people who keep to one spot. */
    const person = this.add = (kind, house, x, z, route = null) => {
      const s = seed++;
      const model = buildPerson({ kind, primary: house.color, dark: house.dark, skin: (s * 7) % 11 % 4 });
      model.root.scale.setScalar((kind === "goodwife" ? 0.93 : 0.98) + ((s * 5) % 7) * 0.008);
      const sh = new THREE.Mesh(shadowGeo, shadowMat);
      sh.rotation.x = -Math.PI / 2;
      sh.renderOrder = 2;
      scene.add(model.root, sh);
      const p = {
        kind, model, mesh: model.root, shadow: sh,
        pos: new THREE.Vector3(x, map.heightAt(x, z), z),
        heading: 0, want: 0, walk: Math.random() * 6, speed: 0, t: Math.random() * 10, moving: false,
        route, leg: 0, wait: 1 + Math.random() * 4,
      };
      this.list.push(p);
      this.place(p, 0);
      return p;
    };

    for (const c of castles) {
      // people who keep to one spot (guards in a throne room, a lord, a cook), facing `face`
      for (const q of c.people ?? []) {
        const p = person(q.kind, c.house, q.x, q.z, null);
        p.want = p.heading = q.face ?? 0;
        this.place(p, 0);
      }
      const g = c.gate;
      // the guard stands beside the gate, outside, facing the road
      person("guard", c.house, g.x - 2.1, g.z + 1.1, null);
      // the farthest open spot straight inside the gate, and a spot out on the approach road
      let inZ = g.z - 2.5;
      for (let d = 2.5; d <= 7; d += 0.5) {
        const zz = g.z - d;
        const k = map.idx(Math.floor(g.x), Math.floor(zz));
        if (map.solid[k] || map.water[k]) break;
        inZ = zz;
      }
      const kinds = ["villager", "goodwife", "farmer", "noble"];
      for (let n = 0; n < 2; n++) {
        const side = n ? 0.45 : -0.45;
        const inside = [g.x + side, inZ];
        const gateIn = [g.x + side, g.z - 1.6];
        const gateOut = [g.x + side, g.z + 2];
        const outside = [g.x + side * 4 + (Math.random() - 0.5) * 3, g.z + 6 + Math.random() * 4];
        const route = [inside, gateIn, gateOut, outside, gateOut, gateIn];
        const start = n ? 3 : 0;
        const p = person(kinds[(seed + n) % 4], c.house, route[start][0], route[start][1], route);
        p.leg = start;
      }
    }
  }

  /** Where everyone walking about is, for the gates. */
  positions() {
    return this.list.filter((p) => p.route).map((p) => p.pos);
  }

  update(dt, center) {
    for (const p of this.list) {
      const near = Math.abs(p.pos.x - center.x) < ACTIVE && Math.abs(p.pos.z - center.z) < ACTIVE;
      p.mesh.visible = p.shadow.visible = Math.abs(p.pos.x - center.x) < ACTIVE * 1.6 && Math.abs(p.pos.z - center.z) < ACTIVE * 1.6;
      if (!near) continue;
      p.moving = false;
      if (p.route) {
        if (p.wait > 0) p.wait -= dt;
        else {
          const [tx, tz] = p.route[(p.leg + 1) % p.route.length];
          const dx = tx - p.pos.x, dz = tz - p.pos.z, d = Math.hypot(dx, dz);
          if (d < 0.05) {
            p.leg = (p.leg + 1) % p.route.length;
            // linger at the two ends of the stroll
            if (p.leg === 0 || p.leg === 3) p.wait = 2 + Math.random() * 5;
          } else {
            const step = Math.min(d, WALK * dt);
            p.pos.x += (dx / d) * step;
            p.pos.z += (dz / d) * step;
            p.moving = true;
            p.want = Math.atan2(dx, dz);
          }
        }
        const h = this.map.heightAt(p.pos.x, p.pos.z);
        if (Number.isFinite(h)) p.pos.y += (h - p.pos.y) * Math.min(1, dt * 12);
      }
      this.place(p, dt);
    }
  }

  place(p, dt) {
    let d = p.want - p.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    p.heading += dt > 0 ? d * Math.min(1, dt * 8) : d;
    p.speed += ((p.moving ? 0.8 : 0) - p.speed) * Math.min(1, dt * 8);
    p.walk += dt * (p.moving ? 8 : 0);
    p.t += dt;
    animatePerson(p.model, { t: p.t, walk: p.walk, speed: p.speed, attack: -1 });
    p.mesh.position.copy(p.pos);
    p.mesh.rotation.y = p.heading;
    p.shadow.position.set(p.pos.x, p.pos.y + 0.03, p.pos.z);
  }
}
