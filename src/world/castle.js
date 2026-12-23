// Castra Martis: House Mars's castle on the wolf mesa, and the one you can walk into.
//
// A curtain wall with a corbelled parapet, buttresses and arrow slits; a gatehouse of two square towers
// facing the valley; the great round towers Phobos and Deimos flanking the front, braziers on their tops;
// two back towers under red cones; a courtyard with a well, training dummies and stores.
//
// At the back stands the keep, with rooms inside: the throne room down the middle (pillars, a red carpet,
// the wolf throne on its dais, braziers and banners), barracks and an armoury in the west wing, the
// feast hall and the war room in the east. When Kael steps through its door the roof and the upper walls
// lift away (castle.keep.setInside) so the rooms can be seen from above, the way a diorama is opened.
//
// Everything is laid out on whole tiles, because walking is blocked tile by tile.

import * as THREE from "three";
import { MESA, flatten, markSolid, clearSolid, T } from "./heightmap.js";
import { STONES } from "./stones.js";
import { drawSigil } from "../ui/sigils.js";
import { PX } from "../config.js";
import {
  ArchKit, stoneMaterial, buildMaterial, propsMaterial, bbox, placed, parapet, ringParapet, drum, disc,
  windowsAlong, buttresses, prism, cone,
} from "./archKit.js";

/** A hanging banner with the house's crest: woven cloth with a gold border, cut in a swallow tail. */
export function bannerTexture(color, dark, sigil = "wolf") {
  const W = 224, H = 480, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  const outline = (i) => {
    g.beginPath();
    g.moveTo(i, 0); g.lineTo(W - i, 0); g.lineTo(W - i, H - i * 2.2); g.lineTo(W / 2, H - 84 - i * 0.6); g.lineTo(i, H - i * 2.2); g.closePath();
  };
  outline(2); g.save(); g.clip();
  const f = g.createLinearGradient(0, 0, 0, H);
  f.addColorStop(0, dark); f.addColorStop(0.16, color); f.addColorStop(1, dark);
  g.fillStyle = f; g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x++) { // soft folds and the weave
    g.fillStyle = `rgba(0,0,0,${0.13 + 0.11 * Math.sin(x * 0.085) + (x % 3 ? 0 : 0.05)})`;
    g.fillRect(x, 0, 1, H);
  }
  g.restore();
  outline(14); g.lineWidth = 9; g.strokeStyle = "#d8ac52"; g.stroke();
  outline(28); g.lineWidth = 2.5; g.stroke();
  g.fillStyle = "#4a301c"; g.fillRect(0, 0, W, 16);
  drawSigil(g, sigil, 46, 140, 132, "#f4e2bc");
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const OUT = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };

