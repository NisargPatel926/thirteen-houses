// Cliff stones: the stacked-boulder wall modules modelled in Blender (kit.glb "cliff.N") set along every
// cliff edge of a terrain chunk, turned to face out of the cliff, stretched to its height (stacked for
// tall cliffs) and tinted with the region's rock colour. One instanced mesh per module per chunk.

import * as THREE from "three";
import { hash2 } from "../util/rng.js";
import { rockTint } from "./terrainMesh.js";

const SPACING = 0.5; // a module every this many units along a wall (they're a little wider: they overlap)
let material = null;

/** The stones for one chunk's walls (from buildTerrainChunk's mesh.userData.walls), or null if none. */
export function buildCliffs(walls, modules) {
  if (!walls?.length || !modules?.length) return null;
  material ??= new THREE.MeshLambertMaterial({ vertexColors: true });
  const per = modules.map(() => []);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < walls.length; i += 9) {
    const ax = walls[i], az = walls[i + 1], bx = walls[i + 2], bz = walls[i + 3];
    const nx = walls[i + 4], nz = walls[i + 5], top = walls[i + 6], bot = walls[i + 7], t = walls[i + 8];
    const h = top - bot;
    if (h < 0.15) continue;
    const len = Math.hypot(bx - ax, bz - az);
    const r = hash2(Math.floor((ax + bx) * 50), Math.floor((az + bz) * 50), 61);
    // short pieces get a module now and then, long ones one every SPACING
    let n = Math.floor(len / SPACING + r);
    if (n === 0) continue;
    const levels = Math.max(1, Math.round(h));
    const yaw = Math.atan2(nx, nz);
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n;
      const x = ax + (bx - ax) * f - nx * 0.04, z = az + (bz - az) * f - nz * 0.04;
      for (let lv = 0; lv < levels; lv++) {
        const rr = hash2(Math.floor(x * 97 + lv * 13), Math.floor(z * 89), 67);
        q.setFromAxisAngle(up, yaw + (rr - 0.5) * 0.3);
        s.set(0.7 + rr * 0.35, h / levels, 0.8 + rr * 0.5);
        m.compose(v.set(x, bot + (lv * h) / levels, z), q, s);
        per[Math.floor(rr * 997) % modules.length].push(m.clone(), t);
      }
    }
  }
  const group = new THREE.Group();
  const c = new THREE.Color();
  per.forEach((list, vi) => {
    if (!list.length) return;
    const count = list.length / 2;
    const mesh = new THREE.InstancedMesh(modules[vi].geo, material, count);
    for (let k = 0; k < count; k++) {
      mesh.setMatrixAt(k, list[k * 2]);
      const rr = hash2(k, vi, 71);
      mesh.setColorAt(k, c.copy(rockTint(list[k * 2 + 1])).multiplyScalar(1.25 + rr * 0.3));
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  });
  return group;
}
