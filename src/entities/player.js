// Kael: arrow keys to walk, Space to sprint (drains stamina), Z to jump (up ledges too high to step onto),
// tile collision with step-up limits, a facing-aware walk cycle, a soft blob shadow plus a real cast shadow,
// and dust kicked up when sprinting. Footsteps, jumps and landings are queued in `events` for the sound.

import * as THREE from "three";
import { buildHeroSheet, CELL_W, CELL_H, COLS, ROWS, ROW } from "./heroSprite.js";
import { Pix, pixelTexture } from "../world/textures.js";
import { PLAYER, PX } from "../config.js";
import { T } from "../world/heightmap.js";

const STEP = 0.55; // highest ledge you can walk up or down
const JUMP_V = 8.6; // take-off speed: clears ledges about 1.4 high
const GRAVITY = 26;

// what Kael's feet sound like on each kind of ground
const SURFACE = {
  [T.GRASS]: "grass", [T.GRASS_DRY]: "grass", [T.FOREST]: "grass", [T.FIELD]: "grass", [T.TUNDRA]: "grass",
  [T.SOIL]: "dirt", [T.ROAD]: "dirt", [T.RIVERBED]: "dirt",
  [T.SAND]: "sand", [T.DUNE]: "sand",
  [T.ROCK]: "stone", [T.ROCK_LIGHT]: "stone", [T.PAVE]: "stone", [T.ICE]: "stone",
  [T.SNOW]: "snow", [T.ASH]: "ash",
};
const RADIUS = 0.28;

function dustTexture() {
  // 4 frames of a little puff, 10x8 each
  const p = new Pix(40, 8);
  const C = ["#8a7060", "#b09a84", "#d4c2a8"];
  for (let f = 0; f < 4; f++) {
    const r = 1.5 + f * 0.9;
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 10; x++) {
        const d = Math.hypot(x - 4.5, (y - 4.5) * 1.3);
        if (d > r) continue;
        if (f === 3 && (x + y) % 2) continue;
        p.set(f * 10 + x, y, C[d < r * 0.5 && f < 2 ? 2 : d < r * 0.8 ? 1 : 0]);
      }
  }
  return pixelTexture(p.flush());
}

