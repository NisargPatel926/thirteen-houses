// World constants and the thirteen houses of the Proving.
// House symbols are the classical attributes of each Roman god.

export const WORLD_W = 480; // tiles (1 tile = 1 world unit)
export const WORLD_H = 368;
export const PX = 16; // texels per world unit
export const WATER_LEVEL = 0.3;

export const HOUSES = [
  { id: "mars", name: "Mars", hall: "Castra Martis", color: "#b3262a", dark: "#5c1014", sigil: "wolf", u: 0.5, v: 0.14, player: true },
  { id: "jupiter", name: "Jupiter", hall: "Thunder Crag", color: "#2f4f9a", dark: "#16244a", sigil: "bolt", u: 0.27, v: 0.25 },
  { id: "minerva", name: "Minerva", hall: "Owlwatch", color: "#6b3c94", dark: "#2f1846", sigil: "owl", u: 0.73, v: 0.22 },
  { id: "mercury", name: "Mercury", hall: "Wingport", color: "#7fa3c4", dark: "#34506a", sigil: "caduceus", u: 0.11, v: 0.46 },
  { id: "juno", name: "Juno", hall: "Peacock Court", color: "#2e7a5c", dark: "#123a2a", sigil: "peacock", u: 0.41, v: 0.42 },
  { id: "ceres", name: "Ceres", hall: "Granary Keep", color: "#6f9a3a", dark: "#33481a", sigil: "wheat", u: 0.59, v: 0.42 },
  { id: "diana", name: "Diana", hall: "Stag Hollow", color: "#3d6b34", dark: "#1a3216", sigil: "stag", u: 0.74, v: 0.40 },
  { id: "bacchus", name: "Bacchus", hall: "The Vinehall", color: "#7a9a2e", dark: "#3a4a12", sigil: "grapes", u: 0.50, v: 0.56 },
  { id: "vulcan", name: "Vulcan", hall: "The Anvil", color: "#8a5a32", dark: "#3e2412", sigil: "hammer", u: 0.40, v: 0.645 },
  { id: "apollo", name: "Apollo", hall: "Sunspire", color: "#d9a92a", dark: "#6a4c0e", sigil: "bow", u: 0.83, v: 0.68 },
  { id: "neptune", name: "Neptune", hall: "Tidegate", color: "#244f86", dark: "#0f2440", sigil: "trident", u: 0.93, v: 0.6 },
  { id: "pluto", name: "Pluto", hall: "The Deep Door", color: "#2a2a2e", dark: "#0c0c0e", sigil: "cypress", u: 0.39, v: 0.8 },
  { id: "venus", name: "Venus", hall: "Dovecote", color: "#a9c6dc", dark: "#4a6478", sigil: "dove", u: 0.69, v: 0.9 },
];

export const PLAYER = {
  name: "Kael",
  house: "mars",
  walkSpeed: 4.2,
  sprintSpeed: 7.6,
  maxHp: 100,
  maxStamina: 100,
  sprintDrain: 24, // per second
  staminaRegen: 18, // per second, after a short pause
  staminaDelay: 0.6,
  // battle
  level: 1,
  atk: 12, // includes the sickle
  def: 4,
  spd: 8,
  encounterEvery: [7, 18], // tiles walked through tall grass between wild encounters (random in this range)
};

/** Experience needed to go from this level to the next. */
export const xpToNext = (level) => Math.round(24 * level ** 1.45);

export const CAMERA = {
  fov: 20, // a long lens: nearly orthographic, like looking down on a model
  pitchDeg: 48, // a high overhead view over the diorama
  yawDeg: 35, // turned off north, so walls, rivers and roads run diagonally across the screen
  viewH: 25, // world units visible top to bottom at the focus distance
  hudH: 240, // a fight's effects and moves are laid out on a screen this many units tall
  maxPixels: 2560 * 1440, // render resolution cap (device pixels), for slow GPUs
};
