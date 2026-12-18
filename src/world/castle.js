// Castra Martis: House Mars's keep on the wolf mesa. A walled court, a stepped keep, a gatehouse facing
// the valley, and two great round towers flanking the front wall, braziers burning on their tops.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MESA, flatten, markSolid, clearSolid, T } from "./heightmap.js";
import { stoneWallTexture, stoneTopTexture, roofTexture, woodTexture, gateTexture, Pix, pixelTexture } from "./textures.js";
import { drawSigil } from "../ui/sigils.js";
import { PX } from "../config.js";

// Box with world-scaled UVs so stone courses keep one size everywhere (texture covers `tw` units).
export function box(w, h, d, x, y, z, tw = 2) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let k = 0; k < uv.count; k++) {
    const nx = Math.abs(n.getX(k)), ny = Math.abs(n.getY(k));
    const su = nx > 0.5 ? d : w, sv = ny > 0.5 ? d : h;
    uv.setXY(k, (uv.getX(k) * su) / tw, (uv.getY(k) * sv) / tw);
  }
  g.translate(x, y + h / 2, z);
  return g;
}

export function cylinder(r, h, x, y, z, seg = 14, tw = 2) {
  const g = new THREE.CylinderGeometry(r, r, h, seg, 1, true);
  const uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * 2 * Math.PI * r) / tw, (uv.getY(k) * h) / tw);
  g.translate(x, y + h / 2, z);
  return g;
}

export function disc(r, x, y, z, seg = 14) {
  const g = new THREE.CircleGeometry(r, seg);
  g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * r, uv.getY(k) * r);
  g.translate(x, y, z);
  return g;
}

// merlons along a straight wall top
export function crenels(x0, z0, x1, z1, y, thick = 0.5, size = 0.5, gap = 0.5) {
  const out = [];
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.floor(len / (size + gap));
  const dx = (x1 - x0) / len, dz = (z1 - z0) / len;
  for (let k = 0; k <= n; k++) {
    const t = k * (size + gap) + size / 2;
    if (t > len) break;
    const x = x0 + dx * t, z = z0 + dz * t;
    const horizontal = Math.abs(dx) > Math.abs(dz);
    out.push(box(horizontal ? size : thick, 0.5, horizontal ? thick : size, x, y, z));
  }
  return out;
}

export function ringCrenels(cx, cz, r, y, count = 12) {
  const out = [];
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2;
    const g = box(0.55, 0.55, 0.45, 0, 0, 0);
    g.rotateY(-a);
    g.translate(cx + Math.cos(a) * (r - 0.22), y, cz + Math.sin(a) * (r - 0.22));
    out.push(g);
  }
  return out;
}

// A hanging banner with the wolf: plane sprite with its own pixel texture.
export function bannerTexture(color, dark, sigil = "wolf") {
  const p = new Pix(14, 30);
  for (let y = 0; y < 30; y++)
    for (let x = 0; x < 14; x++) {
      // swallow-tailed bottom
      if (y > 24 && Math.abs(x - 6.5) < (y - 24) * 1.1) continue;
      const edge = x === 0 || x === 13 || y === 0;
      p.set(x, y, edge ? "#d8a84a" : x === 1 || x === 12 ? dark : color);
    }
  p.rect(0, 0, 14, 2, "#3a2414");
  drawSigil(p, sigil, 2, 8, 10, "#1a0a0a", "#f0d8b0");
  p.outline(0, 0, 14, 30, "#1a0a0a");
  return pixelTexture(p.flush());
}

