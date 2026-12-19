// Pixel-art helpers for the sprites drawn in code (banners, sigils, battle art), and the stone colour
// ramps of the strongholds.

import * as THREE from "three";

export function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function pixelTexture(c, repeat = false) {
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Pixel painter over ImageData with hex colors.
export class Pix {
  constructor(w, h) {
    this.c = canvas(w, h);
    this.w = w;
    this.h = h;
    this.ctx = this.c.getContext("2d");
    this.img = this.ctx.createImageData(w, h);
    this.d = this.img.data;
  }
  set(x, y, col) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || !col) return;
    const n = typeof col === "string" ? hexToRgb(col) : col;
    const k = (y * this.w + x) * 4;
    this.d[k] = n[0]; this.d[k + 1] = n[1]; this.d[k + 2] = n[2]; this.d[k + 3] = n[3] ?? 255;
  }
  get(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    const k = (y * this.w + x) * 4;
    return this.d[k + 3] ? [this.d[k], this.d[k + 1], this.d[k + 2], this.d[k + 3]] : null;
  }
  rect(x, y, w, h, col) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, col);
  }
  // draw a picture from strings with a palette; "." is transparent
  rows(x, y, rows, pal) {
    rows.forEach((r, j) => [...r].forEach((ch, i) => ch !== "." && pal[ch] && this.set(x + i, y + j, pal[ch])));
  }
  // dark outline around everything opaque inside a box
  outline(x0, y0, w, h, col) {
    const add = [];
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) {
        if (this.get(x, y)) continue;
        if (this.get(x + 1, y) || this.get(x - 1, y) || this.get(x, y + 1) || this.get(x, y - 1)) add.push([x, y]);
      }
    for (const [x, y] of add) if (x >= x0 && y >= y0 && x < x0 + w && y < y0 + h) this.set(x, y, col);
  }
  flush() {
    this.ctx.putImageData(this.img, 0, 0);
    return this.c;
  }
}

const cache = new Map();
export function hexToRgb(h) {
  let v = cache.get(h);
  if (v) return v;
  let s = h.slice(1);
  if (s.length === 3) s = [...s].map((c) => c + c).join("");
  v = [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16), 255];
  cache.set(h, v);
  return v;
}

// Stone colour ramps for the strongholds, dark to light: the Blender wall and flagstone textures are
// tinted to these (world/buildMats.js).
export const STONES = {
  sandstone: STONE_DEFAULT(),
  granite: ["#2a2e38", "#3e4452", "#525a6a", "#687284", "#7e889a", "#96a0b0"],
  pale: ["#4a4450", "#686070", "#847c8c", "#a098a8", "#bab2c0", "#d2cad6"],
  white: ["#6a6660", "#8c8880", "#aaa69c", "#c4c0b4", "#dad6cc", "#eeeae2"],
  marble: ["#4a5a52", "#66786e", "#82948a", "#9eb0a4", "#b8c8bc", "#d0ded4"],
  terracotta: ["#5a2e1e", "#7a4028", "#965234", "#b06844", "#c88058", "#dc9a72"],
  basalt: ["#141218", "#22202a", "#302e38", "#403c48", "#524e5a", "#66606c"],
  gold: ["#6a4a1a", "#8a6424", "#aa8030", "#c69c40", "#dcb858", "#f0d478"],
  seastone: ["#24343e", "#344a56", "#46606c", "#587684", "#6e8c9a", "#88a4b0"],
  obsidian: ["#0c0a10", "#16141c", "#201e28", "#2c2834", "#3a3442", "#4a4252"],
  timber: ["#2a1810", "#3e2416", "#56321e", "#6e4428", "#885634", "#a06a40"],
};
function STONE_DEFAULT() {
  return ["#3e2c28", "#5a423a", "#6e5448", "#836658", "#987a6a", "#ad8f7c"];
}

