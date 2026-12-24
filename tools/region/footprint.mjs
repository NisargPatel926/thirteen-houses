// What a building really covers: the same code that draws it is run with a Mason that keeps only the corners,
// so roofs, steps, awnings and chimneys all count when things are given their place.

import * as THREE from "three";
import { Mason } from "../../src/region/mason.js";
import { house, prop, lone } from "../../src/region/houses.js";
import { LANDMARKS, bridge, portal, span } from "../../src/region/landmarks.js";

const block = (w, h, d) => ({ geo: new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0) }), many = (g) => Array.from({ length: 12 }, () => g);
const stand = new Proxy({}, { get: (_, k) => many(k === "crag" ? block(3.4, 1.4, 3.4) : block(1, 0.8, 1)) });
const wood = new Proxy({}, { get: () => many(block(1, 0.9, 1).geo) });
export const kit = { kinds: stand, castle: wood };

class Survey extends Mason {
  door(x, y, z, yaw, o) { if (Math.abs(yaw) < 0.01 && this.doors) this.doors.push(this.at(x, y, z)); return super.door(x, y, z, yaw, o); }
}
const nothing = { fire() {}, spin() {}, tree() {}, beam() {}, boat() {} };

/** Every triangle of a thing as [x, y, z] corners, nine numbers each, and where its front doors are. */
export function survey(draw) {
  const b = new Survey(), f = new Survey();
  b.doors = []; f.doors = b.doors;
  draw(b, f);
  const tris = [];
  for (const m of [b, f]) for (const k of m.idx) tris.push(m.pos[k * 3], m.pos[k * 3 + 1], m.pos[k * 3 + 2]);
  return { tris, doors: b.doors, lamps: [...b.lamps, ...f.lamps] };
}
/** The plan extent of those triangles: [x0, z0, x1, z1]. */
export function extent(tris) {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (let k = 0; k < tris.length; k += 3) { a = Math.min(a, tris[k]); c = Math.max(c, tris[k]); b = Math.min(b, tris[k + 2]); d = Math.max(d, tris[k + 2]); }
  return [a, b, c, d];
}
/** Visit points all over each triangle, seen from above, no further apart than `step`. */
export function eachPoint(tris, step, f) {
  for (let k = 0; k < tris.length; k += 9) {
    const ax = tris[k], az = tris[k + 2], bx = tris[k + 3] - ax, bz = tris[k + 5] - az, cx = tris[k + 6] - ax, cz = tris[k + 8] - az;
    const n = Math.max(1, Math.ceil(Math.max(Math.hypot(bx, bz), Math.hypot(cx, cz), Math.hypot(cx - bx, cz - bz)) / step));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) f(ax + (bx * i + cx * j) / n, az + (bz * i + cz * j) / n);
  }
}
export const houseAt = (h, style) => survey((b, f) => house(b, f, h, style));
export const markAt = (m, land, tile) => survey((b, f) => { b.frame(m.x, m.y, m.z, m.turn); f.frame(m.x, m.y, m.z, m.turn); LANDMARKS[m.kind](b, f, { ...nothing, kit, land, tile, busy: (x, z, r) => land.roomAt !== undefined && land.roomAt(x, z) < r }, m.o ?? {}); });
export const propAt = (kind, x, y, z, yaw, seed) => survey((b, f) => prop(f, kit, kind, x, y, z, yaw, seed));
export const bridgeAt = (r) => survey((b) => bridge(b, r));
export const portalAt = (p) => survey((b) => portal(b, { ...nothing, kit }, p));
export const spanAt = (land, A, B) => survey((b, f) => span(b, f, land, A, B));
export const loneAt = (q, at) => survey((b, f) => lone(b, f, q, at));
export const BLOOM = /^(flowers|scrub)/;
