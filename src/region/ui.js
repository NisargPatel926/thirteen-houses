// The interface: names laid over the land, where you are, the clock and the weather, and a list of places.

import { TOWNS, SITES } from "./plan.js";

const I = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="full" d="M8 5.5v13l10.5-6.5z"/></svg>', pause: I("M9 6v12M15 6v12"),
  clear: I("M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"),
  cloudy: I("M7 18.500a4 4 0 0 1-.4-8A5.500 5.500 0 0 1 17.200 9.600 4.500 4.500 0 0 1 17 18.500z"),
  rain: I("M7 14.500a3.700 3.700 0 0 1-.3-7.400A5.200 5.200 0 0 1 16.800 6.300 4.200 4.200 0 0 1 17 14.500zM8.500 17.500l-1 3M12.500 17.500l-1 3M16.500 17.500l-1 3"),
  storm: I("M7 14a3.700 3.700 0 0 1-.3-7.400A5.200 5.200 0 0 1 16.800 5.800 4.200 4.200 0 0 1 17 14M13 11l-3 5h4l-3 5"),
  snow: I("M12 3v18M4.200 7.500l15.600 9M4.200 16.500l15.600-9M12 6.500l-2-2M12 6.500l2-2M12 17.500l-2 2M12 17.500l2 2"),
  fog: I("M4 8h13M7 12h13M4 16h11M18 16h2M19.500 8h.5"),
  map: I("M4 6.500l5.500-2 5 2 5.500-2v13l-5.500 2-5-2-5.500 2zM9.500 4.500v13M14.500 6.500v13"),
  list: I("M12 21s-6.500-5.700-6.500-11a6.500 6.500 0 0 1 13 0C18.500 15.300 12 21 12 21zM12 7.700a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600z"),
  sound: I("M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"), mute: I("M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"),
  close: I("M6 6l12 12M18 6L6 18"),
};
export const NAMES = { clear: "Clear", cloudy: "Cloudy", rain: "Rain", storm: "Storm", snow: "Snow", fog: "Fog" };
const clock = (h) => { const m = Math.floor(((h % 24) * 60) / 10) * 10; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };

