// The interface while exploring, laid over the world in plain HTML: Kael's portrait with health and stamina
// (top left), the name of the place (bottom left), a round map turned the way the camera looks (bottom right),
// what to do next (top right), and panels that open over the game: the map (M), the journal (J) and the controls (H). The title card and
// the Esc menu are in menu.js.

import { HOUSES, PLAYER, WORLD_W, WORLD_H, CAMERA } from "../config.js";
import { sigilSvg, drawSigil } from "./sigils.js";
import { REGIONS } from "../world/heightmap.js";
import { CAST, COMPANIONS, GIFTS } from "../story/opening.js";
import { goal, history } from "../game/story.js";

const YAW = (CAMERA.yawDeg * Math.PI) / 180;
const MINI_TILES = 46; // how far the round map reaches, in tiles

const el = (cls, html = "", tag = "div") => {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  return e;
};

const key = (k) => `<kbd>${k}</kbd>`;
const ARROWS = `<span class="arrows">${key("↑")}<span>${key("←")}${key("↓")}${key("→")}</span></span>`;
const row = (keys, what, note = "") => `<li><span class="keys">${keys}</span><span class="what">${what}${note ? `<small>${note}</small>` : ""}</span></li>`;

const CONTROLS = `
  <header><h2>Controls</h2><button class="close" aria-label="Close controls">${key("Esc")}</button></header>
  <div class="columns">
    <section><h3>Exploring</h3><ul>
      ${row(ARROWS, "Walk")}
      ${row(key("Space"), "Sprint", "Hold while walking. Uses stamina")}
      ${row(key("Z"), "Jump", "Clears ledges and low walls")}
      ${row(key("E"), "Talk", "To whoever is close by")}
      ${row(key("J"), "Journal", "Your task, the story and the people")}
      ${row(key("M"), "Map of the valley")}
      ${row(key("N"), "Sound", `<span class="mute"></span>`)}
      ${row(key("Esc"), "Menu", "Save, load or quit")}
      ${row(key("H"), "Open or close this panel")}
    </ul></section>
    <section><h3>In a fight</h3><ul>
      ${row(ARROWS, "Choose a command or a target")}
      ${row(key("Space") + key("Enter") + key("Z"), "Confirm")}
      ${row(key("Esc") + key("X"), "Back")}
    </ul>
    <p>Hits wear down a beast's shield. When it breaks, the beast loses its turn and takes more damage. A power strike breaks two at once.</p>
    <p>Wild beasts hide in tall grass. Stay on the roads to avoid them.</p></section>
  </div>`;