export function buildCastle(map, scene) {
  const top = MESA.h;
  const cx = MESA.cx, cz = MESA.cz;
  // footprint
  const X0 = cx - 11, X1 = cx + 11, Z0 = cz - 7, Z1 = cz + 6;
  flatten(map, X0 - 2, Z0 - 2, X1 + 2, Z1 + 2, top, T.SOIL);
  flatten(map, X0 + 1, Z0 + 1, X1 - 1, Z1 - 1, top, T.PAVE);
  // the approach in front of the gate
  flatten(map, cx - 3, Z1, cx + 2, Z1 + 3, top, T.PAVE);

  const wallH = 3.2, wallT = 1;
  const walls = [], tops = [], roofs = [], woods = [];

  // curtain walls (front wall split for the gate)
  walls.push(box(X1 - X0, wallH, wallT, cx, top, Z0 + 0.5));
  walls.push(box(wallT, wallH, Z1 - Z0, X0 + 0.5, top, (Z0 + Z1) / 2));
  walls.push(box(wallT, wallH, Z1 - Z0, X1 - 0.5, top, (Z0 + Z1) / 2));
  const gateHalf = 1.5;
  walls.push(box(cx - gateHalf - X0, wallH, wallT, (X0 + cx - gateHalf) / 2, top, Z1 - 0.5));
  walls.push(box(X1 - (cx + gateHalf), wallH, wallT, (X1 + cx + gateHalf) / 2, top, Z1 - 0.5));
  // walkway tops and battlements
  tops.push(box(X1 - X0, 0.12, wallT, cx, top + wallH, Z0 + 0.5, 1));
  tops.push(box(wallT, 0.12, Z1 - Z0, X0 + 0.5, top + wallH, (Z0 + Z1) / 2, 1));
  tops.push(box(wallT, 0.12, Z1 - Z0, X1 - 0.5, top + wallH, (Z0 + Z1) / 2, 1));
  walls.push(...crenels(X0, Z0 + 0.2, X1, Z0 + 0.2, top + wallH, 0.4));
  walls.push(...crenels(X0 + 0.2, Z0, X0 + 0.2, Z1, top + wallH, 0.4));
  walls.push(...crenels(X1 - 0.2, Z0, X1 - 0.2, Z1, top + wallH, 0.4));
  walls.push(...crenels(X0, Z1 - 0.2, cx - 2.6, Z1 - 0.2, top + wallH, 0.4));
  walls.push(...crenels(cx + 2.6, Z1 - 0.2, X1, Z1 - 0.2, top + wallH, 0.4));
  tops.push(box(cx - gateHalf - X0, 0.12, wallT, (X0 + cx - gateHalf) / 2, top + wallH, Z1 - 0.5, 1));
  tops.push(box(X1 - (cx + gateHalf), 0.12, wallT, (X1 + cx + gateHalf) / 2, top + wallH, Z1 - 0.5, 1));

  // gatehouse: two short square towers either side of the arch, joined by a bridge of stone above it
  const gh = 4.6;
  walls.push(box(1.6, gh, 2, cx - 2.3, top, Z1 - 0.3));
  walls.push(box(1.6, gh, 2, cx + 2.3, top, Z1 - 0.3));
  walls.push(box(3, gh - 3, 2, cx, top + 3, Z1 - 0.3));
  tops.push(box(6.2, 0.12, 2, cx, top + gh, Z1 - 0.3, 1));
  walls.push(...crenels(cx - 3.1, Z1 + 0.55, cx + 3.1, Z1 + 0.55, top + gh, 0.4));

  // keep: two stepped blocks at the back of the court, with a pitched roof on the upper one
  const kx0 = cx - 5, kx1 = cx + 5, kz0 = Z0 + 1, kz1 = Z0 + 6;
  walls.push(box(kx1 - kx0, 5, kz1 - kz0, cx, top, (kz0 + kz1) / 2));
  tops.push(box(kx1 - kx0, 0.12, kz1 - kz0, cx, top + 5, (kz0 + kz1) / 2, 1));
  walls.push(...crenels(kx0, kz1 - 0.2, kx1, kz1 - 0.2, top + 5, 0.4));
  walls.push(...crenels(kx0 + 0.2, kz0, kx0 + 0.2, kz1, top + 5, 0.4));
  walls.push(...crenels(kx1 - 0.2, kz0, kx1 - 0.2, kz1, top + 5, 0.4));
  walls.push(box(6, 2.6, 3.4, cx, top + 5, kz0 + 2));
  // pitched roof (a prism)
  {
    const g = new THREE.CylinderGeometry(2.4, 2.4, 6.8, 3, 1);
    g.rotateZ(Math.PI / 2);
    g.rotateX(Math.PI / 2 + Math.PI);
    g.scale(1, 0.75, 1);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 5, uv.getY(k) * 6.8);
    g.translate(cx, top + 7.6 + 0.6, kz0 + 2);
    roofs.push(g);
  }
  // keep door
  woods.push(box(1.6, 2.2, 0.15, cx, top, kz1 + 0.05, 1));

  // the two great towers that flank the front wall
  const towers = [
    { x: X0 + 0.5, z: Z1 - 0.5, r: 2.4, h: 8.5, name: "Phobos Tower" },
    { x: X1 - 0.5, z: Z1 - 0.5, r: 2.4, h: 8.5, name: "Deimos Tower" },
    { x: X0 + 0.5, z: Z0 + 0.5, r: 1.6, h: 5.5 },
    { x: X1 - 0.5, z: Z0 + 0.5, r: 1.6, h: 5.5 },
  ];
  const towerTops = [];
  for (const t of towers) {
    walls.push(cylinder(t.r, t.h, t.x, top, t.z));
    // a corbelled ring that juts out under the battlements
    walls.push(cylinder(t.r + 0.25, 0.6, t.x, top + t.h - 0.6, t.z));
    tops.push(disc(t.r + 0.25, t.x, top + t.h, t.z));
    walls.push(...ringCrenels(t.x, t.z, t.r + 0.25, top + t.h, t.r > 2 ? 14 : 10));
    // arrow slits
    for (let s = 0; s < 2; s++) {
      const g = box(0.25, 0.9, 0.1, t.x, top + 2 + s * 2.8, t.z + t.r + 0.01, 1);
      woods.push(g);
    }
    towerTops.push({ x: t.x, y: top + t.h, z: t.z, big: t.r > 2, name: t.name });
  }

  const wallTex = stoneWallTexture();
  const mats = {
    wall: new THREE.MeshLambertMaterial({ map: wallTex }),
    top: new THREE.MeshLambertMaterial({ map: stoneTopTexture() }),
    roof: new THREE.MeshLambertMaterial({ map: roofTexture() }),
    wood: new THREE.MeshLambertMaterial({ map: woodTexture(), color: "#7a6a62" }),
  };
  const group = new THREE.Group();
  for (const [list, mat] of [[walls, mats.wall], [tops, mats.top], [roofs, mats.roof], [woods, mats.wood]]) {
    const m = new THREE.Mesh(mergeGeometries(list.map((g) => g.toNonIndexed ? (g.index ? g.toNonIndexed() : g) : g)), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }

  // the gate: a door plane set into the arch
  {
    const g = new THREE.PlaneGeometry(2, 3);
    g.translate(cx, top + 1.5, Z1 + 0.71);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: gateTexture() }));
    m.receiveShadow = true;
    group.add(m);
  }

  // banners on the front wall and the gatehouse
  const banTex = bannerTexture("#a3222a", "#5c1014");
  const banMat = new THREE.MeshLambertMaterial({ map: banTex, alphaTest: 0.5, side: THREE.DoubleSide });
  const banPos = [cx - 6.5, cx - 3.6, cx + 3.6, cx + 6.5];
  for (const bx of banPos) {
    const g = new THREE.PlaneGeometry(14 / PX, 30 / PX);
    const isGate = Math.abs(bx - cx) < 4;
    g.translate(bx, top + (isGate ? gh : wallH) - 30 / PX / 2 - 0.15, Z1 + (isGate ? 0.72 : 0.02));
    const m = new THREE.Mesh(g, banMat);
    m.castShadow = true;
    group.add(m);
  }

  scene.add(group);

  // what blocks movement: walls, towers, keep (the gate arch stays open)
  markSolid(map, X0, Z0, X1, Z0 + 1);
  markSolid(map, X0, Z0, X0 + 1, Z1);
  markSolid(map, X1 - 1, Z0, X1, Z1);
  markSolid(map, X0, Z1 - 1, cx - gateHalf, Z1);
  markSolid(map, cx + gateHalf, Z1 - 1, X1, Z1);
  markSolid(map, cx - 3.1, Z1 - 1.3, cx - 1.5, Z1 + 0.7);
  markSolid(map, cx + 1.5, Z1 - 1.3, cx + 3.1, Z1 + 0.7);
  markSolid(map, kx0, kz0, kx1, kz1);
  for (const t of towers) markSolid(map, t.x - t.r, t.z - t.r, t.x + t.r, t.z + t.r);
  clearSolid(map, cx - 1.5, Z1 - 1.3, cx + 1.5, Z1 + 1);

  return {
    group,
    towerTops,
    gate: { x: cx, y: top, z: Z1 + 0.75 },
    courtyard: { x: cx, y: top, z: (kz1 + Z1) / 2 + 0.5 },
    spawn: { x: cx + 0.5, z: Z1 + 4.5 },
    bounds: { X0, X1, Z0, Z1 },
  };
}
