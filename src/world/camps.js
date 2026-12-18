// The other twelve houses' strongholds, for now as banner camps: a flagstone plaza, the house standard,
// two tents in house colours and a brazier. Also the wooden bridges over the rivers.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HOUSES, PX, WORLD_W, WORLD_H } from "../config.js";
import { flatten, markSolid, T, BRIDGES } from "./heightmap.js";
import { Pix, pixelTexture, woodTexture, hexToRgb } from "./textures.js";
import { drawSigil } from "../ui/sigils.js";

function shade(hex, k) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, "0");
  return "#" + f(r) + f(g) + f(b);
}

function flagTexture(h) {
  const p = new Pix(18, 14);
  for (let y = 0; y < 14; y++)
    for (let x = 0; x < 18; x++) {
      if (x > 13 && Math.abs(y - 6.5) < (x - 13) * 1.2) continue; // notched fly
      p.set(x, y, y === 0 ? shade(h.color, 1.3) : y === 13 ? h.dark : h.color);
    }
  drawSigil(p, h.sigil, 2, 2, 10, h.dark, "#f4e6c8");
  p.outline(0, 0, 18, 14, "#120c0a");
  return pixelTexture(p.flush());
}

function canvasTexture(h) {
  const p = new Pix(16, 16);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const stripe = (x >> 2) % 2 === 0;
      p.set(x, y, stripe ? h.color : shade(h.color, 0.8));
      if (y === 15) p.set(x, y, h.dark);
    }
  const t = pixelTexture(p.flush(), true);
  return t;
}

// a ridge tent: triangular prism, open-ended look by darkening the front
function tentGeo(w, h, d) {
  const g = new THREE.CylinderGeometry(h, h, d, 3, 1);
  g.rotateX(Math.PI / 2);
  g.rotateZ(Math.PI); // ridge up
  g.scale(w / (h * 1.732), 1, 1);
  g.translate(0, h * 0.5, 0);
  return g;
}

export function buildCamps(map, scene) {
  const group = new THREE.Group();
  const emitters = [];
  const wood = new THREE.MeshLambertMaterial({ map: woodTexture() });
  const poles = [];

  HOUSES.forEach((h, idx) => {
    if (h.player) return;
    const cx = Math.round(h.u * WORLD_W), cz = Math.round(h.v * WORLD_H);
    const y = 1;
    flatten(map, cx - 4, cz - 3, cx + 4, cz + 3, y, T.PAVE);

    // standard: tall pole and flag
    const px = cx, pz = cz - 1.5;
    poles.push(new THREE.BoxGeometry(0.18, 4.6, 0.18).translate(px, y + 2.3, pz));
    poles.push(new THREE.BoxGeometry(0.34, 0.34, 0.34).translate(px, y + 4.7, pz));
    const FS = 2; // flag drawn at 2x so the sigil reads from afar
    const fg = new THREE.PlaneGeometry((18 / PX) * FS, (14 / PX) * FS);
    fg.translate(px + 0.09 + (18 / PX) * FS / 2, y + 4.5 - (14 / PX) * FS / 2, pz);
    const flag = new THREE.Mesh(fg, new THREE.MeshLambertMaterial({ map: flagTexture(h), alphaTest: 0.5, side: THREE.DoubleSide }));
    flag.castShadow = true;
    group.add(flag);
    markSolid(map, px - 0.3, pz - 0.3, px + 0.3, pz + 0.3);

    // two tents in house colours
    const canvas = new THREE.MeshLambertMaterial({ map: canvasTexture(h) });
    for (const dx of [-2.8, 2.8]) {
      const g = tentGeo(2.2, 1.6, 2.4);
      const uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 2, uv.getY(k) * 2);
      const m = new THREE.Mesh(g, canvas);
      m.position.set(cx + dx, y, cz - 1.2);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
      markSolid(map, cx + dx - 1.1, cz - 2.4, cx + dx + 1.1, cz);
    }
    emitters.push({ kind: "brazier", x: cx, y, z: cz + 1.2, house: h.id, small: true });
    markSolid(map, cx - 0.4, cz + 0.8, cx + 0.4, cz + 1.6);
  });

  const pm = new THREE.Mesh(mergeGeometries(poles), wood);
  pm.castShadow = true;
  group.add(pm);

  // bridges: plank deck with rails, a hair above the bank
  const deckParts = [];
  for (const b of BRIDGES) {
    const ci = Math.round(b.u * WORLD_W), cj = Math.round(b.v * WORLD_H);
    // find the extent of bridge tiles along the crossing
    let lo = 0, hi = 0;
    const at = (s) => (b.horizontal ? map.idx(ci + s, cj) : map.idx(ci, cj + s));
    while (map.bridge[at(lo - 1)]) lo--;
    while (map.bridge[at(hi + 1)]) hi++;
    const len = hi - lo + 1 + 1.6;
    const mid = (lo + hi) / 2 + 0.5;
    const deckY = 0.9;
    if (b.horizontal) {
      deckParts.push(new THREE.BoxGeometry(len, 0.2, 2.2).translate(ci + mid, deckY, cj));
      for (const side of [-1.05, 1.05]) {
        deckParts.push(new THREE.BoxGeometry(len, 0.12, 0.12).translate(ci + mid, deckY + 0.7, cj + side));
        for (let k = 0; k <= len; k += 1.5) deckParts.push(new THREE.BoxGeometry(0.14, 0.7, 0.14).translate(ci + mid - len / 2 + k, deckY + 0.35, cj + side));
      }
      for (let k = 1; k < len - 1; k += 3) deckParts.push(new THREE.BoxGeometry(0.3, 1.2, 0.3).translate(ci + mid - len / 2 + k, 0.2, cj));
    } else {
      deckParts.push(new THREE.BoxGeometry(2.2, 0.2, len).translate(ci, deckY, cj + mid));
      for (const side of [-1.05, 1.05]) {
        deckParts.push(new THREE.BoxGeometry(0.12, 0.12, len).translate(ci + side, deckY + 0.7, cj + mid));
        for (let k = 0; k <= len; k += 1.5) deckParts.push(new THREE.BoxGeometry(0.14, 0.7, 0.14).translate(ci + side, deckY + 0.35, cj + mid - len / 2 + k));
      }
    }
  }
  const deck = new THREE.Mesh(mergeGeometries(deckParts), wood);
  deck.castShadow = deck.receiveShadow = true;
  group.add(deck);

  scene.add(group);
  return { group, emitters };
}
