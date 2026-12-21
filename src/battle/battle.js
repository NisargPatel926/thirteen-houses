// Turn-based battles with the wild beasts, fought in the world where they sprang out: the beasts appear as
// lit models to Kael's left (see stage.js), Kael turns to face them, and the effects (strokes.js) and menus
// (ui/battleUi.js) are laid over the scene at the projected positions. Each round everyone acts in order of
// speed (shown along the top). Kael attacks, spends stamina on a power strike, defends or flees. Every beast
// has guard points: each hit chips one (a power strike two), and at zero it breaks, losing its next turn and
// taking more damage. Victory gives experience and levels; falling sends Kael home to Castra Martis.
//
// The fight runs as a coroutine: it yields seconds to wait (or 0 to wait for the player's choice), so each
// action reads top to bottom like a script. Screen positions are in the fight's own units: the window is
// CAMERA.hudH of them tall.

import { BattleUi } from "../ui/battleUi.js";
import { Strokes, WIPE } from "./strokes.js";
import { CAMERA, xpToNext } from "../config.js";

const COMMANDS = [
  { id: "attack", label: "Attack", hint: "Strike with the sickle" },
  { id: "power", label: "Power strike", hint: "A heavy blow that breaks two shields", cost: 25 },
  { id: "defend", label: "Defend", hint: "Halve the damage and recover 15 stamina" },
  { id: "flee", label: "Flee", hint: "Try to escape" },
];

const ease = (t) => 1 - (1 - t) * (1 - t);

const NUMBERS = ["", "a", "two", "three", "four"];
/** "a wild wolf appears!", "two wolves and a boar appear!" */
function announce(enemies) {
  const kinds = [...new Map(enemies.map((e) => [e.kind, e])).values()];
  const parts = kinds.map((k) => {
    const n = enemies.filter((e) => e.kind === k.kind).length, name = k.name.toLowerCase();
    return n > 1 ? `${NUMBERS[n]} ${k.plural}` : `${/^[aeiou]/.test(name) && enemies.length > 1 ? "an" : "a"} ${enemies.length > 1 ? "" : "wild "}${name}`;
  });
  const s = parts.join(" and ") + (enemies.length > 1 ? " appear!" : " appears!");
  return s[0].toUpperCase() + s.slice(1);
}

export class Battle {
  /** root: the element the fight's interface goes in; canvas: where its effects are drawn. */
  constructor(root, canvas, stage, sound = null) {
    this.stage = stage;
    this.sound = sound;
    this.active = false;
    this.strokes = new Strokes(canvas);
    this.ui = new BattleUi(root, COMMANDS, {
      hover: (k) => { if (this.phase === "menu") this.menu = k; },
      command: (k) => { if (this.phase === "target") this.phase = "menu"; if (this.phase === "menu") { this.menu = k; this.key("Enter"); } },
      target: (slot) => { if (this.phase === "target") { this.target = slot; this.key("Enter"); } },
      next: () => this.key("Enter"),
    });
    this.onEnd = null;
  }

  /** The fight's own screen size, whatever the window's. */
  get W() { return (CAMERA.hudH * window.innerWidth) / window.innerHeight; }
  get H() { return CAMERA.hudH; }

  /** True once the fight is on screen (the wipe has covered the switch). */
  get showing() {
    return this.active && this.show;
  }

  /** Begin a fight. */
  start(player, enemies) {
    this.active = true;
    this.spoils = null;
    this.show = false; // the battle scene appears under the wipe
    this.player = player;
    this.enemies = enemies.map((e, k) => ({ ...e, slot: k, offX: 0, offZ: 0, flash: 0, shake: 0, alpha: 1, dead: false }));
    this.kael = { offX: 0, offZ: 0, flash: 0, shake: 0, anim: 0, running: false, away: false, defending: false, swing: -1, hurt: 0, fall: 0 };
    this.strokes.clear();
    this.ui.open(this.enemies);
    this.msg = null;
    this.menu = 0;
    this.target = 0;
    this.phase = "intro";
    this.choice = null;
    this.order = [];
    this.result = null;
    this.endFade = 0;
    this.time = 0;
    this.shake = 0;
    this.co = this.script();
    this.co.next();
  }

  sfx(kind) {
    this.sound?.battle(kind);
  }
  click(kind) {
    this.sound?.ui(kind);
  }

  // ---- input ---------------------------------------------------------------------------------------

