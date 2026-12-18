// The people of the thirteen strongholds: at every gate a guard keeps watch, and townsfolk in their
// house's livery stroll from the courtyard out through the gate (which swings open for them) and back.
// Only the people near Kael are animated; the rest stand still until Kael comes close.

import * as THREE from "three";
import { buildNpcSheet, NPC_W, NPC_H, NPC_COLS, NPC_ROWS, NPC_ROW } from "./npcSprite.js";
import { Pix, pixelTexture } from "../world/textures.js";
import { PX } from "../config.js";

const WALK = 1.5; // tiles per second
const ACTIVE = 48; // only people this close to Kael move

function blobShadow() {
  const sp = new Pix(16, 8);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 16; x++) {
      const d = Math.hypot((x - 7.5) / 7.5, (y - 3.5) / 3.5);
      if (d < 1) sp.set(x, y, [20, 10, 12, d < 0.6 ? 140 : 80]);
    }
  return pixelTexture(sp.flush());
}

export class Townsfolk {
  /** castles: [{ house: {id, color, dark}, gate: {x, y, z} }] */
  constructor(scene, map, pitch, castles) {
    this.map = map;
    this.list = [];
    this.sheets = new Map();
    const shadowMat = new THREE.MeshBasicMaterial({ map: blobShadow(), transparent: true, depthWrite: false });
    const geo = new THREE.PlaneGeometry(NPC_W / PX, NPC_H / PX);
    geo.translate(0, NPC_H / PX / 2 - 1 / PX, 0);
    const shadowGeo = new THREE.PlaneGeometry(0.9, 0.45);
    let seed = 1;

    const sheet = (kind, house, s) => {
      const key = kind + house.id + (s % 3);
      if (!this.sheets.has(key))
        this.sheets.set(key, buildNpcSheet(kind, { primary: house.color, dark: house.dark, skin: s % 4, seed: s }).canvas);
      return this.sheets.get(key);
    };

    const person = (kind, house, x, z, route) => {
      const s = seed++;
      const tex = pixelTexture(sheet(kind, house, s));
      tex.repeat.set(1 / NPC_COLS, 1 / NPC_ROWS);
      const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -pitch;
      m.castShadow = true;
      m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5 });
      m.renderOrder = 3;
      const sh = new THREE.Mesh(shadowGeo, shadowMat);
      sh.rotation.x = -Math.PI / 2;
      sh.renderOrder = 2;
      scene.add(m, sh);
      const p = {
        kind, mesh: m, shadow: sh, tex,
        pos: new THREE.Vector3(x, map.heightAt(x, z), z),
        facing: "down", anim: Math.random() * 4, moving: false,
        route, leg: 0, wait: 1 + Math.random() * 4,
      };
      this.list.push(p);
      this.place(p);
      return p;
    };

    for (const c of castles) {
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
      const kinds = ["villager", "farmer", "noble"];
      for (let n = 0; n < 2; n++) {
        const side = n ? 0.45 : -0.45;
        const inside = [g.x + side, inZ];
        const gateIn = [g.x + side, g.z - 1.6];
        const gateOut = [g.x + side, g.z + 2];
        const outside = [g.x + side * 4 + (Math.random() - 0.5) * 3, g.z + 6 + Math.random() * 4];
        const route = [inside, gateIn, gateOut, outside, gateOut, gateIn];
        const start = n ? 3 : 0;
        const p = person(kinds[(seed + n) % 3], c.house, route[start][0], route[start][1], route);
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
            p.facing = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? "right" : "left") : dz > 0 ? "down" : "up";
          }
        }
        const h = this.map.heightAt(p.pos.x, p.pos.z);
        if (Number.isFinite(h)) p.pos.y += (h - p.pos.y) * Math.min(1, dt * 12);
      }
      p.anim += dt * (p.moving ? 7 : 1.4);
      this.place(p);
    }
  }

  place(p) {
    const col = p.moving ? Math.floor(p.anim) % 4 : 4 + (Math.floor(p.anim) % 2);
    p.tex.offset.set(col / NPC_COLS, 1 - (NPC_ROW[p.facing] + 1) / NPC_ROWS);
    const snap = (v) => Math.round(v * PX) / PX;
    p.mesh.position.set(snap(p.pos.x), snap(p.pos.y), snap(p.pos.z));
    p.shadow.position.set(p.pos.x, p.pos.y + 0.02, p.pos.z + 0.05);
  }
}
