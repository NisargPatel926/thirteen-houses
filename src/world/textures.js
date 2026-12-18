// Every texture is pixel art drawn in code with a small palette, then sampled with nearest filtering.

import * as THREE from "three";
import { Rng, hash2 } from "../util/rng.js";
import { T } from "./heightmap.js";

const TILE = 16;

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

// ---- Terrain atlas: 8 columns x 4 rows of 16 px tiles --------------------------------------------

const PAL = {
  grass: ["#3d5a2a", "#4f6e2f", "#62833a", "#7a9a45", "#94ad55"],
  dry: ["#6b6432", "#837a3c", "#9b8e48", "#b3a45a", "#c8b670"],
  soil: ["#6a3a2a", "#7e4832", "#92583e", "#a6684c", "#ba7e60"],
  sand: ["#a8845a", "#bb976a", "#cdab7c", "#dcbf90", "#e8d2a6"],
  rock: ["#4a3a36", "#5e4a42", "#735b50", "#8a6e60", "#a08474"],
  rockL: ["#5e4e48", "#74625a", "#88746a", "#9c867a", "#b09a8c"],
  pave: ["#5a4a44", "#76625a", "#8c776c", "#a18b7e", "#b6a092"],
  road: ["#7a5a40", "#8c6a4c", "#9e7a58", "#b08a66", "#c09a74"],
  forest: ["#24361e", "#2e4424", "#3a532a", "#476334", "#56743c"],
  bed: ["#3c3a3a", "#4a4642", "#5a524a", "#6a6052", "#7a6e5e"],
  snow: ["#8292b4", "#9cacca", "#b6c4dc", "#d0dbeb", "#eaf0f8"],
  tundra: ["#5a6450", "#6e7a5e", "#84906e", "#9aa682", "#b4bc9c"],
  ice: ["#5a7a96", "#7a9cb6", "#9cbcd2", "#bcd6e6", "#e2f0f8"],
  ash: ["#26222a", "#34303a", "#433e48", "#544e58", "#6a626c"],
  basalt: ["#16141a", "#221f28", "#2e2a34", "#3c3742", "#4c4652"],
  dune: ["#8a4628", "#a45a32", "#bc6e3e", "#d0864e", "#e4a066"],
  field: ["#6a5a1e", "#8a7a28", "#aa9634", "#c8b244", "#e0cc60"],
};

// which atlas slot is which (col, row)
export const SLOT = {
  top: {
    [T.GRASS]: [0, 0], [T.GRASS_DRY]: [1, 0], [T.SOIL]: [2, 0], [T.SAND]: [3, 0], [T.ROCK]: [4, 0],
    [T.ROCK_LIGHT]: [5, 0], [T.PAVE]: [6, 0], [T.ROAD]: [7, 0], [T.FOREST]: [0, 1], [T.RIVERBED]: [1, 1], [T.SNOW]: [2, 1],
    [T.TUNDRA]: [3, 1], [T.ICE]: [4, 1], [T.ASH]: [5, 1], [T.DUNE]: [6, 1], [T.FIELD]: [7, 1],
  },
  cliff: [0, 2], // plain rock face
  cliffLip: { grass: [1, 2], dry: [2, 2], soil: [3, 2], sand: [4, 2], forest: [5, 2], snow: [6, 2], rock: [7, 2] },
  cliffDark: [0, 3],
  cliffSoil: [1, 3],
  cliffLip2: { tundra: [2, 3], ash: [3, 3], dune: [4, 3], ice: [5, 3], field: [7, 3] },
  cliffBasalt: [6, 3],
};

function speckle(p, ox, oy, ramp, seed, opts = {}) {
  const { base = 2, dots = 0.18, blades = 0 } = opts;
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const r = hash2(x, y, seed);
      let c = base;
      if (r < dots * 0.5) c = base - 1;
      else if (r < dots) c = base + 1;
      // soft larger blotches
      if (hash2(x >> 2, y >> 2, seed + 9) < 0.25) c -= 0;
      p.set(ox + x, oy + y, ramp[Math.max(0, Math.min(4, c))]);
    }
  // little grass blades / pebbles with a highlight
  const R = new Rng(seed * 31 + 7);
  for (let b = 0; b < blades; b++) {
    const x = R.int(0, TILE - 1), y = R.int(1, TILE - 1);
    p.set(ox + x, oy + y, ramp[base + 2] ?? ramp[4]);
    p.set(ox + x, oy + y - 1, ramp[Math.min(4, base + 1)]);
    p.set(ox + x + 1, oy + y, ramp[Math.max(0, base - 1)]);
  }
}

