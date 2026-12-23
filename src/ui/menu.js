// The title card over the live valley, and the menu that Esc opens while playing. Both list the saved games.
// Arrows move between the buttons, Enter or Space presses one, Esc goes back; the mouse works too.

import { sigilSvg } from "./sigils.js";

const when = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
function played(s) {
  const m = Math.floor(s / 60);
  return m < 1 ? "Under a minute" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export class Menu {
  /** actions: { start(slot), load(slot), resume(), save(), quit(), controls() } */
  constructor(root, before, saves, actions) {
    this.saves = saves;
    this.actions = actions;
    this.mode = null; // "title", "pause" or null when closed
    this.page = "main"; // "main", "load", "replace" or "confirm"
    this.el = document.createElement("div");
    this.el.className = "menu";
    root.insertBefore(this.el, before);
    this.el.addEventListener("click", (e) => {
      e.stopPropagation(); // the HUD lets go of the keyboard after a click; the menu keeps it
      const b = e.target.closest("button");
      if (b && !b.disabled) this.press(b.dataset.do, +b.dataset.slot);
    });
    this.el.addEventListener("pointermove", (e) => {
      const b = e.target.closest("button");
      if (b && document.activeElement !== b) b.focus({ preventScroll: true });
    });
  }

  open(mode) {
    this.mode = mode;
    this.el.className = `menu open ${mode}`;
    this.show("main");
  }

  close() {
    this.mode = null;
    this.el.className = "menu";
    this.el.innerHTML = "";
  }

  show(page, focus = 0) {
    this.page = page;
    const list = this.saves.list();
    const btn = (what, label, slot = "") => `<button data-do="${what}" data-slot="${slot}">${label}</button>`;
    let body;
    if (page === "main" && this.mode === "title") {
      const last = this.saves.latest(), d = last >= 0 && list[last].data;
      body = `<nav>
        ${d ? btn("load", `Continue<small>Level ${d.player.level}, ${esc(d.place)}</small>`, last) : ""}
        ${btn("new", "New game")}
        ${list.some((s) => s.state !== "empty") ? btn("slots", "Load game") : ""}
        ${btn("controls", "Controls")}</nav>
        ${this.saves.storage ? "" : `<p class="warn">This browser is blocking storage, so games can't be saved.</p>`}`;
    } else if (page === "main") {
      body = `<h2>Paused</h2><nav>${btn("resume", "Resume")}${btn("save", "Save")}${btn("slots", "Load game")}${btn("controls", "Controls")}${btn("quit", "Save and quit to title")}</nav>`;
    } else if (page === "confirm") {
      const { title, note, yes } = this.ask;
      body = `<h2>${title}</h2><p>${note}</p><nav>${btn("back", "Keep it")}${btn("yes", yes)}</nav>`;
    } else {
      const replace = page === "replace";
      body = `<h2>${replace ? "Choose a game to replace" : "Load game"}</h2><ol>${list.map((s, n) => {
        const d = s.data;
        const text = {
          ok: () => `<strong>Level ${d.player.level}, ${esc(d.place)}</strong><small>${played(d.seconds)} played. Saved ${when.format(d.savedAt)}</small>`,
          empty: () => `<strong>Empty</strong>`,
          damaged: () => `<strong>Can't be read</strong><small>This save is damaged.</small>`,
          newer: () => `<strong>From a newer version</strong><small>Update the game to load it.</small>`,
        }[s.state]();
        const can = replace || s.state === "ok";
        return `<li><button class="slot" data-do="${replace ? "replace" : "load"}" data-slot="${n}"${can ? "" : " disabled"}><i>${n + 1}</i><span>${text}</span></button>
          ${!replace && s.state !== "empty" ? `<button class="delete" data-do="delete" data-slot="${n}" aria-label="Delete game ${n + 1}">Delete</button>` : ""}</li>`;
      }).join("")}</ol><nav>${btn("back", "Back")}</nav>`;
    }
    this.el.innerHTML = (this.mode === "title"
      ? `<header><span>${sigilSvg("wolf")}</span><h1>Thirteen Houses<em>The Culling</em></h1></header>` : "") + `<div class="page ${page}">${body}</div>`;
    this.buttons()[focus]?.focus({ preventScroll: true });
  }

  buttons() {
    return [...this.el.querySelectorAll("button:not(:disabled)")];
  }

  confirm(title, note, yes, then) {
    this.ask = { title, note, yes, then, from: this.page };
    this.show("confirm");
  }

  press(what, slot) {
    const A = this.actions;
    if (what === "new") {
      const free = this.saves.free();
      if (free >= 0) A.start(free);
      else this.show("replace");
    } else if (what === "slots") this.show("load");
    else if (what === "load") {
      if (this.mode === "pause") this.confirm("Load this game?", "Anything since your last save will be lost.", "Load it", () => A.load(slot));
      else A.load(slot);
    } else if (what === "replace") this.confirm(`Replace game ${slot + 1}?`, "The game saved there will be gone for good.", "Replace it", () => A.start(slot));
    else if (what === "delete") this.confirm(`Delete game ${slot + 1}?`, "It will be gone for good.", "Delete it", () => {
      A.removed?.(slot);
      this.saves.remove(slot);
      this.show(this.saves.list().some((s) => s.state !== "empty") ? "load" : "main");
    });
    else if (what === "yes") this.ask.then();
    else if (what === "back") this.back();
    else A[what]();
  }

  back() {
    if (this.page === "confirm") this.show(this.ask.from);
    else if (this.page !== "main") this.show("main");
    else if (this.mode === "pause") this.actions.resume();
  }

  key(e) {
    if (e.code === "Escape") return void (e.repeat || this.back());
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.code];
    const all = this.buttons(), at = all.indexOf(document.activeElement);
    if (step) {
      e.preventDefault();
      all[at < 0 ? 0 : (at + step + all.length) % all.length]?.focus({ preventScroll: true });
    } else if (at < 0 && (e.code === "Enter" || e.code === "Space")) {
      e.preventDefault();
      all[0]?.focus({ preventScroll: true });
    } else if (e.repeat) e.preventDefault(); // holding Enter mustn't run through page after page
  }
}
