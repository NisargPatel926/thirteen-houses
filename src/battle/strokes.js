// The effects of a fight, drawn smooth on a canvas over the scene: blade arcs, claw marks, sparks, a shield
// flash, numbers, smoke, and the sweep that covers the cut into the fight. Sizes are in the fight's own units
// (the screen is about 240 tall). Each effect: { dur, draw(ctx, t 0..1, opts, rnd) } around its own origin.

const TAU = Math.PI * 2;
const out = (t) => 1 - (1 - t) ** 3;
const FONT = '"Nunito Variable", system-ui, sans-serif';

/** A crescent: from angle a0 to a1 at radius r, thickest in the middle. */
function crescent(g, r, a0, a1, w) {
  g.beginPath();
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  for (let i = n; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / n, k = Math.sin((Math.PI * i) / n) ** 0.7;
    g.lineTo(Math.cos(a) * (r - w * k), Math.sin(a) * (r - w * k));
  }
  g.closePath();
}

function slash(r, w, a0, a1, hue) {
  return (g, t) => {
    const lead = out(Math.min(1, t * 2.2)), tail = out(Math.max(0, t * 1.7 - 0.7));
    const b0 = a0 + (a1 - a0) * tail, b1 = a0 + (a1 - a0) * lead;
    if (Math.abs(b1 - b0) < 0.01) return;
    g.globalAlpha = 1 - t * t;
    g.shadowColor = hue; g.shadowBlur = 40;
    g.fillStyle = hue;
    crescent(g, r * 1.05, b0, b1, w * 1.7); g.globalAlpha *= 0.5; g.fill();
    g.globalAlpha = 1 - t * t;
    g.fillStyle = "#fff";
    crescent(g, r, b0, b1, w); g.fill();
  };
}

/** Rays and embers thrown out from a blow. */
function burst(n, reach, hue) {
  return (g, t, o, rnd) => {
    const e = out(t);
    g.lineCap = "round";
    const flash = Math.max(0, 1 - t * 3);
    if (flash) {
      const r = g.createRadialGradient(0, 0, 0, 0, 0, reach * 0.8);
      r.addColorStop(0, "rgba(255,255,255,.95)"); r.addColorStop(0.35, hue); r.addColorStop(1, "rgba(255,160,60,0)");
      g.globalAlpha = flash; g.fillStyle = r;
      g.fillRect(-reach, -reach, reach * 2, reach * 2);
    }
    g.globalAlpha = 1 - t;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + rnd() * 0.5, d = reach * (0.5 + rnd() * 0.7), L = d * 0.42 * (1 - t);
      const x = Math.cos(a), y = Math.sin(a), r0 = d * e, drop = t * t * 9 * rnd();
      g.strokeStyle = k % 3 ? hue : "#fff";
      g.lineWidth = 0.7 + 1.1 * rnd() * (1 - t);
      g.beginPath(); g.moveTo(x * r0, y * r0 + drop); g.lineTo(x * (r0 + L), y * (r0 + L) + drop); g.stroke();
    }
  };
}

/** A number or word that pops up, hangs and fades. */
function word(size, fill, glow, rise = 12) {
  return (g, t, o) => {
    const pop = t < 0.16 ? 0.5 + 0.75 * (t / 0.16) : t < 0.28 ? 1.25 - 0.25 * ((t - 0.16) / 0.12) : 1;
    g.globalAlpha = Math.min(1, (1 - t) * 3.4);
    g.translate(0, -rise * out(Math.min(1, t * 1.6)));
    g.scale(pop, pop);
    g.textAlign = "center";
    g.lineJoin = "round";
    const line = (s, y, px) => {
      g.font = `900 ${px}px ${FONT}`;
      g.shadowColor = glow; g.shadowBlur = 18;
      g.lineWidth = px * 0.2; g.strokeStyle = "rgba(40,18,14,.75)"; g.strokeText(s, 0, y);
      g.shadowBlur = 0;
      g.fillStyle = fill; g.fillText(s, 0, y);
    };
    if (o.label) line(o.label, -size * 0.92, size * 0.5);
    line(o.text, 0, size);
  };
}