  key(code) {
    if (!this.active) return;
    const ok = code === "Space" || code === "Enter" || code === "KeyZ";
    const back = code === "Escape" || code === "Backspace" || code === "KeyX";
    if (this.phase === "menu") {
      if (code === "ArrowUp") { this.menu = (this.menu + COMMANDS.length - 1) % COMMANDS.length; this.click("move"); }
      if (code === "ArrowDown") { this.menu = (this.menu + 1) % COMMANDS.length; this.click("move"); }
      if (ok) {
        const c = COMMANDS[this.menu];
        if (c.cost && this.player.stamina < c.cost) { this.say("Not enough stamina", 1); this.click("deny"); return; }
        this.click("confirm");
        if (c.id === "attack" || c.id === "power") {
          this.phase = "target";
          const live = this.living();
          if (!live.includes(this.enemies[this.target])) this.target = live[0].slot;
        } else this.choice = { cmd: c.id };
      }
    } else if (this.phase === "target") {
      const live = this.living();
      let i = live.findIndex((e) => e.slot === this.target);
      if (code === "ArrowUp" || code === "ArrowLeft") i = (i + live.length - 1) % live.length;
      if (code === "ArrowDown" || code === "ArrowRight") i = (i + 1) % live.length;
      if (code.startsWith("Arrow")) this.click("move");
      if (ok) this.click("confirm");
      if (back) this.click("back");
      this.target = live[i].slot;
      if (ok) this.choice = { cmd: COMMANDS[this.menu].id, target: live[i] };
      if (back) this.phase = "menu";
    } else if (this.phase === "wait-key") {
      if (ok) { this.phase = "continue"; this.click("confirm"); }
    }
  }

  // ---- the fight, as a script ----------------------------------------------------------------------

  living() {
    return this.enemies.filter((e) => !e.dead);
  }

  say(s, t = 1.4) {
    this.msg = { s, t };
  }

  *wait(t) {
    while (t > 0) t -= yield;
  }

  *script() {
    yield 0;
    // alert over Kael's head, then the blade wipe; the scene swaps under the cover
    this.strokes.add("alert", this.kaelX(), this.headY() - 4, {}, true);
    this.sfx("alert");
    yield* this.wait(0.75);
    this.strokes.wipe();
    this.sfx("wipe");
    this.sound?.setScene("battle");
    yield* this.wait(WIPE.cover);
    // under the cover of the blades: the beasts step out and the camera frames the fight
    this.stage.open(this.player, this.enemies, this.player.shadow.material.map);
    this.show = true;
    this.say(announce(this.enemies), 2);
    if (this.enemies.some((e) => /bear|boar|hog/.test(e.kind))) this.sfx("roar");
    yield* this.wait(1.1);

    const p = this.player;
    for (;;) {
      // turn order: speed plus a little luck
      const kael = { kael: true, spd: p.spd };
      const order = [kael, ...this.living()].map((a) => ({ a, r: a.spd + Math.random() * 3 })).sort((x, y) => y.r - x.r).map((x) => x.a);
      this.order = order;
      for (const actor of order) {
        this.current = actor;
        if (actor.kael) {
          this.kael.defending = false;
          this.phase = "menu";
          this.choice = null;
          while (!this.choice) yield 0;
          this.phase = "act";
          const c = this.choice;
          if (c.cmd === "flee") {
            const avg = this.living().reduce((s, e) => s + e.spd, 0) / this.living().length;
            const chance = Math.max(0.25, Math.min(0.9, 0.55 + (p.spd - avg) * 0.05));
            if (Math.random() < chance) {
              this.say("Kael slips away", 1.2);
              this.sfx("flee");
              this.kael.running = this.kael.away = true;
              yield* this.tween(0.5, (t) => (this.kael.offX = t * 90));
              this.result = "fled";
              return yield* this.finish();
            }
            this.say("No escape!", 1.1);
            yield* this.wait(0.9);
          } else if (c.cmd === "defend") {
            this.kael.defending = true;
            p.stamina = Math.min(p.maxStamina, p.stamina + 15);
            this.say("Kael braces", 1);
            this.strokes.add("block", this.kaelX() - 8, this.midY());
            this.sfx("block");
            yield* this.wait(0.8);
          } else {
            yield* this.kaelStrike(c.target, c.cmd === "power");
          }
        } else {
          if (actor.dead) continue;
          if (actor.broken > 0) {
            actor.broken--;
            if (actor.broken === 0) {
              actor.guard = actor.maxGuard;
              this.say(actor.name + " recovers", 1);
            } else this.say(actor.name + " is broken", 1);
            yield* this.wait(0.7);
            continue;
          }
          yield* this.beastStrike(actor);
          if (p.hp <= 0) {
            this.say("Kael has fallen", 3);
            this.sound?.setScene("defeat");
            this.kael.offX = 0;
            yield* this.tween(0.8, (t) => (this.kael.fall = t));
            this.phase = "defeat";
            yield* this.waitKey();
            this.result = "defeat";
            return yield* this.finish();
          }
        }
        if (!this.living().length) {
          yield* this.wait(0.6);
          return yield* this.victory();
        }
      }
      p.stamina = Math.min(p.maxStamina, p.stamina + 5);
    }
  }

