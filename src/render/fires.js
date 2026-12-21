// Fires, fountains and lights in the world, all in shaders: flames that lick and break up, embers, falling
// water. Every flame shares one material and one plane; a flame knows its own flicker from where it stands.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const time = { value: 0 };
export const setFireTime = (t) => (time.value = t);

const NOISE = `
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { return vn(p) * 0.55 + vn(p * 2.1 + 7.0) * 0.3 + vn(p * 4.3 + 3.0) * 0.15; }`;

/** A plane standing at the object's origin, turned to the camera but kept upright. */
const BILLBOARD = `
  varying vec2 vUv; varying float vSeed;
  void main() {
    vUv = uv;
    vec3 o = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vSeed = fract(sin(dot(o.xz, vec2(12.9898, 78.233))) * 437.585) * 40.0;
    float sx = length(modelMatrix[0].xyz), sy = length(modelMatrix[1].xyz);
    vec4 v = viewMatrix * vec4(o, 1.0);
    vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    v.xyz += vec3(position.x * sx, 0.0, 0.0) + up * position.y * sy + vec3(0.0, 0.0, 0.12);
    gl_Position = projectionMatrix * v;
  }`;

const flameMats = {};
/** hue: "fire" or "spirit" (cold blue-green). */
function flameMaterial(hue) {
  const [core, mid, rim] = hue === "spirit" ? ["#e8fff8", "#4ad8d0", "#1a6a90"] : ["#fff0b0", "#ff8a20", "#d02808"];
  return (flameMats[hue] ??= new THREE.ShaderMaterial({
    uniforms: { time, core: { value: new THREE.Color(core) }, mid: { value: new THREE.Color(mid) }, rim: { value: new THREE.Color(rim) } },
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: BILLBOARD,
    fragmentShader: `
      uniform float time; uniform vec3 core, mid, rim; varying vec2 vUv; varying float vSeed; ${NOISE}
      void main() {
        vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
        float t = time + vSeed;
        // the flame bends more the higher it climbs, and narrows into tongues
        float n = fbm(vec2(p.x * 1.8 + vSeed, p.y * 1.7 - t * 1.9));
        float x = p.x + (n - 0.5) * 1.1 * p.y + sin(t * 2.7 + p.y * 4.0) * 0.07 * p.y;
        float width = 0.62 * pow(max(0.0, 1.0 - p.y), 0.75) * smoothstep(-0.06, 0.2, p.y) * (0.8 + 0.2 * sin(t * 5.1));
        float body = 1.0 - abs(x) / max(width, 1e-3);
        float heat = body * 0.95 + (n - 0.5) * 1.3 * (0.35 + p.y) - p.y * 0.25;
        float a = smoothstep(0.0, 0.3, heat) * step(0.0, body + 0.3);
        vec3 c = mix(rim, mid, smoothstep(0.1, 0.45, heat));
        c = mix(c, core, smoothstep(0.5, 0.95, heat));
        // a few sparks riding up
        float spark = 0.0;
        for (int k = 0; k < 4; k++) {
          float f = float(k), q = fract(t * (0.5 + 0.13 * f) + f * 0.37);
          vec2 s = vec2(sin(f * 9.1 + floor(t * (0.5 + 0.13 * f) + f * 0.37) * 5.3) * (0.15 + 0.5 * q), 0.2 + q * 0.8);
          spark += smoothstep(0.045, 0.0, length((p - s) * vec2(0.7, 1.0))) * (1.0 - q);
        }
        float glow = exp(-dot(p - vec2(0.0, 0.25), p - vec2(0.0, 0.25)) * 5.5) * 0.35;
        glow *= smoothstep(1.0, 0.7, abs(p.x)) * smoothstep(0.0, 0.1, vUv.y);
        gl_FragColor = vec4(c * a * 2.1 + mid * spark * 3.0 + mid * glow, a * 0.85);
      }`,
  }));
}

const flameGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);

