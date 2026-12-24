// Conversations: a panel along the foot of the screen with the speaker's face, their words, and what Kael can
// say back. Space, Enter or E (or a click) goes on; arrows or a number pick an answer.

import { CAST } from "../story/opening.js";
import { HOUSES } from "../config.js";
import { sigilSvg } from "./sigils.js";

const NEXT = new Set(["Space", "Enter", "KeyE", "KeyZ"]);

export class Talk {
  /** actions: { sound(kind) } */
  constructor(root, before, actions) {
    this.actions = actions;
    this.root = root;
    this.active = false;
    this.el = document.createElement("div");
    this.el.className = "talk";
    this.el.setAttribute("role", "dialog");
    this.el.setAttribute("aria-live", "polite");
    root.insertBefore(this.el, before);
    this.el.addEventListener("click", (e) => {
      e.stopPropagation();
      const b = e.target.closest("[data-n]");
      if (b) this.pick(+b.dataset.n);
      else if (!this.choices) this.next();
    });
    this.el.addEventListener("pointermove", (e) => {
      const b = e.target.closest("[data-n]");
      if (b) this.aim(+b.dataset.n);
    });
  }

  /** Play a scene, then call done(effects) with everything Kael chose. */
  open(scene, done) {
    this.queue = [...scene];
    this.effects = [];
    this.done = done;
    this.active = true;
    this.speaker = null;
    this.el.classList.add("open");
    this.root.classList.add("talking"); // the rest of the interface steps back
    this.next();
  }

  /** Stop without finishing the scene: nothing in it has happened. */
  cancel() {
    this.active = false;
    this.choices = null;
    this.el.classList.remove("open");
    this.root.classList.remove("talking");
  }

  next() {
    if (!this.active) return;
    const line = this.queue.shift();
    if (!line) {
      this.cancel();
      return this.done?.(this.effects);
    }
    if (line.choose) {
      this.choices = line.choose;
      this.show("kael", "");
      const ul = document.createElement("div");
      ul.className = "choices";
      line.choose.forEach((c, n) => {
        const b = document.createElement("button");
        b.dataset.n = n;
        b.textContent = c.say;
        ul.append(b);
      });
      this.el.querySelector(".words").replaceChildren(ul);
      this.aim(0);
    } else this.show(...line);
  }

  show(who, text) {
    this.speaker = who;
    const house = who.startsWith("door:") && HOUSES.find((h) => h.id === who.slice(5));
    const c = CAST[who];
    this.el.classList.toggle("narrator", who === "-");
    this.el.innerHTML = `
      ${house ? `<div class="face crest" style="--house:${house.color}">${sigilSvg(house.sigil)}</div>` : c ? `<div class="face"><img src="models/portraits/${c.portrait}.webp" alt=""></div>` : ""}
      <div class="words"><p></p></div>`;
    const words = this.el.querySelector(".words");
    if (house || c) {
      const h = document.createElement("h3");
      h.textContent = house ? `The door of ${house.name}` : c.name;
      words.prepend(h);
    }
    words.querySelector("p").textContent = text;
    if (text) this.el.insertAdjacentHTML("beforeend", `<i class="more" aria-hidden="true"></i>`);
  }

  aim(n) {
    if (n === this.at && this.el.querySelector(".sel")) return;
    this.at = n;
    this.el.querySelectorAll("[data-n]").forEach((b, k) => b.classList.toggle("sel", k === n));
  }

  pick(n) {
    const c = this.choices?.[n];
    if (!c) return;
    this.choices = null;
    this.effects.push({ trust: c.trust, gift: c.gift });
    this.queue.unshift(...(c.then ?? []));
    this.actions.sound("confirm");
    this.next();
  }

  key(e) {
    if (e.repeat) return;
    if (!this.choices) {
      if (NEXT.has(e.code)) { this.actions.sound("move"); this.next(); }
      return;
    }
    const n = this.choices.length;
    if (e.code === "ArrowDown" || e.code === "ArrowRight") { this.aim((this.at + 1) % n); this.actions.sound("move"); }
    else if (e.code === "ArrowUp" || e.code === "ArrowLeft") { this.aim((this.at + n - 1) % n); this.actions.sound("move"); }
    else if (/^Digit[1-9]$/.test(e.code)) this.pick(+e.code.slice(5) - 1);
    else if (NEXT.has(e.code)) this.pick(this.at);
  }
}
