// Thirteen Houses: synthesized audio.
//
// Everything here is generated at runtime with the Web Audio API: no audio
// files and no dependencies. One AudioContext is created lazily in unlock()
// (browsers block audio until a user gesture). Before that every public
// method is a silent no-op, and no public method ever throws.
//
// Signal flow
//   music voices -> per-scene channel strips -> scene dry/wet buses (cross-fade)
//                                     dry -> musicGain     wet -> hall reverb -> musicGain
//   sfx one-shots -> panner -> sfxGain (+ send -> room reverb -> sfxGain)
//   ambience beds/events -> per-scene bus -> ambGain
//   musicGain + sfxGain + ambGain -> master -> glue compressor -> limiter -> mute -> out
//
// Music is sequenced bar by bar into a small event queue; a look-ahead
// scheduler (driven by update() and a 100 ms backup timer) starts every note
// about 0.2 s ahead on ctx.currentTime. Finished nodes are disconnected by a
// sweep in the same pump.

const LOOKAHEAD = 0.2;
const MAX_MUSIC_VOICES = 64;
const MAX_SFX_VOICES = 48;
const OUT_LEVEL = 0.9;
const MUTE_KEY = "thirteen-houses.muted";

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------------------------------------------------------------------------
// Notation: notes "F#5", melodies "F#5-3 G5-1 r-2" (durations in eighths),
// chords "Bm", "D/F#", "A7", "Bsus4"; a bar "G A" splits the bar evenly.

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const acc = (c) => (c === "#" ? 1 : c === "b" ? -1 : 0);
const pcOf = (name) => (PC[name[0]] + acc(name[1]) + 12) % 12;
function nm(s) {
  const m = /^([A-G])([#b]?)(\d)$/.exec(s);
  if (!m) throw new Error("bad note " + s);
  return PC[m[1]] + acc(m[2]) + (+m[3] + 1) * 12;
}
function parseMel(str) {
  const out = [];
  let at = 0;
  if (!str) return out;
  for (const tok of str.trim().split(/\s+/)) {
    const i = tok.lastIndexOf("-");
    const n = tok.slice(0, i);
    const d = parseFloat(tok.slice(i + 1));
    if (n !== "r") out.push({ at: at / 2, d: d / 2, m: nm(n) }); // beats
    at += d;
  }
  return out;
}
const QUAL = {
  "": [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11], sus4: [0, 5, 7], sus2: [0, 2, 7], dim: [0, 3, 6], add9: [0, 4, 7, 14],
};
function parseChord(s) {
  const [main, bass] = s.split("/");
  const n = main[1] === "#" || main[1] === "b" ? 2 : 1;
  const root = pcOf(main.slice(0, n));
  return { root, iv: QUAL[main.slice(n)] || QUAL[""], bass: bass ? pcOf(bass) : root };
}
// close voicing at or above `lo`
function voice(ch, lo, n) {
  const out = ch.iv.map((iv) => {
    const p = (ch.root + iv) % 12;
    return lo + ((((p - lo) % 12) + 12) % 12);
  });
  out.sort((a, b) => a - b);
  return n ? out.slice(0, n) : out;
}
const bassOf = (ch, lo) => lo + ((((ch.bass - lo) % 12) + 12) % 12);

function compileBars(list, beats) {
  return list.map((b) => {
    const names = (b.c || "").trim().split(/\s+/).filter(Boolean);
    const len = beats / names.length;
    return {
      chords: names.map((c, k) => ({ at: k * len, len, ch: parseChord(c) })),
      mel: parseMel(b.m),
      raw: b,
    };
  });
}

// ---------------------------------------------------------------------------
// Envelopes

function envAD(p, t, a, peak, tau) {
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(peak, t + a);
  p.setTargetAtTime(0, t + a, tau);
  return t + a + tau * 7;
}
function envASR(p, t, a, peak, hold, r) {
  const h = Math.max(t + a, hold);
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(peak, t + a);
  p.setValueAtTime(peak, h);
  p.linearRampToValueAtTime(0, h + r);
  return h + r;
}

// ---------------------------------------------------------------------------
// Instruments. Each builds its nodes through S's helpers (which record them
// for cleanup), schedules itself at time t and returns its end time.

function vibrato(S, o, t, f, rate, depth, delay) {
  const l = S._o("sine", rate, t, 0, null);
  const lg = S._gn(o.frequency, 0);
  l.connect(lg);
  lg.gain.setValueAtTime(0, t);
  lg.gain.linearRampToValueAtTime(0, t + delay);
  lg.gain.linearRampToValueAtTime(f * depth, t + delay + 0.3);
  return l;
}

const INST = {
  // warm string section
  pad(S, out, t, f, d, v) {
    const g = S._gn(out);
    const lp = S._f("lowpass", Math.min(2600, 600 + f * 2.5), 0.5, g, t);
    const o1 = S._o("sawtooth", f, t, 0, lp);
    const o2 = S._o("sawtooth", f, t, 0, lp);
    o1.detune.setValueAtTime(-9, t);
    o2.detune.setValueAtTime(8, t);
    const end = envASR(g.gain, t, clamp(d * 0.35, 0.08, 0.5), v * 0.3, t + d, 0.6);
    o1.stop(end + 0.02);
    o2.stop(end + 0.02);
    return end;
  },
  // short bowed strokes for ostinati
  stac(S, out, t, f, d, v) {
    const g = S._gn(out);
    const lp = S._f("lowpass", Math.min(3200, 900 + f * 4), 0.7, g, t);
    const o1 = S._o("sawtooth", f, t, 0, lp);
    const o2 = S._o("sawtooth", f, t, 0, lp);
    o2.detune.setValueAtTime(10, t);
    const tau = Math.max(0.035, d * 0.28);
    const end = envAD(g.gain, t, 0.008, v * 0.3, tau);
    o1.stop(end);
    o2.stop(end);
    return end;
  },
  pizz(S, out, t, f, d, v) {
    const g = S._gn(out);
    const lp = S._f("lowpass", 2600, 1.5, g, t);
    lp.frequency.setTargetAtTime(Math.max(250, f * 2), t, 0.05);
    const o = S._o("sawtooth", f, t, 0, lp);
    const end = envAD(g.gain, t, 0.003, v * 0.45, 0.13);
    o.stop(end);
    return end;
  },
  bass(S, out, t, f, d, v) {
    const g = S._gn(out);
    const lp = S._f("lowpass", 650, 0.6, g, t);
    const o1 = S._o("triangle", f, t, 0, lp);
    const o2 = S._o("sine", f, t, 0, lp);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v * 0.55, t + 0.02);
    g.gain.setTargetAtTime(v * 0.32, t + 0.02, 0.3);
    g.gain.setTargetAtTime(0, t + d, 0.08);
    const end = t + d + 0.6;
    o1.stop(end);
    o2.stop(end);
    return end;
  },
  harp(S, out, t, f, d, v) {
    const g = S._gn(out);
    const lp = S._f("lowpass", Math.min(9000, f * 10), 0.5, g, t);
    lp.frequency.setTargetAtTime(Math.max(400, f * 2.5), t, 0.12);
    const o1 = S._o("triangle", f, t, 0, lp);
    const h = S._gn(lp, 0.22);
    const o2 = S._o("sine", f * 2, t, 0, h);
    const tau = clamp(0.62 - f / 3500, 0.18, 0.55);
    const end = envAD(g.gain, t, 0.003, v * 0.5, tau) - tau * 2;
    o1.stop(end);
    o2.stop(end);
    return end;
  },
  lute(S, out, t, f, d, v) {
    const g = S._gn(out);
    const lp = S._f("lowpass", 3800, 2.5, g, t);
    lp.frequency.setTargetAtTime(Math.max(500, f * 2), t, 0.07);
    const o1 = S._o("sawtooth", f, t, 0, lp);
    const o2 = S._o("square", f * 1.002, t, 0, lp);
    const end = envAD(g.gain, t, 0.002, v * 0.26, 0.2) - 0.4;
    o1.stop(end);
    o2.stop(end);
    return end;
  },
  flute(S, out, t, f, d, v) {
    const g = S._gn(out);
    const o = S._o(S.waves.flute, f, t, 0, g);
    const l = vibrato(S, o, t, f, 5.2, 0.006, 0.18);
    // breath
    const ng = S._gn(g);
    const bp = S._f("bandpass", Math.min(8000, f * 2), 0.9, ng, t);
    const end = envASR(g.gain, t, 0.07, v * 0.42, t + d, 0.14);
    ng.gain.setValueAtTime(0, t);
    ng.gain.linearRampToValueAtTime(0.35, t + 0.04);
    ng.gain.linearRampToValueAtTime(0.1, t + 0.18);
    S._n(t, end, bp);
    o.stop(end);
    l.stop(end);
    return end;
  },
  oboe(S, out, t, f, d, v) {
    const g = S._gn(out);
    const lp = S._f("lowpass", 3400, 0.7, g, t);
    const o = S._o(S.waves.reed, f, t, 0, lp);
    const l = vibrato(S, o, t, f, 5.6, 0.005, 0.15);
    const end = envASR(g.gain, t, 0.045, v * 0.3, t + d, 0.11);
    o.stop(end);
    l.stop(end);
    return end;
  },
  horn(S, out, t, f, d, v) {
    const g = S._gn(out);
    const lp = S._f("lowpass", f * 1.5, 0.8, g, t);
    lp.frequency.linearRampToValueAtTime(Math.min(7000, f * (3 + 4 * v)), t + 0.06);
    lp.frequency.setTargetAtTime(Math.min(5000, f * 3), t + 0.06, 0.25);
    const o = S._o(S.waves.brass, f, t, 0, lp);
    o.detune.setValueAtTime(-35, t);
    o.detune.linearRampToValueAtTime(0, t + 0.06);
    const end = envASR(g.gain, t, 0.035, v * 0.34, t + d, 0.15);
    o.stop(end);
    return end;
  },
  // celesta / glockenspiel; d sets the ring time
  bell(S, out, t, f, d, v) {
    const tau = clamp(d, 0.12, 0.55);
    let end = 0;
    for (const [r, a, k] of [[1, 0.4, 1], [2.756, 0.12, 0.45], [5.404, 0.05, 0.2]]) {
      if (f * r > 16000) continue;
      const g = S._gn(out);
      const o = S._o("sine", f * r, t, 0, g);
      const e = envAD(g.gain, t, 0.002, v * a, tau * k) - tau * k * 1.5;
      o.stop(e);
      end = Math.max(end, e);
    }
    return end;
  },
  choir(S, out, t, f, d, v) {
    const g = S._gn(out);
    const b1 = S._f("bandpass", 720, 4, g, t);
    const b2 = S._f("bandpass", 1180, 5, g, t);
    const b0 = S._f("lowpass", 520, 0.7, g, t);
    const o = S._o("sawtooth", f, t, 0, b1);
    o.connect(b2);
    o.connect(b0);
    const l = vibrato(S, o, t, f, 4.6, 0.004, 0.3);
    const end = envASR(g.gain, t, clamp(d * 0.4, 0.15, 0.7), v * 0.6, t + d, 0.8);
    o.stop(end);
    l.stop(end);
    return end;
  },
  // ---- percussion (f is used as pitch where it matters)
  timp(S, out, t, f, d, v) {
    const g = S._gn(out);
    const o = S._o("sine", f * 1.25, t, 0, g);
    o.frequency.setTargetAtTime(f, t, 0.025);
    const g2 = S._gn(out);
    const o2 = S._o("sine", f * 1.5, t, 0, g2);
    const end = envAD(g.gain, t, 0.004, v * 0.75, 0.32);
    envAD(g2.gain, t, 0.004, v * 0.22, 0.18);
    S._nb(out, t, { type: "lowpass", f: 600, q: 0.5, a: 0.002, peak: v * 0.35, tau: 0.03 });
    o.stop(end);
    o2.stop(end);
    return end;
  },
  boom(S, out, t, f, d, v) {
    const g = S._gn(out);
    const o = S._o("sine", 80, t, 0, g);
    o.frequency.setTargetAtTime(42, t, 0.07);
    const end = envAD(g.gain, t, 0.005, v * 0.9, 0.26);
    S._nb(out, t, { type: "lowpass", f: 180, q: 0.5, a: 0.002, peak: v * 0.5, tau: 0.06 });
    o.stop(end);
    return end;
  },
  snare(S, out, t, f, d, v) {
    S._tone(out, t, { type: "triangle", f: 210, f2: 160, sweep: 0.04, peak: v * 0.25, tau: 0.035 });
    return S._nb(out, t, { type: "bandpass", f: 2400, q: 0.6, a: 0.001, peak: v * 0.45, tau: 0.055 });
  },
  hat(S, out, t, f, d, v) {
    return S._nb(out, t, { type: "highpass", f: 7000, q: 0.5, a: 0.001, peak: v * 0.2, tau: 0.022 });
  },
  shaker(S, out, t, f, d, v) {
    return S._nb(out, t, { type: "bandpass", f: 6200, q: 1, a: 0.018, peak: v * 0.14, tau: 0.03 });
  },
  doum(S, out, t, f, d, v) {
    S._nb(out, t, { type: "lowpass", f: 400, q: 0.5, a: 0.002, peak: v * 0.2, tau: 0.03 });
    return S._tone(out, t, { f: 125, f2: 82, sweep: 0.06, a: 0.003, peak: v * 0.65, tau: 0.16 });
  },
  tek(S, out, t, f, d, v) {
    S._tone(out, t, { f: 540, peak: v * 0.14, tau: 0.03 });
    return S._nb(out, t, { type: "bandpass", f: 3500, q: 1.5, a: 0.001, peak: v * 0.4, tau: 0.025 });
  },
  cym(S, out, t, f, d, v) {
    const g = S._gn(out);
    const hp = S._f("highpass", 4500, 0.5, g, t);
    const end = envAD(g.gain, t, 0.002, v * 0.28, 0.55);
    S._n(t, end, hp);
    return end;
  },
};
const PERC = new Set(["timp", "boom", "snare", "hat", "shaker", "doum", "tek", "cym"]);

// channel strips: gain, pan, reverb send
const CH = {
  pad: { g: 0.5, p: 0, v: 0.45 }, stac: { g: 0.5, p: -0.15, v: 0.25 }, pizz: { g: 0.55, p: 0.2, v: 0.3 },
  bass: { g: 0.7, p: 0, v: 0.1 }, harp: { g: 0.55, p: -0.3, v: 0.45 }, lute: { g: 0.55, p: -0.3, v: 0.3 },
  flute: { g: 0.5, p: 0.15, v: 0.4 }, oboe: { g: 0.55, p: 0.18, v: 0.35 }, horn: { g: 0.55, p: -0.1, v: 0.4 },
  bell: { g: 0.4, p: 0.3, v: 0.5 }, choir: { g: 0.5, p: 0, v: 0.55 },
  timp: { g: 0.6, p: 0, v: 0.3 }, boom: { g: 0.6, p: 0, v: 0.25 }, snare: { g: 0.35, p: 0.12, v: 0.2 },
  hat: { g: 0.25, p: 0.3, v: 0.1 }, shaker: { g: 0.35, p: -0.3, v: 0.1 }, doum: { g: 0.6, p: 0, v: 0.15 },
  tek: { g: 0.4, p: 0.25, v: 0.15 }, cym: { g: 0.35, p: 0.1, v: 0.4 },
};

// ---------------------------------------------------------------------------
// Arrangements. A = { chords, mel, i (bar in loop), pass, intro, introIdx, n() }

const H = {
  pad(A, lo, n, vel, inst = "pad") {
    for (const c of A.chords) for (const m of voice(c.ch, lo, n)) A.n(inst, c.at, c.len, m, vel);
  },
  lead(A, inst, vel, shift = 0) {
    for (const e of A.mel) A.n(inst, e.at, e.d * 0.95, e.m + shift, vel);
  },
};

function arrField(A) {
  const odd = A.pass % 2 === 1;
  const secA = A.i < 8;
  H.pad(A, 55, 3, 0.45);
  for (const c of A.chords) {
    const b = bassOf(c.ch, 38);
    A.n("bass", c.at, Math.min(c.len, 2) * 0.95, b, 0.75);
    if (c.len >= 4) A.n("bass", c.at + 2, 1.9, b + 7 <= 50 ? b + 7 : b - 5, 0.55);
    const tn = voice(c.ch, 50, 3);
    const ar = [tn[0], tn[1], tn[2], tn[0] + 12, tn[1] + 12, tn[0] + 12, tn[2], tn[1]];
    if (odd && secA) {
      for (let s = 0; s < c.len; s++) A.n("harp", c.at + s, 1, ar[(s * 2 + 2) % 8], s === 0 ? 0.6 : 0.45);
    } else {
      for (let s = 0; s < c.len * 2; s++) A.n("harp", c.at + s * 0.5, 0.5, ar[s % 8], s % 4 === 0 ? 0.62 : 0.4);
    }
  }
  if (A.intro) return;
  H.lead(A, secA !== odd ? "flute" : "oboe", 0.7);
  if (odd && !secA) for (const e of A.mel) if (e.d >= 1) A.n("bell", e.at, 0.4, e.m + 12, 0.16);
}

function arrCold(A) {
  H.pad(A, 57, 3, 0.5, "choir");
  for (const c of A.chords) {
    const b = bassOf(c.ch, 40);
    A.n("pad", c.at, c.len, b, 0.4);
    const tn = voice(c.ch, 57, 3);
    A.n("harp", c.at, 1, b + 12, 0.55);
    A.n("harp", c.at + 1, 1, tn[1], 0.36);
    A.n("harp", c.at + 1, 1, tn[2], 0.3);
    A.n("harp", c.at + 2, 1, tn[0] + 12, 0.34);
  }
  if (A.intro) return;
  H.lead(A, A.pass % 2 ? "oboe" : "flute", 0.65);
  if (A.i % 4 === 0 && A.mel[0]) A.n("bell", 0, 0.5, A.mel[0].m + 12, 0.18);
}

function arrSnow(A) {
  H.pad(A, 62, 3, 0.32);
  for (const c of A.chords) {
    A.n("bass", c.at, c.len * 0.95, bassOf(c.ch, 40), 0.45);
    const tn = voice(c.ch, 64, 3);
    const ar = [tn[0], tn[1], tn[2], tn[0] + 12, tn[1] + 12, tn[2] + 12, tn[0] + 24, tn[2] + 12];
    for (let s = 0; s < c.len * 2; s++) A.n("harp", c.at + s * 0.5, 0.5, ar[s % 8], s % 4 === 0 ? 0.45 : 0.3);
  }
  if (A.intro) return;
  if (A.pass % 2 === 0) H.lead(A, "bell", 0.5);
  else H.lead(A, "flute", 0.6, -12);
}

function arrAsh(A) {
  H.pad(A, 50, 3, 0.42, "choir");
  const pat = [0, 0, 12, 0, 0, 12, 0, 7];
  for (const c of A.chords) {
    const b = bassOf(c.ch, 38);
    for (let s = 0; s < c.len * 2; s++) A.n("stac", c.at + s * 0.5, 0.45, b + pat[s % 8], s % 4 === 0 ? 0.85 : 0.5);
  }
  const b0 = bassOf(A.chords[0].ch, 38);
  A.n("timp", 0, 1, b0, 0.85);
  A.n("timp", 2, 1, b0, 0.42);
  if (A.i % 4 === 3) {
    A.n("timp", 3, 0.5, b0, 0.5);
    A.n("timp", 3.5, 0.5, b0, 0.65);
  }
  if (A.i % 2 === 0) A.n("boom", 0, 1, 36, 0.55);
  if (A.intro) return;
  H.lead(A, "horn", 0.65);
  if (A.pass % 2) H.lead(A, "oboe", 0.32, 12);
}

function arrDesert(A) {
  H.pad(A, 55, 3, 0.26);
  A.n("pad", 0, 4.2, 40, 0.32);
  A.n("pad", 0, 4.2, 47, 0.22);
  const ost = [52, 53, 56, 52, 59, 57, 56, 53]; // E3 F3 G#3 E3 B3 A3 G#3 F3
  for (const c of A.chords) {
    const tn = voice(c.ch, 52, 3);
    const arp = [tn[0], tn[1], tn[2], tn[1], tn[0] + 12, tn[2], tn[1], tn[2]];
    const useOst = c.ch.root === 4 || c.ch.root === 5;
    for (let s = 0; s < c.len * 2; s++) {
      const k = Math.round((c.at + s * 0.5) * 2);
      A.n("lute", c.at + s * 0.5, 0.5, useOst ? ost[k % 8] : arp[k % 8], s % 2 === 0 ? 0.5 : 0.36);
    }
  }
  for (const [b, inst, v] of [[0, "doum", 0.8], [1, "tek", 0.5], [1.5, "tek", 0.35], [2, "doum", 0.6], [3, "tek", 0.5], [3.5, "tek", 0.4]]) A.n(inst, b, 0.5, 60, v);
  for (let s = 0; s < 8; s++) A.n("shaker", s * 0.5, 0.5, 60, s % 2 ? 0.45 : 0.3);
  if (A.intro) return;
  H.lead(A, A.pass % 2 ? "flute" : "oboe", 0.7);
}

function arrCastle(A) {
  H.pad(A, 55, 3, 0.38);
  for (const c of A.chords) {
    const b = bassOf(c.ch, 40);
    A.n("pizz", c.at, 1, b, 0.75);
    if (c.len >= 4) A.n("pizz", c.at + 2, 1, b + 7 <= 52 ? b + 7 : b - 5, 0.6);
    const tn = voice(c.ch, 55, 3);
    const lp = [tn[0], tn[1], tn[2], tn[1]];
    for (let k = 0; k < c.len; k++) A.n("lute", c.at + k, 1, lp[k], k === 0 ? 0.6 : 0.42);
    if (c.len >= 4) A.n("lute", c.at + 3.5, 0.5, tn[0] + 12, 0.35);
  }
  for (const [b, v] of [[0, 0.55], [1.5, 0.22], [2, 0.4], [3, 0.22], [3.5, 0.3]]) A.n("snare", b, 0.5, 60, v);
  if (A.intro) return;
  if (A.i < 8) H.lead(A, A.pass % 2 ? "flute" : "oboe", 0.7);
  else H.lead(A, "horn", 0.6);
}

function arrBattle(A) {
  const c0 = A.chords[0].ch;
  const tb = bassOf(c0, 41);
  const pat = [0, 12, 0, 12, 0, 12, 7, 10];
  for (const c of A.chords) {
    const b = bassOf(c.ch, 48);
    for (let s = 0; s < c.len * 2; s++) A.n("stac", c.at + s * 0.5, 0.45, b + pat[s % 8], s % 2 === 0 ? 0.8 : 0.55);
    const lb = bassOf(c.ch, 36);
    A.n("bass", c.at, 1.2, lb, 0.85);
    if (c.len >= 4) {
      A.n("bass", c.at + 1.5, 1, lb, 0.6);
      A.n("bass", c.at + 3, 0.9, lb + 12, 0.55);
    }
  }
  if (A.intro) {
    if (A.introIdx === 0) {
      A.n("boom", 0, 1, 36, 0.9);
      A.n("cym", 0, 2, 60, 0.35);
      A.n("timp", 0, 1, tb, 0.9);
    } else {
      for (let k = 0; k < 16; k++) A.n("timp", k * 0.25, 0.25, tb, 0.22 + k * 0.035);
    }
    return;
  }
  H.pad(A, 60, 3, 0.36);
  A.n("timp", 0, 1, tb, 0.85);
  A.n("timp", 2.5, 1, tb, 0.5);
  if (A.i % 2 === 0) A.n("boom", 0, 1, 36, 0.7);
  A.n("snare", 1, 0.5, 60, 0.7);
  A.n("snare", 3, 0.5, 60, 0.7);
  A.n("snare", 3.75, 0.25, 60, 0.25);
  for (let s = 0; s < 8; s++) A.n("hat", s * 0.5, 0.5, 60, s % 2 ? 0.5 : 0.3);
  if (A.i === 0 || A.i === 8) A.n("cym", 0, 2, 60, 0.42);
  H.lead(A, "horn", 0.8);
  if (A.pass % 2) H.lead(A, "flute", 0.32, 12);
  else if (A.i >= 8) H.lead(A, "oboe", 0.28, 12);
}

function arrVictory(A) {
  H.pad(A, 55, 4, 0.48);
  for (const c of A.chords) A.n("bass", c.at, c.len * 0.95, bassOf(c.ch, 36), 0.8);
  H.lead(A, "horn", 0.85);
  H.lead(A, "horn", 0.45, -12);
  if (A.i === 0) {
    A.n("timp", 0, 1, 48, 0.8);
    A.n("timp", 1.5, 0.5, 43, 0.55);
    A.n("cym", 0, 1, 60, 0.3);
  } else if (A.i === 1) {
    A.n("timp", 0, 1, 41, 0.7);
    A.n("timp", 2, 1, 43, 0.75);
    [67, 71, 74, 79, 83, 86].forEach((m, k) => A.n("harp", 3 + k / 6, 0.2, m, 0.45));
  } else if (A.i === 2) {
    A.n("cym", 0, 3, 60, 0.55);
    A.n("timp", 0, 1, 36, 0.95);
    A.n("boom", 0, 1, 36, 0.5);
    [84, 88, 91, 96].forEach((m, k) => A.n("bell", k * 0.25, 0.5, m, 0.32));
  }
}

function arrDefeat(A) {
  H.pad(A, 52, 3, 0.4);
  for (const c of A.chords) A.n("bass", c.at, c.len * 0.95, bassOf(c.ch, 33), 0.5);
  H.lead(A, "oboe", 0.55);
  if (A.i === 4) {
    A.n("harp", 0, 1, 45, 0.45);
    A.n("harp", 0.5, 1, 57, 0.35);
  }
}

const SONG_DEFS = {
  // "Hearthwind": pastoral valley theme, D major
  field: {
    bpm: 84, beats: 4, arrange: arrField,
    intro: [{ c: "D" }, { c: "G/D" }],
    bars: [
      { c: "D", m: "F#5-3 G5-1 A5-2 F#5-2" }, { c: "Bm", m: "E5-3 D5-1 B4-4" },
      { c: "G", m: "D5-2 E5-2 G5-2 F#5-1 E5-1" }, { c: "A", m: "E5-6 r-2" },
      { c: "D", m: "F#5-3 G5-1 A5-2 D6-2" }, { c: "F#m", m: "C#6-3 B5-1 A5-4" },
      { c: "G A", m: "B5-2 A5-2 G5-2 E5-2" }, { c: "D", m: "D5-6 r-2" },
      { c: "G", m: "B4-3 D5-1 G5-4" }, { c: "A", m: "A5-2 G5-1 F#5-1 E5-4" },
      { c: "F#m", m: "F#5-3 A5-1 C#6-4" }, { c: "Bm", m: "B5-2 A5-2 F#5-4" },
      { c: "Em", m: "G5-3 F#5-1 E5-2 B4-2" }, { c: "A", m: "C#5-2 E5-2 A5-4" },
      { c: "D/F# G", m: "F#5-2 A5-2 B5-2 D6-2" }, { c: "A", m: "A5-4 E5-2 C#5-2" },
    ],
  },
  // "Frostward Waltz": A minor, 3/4
  cold: {
    bpm: 66, beats: 3, level: 1.33, arrange: arrCold,
    intro: [{ c: "Am" }],
    bars: [
      { c: "Am", m: "E5-4 D5-1 C5-1" }, { c: "Am", m: "A4-6" }, { c: "F", m: "C5-2 D5-2 E5-2" }, { c: "G", m: "D5-6" },
      { c: "Am", m: "E5-4 G5-2" }, { c: "Em", m: "B4-4 E5-2" }, { c: "F", m: "A5-3 G5-1 F5-2" }, { c: "E", m: "E5-6" },
      { c: "Dm", m: "F5-4 E5-1 D5-1" }, { c: "Am", m: "C5-4 E5-2" }, { c: "F", m: "A5-4 G5-1 F5-1" }, { c: "C", m: "E5-4 G5-2" },
      { c: "Dm", m: "F5-2 A5-2 D6-2" }, { c: "Am", m: "C6-4 B5-1 A5-1" }, { c: "Bb", m: "Bb5-2 A5-2 F5-2" }, { c: "E", m: "G#5-3 E5-3" },
    ],
  },
  // "Lantern Snow": E major with a lydian lift
  snow: {
    bpm: 72, beats: 4, level: 1.29, arrange: arrSnow,
    intro: [{ c: "E" }],
    bars: [
      { c: "E", m: "B5-2 G#5-2 E5-2 F#5-2" }, { c: "F#/E", m: "A#5-4 G#5-2 F#5-2" },
      { c: "C#m", m: "G#5-3 E5-1 C#5-4" }, { c: "A", m: "C#6-2 B5-2 A5-4" },
      { c: "E", m: "B5-2 E6-2 D#6-2 B5-2" }, { c: "F#/E", m: "C#6-4 A#5-4" },
      { c: "A", m: "A5-2 B5-2 C#6-2 E6-2" }, { c: "B", m: "D#6-6 r-2" },
      { c: "C#m", m: "E6-4 C#6-2 G#5-2" }, { c: "G#m", m: "B5-4 D#6-4" },
      { c: "A", m: "C#6-2 B5-2 A5-2 E5-2" }, { c: "E", m: "G#5-6 r-2" },
      { c: "C#m", m: "E5-2 G#5-2 C#6-2 E6-2" }, { c: "F#", m: "F#6-4 A#5-2 C#6-2" },
      { c: "A", m: "E6-2 C#6-2 B5-2 A5-2" }, { c: "Bsus4 B", m: "B5-4 F#5-2 D#5-2" },
    ],
  },
  // "Cinder Reach": D minor, low and ominous
  ash: {
    bpm: 76, beats: 4, level: 1.6, arrange: arrAsh,
    intro: [{ c: "Dm" }],
    bars: [
      { c: "Dm", m: "D4-4 F4-2 A4-2" }, { c: "Dm", m: "G4-2 F4-2 E4-4" }, { c: "Eb", m: "Eb4-4 G4-2 Bb4-2" }, { c: "Dm", m: "A4-8" },
      { c: "Bb", m: "Bb4-4 A4-2 F4-2" }, { c: "C", m: "G4-4 E4-4" }, { c: "Eb", m: "G4-2 Bb4-2 Eb5-4" }, { c: "A7", m: "C#5-6 r-2" },
      { c: "Gm", m: "D5-4 Bb4-2 G4-2" }, { c: "Dm", m: "A4-4 F4-4" }, { c: "Eb", m: "G4-2 F4-2 Eb4-4" }, { c: "Bb", m: "D4-8" },
      { c: "Gm", m: "Bb4-4 C5-2 D5-2" }, { c: "A", m: "E5-4 C#5-4" }, { c: "Bb A", m: "D5-2 C5-2 C#5-4" }, { c: "Dm", m: "D5-6 r-2" },
    ],
  },
  // "Glass Dunes": E phrygian dominant
  desert: {
    bpm: 92, beats: 4, level: 2.2, arrange: arrDesert,
    intro: [{ c: "E" }],
    bars: [
      { c: "E", m: "B4-3 C5-1 B4-2 G#4-2" }, { c: "F", m: "A4-2 C5-2 F5-4" },
      { c: "E", m: "E5-3 F5-1 E5-2 D5-1 C5-1" }, { c: "Dm", m: "D5-4 A4-4" },
      { c: "E", m: "G#4-2 B4-2 E5-2 F5-2" }, { c: "F", m: "A5-3 G#5-1 F5-2 E5-2" },
      { c: "G F", m: "F5-2 D5-2 C5-2 A4-2" }, { c: "E", m: "B4-6 r-2" },
      { c: "Am", m: "C5-2 E5-2 A5-4" }, { c: "G", m: "G5-2 F5-2 D5-4" },
      { c: "F", m: "F5-2 E5-2 C5-2 A4-2" }, { c: "E", m: "G#4-4 B4-4" },
      { c: "Am", m: "A4-2 C5-2 E5-2 G#5-2" }, { c: "Dm", m: "F5-4 D5-4" },
      { c: "F", m: "C5-2 D5-2 E5-2 F5-2" }, { c: "E", m: "E5-6 r-2" },
    ],
  },
  // "Banner and Hearth": G major, courtly
  castle: {
    bpm: 88, beats: 4, level: 2.6, arrange: arrCastle,
    intro: [{ c: "G" }],
    bars: [
      { c: "G", m: "D5-2 G5-2 B5-3 A5-1" }, { c: "C", m: "G5-2 E5-2 C5-4" },
      { c: "D", m: "D5-2 F#5-2 A5-2 F#5-2" }, { c: "G", m: "G5-6 r-2" },
      { c: "Em", m: "B5-3 A5-1 G5-2 E5-2" }, { c: "C", m: "E5-2 G5-2 C6-4" },
      { c: "Am D", m: "C6-2 A5-2 F#5-2 A5-2" }, { c: "G", m: "G5-6 r-2" },
      { c: "C", m: "E4-2 G4-2 C5-4" }, { c: "G/B", m: "D5-2 B4-2 G4-4" },
      { c: "Am", m: "A4-2 C5-2 E5-2 C5-2" }, { c: "D", m: "D5-6 r-2" },
      { c: "Em", m: "E5-2 B4-2 G4-2 B4-2" }, { c: "Bm", m: "D5-2 F#5-2 B5-4" },
      { c: "C D", m: "A5-2 G5-2 F#5-2 D5-2" }, { c: "G", m: "G5-6 r-2" },
    ],
  },
  // "Sickle and Fang": C minor battle
  battle: {
    bpm: 148, beats: 4, level: 1.15, arrange: arrBattle,
    intro: [{ c: "Cm" }, { c: "Cm" }],
    bars: [
      { c: "Cm", m: "C5-3 D5-1 Eb5-2 G5-2" }, { c: "Cm", m: "F5-2 Eb5-2 D5-4" },
      { c: "Ab", m: "C5-3 Eb5-1 Ab5-4" }, { c: "Bb", m: "G5-2 F5-2 D5-4" },
      { c: "Cm", m: "C5-3 D5-1 Eb5-2 G5-2" }, { c: "Cm", m: "C6-4 Bb5-2 G5-2" },
      { c: "Ab Bb", m: "Ab5-2 G5-2 F5-2 D5-2" }, { c: "G", m: "B4-4 D5-2 G5-2" },
      { c: "Fm", m: "Ab5-4 G5-2 F5-2" }, { c: "Cm", m: "G5-4 Eb5-4" },
      { c: "Ab", m: "F5-2 Eb5-2 C5-2 Eb5-2" }, { c: "Eb", m: "G5-6 r-2" },
      { c: "Fm", m: "Ab5-2 C6-2 Bb5-2 Ab5-2" }, { c: "Ab", m: "G5-2 Eb5-2 C5-4" },
      { c: "Bb", m: "D5-2 F5-2 Bb5-2 D6-2" }, { c: "G", m: "B5-4 G5-2 D5-2" },
    ],
  },
  victory: {
    bpm: 112, beats: 4, level: 1.3, arrange: arrVictory, loop: false,
    intro: [],
    bars: [
      { c: "C", m: "C5-1 E5-1 G5-1 C6-5" }, { c: "F G", m: "A5-3 C6-1 B5-2 D6-2" },
      { c: "C", m: "C6-8" }, { c: "C" },
    ],
  },
  defeat: {
    bpm: 72, beats: 4, level: 1.2, arrange: arrDefeat, loop: false,
    intro: [],
    bars: [
      { c: "Am", m: "E5-4 D5-2 C5-2" }, { c: "Em", m: "B4-4 G4-4" }, { c: "F Dm", m: "A4-4 F4-4" },
      { c: "E", m: "G#4-8" }, { c: "Am", m: "A4-8" },
    ],
  },
};
const SONGS = {};
for (const [k, s] of Object.entries(SONG_DEFS)) {
  SONGS[k] = { ...s, loop: s.loop !== false, intro: compileBars(s.intro || [], s.beats), bars: compileBars(s.bars, s.beats) };
}
const STINGS = new Set(["battle", "victory", "defeat"]);
const SCENES = new Set(["field", "cold", "snow", "ash", "desert", "castle", "battle", "victory", "defeat"]);

// ---------------------------------------------------------------------------
// Ambience beds: looping filtered noise with random gusts, plus events.

const AMB = {
  field: {
    beds: [
      { type: "lowpass", f: 520, q: 0.4, g: 0.55, pan: -0.5, gust: [300, 900, 0.25, 0.8] },
      { type: "lowpass", f: 620, q: 0.4, g: 0.5, pan: 0.5, gust: [320, 1000, 0.2, 0.75] },
    ],
    events: [["_ambBird", 2.5, 7]],
  },
  cold: {
    beds: [
      { type: "bandpass", f: 900, q: 0.8, g: 0.6, pan: -0.4, gust: [450, 1700, 0.2, 1.0] },
      { type: "bandpass", f: 1100, q: 0.8, g: 0.55, pan: 0.4, gust: [500, 1900, 0.2, 0.95] },
      { type: "bandpass", f: 1500, q: 16, g: 0.5, pan: 0.1, gust: [1100, 2300, 0.15, 0.7] },
    ],
    events: [],
  },
  snow: {
    beds: [
      { type: "lowpass", f: 700, q: 0.3, g: 0.6, pan: -0.4, gust: [350, 1100, 0.3, 0.85] },
      { type: "lowpass", f: 800, q: 0.3, g: 0.55, pan: 0.4, gust: [380, 1200, 0.3, 0.8] },
      { type: "bandpass", f: 1300, q: 14, g: 0.25, pan: -0.1, gust: [1000, 1900, 0.05, 0.4] },
    ],
    events: [],
  },
  ash: {
    beds: [
      { type: "lowpass", f: 110, q: 0.7, g: 1.6, pan: 0 },
      { type: "lowpass", f: 450, q: 0.3, g: 0.35, pan: 0.3, gust: [250, 700, 0.15, 0.45] },
    ],
    events: [["_ambCrackle", 0.5, 2.8], ["_ambBoom", 8, 20]],
  },
  desert: {
    beds: [
      { type: "bandpass", f: 2200, q: 0.5, g: 0.32, pan: -0.4, gust: [1200, 3600, 0.12, 0.45] },
      { type: "lowpass", f: 450, q: 0.3, g: 0.5, pan: 0.4, gust: [250, 800, 0.25, 0.7] },
    ],
    events: [],
  },
  castle: {
    beds: [
      { type: "lowpass", f: 260, q: 0.5, g: 0.6, pan: 0.2 },
      { type: "lowpass", f: 3200, q: 0.5, g: 0.9, pan: 0.25, crackle: true },
    ],
    events: [["_ambCrackle", 1.5, 4]],
  },
};

// ---------------------------------------------------------------------------

export class Sound {
  /**
   * @param {object} [opts]
   * @param {BaseAudioContext} [opts.context] use this context (e.g. an
   *   OfflineAudioContext for tests); no timers, no persisted mute.
   */
  constructor(opts = {}) {
    this.ctx = null;
    this._ext = opts.context || null;
    this._lookahead = opts.lookahead || LOOKAHEAD;
    this._muted = false;
    if (!this._ext) {
      try {
        this._muted = globalThis.localStorage?.getItem(MUTE_KEY) === "1";
      } catch (e) { /* private mode */ }
    }
    this._scene = null;
    this._music = null;
    this._amb = null;
    this._retired = [];
    this._mTrash = [];
    this._sTrash = [];
    this._col = null;
    this._timer = null;
    this._vol = { music: 0.4, sfx: 0.9, ambience: 0.5 };
  }

  get unlocked() { return !!this.ctx; }
  get muted() { return this._muted; }
  get scene() { return this._scene; }

  unlock() {
    try {
      if (this.ctx) {
        if (this.ctx.state === "suspended" && this.ctx.resume) this.ctx.resume().catch(() => {});
        return;
      }
      let c = this._ext;
      if (!c) {
        const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
        if (!AC) return;
        c = new AC({ latencyHint: "interactive" });
      }
      this.ctx = c;
      this._build();
      if (!this._ext) {
        if (c.state === "suspended" && c.resume) c.resume().catch(() => {});
        this._timer = setInterval(() => this._safePump(), 100);
      }
      if (this._scene) this._switch(this._scene);
    } catch (e) {
      this._fail(e);
    }
  }

  toggleMute() {
    try {
      this._muted = !this._muted;
      if (!this._ext) {
        try { globalThis.localStorage?.setItem(MUTE_KEY, this._muted ? "1" : "0"); } catch (e) { /* ignore */ }
      }
      if (this.ctx && this._out) {
        const g = this._out.gain;
        const now = this.ctx.currentTime;
        g.cancelScheduledValues(now);
        g.setTargetAtTime(this._muted ? 0 : OUT_LEVEL, now, 0.03);
      }
    } catch (e) {
      this._fail(e);
    }
    return this._muted;
  }

  /** Optional: set a bus level (0..1). kind: "music" | "sfx" | "ambience". */
  setVolume(kind, v) {
    try {
      if (!(kind in this._vol)) return;
      this._vol[kind] = clamp(+v || 0, 0, 1);
      const node = { music: this._musicGain, sfx: this._sfxGain, ambience: this._ambGain }[kind];
      if (node && this.ctx) node.gain.setTargetAtTime(this._vol[kind], this.ctx.currentTime, 0.05);
    } catch (e) {
      this._fail(e);
    }
  }

  update(dt) {
    this._safePump();
  }

  setScene(scene) {
    try {
      const s = SCENES.has(scene) ? scene : null;
      if (s === this._scene) return;
      this._scene = s;
      if (this.ctx) this._switch(s);
    } catch (e) {
      this._fail(e);
    }
  }

  // ------------------------------------------------------------------ world

  step(surface) {
    this._shot(0.06, 1, (out, t) => this._stepPart(out, t, surface, 2.4), true, rnd(-0.15, 0.15));
  }

  jump() {
    this._shot(0.08, 1, (out, t) => {
      this._nb(out, t, { type: "bandpass", f: 450, f2: 2400, sweep: 0.2, q: 1.1, a: 0.07, peak: 0.24, tau: 0.05 });
      return this._nb(out, t + 0.05, { type: "bandpass", f: 1300, f2: 3200, sweep: 0.12, q: 1.4, a: 0.03, peak: 0.08, tau: 0.04 });
    });
  }

  land(surface, hard) {
    this._shot(0.1, 1, (out, t) => {
      let end = this._tone(out, t, { f: 115, f2: 42, sweep: 0.12, peak: hard ? 0.55 : 0.26, tau: hard ? 0.12 : 0.06 });
      this._nb(out, t, { type: "lowpass", f: 500, q: 0.5, a: 0.002, peak: hard ? 0.4 : 0.18, tau: 0.04 });
      end = Math.max(end, this._stepPart(out, t, surface, hard ? 2.4 : 1.7));
      if (hard) {
        end = Math.max(end, this._stepPart(out, t + 0.075, surface, 1.5));
        for (let k = 0; k < 5; k++) {
          this._nb(out, t + 0.05 + rnd(0, 0.2), { type: "bandpass", f: rnd(1500, 4000), q: 2, a: 0.001, peak: rnd(0.03, 0.07), tau: 0.01 });
        }
      }
      return end;
    });
  }

  door(open) {
    this._shot(0.35, 1, (out, t) => {
      if (open) {
        this._clank(out, t, 0.5);
        this._creak(out, t + 0.08, 0.95, 20, 46, 0.55);
        this._groan(out, t + 0.1, 1.0, 0.25);
        return this._thud(out, t + 1.1, 0.45);
      }
      this._creak(out, t, 0.32, 38, 70, 0.4);
      this._groan(out, t, 0.32, 0.18);
      this._thud(out, t + 0.36, 1.0);
      return this._clank(out, t + 0.44, 0.6);
    });
  }

  // --------------------------------------------------------------------- ui

  ui(kind) {
    this._shot(0.04, 1, (out, t) => {
      switch (kind) {
        case "move":
          this._tone(out, t, { f: 2500, peak: 0.09, tau: 0.01 });
          return this._tone(out, t, { type: "triangle", f: 1250, peak: 0.4, tau: 0.018 });
        case "confirm":
          this._tone(out, t, { type: "triangle", f: 988, peak: 0.16, tau: 0.05 });
          this._tone(out, t + 0.06, { f: 2637, peak: 0.04, tau: 0.07 });
          return this._tone(out, t + 0.06, { type: "triangle", f: 1319, peak: 0.17, tau: 0.11 });
        case "back":
          this._tone(out, t, { type: "triangle", f: 784, peak: 0.14, tau: 0.045 });
          return this._tone(out, t + 0.055, { type: "triangle", f: 587, peak: 0.12, tau: 0.07 });
        case "deny":
          this._tone(out, t, { type: "square", f: 155, lp: 900, peak: 0.16, a: 0.004, tau: 0.03, dur: 0.08 });
          return this._tone(out, t + 0.11, { type: "square", f: 146, lp: 900, peak: 0.16, a: 0.004, tau: 0.04, dur: 0.1 });
        case "map": {
          for (const dt of [0, 0.07, 0.15]) {
            this._nb(out, t + dt, { type: "bandpass", f: rnd(2500, 4500), q: 0.7, a: 0.02, peak: 0.1, tau: 0.035 });
          }
          let end = 0;
          [784, 988, 1175].forEach((f, k) => { end = Math.max(end, INST.harp(this, out, t + 0.05 + k * 0.06, f, 0.3, 0.45)); });
          return end;
        }
        default:
          return t;
      }
    });
  }

  // ----------------------------------------------------------------- battle

  battle(kind) {
    const wet = { wipe: 0.12, heavy: 0.2, break: 0.25, levelup: 0.3, alert: 0.25, roar: 0.22, block: 0.2 }[kind] ?? 0.14;
    this._shot(wet, 1, (out, t) => {
      switch (kind) {
        case "alert": {
          let end = 0;
          for (const m of [67, 74, 79]) end = Math.max(end, INST.horn(this, out, t, mtof(m), 0.22, 0.75));
          end = Math.max(end, INST.bell(this, out, t + 0.02, 2637, 0.25, 0.5));
          end = Math.max(end, INST.timp(this, out, t, mtof(43), 0.5, 0.7) - 1.2);
          this._nb(out, t, { type: "bandpass", f: 1500, f2: 6000, sweep: 0.12, q: 2, a: 0.06, peak: 0.12, tau: 0.04 });
          return end;
        }
        case "wipe": {
          const p = this._pan(out);
          const g = this._gn(p);
          const bp = this._f("bandpass", 300, 2, g, t);
          bp.frequency.exponentialRampToValueAtTime(5500, t + 0.45);
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(0.5, t + 0.3);
          g.gain.linearRampToValueAtTime(0, t + 0.55);
          if (p.pan) {
            p.pan.setValueAtTime(-0.8, t);
            p.pan.linearRampToValueAtTime(0.8, t + 0.5);
          }
          this._n(t, t + 0.6, bp);
          let end = t + 0.6;
          for (const [f, a, tau] of [[2900, 0.05, 0.12], [4100, 0.04, 0.09], [5300, 0.03, 0.07], [6700, 0.02, 0.05]]) {
            end = Math.max(end, this._tone(out, t + 0.3, { f: f * rnd(0.98, 1.02), peak: a, tau }));
          }
          return end;
        }
        case "slash":
          return this._slash(out, t, 1);
        case "heavy": {
          this._nb(out, t, { type: "bandpass", f: 380, f2: 2600, sweep: 0.2, q: 1.2, a: 0.15, peak: 0.32, tau: 0.04 });
          const ti = t + 0.19;
          this._nb(out, ti, { type: "lowpass", f: 1800, q: 0.5, a: 0.001, peak: 0.6, tau: 0.07, shape: 2.5 });
          this._nb(out, ti, { type: "bandpass", f: 700, q: 1.2, a: 0.001, peak: 0.4, tau: 0.09 });
          this._tone(out, ti, { f: 1500, peak: 0.06, tau: 0.18 });
          this._tone(out, ti, { f: 2400, peak: 0.04, tau: 0.12 });
          return this._tone(out, ti, { f: 95, f2: 32, sweep: 0.25, peak: 0.85, tau: 0.16 });
        }
        case "claw": {
          [0, 0.065, 0.13].forEach((dt, k) => {
            this._nb(out, t + dt, { type: "bandpass", f: 3800 - k * 300, f2: 1300, sweep: 0.06, q: 3, a: 0.005, peak: 0.38, tau: 0.025 });
            this._nb(out, t + dt, { type: "highpass", f: 5000, q: 0.5, a: 0.002, peak: 0.08, tau: 0.02 });
          });
          return this._tone(out, t + 0.16, { f: 130, f2: 60, sweep: 0.08, peak: 0.38, tau: 0.07 });
        }
        case "hit": {
          this._nb(out, t, { type: "lowpass", f: 1400, q: 0.6, a: 0.001, peak: 0.45, tau: 0.05 });
          this._tone(out, t, { type: "square", f: 420, f2: 140, sweep: 0.16, lp: 1500, peak: 0.12, tau: 0.08 });
          return this._tone(out, t, { f: 190, f2: 70, sweep: 0.1, peak: 0.6, tau: 0.08 });
        }
        case "crit": {
          let end = this._slash(out, t, 1.1);
          const ti = t + 0.07;
          for (const [f, a, tau] of [[2400, 0.1, 0.32], [3700, 0.07, 0.24], [5200, 0.05, 0.16]]) {
            this._tone(out, ti, { f: f * rnd(0.98, 1.02), peak: a, tau });
          }
          end = Math.max(end, this._tone(out, ti, { f: 75, f2: 30, sweep: 0.2, peak: 0.6, tau: 0.18 }));
          [2093, 2637, 3136].forEach((f, k) => { end = Math.max(end, INST.bell(this, out, t + 0.14 + k * 0.06, f, 0.2, 0.32)); });
          return end;
        }
        case "break": {
          this._tone(out, t, { f: 260, f2: 110, sweep: 0.05, peak: 0.35, tau: 0.04 });
          this._nb(out, t, { type: "highpass", f: 4000, q: 0.5, a: 0.001, peak: 0.35, tau: 0.08 });
          let end = t + 0.5;
          for (let k = 0; k < 14; k++) {
            const dt = Math.pow(Math.random(), 1.8) * 0.38;
            end = Math.max(end, this._tone(out, t + dt, {
              type: k % 3 ? "sine" : "triangle", f: rnd(2000, 7200), peak: rnd(0.04, 0.11), tau: rnd(0.03, 0.12),
            }));
          }
          return end;
        }
        case "block": {
          this._nb(out, t, { type: "highpass", f: 2500, q: 0.5, a: 0.001, peak: 0.3, tau: 0.01 });
          this._tone(out, t, { f: 150, f2: 90, sweep: 0.05, peak: 0.3, tau: 0.04 });
          const r = rnd(0.96, 1.04);
          let end = t;
          for (const [f, a, tau] of [[560, 0.22, 0.25], [1330, 0.16, 0.17], [2190, 0.12, 0.12], [3050, 0.08, 0.09], [4210, 0.06, 0.06]]) {
            end = Math.max(end, this._tone(out, t, { f: f * r, peak: a, tau }));
          }
          return end;
        }
        case "poof": {
          this._nb(out, t, { type: "lowpass", f: 3000, f2: 250, sweep: 0.35, q: 0.7, a: 0.01, peak: 0.45, tau: 0.12 });
          this._tone(out, t, { f: 320, f2: 110, sweep: 0.08, peak: 0.3, tau: 0.05 });
          let end = t + 0.8;
          [1760, 2349].forEach((f, k) => { end = Math.max(end, INST.bell(this, out, t + 0.15 + k * 0.07, f, 0.2, 0.2)); });
          return end;
        }
        case "levelup": {
          let end = 0;
          [72, 76, 79, 84, 88, 91, 96].forEach((m, k) => {
            const tk = t + k * 0.065;
            end = Math.max(end, INST.bell(this, out, tk, mtof(m), 0.22, 0.42));
            INST.harp(this, out, tk, mtof(m - 12), 0.2, 0.35);
          });
          for (const m of [84, 88, 91]) end = Math.max(end, INST.bell(this, out, t + 0.46, mtof(m), 0.2, 0.3));
          return end;
        }
        case "flee": {
          for (let k = 0; k < 7; k++) {
            const tk = t + k * 0.06;
            this._nb(out, tk, { type: "lowpass", f: 1200 + k * 120, q: 0.6, a: 0.002, peak: 0.24 - k * 0.02, tau: 0.02 });
            this._tone(out, tk, { f: 160 + k * 10, f2: 90, sweep: 0.03, peak: 0.1, tau: 0.02 });
          }
          return this._nb(out, t + 0.42, { type: "bandpass", f: 700, f2: 3000, sweep: 0.15, q: 1.2, a: 0.06, peak: 0.2, tau: 0.05 });
        }
        case "roar":
          return this._roar(out, t, 0.6);
        default:
          return t;
      }
    });
  }

  // ======================================================== internals

  _fail(e) {
    if (!this._warned) {
      this._warned = true;
      try { console.warn("[sound]", e); } catch (_) { /* ignore */ }
    }
  }

  _build() {
    const c = this.ctx;
    const sr = c.sampleRate;
    // pre-rendered buffers
    const nlen = Math.floor(sr * 4);
    this._noise = c.createBuffer(1, nlen, sr);
    const nd = this._noise.getChannelData(0);
    for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;
    this._crackle = this._makeCrackle(c, 6);
    this._shaperCurve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      this._shaperCurve[i] = Math.tanh(3 * x) / Math.tanh(3);
    }
    const wave = (amps) => {
      const real = new Float32Array(amps.length + 1);
      const imag = new Float32Array(amps.length + 1);
      amps.forEach((a, i) => { imag[i + 1] = a; });
      return c.createPeriodicWave(real, imag);
    };
    this.waves = {
      flute: wave([1, 0.18, 0.08, 0.03, 0.01]),
      reed: wave([0.6, 0.9, 1, 0.75, 0.5, 0.35, 0.3, 0.2, 0.12, 0.08, 0.05, 0.03]),
      brass: wave(Array.from({ length: 18 }, (_, i) => 1 / Math.pow(i + 1, 0.75))),
    };

    // buses
    this._out = c.createGain();
    this._out.gain.value = this._muted ? 0 : OUT_LEVEL;
    this._out.connect(c.destination);
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -3;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.001;
    lim.release.value = 0.1;
    lim.connect(this._out);
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 2.5;
    comp.attack.value = 0.01;
    comp.release.value = 0.25;
    comp.connect(lim);
    this._master = c.createGain();
    this._master.gain.value = 0.55;
    this._master.connect(comp);
    this._musicGain = c.createGain();
    this._sfxGain = c.createGain();
    this._ambGain = c.createGain();
    this._musicGain.gain.value = this._vol.music;
    this._sfxGain.gain.value = this._vol.sfx;
    this._ambGain.gain.value = this._vol.ambience;
    for (const g of [this._musicGain, this._sfxGain, this._ambGain]) g.connect(this._master);

    const hall = c.createConvolver();
    hall.buffer = this._impulse(c, 2.8, 0.42, 0.9);
    this._musicVerb = c.createGain();
    this._musicVerb.gain.value = 0.8;
    this._musicVerb.connect(hall);
    hall.connect(this._musicGain);
    const room = c.createConvolver();
    room.buffer = this._impulse(c, 1.0, 0.13, 1.4);
    this._sfxVerb = c.createGain();
    this._sfxVerb.connect(room);
    room.connect(this._sfxGain);
  }

  _impulse(c, seconds, tau, damp) {
    const sr = c.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const a = Math.min(0.93, damp * t); // tail darkens over time
        lp = lp * a + (Math.random() * 2 - 1) * (1 - a);
        const fadeIn = t < 0.012 ? t / 0.012 : 1;
        const fadeOut = i > len - 256 ? (len - i) / 256 : 1;
        d[i] = lp * Math.exp(-t / tau) * fadeIn * fadeOut * (1 + a * 2);
      }
    }
    return buf;
  }

  _makeCrackle(c, seconds) {
    const sr = c.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = c.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let i = 0;
    while (i < len) {
      const gap = Math.random() < 0.35 ? rnd(0.004, 0.03) : -Math.log(1 - Math.random()) * 0.09;
      i += Math.floor(gap * sr);
      const L = Math.floor(rnd(8, 220));
      const amp = Math.pow(Math.random(), 2) * 0.9;
      for (let k = 0; k < L && i + k < len; k++) d[i + k] += amp * (Math.random() * 2 - 1) * Math.exp(-k / (L / 4));
    }
    for (let k = len - 1; k > 0; k--) d[k] = d[k] - 0.6 * d[k - 1]; // tilt toward the highs
    return buf;
  }

  // node helpers: everything created inside a collector is disconnected later
  _keep(n) { if (this._col) this._col.push(n); return n; }
  _o(type, f, t, stop, dest) {
    const o = this.ctx.createOscillator();
    if (typeof type === "string") o.type = type;
    else o.setPeriodicWave(type);
    o.frequency.setValueAtTime(f, t);
    if (dest) o.connect(dest);
    o.start(t);
    if (stop) o.stop(stop);
    return this._keep(o);
  }
  _gn(dest, v = 0) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    if (dest) g.connect(dest);
    return this._keep(g);
  }
  _f(type, f, q, dest, t) {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.setValueAtTime(f, t ?? this.ctx.currentTime);
    b.Q.value = q;
    if (dest) b.connect(dest);
    return this._keep(b);
  }
  _n(t, end, dest, buffer) {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer || this._noise;
    s.loop = true;
    s.connect(dest);
    s.start(t, Math.random() * (s.buffer.duration - 0.1));
    s.stop(end);
    return this._keep(s);
  }
  _pan(dest) {
    const c = this.ctx;
    const p = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
    if (dest) p.connect(dest);
    return this._keep(p);
  }
  _shaper(dest) {
    const w = this.ctx.createWaveShaper();
    w.curve = this._shaperCurve;
    if (dest) w.connect(dest);
    return this._keep(w);
  }
  // noise burst: filtered noise with an AD envelope
  _nb(out, t, o) {
    const g = this._gn(out);
    let dest = g;
    if (o.shape) {
      const w = this._shaper(g);
      dest = this._gn(w, o.shape);
    }
    const fl = this._f(o.type || "bandpass", o.f, o.q ?? 1, dest, t);
    if (o.f2) fl.frequency.exponentialRampToValueAtTime(o.f2, t + (o.sweep || 0.1));
    const end = envAD(g.gain, t, o.a ?? 0.003, o.peak, o.tau);
    this._n(t, end, fl);
    return end;
  }
  // tone: oscillator with optional pitch sweep, optional lowpass, AD or gated envelope
  _tone(out, t, o) {
    const g = this._gn(out);
    let dest = g;
    if (o.lp) dest = this._f("lowpass", o.lp, 0.7, g, t);
    let end;
    if (o.dur) {
      end = envASR(g.gain, t, o.a ?? 0.002, o.peak, t + o.dur, o.tau);
    } else {
      end = envAD(g.gain, t, o.a ?? 0.002, o.peak, o.tau);
    }
    const osc = this._o(o.type || "sine", o.f, t, end, dest);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.sweep || 0.1));
    return end;
  }

  // one-shot sfx wrapper: builds into a panned output, records nodes, never throws
  _shot(wet, gain, build, lowPriority = false, pan = 0) {
    try {
      const c = this.ctx;
      if (!c) return;
      const now = c.currentTime;
      const busy = this._busy(this._sTrash, now);
      if (busy > MAX_SFX_VOICES || (lowPriority && busy > MAX_SFX_VOICES * 0.6)) return;
      this._col = [];
      const g = this._gn(null, gain);
      const p = this._pan(this._sfxGain);
      if (p.pan) p.pan.value = clamp(pan, -1, 1);
      g.connect(p);
      if (wet > 0) {
        const s = this._gn(this._sfxVerb, wet);
        p.connect(s);
      }
      const t = now + 0.005;
      const end = build(g, t) || t + 1;
      this._sTrash.push({ st: t, end: end + 0.05, nodes: this._col });
    } catch (e) {
      this._fail(e);
    } finally {
      this._col = null;
    }
  }

  _busy(list, t) {
    let n = 0;
    for (const e of list) if (e.st <= t + 0.01 && e.end > t) n++;
    return n;
  }

  _sweep(list, now) {
    let w = 0;
    for (let r = 0; r < list.length; r++) {
      const e = list[r];
      if (e.end < now) {
        for (const n of e.nodes) {
          try { n.disconnect(); } catch (_) { /* ignore */ }
        }
      } else {
        list[w++] = e;
      }
    }
    list.length = w;
  }

  // --------------------------------------------------------- sfx parts

  _stepPart(out, t, s, v) {
    const r = rnd(0.88, 1.12);
    const k = v * rnd(0.8, 1.05);
    switch (s) {
      case "grass":
        this._nb(out, t, { f: 3200 * r, q: 0.8, a: 0.012, peak: 0.11 * k, tau: 0.025 });
        return this._nb(out, t + 0.035, { f: 4200 * r, q: 0.9, a: 0.01, peak: 0.08 * k, tau: 0.03 });
      case "stone":
        this._nb(out, t, { f: 2400 * r, q: 1.6, a: 0.001, peak: 0.22 * k, tau: 0.012 });
        this._tone(out, t, { f: 260 * r, peak: 0.07 * k, tau: 0.02 });
        return this._nb(out, t + 0.03, { f: 3000 * r, q: 1.6, a: 0.001, peak: 0.1 * k, tau: 0.01 });
      case "wood":
        this._tone(out, t, { f: 190 * r, peak: 0.22 * k, tau: 0.05 });
        this._tone(out, t, { f: 430 * r, peak: 0.08 * k, tau: 0.03 });
        return this._nb(out, t, { f: 1600 * r, q: 1, a: 0.001, peak: 0.12 * k, tau: 0.01 });
      case "snow": {
        let tt = t;
        for (let i = 0; i < 6; i++) {
          this._nb(out, tt, { f: rnd(1500, 3200), q: 1.2, a: 0.002, peak: 0.09 * rnd(0.5, 1) * k, tau: 0.008 });
          tt += rnd(0.012, 0.025);
        }
        return this._nb(out, t, { type: "lowpass", f: 500, q: 0.5, a: 0.005, peak: 0.1 * k, tau: 0.04 });
      }
      case "sand":
        for (let i = 0; i < 3; i++) this._nb(out, t + rnd(0, 0.08), { type: "highpass", f: 5000, q: 0.5, a: 0.002, peak: 0.03 * k, tau: 0.01 });
        return this._nb(out, t, { type: "lowpass", f: 2200 * r, q: 0.5, a: 0.015, peak: 0.1 * k, tau: 0.05 });
      case "water":
        this._tone(out, t + 0.03, { f: 500 * r, f2: 1100 * r, sweep: 0.04, peak: 0.05 * k, tau: 0.02 });
        this._tone(out, t + 0.07, { f: 700 * r, f2: 1500 * r, sweep: 0.04, peak: 0.04 * k, tau: 0.02 });
        return this._nb(out, t, { f: 900 * r, f2: 2600 * r, sweep: 0.1, q: 1.5, a: 0.01, peak: 0.16 * k, tau: 0.05 });
      case "ash": {
        for (let i = 0; i < 4; i++) this._nb(out, t + i * rnd(0.012, 0.025), { f: rnd(900, 1800), q: 1.2, a: 0.002, peak: 0.09 * k, tau: 0.01 });
        return this._nb(out, t, { type: "lowpass", f: 400, q: 0.5, a: 0.004, peak: 0.12 * k, tau: 0.03 });
      }
      default: // dirt
        this._tone(out, t, { f: 110 * r, f2: 70, sweep: 0.05, peak: 0.12 * k, tau: 0.03 });
        return this._nb(out, t, { type: "lowpass", f: 900 * r, q: 0.6, a: 0.004, peak: 0.2 * k, tau: 0.03 });
    }
  }

  _slash(out, t, v) {
    this._nb(out, t, { type: "bandpass", f: 900, f2: 4200, sweep: 0.09, q: 1.4, a: 0.05, peak: 0.28 * v, tau: 0.03 });
    const ti = t + 0.07;
    this._nb(out, ti, { type: "lowpass", f: 2500, q: 0.5, a: 0.001, peak: 0.5 * v, tau: 0.045 });
    this._tone(out, ti, { f: 1870 * rnd(0.97, 1.03), peak: 0.06 * v, tau: 0.12 });
    this._tone(out, ti, { f: 3020 * rnd(0.97, 1.03), peak: 0.04 * v, tau: 0.08 });
    return this._tone(out, ti, { f: 150, f2: 60, sweep: 0.08, peak: 0.5 * v, tau: 0.06 });
  }

  _thud(out, t, v) {
    this._nb(out, t, { type: "lowpass", f: 300, q: 0.5, a: 0.002, peak: 0.6 * v, tau: 0.08 });
    this._nb(out, t, { type: "bandpass", f: 900, q: 1, a: 0.001, peak: 0.15 * v, tau: 0.03 });
    return this._tone(out, t, { f: 75, f2: 34, sweep: 0.15, peak: 0.7 * v, tau: 0.16 });
  }

  _clank(out, t, v) {
    this._nb(out, t, { type: "highpass", f: 3000, q: 0.5, a: 0.001, peak: 0.2 * v, tau: 0.008 });
    let end = t;
    for (const [f, a, tau] of [[870, 0.12, 0.12], [2210, 0.09, 0.09], [3480, 0.06, 0.06], [4630, 0.05, 0.05]]) {
      end = Math.max(end, this._tone(out, t, { f: f * rnd(0.97, 1.03), peak: a * v, tau }));
    }
    return end;
  }

  // wooden hinge creak: a stick-slip pulse train through resonant bandpasses
  _creak(out, t, dur, rate0, rate1, v) {
    const g = this._gn(out);
    const end = t + dur + 0.05;
    const o = this._o("sawtooth", rate0, t, end, null);
    for (const [f, q, a] of [[680, 7, 1], [1450, 9, 0.8], [2600, 10, 0.5]]) {
      const fl = this._f("bandpass", f * rnd(0.9, 1.1), q, null, t);
      const ga = this._gn(g, a);
      fl.connect(ga);
      o.connect(fl);
      fl.frequency.linearRampToValueAtTime(f * rnd(0.85, 1.15), t + dur);
    }
    g.gain.setValueAtTime(0, t);
    let tt = t;
    while (tt < t + dur) {
      const k = (tt - t) / dur;
      const rate = (rate0 + (rate1 - rate0) * Math.sin(k * Math.PI * 0.9)) * rnd(0.75, 1.3);
      o.frequency.setValueAtTime(rate, tt);
      const shape = Math.sin(Math.PI * Math.min(1, k * 1.15));
      g.gain.linearRampToValueAtTime(v * shape * rnd(0.35, 1.2), tt + 0.02);
      tt += rnd(0.03, 0.07);
    }
    g.gain.linearRampToValueAtTime(0, t + dur);
    return end;
  }

  _groan(out, t, dur, v) {
    const g = this._gn(out);
    const lp = this._f("lowpass", 260, 1.5, g, t);
    const o = this._o("sawtooth", 52, t, t + dur + 0.1, lp);
    o.frequency.linearRampToValueAtTime(44, t + dur);
    return envASR(g.gain, t, dur * 0.4, v, t + dur * 0.7, dur * 0.3);
  }

  _roar(out, t, v) {
    const dur = 1.25;
    const end = t + dur + 0.05;
    const env = this._gn(out);
    const am = this._gn(env, 0.6);
    const lfo = this._o("sine", 31, t, end, null);
    const lg = this._gn(am.gain, 0.4);
    lfo.connect(lg);
    lfo.frequency.linearRampToValueAtTime(24, t + dur);
    const b1 = this._f("bandpass", 430, 2, am, t);
    const b2 = this._f("bandpass", 980, 3, am, t);
    const lp = this._f("lowpass", 2200, 0.5, am, t);
    const sh = this._shaper(null);
    sh.connect(b1);
    sh.connect(b2);
    sh.connect(lp);
    const pre = this._gn(sh, 0.9);
    const o1 = this._o("sawtooth", 75, t, end, pre);
    const o2 = this._o("sawtooth", 75 * 0.503, t, end, pre);
    for (const [o, k] of [[o1, 1], [o2, 0.503]]) {
      o.frequency.exponentialRampToValueAtTime(135 * k, t + 0.3);
      o.frequency.linearRampToValueAtTime(110 * k, t + 0.75);
      o.frequency.exponentialRampToValueAtTime(58 * k, t + dur);
    }
    const ng = this._gn(pre, 0.6);
    const nb = this._f("bandpass", 650, 0.8, ng, t);
    this._n(t, end, nb);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(v, t + 0.12);
    env.gain.linearRampToValueAtTime(v * 0.85, t + 0.8);
    env.gain.linearRampToValueAtTime(0, t + dur);
    return end;
  }

  // ------------------------------------------------------- scene switching

  _switch(scene) {
    const c = this.ctx;
    const now = c.currentTime;
    const sting = STINGS.has(scene);
    const fadeOut = sting ? 0.6 : 1.5;
    const fadeIn = sting ? 0.12 : 1.5;
    const fade = (param, to, dur) => {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(to, now + dur);
    };
    if (this._music) {
      const M = this._music;
      fade(M.dry.gain, 0, fadeOut);
      fade(M.wet.gain, 0, fadeOut);
      M.queue.length = 0;
      this._retired.push({ at: now + fadeOut + 0.1, nodes: [M.dry, M.wet, ...M.strips] });
      this._music = null;
    }
    if (this._amb) {
      const A = this._amb;
      fade(A.bus.gain, 0, fadeOut);
      for (const s of A.sources) s.stop(now + fadeOut + 0.05);
      this._retired.push({ at: now + fadeOut + 0.1, nodes: A.nodes });
      this._amb = null;
    }
    const song = scene && SONGS[scene];
    if (song) {
      const dry = c.createGain();
      const wet = c.createGain();
      dry.connect(this._musicGain);
      wet.connect(this._musicVerb);
      for (const g of [dry.gain, wet.gain]) {
        g.setValueAtTime(0, now);
        g.linearRampToValueAtTime(song.level || 1, now + fadeIn);
      }
      this._music = { song, dry, wet, chans: {}, strips: [], queue: [], pos: 0, nextBarT: now + 0.08, done: false };
    }
    const amb = scene && AMB[scene];
    if (amb) this._startAmb(amb, now, fadeIn);
    this._pump();
  }

  _startAmb(def, now, fadeIn) {
    const c = this.ctx;
    const bus = c.createGain();
    bus.connect(this._ambGain);
    bus.gain.setValueAtTime(0, now);
    bus.gain.linearRampToValueAtTime(1, now + Math.max(fadeIn, 1.5));
    const A = { bus, nodes: [bus], sources: [], beds: [], events: [], nextGust: now + rnd(0.5, 2) };
    this._col = A.nodes;
    try {
      for (const b of def.beds) {
        const g = this._gn(null, b.g);
        const p = this._pan(bus);
        if (p.pan) p.pan.value = b.pan || 0;
        g.connect(p);
        const fl = this._f(b.type, b.f, b.q, g, now);
        const src = c.createBufferSource();
        src.buffer = b.crackle ? this._crackle : this._noise;
        src.loop = true;
        src.connect(fl);
        src.start(now, Math.random() * (src.buffer.duration - 0.1));
        A.nodes.push(src);
        A.sources.push(src);
        A.beds.push({ def: b, g, fl });
      }
    } finally {
      this._col = null;
    }
    for (const [fn, lo, hi] of def.events) A.events.push({ fn, lo, hi, next: now + rnd(lo * 0.5, hi) });
    this._amb = A;
  }

  _ambGusts(A, t) {
    for (const b of A.beds) {
      const gu = b.def.gust;
      if (!gu) continue;
      const tc = rnd(0.5, 1.4);
      b.fl.frequency.setTargetAtTime(rnd(gu[0], gu[1]), t, tc);
      b.g.gain.setTargetAtTime(b.def.g * rnd(gu[2], gu[3]), t, tc);
    }
  }

  _ambOut(A, t, end, pan) {
    this._col = [];
    const p = this._pan(A.bus);
    if (p.pan) p.pan.value = pan;
    return { p, done: (e) => this._sTrash.push({ st: t, end: (e || end) + 0.05, nodes: this._col }) };
  }

  _ambBird(A, t) {
    const n = 2 + ((Math.random() * 5) | 0);
    const base = rnd(2600, 4300);
    const { p, done } = this._ambOut(A, t, 0, rnd(-0.7, 0.7));
    const g = this._gn(p);
    const o = this._o("sine", base, t, 0, g);
    g.gain.setValueAtTime(0, t);
    let tk = t;
    const v = rnd(0.05, 0.12);
    const down = Math.random() < 0.5;
    for (let k = 0; k < n; k++) {
      const f0 = base * rnd(0.9, 1.15);
      o.frequency.setValueAtTime(f0, tk);
      o.frequency.exponentialRampToValueAtTime(f0 * (down ? rnd(0.7, 0.85) : rnd(1.15, 1.35)), tk + 0.05);
      g.gain.setValueAtTime(0, tk);
      g.gain.linearRampToValueAtTime(v, tk + 0.012);
      g.gain.linearRampToValueAtTime(0, tk + 0.055);
      tk += rnd(0.07, 0.12);
    }
    o.stop(tk + 0.05);
    done(tk + 0.05);
    this._col = null;
  }

  _ambCrackle(A, t) {
    const dur = rnd(0.25, 0.7);
    const { p, done } = this._ambOut(A, t, t + dur, rnd(-0.6, 0.6));
    const g = this._gn(p);
    const hp = this._f("highpass", 900, 0.5, g, t);
    const v = rnd(0.4, 1.1);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + 0.02);
    g.gain.setValueAtTime(v, t + dur - 0.05);
    g.gain.linearRampToValueAtTime(0, t + dur);
    const s = this.ctx.createBufferSource();
    s.buffer = this._crackle;
    s.playbackRate.value = rnd(0.8, 1.25);
    s.connect(hp);
    s.start(t, rnd(0, 5));
    s.stop(t + dur);
    this._keep(s);
    done();
    this._col = null;
  }

  _ambBoom(A, t) {
    const { p, done } = this._ambOut(A, t, t + 2.5, rnd(-0.3, 0.3));
    this._nb(p, t, { type: "lowpass", f: 140, q: 0.7, a: 0.4, peak: 1.6, tau: 0.5 });
    this._tone(p, t, { f: 46, f2: 30, sweep: 1.5, a: 0.3, peak: 0.5, tau: 0.45 });
    done(t + 4);
    this._col = null;
  }

  // ------------------------------------------------------------- scheduler

  _safePump() {
    try {
      if (this.ctx) this._pump();
    } catch (e) {
      this._col = null;
      this._fail(e);
    }
  }

  _pump() {
    const c = this.ctx;
    const now = c.currentTime;
    const h = now + this._lookahead;
    const M = this._music;
    if (M) {
      if (!M.done && M.nextBarT < now - 0.25) {
        // fell behind (hidden tab, long frame): resync on the next bar
        M.queue.length = 0;
        M.nextBarT = now + 0.05;
      }
      while (!M.done && M.nextBarT < h) this._genBar(M);
      while (M.queue.length && M.queue[0].t < h) {
        const e = M.queue.shift();
        if (e.t >= now - 0.02) this._play(M, e);
      }
    }
    const A = this._amb;
    if (A) {
      if (A.nextGust < now - 1) A.nextGust = now;
      while (A.nextGust < h) {
        this._ambGusts(A, A.nextGust);
        A.nextGust += rnd(1.5, 4);
      }
      for (const ev of A.events) {
        if (ev.next < now - 0.5) ev.next = now + rnd(0, ev.lo);
        while (ev.next < h) {
          if (this._busy(this._sTrash, ev.next) < MAX_SFX_VOICES * 0.5) this[ev.fn](A, Math.max(ev.next, now));
          ev.next += rnd(ev.lo, ev.hi);
        }
      }
    }
    if (this._retired.length) {
      this._retired = this._retired.filter((R) => {
        if (now < R.at) return true;
        for (const n of R.nodes) {
          try { n.disconnect(); } catch (_) { /* ignore */ }
        }
        return false;
      });
    }
    this._sweep(this._mTrash, now);
    this._sweep(this._sTrash, now);
  }

  _genBar(M) {
    const song = M.song;
    const nIntro = song.intro.length;
    let spec;
    let i = 0;
    let pass = 0;
    const intro = M.pos < nIntro;
    if (intro) {
      spec = song.intro[M.pos];
    } else {
      const k = M.pos - nIntro;
      if (!song.loop && k >= song.bars.length) {
        M.done = true;
        return;
      }
      i = k % song.bars.length;
      pass = Math.floor(k / song.bars.length);
      spec = song.bars[i];
    }
    const spb = 60 / song.bpm;
    const t0 = M.nextBarT;
    const A = {
      chords: spec.chords, mel: spec.mel, i, pass, intro, introIdx: M.pos, pos: M.pos, beats: song.beats,
      n: (inst, beat, beats, midi, vel) => M.queue.push({ t: t0 + beat * spb, d: beats * spb, inst, m: midi, v: vel }),
    };
    song.arrange(A);
    M.queue.sort((a, b) => a.t - b.t);
    M.nextBarT = t0 + song.beats * spb;
    M.pos++;
  }

  _chan(M, name) {
    let ch = M.chans[name];
    if (ch) return ch;
    const c = this.ctx;
    const cfg = CH[name] || { g: 0.5, p: 0, v: 0.3 };
    const g = c.createGain();
    g.gain.value = cfg.g;
    const p = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
    if (p.pan) p.pan.value = cfg.p;
    g.connect(p);
    p.connect(M.dry);
    M.strips.push(g, p);
    if (cfg.v) {
      const s = c.createGain();
      s.gain.value = cfg.v;
      p.connect(s);
      s.connect(M.wet);
      M.strips.push(s);
    }
    ch = M.chans[name] = g;
    return ch;
  }

  _play(M, e) {
    if (!PERC.has(e.inst) && this._busy(this._mTrash, e.t) > MAX_MUSIC_VOICES) return;
    const fn = INST[e.inst];
    if (!fn) return;
    this._col = [];
    try {
      const end = fn(this, this._chan(M, e.inst), e.t, mtof(e.m), e.d, e.v);
      this._mTrash.push({ st: e.t, end: end + 0.05, nodes: this._col });
    } finally {
      this._col = null;
    }
  }
}