function flagstones(p, ox, oy, ramp, seed) {
  p.rect(ox, oy, TILE, TILE, ramp[0]);
  const R = new Rng(seed);
  // two rows of irregular slabs
  const slabs = [[0, 0, 7, 7], [8, 0, 8, 7], [0, 8, 5, 8], [6, 8, 10, 8]];
  for (const [x, y, w, h] of slabs) {
    const shade = R.int(2, 3);
    p.rect(ox + x, oy + y, w - 1, h - 1, ramp[shade]);
    p.rect(ox + x, oy + y, w - 1, 1, ramp[4]);
    p.rect(ox + x, oy + y, 1, h - 1, ramp[shade + 1 > 4 ? 4 : shade + 1]);
    p.rect(ox + x + 1, oy + y + h - 2, w - 2, 1, ramp[1]);
    if (R.next() < 0.5) p.set(ox + x + R.int(2, w - 3), oy + y + R.int(2, h - 3), ramp[1]);
  }
}

function riverbed(p, ox, oy, ramp, seed) {
  speckle(p, ox, oy, ramp, seed, { base: 1, dots: 0.3 });
  const R = new Rng(seed);
  for (let s = 0; s < 6; s++) {
    const x = R.int(1, 13), y = R.int(1, 13);
    p.rect(ox + x, oy + y, 2, 2, ramp[3]);
    p.set(ox + x, oy + y, ramp[4]);
  }
}

// rock face: horizontal strata with cracks, light from the top-left
function cliffFace(p, ox, oy, ramp, seed) {
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const band = (y + Math.floor(hash2(x >> 2, 0, seed) * 3)) % 6;
      let c = band === 0 ? 1 : band < 3 ? 3 : 2;
      if (hash2(x, y, seed + 1) < 0.12) c -= 1;
      if (x % 8 === Math.floor(hash2(y >> 3, 1, seed) * 8) && hash2(x, y >> 1, seed + 3) < 0.6) c = 0;
      p.set(ox + x, oy + y, ramp[Math.max(0, c)]);
    }
}

function lip(p, ox, oy, face, top, seed) {
  cliffFace(p, ox, oy, face, seed);
  // the top ground overhangs as a ragged lip
  for (let x = 0; x < TILE; x++) {
    const d = 2 + Math.floor(hash2(x, 0, seed + 4) * 3);
    for (let y = 0; y < d; y++) p.set(ox + x, oy + y, top[y === 0 ? 4 : y === d - 1 ? 1 : 3]);
    p.set(ox + x, oy + d, face[0]);
  }
}

// frozen pond: pale ice with long cracks and a glint
function ice(p, ox, oy, ramp, seed) {
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      let c = 2 + (hash2(x >> 2, y >> 2, seed) < 0.4 ? 1 : 0);
      if (hash2(x, y, seed + 1) < 0.06) c = 4;
      p.set(ox + x, oy + y, ramp[c]);
    }
  for (let k = 0; k < 12; k++) p.set(ox + 2 + k, oy + 4 + Math.floor(k * 0.6), ramp[1]);
  for (let k = 0; k < 6; k++) p.set(ox + 10 - k, oy + 11 + (k >> 1), ramp[1]);
  p.rect(ox + 3, oy + 2, 3, 1, ramp[4]);
}

// wind ripples in red sand
function dunes(p, ox, oy, ramp, seed) {
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const w = (y + Math.round(Math.sin((x + seed) * 0.5) * 1.5)) % 5;
      let c = w === 0 ? 3 : w === 1 ? 1 : 2;
      if (hash2(x, y, seed) < 0.07) c = Math.min(4, c + 1);
      p.set(ox + x, oy + y, ramp[c]);
    }
}

// crop rows: furrows of soil between ripe stalks
function field(p, ox, oy, ramp, seed) {
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const row = x % 4;
      let c = row === 0 ? 0 : row === 1 ? 2 : row === 2 ? 3 : 1;
      if (row !== 0 && hash2(x, y, seed) < 0.2) c = 4;
      if (row === 0 && hash2(x, y, seed + 1) < 0.3) c = 1;
      p.set(ox + x, oy + y, ramp[c]);
    }
}