export class Hud {
  /** actions: { muted(), opened(panel) } */
  constructor(root, map, actions) {
    this.root = root;
    this.map = map;
    this.actions = actions;
    this.panel = null; // "map", "help" or null
    this.place = "";
    this.want = null;
    this.wantFor = 0;
    this.shown = {};

    this.status = el("status", `
      <div class="portrait"><img src="models/portraits/kael.webp" alt=""></div>
      <div class="who"><strong>${PLAYER.name}</strong><span><span class="level"></span> · <span class="from">House Mars</span></span></div>
      <div class="bars">
        <div class="bar health" role="img" aria-label="Health"><i></i><b></b></div><output class="hp"></output>
        <div class="bar stamina" role="img" aria-label="Stamina"><b></b></div>
      </div>`);
    this.placeEl = el("place", `<h1></h1><p></p>`);
    this.corner = el("corner", `<canvas class="mini" aria-label="Map around Kael"></canvas>
      <div class="chips"><button data-open="map">${key("M")}Map</button><button data-open="journal">${key("J")}Journal</button><button data-open="help">${key("H")}Controls</button><button data-open="menu">${key("Esc")}Menu</button></div>`);
    this.mapEl = el("sheet map", `<header><h2>The Proving</h2><p>Valles Marineris</p><button class="close" aria-label="Close map">${key("Esc")}</button></header>
      <div class="valley"><img src="models/map.webp" alt="Map of the valley">
        ${HOUSES.map((h) => `<div class="hall${h.player ? " home" : ""}" style="left:${h.u * 100}%;top:${h.v * 100}%;--house:${h.color};--dark:${h.dark}"><span>${sigilSvg(h.sigil)}</span><em>${h.name}</em></div>`).join("")}
        <div class="you"><svg viewBox="0 0 24 24"><path d="M12 2L20 21L12 16.5L4 21Z"/></svg></div>
        <div class="pin"></div>
      </div>`);
    this.helpEl = el("sheet help", CONTROLS);
    this.journalEl = el("sheet journal");
    this.goalEl = el("goal");
    this.goalEl.setAttribute("role", "status");
    this.promptEl = el("prompt", `<button>${key("E")}<span></span></button>`);
    this.pins = []; // where the story wants Kael: [{ x, z }]
    this.start = el("start", "Click to play");
    this.noteEl = el("note");
    this.noteEl.setAttribute("role", "status");
    this.fade = el("fade");
    root.append(this.status, this.placeEl, this.goalEl, this.corner, this.promptEl, this.start, this.mapEl, this.journalEl, this.helpEl, this.noteEl, this.fade);

    const $ = (e, q) => e.querySelector(q);
    this.$ = {
      level: $(this.status, ".level"), hp: $(this.status, ".health b"), ghost: $(this.status, ".health i"), hpN: $(this.status, ".hp"),
      st: $(this.status, ".stamina b"), stBar: $(this.status, ".stamina"), healthBar: $(this.status, ".health"),
      title: $(this.placeEl, "h1"), sub: $(this.placeEl, "p"), mini: $(this.corner, "canvas"), you: $(this.mapEl, ".you"), pin: $(this.mapEl, ".pin"),
      mute: $(this.helpEl, ".mute"), portrait: $(this.status, ".portrait"),
    };
    root.addEventListener("click", (e) => {
      const open = e.target.closest("[data-open]");
      if (e.target.closest(".prompt")) this.actions.speak();
      if (open?.dataset.open === "menu") this.actions.menu();
      else if (open) this.toggle(open.dataset.open);
      else if (e.target.closest(".close")) this.toggle(null);
      // hand the keyboard back to the game: Space must not press the button again
      if (e.target.closest("button")) document.activeElement?.blur();
    });
    this.mapImg = new Image();
    this.mapImg.src = "models/map.webp";
    this.crests = HOUSES.map((h) => {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const g = c.getContext("2d");
      g.fillStyle = h.color; g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 4;
      g.beginPath(); g.arc(32, 32, 28, 0, 7); g.fill(); g.stroke();
      drawSigil(g, h.sigil, 15, 15, 34, "#fff");
      return c;
    });
    requestAnimationFrame(() => this.fade.classList.add("gone"));
  }

  /** Open a panel, or close it if it is the one open. */
  toggle(name) {
    this.panel = name === this.panel ? null : name;
    this.mapEl.classList.toggle("open", this.panel === "map");
    this.helpEl.classList.toggle("open", this.panel === "help");
    this.journalEl.classList.toggle("open", this.panel === "journal");
    this.actions.opened?.(this.panel);
  }

