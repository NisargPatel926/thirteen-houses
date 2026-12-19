// The plant and stone kit, modelled in Blender (tools/blender/kit.py) and loaded from public/models:
// kit.glb holds one mesh per model, named "<kind>.<variant>", and foliage.png is the shared atlas of
// rendered leaf clusters, needle sprays, grass and bark that every card and trunk samples.

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

// how each kind behaves: how far its top moves in the wind, and whether it casts a shadow
const KINDS = {
  oak: [0.05, true], oakVine: [0.05, true], lean: [0.05, true], birch: [0.06, true], autumn: [0.05, true],
  autumnLean: [0.05, true], blossom: [0.05, true], pine: [0.03, true], boreal: [0.03, true],
  snowPine: [0.02, true], cypress: [0.02, true], dead: [0.01, true], bush: [0.02, true], vine: [0.02, true],
  scrub: [0.03, true], cactus: [0, true], rock: [0, true], rockPale: [0, true], rockDark: [0, true],
  tuft: [0.06, false], tuftDry: [0.06, false], tuftFrost: [0.05, false],
  brush_green: [0.1, true], brush_dry: [0.1, true], brush_frost: [0.08, true], brush_ash: [0.08, true], brush_red: [0.1, true],
};

/**
 * Load the kit. Resolves to { atlas, kinds: { kind: [{ name, geo, sway, shadow }, ...variants] } }.
 */
export async function loadKit(base = "models/") {
  const [gltf, atlas] = await Promise.all([
    new GLTFLoader().loadAsync(base + "kit.glb"),
    new THREE.TextureLoader().loadAsync(base + "foliage.png"),
  ]);
  // glTF UVs run top-down: don't flip the atlas
  atlas.flipY = false;
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  atlas.needsUpdate = true;

  const kinds = {};
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    // node names lose their dot on loading ("oak.0" becomes "oak0"): the kind is the name less its number
    const kind = o.name.replace(/\.?\d+$/, "");
    const conf = KINDS[kind];
    if (!conf) return;
    const geo = o.geometry;
    geo.computeBoundingSphere();
    (kinds[kind] ??= []).push({ name: o.name, geo, sway: conf[0], shadow: conf[1] });
  });
  for (const k of Object.keys(KINDS)) if (!kinds[k]) console.warn("kit: missing", k);
  return { atlas, kinds };
}