  *tween(d, f) {
    let t = 0;
    while (t < d) {
      t += yield;
      f(ease(Math.min(1, t / d)));
    }
  }

  *waitKey() {
    const prev = this.phase;
    this.phase = "wait-key";
    this.prevPhase = prev;
    while (this.phase === "wait-key") yield 0;
  }

  damage(atk, def, mult, rnd = Math.random) {
    return Math.max(1, Math.round((atk * mult - def * 0.6) * (0.9 + rnd() * 0.2)));
  }

  *kaelStrike(e, power) {
    const p = this.player, k = this.kael;
    if (power) p.stamina -= 25;
    this.say(power ? "Power strike!" : "Kael attacks", 1);
    // run in to the beast's near side
    k.running = true;
    const { x: ex, y: ey, w, h } = this.epos(e);
    const dist = ex + w / 2 + 12 - this.kaelX();
    // step forward to the front row too, so no beast stands between Kael and the camera
    const front = Math.max(...this.living().map((b) => (b.world ? b.world.z : this.player.pos.z)));
    const dz = front + 0.3 - this.player.pos.z;
    yield* this.tween(0.22, (t) => (k.offX = dist * t, k.offZ = dz * t));
    k.running = false;
    // wind up, swing (the blade's arc lands on the swing frame), follow through
    k.swing = 0;
    yield* this.wait(power ? 0.28 : 0.1);
    k.swing = 1;
    if (power) this.strokes.add("heavy", ex + w * 0.2, ey - h * 0.5);
    else this.strokes.add("slash", ex + w * 0.25, ey - h * 0.55);
    this.sfx(power ? "heavy" : "slash");
    yield* this.wait(0.08);
    k.swing = 2;
    yield* this.wait(power ? 0.3 : 0.08);
    const crit = Math.random() < 0.08;
    let mult = (power ? 1.8 : 1) * (crit ? 1.6 : 1) * (e.broken > 0 ? 1.5 : 1);
    const dmg = this.damage(p.atk, e.def, mult);
    k.swing = 3;
    yield* this.hit(e, dmg, crit, power ? 2 : 1, power);
    k.swing = -1;
    k.running = true;
    yield* this.tween(0.22, (t) => (k.offX = dist * (1 - t), k.offZ = dz * (1 - t)));
    k.running = false;
    k.offX = k.offZ = 0;
  }

  *hit(e, dmg, crit, guardDmg, heavy) {
    e.hp = Math.max(0, e.hp - dmg);
    e.flash = 0.18;
    e.shake = 0.25;
    this.shake = heavy ? 0.3 : 0.15;
    const { x: ex, y: ey, h } = this.epos(e);
    this.strokes.add(heavy ? "blunt" : "spark", ex + 4, ey - h * 0.5);
    if (crit) { this.strokes.add("crit", ex, ey - h - 2, { text: String(dmg), label: "Critical" }); this.sfx("crit"); }
    else this.strokes.add("number", ex, ey - h * 0.85, { text: String(dmg) });
    if (e.broken === 0 && e.hp > 0) {
      e.guard = Math.max(0, e.guard - guardDmg);
      if (e.guard === 0) {
        e.broken = 2; // loses its next turn, recovers on the one after
        this.strokes.add("break", ex, ey - h - 20, { text: "Break!" });
        this.sfx("break");
      }
    }
    yield* this.wait(0.45);
    if (e.hp <= 0) {
      e.dead = true;
      this.strokes.add("poof", ex, ey - 6);
      this.sfx("poof");
      yield* this.tween(0.4, (t) => (e.alpha = 1 - t));
    }
  }

  *beastStrike(e) {
    const p = this.player, k = this.kael;
    this.say(`The ${e.name.toLowerCase()} ${e.verb}!`, 1);
    const { w } = this.epos(e);
    const dist = this.kaelX() - 6 - w / 2 - this.enemyX(e);
    const dz = e.world ? this.player.pos.z - 0.2 - e.world.z : 0;
    yield* this.tween(0.2, (t) => (e.offX = dist * t, e.offZ = dz * t));
    const kx = this.kaelX(), ky = this.midY();
    this.strokes.add("claw", kx - 5, ky);
    this.sfx("claw");
    yield* this.wait(0.2);
    const dmg = Math.max(1, Math.round(this.damage(e.atk, p.def, 1) * (k.defending ? 0.5 : 1)));
    p.hp = Math.max(0, p.hp - dmg);
    k.flash = 0.18;
    k.shake = 0.25;
    this.shake = 0.15;
    if (k.defending) { this.strokes.add("block", kx - 8, ky); this.sfx("block"); }
    else {
      k.hurt = 0.45;
      this.strokes.add("spark", kx, ky);
      this.sfx("hit");
    }
    this.strokes.add("hurt", kx, this.headY(), { text: String(dmg) });
    yield* this.tween(0.25, (t) => (e.offX = dist * (1 - t), e.offZ = dz * (1 - t)));
    e.offX = e.offZ = 0;
    yield* this.wait(0.3);
  }

