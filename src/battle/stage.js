// The battle stage: fights happen right where Kael stood, in the lit 3D world. The beasts are rigged 3D
// models set down to Kael's left (west), facing east, lit by the sun and the fires and casting shadows.
// Kael keeps their place and turns to face them. The camera frames both sides; the HUD effects and plates are
// placed by projecting world positions to the internal-resolution screen.

import * as THREE from "three";
import { buildBeast, animateBeast } from "../entities/models.js";

/** Portrait sprites: each art pixel covers this many HUD pixels. */
export const BEAST_SCALE = 1;
/** Beasts are built life-size; in a fight they're shown this much larger so they read against Kael. */
const BEAST_SIZE = 1.9;

// beasts stand in a loose staggered group: [dx, dz] in tiles from Kael
const SLOTS = [
  [[-10.5, 0]],
  [[-13.5, -1.8], [-9, 1.6]],
  [[-13.5, -2.6], [-8.5, 0.2], [-15.5, 2.2]],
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
    this.v = new THREE.Vector3();
    this.v2 = new THREE.Vector3();
  }

  /** HUD pixels per world unit around the stage (for turning screen offsets into world ones). */
  ppu(W, H) {
    if (!W || !H) return 11;
    const c = this.center;
    const a = this.project(c.x, c.y, c.z, W, H), b = this.project(c.x + 1, c.y, c.z, W, H);
    return Math.max(1, Math.abs(b.x - a.x));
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
      const [shape, ramp, extra] = e.model;
      const model = buildBeast(shape, ramp, extra);
      model.root.scale.setScalar(BEAST_SIZE);
      model.root.rotation.y = 0; // facing +x, toward Kael
      const w = model.length * BEAST_SIZE, h = model.height * BEAST_SIZE;
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.9, w * 0.5),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.renderOrder = 2;
      const mesh = model.root;
      this.group.add(mesh, shadow);
      e.world = { x, y, z, mesh, shadow, h, model, scale: BEAST_SIZE, prevOff: 0, attack: -1, walk: 0, speed: 0 };
      this.beasts.push(e);
    });
    // frame the two sides, and clear the grass and trees off the field so nobody fights hidden in it
    this.center.set(P.x + FRAME_DX, P.y + 1, P.z - 0.2);
    this.flora?.setClear({ x0: P.x - 19, x1: P.x + 2, z0: P.z - 3.6, z1: P.z + 5 });
  }

  close() {
    for (const e of this.beasts) {
      e.world.mesh.traverse((o) => o.isMesh && o.geometry.dispose());
      e.world.model.mat.dispose();
      e.world.shadow.geometry.dispose();
      e.world.shadow.material.dispose();
    }
    this.group.clear();
    this.beasts = [];
    this.flora?.setClear(null);
  }

  /** Pose the beasts for the fight: offsets (HUD pixels), runs, lunges, hit flinches, fades, a broken slump. */
  sync(t, dt = 0.016, ppu = 11) {
    for (const e of this.beasts) {
      const W = e.world;
      const jx = e.shake > 0 ? Math.sin(t * 90) * 2 : 0;
      const x = W.x + (e.offX + jx) / ppu, z = W.z + e.offZ;
      let g = W.y;
      if (e.offX || e.offZ) {
        const h = this.map.heightAt(x, z);
        if (Math.abs(h - W.y) < 1.6) g = h;
      }
      W.mesh.position.set(x, g, z);
      // running in and back when the offset moves; at the far end of a run, lunge
      const v = Math.abs(e.offX - W.prevOff) / Math.max(dt, 1e-3);
      W.prevOff = e.offX;
      const running = v > 20;
      W.speed += ((running ? 1.4 : 0) - W.speed) * Math.min(1, dt * 12);
      W.walk += dt * (running ? 16 : 0);
      if (!running && Math.abs(e.offX) > 8) W.attack = W.attack < 0 ? 0 : Math.min(1, W.attack + dt * 3);
      else if (running || e.offX === 0) W.attack = -1;
      animateBeast(W.model, {
        t, seed: e.slot * 2.1, walk: W.walk, speed: W.speed, attack: W.attack,
        hurt: e.flash > 0 || e.shake > 0 ? 1 - e.shake / 0.25 : 0,
        broken: e.broken > 0, dead: e.dead,
      });
      const mat = W.model.mat;
      mat.transparent = e.alpha < 1;
      mat.opacity = e.alpha;
      mat.emissive.setScalar(e.flash > 0 ? 0.9 : 0);
      W.mesh.visible = W.shadow.visible = e.alpha > 0;
      W.shadow.material.opacity = e.alpha;
      W.shadow.position.set(x, g + 0.03, z);
    }
  }

  /** World position to internal-resolution screen pixels. */
  project(x, y, z, W, H) {
    const v = this.v.set(x, y, z).project(this.camera);
    return { x: Math.round(((v.x + 1) / 2) * W), y: Math.round(((1 - v.y) / 2) * H) };
  }
}
