// Castle gates that open for whoever walks up to them. Each gate is a fixed dark arch frame plus two
// oak leaves hinged at the sides of the archway; when someone comes near, the leaves swing inward
// (into the gate passage) and close again once they have gone. A gate can be locked (never opens) or held open.

import * as THREE from "three";
import { gateTextures } from "./buildMats.js";

const OPEN_ANGLE = 1.45; // radians: nearly flat against the passage walls
const SPEED = 1.6; // opening per second (0..1)

export class Gates {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    const t = gateTextures();
    this.frameMat = new THREE.MeshLambertMaterial({ map: t.frame, alphaTest: 0.5 });
    this.leafMat = new THREE.MeshLambertMaterial({ map: t.leaves, alphaTest: 0.5, side: THREE.DoubleSide });
    this.leafDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t.leaves, alphaTest: 0.5 });
  }

  /** A gate whose doorway is centred on x, standing on y, with its front face at z; scale stretches it taller. */
  add(x, y, z, scale = 1, name = "", width = 2) {
    const W = width, H = 3 * scale;
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(W, H), this.frameMat);
    frame.position.set(x, y + H / 2, z + 0.01);
    frame.receiveShadow = true;
    this.scene.add(frame);
    const leaf = (side) => {
      // side -1: the left leaf, hinged at x - 1; +1: the right leaf, hinged at x + 1
      const g = new THREE.PlaneGeometry(W / 2, H);
      const uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, side < 0 ? uv.getX(k) * 0.5 : 0.5 + uv.getX(k) * 0.5);
      g.translate(-side * W / 4, H / 2, 0);
      const m = new THREE.Mesh(g, this.leafMat);
      m.castShadow = true;
      m.receiveShadow = true;
      m.customDepthMaterial = this.leafDepth;
      const pivot = new THREE.Group();
      pivot.position.set(x + side * (W / 2), y, z);
      pivot.add(m);
      this.scene.add(pivot);
      return pivot;
    };
    const g = { x, y, z, name, left: leaf(-1), right: leaf(1), open: 0, want: false, locked: false, held: false };
    this.list.push(g);
    return g;
  }

  /**
   * Open the gates that someone stands near, close the rest. actors: positions ({x, z}) of everyone walking
   * about. onChange(gate, open) fires when a gate starts to open or close (for the creak).
   */
  update(dt, actors, onChange) {
    for (const g of this.list) {
      let want = g.held;
      for (const a of actors) {
        const dx = a.x - g.x, dz = a.z - g.z;
        if (Math.abs(dx) < 2.4 && dz > -3.4 && dz < 2.6) { want = true; break; }
      }
      if (g.locked) want = false;
      if (want !== g.want) {
        g.want = want;
        onChange?.(g, want);
      }
      const target = want ? 1 : 0;
      if (g.open === target) continue;
      g.open = target > g.open ? Math.min(1, g.open + dt * SPEED) : Math.max(0, g.open - dt * SPEED);
      // ease in and out, with a little settle at the end of the swing
      const t = g.open, e = t * t * (3 - 2 * t);
      g.left.rotation.y = e * OPEN_ANGLE;
      g.right.rotation.y = -e * OPEN_ANGLE;
    }
  }
}