export class Ui {
  constructor(root, spots, on) {
    this.spots = spots; this.on = on;
    root.innerHTML = `
      <div class="names" aria-hidden="true"></div>
      <div class="where"><h1></h1><p></p></div>
      <nav class="side"><button data-do="list"><span>${ICON.list}</span>Places</button><button data-do="map"><span>${ICON.map}</span>Whole map</button><button data-do="sound" aria-pressed="false"><span>${ICON.sound}</span><i>Sound</i></button></nav>
      <div class="dock">
        <div class="hours"><button class="run" data-do="run"></button><output></output><input type="range" min="0" max="24" step="0.05" aria-label="Time of day"></div>
        <div class="sky" role="group" aria-label="Weather">${Object.keys(NAMES).map((k) => `<button data-sky="${k}" aria-label="${NAMES[k]}" title="${NAMES[k]}">${ICON[k]}</button>`).join("")}<button data-sky="auto" class="auto" title="Let the weather change by itself">Auto</button></div>
      </div>
      <p class="hint"></p>
      <section class="places" role="dialog" aria-label="Places" inert><header><h2>Places</h2><button data-do="list" aria-label="Close">${ICON.close}</button></header><div class="cols"><h3>Towns</h3><ul>${this.rows(TOWNS)}</ul><h3>Out in the country</h3><ul>${this.rows(SITES)}</ul></div></section>`;
    const $ = (s) => root.querySelector(s);
    this.root = root; this.h1 = $(".where h1"); this.sub = $(".where p"); this.range = $("input"); this.out = $("output"); this.runB = $(".run"); this.hint = $(".hint"); this.sheet = $(".places"); this.names = $(".names"); this.soundB = $("[data-do=sound]");
    root.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.go) { this.open(false); on.go(b.dataset.go); } else if (b.dataset.sky) on.sky(b.dataset.sky); else if (b.dataset.do === "list") this.open(!this.sheet.classList.contains("open")); else on[b.dataset.do]();
    });
    this.range.addEventListener("input", () => on.hour(+this.range.value % 24));
    window.addEventListener("keydown", (e) => { if (e.key === "Escape") this.open(false); if (e.target.closest?.("input, button")) return; if (e.key === " ") { e.preventDefault(); on.run(); } if (e.key.toLowerCase() === "m") on.map(); if (e.key.toLowerCase() === "p") this.open(!this.sheet.classList.contains("open")); });
    this.labels = spots.map((s) => {
      const b = document.createElement("button");
      b.className = "name" + (s.town || s.tag ? " town" : ""); b.dataset.go = s.id; b.textContent = s.name; b.tabIndex = -1; b.hidden = true;
      this.names.append(b);
      return { s, b, on: false, x: 0, y: 0 };
    });
    this.running = null;
  }
  rows(list) { return list.map((p) => `<li><button data-go="${p.id}"><b>${p.full ?? p.name}</b><span>${p.sub}</span></button></li>`).join(""); }
  open(v) { this.sheet.classList.toggle("open", v); this.sheet.inert = !v; if (v) this.sheet.querySelector("header button").focus({ preventScroll: true }); }
  place(name, sub) { if (this.h1.textContent === name) return; this.h1.textContent = name; this.sub.textContent = sub; for (const e of [this.h1, this.sub]) { e.style.animation = "none"; void e.offsetWidth; e.style.animation = ""; } }
  time(hour, running) {
    const c = clock(hour);
    if (this.out.textContent !== c) this.out.textContent = c;
    if (document.activeElement !== this.range || running) this.range.value = hour;
    this.range.setAttribute("aria-valuetext", c);
    if (this.running !== running) { this.running = running; this.runB.innerHTML = running ? ICON.pause : ICON.play; this.runB.setAttribute("aria-label", running ? "Stop the clock" : "Run the clock"); }
  }
  weather(kind, auto) { for (const b of this.root.querySelectorAll("[data-sky]")) { const k = b.dataset.sky; b.setAttribute("aria-pressed", k === "auto" ? auto : k === kind); } }
  sound(muted) { this.soundB.querySelector("span").innerHTML = muted ? ICON.mute : ICON.sound; this.soundB.setAttribute("aria-pressed", !muted); this.soundB.setAttribute("aria-label", muted ? "Turn sound on" : "Turn sound off"); }
  say(text, ms = 7000) { this.hint.textContent = text; this.hint.classList.add("on"); clearTimeout(this.ht); this.ht = setTimeout(() => this.hint.classList.remove("on"), ms); }

  /** Lay the names out: towns first, nearer first, none on top of another or behind a mountain. */
  layout(camera, rig, land, full) {
    const w = this.root.clientWidth, h = this.root.clientHeight, v = this.v ??= camera.position.clone(), em = this.em ??= parseFloat(getComputedStyle(this.names).fontSize), view = rig.now.view, shown = [], c = camera.position;
    for (const L of this.labels) {
      const { s } = L, p = view > 700 && s.tag ? s.tag : s; // from far up a range is named along its length
      v.set(p.x, p.y + (view > 500 ? 0 : s.top), p.z).project(camera);
      L.x = ((v.x + 1) / 2) * w; L.y = ((1 - v.y) / 2) * h;
      L.in = v.z < 1 && L.x > 30 && L.x < w - 30 && L.y > 60 && L.y < h - 130;
      L.d = Math.hypot(s.x - c.x, s.y - c.y, s.z - c.z);
      if (full) { // is the land in the way?
        L.hid = false;
        for (let k = 2; k < 22 && !L.hid; k++) { const t = k / 22; L.hid = land.heightAt(s.x + (c.x - s.x) * t, s.z + (c.z - s.z) * t) > s.y + s.top + 6 + (c.y - s.y - s.top) * t; }
      }
    }
    const small = w < 700;
    for (const L of [...this.labels].sort((a, b) => b.s.town - a.s.town || b.s.big - a.s.big || a.d - b.d)) {
      const ww = L.s.name.length * em * (L.s.town || L.s.tag ? 0.53 : 0.44) + 4, hh = em * 1.25, far = L.s.town || view < (small ? 520 : 1100) || L.s.big;
      let ok = L.in && !L.hid && far && view > 62 && L.d < rig.dist * 1.5 + 900;
      for (const o of shown) if (ok && Math.abs(o.x - L.x) < (o.ww + ww) / 2 && Math.abs(o.y - L.y) < (o.hh + hh) / 2) ok = false;
      if (ok) shown.push({ x: L.x, y: L.y, ww, hh });
      if (ok !== L.on) { L.on = ok; L.b.hidden = false; L.b.classList.toggle("on", ok); }
      if (ok) L.b.style.transform = `translate(${L.x.toFixed(1)}px, ${L.y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }
}
