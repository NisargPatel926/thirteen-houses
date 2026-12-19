// The building materials rendered in Blender (tools/blender/build.py): build.jpg holds seamless patches
// of ashlar wall, flagstones, roof shingles, planks, hedge and bark; gate.png the stone arch and the oak
// leaves of a castle gate. Stone and roofs are rendered neutral and tinted here per house, so that every
// stronghold keeps its own colours with one set of textures.
//
// Call loadBuildMats() once before building any castle; the builders then ask for materials by name.

import * as THREE from "three";

const CELLS = ["wall", "top", "roof", "wood", "hedge", "logs"];
const COLS = 3;
let LOADED = null;

function cellTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
}

/** The mean colour of a canvas in linear values, to tint a neutral texture to an exact average colour. */
function meanLinear(ctx, w, h) {
  const d = ctx.getImageData(0, 0, w, h).data;
  const c = new THREE.Color();
  let r = 0, g = 0, b = 0, n = 0;
  for (let k = 0; k < d.length; k += 4 * 7) {
    c.setRGB(d[k] / 255, d[k + 1] / 255, d[k + 2] / 255, THREE.SRGBColorSpace);
    r += c.r; g += c.g; b += c.b; n++;
  }
  return new THREE.Color(r / n, g / n, b / n);
}

export async function loadBuildMats(base = "models/") {
  if (LOADED) return LOADED;
  const loader = new THREE.ImageLoader();
  const [atlas, gate] = await Promise.all([loader.loadAsync(base + "build.jpg"), loader.loadAsync(base + "gate.png")]);
  const cell = atlas.width / COLS;
  const tex = {}, mean = {};
  CELLS.forEach((name, i) => {
    const cv = document.createElement("canvas");
    cv.width = cv.height = cell;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(atlas, (i % COLS) * cell, Math.floor(i / COLS) * cell, cell, cell, 0, 0, cell, cell);
    tex[name] = cellTexture(cv);
    mean[name] = meanLinear(ctx, cell, cell);
  });
  const half = (x) => {
    const cv = document.createElement("canvas");
    cv.width = gate.width / 2;
    cv.height = gate.height;
    cv.getContext("2d").drawImage(gate, x, 0, cv.width, cv.height, 0, 0, cv.width, cv.height);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  LOADED = { tex, mean, gate: { frame: half(0), leaves: half(gate.width / 2) } };
  return LOADED;
}

function need() {
  if (!LOADED) throw new Error("loadBuildMats() first");
  return LOADED;
}

/**
 * A material for one of the cells. With a colour, the neutral texture is tinted so that its average
 * comes out at that colour (stone and roofs); without, the texture shows as rendered (wood, hedge).
 */
export function buildMaterial(name, color = null, opts = {}) {
  const { tex, mean } = need();
  const m = new THREE.MeshLambertMaterial({ map: tex[name], ...opts });
  if (color) {
    const c = new THREE.Color(color);
    const mu = mean[name];
    m.color.setRGB(c.r / mu.r, c.g / mu.g, c.b / mu.b);
  }
  return m;
}

/** The raw cell textures and their mean colours, for materials that sample them their own way. */
export function buildTextures() {
  const { tex, mean } = need();
  return { tex, mean };
}

export function gateTextures() {
  return need().gate;
}