export class Player {
  constructor(scene, map, pitch, spawn) {
    this.map = map;
    this.pos = new THREE.Vector3(spawn.x, map.heightAt(spawn.x, spawn.z), spawn.z);
    this.facing = "up";
    this.anim = 0;
    this.moving = false;
    this.sprinting = false;
    this.hp = PLAYER.maxHp;
    this.maxHp = PLAYER.maxHp;
    this.stamina = PLAYER.maxStamina;
    this.maxStamina = PLAYER.maxStamina;
    this.exhausted = false;
    this.restTimer = 0;
    this.dustTimer = 0;
    this.level = PLAYER.level;
    this.xp = 0;
    this.atk = PLAYER.atk;
    this.def = PLAYER.def;
    this.spd = PLAYER.spd;
    this.brushWalked = 0; // tiles walked through tall grass since the last fight
    this.pose = null;
    this.vy = 0;
    this.air = false; // in the middle of a jump
    this.jumpHeld = false;
    this.events = []; // { type: "step" | "jump" | "land", surface, hard } // in battle: { row, col, dx (screen px), dz (tiles), tilt } set by the fight

    const sheet = buildHeroSheet();
    this.sheetCanvas = sheet.canvas;
    this.tex = sheet.tex;
    this.tex.repeat.set(1 / COLS, 1 / ROWS);
    const w = CELL_W / PX, h = CELL_H / PX;
    const geo = new THREE.PlaneGeometry(w, h);
    geo.translate(0, h / 2 - 1 / PX, 0);
    const mat = new THREE.MeshLambertMaterial({ map: this.tex, alphaTest: 0.5, side: THREE.DoubleSide });
    this.sprite = new THREE.Mesh(geo, mat);
    this.sprite.rotation.x = -pitch;
    this.sprite.castShadow = true;
    this.sprite.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.tex, alphaTest: 0.5 });
    this.sprite.renderOrder = 3;
    scene.add(this.sprite);

    // blob shadow under the feet
    const sp = new Pix(16, 8);
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 16; x++) {
        const d = Math.hypot((x - 7.5) / 7.5, (y - 3.5) / 3.5);
        if (d < 1) sp.set(x, y, [20, 10, 12, d < 0.6 ? 150 : 90]);
      }
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.5),
      new THREE.MeshBasicMaterial({ map: pixelTexture(sp.flush()), transparent: true, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 2;
    scene.add(this.shadow);

    // dust pool
    this.dustTex = dustTexture();
    this.dust = [];
    for (let k = 0; k < 14; k++) {
      const t = this.dustTex.clone();
      t.repeat.set(1 / 4, 1);
      t.needsUpdate = true;
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(10 / PX, 8 / PX),
        new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, alphaTest: 0.1 }),
      );
      m.rotation.x = -pitch;
      m.visible = false;
      scene.add(m);
      this.dust.push({ m, t, life: 0 });
    }
    this.place();
  }

  groundAt(x, z) {
    const i = Math.floor(x), j = Math.floor(z);
    const m = this.map;
    if (!m.inside(i, j)) return null;
    const k = m.idx(i, j);
    if (m.solid[k]) return null;
    if (m.bridge[k]) return 1.0;
    // the ground here may belong to a neighbouring tile (natural edges): stand on whatever is drawn
    const s = m.surfaceSrc(x, z);
    if (m.water[s] || m.solid[s]) return null;
    return m.height[s];
  }

  canStand(x, z, fromH) {
    for (const [dx, dz] of [[-RADIUS, -RADIUS * 0.6], [RADIUS, -RADIUS * 0.6], [-RADIUS, RADIUS * 0.6], [RADIUS, RADIUS * 0.6]]) {
      const h = this.groundAt(x + dx, z + dz);
      if (h === null) return false;
      // in the air: anything below the feet will do (fall onto it); on foot: small steps only
      if (this.air ? h > this.pos.y + 0.12 : Math.abs(h - fromH) > STEP) return false;
    }
    return true;
  }

  /** The sound of the ground under Kael. */
  surface() {
    const i = Math.floor(this.pos.x), j = Math.floor(this.pos.z), m = this.map;
    if (!m.inside(i, j)) return "dirt";
    const k = m.idx(i, j);
    if (m.bridge[k]) return "wood";
    return SURFACE[m.type[k]] ?? "dirt";
  }

  update(dt, input) {
    let dx = 0, dz = 0;
    if (input.has("ArrowUp")) dz -= 1;
    if (input.has("ArrowDown")) dz += 1;
    if (input.has("ArrowLeft")) dx -= 1;
    if (input.has("ArrowRight")) dx += 1;
    this.moving = dx !== 0 || dz !== 0;

    // jump on a fresh press of Z, from the ground
    const jump = input.has("KeyZ");
    if (jump && !this.jumpHeld && !this.air) {
      this.air = true;
      this.vy = JUMP_V;
      this.jumpFrom = this.pos.y;
      this.events.push({ type: "jump" });
    }
    this.jumpHeld = jump;

    const wantSprint = input.has("Space") && this.moving;
    if (this.exhausted && this.stamina > this.maxStamina * 0.3) this.exhausted = false;
    this.sprinting = wantSprint && !this.exhausted && this.stamina > 0;
    if (this.sprinting) {
      this.stamina = Math.max(0, this.stamina - PLAYER.sprintDrain * dt);
      if (this.stamina === 0) this.exhausted = true;
      this.restTimer = PLAYER.staminaDelay;
    } else {
      this.restTimer -= dt;
      if (this.restTimer <= 0) this.stamina = Math.min(this.maxStamina, this.stamina + PLAYER.staminaRegen * dt);
    }

    if (this.moving) {
      const len = Math.hypot(dx, dz);
      dx /= len; dz /= len;
      const speed = this.sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
      const cur = this.groundAt(this.pos.x, this.pos.z) ?? this.pos.y;
      this.lastX = this.pos.x; this.lastZ = this.pos.z;
      const nx = this.pos.x + dx * speed * dt;
      const nz = this.pos.z + dz * speed * dt;
      // slide along walls: try each axis on its own
      if (this.canStand(nx, this.pos.z, cur)) this.pos.x = nx;
      const cur2 = this.groundAt(this.pos.x, this.pos.z) ?? cur;
      if (this.canStand(this.pos.x, nz, cur2)) this.pos.z = nz;
      this.stepped = Math.hypot(this.pos.x - this.lastX, this.pos.z - this.lastZ);
      // facing: horizontal wins on diagonals, like most 2D RPGs
      if (dx !== 0) this.facing = dx > 0 ? "right" : "left";
      else this.facing = dz > 0 ? "down" : "up";
      const before = Math.floor(this.anim);
      this.anim += dt * (this.sprinting ? 13 : 8);
      // a footfall on each contact frame of the walk cycle
      const f = Math.floor(this.anim);
      if (f !== before && f % 2 === 0 && !this.air) this.events.push({ type: "step", surface: this.surface() });

      if (this.sprinting) {
        this.dustTimer -= dt;
        if (this.dustTimer <= 0) {
          this.dustTimer = 0.11;
          this.spawnDust();
        }
      }
    } else {
      this.anim += dt * 1.6;
      this.stepped = 0;
    }

    const g = this.groundAt(this.pos.x, this.pos.z);
    if (this.air) {
      this.vy -= GRAVITY * dt;
      this.pos.y += this.vy * dt;
      this.peak = Math.max(this.peak ?? this.pos.y, this.pos.y);
      if (g !== null && this.pos.y <= g && this.vy <= 0) {
        this.events.push({ type: "land", surface: this.surface(), hard: this.peak - g > 1.6 });
        this.pos.y = g;
        this.vy = 0;
        this.air = false;
        this.peak = undefined;
      }
    } else if (g !== null) {
      // walking off a ledge too tall to step down: fall
      if (this.pos.y - g > STEP) { this.air = true; this.vy = 0; }
      else this.pos.y += (g - this.pos.y) * Math.min(1, dt * 16);
    }
    this.groundY = g ?? this.pos.y;

    // dust
    for (const d of this.dust) {
      if (d.life <= 0) continue;
      d.life -= dt;
      const age = 1 - d.life / 0.42;
      d.t.offset.x = Math.min(3, Math.floor(age * 4)) / 4;
      d.m.position.y += dt * 0.5;
      if (d.life <= 0) d.m.visible = false;
    }
    this.place();
  }

  /** Battle stats, for saving across reloads. */
  get stats() {
    const { level, xp, atk, def, spd, hp, maxHp, stamina, maxStamina } = this;
    return { level, xp, atk, def, spd, hp, maxHp, stamina, maxStamina };
  }
  set stats(s) {
    if (s) Object.assign(this, s);
  }

  spawnDust() {
    const d = this.dust.find((d) => d.life <= 0);
    if (!d) return;
    d.life = 0.42;
    d.m.visible = true;
    d.m.position.set(this.pos.x + (Math.random() - 0.5) * 0.3, this.pos.y + 0.02, this.pos.z + 0.05);
  }

  place() {
    const pose = this.pose;
    const row = pose ? pose.row : ROW[this.facing];
    const col = pose ? pose.col : this.air ? 1 : this.moving ? Math.floor(this.anim) % 4 : 4 + (Math.floor(this.anim) % 2);
    this.tex.offset.set(col / COLS, 1 - (row + 1) / ROWS);
    // snap to the pixel grid so the sprite never shimmers between texels
    const snap = (v) => Math.round(v * PX) / PX;
    const x = this.pos.x + (pose ? Math.round(pose.dx) / PX : 0), z = this.pos.z + (pose?.dz ?? 0);
    // stepping about in a fight: stand on whatever ground is there
    const y = pose ? this.groundAt(x, z) ?? this.pos.y : this.pos.y;
    this.sprite.position.set(snap(x), snap(y), snap(z));
    this.sprite.rotation.z = pose?.tilt ?? 0;
    // the shadow stays on the ground and shrinks as Kael rises
    const gy = pose ? y : this.groundY ?? y;
    this.shadow.position.set(x, gy + 0.02, z + 0.05);
    const lift = Math.max(0, y - gy);
    this.shadow.scale.setScalar(Math.max(0.45, 1 - lift * 0.35));
  }
}