  /** The story has moved: the task in the corner and the journal follow. */
  setStory(s) {
    const g = s && goal(s);
    const count = g?.of ? `<b>${g.done} of ${g.of}</b>` : "";
    this.goalEl.innerHTML = g ? `<h2>${g.title}</h2><p>${g.text} ${count}</p>` : "";
    this.status.querySelector(".from").textContent = s && (s.stage === "doors" || s.stage === "passage") ? "Ostia Sicca" : "House Mars";
    const past = s ? history(s) : [], gifts = s ? [...new Set(s.gifts)] : [];
    const all = (id) => s.gifts.filter((x) => x === id).length;
    this.journalEl.innerHTML = `
      <header><h2>Journal</h2><button class="close" aria-label="Close journal">${key("Esc")}</button></header>
      <div class="columns">
        <section><h3>Now</h3>
          <p class="now">${g ? `${g.text} ${count}` : s ? "The valley is yours to explore. The next part of the story isn't written yet." : "No story here."}</p>
          ${past.length ? `<h3>So far</h3><ul class="past">${past.map((t) => `<li>${t}</li>`).join("")}</ul>` : ""}
          ${gifts.length ? `<h3>From the doors</h3><ul class="gifts">${gifts.map((x) => `<li><strong>${GIFTS[x].name}${all(x) > 1 ? ` x${all(x)}` : ""}</strong> ${GIFTS[x].note}</li>`).join("")}</ul>` : ""}
        </section>
        <section><h3>House Mars</h3><ul class="people">${COMPANIONS.map((c) => {
          const met = s?.met.includes(c), n = s?.trust[c] ?? 0;
          return `<li class="${met ? "" : "unmet"}"><img src="models/portraits/${CAST[c].portrait}.webp" alt=""><div><strong>${met ? CAST[c].name : "Not met yet"}</strong>
            ${met ? `<small>${CAST[c].role}</small><span class="trust" role="img" aria-label="Trust ${n} of 5">${"<i class='on'></i>".repeat(n)}${"<i></i>".repeat(5 - n)}</span>` : ""}</div></li>`;
        }).join("")}</ul></section>
      </div>`;
  }

  /** Offer to talk ("Talk to Tullia"), or stop offering. */
  prompt(text) {
    if (text) this.promptEl.querySelector("span").textContent = text;
    this.promptEl.classList.toggle("on", !!text);
  }

  /** Go dark, do something out of sight, and come back. */
  cover(act) {
    if (this.covering) return;
    this.covering = true;
    this.fade.classList.remove("gone");
    setTimeout(() => {
      act();
      this.covering = false;
      this.fade.classList.add("gone");
    }, 450);
  }

