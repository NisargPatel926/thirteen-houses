// Turn-based battles with the wild beasts, fought in the world where they sprang out: the beasts appear as
// lit sprites to Kael's left (see stage.js), Kael turns to face them, and the effects and menus are drawn on
// the HUD at the projected positions. Each round everyone acts in order of speed (shown along the
// top). Kael attacks, spends stamina on a Power Strike, defends or flees. Every beast has guard points: each
// hit chips one (a Power Strike two), and at zero it BREAKS, losing its next turn and taking more damage.
// Victory gives XP and levels; falling sends Kael home to Castra Martis.
//
// The fight runs as a coroutine: it yields seconds to wait (or 0 to wait for the player's choice), so each
// action reads top to bottom like a script.

import { createFrame, clearFrame, createFx, composite, textWidth } from "pixelfx";
import * as swordSlash from "pixelfx/fx/melee/sword-slash";
import * as heavyCleave from "pixelfx/fx/melee/heavy-cleave";
import * as clawSwipe from "pixelfx/fx/melee/claw-swipe";
import * as hitSpark from "pixelfx/fx/impacts/hit-spark";
import * as bluntHit from "pixelfx/fx/impacts/blunt-hit";
import * as shieldBlock from "pixelfx/fx/impacts/shield-block";
import * as damageNumber from "pixelfx/fx/ui/damage-number";
import * as critNumber from "pixelfx/fx/ui/crit-number";
import * as exclamation from "pixelfx/fx/ui/exclamation";
import * as levelUp from "pixelfx/fx/ui/level-up";
import * as poof from "pixelfx/fx/spawn/poof";
import * as slashWipe from "pixelfx/fx/transitions/slash-wipe";
import { text, panel, bar, GOLD, INK } from "../ui/hud.js";
import { BEAST_SCALE } from "./stage.js";
import { PLAYER } from "../config.js";

const WHITE = "#f8ecd0";
const COMMANDS = [
  { id: "attack", label: "ATTACK", hint: "STRIKE WITH THE SICKLE" },
  { id: "power", label: "POWER STRIKE", hint: "25 ST  HEAVY BLOW  BREAKS 2 GUARD", cost: 25 },
  { id: "defend", label: "DEFEND", hint: "HALVE DAMAGE  RECOVER 15 ST" },
  { id: "flee", label: "FLEE", hint: "TRY TO ESCAPE" },
];

const ease = (t) => 1 - (1 - t) * (1 - t);

/** XP needed to go from this level to the next. */
export const xpToNext = (lv) => Math.round(24 * Math.pow(lv, 1.45));

export class Battle {
  constructor(heroCanvas, stage, sound = null) {
    this.hero = heroCanvas;
    this.stage = stage;
    this.sound = sound;
    this.active = false;
    this.fxs = [];
    this.frame = null;
    this.wipeFrame = createFrame(320, 180);
    this.wipeImg = new ImageData(320, 180);
    this.wipeCanvas = document.createElement("canvas");
    this.wipeCanvas.width = 320; this.wipeCanvas.height = 180;
    this.fxCanvas = document.createElement("canvas");
    this.onEnd = null;
  }

  /** True once the fight is on screen (the wipe has covered the switch). */
  get showing() {
    return this.active && this.show;
  }

