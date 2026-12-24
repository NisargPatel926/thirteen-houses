// The campaign in the world: puts the story's people in their places, marks who or what to go to, offers a word
// with whoever Kael is standing by, and plays the scenes. The rules themselves are in story.js.

import * as THREE from "three";
import { CAST, COMPANIONS, GIFTS, IDLE, SCENES } from "../story/opening.js";
import { HOUSES } from "../config.js";
import { doorScene, finish, goal, newStory, won } from "./story.js";

const MARS = HOUSES.find((h) => h.player);
const HOT = new THREE.Color("#ffd56a");

function markerTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  g.beginPath();
  g.moveTo(32, 6); g.lineTo(54, 30); g.lineTo(32, 58); g.lineTo(10, 30); g.closePath();
  g.lineJoin = "round"; g.lineWidth = 8; g.strokeStyle = "#5a3410"; g.stroke();
  g.fillStyle = "#fff"; g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Campaign {
  /** env: { scene, map, player, folk, hud, talk, sound, doors, doorGate, castle, teleport(x, z), save() } */
  constructor(env) {
    this.env = env;
    this.s = null; // the story (story.js), or null when the page was opened at a spot for testing
    this.near = null; // whoever E would speak to
    this.t = 0;
    const { folk, doors, castle } = env;
    const D = CAST.doorkeeper;
    this.people = { doorkeeper: folk.add(D.kind, { color: D.color, dark: D.dark }, doors.keeper.x, doors.keeper.z) };
    for (const c of COMPANIONS) this.people[c] = folk.add(CAST[c].kind, MARS, castle.posts[c].x, castle.posts[c].z);
    this.takePosts();
    const mat = new THREE.SpriteMaterial({ map: markerTexture(), color: HOT, depthTest: false, transparent: true, fog: false });
    this.markers = Array.from({ length: 12 }, () => {
      const m = new THREE.Sprite(mat);
      m.scale.set(0.5, 0.5, 1);
      m.renderOrder = 20;
      m.visible = false;
      env.scene.add(m);
      return m;
    });
    // the nearest tall grass, to point the hunt at
    const { map } = env, { x, z } = castle.spawn;
    let best = 1e9;
    this.grass = { x, z };
    for (let j = Math.floor(z); j < z + 50; j++)
      for (let i = Math.floor(x) - 40; i < x + 40; i++) {
        const d = Math.hypot(i - x, j - z);
        if (map.inside(i, j) && map.brush[map.idx(i, j)] && d < best) { best = d; this.grass = { x: i + 0.5, z: j + 0.5 }; }
      }
  }

  get talking() { return this.env.talk.active; }

  put(id, { x, z, face = 0 }) {
    const p = this.people[id];
    p.pos.set(x, this.env.map.heightAt(x, z), z);
    p.home = p.want = p.heading = face;
    this.env.folk.place(p, 0);
  }

  takePosts() {
    this.put("doorkeeper", this.env.doors.keeper);
    for (const c of COMPANIONS) this.put(c, this.env.castle.posts[c]);
  }

  /** Take up a story (from a save, or a new one). */
  begin(story) {
    this.stop();
    this.s = story;
    const open = !!story && story.stage !== "doors";
    this.env.doors.setOpen(open);
    this.env.doorGate.locked = !open;
    this.takePosts();
    this.env.hud.setStory(this.s);
  }

  /** The first moments of a new game. */
  start() {
    this.begin(newStory());
    this.env.player.facing = "up";
    this.play("arrive", SCENES.arrive);
  }

  stop() {
    this.env.talk.cancel();
    this.env.player.face = null;
    this.focus = null;
    this.near = null;
    this.env.hud.prompt(null);
  }

  /** Play a scene; `with_` is who or what Kael is speaking to. */
  play(name, scene, with_ = null) {
    const { talk, player, hud, save } = this.env;
    this.near = null;
    hud.prompt(null);
    if (with_) {
      const dx = with_.x - player.pos.x, dz = with_.z - player.pos.z;
      player.face = Math.atan2(dx, dz);
      if (with_.p) with_.p.want = Math.atan2(-dx, -dz);
      this.focus = { x: player.pos.x + dx / 2, z: player.pos.z + dz / 2 };
    }
    talk.open(scene, (effects) => {
      player.face = null;
      this.focus = null;
      if (with_?.p) with_.p.want = with_.p.home;
      if (this.s) this.after(name, finish(this.s, name, effects));
      save();
    });
  }

  after(name, out) {
    const { player, hud, sound, doors, doorGate, teleport, castle } = this.env;
    for (const g of out.gifts) {
      player.strengthen(GIFTS[g].add);
      hud.note(`${GIFTS[g].name}. ${GIFTS[g].note}`);
      sound.ui("confirm");
    }
    if (out.heal) { player.hp = player.maxHp; player.stamina = player.maxStamina; }
    if (out.xp) {
      const up = player.gainXp(out.xp);
      hud.note(up.length ? `Level ${up.at(-1)}. Kael is fed, rested and stronger` : `Kael is fed and rested. ${out.xp} experience`);
    }
    if (out.play === "opens") {
      doors.setOpen(true);
      doorGate.locked = false;
      doorGate.held = true; // stands open for Kael
      this.play("opens", SCENES.opens);
    }
    if (name === "passage") teleport(castle.spawn.x, castle.spawn.z);
    if (name === "council") hud.cover(() => this.takePosts());
    hud.setStory(this.s);
  }

  /** Beasts beaten in a fight. */
  won(beasts) {
    if (!this.s) return;
    const was = this.s.stage;
    won(this.s, beasts);
    this.env.hud.setStory(this.s);
    if (was === "hunt") this.env.hud.note(this.s.stage === "feast" ? "Enough for the week. Take it to Oswin" : `Meat for the pot: ${this.s.hunted} of 3`);
  }

  /** Where the story wants Kael to go: [{ x, y, z }], y the marker's height above the ground. */
  targets() {
    const s = this.s, { doors, castle } = this.env;
    if (!s) return [];
    const person = (id) => ({ x: this.people[id].pos.x, z: this.people[id].pos.z, y: 1.95 });
    switch (s.stage) {
      case "doors": return doors.list.filter((d) => d.id !== "mars" && !s.answered.includes(d.id)).map((d) => ({ x: d.x, z: d.z + 0.7, y: 3.05 }));
      case "passage": return [{ x: doors.passage.x, z: doors.passage.z + 1.5, y: 2 }];
      case "meet": return COMPANIONS.filter((c) => !s.met.includes(c)).map(person);
      case "council": return [{ ...castle.council.kael, y: 1.6 }];
      case "hunt": return [{ ...this.grass, y: 1.4 }];
      case "feast": return [person("oswin")];
      default: return [];
    }
  }

  /** Whoever is close enough to speak to. */
  findNear() {
    const { player, doors } = this.env, P = player.pos;
    let best = null, bd = 2.1;
    for (const [id, p] of Object.entries(this.people)) {
      const d = Math.hypot(p.pos.x - P.x, p.pos.z - P.z);
      if (d < bd) { bd = d; best = { id, label: `Talk to ${CAST[id].name.split(" ")[0] === "The" ? "the Doorkeeper" : CAST[id].name.split(" ")[0]}`, x: p.pos.x, z: p.pos.z, p }; }
    }
    if (best) return best;
    if (P.z > doors.list[0].z && P.z < doors.list[0].z + 1.9)
      for (const d of doors.list)
        if (Math.abs(d.x - P.x) < 1.2 && !(d.id === "mars" && this.s?.stage !== "doors")) return { id: "door:" + d.id, label: `Speak to the door of ${d.house.name}`, x: d.x, z: d.z - 0.5 };
    return null;
  }

  /** E: speak to whoever is near. */
  speak() {
    const n = this.near, s = this.s;
    if (!n || !s || this.talking) return;
    if (n.id.startsWith("door:")) return this.play(n.id, doorScene(s, n.id.slice(5)), n);
    if (s.stage === "meet" && COMPANIONS.includes(n.id) && !s.met.includes(n.id)) return this.play(n.id, SCENES[n.id], n);
    if (s.stage === "feast" && n.id === "oswin") return this.play("feast", SCENES.feast, n);
    const [before, later] = IDLE[n.id];
    this.play("idle", [[n.id, (s.stage === "free" && later) || before]], n);
  }

  update(dt, playing) {
    this.t += dt;
    const { player, hud, doors, doorGate, castle } = this.env, s = this.s;
    const free = playing && s && !this.talking;
    if (free) {
      const P = player.pos;
      if (s.stage === "passage" && Math.abs(P.x - doors.passage.x) < 1 && P.z < doors.passage.z + 0.3) {
        doorGate.held = false;
        hud.cover(() => this.play("passage", SCENES.passage));
      } else if (s.stage === "council" && Math.hypot(P.x - castle.council.kael.x, P.z - castle.council.kael.z) < 1.6) {
        hud.cover(() => {
          for (const c of COMPANIONS) this.put(c, castle.council[c]);
          this.env.teleport(castle.council.kael.x, castle.council.kael.z);
          player.facing = "up";
          this.play("council", SCENES.council);
          this.focus = { x: castle.council.kael.x, z: castle.council.kael.z - 1.2 };
        });
      }
    }
    const near = free ? this.findNear() : null;
    if (near?.id !== this.near?.id) hud.prompt(near?.label ?? null);
    this.near = near;
    // the markers bob over whoever is wanted
    const targets = playing && !this.talking ? this.targets() : [];
    hud.pins = this.s ? this.targets() : [];
    this.markers.forEach((m, k) => {
      const t = targets[k];
      m.visible = !!t;
      if (t) m.position.set(t.x, this.env.map.heightAt(t.x, t.z) + t.y + Math.sin(this.t * 3 + k * 0.7) * 0.08, t.z);
    });
  }
}

export { goal };