  /** A word at the top of the screen for a moment. */
  note(text) {
    this.noteEl.textContent = text;
    for (const a of this.noteEl.getAnimations()) a.cancel();
    this.noteEl.animate([{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], 2200);
  }

  /** The name and second line for where Kael stands: a house's lands, or a region. */
  placeOf(player) {
    const k = this.map.idx(Math.floor(player.pos.x), Math.floor(player.pos.z));
    const t = this.map.territory[k] ?? -1, r = this.map.region[k];
    return t >= 0 ? ["House " + HOUSES[t].name, HOUSES[t].hall] : [REGIONS[r]?.name ?? "", REGIONS[r]?.sub ?? ""];
  }

  /** Set a property only when it changes, so the page isn't laid out again every frame. */
  put(id, value, apply) {
    if (this.shown[id] === value) return;
    this.shown[id] = value;
    apply(value);
  }

  update(dt, player, inBattle) {
    const $ = this.$;
    this.put("battle", inBattle, (v) => this.root.classList.toggle("fighting", v));
    if (inBattle && this.panel) this.toggle(null);
    // Kael's state; the pale part of the health bar drains after the hit
    const hp = player.hp / player.maxHp, st = player.stamina / player.maxStamina;
    this.put("hp", (hp * 100).toFixed(1), (v) => { $.hp.style.width = $.ghost.style.width = v + "%"; });
    this.put("hpN", Math.round(player.hp), (v) => ($.hpN.textContent = v));
    this.put("low", hp < 0.3, (v) => $.healthBar.classList.toggle("low", v));
    this.put("st", (st * 100).toFixed(1), (v) => ($.st.style.width = v + "%"));
    this.put("tired", player.exhausted, (v) => $.stBar.classList.toggle("tired", v));
    this.put("level", player.level, (v) => ($.level.textContent = `Level ${v}`));
    this.put("xp", Math.round((100 * player.xp) / player.xpNeeded), (v) => $.portrait.style.setProperty("--xp", v + "%"));
    this.put("mute", this.actions.muted(), (v) => ($.mute.textContent = v ? "Now off" : "Now on"));
    this.put("focus", document.hasFocus(), (v) => this.start.classList.toggle("on", !v));

    // the place: a house's lands or a region, once Kael has been in it for a moment
    const [name, sub] = this.placeOf(player);
    this.wantFor = name === this.want ? this.wantFor + dt : 0;
    this.want = name;
    if (name !== this.place && (this.wantFor > 0.6 || !this.place)) {
      this.place = name;
      $.title.textContent = name;
      $.sub.textContent = sub;
      for (const a of this.placeEl.getAnimations({ subtree: true })) { a.cancel(); a.play(); }
    }
    if (!inBattle) this.drawMini(player);
    if (this.panel === "map") {
      $.you.style.left = (player.pos.x / WORLD_W) * 100 + "%";
      $.you.style.top = (player.pos.z / WORLD_H) * 100 + "%";
      $.you.style.rotate = Math.PI - player.heading + "rad";
      const pin = this.nearestPin(player);
      $.pin.hidden = !pin;
      if (pin) { $.pin.style.left = (pin.x / WORLD_W) * 100 + "%"; $.pin.style.top = (pin.z / WORLD_H) * 100 + "%"; }
    }
  }

  nearestPin(player) {
    const d = (p) => Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
    return this.pins.reduce((a, p) => (!a || d(p) < d(a) ? p : a), null);
  }

  drawMini(player) {
    const c = this.$.mini;
    const dpr = Math.min(2, window.devicePixelRatio || 1), S = Math.round(c.clientWidth * dpr);
    if (!S || !this.mapImg.naturalWidth) return;
    if (c.width !== S) c.width = c.height = S;
    const g = c.getContext("2d"), R = S / 2, k = R / MINI_TILES;
    const w = WORLD_W * k, h = WORLD_H * k;
    g.save();
    g.clearRect(0, 0, S, S);
    g.translate(R, R);
    g.rotate(YAW); // up on the round map is up on the screen
    g.drawImage(this.mapImg, -player.pos.x * k, -player.pos.z * k, w, h);
    g.restore();
    // crests stay upright; those beyond the edge sit on it, smaller, pointing the way
    const cs = Math.cos(YAW), sn = Math.sin(YAW);
    HOUSES.forEach((o, i) => {
      const dx = (o.u * WORLD_W - player.pos.x) * k, dz = (o.v * WORLD_H - player.pos.z) * k;
      let x = dx * cs - dz * sn, y = dx * sn + dz * cs;
      const d = Math.hypot(x, y), far = R * 0.84;
      if (d > far * 2.6) return;
      let s = 24 * dpr;
      if (d > far) { x *= far / d; y *= far / d; s *= 0.7; g.globalAlpha = 0.75; }
      g.drawImage(this.crests[i], R + x - s / 2, R + y - s / 2, s, s);
      g.globalAlpha = 1;
    });
    // where the story points, held at the edge when it is farther off
    const pin = this.nearestPin(player);
    if (pin) {
      const dx = (pin.x - player.pos.x) * k, dz = (pin.z - player.pos.z) * k;
      let x = dx * cs - dz * sn, y = dx * sn + dz * cs;
      const d = Math.hypot(x, y), far = R * 0.86, r = 5.5 * dpr;
      if (d > far) { x *= far / d; y *= far / d; }
      if (d > R * 0.14) {
        g.beginPath();
        g.moveTo(R + x, R + y - r); g.lineTo(R + x + r, R + y); g.lineTo(R + x, R + y + r); g.lineTo(R + x - r, R + y); g.closePath();
        g.lineJoin = "round"; g.lineWidth = 3 * dpr; g.strokeStyle = "#5a3410"; g.stroke();
        g.fillStyle = "#ffd56a"; g.fill();
      }
    }
    g.save();
    g.translate(R, R);
    g.rotate(Math.PI - player.heading + YAW);
    g.scale(dpr, dpr);
    g.beginPath();
    g.moveTo(0, -8); g.lineTo(6, 7); g.lineTo(0, 3.6); g.lineTo(-6, 7); g.closePath();
    g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 4;
    g.fillStyle = "#fff";
    g.fill();
    g.restore();
  }
}