function flame(hue, w, h, y) {
  const m = new THREE.Mesh(flameGeo, flameMaterial(hue));
  m.scale.set(w, h, 1);
  m.position.y = y;
  m.renderOrder = 5;
  return m;
}

// ---- what the fires burn in ------------------------------------------------------------------------------

const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
const IRON = lam("#3a3230"), COAL = new THREE.MeshLambertMaterial({ color: "#2a1a14", emissive: "#e04a10", emissiveIntensity: 0.9 }), WOOD = lam("#5a3a24"), STONE = lam("#a99a88");
const cache = {};
const shared = (name, make) => (cache[name] ??= make());

function solid(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}
const lathe = (pts, n = 18) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
/** A thin rod between two points. */
function rod(a, b, r) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  return new THREE.CylinderGeometry(r, r, d.length(), 6)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
    .translate(...A.add(B).multiplyScalar(0.5).toArray());
}

const coals = (r, y) => shared("coal" + r, () => {
  const list = [];
  for (let k = 0; k < 9; k++) list.push(new THREE.DodecahedronGeometry(r * 0.34).translate(Math.cos(k * 2.4) * r * 0.55 * Math.sqrt(k / 9), y, Math.sin(k * 2.4) * r * 0.55 * Math.sqrt(k / 9)));
  return mergeGeometries(list);
});

