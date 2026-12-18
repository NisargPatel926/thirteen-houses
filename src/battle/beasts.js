// The wild beasts of the valley: stats, where they live, and their battle sprites, painted in code side-on
// and facing right (toward Kael). Bodies are unions of shaded ellipses lit from the upper left with ordered
// dithering, then legs, faces, tusks, horns, stripes and a dark outline.

import { Pix } from "../world/textures.js";
import { B } from "../world/heightmap.js";
import { hash2 } from "../util/rng.js";

const INK = "#120a0c";
const BAYER = [0, 0.5, 0.75, 0.25];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Union of ellipses [cx, cy, rx, ry], each pixel shaded by its own ellipse's surface facing. */
function body(p, parts, ramp, seed = 1, fur = 0.12) {
  const n = ramp.length;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [cx, cy, rx, ry] of parts) {
    x0 = Math.min(x0, cx - rx); x1 = Math.max(x1, cx + rx);
    y0 = Math.min(y0, cy - ry); y1 = Math.max(y1, cy + ry);
  }
  for (let y = Math.floor(y0); y <= y1; y++)
    for (let x = Math.floor(x0); x <= x1; x++) {
      let best = null;
      for (const [cx, cy, rx, ry] of parts) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        const d = dx * dx + dy * dy;
        if (d <= 1 && (!best || d < best.d)) best = { d, dx, dy };
      }
      if (!best) continue;
      let lit = 0.55 - best.dy * 0.45 - best.dx * 0.18 - best.d * 0.18;
      lit += (hash2(x, y >> 1, seed) - 0.5) * fur;
      const k = clamp(Math.floor(lit * (n - 1) + BAYER[(y & 1) * 2 + (x & 1)]), 0, n - 1);
      p.set(x, y, ramp[k]);
    }
}

function leg(p, x, y, len, w, ramp, hoof) {
  for (let j = 0; j < len; j++)
    for (let i = 0; i < w; i++) p.set(x + i, y + j, ramp[i === 0 ? 2 : i === w - 1 ? 0 : 1]);
  if (hoof) for (let i = 0; i < w; i++) p.set(x + i, y + len - 1, hoof);
}

function eye(p, x, y, glint = "#f4e6c8") {
  p.set(x, y, INK);
  p.set(x, y + 1, INK);
  p.set(x + 1, y, glint);
}

// ---- the beasts --------------------------------------------------------------------------------------

function boar(ramp) {
  const p = new Pix(40, 28);
  const legs = ramp.slice(0, 3);
  leg(p, 9, 17, 9, 3, legs, INK); leg(p, 14, 18, 8, 3, legs, INK);
  leg(p, 25, 18, 8, 3, legs, INK); leg(p, 29, 17, 9, 3, legs, INK);
  body(p, [[19, 13, 13, 8], [31, 14, 6, 6], [36, 16, 3, 3]], ramp, 3, 0.2);
  // bristly ridge
  for (let x = 9; x < 30; x += 2) p.set(x, 5 + (x % 4 === 1 ? 0 : 1), ramp[0]);
  p.set(38, 16, ramp[0]); p.set(38, 17, ramp[0]); // snout
  p.set(36, 18, "#f4ead2"); p.set(37, 17, "#f4ead2"); p.set(37, 16, "#ffffff"); // tusk
  eye(p, 33, 11, "#e86a4a");
  p.set(29, 8, ramp[1]); p.set(30, 7, ramp[2]); p.set(30, 8, ramp[1]); // ear
  p.set(5, 10, ramp[1]); p.set(4, 9, ramp[1]); // tail
  p.outline(0, 0, 40, 28, INK);
  return p.flush();
}

