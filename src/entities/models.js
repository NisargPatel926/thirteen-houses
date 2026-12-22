// The people of the Proving and its wild beasts: sculpted, rigged and shaded in Blender (tools/blender/
// creatures.py writes public/models/creatures.glb), posed here in code. Every figure is one skinned mesh; its
// clothes, coat, eyes and skin are recoloured per person or kind in the shader. People face +z, beasts +x.

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneRig } from "three/examples/jsm/utils/SkeletonUtils.js";

let SCENES = null;

/** Load the models. Call once, before building anyone. */
export async function loadCreatures(base = "models/") {
  const gltf = await new GLTFLoader().loadAsync(base + "creatures.glb");
  SCENES = {};
  for (const rig of [...gltf.scene.children]) SCENES[rig.name.replace(/Rig$/, "")] = rig;
}

const SKIN = ["#d8a07c", "#c48a64", "#a4704c", "#74492f"];
const GREY = ["#222", "#444", "#666", "#888", "#aaa", "#ccc"];

/**
 * The shared look. The model's second UV value says how a point is coloured (see sculpt.py): as painted, from
 * the coat's ramp, or in the house, dark, eye or skin colour. Colours are worked out per vertex.
 */
function creatureMaterial({ ramp = GREY, house = "#888", dark = "#444", eye = "#e0a62e", skin = SKIN[1] }) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const U = {
    uRamp: { value: ramp.map((c) => new THREE.Color(c)) },
    uFlat: { value: [house, dark, eye, skin].map((c) => new THREE.Color(c)) },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uRamp[6];\nuniform vec3 uFlat[4];")
      .replace("#include <color_vertex>", `#include <color_vertex>
        int kind = int(floor(1.5 - uv.y));
        if (kind == 1) {
          float x = clamp(uv.x, 0.0, 1.0) * 5.0;
          int i = int(min(4.0, floor(x)));
          vColor.rgb *= mix(uRamp[i], uRamp[i + 1], x - float(i));
        } else if (kind >= 2) vColor.rgb *= 2.0 * uFlat[kind - 2];`);
    // a soft light catching the outline, so figures lift off the ground behind them
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `
      outgoingLight *= 1.22;
      float rim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);
      outgoingLight += (reflectedLight.directDiffuse * 0.6 + reflectedLight.indirectDiffuse * 0.5) * rim;
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => "creature";
  return mat;
}

/**
 * Joints posed in the figure's own axes (x to its left, y up, z ahead for people): turn(name, x, y, z) turns a
 * joint from its rest pose, in radians, along with everything hanging from it.
 */
class Rig {
  constructor(root, kind) {
    this.joints = {};
    this.e = new THREE.Euler();
    this.q = new THREE.Quaternion();
    root.updateMatrixWorld(true);
    const inv = root.getWorldQuaternion(new THREE.Quaternion()).invert();
    root.traverse((o) => {
      if (!o.isBone) return;
      const pw = inv.clone().multiply(o.parent.getWorldQuaternion(new THREE.Quaternion()));
      this.joints[o.name.slice(kind.length + 1)] = { bone: o, rest: o.quaternion.clone(), pos: o.position.clone(), pw, pi: pw.clone().invert() };
    });
  }

  turn(name, x, y = 0, z = 0) {
    const j = this.joints[name];
    if (!j) return;
    this.q.setFromEuler(this.e.set(x, y, z));
    j.bone.quaternion.copy(j.pi).multiply(this.q).multiply(j.pw).multiply(j.rest);
  }

  /** Move the whole figure from its rest place. */
  shift(x, y, z) {
    const j = this.joints.body;
    j.bone.position.set(j.pos.x + x, j.pos.y + y, j.pos.z + z);
  }
}

function build(kind, mat, height, length) {
  const root = new THREE.Group();
  const fig = cloneRig(SCENES[kind]);
  root.add(fig);
  const rig = new Rig(root, kind);
  let mesh;
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    mesh = o;
    o.material = mat;
    o.castShadow = o.receiveShadow = true;
    o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 1.5);
  });
  // the geometry is shared by every figure of its kind: only the skeleton and material are its own
  const dispose = () => { mesh.skeleton.dispose(); mat.dispose(); };
  return { root, mat, height, length, rig, kind, dispose };
}

/** kind: kael, guard, villager, goodwife, farmer or noble, in the house's colours. */
export function buildPerson({ kind, primary, dark, skin = 0 }) {
  return build(kind, creatureMaterial({ house: primary, dark, skin: SKIN[skin % 4] }), 1.45, 0.6);
}

const SIZE = { wolf: [0.92, 1.35], boar: [0.8, 1.25], lynx: [0.86, 1.0], bear: [1.12, 1.55], ram: [0.98, 1.05], scorpion: [0.95, 1.35] };

/** kind: wolf, boar, lynx, bear, ram or scorpion; ramp: six coat colours, darkest first. */
export function buildBeast(kind, ramp, { eye } = {}) {
  return build(kind, creatureMaterial({ ramp, eye }), ...SIZE[kind]);
}

// ---- poses ---------------------------------------------------------------------------------------------

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const mix = (a, b, t) => a + (b - a) * t;

/**
 * Pose a person. st: { t (seconds), walk (cycle phase, radians), speed (0 idle .. 1 walk .. 1.6 sprint),
 * air (bool), attack (-1, or 0..1 through a swing), hurt (0..1), fall (0..1) }.
 */
export function animatePerson(model, st) {
  const R = model.rig, guard = model.kind === "guard";
  const t = st.t ?? 0, w = st.walk ?? 0;
  const sp = Math.min(1.6, st.speed ?? 0), go = Math.min(1, sp), run = clamp01((sp - 1) / 0.6);
  const s = Math.sin(w), c = Math.cos(w);
  const still = 1 - go;
  // the pose, joint by joint: [x, y, z]
  const swing = mix(0.52, 0.8, run) * go;
  const P = {
    legL: [-s * swing - 0.06 * go, 0, 0], legR: [s * swing - 0.06 * go, 0, 0],
    shinL: [0.12 * go + Math.max(0, c) * mix(0.85, 1.5, run) * go, 0, 0], shinR: [0.12 * go + Math.max(0, -c) * mix(0.85, 1.5, run) * go, 0, 0],
    armL: [s * swing * 0.85, 0, 0.05], armR: [-s * swing * 0.85, 0, -0.05],
    foreL: [-0.18 - go * 0.25 - run * 0.8, 0, 0], foreR: [-0.18 - go * 0.25 - run * 0.8, 0, 0],
    body: [0, s * 0.08 * go, 0],
    torso: [0.03 + go * 0.05 + run * 0.2 + Math.sin(t * 1.9) * 0.012 * still, -s * 0.16 * go, 0],
    head: [-go * 0.03 - run * 0.14, s * 0.08 * go + Math.sin(t * 0.55) * 0.16 * still, 0],
  };
  let dx = 0, dy = (Math.abs(c) - 0.6) * 0.035 * go * (1 + run) - 0.012 * go, dz = 0;
  let cape = 0.02 + go * 0.12 + run * 0.42, flutter = 0.025 + go * 0.05 + run * 0.06;
  if (guard) { // the spear stays upright, the shield close
    P.armR = [0.16, 0, -0.04]; P.foreR = [-0.16, 0, 0];
    P.armL = [-0.05, 0, 0.04]; P.foreL = [-0.35, 0, 0];
  } else if (model.kind === "farmer") { P.armR = [0.1 - s * 0.1 * go, 0, 0]; P.foreR = [-0.1 + s * 0.1 * go, 0, 0]; }
  else if (model.kind === "goodwife") { P.armL = [-0.12, 0, 0.05]; P.foreL = [-0.5, 0, 0]; }

  if (st.air) {
    P.legL = [-0.95, 0, 0]; P.shinL = [1.2, 0, 0]; P.legR = [0.25, 0, 0]; P.shinR = [0.7, 0, 0];
    P.armL = [-0.9, 0, 0.7]; P.armR = [-0.5, 0, -0.75]; P.foreL = P.foreR = [-0.5, 0, 0];
    P.torso = [0.14, 0, 0];
    cape = 0.75; flutter = 0.08;
  }
  if (st.attack >= 0) {
    // draw back and coil, cut across and down with the whole body behind it, recover
    const a = st.attack, up = ease(a / 0.38), cut = ease((a - 0.38) / 0.2), back = ease((a - 0.68) / 0.32);
    const k = cut * (1 - back), u = up * (1 - cut);
    P.armR = [mix(0, -2.5, u) - 0.75 * k, 0.9 * k, -0.55 * u - 0.15 * k];
    P.foreR = [-0.18 - 1.15 * u - 0.05 * k, 0, 0];
    P.armL = [0.45 * u + 0.75 * k, 0, 0.3 * (u + k)];
    P.foreL = [-0.5 - 0.5 * u, 0, 0];
    P.torso = [-0.1 * u + 0.34 * k, -0.55 * u + 0.7 * k, 0];
    P.head = [-0.18 * k, 0.4 * u - 0.45 * k, 0];
    P.legL = [-0.25 * u - 0.75 * k, 0, 0]; P.shinL = [0.3 * u + 0.65 * k, 0, 0];
    P.legR = [0.15 * u + 0.5 * k, 0, 0]; P.shinR = [0.25 * u + 0.15 * k, 0, 0];
    dz = -0.06 * u + 0.26 * k; dy = -0.03 * u - 0.07 * k;
    cape = 0.1 + 0.55 * k;
  }
  if (st.hurt > 0) {
    const h = Math.sin(clamp01(st.hurt) * Math.PI);
    P.torso = [-0.38 * h, 0.2 * h, 0]; P.head = [-0.2 * h, -0.2 * h, 0];
    P.armL = [-0.8 * h, 0, 0.5 * h]; P.armR = [-0.5 * h, 0, -0.45 * h];
    P.foreL = P.foreR = [-0.2 - 0.7 * h, 0, 0];
    P.legR = [0.35 * h, 0, 0]; P.shinR = [0.25 * h, 0, 0]; P.legL = [-0.2 * h, 0, 0]; P.shinL = [0.3 * h, 0, 0];
    dz = -0.14 * h; dy = -0.03 * h;
  }
  if (st.fall > 0) { // down on one knee, slumped
    const f = ease(st.fall);
    P.legL = [-1.4 * f, 0, 0.1 * f]; P.shinL = [1.45 * f, 0, 0];
    P.legR = [0.05 * f, 0, 0]; P.shinR = [1.5 * f, 0, 0];
    P.torso = [0.5 * f, 0, 0]; P.head = [0.5 * f, 0, 0];
    P.armL = [-0.75 * f, 0, 0.1]; P.foreL = [-0.4, 0, 0]; P.armR = [-0.35 * f, 0, -0.1]; P.foreR = [-0.2, 0, 0];
    dy = -0.31 * f;
    cape = -0.25 * f;
  }
  for (const n in P) R.turn(n, ...P[n]);
  R.shift(dx, dy, dz);
  // the cloak trails behind and ripples toward its hem
  for (let k = 0; k < 3; k++) {
    const lag = t * (2.1 + run * 3) + w * 0.5 - k * 0.9;
    R.turn("cape" + (k + 1), cape * (k ? 0.42 : 0.75) + Math.sin(lag) * flutter * (1 + k * 0.6), 0, Math.sin(lag * 0.7 + 1) * flutter * 0.6);
  }
}

/** Pose a beast. st: { t, seed, walk (phase), speed, attack (-1 or 0..1), hurt (0..1), broken, dead }. */
export function animateBeast(model, st) {
  const R = model.rig;
  const t = (st.t ?? 0) + (st.seed ?? 0), w = st.walk ?? 0;
  const sp = Math.min(1.5, st.speed ?? 0), go = Math.min(1, sp), run = clamp01(sp - 0.6);
  let dx = 0, dy = 0, pitch = 0, roll = 0;
  const a = st.attack >= 0 ? st.attack : 0;
  const coil = a > 0 ? ease(a / 0.35) * (1 - ease((a - 0.35) / 0.12)) : 0;
  const strike = a > 0.35 ? Math.sin(clamp01((a - 0.35) / 0.65) * Math.PI) : 0;
  const hurt = st.hurt > 0 ? Math.sin(clamp01(st.hurt) * Math.PI) : 0;
  const slump = st.broken || st.dead ? 1 : 0;

  if (model.kind === "scorpion") {
    for (let k = 0; k < 4; k++) {
      for (const s of [1, -1]) {
        const ph = w * 1.6 + k * 1.7 + (s > 0 ? 0 : Math.PI);
        R.turn(`leg${s > 0 ? "L" : "R"}${k}`, -s * Math.max(0, Math.cos(ph)) * 0.25 * go, Math.sin(ph) * 0.28 * go, 0);
      }
    }
    const sway = Math.sin(t * 1.7) * 0.03;
    ["tail", "tail2", "tail3", "tail4", "tail5", "tail6"].forEach((n, k) =>
      R.turn(n, Math.sin(t * 1.1 + k * 0.4) * 0.03, 0, sway + 0.12 * coil - (k < 4 ? 0.24 : -0.12) * strike + 0.12 * slump));
    for (const s of [1, -1]) {
      const n = "claw" + (s > 0 ? "L" : "R");
      R.turn(n, 0, s * (0.12 * Math.sin(t * 1.3 + s) + 0.3 * coil - 0.3 * strike), 0.1 * coil);
      R.turn(n + "2", 0, s * 0.1 * Math.sin(t * 2.2 + s), 0);
    }
    dx = -0.08 * coil + 0.3 * strike - 0.12 * hurt;
    dy = -0.07 * slump;
    roll = 0.16 * slump;
  } else {
    // a trot (diagonal pairs) that opens into a bounding run
    const legs = { fL: 0, hR: mix(0.3, 2.6, run), fR: mix(Math.PI, 0.6, run), hL: mix(Math.PI + 0.3, 3.1, run) };
    const amp = mix(0.42, 0.75, run) * go;
    for (const [n, off] of Object.entries(legs)) {
      const front = n[0] === "f", ph = w + off;
      let up = Math.sin(ph) * amp, low = -Math.max(0, Math.cos(ph)) * mix(0.7, 1.1, run) * go;
      if (front) { up += 0.7 * strike + 0.28 * coil; low += -0.75 * coil - 0.1 * strike; }
      else { up += -0.55 * strike + 0.3 * coil; low += 0.12 * strike - 0.5 * coil; }
      up += slump * (front ? 0.55 : 0.5); low -= slump * (front ? 1.2 : 0.85);
      R.turn(n, 0, 0, up);
      R.turn(n + "2", 0, 0, low);
    }
    pitch = Math.sin(w + 0.6) * 0.1 * run + 0.07 * coil + 0.05 * strike + 0.14 * hurt - 0.06 * slump;
    dy = Math.abs(Math.cos(w)) * 0.03 * go + Math.max(0, Math.sin(w)) * 0.07 * run - 0.09 * coil + 0.1 * strike - 0.15 * slump + Math.sin(t * 2.2) * 0.004;
    dx = -0.07 * coil + 0.36 * strike - 0.12 * hurt;
    const breathe = Math.sin(t * 2.2) * 0.025;
    R.turn("neck", 0, Math.sin(t * 0.7) * 0.14 * (1 - go), breathe - 0.08 * go + 0.2 * coil - 0.42 * strike + 0.3 * hurt - 0.5 * slump);
    R.turn("head", 0, Math.sin(t * 0.7 - 0.5) * 0.12 * (1 - go), -breathe - 0.1 * coil + 0.3 * strike - 0.2 * slump);
    R.turn("tail", 0, Math.sin(t * 1.9) * 0.2, 0.05 + Math.sin(t * 1.3) * 0.06 - 0.35 * go + 0.4 * slump);
    R.turn("tail2", 0, Math.sin(t * 1.9 - 0.8) * 0.28, -0.15 * go);
  }
  R.turn("body", roll, 0, pitch);
  R.shift(dx, dy, 0);
}
