// Kael: arrow keys to walk, Space to sprint (drains stamina), Z to jump (up ledges too high to step onto),
// tile collision with step-up limits, a rigged 3D model that turns smoothly toward where it walks, a soft
// contact shadow plus a real cast shadow, and dust kicked up when sprinting. Footsteps, jumps and landings
// are queued in `events` for the sound.

import * as THREE from "three";
import { buildPerson, animatePerson } from "./models.js";
import { PLAYER, xpToNext } from "../config.js";
import { T } from "../world/heightmap.js";

const STEP = 0.45; // the most the ground may rise or fall across Kael's own width: steeper needs a jump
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

/** A soft round blob, for contact shadows. */
export function softShadowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(30,18,14,0.55)");
  r.addColorStop(0.55, "rgba(30,18,14,0.3)");
  r.addColorStop(1, "rgba(30,18,14,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const FACE = { down: 0, right: Math.PI / 2, up: Math.PI, left: -Math.PI / 2 };

export class Player {
  constructor(scene, map, pitch, spawn) {
    this.map = map;
    this.pos = new THREE.Vector3(spawn.x, map.heightAt(spawn.x, spawn.z), spawn.z);
    this.facing = "up";
    this.face = null; // an exact angle to turn to while talking, instead of `facing`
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

    this.model = buildPerson({ kind: "kael", primary: "#b8262c", dark: "#5c1014" });
    this.model.root.scale.setScalar(1.04);
    scene.add(this.model.root);
    this.heading = Math.PI; // eased facing angle (0 = toward the camera)
    this.walkPhase = 0;
    this.speedNow = 0;
    this.attackNow = -1;
    this.flashing = false;

    // a soft contact shadow under the feet (the real one is cast by the sun)
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.9),
      new THREE.MeshBasicMaterial({ map: softShadowTexture(), transparent: true, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 2;
    scene.add(this.shadow);

    // dust: little low-poly puffs that swell and fade
    const puff = new THREE.IcosahedronGeometry(0.09, 0);
    this.dust = [];
    for (let k = 0; k < 14; k++) {
      const m = new THREE.Mesh(puff, new THREE.MeshLambertMaterial({ color: "#c8b498", transparent: true, depthWrite: false }));
      m.visible = false;
      scene.add(m);
      this.dust.push({ m, life: 0 });
    }
    this.place();
  }

  /** The height Kael would stand at, or null where nobody can: walls, water, lava, a bridge's parapet. */
  groundAt(x, z) {
    const i = Math.floor(x), j = Math.floor(z);
    const m = this.map;
    if (!m.inside(i, j)) return null;
    const deck = m.deckAt(x, z);
    if (deck !== null) return deck === Infinity ? null : deck;
    if (m.solid[m.idx(i, j)] || m.wet(x, z)) return null;
    return m.heightAt(x, z);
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
    if (m.deckAt(this.pos.x, this.pos.z) !== null) return "wood";
    return SURFACE[m.type[k]] ?? "dirt";
  }

  update(dt, input) {
    let dx = 0, dz = 0;
    if (input.has("ArrowUp")) dz -= 1;
    if (input.has("ArrowDown")) dz += 1;
    if (input.has("ArrowLeft")) dx -= 1;
    if (input.has("ArrowRight")) dx += 1;
    this.moving = dx !== 0 || dz !== 0;
    // the arrows mean screen directions: turn them by the camera's yaw
    if (this.yaw) {
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      [dx, dz] = [dx * c + dz * s, -dx * s + dz * c];
    }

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
      const age = 1 - d.life / 0.5;
      d.m.scale.setScalar(0.6 + age * 1.8);
      d.m.material.opacity = 0.7 * (1 - age);
      d.m.position.y += dt * 0.35;
      if (d.life <= 0) d.m.visible = false;
    }
    this.place(dt);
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
    d.life = 0.5;
    d.m.visible = true;
    d.m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    d.m.position.set(this.pos.x + (Math.random() - 0.5) * 0.3, this.pos.y + 0.08, this.pos.z + (Math.random() - 0.5) * 0.2);
  }

  /** Everything about Kael that a saved game keeps. */
  snapshot() {
    const { level, xp, hp, maxHp, stamina, maxStamina, atk, def, spd } = this;
    const at = this.footing ?? this.pos; // where Kael last stood, not the middle of a jump
    return { x: at.x, z: at.z, level, xp, hp, maxHp, stamina, maxStamina, atk, def, spd };
  }

  /** Take up a saved game's strength, or start afresh. Where Kael stands is up to the caller. */
  restore(s) {
    const P = PLAYER;
    const { level, xp, hp, maxHp, stamina, maxStamina, atk, def, spd } = s ?? {
      level: P.level, xp: 0, hp: P.maxHp, maxHp: P.maxHp, stamina: P.maxStamina, maxStamina: P.maxStamina, atk: P.atk, def: P.def, spd: P.spd,
    };
    Object.assign(this, { level, xp, hp, maxHp, stamina, maxStamina, atk, def, spd });
    this.exhausted = this.air = this.moving = this.sprinting = false;
    this.restTimer = this.vy = this.brushWalked = 0;
    this.facing = "down";
  }

  /** Add to Kael's strength for good: { atk: 1 } and so on. */
  strengthen(add) {
    for (const [k, v] of Object.entries(add)) this[k] += v;
  }

  /** Take experience; returns the levels reached. */
  gainXp(xp) {
    const levels = [];
    this.xp += xp;
    while (this.xp >= this.xpNeeded) {
      this.xp -= this.xpNeeded;
      this.level++;
      this.strengthen({ maxHp: 12, maxStamina: 8, atk: 2, def: 1, spd: 1 });
      this.hp = this.maxHp; this.stamina = this.maxStamina;
      levels.push(this.level);
    }
    return levels;
  }

  /** Experience to the next level. */
  get xpNeeded() {
    return xpToNext(this.level);
  }

  /** Light the whole model up for a hit (battle). */
  flash(on) {
    if (on === this.flashing) return;
    this.flashing = on;
    this.model.mat.emissive.setScalar(on ? 0.9 : 0);
  }

  /**
   * Put the model where Kael is and pose it. In a fight `pose` is set by the battle:
   * { face: "left" | "right", running, swing (-1, or 0..3 through a strike), hurt (0..1), fall (0..1),
   *   dx, dz (world offsets from where Kael stood) }.
   */
  place(dt = 0) {
    const pose = this.pose;
    const M = this.model;
    const x = this.pos.x + (pose?.dx ?? 0), z = this.pos.z + (pose?.dz ?? 0);
    // stepping about in a fight: stand on whatever ground is there
    const y = pose ? this.groundAt(x, z) ?? this.pos.y : this.pos.y;
    M.root.position.set(x, y, z);

    // turn smoothly toward the facing direction (the short way round)
    const want = pose ? FACE[pose.face] ?? 0 : this.face ?? FACE[this.facing] ?? 0;
    let d = want - this.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.heading += dt > 0 ? d * Math.min(1, dt * 14) : d;
    M.root.rotation.y = this.heading;

    // walk cycle: phase advances with distance covered, so the feet don't skate
    const moving = pose ? pose.running : this.moving && this.stepped > 0;
    const target = moving ? (pose || this.sprinting ? 1.5 : 1) : 0;
    this.speedNow += (target - this.speedNow) * Math.min(1, dt * 10);
    this.walkPhase += dt * (moving ? (pose || this.sprinting ? 15 : 10) : 0);

    // a strike: the battle steps through wind-up, cut and follow-through; ease along between them
    const swingAt = [0.3, 0.5, 0.62, 0.8];
    if (pose && pose.swing >= 0) {
      const goal = swingAt[pose.swing] ?? 0.8;
      this.attackNow = this.attackNow < 0 ? 0 : this.attackNow + (goal - this.attackNow) * Math.min(1, dt * 18);
    } else if (this.attackNow >= 0) {
      this.attackNow += dt * 3;
      if (this.attackNow >= 1) this.attackNow = -1;
    }

    animatePerson(M, {
      t: (this.clock = (this.clock ?? 0) + dt),
      walk: this.walkPhase,
      speed: this.speedNow,
      air: !pose && this.air,
      attack: this.attackNow,
      hurt: pose?.hurt ?? 0,
      fall: pose?.fall ?? 0,
    });

    // the shadow stays on the ground and shrinks as Kael rises
    const gy = pose ? y : this.groundY ?? y;
    this.shadow.position.set(x, gy + 0.03, z);
    const lift = Math.max(0, y - gy);
    this.shadow.scale.setScalar(Math.max(0.45, 1 - lift * 0.35));
  }
}