function wolf(ramp) {
  const p = new Pix(42, 30);
  const legs = ramp.slice(0, 4).filter((_, i) => i > 0);
  leg(p, 10, 18, 10, 2, legs); leg(p, 14, 19, 9, 2, legs);
  leg(p, 27, 19, 9, 2, legs); leg(p, 31, 18, 10, 2, legs);
  // tail swept back and down
  body(p, [[6, 14, 5, 2.5], [3, 17, 3, 3]], ramp, 7, 0.25);
  body(p, [[19, 14, 11, 6], [29, 12, 6, 6.5], [34, 9, 5, 4.5], [39, 11, 3.5, 2.5]], ramp, 5, 0.22);
  // ears
  for (const [x, y] of [[33, 3], [34, 2], [33, 4], [34, 4], [35, 3]]) p.set(x, y, ramp[2]);
  p.set(34, 1, ramp[3]);
  eye(p, 36, 8, "#f0c84a");
  p.set(41, 10, INK); // nose
  for (let x = 37; x < 41; x++) p.set(x, 13, ramp[0]); // jaw line
  p.set(39, 14, "#f4ead2");
  p.outline(0, 0, 42, 30, INK);
  return p.flush();
}

function lynx(ramp, spot = "#2a1a14") {
  const p = new Pix(38, 28);
  const legs = ramp.slice(1, 4);
  leg(p, 9, 17, 9, 3, legs); leg(p, 13, 18, 8, 3, legs);
  leg(p, 24, 18, 8, 3, legs); leg(p, 28, 17, 9, 3, legs);
  body(p, [[17, 13, 11, 6], [29, 11, 5.5, 5.5]], ramp, 9, 0.12);
  p.set(5, 10, ramp[3]); p.set(6, 10, ramp[3]); p.set(4, 9, INK); p.set(5, 9, INK); // stub tail, black tip
  // spots
  for (let k = 0; k < 9; k++) {
    const x = 9 + ((k * 7) % 17), y = 10 + ((k * 5) % 6);
    p.set(x, y, spot);
  }
  // tufted ears
  p.set(27, 4, ramp[2]); p.set(27, 5, ramp[2]); p.set(28, 5, ramp[2]); p.set(27, 3, INK); p.set(27, 2, INK);
  p.set(31, 4, ramp[2]); p.set(31, 5, ramp[2]); p.set(30, 5, ramp[2]); p.set(31, 3, INK); p.set(31, 2, INK);
  eye(p, 31, 9, "#b8e04a");
  p.set(35, 12, INK);
  // cheek ruff
  p.set(33, 14, ramp[4] ?? ramp[3]); p.set(34, 15, ramp[4] ?? ramp[3]); p.set(32, 15, ramp[3]);
  p.outline(0, 0, 38, 28, INK);
  return p.flush();
}

function bear(ramp) {
  const p = new Pix(50, 40);
  const legs = ramp.slice(0, 3);
  leg(p, 10, 26, 11, 5, legs, INK); leg(p, 17, 27, 10, 5, legs, INK);
  leg(p, 31, 27, 10, 5, legs, INK); leg(p, 38, 26, 11, 5, legs, INK);
  body(p, [[24, 19, 17, 11], [15, 16, 9, 9], [39, 18, 7, 7], [45, 20, 3.5, 3]], ramp, 11, 0.24);
  p.set(38, 9, ramp[2]); p.set(39, 9, ramp[2]); p.set(38, 10, ramp[1]); p.set(39, 10, ramp[3]); // ear
  eye(p, 42, 15, "#e8a040");
  p.set(48, 19, INK); p.set(48, 20, INK);
  for (const x of [12, 19, 33, 40]) { p.set(x, 36, "#e8dcc4"); p.set(x + 2, 36, "#e8dcc4"); } // claws
  p.outline(0, 0, 50, 40, INK);
  return p.flush();
}

function ram(ramp, horn = ["#3a2a1e", "#6a5040", "#9a8064", "#c8b08c"]) {
  const p = new Pix(40, 32);
  const legs = ["#2a2026", "#3c3038", "#54464c"];
  leg(p, 10, 20, 10, 3, legs, INK); leg(p, 14, 21, 9, 3, legs, INK);
  leg(p, 25, 21, 9, 3, legs, INK); leg(p, 29, 20, 10, 3, legs, INK);
  // woolly body: lumpy cloud
  body(p, [[19, 16, 12, 7], [12, 13, 6, 5], [20, 11, 7, 5], [27, 13, 6, 5], [14, 19, 6, 4], [25, 19, 6, 4]], ramp, 13, 0.3);
  body(p, [[33, 14, 4.5, 5.5], [36, 17, 3, 3]], ["#2a2026", "#3c3038", "#54464c", "#6a5c62"], 14, 0.1);
  // curled horn
  const H = [[31, 9], [30, 8], [30, 7], [31, 6], [32, 5], [34, 5], [35, 6], [36, 7], [36, 9], [35, 10], [34, 10], [33, 9], [33, 8]];
  H.forEach(([x, y], k) => { p.set(x, y, horn[k % 3 === 0 ? 3 : 2]); p.set(x, y + 1, horn[1]); });
  eye(p, 35, 13, "#e8c04a");
  p.set(38, 18, INK);
  p.outline(0, 0, 40, 32, INK);
  return p.flush();
}