export function buildTerrainAtlas() {
  const p = new Pix(TILE * 8, TILE * 4);
  const at = ([c, r]) => [c * TILE, r * TILE];
  const S = SLOT.top;
  speckle(p, ...at(S[T.GRASS]), PAL.grass, 1, { blades: 9 });
  speckle(p, ...at(S[T.GRASS_DRY]), PAL.dry, 2, { blades: 7 });
  speckle(p, ...at(S[T.SOIL]), PAL.soil, 3, { dots: 0.3, blades: 3 });
  speckle(p, ...at(S[T.SAND]), PAL.sand, 4, { dots: 0.22 });
  speckle(p, ...at(S[T.ROCK]), PAL.rock, 5, { dots: 0.35, blades: 4 });
  speckle(p, ...at(S[T.ROCK_LIGHT]), PAL.rockL, 6, { dots: 0.35, blades: 4 });
  flagstones(p, ...at(S[T.PAVE]), PAL.pave, 7);
  speckle(p, ...at(S[T.ROAD]), PAL.road, 8, { dots: 0.25, blades: 2 });
  speckle(p, ...at(S[T.FOREST]), PAL.forest, 9, { blades: 10 });
  riverbed(p, ...at(S[T.RIVERBED]), PAL.bed, 10);
  speckle(p, ...at(S[T.SNOW]), PAL.snow, 11, { base: 3, dots: 0.15 });

  cliffFace(p, ...at(SLOT.cliff), PAL.rock, 12);
  lip(p, ...at(SLOT.cliffLip.grass), PAL.rock, PAL.grass, 13);
  lip(p, ...at(SLOT.cliffLip.dry), PAL.rock, PAL.dry, 14);
  lip(p, ...at(SLOT.cliffLip.soil), PAL.soil, PAL.soil, 15);
  lip(p, ...at(SLOT.cliffLip.sand), PAL.rock, PAL.sand, 16);
  lip(p, ...at(SLOT.cliffLip.forest), PAL.rock, PAL.forest, 17);
  lip(p, ...at(SLOT.cliffLip.snow), PAL.rockL, PAL.snow, 18);
  lip(p, ...at(SLOT.cliffLip.rock), PAL.rock, PAL.rockL, 19);
  cliffFace(p, ...at(SLOT.cliffDark), PAL.bed, 20);
  cliffFace(p, ...at(SLOT.cliffSoil), PAL.soil, 21);

  speckle(p, ...at(S[T.TUNDRA]), PAL.tundra, 22, { dots: 0.3, blades: 6 });
  ice(p, ...at(S[T.ICE]), PAL.ice, 23);
  speckle(p, ...at(S[T.ASH]), PAL.ash, 24, { dots: 0.35, blades: 3 });
  dunes(p, ...at(S[T.DUNE]), PAL.dune, 25);
  field(p, ...at(S[T.FIELD]), PAL.field, 26);
  lip(p, ...at(SLOT.cliffLip2.tundra), PAL.rockL, PAL.tundra, 27);
  lip(p, ...at(SLOT.cliffLip2.ash), PAL.basalt, PAL.ash, 28);
  lip(p, ...at(SLOT.cliffLip2.dune), PAL.soil, PAL.dune, 29);
  lip(p, ...at(SLOT.cliffLip2.ice), PAL.rockL, PAL.ice, 30);
  lip(p, ...at(SLOT.cliffLip2.field), PAL.soil, PAL.field, 31);
  cliffFace(p, ...at(SLOT.cliffBasalt), PAL.basalt, 32);
  return { tex: pixelTexture(p.flush()), cols: 8, rows: 4, tile: TILE };
}

// ---- Building textures (repeat-wrapped, 16 px per world unit) --------------------------------------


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

export function stoneWallTexture(STONE = STONES.sandstone) {
  // 32x32 = 2x2 world units of coursed ashlar
  const p = new Pix(32, 32);
  p.rect(0, 0, 32, 32, STONE[1]);
  const R = new Rng(5);
  for (let row = 0; row < 8; row++) {
    const y = row * 4, off = row % 2 ? 4 : 0;
    for (let bx = -1; bx < 5; bx++) {
      const x = bx * 8 + off;
      const s = R.int(2, 4);
      for (let yy = 0; yy < 3; yy++)
        for (let xx = 0; xx < 7; xx++) {
          const px = (x + xx + 32) % 32;
          let c = s;
          if (yy === 0) c = Math.min(5, s + 1);
          if (yy === 2 && xx > 0) c = s - 1;
          if (hash2(px, y + yy, 3) < 0.1) c -= 1;
          p.set(px, y + yy, STONE[c]);
        }
    }
  }
  return pixelTexture(p.flush(), true);
}

