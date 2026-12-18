// The battle stage: fights happen right where Kael stood, in the lit 3D world. The beasts are billboard
// sprites set down to Kael's left (west), lit by the sun and the fires, casting shadows like everything else.
// Kael keeps their place and turns to face them. The camera frames both sides; the HUD effects and plates are
// placed by projecting world positions to the internal-resolution screen.

import * as THREE from "three";
import { PX } from "../config.js";
import { pixelTexture } from "../world/textures.js";

/** Each art pixel of a beast covers this many screen pixels: big, like the brutes of the old 16-bit RPGs. */
export const BEAST_SCALE = 2;

// beasts stand in a loose staggered group: [dx, dz] in tiles from Kael
const SLOTS = [
  [[-10.5, 0]],
  [[-13.5, -1.8], [-9, 1.6]],
  [[-12.5, -2.6], [-8.5, 0.2], [-15.5, 2.2]],
];
// how far left of Kael the camera looks: Kael lands about three quarters across the screen
const FRAME_DX = -7;

export class BattleStage {
  constructor(scene, pitch, map, camera, flora) {
    this.flora = flora;
    this.scene = scene;
    this.pitch = pitch;
    this.map = map;
    this.camera = camera;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.beasts = [];
    this.center = new THREE.Vector3();
    this.textures = new Map();
    this.v = new THREE.Vector3();
  }

  tex(art) {
    if (!this.textures.has(art)) this.textures.set(art, pixelTexture(art));
    return this.textures.get(art);
  }

  /** Set the beasts down around Kael. shadowTex: the soft blob used under Kael's feet. */
  open(player, enemies, shadowTex) {
    this.close();
    this.player = player;
    const P = player.pos;
    this.origin = P.clone();
    const slots = SLOTS[enemies.length - 1] ?? SLOTS[0];
    enemies.forEach((e, k) => {
      const [dx, dz] = slots[k] ?? slots[0];
      const x = P.x + dx, z = P.z + dz;
      // stand on the ground there, unless it drops away (water, a cliff): then on Kael's level
      let y = this.map.heightAt(x, z);
      if (!(Math.abs(y - P.y) < 1.6)) y = P.y;
      const tex = this.tex(e.art);
      const w = (e.art.width * BEAST_SCALE) / PX, h = (e.art.height * BEAST_SCALE) / PX;
      const geo = new THREE.PlaneGeometry(w, h);
      geo.translate(0, h / 2 - 1 / PX, 0);
      const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, transparent: true });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -this.pitch;
      mesh.castShadow = true;
      mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5 });
      mesh.renderOrder = 3;
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.8, w * 0.32),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.renderOrder = 2;
      this.group.add(mesh, shadow);
      e.world = { x, y, z, mesh, shadow, h };
      this.beasts.push(e);
    });
    // frame the two sides, and clear the grass and trees off the field so nobody fights hidden in it
    this.center.set(P.x + FRAME_DX, P.y + 1, P.z - 0.2);
    this.flora?.setClear({ x0: P.x - 19, x1: P.x + 2, z0: P.z - 3.6, z1: P.z + 5 });
  }

  close() {
    for (const e of this.beasts) {
      e.world.mesh.geometry.dispose();
      e.world.mesh.material.dispose();
      e.world.mesh.customDepthMaterial.dispose();
      e.world.shadow.geometry.dispose();
      e.world.shadow.material.dispose();
    }
    this.group.clear();
    this.beasts = [];
    this.flora?.setClear(null);
  }

  /** Move the sprites to match the fight: offsets (in screen pixels), hit flashes, fades, a broken beast's slump. */
  sync(t) {
    const snap = (v) => Math.round(v * PX) / PX;
    for (const e of this.beasts) {
      const W = e.world;
      const jx = e.shake > 0 ? Math.round(Math.sin(t * 90) * 2) : 0;
      const bob = e.broken > 0 || e.dead ? 0 : Math.round(Math.sin(t * 3 + e.slot * 2)) * 1;
      const x = snap(W.x + (e.offX + jx) / PX), z = W.z + e.offZ;
      let g = W.y;
      if (e.offX || e.offZ) {
        const h = this.map.heightAt(x, z);
        if (Math.abs(h - W.y) < 1.6) g = h;
      }
      const y = snap(g + bob / PX);
      W.mesh.position.set(x, y, z);
      W.mesh.rotation.z = e.broken > 0 ? -0.14 : 0;
      W.mesh.material.opacity = e.alpha;
      W.mesh.material.emissive.setScalar(e.flash > 0 ? 1.4 : 0);
      W.mesh.visible = W.shadow.visible = e.alpha > 0;
      W.shadow.material.opacity = e.alpha;
      W.shadow.position.set(x, g + 0.03, z + 0.1);
    }
  }

  /** World position to internal-resolution screen pixels. */
  project(x, y, z, W, H) {
    const v = this.v.set(x, y, z).project(this.camera);
    return { x: Math.round(((v.x + 1) / 2) * W), y: Math.round(((1 - v.y) / 2) * H) };
  }
}