function scorpion(ramp) {
  const p = new Pix(44, 30);
  const dark = ramp.slice(0, 3);
  // legs: little bent spikes along the belly
  for (let k = 0; k < 4; k++) {
    const x = 14 + k * 4;
    p.set(x, 21, dark[1]); p.set(x - 1, 22, dark[1]); p.set(x - 2, 23, dark[0]); p.set(x - 2, 24, INK);
    p.set(x + 1, 21, dark[2]); p.set(x + 2, 22, dark[1]); p.set(x + 3, 23, dark[0]); p.set(x + 3, 24, INK);
  }
  // segmented tail curling up over the back, ending in the sting
  const tail = [[10, 18, 3.5], [7, 15, 3.2], [6, 11, 3], [8, 7, 2.8], [12, 5, 2.6], [16, 5, 2.3]];
  body(p, tail.map(([x, y, r]) => [x, y, r, r]), ramp, 17, 0.08);
  p.set(19, 6, "#f0d88a"); p.set(20, 7, "#f0d88a"); p.set(21, 8, INK); // sting
  body(p, [[21, 19, 9, 4], [29, 18, 5, 3.5]], ramp, 15, 0.08);
  // segment lines
  for (const x of [15, 19, 23, 27]) for (let y = 16; y < 22; y++) if (p.get(x, y)) p.set(x, y, ramp[1]);
  // pincers
  body(p, [[36, 15, 3, 2], [40, 13, 3.5, 2.5], [40, 19, 3.5, 2.5]], ramp, 19, 0.08);
  p.set(43, 16, null); p.set(42, 16, INK);
  eye(p, 32, 15, "#ff6a4a");
  p.outline(0, 0, 44, 30, INK);
  return p.flush();
}

// ---- roster ------------------------------------------------------------------------------------------

const R = {
  boar: ["#1e1216", "#3a2420", "#5a3a2c", "#7a5038", "#9a6a46", "#b88658"],
  ashhog: ["#100c10", "#221a1e", "#3a2a2a", "#583a30", "#8a4a2a", "#d0702c"],
  wolf: ["#16141e", "#2a2832", "#44404a", "#625c62", "#86807e", "#b0a89e"],
  frostwolf: ["#2a3448", "#46566c", "#6a7c92", "#94a6b8", "#c0ced8", "#eaf0f4"],
  lynx: ["#2a1a14", "#4a3020", "#6e4a2c", "#946a3c", "#bc9054", "#dcb878"],
  sandlynx: ["#3a2014", "#5e341c", "#8a5228", "#b47636", "#d89c4e", "#f0c47a"],
  bear: ["#120c0c", "#24181a", "#3a2622", "#56382c", "#744c38", "#946648"],
  snowbear: ["#3a4050", "#5a6272", "#828a98", "#aab2bc", "#d0d6dc", "#f2f4f6"],
  wool: ["#6a6058", "#8a8076", "#aaa094", "#c8bfb2", "#e2dacc", "#f6f0e4"],
  scorpion: ["#1a0c0c", "#3a1614", "#5e221a", "#8a3420", "#b4502a", "#d8783a"],
  cinder: ["#0c0a0e", "#1c161c", "#2e2228", "#4a2c2a", "#7a3a24", "#c86a2a"],
};

