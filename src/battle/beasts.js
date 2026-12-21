// The wild beasts of the valley: stats, where they live, and the model each one wears in a fight (see
// entities/models.js: a body shape and a six-colour coat; recoloured kinds share a shape). Their portraits are
// in public/models/portraits, named after the kind.

import { B } from "../world/heightmap.js";

// ---- roster ------------------------------------------------------------------------------------------

// coats, darkest first (the same as RAMPS in tools/blender/creatures.py, which paints the portraits)
const R = {
  boar: ["#1c1210", "#382420", "#58392a", "#7a5238", "#9c7048", "#bd9464"],
  ashhog: ["#0a080a", "#161216", "#262024", "#3a2c2a", "#8a4422", "#f07c2a"],
  wolf: ["#17161c", "#2c2a30", "#4a4648", "#6c6662", "#958c82", "#c4b8a8"],
  frostwolf: ["#364254", "#566678", "#7e8fa2", "#a8b6c4", "#d0dae2", "#f2f6f8"],
  lynx: ["#2a1a12", "#50341f", "#7c5230", "#a47844", "#c89e66", "#eacfa0"],
  sandlynx: ["#4a2a16", "#74441f", "#a0662e", "#c88a40", "#e4b060", "#f8dca0"],
  bear: ["#120c0a", "#261a16", "#402a20", "#5c3e2c", "#7a563c", "#9a7450"],
  snowbear: ["#6a6a74", "#8e8e96", "#b0b0b4", "#ccccca", "#e4e2dc", "#f8f6f0"],
  ram: ["#5a5048", "#7e7468", "#a4988a", "#c6bbaa", "#e0d6c6", "#f4eee2"],
  scorpion: ["#1a0c0a", "#3a1812", "#5e281a", "#8a4024", "#b4622e", "#d88c44"],
  cinderscorp: ["#0a080c", "#19141a", "#2a2026", "#46292a", "#7a3a24", "#d06a28"],
};

/** Each kind: stats at level 1, guard (break shield) points, experience, its model and what its attack is called. */
export const BEASTS = {
  boar: { name: "Boar", plural: "boars", hp: 30, atk: 8, def: 3, spd: 5, guard: 2, xp: 10, model: ["boar", R.boar], verb: "gores" },
  ashhog: { name: "Cinderhog", plural: "cinderhogs", hp: 36, atk: 10, def: 4, spd: 5, guard: 3, xp: 15, model: ["boar", R.ashhog, { eye: "#ff8a30" }], verb: "gores" },
  wolf: { name: "Wolf", plural: "wolves", hp: 24, atk: 8, def: 2, spd: 9, guard: 2, xp: 12, model: ["wolf", R.wolf], verb: "bites" },
  frostwolf: { name: "Frost wolf", plural: "frost wolves", hp: 30, atk: 10, def: 3, spd: 10, guard: 2, xp: 16, model: ["wolf", R.frostwolf, { eye: "#8ad8ff" }], verb: "bites" },
  lynx: { name: "Lynx", plural: "lynxes", hp: 22, atk: 10, def: 2, spd: 12, guard: 1, xp: 14, model: ["lynx", R.lynx], verb: "claws" },
  sandlynx: { name: "Dune lynx", plural: "dune lynxes", hp: 26, atk: 11, def: 2, spd: 12, guard: 2, xp: 17, model: ["lynx", R.sandlynx], verb: "claws" },
  bear: { name: "Bear", plural: "bears", hp: 60, atk: 13, def: 5, spd: 3, guard: 4, xp: 30, model: ["bear", R.bear], verb: "mauls" },
  snowbear: { name: "Ice bear", plural: "ice bears", hp: 70, atk: 14, def: 6, spd: 3, guard: 4, xp: 36, model: ["bear", R.snowbear], verb: "mauls" },
  ram: { name: "Crag ram", plural: "crag rams", hp: 32, atk: 9, def: 5, spd: 6, guard: 3, xp: 15, model: ["ram", R.ram], verb: "rams" },
  scorpion: { name: "Scorpion", plural: "scorpions", hp: 28, atk: 10, def: 6, spd: 7, guard: 3, xp: 18, model: ["scorpion", R.scorpion], verb: "stings" },
  cinderscorp: { name: "Ash scorpion", plural: "ash scorpions", hp: 32, atk: 11, def: 7, spd: 7, guard: 3, xp: 22, model: ["scorpion", R.cinderscorp], verb: "stings" },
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

export function makeBeast(kind, level = 1) {
  const b = BEASTS[kind];
  const s = 1 + 0.18 * (level - 1);
  return {
    kind, level, name: b.name, plural: b.plural, verb: b.verb,
    maxHp: Math.round(b.hp * s), hp: Math.round(b.hp * s),
    atk: Math.round(b.atk * s), def: Math.round(b.def * (1 + 0.1 * (level - 1))), spd: b.spd + Math.floor(level / 3),
    guard: b.guard, maxGuard: b.guard, broken: 0,
    xp: Math.round(b.xp * s),
    model: b.model,
  };
}