export const STROKES = {
  slash: { dur: 0.36, draw: slash(23, 7, 1.0, -2.5, "#ffdfae") },
  heavy: {
    dur: 0.55,
    draw(g, t) {
      g.save(); slash(36, 13, -2.7, 1.15, "#ff9a4a")(g, Math.min(1, t * 1.15)); g.restore();
      // the ground cracks a ring of dust
      const e = out(t);
      g.globalAlpha = 0.55 * (1 - t);
      g.strokeStyle = "#ffe2b8"; g.lineWidth = 3 * (1 - t) + 0.3;
      g.beginPath(); g.ellipse(0, 18, 34 * e, 11 * e, 0, 0, TAU); g.stroke();
    },
  },
  claw: {
    dur: 0.42,
    draw(g, t) {
      for (let k = -1; k <= 1; k++) {
        const s = Math.max(0, Math.min(1, t * 3.2 - (k + 1) * 0.16)), e = out(s), f = Math.max(0, t * 1.8 - 0.8);
        g.save();
        g.translate(k * 7.5, k * 1.5);
        g.rotate(0.42);
        g.globalAlpha = 1 - f;
        g.shadowColor = "#ff5030"; g.shadowBlur = 26;
        g.fillStyle = "#fff4ea";
        const y1 = -17 + 34 * e;
        g.beginPath(); g.moveTo(0, -17); g.quadraticCurveTo(4.4, (y1 - 17) / 2, 0, y1); g.quadraticCurveTo(-0.8, (y1 - 17) / 2, 0, -17); g.fill();
        g.restore();
      }
    },
  },
  spark: { dur: 0.4, draw: burst(13, 17, "#ffc060") },
  blunt: { dur: 0.55, draw: burst(22, 29, "#ffa040") },
  block: {
    dur: 0.6,
    draw(g, t) {
      const e = out(Math.min(1, t * 2.5));
      g.globalAlpha = (1 - t) * 0.95;
      g.scale(0.8 + 0.25 * e, 0.8 + 0.25 * e);
      g.beginPath();
      g.moveTo(0, -17); g.quadraticCurveTo(8, -13, 14, -13); g.quadraticCurveTo(15, 7, 0, 18); g.quadraticCurveTo(-15, 7, -14, -13); g.quadraticCurveTo(-8, -13, 0, -17); g.closePath();
      const f = g.createLinearGradient(0, -17, 0, 18);
      f.addColorStop(0, "rgba(200,235,255,.75)"); f.addColorStop(1, "rgba(80,150,230,.18)");
      g.shadowColor = "#7ac8ff"; g.shadowBlur = 40;
      g.fillStyle = f; g.fill();
      g.strokeStyle = "#eaf7ff"; g.lineWidth = 1.5; g.stroke();
    },
  },
  number: { dur: 1.0, draw: word(17, "#ffffff", "rgba(0,0,0,.5)") },
  hurt: { dur: 1.0, draw: word(17, "#ff8a70", "rgba(0,0,0,.5)") },
  crit: { dur: 1.2, draw: word(23, "#ffd45e", "rgba(255,120,30,.9)") },
  break: { dur: 1.3, draw: word(17, "#d8f1ff", "rgba(60,140,255,1)") },
  level: {
    dur: 2.2,
    draw(g, t, o, rnd) {
      const a = Math.min(1, t * 6, (1 - t) * 3);
      // a shaft of light, soft on every side
      g.globalAlpha = a;
      g.save();
      g.scale(0.24, 1);
      const f = g.createRadialGradient(0, -34, 0, 0, -34, 60);
      f.addColorStop(0, "rgba(255,224,140,.75)"); f.addColorStop(0.5, "rgba(255,210,110,.32)"); f.addColorStop(1, "rgba(255,200,90,0)");
      g.fillStyle = f; g.fillRect(-60, -94, 120, 120);
      g.restore();
      for (let k = 0; k < 22; k++) {
        const x = (rnd() - 0.5) * 30, y = -((t * (50 + rnd() * 70) + rnd() * 40) % 80);
        g.globalAlpha = a * (1 + y / 80); g.fillStyle = "#fff0c0";
        g.beginPath(); g.arc(x, y, 0.5 + rnd() * 0.9, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
      g.translate(0, -58);
      word(15, "#ffe08a", "rgba(255,150,40,.9)", 10)(g, t, o);
    },
  },
  poof: {
    dur: 0.8,
    draw(g, t, o, rnd) {
      const e = out(t);
      for (let k = 0; k < 15; k++) {
        const a = rnd() * TAU, d = (6 + rnd() * 25) * e, r = (4 + rnd() * 7) * (0.5 + e * 0.8);
        const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.5 - e * 13 * rnd();
        const f = g.createRadialGradient(x, y, 0, x, y, r);
        f.addColorStop(0, "rgba(236,222,200,.75)"); f.addColorStop(1, "rgba(200,180,155,0)");
        g.globalAlpha = (1 - t) ** 1.4; g.fillStyle = f;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    },
  },
  alert: {
    dur: 0.85,
    draw(g, t) {
      const pop = t < 0.18 ? out(t / 0.18) * 1.2 : t < 0.3 ? 1.2 - ((t - 0.18) / 0.12) * 0.2 : 1;
      g.globalAlpha = Math.min(1, (1 - t) * 6);
      g.scale(pop, pop);
      g.shadowColor = "rgba(0,0,0,.4)"; g.shadowBlur = 12;
      g.fillStyle = "#fff";
      g.beginPath(); g.roundRect(-8, -24, 16, 19, 6); g.moveTo(-3, -6); g.lineTo(3, -6); g.lineTo(0, 0); g.fill();
      g.shadowBlur = 0;
      g.fillStyle = "#c8323a";
      g.beginPath(); g.roundRect(-1.5, -21, 3, 8.6, 1.5); g.fill();
      g.beginPath(); g.arc(0, -9.2, 1.7, 0, TAU); g.fill();
    },
  },
};

/** The sweep into a fight: dark blades cross the screen, cover it all at WIPE.cover seconds, then draw away. */
export const WIPE = { dur: 1.7, cover: 0.86 };
function drawWipe(g, t, W, H) {
  const n = 7, slant = W * 0.18, h = H / n;
  for (let k = 0; k < n; k++) {
    const lag = (k % 2 ? n - k : k) * 0.035;
    const a = out(Math.max(0, Math.min(1, (t - lag) / 0.52))), b = Math.max(0, Math.min(1, (t - 0.95 - lag) / 0.5)) ** 2;
    const span = W + slant * 2, x0 = -slant + span * b, x1 = -slant + span * a;
    if (x1 <= x0) continue;
    const y = k * h - 0.5, y1 = y + h + 1;
    g.fillStyle = k % 2 ? "#1b1013" : "#221418";
    g.beginPath(); g.moveTo(x0 - slant, y1); g.lineTo(x0, y); g.lineTo(x1 + slant * 0.4, y); g.lineTo(x1, y1); g.fill();
    const edge = a < 1 ? x1 : b > 0 ? x0 - slant * 0.6 : null;
    if (edge !== null) {
      g.strokeStyle = "rgba(255,190,120,.9)"; g.lineWidth = 1.1;
      g.beginPath(); g.moveTo(edge, y1); g.lineTo(edge + slant * 0.4, y); g.stroke();
    }
  }
}

function seeded(s) {
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296;
}

export class Strokes {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext("2d");
    this.list = [];
    this.sweep = -1;
    this.drawn = false;
  }

  add(kind, x, y, opts = {}, always = false) {
    this.list.push({ s: STROKES[kind], x, y, o: opts, t: 0, seed: (Math.random() * 1e9) | 1, always });
  }

  wipe() {
    this.sweep = 0;
  }

  clear() {
    this.list = [];
  }

  update(dt) {
    for (const f of this.list) f.t += dt;
    this.list = this.list.filter((f) => f.t < f.s.dur);
    if (this.sweep >= 0 && (this.sweep += dt) > WIPE.dur) this.sweep = -1;
  }

  /** W, H: the fight's own size; `scene`: whether the fight is on screen yet. */
  draw(W, H, scene) {
    const c = this.canvas, g = this.g;
    const busy = this.list.length || this.sweep >= 0;
    if (!busy && !this.drawn) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    this.drawn = busy;
    const k = w / W;
    for (const f of this.list) {
      if (!scene && !f.always) continue;
      g.save();
      g.setTransform(k, 0, 0, k, f.x * k, f.y * k);
      f.s.draw(g, f.t / f.s.dur, f.o, seeded(f.seed));
      g.restore();
    }
    if (this.sweep >= 0) {
      g.setTransform(k, 0, 0, k, 0, 0);
      drawWipe(g, this.sweep, W, H);
    }
  }
}
