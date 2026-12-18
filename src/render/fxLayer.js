// pixelfx effects living in the 3D world. Each effect draws into its own pixel frame; the frame's colour
// buffer and light buffer are uploaded as two textures (zero-copy: pixelfx packs RGBA bytes in a
// Uint32Array) on two camera-facing planes, so effects are depth-tested, fogged and blurred like the rest
// of the scene, and their light adds on top and feeds the bloom.

import * as THREE from "three";
import { createFrame, clearFrame, createFx } from "pixelfx";
import * as brazier from "pixelfx/fx/fire/brazier";
import * as torch from "pixelfx/fx/fire/torch";
import * as campfire from "pixelfx/fx/fire/campfire";
import * as bird from "pixelfx/fx/critters/bird";
import * as butterfly from "pixelfx/fx/critters/butterfly";
import { PX } from "../config.js";

export const FX = { brazier, torch, campfire, bird, butterfly };

function dataTex(u32, w, h) {
  const t = new THREE.DataTexture(new Uint8Array(u32.buffer), w, h, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export class FxSprite {
  constructor(mod, { x, y, z, pitch, opts = {}, lightK = 1, cull = 34 }) {
    const [w, h] = mod.meta.size;
    const [ox, oy] = mod.meta.origin;
    this.frame = createFrame(w, h);
    this.fx = createFx(mod, { ...opts, x: ox, y: oy });
    this.colorTex = dataTex(this.frame.color, w, h);
    this.lightTex = dataTex(this.frame.light, w, h);
    this.cull = cull;

    // plane in pixel units: top-left of the frame at (-ox, oy) so the effect's origin sits on the anchor
    const geo = new THREE.PlaneGeometry(w / PX, h / PX);
    geo.translate((w / 2 - ox) / PX, (oy - h / 2) / PX, 0);
    // DataTextures are stored top row first: flip v
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - uv.getY(k));

    this.colorMesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ map: this.colorTex, transparent: true, depthWrite: false, fog: true }),
    );
    this.lightMesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        map: this.lightTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        color: new THREE.Color(lightK, lightK, lightK),
        fog: false,
      }),
    );
    this.group = new THREE.Group();
    this.group.add(this.colorMesh, this.lightMesh);
    this.group.position.set(x, y, z);
    this.group.rotation.x = -pitch;
    this.colorMesh.renderOrder = 5;
    this.lightMesh.renderOrder = 6;
    this.active = true;
  }

  setFlip(f) {
    this.group.scale.x = f ? -1 : 1;
  }

  update(dt, focus) {
    const d = Math.hypot(this.group.position.x - focus.x, this.group.position.z - focus.z);
    const on = d < this.cull;
    this.group.visible = on;
    if (!on) return;
    this.fx.update(dt);
    clearFrame(this.frame);
    this.fx.draw(this.frame);
    this.colorTex.needsUpdate = true;
    this.lightTex.needsUpdate = true;
  }
}

export class FxLayer {
  constructor(scene, pitch) {
    this.scene = scene;
    this.pitch = pitch;
    this.items = [];
    this.lights = [];
    this.movers = [];
  }

  add(kind, x, y, z, o = {}) {
    const s = new FxSprite(FX[kind], { x, y, z, pitch: this.pitch, opts: o.opts, lightK: o.lightK ?? 1, cull: o.cull });
    this.scene.add(s.group);
    this.items.push(s);
    if (o.light) {
      // a real light too, so the fire lights the stone around it
      const l = new THREE.PointLight(o.light.color ?? "#ff9a48", o.light.intensity ?? 14, o.light.distance ?? 9, 1.6);
      l.position.set(x, y + (o.light.dy ?? 1.2), z + 0.4);
      this.scene.add(l);
      this.lights.push({ l, base: l.intensity, seed: Math.random() * 100, s });
    }
    return s;
  }

  /** A critter that wanders a loop around a point. */
  addMover(kind, cx, cy, cz, r, speed, o = {}) {
    const s = this.add(kind, cx, cy, cz, o);
    this.movers.push({ s, cx, cy, cz, r, speed, a: o.phase ?? 0 });
    return s;
  }

  update(dt, t, focus) {
    for (const m of this.movers) {
      m.a += dt * m.speed;
      const x = m.cx + Math.cos(m.a) * m.r, z = m.cz + Math.sin(m.a * 0.7) * m.r * 0.5;
      const vx = -Math.sin(m.a) * m.r;
      m.s.group.position.set(x, m.cy + Math.sin(m.a * 2.3) * 0.6, z);
      m.s.setFlip(vx < 0);
    }
    for (const s of this.items) s.update(dt, focus);
    for (const L of this.lights) {
      L.l.visible = L.s.group.visible;
      const f = Math.sin(t * 13 + L.seed) * 0.08 + Math.sin(t * 7.3 + L.seed * 2) * 0.1;
      L.l.intensity = L.base * (1 + f);
    }
  }
}
