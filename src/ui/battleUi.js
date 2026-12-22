// The interface of a fight, in HTML over the scene: turn order along the top, a shield and life bar under each
// beast, the commands beside Kael, short messages, and the closing panel. It only shows the fight's state;
// clicks are passed back as choices. Positions come in the fight's units and are scaled to the page.

const el = (cls, html = "", tag = "div") => {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  return e;
};
const face = (kind) => `<img src="models/portraits/${kind}.webp" alt="">`;
const SHIELD = `<svg viewBox="0 0 24 26"><path d="M12 1Q17 4 22 4Q23 17 12 25Q1 17 2 4Q7 4 12 1Z"/></svg>`;

export class BattleUi {
  /** commands: [{ id, label, hint, cost }]; on: { command(i), hover(i), target(slot), next() } */
  constructor(root, commands, on) {
    this.root = root;
    this.commands = commands;
    this.order = el("order");
    this.message = el("message");
    this.menu = el("commands", commands.map((c, k) => `<button data-k="${k}"><span>${c.label}</span>${c.cost ? `<small>${c.cost} stamina</small>` : ""}</button>`).join(""));
    this.hint = el("hint");
    this.result = el("result");
    this.plates = el("plates");
    this.black = el("black");
    root.append(this.plates, this.order, this.message, this.menu, this.hint, this.result, this.black);
    this.shown = {};
    this.menu.addEventListener("pointermove", (e) => { const b = e.target.closest("button"); if (b) on.hover(+b.dataset.k); });
    this.menu.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { b.blur(); on.command(+b.dataset.k); } });
    this.plates.addEventListener("click", (e) => { const p = e.target.closest(".plate"); if (p) on.target(+p.dataset.slot); });
    this.result.addEventListener("click", () => on.next());
  }

  put(id, value, apply) {
    if (this.shown[id] === value) return;
    this.shown[id] = value;
    apply(value);
  }

  open(enemies) {
    this.shown = {};
    this.plates.replaceChildren(...enemies.map((e) => {
      const p = el("plate", `<div class="name">${e.name}<small>Level ${e.level}</small><i></i></div><div class="line"><span class="guard">${SHIELD}<b></b></span><span class="broken">Broken</span><div class="bar health"><i></i><b></b></div></div>`);
      p.dataset.slot = e.slot;
      p.hidden = true;
      return p;
    }));
    this.result.className = "result";
    this.root.classList.add("on");
  }

  close() {
    this.root.classList.remove("on");
    this.black.style.opacity = 0;
  }

  /** b: the fight; k: page pixels per fight unit. */
  update(b, k) {
    const { player: p, phase } = b;
    this.put("show", b.show, (v) => this.root.classList.toggle("show", v));
    this.put("fade", b.endFade.toFixed(2), (v) => (this.black.style.opacity = v));
    if (!b.show) return;

    const order = b.order.map((a) => (a.kael ? "kael" : a.kind) + (a === b.current ? "*" : "") + (!a.kael && a.dead ? "-" : "")).join();
    this.put("order", order, () => {
      this.order.innerHTML = b.order.map((a) => `<span class="${a.kael ? "kael" : ""}${a === b.current ? " now" : ""}${!a.kael && a.dead ? " dead" : ""}">${face(a.kael ? "kael" : a.kind)}</span>`).join("");
    });
    this.put("msg", b.msg?.s ?? "", (v) => { if (v) this.message.textContent = v; this.message.classList.toggle("on", !!v); });

    const picking = phase === "menu" || phase === "target";
    this.put("menu", picking, (v) => { this.menu.classList.toggle("on", v); this.hint.classList.toggle("on", v); });
    if (picking) {
      // on the side away from the beasts
      const x = Math.min(window.innerWidth - this.menu.offsetWidth - 8, b.kaelX() * k + 15 * k), y = Math.min(window.innerHeight - this.menu.offsetHeight - 70, b.groundY() * k - this.menu.offsetHeight * 0.8);
      this.menu.style.translate = `${Math.round(x)}px ${Math.round(Math.max(90, y))}px`;
      this.put("sel", b.menu + phase + (p.stamina | 0), () => {
        [...this.menu.children].forEach((m, i) => {
          m.classList.toggle("sel", i === b.menu);
          m.classList.toggle("poor", !!this.commands[i].cost && p.stamina < this.commands[i].cost);
        });
        this.menu.classList.toggle("held", phase === "target");
        this.hint.innerHTML = phase === "target" ? "Choose a target <kbd>Esc</kbd> to go back" : this.commands[b.menu].hint;
      });
    }

    b.enemies.forEach((e, i) => {
      const plate = this.plates.children[i], id = "e" + i;
      this.put(id + "gone", e.dead || e.alpha <= 0, (v) => (plate.hidden = v));
      if (e.dead) return;
      const s = b.epos(e);
      this.put(id + "at", `${Math.round(s.x * k)}px ${Math.round((s.y + 5) * k)}px`, (v) => (plate.style.translate = v));
      this.put(id + "h", Math.round((s.h + 12) * k), (v) => plate.style.setProperty("--lift", v + "px"));
      this.put(id + "hp", ((100 * e.hp) / e.maxHp).toFixed(1), (v) => plate.querySelectorAll(".bar i, .bar b").forEach((n) => (n.style.width = v + "%")));
      this.put(id + "guard", e.guard, (v) => (plate.querySelector(".guard b").textContent = v));
      this.put(id + "broken", e.broken > 0, (v) => plate.classList.toggle("down", v));
      this.put(id + "aim", phase === "target" && e.slot === b.target, (v) => plate.classList.toggle("aim", v));
    });

    const over = phase === "wait-key" ? (b.spoils ? "win" : "loss") : phase === "victory" ? "win" : "";
    this.put("over", over + (phase === "wait-key" ? "!" : ""), () => {
      this.result.className = "result " + over + (over ? " on" : "");
      if (!over) return;
      const go = phase === "wait-key" ? `<button>Continue <kbd>Space</kbd></button>` : `<button style="visibility:hidden">Continue</button>`;
      this.result.innerHTML = over === "win"
        ? `<h2>Victory</h2><p>${b.spoils.xp} experience</p>${b.spoils.levels.map((lv) => `<p class="lv">Kael reaches level ${lv}</p>`).join("")}${go}`
        : `<h2>Defeated</h2><p>Kael wakes at Castra Martis</p>${go}`;
    });
  }
}