const MAKE = {
  brazier(g) {
    g.add(solid(shared("bowl", () => {
      const legs = [0, 1, 2].map((k) => { const a = k * 2.094 + 0.5, c = Math.cos(a), s = Math.sin(a); return rod([c * 0.32, 0, s * 0.32], [c * 0.17, 0.5, s * 0.17], 0.022); });
      return mergeGeometries([lathe([[0.02, 0.4], [0.16, 0.42], [0.29, 0.54], [0.33, 0.66], [0.36, 0.67], [0.34, 0.7], [0.29, 0.64], [0.02, 0.6]]), ...legs]);
    }), IRON), solid(coals(0.3, 0.63), COAL), flame("fire", 0.95, 1.25, 0.6));
  },
  torch(g) {
    g.add(solid(shared("torch", () => mergeGeometries([rod([0, 0, -0.16], [0, 0.34, 0.02], 0.026), lathe([[0.03, 0.3], [0.07, 0.36], [0.08, 0.44], [0.05, 0.45]], 8).translate(0, 0, 0.02)])), IRON), flame("fire", 0.5, 0.72, 0.38));
  },
  campfire(g) {
    g.add(solid(shared("logs", () => mergeGeometries([0, 1, 2, 3, 4].map((k) => { const a = k * 1.257; return rod([Math.cos(a) * 0.42, 0.05, Math.sin(a) * 0.42], [-Math.cos(a) * 0.05, 0.3, -Math.sin(a) * 0.05], 0.055); }))), WOOD),
      solid(shared("ring", () => mergeGeometries(Array.from({ length: 10 }, (_, k) => new THREE.DodecahedronGeometry(0.12).scale(1, 0.75, 1).rotateY(k * 2).translate(Math.cos(k * 0.628) * 0.58, 0.05, Math.sin(k * 0.628) * 0.58)))), STONE),
      solid(coals(0.36, 0.07), COAL), flame("fire", 1.15, 1.35, 0.08));
  },
  spirit(g) {
    g.add(solid(shared("dish", () => lathe([[0.02, 0], [0.2, 0.02], [0.25, 0.14], [0.21, 0.13], [0.02, 0.08]])), IRON), flame("spirit", 0.85, 1.3, 0.08));
  },
  halo(g) {
    // a sun disc's glow: a turning ring of rays
    const m = new THREE.Mesh(shared("glow", () => new THREE.PlaneGeometry(1, 1)), new THREE.ShaderMaterial({
      uniforms: { time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: BILLBOARD,
      fragmentShader: `uniform float time; varying vec2 vUv;
        void main() { vec2 p = vUv * 2.0 - 1.0; float r = length(p), a = atan(p.y, p.x);
          float rays = 0.5 + 0.5 * sin(a * 12.0 + time * 0.5) * sin(a * 7.0 - time * 0.3);
          float g = exp(-pow((r - 0.42) * 9.0, 2.0)) * 0.9 + exp(-r * 4.2) * 0.8 + rays * smoothstep(1.0, 0.42, r) * step(0.42, r) * 0.35;
          gl_FragColor = vec4(vec3(1.5, 1.1, 0.5) * g * smoothstep(1.0, 0.75, r), 1.0); }`,
    }));
    m.scale.setScalar(3.2);
    m.renderOrder = 5;
    g.add(m);
  },
  fountain(g) {
    g.add(solid(shared("basin", () => lathe([[1.02, 0], [1.08, 0.1], [1.0, 0.16], [1.02, 0.4], [1.12, 0.46], [1.1, 0.54], [0.9, 0.54], [0.88, 0.2], [0.02, 0.18]], 28)), STONE),
      solid(shared("stem", () => lathe([[0.24, 0.18], [0.2, 0.3], [0.11, 0.42], [0.1, 0.95], [0.16, 1.05], [0.46, 1.16], [0.48, 1.22], [0.42, 1.22], [0.05, 1.14]])), STONE));
    const water = shared("water", () => new THREE.MeshLambertMaterial({ color: "#5fb2c0", emissive: "#1c4a58", emissiveIntensity: 0.5 }));
    for (const [r, y] of [[0.89, 0.44], [0.42, 1.19]]) {
      const d = new THREE.Mesh(shared("disc", () => new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2)), water);
      d.scale.setScalar(r);
      d.position.y = y;
      d.receiveShadow = true;
      g.add(d);
    }
    // the falling water: drops thrown up from the middle and spilling from the upper bowl, looping in the shader
    const drops = new THREE.Points(shared("drops", () => {
      const n = 420, a = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) { a[k * 3] = (k * 2.39996) % 6.2832; a[k * 3 + 1] = (k * 0.61803) % 1; a[k * 3 + 2] = k % 3 ? 1 : 0; }
      const b = new THREE.BufferGeometry();
      b.setAttribute("position", new THREE.BufferAttribute(a, 3));
      b.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2);
      return b;
    }), shared("dropMat", () => new THREE.ShaderMaterial({
      uniforms: { time }, transparent: true, depthWrite: false,
      vertexShader: `uniform float time; varying float vA;
        void main() {
          float a = position.x, t = fract(position.y + time * (position.z > 0.5 ? 1.15 : 0.95));
          vec3 p;
          if (position.z > 0.5) { float s = t * 0.62; p = vec3(cos(a) * (0.47 + 0.22 * t), 1.2 - 4.9 * s * s * 0.42 + 0.1 * t, sin(a) * (0.47 + 0.22 * t)); }
          else { float r = 0.34 * t * (0.6 + 0.4 * sin(a * 7.0)); p = vec3(cos(a) * r, 1.2 + 2.5 * t - 2.6 * t * t, sin(a) * r); }
          vA = smoothstep(0.0, 0.1, t) * smoothstep(1.0, 0.85, t);
          vec4 v = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = 95.0 * projectionMatrix[1][1] / -v.z;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: `varying float vA; void main() { float d = length((gl_PointCoord - 0.5) * vec2(2.6, 1.7)); gl_FragColor = vec4(0.82, 0.95, 1.0, smoothstep(1.0, 0.2, d) * vA * 0.75); }`,
    })));
    drops.renderOrder = 5;
    g.add(drops);
  },
};

/** One of: brazier, torch, campfire, spirit, halo, fountain. Hidden beyond `cull` tiles from Kael. */
export class Fire {
  constructor(kind, x, y, z, cull = 34) {
    this.group = new THREE.Group();
    this.group.position.set(x, y, z);
    this.cull = cull;
    MAKE[kind](this.group);
  }

  update(dt, focus) {
    this.group.visible = Math.hypot(this.group.position.x - focus.x, this.group.position.z - focus.z) < this.cull;
  }
}