/**
 * Render with an OfflineAudioContext (tests / tooling). Drives the real
 * look-ahead scheduler by suspending the render every `step` seconds.
 * @param {(s: Sound) => any} fn  called once after unlock, at t = 0
 * @param {number} seconds
 * @param {{sampleRate?: number, step?: number, events?: Array<[number, (s: Sound) => any]>}} [opts]
 *   events: [time, fn] pairs run at (step-aligned) render times
 * @returns {Promise<{buffer: AudioBuffer, sound: Sound}>}
 */
export async function renderOffline(fn, seconds = 3, opts = {}) {
  const sr = opts.sampleRate || 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
  const s = new Sound({ context: ctx });
  s.unlock();
  const step = opts.step || 0.1;
  const events = (opts.events || []).slice().sort((a, b) => a[0] - b[0]);
  if (fn) await fn(s);
  s.update(0);
  const n = Math.floor((seconds - 1e-6) / step);
  for (let k = 1; k <= n; k++) {
    const tt = k * step;
    ctx.suspend(tt).then(() => {
      while (events.length && events[0][0] <= tt + 1e-6) events.shift()[1](s);
      s.update(step);
      ctx.resume();
    });
  }
  const buffer = await ctx.startRendering();
  return { buffer, sound: s };
}
Sound.renderOffline = renderOffline;

// exposed for tests and tooling
export const _internals = { SONGS, SONG_DEFS, AMB, INST, parseMel, parseChord };
