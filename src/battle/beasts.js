// The wild beasts of the valley: stats, where they live, and the 3D model each one wears in a fight (see
// entities/models.js: a body shape and a six-colour ramp; recoloured kinds share a shape). The painted
// side-on sprites in ./art/ are kept for the small portraits in the turn-order bar.

import { B } from "../world/heightmap.js";
import { draw as boar } from "./art/boar.js";
import { draw as wolf } from "./art/wolf.js";
import { draw as lynx } from "./art/lynx.js";
import { draw as bear } from "./art/bear.js";
import { draw as ram } from "./art/ram.js";
import { draw as scorpion } from "./art/scorpion.js";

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
  boar: { name: "BOAR", hp: 30, atk: 8, def: 3, spd: 5, guard: 2, xp: 10, art: () => boar(R.boar), model: ["boar", R.boar], verb: "GORES" },
  ashhog: { name: "CINDERHOG", hp: 36, atk: 10, def: 4, spd: 5, guard: 3, xp: 15, art: () => boar(R.ashhog), model: ["boar", R.ashhog, { eye: "#ff8a30" }], verb: "GORES" },
  wolf: { name: "WOLF", hp: 24, atk: 8, def: 2, spd: 9, guard: 2, xp: 12, art: () => wolf(R.wolf), model: ["wolf", R.wolf], verb: "BITES" },
  frostwolf: { name: "FROST WOLF", hp: 30, atk: 10, def: 3, spd: 10, guard: 2, xp: 16, art: () => wolf(R.frostwolf), model: ["wolf", R.frostwolf, { eye: "#8ad8ff" }], verb: "BITES" },
  lynx: { name: "LYNX", hp: 22, atk: 10, def: 2, spd: 12, guard: 1, xp: 14, art: () => lynx(R.lynx), model: ["lynx", R.lynx], verb: "CLAWS" },
  sandlynx: { name: "DUNE LYNX", hp: 26, atk: 11, def: 2, spd: 12, guard: 2, xp: 17, art: () => lynx(R.sandlynx, "#5e2a14"), model: ["lynx", R.sandlynx], verb: "CLAWS" },
  bear: { name: "BEAR", hp: 60, atk: 13, def: 5, spd: 3, guard: 4, xp: 30, art: () => bear(R.bear), model: ["bear", R.bear], verb: "MAULS" },
  snowbear: { name: "ICE BEAR", hp: 70, atk: 14, def: 6, spd: 3, guard: 4, xp: 36, art: () => bear(R.snowbear), model: ["bear", R.snowbear], verb: "MAULS" },
  ram: { name: "CRAG RAM", hp: 32, atk: 9, def: 5, spd: 6, guard: 3, xp: 15, art: () => ram(R.wool), model: ["ram", R.wool], verb: "RAMS" },
  scorpion: { name: "SCORPION", hp: 28, atk: 10, def: 6, spd: 7, guard: 3, xp: 18, art: () => scorpion(R.scorpion), model: ["scorpion", R.scorpion], verb: "STINGS" },
  cinderscorp: { name: "ASH SCORPION", hp: 32, atk: 11, def: 7, spd: 7, guard: 3, xp: 22, art: () => scorpion(R.cinder), model: ["scorpion", R.cinder], verb: "STINGS" },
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
    model: b.model,
  };
}
