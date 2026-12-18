// Streams the valley around Kael: terrain chunks are built as they come into view (a couple per frame)
// and thrown away once far behind; the plants of the same chunks are swapped into the instanced meshes.

import { CHUNK, buildTerrainChunk, terrainMaterial } from "./terrainMesh.js";

// how far around the player to keep the world, in tiles (the camera looks north, so more lies ahead)
const AHEAD = 44, BEHIND = 26, SIDE = 46;
const KEEP = 1.5; // built chunks are kept until this many window-widths away

export class ChunkStreamer {
  constructor(map, atlas, scene, flora, reach = 1) {
    this.reach = reach;
    this.map = map;
    this.atlas = atlas;
    this.scene = scene;
    this.flora = flora;
    this.mat = terrainMaterial(atlas, map);
    this.CW = Math.ceil(map.W / CHUNK);
    this.CH = Math.ceil(map.H / CHUNK);
    this.built = new Map(); // chunk index -> mesh
    this.queue = [];
  }

  wanted(x, z) {
    const out = [];
    const k = this.reach;
    const ci0 = Math.max(0, Math.floor((x - SIDE * k) / CHUNK)), ci1 = Math.min(this.CW - 1, Math.floor((x + SIDE * k) / CHUNK));
    const cj0 = Math.max(0, Math.floor((z - AHEAD * k) / CHUNK)), cj1 = Math.min(this.CH - 1, Math.floor((z + BEHIND * k) / CHUNK));
    for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) out.push(cj * this.CW + ci);
    return out;
  }

  build(c) {
    if (this.built.has(c)) return;
    const mesh = buildTerrainChunk(this.map, this.atlas, this.mat, c % this.CW, Math.floor(c / this.CW));
    this.scene.add(mesh);
    this.built.set(c, mesh);
  }

  /** Rebuild one chunk's mesh (after a structure reshapes the ground). */
  invalidate(c) {
    const m = this.built.get(c);
    if (m) {
      this.scene.remove(m);
      m.geometry.dispose();
      this.built.delete(c);
    }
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
    let budget = now ? Infinity : 2;
    for (const c of want) {
      if (this.built.has(c)) continue;
      if (budget-- <= 0) break;
      this.build(c);
    }
    this.flora.setActive([...want].sort((a, b) => a - b));

    // drop chunks well outside the window
    for (const [c, m] of this.built) {
      const ci = c % this.CW, cj = Math.floor(c / this.CW);
      const dx = Math.abs((ci + 0.5) * CHUNK - x), dz = Math.abs((cj + 0.5) * CHUNK - z);
      if (dx > SIDE * this.reach * KEEP + CHUNK || dz > AHEAD * this.reach * KEEP + CHUNK) {
        this.scene.remove(m);
        m.geometry.dispose();
        this.built.delete(c);
      }
    }
  }
}