/** A red carpet with a gold border, as a canvas texture. */
function carpetTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#7a1418";
  g.fillRect(0, 0, 64, 256);
  g.fillStyle = "#c89a34";
  g.fillRect(4, 0, 4, 256);
  g.fillRect(56, 0, 4, 256);
  g.fillStyle = "#5a0e12";
  for (let y = 16; y < 256; y += 32) {
    g.beginPath();
    g.moveTo(32, y - 9); g.lineTo(42, y); g.lineTo(32, y + 9); g.lineTo(22, y);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function buildCastle(map, scene) {
  const y = MESA.h;
  const cx = MESA.cx, cz = MESA.cz;
  const X0 = cx - 16, X1 = cx + 16, Z0 = cz - 13, Z1 = cz + 9;
  flatten(map, X0 - 1, Z0 - 1, X1 + 1, Z1 + 1, y, T.SOIL);
  flatten(map, X0 + 1, Z0 + 1, X1 - 1, Z1 - 1, y, T.PAVE);
  flatten(map, cx - 3, Z1, cx + 2, Z1 + 3, y, T.PAVE);

  const kit = new ArchKit(); // always shown
  const full = new ArchKit(); // the keep's roof and upper walls, lifted away when Kael is inside
  const cut = new ArchKit(); // the keep's walls cut low, shown instead
  const props = new ArchKit(); // furniture and courtyard things (their own colours)
  const fx = [];
  const people = [];
  const solid = (x0, z0, x1, z1) => markSolid(map, x0, z0, x1, z1);
  const prop = (name, x, z, yaw = 0, s = 1, yy = y) => props.add("props", placed(name, x, yy, z, yaw, s));

  // ---- curtain wall -------------------------------------------------------------------------------------
  const wallH = 4.6;
  const gateHalf = 1.5;
  const runs = [
    // [x0, z0, x1, z1, outward]
    [X0, Z0, X1, Z0 + 1, "n"],
    [X0, Z0, X0 + 1, Z1, "w"],
    [X1 - 1, Z0, X1, Z1, "e"],
    [X0, Z1 - 1, cx - gateHalf - 1.6, Z1, "s"],
    [cx + gateHalf + 1.6, Z1 - 1, X1, Z1, "s"],
  ];
  for (const [x0, z0, x1, z1, o] of runs) {
    const w = x1 - x0, d = z1 - z0;
    kit.add("stone", bbox(w, wallH, d, (x0 + x1) / 2, y, (z0 + z1) / 2, 0.08));
    // a battered plinth along the foot, outside
    const [ox, oz] = OUT[o];
    kit.add("stone", bbox(w + Math.abs(ox) * 0.5, 0.8, d + Math.abs(oz) * 0.5, (x0 + x1) / 2 + ox * 0.25, y, (z0 + z1) / 2 + oz * 0.25, 0.12));
    // the parapet on the outer edge, carried on corbels
    const ex0 = o === "e" ? x1 : x0, ez0 = o === "s" ? z1 : z0;
    const along = ox === 0;
    const px0 = along ? x0 : ex0, pz0 = along ? ez0 : z0, px1 = along ? x1 : ex0, pz1 = along ? ez0 : z1;
    const inset = 0.2;
    parapet(kit, px0 - ox * inset, pz0 - oz * inset, px1 - ox * inset, pz1 - oz * inset, y + wallH, OUT[o], { corbels: true });
    // a string course under the parapet
    kit.add("stone", bbox(w + Math.abs(ox) * 0.3, 0.18, d + Math.abs(oz) * 0.3, (x0 + x1) / 2 + ox * 0.15, y + wallH - 0.85, (z0 + z1) / 2 + oz * 0.15, 0.05));
    // arrow slits and buttresses on the outer face
    const fx0 = along ? x0 : ex0 + ox * 0.01, fz0 = along ? ez0 + oz * 0.01 : z0, fx1 = along ? x1 : ex0 + ox * 0.01, fz1 = along ? ez0 + oz * 0.01 : z1;
    windowsAlong(kit, fx0, fz0, fx1, fz1, y + 1.9, OUT[o], { step: 3.2, name: "cSlit", scale: 1.2 });
    if (o !== "s") buttresses(kit, fx0, fz0, fx1, fz1, y, wallH - 1.2, OUT[o], 5.3);
    solid(x0, z0, x1, z1);
  }

  // ---- gatehouse: two square towers, a lintel block with machicolations, the gate under an arch -------------
  const gh = 7.4;
  for (const side of [-1, 1]) {
    const tx = cx + side * (gateHalf + 1.6);
    kit.add("stone", bbox(3.2, gh, 3.4, tx, y, Z1 - 0.2, 0.1));
    kit.add("stone", bbox(3.5, 0.9, 3.7, tx, y, Z1 - 0.2, 0.14));
    parapet(kit, tx - 1.6, Z1 + 1.3, tx + 1.6, Z1 + 1.3, y + gh, OUT.s, { corbels: true });
    parapet(kit, tx + side * 1.4, Z1 - 1.9, tx + side * 1.4, Z1 + 1.5, y + gh, side < 0 ? OUT.w : OUT.e, { corbels: true });
    kit.add("stone", placed("cSlit", tx, y + 3.4, Z1 + 1.5, 0, 1.3));
    solid(tx - 1.6, Z1 - 1.9, tx + 1.6, Z1 + 1.5);
  }
  kit.add("stone", bbox(2 * gateHalf + 0.2, gh - 4.7, 3.4, cx, y + 4.7, Z1 - 0.2, 0.08));
  parapet(kit, cx - gateHalf, Z1 + 1.3, cx + gateHalf, Z1 + 1.3, y + gh, OUT.s, { corbels: true });
  kit.add("stone", placed("cDoorway", cx, y, Z1 + 1.5, 0, [1.78, 1.78, 1]));
  clearSolid(map, cx - gateHalf, Z1 - 2, cx + gateHalf, Z1 + 2);
  const gate = { x: cx, y, z: Z1 + 1.52, door: Z1 + 1.48, scale: 1.45, width: 2.8 };
  fx.push({ kind: "torch", x: cx - 2.2, y: y + 2.4, z: Z1 + 1.7, light: { intensity: 10, distance: 7, dy: 0.6 } });
  fx.push({ kind: "torch", x: cx + 2.2, y: y + 2.4, z: Z1 + 1.7, light: { intensity: 10, distance: 7, dy: 0.6 } });

  // ---- towers ---------------------------------------------------------------------------------------------
  const towerTops = [];
  const roundTower = (tx, tz, r, h, roof, name) => {
    kit.add("stone", drum(r, h, tx, y, tz, 32));
    kit.add("stone", drum(r + 0.3, 1.0, tx, y, tz, 32)); // the batter at its foot
    kit.add("stone", drum(r + 0.32, 0.4, tx, y + h - 0.5, tz, 32)); // the parapet's footing, on corbels
    kit.add("stone", disc(r + 0.32, tx, y + h - 0.1, tz, 32));
    ringParapet(kit, tx, tz, r + 0.32, y + h - 0.1);
    for (let k = 0; k < Math.floor((h - 2.5) / 3); k++)
      for (const a of [0.2, 1.2]) kit.add("stone", placed("cSlit", tx + Math.sin(a) * r, y + 2 + k * 3, tz + Math.cos(a) * r, a, 1.2));
    if (roof) {
      kit.add("roof", cone(r + 0.15, r * 1.9, tx, y + h - 0.1, tz, 32));
      kit.add("accent", bbox(0.14, 0.9, 0.14, tx, y + h - 0.1 + r * 1.9 - 0.1, tz, 0.03));
    }
    solid(tx - r, tz - r, tx + r, tz + r);
    towerTops.push({ x: tx, y: y + h - 0.1, z: tz, big: !roof, name });
  };
  roundTower(X0 + 0.5, Z1 - 0.5, 3.2, 11.5, false, "Phobos Tower");
  roundTower(X1 - 0.5, Z1 - 0.5, 3.2, 11.5, false, "Deimos Tower");
  roundTower(X0 + 0.5, Z0 + 0.5, 2.4, 9, true);
  roundTower(X1 - 0.5, Z0 + 0.5, 2.4, 9, true);

  // ---- the keep ----------------------------------------------------------------------------------------------
  const K = { x0: cx - 11, x1: cx + 11, z0: Z0 + 1, z1: Z0 + 14 };
  const I = { x0: K.x0 + 1, x1: K.x1 - 1, z0: K.z0 + 1, z1: K.z1 - 1 }; // the floor inside
  const keepH = 7.2, cutH = 1.5, inH = 1.3;
  const door = [cx - 1, cx + 1];
  // outer walls, as [x0, z0, x1, z1, outward, doorway gap or null]
  const kwalls = [
    [K.x0, K.z0, K.x1, K.z0 + 1, "n", null],
    [K.x0, K.z0, K.x0 + 1, K.z1, "w", null],
    [K.x1 - 1, K.z0, K.x1, K.z1, "e", null],
    [K.x0, K.z1 - 1, K.x1, K.z1, "s", door],
  ];
  for (const [x0, z0, x1, z1, o, gap] of kwalls) {
    const pieces = gap ? [[x0, gap[0]], [gap[1], x1]] : [[x0, x1]];
    for (const [a, b] of pieces) {
      const isX = o === "n" || o === "s";
      const [px0, px1, pz0, pz1] = isX ? [a, b, z0, z1] : [x0, x1, a === x0 ? z0 : a, b === x1 ? z1 : b];
      const w = isX ? px1 - px0 : x1 - x0, d = isX ? z1 - z0 : z1 - z0;
      const mx = isX ? (px0 + px1) / 2 : (x0 + x1) / 2, mz = (z0 + z1) / 2;
      full.add("stone", bbox(w - 0.1, keepH, d - 0.25, mx, y, mz, 0.08));
      cut.add("stone", bbox(w - 0.1, cutH, d - 0.25, mx, y, mz, 0.08));
      solid(isX ? px0 : x0, z0, isX ? px1 : x1, z1);
    }
    const [ox, oz] = OUT[o];
    // the outer face: windows high up, buttresses, a plinth
    const ex = o === "e" ? x1 - 0.12 : x0 + 0.12, ez = o === "s" ? z1 - 0.12 : z0 + 0.12;
    const fx0 = ox === 0 ? x0 + 1 : ex, fz0 = ox === 0 ? ez : z0 + 1, fx1 = ox === 0 ? x1 - 1 : ex, fz1 = ox === 0 ? ez : z1 - 1;
    windowsAlong(full, fx0, fz0, fx1, fz1, y + 3.6, OUT[o], { step: 3.4, scale: 1.25, skip: (x) => o === "s" && Math.abs(x - cx) < 2.5 });
    if (o !== "s") buttresses(full, fx0, fz0, fx1, fz1, y, keepH - 1.4, OUT[o], 4.4);
    full.add("stone", bbox(Math.abs(fx1 - fx0) + (ox ? 0.4 : 2), 0.18, Math.abs(fz1 - fz0) + (oz ? 0.4 : 2), (fx0 + fx1) / 2 + ox * 0.1, y + keepH - 0.3, (fz0 + fz1) / 2 + oz * 0.1, 0.05));
  }
  full.add("stone", placed("cDoorway", cx, y, K.z1 - 0.1, 0, [1.2, 1.2, 1]));
  // the roof: a long pitched roof, its gables in stone, and two corner turrets on the front
  {
    const [r, g] = prism(K.x0, K.x1, K.z0, K.z1, y + keepH, 4.2, "x", 0.5);
    full.add("roof", r);
    full.add("stone", g);
    // (on the corners, standing out into the courtyard, never into the rooms)
    for (const tx of [K.x0 - 0.2, K.x1 + 0.2]) {
      const tz = K.z1 + 0.2, r = 1.15;
      full.add("stone", drum(r, keepH + 2.6, tx, y, tz, 24));
      cut.add("stone", drum(r, cutH, tx, y, tz, 24));
      full.add("stone", drum(r + 0.12, 0.35, tx, y + keepH + 2.3, tz, 24));
      full.add("roof", cone(r + 0.28, 3.0, tx, y + keepH + 2.6, tz, 24));
      full.add("accent", bbox(0.12, 0.8, 0.12, tx, y + keepH + 5.5, tz, 0.03));
      full.add("stone", placed("cSlit", tx + Math.sin(0.7) * r, y + 3.2, tz + Math.cos(0.7) * r, 0.7, 1.1));
      solid(tx - r, tz - r, tx + r, tz + r);
    }
  }

  // ---- inside the keep ---------------------------------------------------------------------------------------
  // floors: flagstones in the throne room (the stone material's top), planks in the wings
  kit.add("stone", bbox(I.x1 - I.x0 + 0.2, 0.06, I.z1 - I.z0 + 0.2, cx, y, (I.z0 + I.z1) / 2, 0.02));
  const plank = (x0, z0, x1, z1) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y + 0.075, (z0 + z1) / 2);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (x1 - x0), uv.getY(k) * (z1 - z0));
    kit.add("wood", g);
  };
  plank(I.x0, I.z0, cx - 4.4, I.z1);
  plank(cx + 4.4, I.z0, I.x1, I.z1);
  // inner walls, cut low so the rooms read from above, with doorways
  const inner = (x0, z0, x1, z1) => {
    kit.add("stone", bbox(x1 - x0 - 0.2, inH, z1 - z0 - 0.3, (x0 + x1) / 2, y, (z0 + z1) / 2, 0.06));
    solid(x0, z0, x1, z1);
  };
  const sideDoor = [I.z1 - 3, I.z1 - 1]; // from the throne room into the south rooms
  const midZ = I.z0 + 5; // the wall between each wing's north and south rooms
  for (const s of [-1, 1]) {
    const wx = s < 0 ? cx - 5 : cx + 4; // a tile-wide wall
    inner(wx, I.z0, wx + 1, sideDoor[0]);
    inner(wx, sideDoor[1], wx + 1, I.z1);
    const a = s < 0 ? I.x0 : cx + 5, b = s < 0 ? cx - 5 : I.x1;
    const d0 = s < 0 ? cx - 8 : cx + 6; // the doorway in the middle wall
    inner(a, midZ, d0, midZ + 1);
    inner(d0 + 2, midZ, b, midZ + 1);
  }
  // the throne room: carpet, pillars, the dais and the throne, braziers and banners
  {
    const g = new THREE.PlaneGeometry(2, I.z1 - I.z0 - 2.6).rotateX(-Math.PI / 2).translate(cx, y + 0.08, (I.z0 + 2.6 + I.z1) / 2);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: carpetTexture() }));
    m.receiveShadow = true;
    kit.extra = [m];
    for (const s of [-1, 1])
      for (const z of [I.z0 + 3.5, I.z0 + 6.5, I.z0 + 9.5]) {
        kit.add("stone", placed("cPillar", cx + s * 3.5, y, z, 0, [1, 1.15, 1]));
        solid(cx + s * 3.5 - 0.5, z - 0.5, cx + s * 3.5 + 0.5, z + 0.5);
      }
    kit.add("stone", bbox(5.2, 0.32, 2.6, cx, y, I.z0 + 1.3, 0.06));
    kit.add("stone", bbox(4.0, 0.3, 1.9, cx, y + 0.32, I.z0 + 1.05, 0.06));
    prop("pThrone", cx, I.z0 + 1.0, 0, 1.15, y + 0.62);
    solid(cx - 2, I.z0, cx + 2, I.z0 + 2);
    for (const s of [-1, 1]) {
      fx.push({ kind: "brazier", x: cx + s * 2.6, y: y + 0.08, z: I.z0 + 2.9, light: { intensity: 16, distance: 8, dy: 0.8 }, cull: 40 });
      solid(cx + s * 2.6 - 0.4, I.z0 + 2.5, cx + s * 2.6 + 0.4, I.z0 + 3.3);
    }
    people.push({ kind: "guard", x: cx - 1.6, z: I.z0 + 4.2, face: 0 }, { kind: "guard", x: cx + 1.6, z: I.z0 + 4.2, face: 0 });
    people.push({ kind: "noble", x: cx + 1.2, z: I.z0 + 2.4, face: 0.4 });
  }
  // west wing: barracks to the south, the armoury to the north
  {
    const x0 = I.x0, x1 = cx - 5;
    for (const z of [midZ + 2.1, midZ + 4.4]) {
      prop("pBed", x0 + 0.75, z, 0);
      solid(x0, z - 1.05, x0 + 1.5, z + 1.05);
    }
    prop("pCrate", x1 - 0.6, I.z1 - 0.5, 0.3);
    prop("pBarrel", x1 - 1.4, I.z1 - 0.5);
    solid(x1 - 2, I.z1 - 1, x1, I.z1);
    prop("pRack", (x0 + x1) / 2, I.z0 + 0.35, 0, 1);
    prop("pRack", x0 + 0.35, I.z0 + 3, Math.PI / 2, 1);
    solid(x0, I.z0, x1, I.z0 + 1);
    solid(x0, I.z0, x0 + 1, I.z0 + 4);
    for (const [bx, bz] of [[x1 - 0.6, I.z0 + 3.4], [x1 - 1.4, I.z0 + 3.6], [x1 - 0.7, I.z0 + 2.6]]) prop("pBarrel", bx, bz);
    solid(x1 - 2, I.z0 + 2, x1, I.z0 + 4);
  }
  // east wing: the feast hall to the south, the war room to the north
  {
    const x0 = cx + 5, x1 = I.x1, mx = (x0 + x1) / 2;
    prop("pFeast", mx, midZ + 3.2, 0, [0.85, 1, 1]);
    prop("pBench", mx, midZ + 2.25, 0, [0.85, 1, 1]);
    prop("pBench", mx, midZ + 4.15, 0, [0.85, 1, 1]);
    solid(x0 + 1, midZ + 2, x1 - 1, midZ + 5);
    prop("pMapTable", mx, I.z0 + 2.4);
    solid(mx - 1, I.z0 + 1, mx + 1, I.z0 + 4);
    fx.push({ kind: "brazier", x: x1 - 0.6, y: y + 0.08, z: I.z0 + 0.6, light: { intensity: 12, distance: 7, dy: 0.8 }, cull: 40 });
    solid(x1 - 1, I.z0, x1, I.z0 + 1);
    people.push({ kind: "noble", x: mx - 1.5, z: I.z0 + 2.2, face: 1.6 });
  }
  fx.push({ kind: "torch", x: cx - 3.9, y: y + 2.2, z: I.z1 - 2, light: { intensity: 7, distance: 6, dy: 0.5 }, cull: 40 });
  fx.push({ kind: "torch", x: cx + 3.9, y: y + 2.2, z: I.z1 - 2, light: { intensity: 7, distance: 6, dy: 0.5 }, cull: 40 });
  clearSolid(map, door[0], K.z1 - 1, door[1], K.z1);

  // ---- the courtyard ------------------------------------------------------------------------------------------
  prop("pWell", cx + 9, K.z1 + 3.5);
  solid(cx + 8, K.z1 + 2.5, cx + 10, K.z1 + 4.5);
  for (const [dx, dz, a] of [[-10, 3, 0.3], [-12, 5, -0.2], [-8, 5.5, 0.1]]) {
    prop("pDummy", cx + dx, K.z1 + dz, a);
    solid(cx + dx - 0.4, K.z1 + dz - 0.4, cx + dx + 0.4, K.z1 + dz + 0.4);
  }
  for (const [dx, dz, n] of [[13.5, 1.7, "pCrate"], [14.3, 2.6, "pCrate"], [13.4, 3.3, "pBarrel"], [-14.3, 1.6, "pBarrel"], [-13.5, 1.9, "pBarrel"]]) {
    prop(n, cx + dx, K.z1 + dz, dx * 0.1);
    solid(cx + dx - 0.4, K.z1 + dz - 0.4, cx + dx + 0.4, K.z1 + dz + 0.4);
  }

  // ---- materials and meshes ---------------------------------------------------------------------------------
  const S = STONES.sandstone;
  const mats = {
    stone: stoneMaterial(S[3], S[4]),
    roof: buildMaterial("roof", "#82302a"),
    wood: buildMaterial("wood"),
    accent: new THREE.MeshLambertMaterial({ color: "#d8a838", emissive: "#3a2408" }),
    props: propsMaterial(),
  };
  const group = new THREE.Group();
  group.add(kit.build(mats), props.build(mats));
  for (const m of kit.extra ?? []) group.add(m);
  const fullG = full.build(mats), cutG = cut.build(mats);
  cutG.visible = false;
  group.add(fullG, cutG);

  // banners: on the gatehouse and the front wall outside, and behind the throne
  const banTex = bannerTexture("#a3222a", "#5c1014");
  const banMat = new THREE.MeshLambertMaterial({ map: banTex, alphaTest: 0.5, side: THREE.DoubleSide });
  const banner = (bx, by, bz, s = 1, yaw = 0) => {
    const g = new THREE.PlaneGeometry((14 / PX) * s, (30 / PX) * s);
    g.translate(0, (-30 / PX / 2) * s, 0);
    const m = new THREE.Mesh(g, banMat);
    m.position.set(bx, by, bz);
    m.rotation.y = yaw;
    m.castShadow = true;
    group.add(m);
  };
  for (const bx of [cx - 7, cx - 11, cx + 7, cx + 11]) banner(bx, y + wallH - 0.9, Z1 + 0.03, 1.3);
  for (const s of [-1, 1]) banner(cx + s * 3.1, y + gh - 0.8, Z1 + 1.53, 1.4);
  for (const s of [-1, 1]) banner(cx + s * 2.2, y + 4.4, I.z0 + 0.05, 1.9);

  scene.add(group);

  const keep = {
    bounds: { x0: K.x0, x1: K.x1, z0: K.z0, z1: K.z1 },
    inside: false,
    /** Lift the roof off (true) or put it back. */
    setInside(v) {
      if (v === this.inside) return;
      this.inside = v;
      fullG.visible = !v;
      cutG.visible = v;
    },
    contains(x, z) {
      return x > I.x0 && x < I.x1 && z > I.z0 && z < K.z1 - 0.2;
    },
  };

  return {
    group,
    towerTops,
    keep,
    fx,
    people,
    gate,
    courtyard: { x: cx, y, z: K.z1 + 4 },
    spawn: { x: cx + 0.5, z: Z1 + 5.5 },
    // where House Mars's five spend their day (never where the gatehouse or the wall hides them from the camera), and where they stand when called to the throne room
    posts: {
      tullia: { x: cx + 7, z: K.z1 + 1.8, face: 0.7 },
      decimus: { x: cx - 9.4, z: K.z1 + 1.7, face: 0.3 },
      oswin: { x: cx + 7.3, z: midZ + 1.6, face: 0.3 },
      ione: { x: cx - 7.2, z: midZ + 3.2, face: 0.5 },
      sabra: { x: cx - 10.6, z: Z1 + 3.4, face: 0.5 },
    },
    council: {
      kael: { x: cx, z: I.z0 + 7.2 },
      decimus: { x: cx - 0.2, z: I.z0 + 4.7, face: 0 },
      tullia: { x: cx - 2.1, z: I.z0 + 6.1, face: 1.1 },
      oswin: { x: cx + 2.1, z: I.z0 + 6.3, face: -1.1 },
      ione: { x: cx + 2.0, z: I.z0 + 8.4, face: -2.0 },
      sabra: { x: cx - 2.2, z: I.z0 + 8.6, face: 2.0 },
    },
    bounds: { X0, X1, Z0, Z1 },
  };
}