  /** Begin a fight. W, H: the internal resolution the HUD is drawn at. */
  start(player, enemies, W, H) {
    this.W = W; this.H = H;
    this.active = true;
    this.spoils = null;
    this.show = false; // the battle scene appears under the wipe
    this.player = player;
    this.enemies = enemies.map((e, k) => ({ ...e, slot: k, offX: 0, offZ: 0, flash: 0, shake: 0, alpha: 1, dead: false }));
    this.kael = { offX: 0, offZ: 0, flash: 0, shake: 0, anim: 0, running: false, away: false, defending: false, swing: -1, hurt: 0, fall: 0 };
    this.fxs = [];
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
  ui(kind) {
    this.sound?.ui(kind);
  }

  // ---- input ---------------------------------------------------------------------------------------

  key(code) {
    if (!this.active) return;
    const ok = code === "Space" || code === "Enter" || code === "KeyZ";
    const back = code === "Escape" || code === "Backspace" || code === "KeyX";
    if (this.phase === "menu") {
      if (code === "ArrowUp") { this.menu = (this.menu + COMMANDS.length - 1) % COMMANDS.length; this.ui("move"); }
      if (code === "ArrowDown") { this.menu = (this.menu + 1) % COMMANDS.length; this.ui("move"); }
      if (ok) {
        const c = COMMANDS[this.menu];
        if (c.cost && this.player.stamina < c.cost) { this.say("NOT ENOUGH STAMINA", 1); this.ui("deny"); return; }
        this.ui("confirm");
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
      if (code.startsWith("Arrow")) this.ui("move");
      if (ok) this.ui("confirm");
      if (back) this.ui("back");
      this.target = live[i].slot;
      if (ok) this.choice = { cmd: COMMANDS[this.menu].id, target: live[i] };
      if (back) this.phase = "menu";
    } else if (this.phase === "wait-key") {
      if (ok) { this.phase = "continue"; this.ui("confirm"); }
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
    this.addFx(exclamation, this.kaelX(), this.groundY() - 46, {}, "screen");
    this.sfx("alert");
    yield* this.wait(0.75);
    this.wipe = createFx(slashWipe, {});
    this.sfx("wipe");
    this.sound?.setScene("battle");
    yield* this.wait(0.86);
    // under the cover of the blades: the beasts step out and the camera frames the fight
    this.stage.open(this.player, this.enemies, this.player.shadow.material.map);
    this.show = true;
    const names = [...new Set(this.enemies.map((e) => e.name))];
    let intro = (this.enemies.length > 1 ? "A PACK OF " : "A WILD ") + names.join(" AND ") + (this.enemies.length > 1 ? "!" : " APPEARS!");
    if (textWidth(intro, "big") > this.W - 270) intro = "A PACK OF WILD BEASTS!"; // keep clear of Kael's panel
    this.say(intro, 2);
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
              this.say("KAEL SLIPS AWAY", 1.2);
              this.sfx("flee");
              this.kael.running = this.kael.away = true;
              yield* this.tween(0.5, (t) => (this.kael.offX = t * 90));
              this.result = "fled";
              return yield* this.finish();
            }
            this.say("NO ESCAPE!", 1.1);
            yield* this.wait(0.9);
          } else if (c.cmd === "defend") {
            this.kael.defending = true;
            p.stamina = Math.min(p.maxStamina, p.stamina + 15);
            this.say("KAEL BRACES", 1);
            this.addFx(shieldBlock, this.kaelX() - 8, this.groundY() - 16, { flip: true });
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
              this.say(actor.name + " RECOVERS", 1);
            } else this.say(actor.name + " IS BROKEN", 1);
            yield* this.wait(0.7);
            continue;
          }
          yield* this.beastStrike(actor);
          if (p.hp <= 0) {
            this.say("KAEL HAS FALLEN", 3);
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
    this.say(power ? "POWER STRIKE!" : "KAEL ATTACKS", 1);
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
    if (power) this.addFx(heavyCleave, ex + w * 0.25, ey - h * 0.35, { flip: true });
    else this.addFx(swordSlash, ex + w * 0.22, ey - h * 0.45, { flip: true });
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
    this.addFx(heavy ? bluntHit : hitSpark, ex, ey - h * 0.5, { flip: true });
    if (crit) { this.addFx(critNumber, ex, ey - h - 10, { text: String(dmg), label: "CRIT" }); this.sfx("crit"); }
    else this.addFx(damageNumber, ex, ey - h - 4, { text: String(dmg) });
    if (e.broken === 0 && e.hp > 0) {
      e.guard = Math.max(0, e.guard - guardDmg);
      if (e.guard === 0) {
        e.broken = 2; // loses its next turn, recovers on the one after
        this.addFx(critNumber, ex, ey - h - 28, { text: "BREAK", label: "", palette: ["#0a1430", "#14285a", "#204a94", "#3478c8", "#5aa8e8", "#94d0f4", "#d4f0ff", "#ffffff"] });
        this.say(e.name + " IS BROKEN!", 1.4);
        this.sfx("break");
      }
    }
    yield* this.wait(0.45);
    if (e.hp <= 0) {
      e.dead = true;
      this.addFx(poof, ex, ey - 4, {});
      this.sfx("poof");
      yield* this.tween(0.4, (t) => (e.alpha = 1 - t));
    }
  }

  *beastStrike(e) {
    const p = this.player, k = this.kael;
    this.say("THE " + e.name + " " + e.verb + "!", 1);
    const { w } = this.epos(e);
    const dist = this.kaelX() - 6 - w / 2 - this.enemyX(e);
    const dz = e.world ? this.player.pos.z - 0.2 - e.world.z : 0;
    yield* this.tween(0.2, (t) => (e.offX = dist * t, e.offZ = dz * t));
    const kx = this.kaelX(), ky = this.groundY();
    this.addFx(clawSwipe, kx - 8, ky - 16, {});
    this.sfx("claw");
    yield* this.wait(0.2);
    const dmg = Math.max(1, Math.round(this.damage(e.atk, p.def, 1) * (k.defending ? 0.5 : 1)));
    p.hp = Math.max(0, p.hp - dmg);
    k.flash = 0.18;
    k.shake = 0.25;
    this.shake = 0.15;
    if (k.defending) { this.addFx(shieldBlock, kx - 8, ky - 16, { flip: true }); this.sfx("block"); }
    else {
      k.hurt = 0.45;
      this.addFx(hitSpark, kx, ky - 18, {});
      this.sfx("hit");
    }
    this.addFx(damageNumber, kx, ky - 38, { text: String(dmg) });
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
      this.addFx(levelUp, this.kaelX(), this.groundY() - 6, { text: "LEVEL UP!" });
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
    const s = W ? this.stage.project(W.x, W.y, W.z, this.W, this.H) : { x: this.W * 0.3, y: this.H * 0.6 };
    if (W?.model) {
      // the model's size on screen
      const ppu = this.stage.ppu(this.W, this.H);
      return { x: s.x, y: s.y, w: W.model.length * W.scale * ppu, h: W.model.height * W.scale * ppu };
    }
    return { x: s.x, y: s.y, w: e.art.width * BEAST_SCALE, h: e.art.height * BEAST_SCALE };
  }
  enemyX(e) {
    return this.epos(e).x;
  }

  addFx(mod, x, y, opts = {}, space = "battle") {
    this.fxs.push({ fx: createFx(mod, { ...opts, x: Math.round(x), y: Math.round(y) }), space });
  }

  /** Camera shake for this frame, in screen pixels. */
  get shakeX() {
    return this.show && this.shake > 0 ? Math.round((Math.random() - 0.5) * 24 * this.shake) : 0;
  }

  // ---- frame ---------------------------------------------------------------------------------------

  update(dt) {
    if (!this.active) return;
    this.time += dt;
    this.dtLast = dt;
    this.co.next(dt);
    for (const f of this.fxs) f.fx.update(dt);
    this.fxs = this.fxs.filter((f) => !f.fx.done());
    if (this.wipe) {
      this.wipe.update(dt);
      if (this.wipe.done()) this.wipe = null;
    }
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

  /** Pose Kael's sprite and the beasts' for this moment of the fight. */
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

  draw(ctx, W, H) {
    if (!this.active) return;
    this.W = W; this.H = H;
    if (!this.frame || this.frame.w !== W || this.frame.h !== H) {
      this.frame = createFrame(W, H);
      this.img = new ImageData(W, H);
      this.fxCanvas.width = W; this.fxCanvas.height = H;
    }
    const t = this.time;
    if (this.show) this.drawPlates(ctx, W, H, t);
    // effects: battle-space ones only once the stage shows, the alert always
    clearFrame(this.frame);
    for (const f of this.fxs) if (this.show || f.space === "screen") f.fx.draw(this.frame);
    composite(this.frame, this.img.data, null);
    this.fxCanvas.getContext("2d").putImageData(this.img, 0, 0);
    ctx.drawImage(this.fxCanvas, 0, 0);
    if (this.show) this.drawUi(ctx, W, H, t);

    if (this.wipe) {
      clearFrame(this.wipeFrame);
      this.wipe.draw(this.wipeFrame);
      composite(this.wipeFrame, this.wipeImg.data, null);
      this.wipeCanvas.getContext("2d").putImageData(this.wipeImg, 0, 0);
      ctx.drawImage(this.wipeCanvas, 0, 0, W, H);
    }
    if (this.endFade > 0) {
      ctx.fillStyle = `rgba(8,4,6,${this.endFade})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  /** Under each beast: its guard shield (with the points left) and a slim life bar; a cursor over the target. */
  drawPlates(ctx, W, H, t) {
    for (const e of this.enemies) {
      if (e.dead || e.alpha <= 0) continue;
      const { x, y, h } = this.epos(e);
      const px = x - 22, py = y + 5;
      if (e.broken > 0) {
        // the shield shatters: BREAK in its place
        const c = Math.floor(t * 6) % 2 ? "#7ac8ff" : WHITE;
        text(ctx, "BREAK", px, py + 2, "mini", c);
      } else shield(ctx, px, py, e.guard);
      bar(ctx, px + 14, py + 4, 30, e.hp, e.maxHp, "#c8323a", "#f0707a");
      if (this.phase === "target" && e.slot === this.target) {
        const cy = y - h - 10 + (Math.floor(t * 4) % 2);
        ctx.fillStyle = INK; ctx.fillRect(x - 4, cy - 5, 9, 4); ctx.fillRect(x - 2, cy - 1, 5, 2);
        ctx.fillStyle = GOLD; ctx.fillRect(x - 3, cy - 4, 7, 2); ctx.fillRect(x - 1, cy - 2, 3, 2);
        const label = e.name + "  LV" + e.level;
        text(ctx, label, Math.round(x - textWidth(label, "mini") / 2), cy - 13, "mini", GOLD);
      }
    }
  }

  drawUi(ctx, W, H, t) {
    const p = this.player;
    // turn order along the top
    if (this.order.length) {
      text(ctx, "TURN", 8, 8, "mini", GOLD);
      let x = 30;
      for (const a of this.order) {
        const dead = !a.kael && a.dead;
        const cur = a === this.current;
        ctx.fillStyle = cur ? GOLD : INK;
        ctx.fillRect(x - 1, 5, 18, 12);
        ctx.fillStyle = a.kael ? "#5c1014" : dead ? "#2a2226" : "#2a2030";
        ctx.fillRect(x, 6, 16, 10);
        ctx.globalAlpha = dead ? 0.3 : 1;
        if (a.kael) ctx.drawImage(this.hero, 6, 2, 20, 14, x + 1, 6, 14, 10); // Kael's hooded face
        else ctx.drawImage(a.art, x + 1, 7, 14, Math.round((14 * a.art.height) / a.art.width));
        ctx.globalAlpha = 1;
        x += 20;
      }
    }

    // message banner
    if (this.msg) {
      const w = textWidth(this.msg.s, "big");
      const x = Math.round((W - w) / 2), y = 24;
      ctx.fillStyle = "rgba(14,8,12,0.7)";
      ctx.fillRect(x - 10, y - 4, w + 20, 15);
      ctx.fillStyle = GOLD;
      ctx.fillRect(x - 10, y - 5, w + 20, 1);
      ctx.fillRect(x - 10, y + 11, w + 20, 1);
      text(ctx, this.msg.s, x, y, "big", WHITE);
    }

    // Kael's state, top right
    const rw = 118, rx = W - rw - 4, ry = 4, rh = 36;
    panel(ctx, rx, ry, rw, rh);
    text(ctx, "KAEL", rx + 6, ry + 5, "big", WHITE);
    text(ctx, "LV" + p.level, rx + 36, ry + 7, "mini", GOLD);
    if (this.kael.defending) text(ctx, "GUARD", rx + rw - 30, ry + 7, "mini", "#7ac8ff");
    text(ctx, "HP", rx + 6, ry + 18, "mini", "#f08a7a");
    bar(ctx, rx + 18, ry + 18, rw - 48, p.hp, p.maxHp, "#c8323a", "#f0707a");
    text(ctx, String(Math.round(p.hp)), rx + rw - 26, ry + 18, "mini");
    text(ctx, "ST", rx + 6, ry + 27, "mini", "#b6d86a");
    bar(ctx, rx + 18, ry + 27, rw - 48, p.stamina, p.maxStamina, "#8cbc3a", "#d4f07a");
    text(ctx, String(Math.round(p.stamina)), rx + rw - 26, ry + 27, "mini");
    const need = xpToNext(p.level);
    ctx.fillStyle = "#2a1e22"; ctx.fillRect(rx + 6, ry + rh - 4, rw - 12, 1);
    ctx.fillStyle = GOLD; ctx.fillRect(rx + 6, ry + rh - 4, Math.round(((rw - 12) * p.xp) / need), 1);

    // commands beside Kael, and what the highlighted one does along the bottom
    if (this.phase === "menu" || this.phase === "target") {
      const mw = 70, mh = COMMANDS.length * 10 + 8;
      const mx = Math.max(4, this.kaelX() - 18 - mw), my = Math.max(44, Math.min(H - mh - 20, this.groundY() - 44));
      panel(ctx, mx, my, mw, mh);
      COMMANDS.forEach((c, k) => {
        const y = my + 5 + k * 10;
        const sel = k === this.menu;
        const poor = c.cost && p.stamina < c.cost;
        if (sel) { ctx.fillStyle = "rgba(217,178,90,0.25)"; ctx.fillRect(mx + 3, y - 2, mw - 6, 9); }
        text(ctx, c.label, mx + 12, y, "mini", poor ? "#6a5a5a" : sel ? GOLD : WHITE);
        if (sel && Math.floor(t * 4) % 2 === 0) text(ctx, ">", mx + 5, y, "mini", GOLD);
      });
      const hint = this.phase === "target" ? "CHOOSE A TARGET   ESC BACK" : COMMANDS[this.menu].hint;
      const g = ctx.createLinearGradient(0, H - 18, 0, H);
      g.addColorStop(0, "rgba(10,6,10,0)");
      g.addColorStop(0.4, "rgba(10,6,10,0.7)");
      g.addColorStop(1, "rgba(10,6,10,0.85)");
      ctx.fillStyle = g;
      ctx.fillRect(0, H - 18, W, 18);
      text(ctx, hint, Math.round((W - textWidth(hint, "mini")) / 2), H - 10, "mini", "#e8d8bc");
    }

    if (this.phase === "victory" || (this.phase === "wait-key" && this.result === null && this.spoils)) {
      const lines = ["VICTORY", "+" + this.spoils.xp + " XP"];
      for (const lv of this.spoils.levels) lines.push("KAEL REACHES LEVEL " + lv);
      if (this.phase === "wait-key" && Math.floor(t * 2) % 2 === 0) lines.push("SPACE TO CONTINUE");
      this.centerBox(ctx, W, H, lines);
    }
    if (this.phase === "wait-key" && !this.spoils) {
      const lines = ["DEFEATED", "KAEL WAKES AT CASTRA MARTIS"];
      if (Math.floor(t * 2) % 2 === 0) lines.push("SPACE TO CONTINUE");
      this.centerBox(ctx, W, H, lines);
    }
  }

  centerBox(ctx, W, H, lines) {
    const w = Math.max(...lines.map((l, k) => textWidth(l, k === 0 ? "big" : "mini"))) + 24;
    const h = 14 + lines.length * 10;
    const x = Math.round((W - w) / 2), y = Math.round(H * 0.3);
    panel(ctx, x, y, w, h);
    lines.forEach((l, k) => {
      const f = k === 0 ? "big" : "mini";
      text(ctx, l, Math.round((W - textWidth(l, f)) / 2), y + 6 + k * 10 + (k ? 2 : 0), f, k === 0 ? GOLD : WHITE);
    });
  }
}

/** A small guard shield with the points left on it. */
function shield(ctx, x, y, n) {
  ctx.fillStyle = INK;
  ctx.fillRect(x, y, 11, 10); ctx.fillRect(x + 1, y + 10, 9, 1); ctx.fillRect(x + 3, y + 11, 5, 1);
  ctx.fillStyle = "#3478c8";
  ctx.fillRect(x + 1, y + 1, 9, 8); ctx.fillRect(x + 2, y + 9, 7, 1); ctx.fillRect(x + 4, y + 10, 3, 1);
  ctx.fillStyle = "#94d0f4";
  ctx.fillRect(x + 1, y + 1, 9, 1); ctx.fillRect(x + 1, y + 1, 1, 7);
  text(ctx, String(n), x + 4, y + 2, "mini", WHITE, "#14285a");
}