/** Each kind: stats at level 1, guard (break shield) points, XP, its art and where it lives. */
export const BEASTS = {
  boar: { name: "BOAR", hp: 30, atk: 8, def: 3, spd: 5, guard: 2, xp: 10, art: () => boar(R.boar), verb: "GORES" },
  ashhog: { name: "CINDERHOG", hp: 36, atk: 10, def: 4, spd: 5, guard: 3, xp: 15, art: () => boar(R.ashhog), verb: "GORES" },
  wolf: { name: "WOLF", hp: 24, atk: 8, def: 2, spd: 9, guard: 2, xp: 12, art: () => wolf(R.wolf), verb: "BITES" },
  frostwolf: { name: "FROST WOLF", hp: 30, atk: 10, def: 3, spd: 10, guard: 2, xp: 16, art: () => wolf(R.frostwolf), verb: "BITES" },
  lynx: { name: "LYNX", hp: 22, atk: 10, def: 2, spd: 12, guard: 1, xp: 14, art: () => lynx(R.lynx), verb: "CLAWS" },
  sandlynx: { name: "DUNE LYNX", hp: 26, atk: 11, def: 2, spd: 12, guard: 2, xp: 17, art: () => lynx(R.sandlynx, "#5e2a14"), verb: "CLAWS" },
  bear: { name: "BEAR", hp: 60, atk: 13, def: 5, spd: 3, guard: 4, xp: 30, art: () => bear(R.bear), verb: "MAULS" },
  snowbear: { name: "ICE BEAR", hp: 70, atk: 14, def: 6, spd: 3, guard: 4, xp: 36, art: () => bear(R.snowbear), verb: "MAULS" },
  ram: { name: "CRAG RAM", hp: 32, atk: 9, def: 5, spd: 6, guard: 3, xp: 15, art: () => ram(R.wool), verb: "RAMS" },
  scorpion: { name: "SCORPION", hp: 28, atk: 10, def: 6, spd: 7, guard: 3, xp: 18, art: () => scorpion(R.scorpion), verb: "STINGS" },
  cinderscorp: { name: "ASH SCORPION", hp: 32, atk: 11, def: 7, spd: 7, guard: 3, xp: 22, art: () => scorpion(R.cinder), verb: "STINGS" },
};

// who lives where: [kind, weight]
const TABLE = {
  [B.TEMPERATE]: [["boar", 4], ["wolf", 3], ["lynx", 1], ["bear", 0.6], ["ram", 0.6]],
  [B.FOREST]: [["lynx", 3], ["bear", 1.5], ["wolf", 2], ["boar", 2]],
  [B.COLD]: [["frostwolf", 4], ["ram", 3], ["snowbear", 1]],
  [B.SNOW]: [["frostwolf", 3], ["ram", 3], ["snowbear", 1.5]],
  [B.ASH]: [["ashhog", 3], ["cinderscorp", 3], ["wolf", 1]],
  [B.DESERT]: [["scorpion", 4], ["sandlynx", 3]],
};

function pick(list, r) {
  const total = list.reduce((a, [, w]) => a + w, 0);
  let x = r * total;
  for (const [k, w] of list) if ((x -= w) <= 0) return k;
  return list[0][0];
}

/** A pack of one to three beasts for this ground; tougher the farther from House Mars. */
export function rollEncounter(biome, forested, distFromHome, rnd = Math.random) {
  const table = forested && biome === B.TEMPERATE ? TABLE[B.FOREST] : TABLE[biome] ?? TABLE[B.TEMPERATE];
  const level = 1 + Math.floor(distFromHome / 70 + rnd() * 1.2);
  const first = pick(table, rnd());
  const n = BEASTS[first].hp >= 60 ? 1 : rnd() < 0.45 ? 1 : rnd() < 0.7 ? 2 : 3;
  const pack = [first];
  for (let k = 1; k < n; k++) pack.push(rnd() < 0.6 ? first : pick(table, rnd()));
  return pack.map((kind) => makeBeast(kind, level));
}

const ART = {};
export function makeBeast(kind, level = 1) {
  const b = BEASTS[kind];
  const s = 1 + 0.18 * (level - 1);
  ART[kind] ??= b.art();
  return {
    kind, level, name: b.name, verb: b.verb,
    maxHp: Math.round(b.hp * s), hp: Math.round(b.hp * s),
    atk: Math.round(b.atk * s), def: Math.round(b.def * (1 + 0.1 * (level - 1))), spd: b.spd + Math.floor(level / 3),
    guard: b.guard, maxGuard: b.guard, broken: 0,
    xp: Math.round(b.xp * s),
    art: ART[kind],
  };
}