  *victory() {
    const p = this.player;
    const xp = this.enemies.reduce((s, e) => s + e.xp, 0);
    p.xp += xp;
    this.phase = "victory";
    this.sound?.setScene("victory");
    this.spoils = { xp, levels: [] };
    while (p.xp >= xpToNext(p.level)) {
      p.xp -= xpToNext(p.level);
      p.level++;
      p.maxHp += 12; p.maxStamina += 8; p.atk += 2; p.def += 1; p.spd += 1;
      p.hp = p.maxHp; p.stamina = p.maxStamina;
      this.spoils.levels.push(p.level);
    }
    if (this.spoils.levels.length) {
      this.strokes.add("level", this.kaelX(), this.groundY(), { text: "Level up!" });
      this.sfx("levelup");
    }
    yield* this.wait(0.6);
    yield* this.waitKey();
    this.result = "victory";
    return yield* this.finish();
  }

  *finish() {
    this.phase = "end";
    yield* this.tween(0.35, (t) => (this.endFade = t));
    this.show = false;
    this.active = false;
    this.stage.close();
    this.ui.close();
    this.player.pose = null;
    this.player.flash(false);
    this.player.place();
    this.onEnd?.(this.result);
  }

  // ---- layout: everything is placed by projecting the world --------------------------------------

  kaelScreen() {
    const P = this.player.pos;
    return this.stage.project(P.x, P.y, P.z, this.W, this.H);
  }
  groundY() {
    return this.kaelScreen().y;
  }
  kaelX() {
    return this.kaelScreen().x;
  }
  /** A beast's home spot on screen: feet centre, and its size in screen pixels. */
  epos(e) {
    const W = e.world;
    const s = this.stage.project(W.x, W.y, W.z, this.W, this.H);
    // the model's size on screen
    const ppu = this.stage.ppu(this.W, this.H);
    return { x: s.x, y: s.y, w: W.model.length * W.scale * ppu, h: W.model.height * W.scale * ppu };
  }
  enemyX(e) {
    return this.epos(e).x;
  }

  /** Heights on Kael for effects: the middle of the body and just over the head. */
  midY() {
    const P = this.player.pos;
    return this.stage.project(P.x, P.y + 0.85, P.z, this.W, this.H).y;
  }
  headY() {
    const P = this.player.pos;
    return this.stage.project(P.x, P.y + 1.75, P.z, this.W, this.H).y;
  }

  /** Camera shake for this frame, in screen pixels. */
  get shakeX() {
    return this.show && this.shake > 0 ? (Math.random() - 0.5) * 24 * this.shake : 0;
  }

  // ---- frame ---------------------------------------------------------------------------------------

  update(dt) {
    this.strokes.update(dt);
    if (!this.active) return;
    this.time += dt;
    this.dtLast = dt;
    this.co.next(dt);
    if (this.msg && (this.msg.t -= dt) <= 0) this.msg = null;
    for (const e of this.enemies) { e.flash = Math.max(0, e.flash - dt); e.shake = Math.max(0, e.shake - dt); }
    const k = this.kael;
    k.flash = Math.max(0, k.flash - dt);
    k.shake = Math.max(0, k.shake - dt);
    k.hurt = Math.max(0, k.hurt - dt);
    k.anim += dt * (k.running ? 12 : 1.6);
    this.shake = Math.max(0, this.shake - dt);
    if (this.show) this.sync();
  }

  /** Pose Kael and the beasts for this moment of the fight. */
  sync() {
    const k = this.kael, t = this.time;
    // offsets are kept in screen pixels: turn them into world units at the stage
    const ppu = this.stage.ppu(this.W, this.H);
    const jx = k.shake > 0 ? Math.sin(t * 90) * 2 : 0;
    this.player.pose = {
      face: k.running && k.away ? "right" : "left",
      running: k.running && !(k.fall > 0),
      swing: k.fall > 0 || k.hurt > 0 ? -1 : k.swing,
      hurt: k.fall > 0 ? 0 : Math.min(1, k.hurt / 0.45),
      fall: k.fall,
      dx: (k.offX + jx) / ppu,
      dz: k.offZ,
    };
    this.player.flash(k.flash > 0);
    this.player.place(this.dtLast ?? 0.016);
    this.stage.sync(t, this.dtLast ?? 0.016, ppu);
  }

  /** Draw the effects and bring the interface up to date. Call after the camera has moved. */
  draw() {
    this.strokes.draw(this.W, this.H, this.showing);
    if (this.active) this.ui.update(this, window.innerHeight / this.H);
  }
}
