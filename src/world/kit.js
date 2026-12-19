// The kit made in Blender (tools/blender), loaded from public/models: kit.glb holds one mesh per plant or
// stone model, named "<kind>.<variant>"; foliage.png is the shared atlas of rendered leaf clusters, needle
// sprays, grass and bark that every card and trunk samples; ground.jpg holds a seamless rendered patch of
// ground for every tile type.

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

// how each kind behaves: how far its top moves in the wind, and whether it casts a shadow
const KINDS = {
  oak: [0.05, true], oakVine: [0.05, true], lean: [0.05, true], birch: [0.06, true], autumn: [0.05, true],
  autumnLean: [0.05, true], blossom: [0.05, true], pine: [0.03, true], boreal: [0.03, true],
  snowPine: [0.02, true], cypress: [0.02, true], dead: [0.01, true], bush: [0.02, true], vine: [0.02, true],
  scrub: [0.03, true], cactus: [0, true], rock: [0, true], rockPale: [0, true], rockDark: [0, true],
  tuft: [0.06, false], tuftDry: [0.06, false], tuftFrost: [0.05, false],
  flowers: [0.04, false], stump: [0, true], log: [0, true], fence: [0, true], mushroom: [0, false],
  brush_green: [0.1, true], brush_dry: [0.1, true], brush_frost: [0.08, true], brush_ash: [0.08, true], brush_red: [0.1, true],
};

/** The ground atlas (4 x 4 cells, one per tile type) as a 16-layer texture array that repeats cleanly. */
async function loadGround(url) {
  const img = await new THREE.ImageLoader().loadAsync(url);
  const cell = img.width / 4;
  const cv = document.createElement("canvas");
  cv.width = cv.height = cell;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  const data = new Uint8Array(cell * cell * 4 * 16);
  for (let t = 0; t < 16; t++) {
    ctx.drawImage(img, (t % 4) * cell, Math.floor(t / 4) * cell, cell, cell, 0, 0, cell, cell);
    data.set(ctx.getImageData(0, 0, cell, cell).data, t * cell * cell * 4);
  }
  const tex = new THREE.DataArrayTexture(data, cell, cell, 16);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Load the kit. Resolves to { atlas, ground, kinds: { kind: [{ name, geo, sway, shadow }, ...variants] } }:
 * the foliage atlas, the ground texture array (one layer per tile type, tools/blender/ground.py) and the
 * models.
 */
export async function loadKit(base = "models/") {
  const [gltf, atlas, ground] = await Promise.all([
    new GLTFLoader().loadAsync(base + "kit.glb"),
    new THREE.TextureLoader().loadAsync(base + "foliage.png"),
    loadGround(base + "ground.jpg"),
  ]);
  // glTF UVs run top-down: don't flip the atlas
  atlas.flipY = false;
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  atlas.needsUpdate = true;

  const kinds = {};
  const cliffs = [];
  const bridge = { deck: [], rail: [], post: [], pile: [] };
  const castle = {}; // the castle pieces: cMerlon, cWindow, ..., pThrone, pBed, ...
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const cm = o.name.match(/^([cp][A-Z][A-Za-z]*?)\.?\d+$/);
    if (cm) {
      (castle[cm[1]] ??= []).push(o.geometry);
      return;
    }
    const b = o.name.match(/^bridge(Deck|Rail|Post|Pile)/);
    if (b) {
      bridge[b[1].toLowerCase()].push(o.geometry);
      return;
    }
    if (o.name.startsWith("cliff")) {
      cliffs.push({ name: o.name, geo: o.geometry });
      return;
    }
    // node names lose their dot on loading ("oak.0" becomes "oak0"): the kind is the name less its number
    const kind = o.name.replace(/\.?\d+$/, "");
    const conf = KINDS[kind];
    if (!conf) return;
    const geo = o.geometry;
    geo.computeBoundingSphere();
    (kinds[kind] ??= []).push({ name: o.name, geo, sway: conf[0], shadow: conf[1] });
  });
  for (const k of Object.keys(KINDS)) if (!kinds[k]) console.warn("kit: missing", k);
  return { atlas, ground, kinds, cliffs, bridge, castle };
}
