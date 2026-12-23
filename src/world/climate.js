// The look of each part of the valley: sunlight, sky fill, haze, water and colour grade. Each region is
// lit like its own little stage (golden autumn, blazing dunes, lilac snow, lava dusk, moonlit wood) and the
// looks blend into each other over a couple of dozen tiles as Kael walks between them.

import * as THREE from "three";
import { B, nightAt, woodAt } from "./heightmap.js";

export const LOOKS = {
  // golden afternoon over olive meadows, teal rivers
  autumn: {
    sun: "#ffecc8", sunK: 3.5, sky: "#b4c4e8", ground: "#6e6a3c", hemiK: 1.25, haze: "#c8bc78",
    shallow: "#3f9a84", deep: "#0c4746", low: [0.95, 0.95, 0.98], high: [1.04, 1.0, 0.88], sat: 1.16, exposure: 1.04, vignette: 0.42,
  },
  // Diana's wood: a greener, dimmer light, slate water
  wood: {
    sun: "#ffd898", sunK: 2.7, sky: "#90a8c0", ground: "#4a5a34", hemiK: 0.95, haze: "#5e7258",
    shallow: "#2e6a66", deep: "#0a2e38", low: [0.88, 0.98, 1.0], high: [1.04, 1.0, 0.86], sat: 1.12, exposure: 0.98, vignette: 0.55,
  },
  // lilac snow: a low cool sun, blue-violet shadows, deep blue water
  winter: {
    sun: "#fff0e0", sunK: 2.9, sky: "#a0b0f0", ground: "#c8b8c8", hemiK: 1.15, haze: "#e4d6ea",
    shallow: "#3a7fae", deep: "#0c3364", low: [0.92, 0.94, 1.1], high: [1.02, 1.0, 1.01], sat: 1.12, exposure: 0.9, vignette: 0.34,
  },
  // the dunes: hard yellow light, emerald water
  oasis: {
    sun: "#ffeec0", sunK: 3.4, sky: "#c8c0a4", ground: "#b07a2a", hemiK: 1.15, haze: "#ecc058",
    shallow: "#46bc90", deep: "#0f7a62", low: [0.98, 0.95, 0.92], high: [1.04, 1.01, 0.82], sat: 1.16, exposure: 0.98, vignette: 0.36,
  },
  // the lava fields: maroon dusk lit from below
  lava: {
    sun: "#ff9a8c", sunK: 2.2, sky: "#8a5aa8", ground: "#c0402a", hemiK: 1.7, haze: "#4a1c30",
    shallow: "#5a3a4a", deep: "#20101c", low: [1.04, 0.88, 1.08], high: [1.1, 0.95, 0.88], sat: 1.28, exposure: 1.05, vignette: 0.6,
  },
  // Pluto's country: moonlight, and every flame a pool of gold
  night: {
    sun: "#7088ff", sunK: 2.6, sky: "#5a6cf4", ground: "#343a90", hemiK: 2.5, haze: "#141a50",
    shallow: "#22408c", deep: "#0a1440", low: [0.72, 0.8, 1.45], high: [0.98, 0.94, 1.06], sat: 1.1, exposure: 1.02, vignette: 0.7,
  },
};
const OF_BIOME = { [B.TEMPERATE]: "autumn", [B.FOREST]: "wood", [B.COLD]: "winter", [B.SNOW]: "winter", [B.ASH]: "lava", [B.DESERT]: "oasis" };
const COLOURS = ["sun", "sky", "ground", "haze", "shallow", "deep"];
const NUMBERS = ["sunK", "hemiK", "sat", "exposure", "vignette"];
for (const L of Object.values(LOOKS)) for (const c of COLOURS) L[c] = new THREE.Color(L[c]);

/** How much of each look applies at a point: { autumn: 0.7, winter: 0.3, ... }, summing to 1. */
export function lookWeights(map, x, z) {
  const w = {};
  let n = 0;
  for (let dj = -2; dj <= 2; dj++)
    for (let di = -2; di <= 2; di++) {
      const i = Math.floor(x + di * 5), j = Math.floor(z + dj * 5);
      if (!map.inside(i, j)) continue;
      const k = OF_BIOME[map.biome[map.idx(i, j)]];
      w[k] = (w[k] ?? 0) + 1;
      n++;
    }
  const u = x / map.W, v = z / map.H, night = nightAt(u, v), wood = woodAt(u, v) * (1 - night);
  for (const k of Object.keys(w)) w[k] = (w[k] / n) * (k === "autumn" ? 1 - wood : 1) * (1 - night);
  if (night) w.night = night;
  const sum = Object.values(w).reduce((a, b) => a + b, 0);
  if (wood && sum < 1) w.wood = (w.wood ?? 0) + 1 - sum;
  return w;
}

export class Climate {
  constructor(map) {
    this.map = map;
    this.now = null;
  }

  /** Ease toward the look at (x, z). `cut`: jump straight to it. Returns the blended look. */
  update(dt, x, z, cut = false) {
    const w = lookWeights(this.map, x, z);
    const goal = { low: new THREE.Vector3(), high: new THREE.Vector3() };
    for (const c of COLOURS) goal[c] = new THREE.Color(0, 0, 0);
    for (const n of NUMBERS) goal[n] = 0;
    let total = 0;
    for (const [k, a] of Object.entries(w)) {
      const L = LOOKS[k];
      total += a;
      for (const c of COLOURS) { goal[c].r += L[c].r * a; goal[c].g += L[c].g * a; goal[c].b += L[c].b * a; }
      for (const n of NUMBERS) goal[n] += L[n] * a;
      for (const g of ["low", "high"]) goal[g].x += L[g][0] * a, goal[g].y += L[g][1] * a, goal[g].z += L[g][2] * a;
    }
    if (total <= 0) return this.now;
    for (const c of COLOURS) goal[c].multiplyScalar(1 / total);
    for (const n of NUMBERS) goal[n] /= total;
    goal.low.multiplyScalar(1 / total);
    goal.high.multiplyScalar(1 / total);
    if (!this.now || cut) return (this.now = goal);
    const k = 1 - Math.exp(-dt * 1.6), N = this.now;
    for (const c of COLOURS) N[c].lerp(goal[c], k);
    for (const n of NUMBERS) N[n] += (goal[n] - N[n]) * k;
    N.low.lerp(goal.low, k);
    N.high.lerp(goal.high, k);
    return N;
  }
}
