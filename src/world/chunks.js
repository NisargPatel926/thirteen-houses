// Streams the valley around Kael: terrain chunks are built as they come into view, a few milliseconds
// of building per frame so walking never hitches, and thrown away once far behind; the plants of the
// same chunks are swapped into the instanced meshes.

import { CHUNK, buildTerrainChunk, buildTerrainChunkSteps, terrainMaterial } from "./terrainMesh.js";
import { buildCliffs } from "./cliffs.js";

const FRAME_MS = 4; // building time allowed per frame while walking

// how far around the player to keep the world, in tiles, measured across and up the screen (more lies
// ahead, up the screen, than behind)
const AHEAD = 44, BEHIND = 26, SIDE = 46;
const KEEP = 1.5; // built chunks are kept until this many window-widths away

export class ChunkStreamer {
  constructor(map, ground, scene, flora, reach = 1, cliffs = null, yaw = 0) {
    this.cliffModules = cliffs;
    this.yaw = yaw;
    this.reach = reach;
    this.map = map;
    this.atlas = ground;
    this.scene = scene;
    this.flora = flora;
    this.mat = terrainMaterial(ground, map);
    this.CW = Math.ceil(map.W / CHUNK);
    this.CH = Math.ceil(map.H / CHUNK);
    this.built = new Map(); // chunk index -> mesh
    this.pending = null; // { c, it }: a chunk being built over several frames
  }

  /** Chunks inside the view window: SIDE either side of Kael across the screen, AHEAD up it and BEHIND
   * down it, turned by the camera's yaw (each chunk counts if any of it can fall inside). */
  wanted(x, z) {
    const out = [];
    const k = this.reach;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const pad = CHUNK * 0.71;
    const R = Math.hypot(SIDE, AHEAD) * k + pad;
    const ci0 = Math.max(0, Math.floor((x - R) / CHUNK)), ci1 = Math.min(this.CW - 1, Math.floor((x + R) / CHUNK));
    const cj0 = Math.max(0, Math.floor((z - R) / CHUNK)), cj1 = Math.min(this.CH - 1, Math.floor((z + R) / CHUNK));
    for (let cj = cj0; cj <= cj1; cj++)
      for (let ci = ci0; ci <= ci1; ci++) {
        const dx = (ci + 0.5) * CHUNK - x, dz = (cj + 0.5) * CHUNK - z;
        const across = dx * c - dz * s; // along the screen's right
        const down = dx * s + dz * c; // toward the camera
        if (Math.abs(across) > SIDE * k + pad || down > BEHIND * k + pad || -down > AHEAD * k + pad) continue;
        out.push(cj * this.CW + ci);
      }
    return out;
  }

  build(c) {
    if (this.built.has(c)) return;
    if (this.pending?.c === c) this.pending = null;
    this.add(c, buildTerrainChunk(this.map, this.atlas, this.mat, c % this.CW, Math.floor(c / this.CW)));
  }

  add(c, mesh) {
    const stones = buildCliffs(mesh.userData.walls, this.cliffModules);
    if (stones) mesh.add(stones);
    this.scene.add(mesh);
    this.built.set(c, mesh);
  }

  /** Work on chunks in `want` order until `ms` milliseconds are used up. */
  step(want, ms) {
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      if (!this.pending) {
        const c = want.find((w) => !this.built.has(w));
        if (c === undefined) return;
        this.pending = { c, it: buildTerrainChunkSteps(this.map, this.atlas, this.mat, c % this.CW, Math.floor(c / this.CW)) };
      }
      const r = this.pending.it.next();
      if (r.done) {
        this.add(this.pending.c, r.value);
        this.pending = null;
      }
    }
  }

  /** Rebuild one chunk's mesh (after a structure reshapes the ground). */
  dispose(m) {
    this.scene.remove(m);
    m.geometry.dispose();
    m.traverse((o) => o.isInstancedMesh && o.dispose());
  }

  invalidate(c) {
    const m = this.built.get(c);
    if (m) {
      this.dispose(m);
      this.built.delete(c);
    }
    if (this.pending?.c === c) this.pending = null;
  }

  /** Call every frame. `now` builds everything needed at once (first frame, teleports). */
  update(x, z, now = false) {
    const want = this.wanted(x, z);
    // nearest first
    const cx = x / CHUNK - 0.5, cz = z / CHUNK - 0.5;
    want.sort((a, b) => {
      const da = Math.hypot((a % this.CW) - cx, Math.floor(a / this.CW) - cz);
      const db = Math.hypot((b % this.CW) - cx, Math.floor(b / this.CW) - cz);
      return da - db;
    });
    if (now) for (const c of want) this.build(c);
    else {
      // a half-built chunk that's no longer wanted (after a long sprint) is dropped
      if (this.pending && !want.includes(this.pending.c)) this.pending = null;
      this.step(want, FRAME_MS);
    }
    this.flora.setActive([...want].sort((a, b) => a - b));

    // drop chunks well outside the window
    for (const [c, m] of this.built) {
      const ci = c % this.CW, cj = Math.floor(c / this.CW);
      const dist = Math.hypot((ci + 0.5) * CHUNK - x, (cj + 0.5) * CHUNK - z);
      if (dist > Math.hypot(SIDE, AHEAD) * this.reach * KEEP + CHUNK) {
        this.dispose(m);
        this.built.delete(c);
      }
    }
  }
}