export function stoneTopTexture(STONE = STONES.sandstone) {
  const p = new Pix(16, 16);
  flagstones(p, 0, 0, STONE.slice(1), 3);
  return pixelTexture(p.flush(), true);
}

export function roofTexture(ramp = ["#3a0c10", "#5c1418", "#7c1e20", "#9a2a26", "#b83a30"]) {
  // red clay shingles, 16x16 = 1x1 unit
  const p = new Pix(16, 16);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const row = y >> 2, off = row % 2 ? 2 : 0;
      const yy = y & 3;
      let c = yy === 3 ? 0 : yy === 0 ? 3 : 2;
      if ((x + off) % 4 === 0) c = 1;
      if (hash2(x, y, 4) < 0.08) c = Math.min(4, c + 1);
      p.set(x, y, ramp[c]);
    }
  return pixelTexture(p.flush(), true);
}

export function woodTexture() {
  const W = ["#2a1810", "#3e2416", "#56321e", "#6e4428", "#885634"];
  const p = new Pix(16, 16);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      let c = x % 4 === 0 ? 0 : 2 + (hash2(x >> 2, y >> 1, 6) < 0.3 ? 1 : 0);
      if (x % 4 === 1) c = 3;
      if (hash2(x, y, 8) < 0.06) c = 1;
      p.set(x, y, W[c]);
    }
  return pixelTexture(p.flush(), true);
}

export function gateTexture() {
  // iron-banded oak doors under a dark arch, 32x48 = 2x3 units
  const { frame, leaves } = gatePixels();
  const p = new Pix(32, 48);
  p.ctx.drawImage(frame, 0, 0);
  p.ctx.drawImage(leaves, 0, 0);
  return pixelTexture(p.c);
}

/**
 * The castle gate in two layers, 32x48 = 2x3 units: the dark spandrels of the arch (a fixed frame) and the
 * two oak leaves (left half and right half) that swing open.
 */
export function gateTextures() {
  const { frame, leaves } = gatePixels();
  return { frame: pixelTexture(frame), leaves: pixelTexture(leaves) };
}

function gatePixels() {
  const f = new Pix(32, 48), p = new Pix(32, 48);
  for (let x = 0; x < 32; x++)
    for (let y = 0; y < 48; y++) {
      const dx = x - 16, archY = 8 + 7 - Math.sqrt(Math.max(0, 14 * 14 - dx * dx)) * 0.5;
      if (x < 2 || x > 29 || y < archY + 3) {
        f.set(x, y, "#140c0a");
        continue;
      }
      let c = x % 4 === 0 ? "#2a160c" : x % 4 === 1 ? "#5e3a20" : "#4a2c18";
      if (y % 12 === 4 || y % 12 === 5) c = y % 12 === 4 ? "#6a6470" : "#2e2a34";
      if (x === 15 || x === 16) c = x === 15 ? "#3a2214" : "#140c0a"; // where the two leaves meet
      p.set(x, y, c);
    }
  // rivets
  for (let y = 4; y < 48; y += 12) for (let x = 4; x < 30; x += 5) if (p.get(x, y)) p.set(x, y, "#a8a2b0");
  // ring handles
  p.set(13, 30, "#c9a24a"); p.set(13, 31, "#8a6a2a"); p.set(18, 30, "#c9a24a"); p.set(18, 31, "#8a6a2a");
  return { frame: f.flush(), leaves: p.flush() };
}

// The animated water: a ramp of blues with sparkle lines, scrolled in a shader.
export function waterTexture() {
  const C = ["#1d3f5a", "#24506e", "#2e6482", "#3d7a96", "#6aa6bc", "#bfe3ea"];
  const p = new Pix(32, 32);
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      const w = Math.sin((x + Math.sin(y * 0.4) * 3) * 0.4) + Math.sin(y * 0.55 + x * 0.1);
      let c = w > 1.3 ? 3 : w > 0.4 ? 2 : w > -0.8 ? 1 : 0;
      if (hash2(x, y, 2) < 0.03) c = 4;
      p.set(x, y, C[c]);
    }
  for (let s = 0; s < 6; s++) {
    const x = (s * 11) % 28, y = (s * 7 + 3) % 30;
    p.rect(x, y, 3, 1, C[5]);
    p.set(x + 3, y, C[4]);
  }
  return pixelTexture(p.flush(), true);
}
