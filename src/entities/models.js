// Rigged low-poly 3D characters, built in code: Kael, the townsfolk of every house, and the wild beasts.
// Each model is a little hierarchy of pivots (hips, torso, head, arms, legs; or body, neck, four legs and
// a tail) with vertex-coloured parts sharing one material, so a hit can flash the whole figure. The
// `animate` function poses the rig for walking, idling, jumping, attacking, flinching and falling.

import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash2 } from "../util/rng.js";

const C = (h) => (h instanceof THREE.Color ? h.clone() : new THREE.Color(h));

function strip(g) {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (k !== "position" && k !== "normal") ng.deleteAttribute(k);
  return ng;
}

/** Colour a geometry: flat `col`, a little lighter on top-facing faces and darker underneath. */
function tint(g, col, opts = {}) {
  g = strip(g);
  const { shade = 0.18, fn = null } = opts;
  const p = g.attributes.position, n = g.attributes.normal;
  const out = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    c.copy(fn ? fn(p.getX(i), p.getY(i), p.getZ(i), n.getY(i), i) : col);
    c.multiplyScalar(1 - shade + shade * (n.getY(i) * 0.5 + 0.5) * 1.6);
    out[i * 3] = c.r; out[i * 3 + 1] = c.g; out[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(out, 3));
  return g;
}

const geo = {
  ball: (r, sx = 1, sy = 1, sz = 1, d = 2) => new THREE.IcosahedronGeometry(r, d).scale(sx, sy, sz),
  cap: (r, len, seg = 8) => new THREE.CapsuleGeometry(r, len, 3, seg),
  cyl: (r0, r1, h, seg = 8) => new THREE.CylinderGeometry(r1, r0, h, seg),
  cone: (r, h, seg = 8) => new THREE.ConeGeometry(r, h, seg),
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
};

/** A part: geometries (already placed in the part's own frame) merged and coloured. */
function part(pieces) {
  const g = mergeGeometries(pieces.map(([g, col, opts]) => tint(g, C(col), opts)), false);
  g.computeBoundingSphere();
  return g;
}

function mesh(g, mat) {
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function pivot(parent, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// ---- people --------------------------------------------------------------------------------------------

const SKIN = ["#f0c8a0", "#d8a478", "#b07a52", "#7a4e30"];
const HAIR = ["#2a1a12", "#5a3418", "#8a5a28", "#c89a4a", "#d8d0c0", "#1a1414"];

/**
 * A person. spec: { kind: "kael" | "guard" | "villager" | "farmer" | "noble", primary, dark, skin, seed }.
 * Returns { root, rig, mat, height }. The model faces +z; its feet are at y = 0.
 */
export function buildPerson(spec) {
  const { kind, seed = 1 } = spec;
  const primary = C(spec.primary ?? "#a3222a"), dark = C(spec.dark ?? "#5c1014");
  const skin = C(SKIN[spec.skin ?? 0]);
  const hair = C(HAIR[Math.floor(hash2(seed, 3, 1) * HAIR.length)]);
  const r = (k) => hash2(seed, k, 7);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const root = new THREE.Group();
  const body = pivot(root, 0, 0, 0); // bobs and leans as a whole

  const LEG = 0.36, HIP = 0.4, SH = 0.74; // leg length, hip height, shoulder height
  const tunic = kind === "kael" ? C("#3a2e2a") : kind === "guard" ? C("#6a6e78") : kind === "farmer" ? C("#d8ccb0") : primary;
  const trousers = kind === "kael" ? C("#2a2220") : kind === "noble" ? C("#e8e2d6") : C(["#4a3a2a", "#3a4050", "#5a4a30"][Math.floor(r(1) * 3)]);
  const boots = kind === "noble" || kind === "kael" ? C("#2a1c16") : C("#4a3020");

  // legs: pivot at the hip, hanging down
  const legs = [-1, 1].map((side) => {
    const p = pivot(body, side * 0.09, HIP, 0);
    p.add(mesh(part([
      [geo.cap(0.065, LEG - 0.12).translate(0, -LEG / 2 + 0.02, 0), trousers],
      [geo.ball(0.075, 1, 0.7, 1.5, 1).translate(0, -LEG + 0.04, 0.03), boots],
    ]), mat));
    return p;
  });

  // torso: pivot at the hips
  const torso = pivot(body, 0, HIP, 0);
  const torsoPieces = [
    [geo.cyl(0.15, 0.17, 0.36, 10).translate(0, 0.18, 0), tunic],
    [geo.cyl(0.165, 0.15, 0.06, 10).translate(0, 0.04, 0), kind === "kael" ? C("#6a2a20") : dark], // belt
  ];
  if (kind === "kael") {
    // a red House Mars sash and a pelt over the shoulders
    torsoPieces.push([geo.box(0.06, 0.34, 0.32).rotateZ(0.5).translate(0, 0.2, 0.02), primary]);
    torsoPieces.push([geo.ball(0.2, 1.1, 0.5, 1, 1).translate(0, 0.33, -0.02), C("#8a8480")]);
  } else if (kind === "guard") {
    torsoPieces.push([geo.box(0.26, 0.3, 0.33).translate(0, 0.17, 0), primary]); // tabard
    torsoPieces.push([geo.ball(0.08, 1.2, 0.7, 1, 1).translate(-0.17, 0.33, 0), C("#9aa0aa")]); // pauldrons
    torsoPieces.push([geo.ball(0.08, 1.2, 0.7, 1, 1).translate(0.17, 0.33, 0), C("#9aa0aa")]);
  } else if (kind === "villager") {
    torsoPieces.push([geo.box(0.2, 0.3, 0.02).translate(0, 0.12, 0.16), C("#e8e0cc")]); // apron
    if (r(2) < 0.5) torsoPieces.push([geo.cyl(0.18, 0.24, 0.28, 10).translate(0, -0.1, 0), primary]); // skirt
  } else if (kind === "farmer") {
    torsoPieces.push([geo.cyl(0.155, 0.175, 0.3, 10, 1).translate(0, 0.19, -0.005), primary, { shade: 0.3 }]); // vest
  } else if (kind === "noble") {
    torsoPieces.push([geo.cyl(0.2, 0.17, 0.5, 10).translate(0, 0.08, 0), primary]); // long coat
    torsoPieces.push([geo.cone(0.06, 0.1, 6).rotateX(Math.PI).translate(0, 0.3, 0.15), C("#f4f0e8")]); // cravat
  }
  torso.add(mesh(part(torsoPieces), mat));

  // cape (Kael) / long hair for some townsfolk: hangs from the shoulders, swings with movement
  let cape = null;
  if (kind === "kael") {
    cape = pivot(torso, 0, SH - HIP - 0.02, -0.12);
    cape.add(mesh(part([
      [geo.cyl(0.13, 0.26, 0.5, 10).translate(0, -0.25, 0).scale(1, 1, 0.45), C("#8a1c20")],
      [geo.cyl(0.15, 0.16, 0.08, 10).translate(0, -0.02, 0).scale(1, 1, 0.5), C("#6e6862")],
    ]), mat));
  }

  // head: pivot at the neck
  const head = pivot(torso, 0, SH - HIP + 0.02, 0);
  const H = 0.19; // head radius: big, friendly proportions
  const face = [[geo.ball(H, 1, 1.02, 0.98, 2).translate(0, H, 0.01), skin]];
  // eyes and a hint of mouth
  for (const s of [-1, 1]) face.push([geo.ball(0.026, 0.8, 1.3, 0.5, 1).translate(s * 0.065, H + 0.01, H * 0.92), kind === "kael" ? C("#3a2414") : C("#1e1410")]);
  if (kind === "kael") {
    // the wolf: a grey pelt hood with ears, a snout over the brow, the fur hanging down the back
    const fur = C("#7e7874"), furDark = C("#4e4844");
    // the hood: a ball with its lower front pushed back behind the face, leaving an opening
    const hood = geo.ball(H * 1.16, 1, 1.0, 1.05, 2).translate(0, H + 0.03, -0.035);
    const hp = hood.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      const y = hp.getY(i), z = hp.getZ(i);
      if (z > 0.02 && y < H * 1.3 && y > H * 0.1) hp.setZ(i, Math.min(z, 0.02 + Math.max(0, (y - H * 1.05)) * 0.9 + Math.abs(hp.getX(i)) * (y < H * 0.5 ? 0 : 0.3)));
    }
    const hoodS = mergeVertices(hood);
    hoodS.computeVertexNormals();
    face.push([hoodS, fur, { shade: 0.3 }]);
    // the wolf's muzzle over the brow, with a dark nose tip
    face.push([geo.ball(0.075, 0.85, 0.55, 1.3, 2).translate(0, H * 1.78, 0.15), fur]);
    face.push([geo.ball(0.025, 1.2, 0.8, 1, 1).translate(0, H * 1.8, 0.245), C("#2a2222")]);
    for (const s of [-1, 1]) face.push([geo.cone(0.07, 0.17, 5).rotateZ(-s * 0.25).translate(s * 0.12, H * 2.02, -0.02), furDark]);
  } else {
    // hair or headgear
    face.push([geo.ball(H * 1.04, 1, 0.75, 1, 2).translate(0, H + 0.06, -0.03), hair]);
    if (kind === "guard") {
      face.push([geo.cone(H * 1.15, 0.26, 10).translate(0, H * 1.75, 0), C("#a8aeb8")]);
      face.push([geo.cyl(H * 1.15, H * 1.17, 0.04, 10).translate(0, H * 1.4, 0), C("#7a808a")]);
      face.push([geo.box(0.03, 0.12, 0.03).translate(0, H * 1.05, H * 1.0), C("#a8aeb8")]); // nose guard
    } else if (kind === "farmer") {
      face.push([geo.cyl(0.36, 0.34, 0.03, 14).translate(0, H * 1.55, 0), C("#e0c070")]);
      face.push([geo.cyl(0.17, 0.12, 0.14, 12).translate(0, H * 1.68, 0), C("#d4b060")]);
      face.push([geo.cyl(0.175, 0.175, 0.03, 12).translate(0, H * 1.6, 0), primary]);
    } else if (kind === "noble") {
      face.push([geo.cyl(0.3, 0.28, 0.03, 14).translate(0, H * 1.62, 0), dark]);
      face.push([geo.cyl(0.16, 0.14, 0.14, 12).translate(0, H * 1.75, 0), dark]);
      face.push([geo.cyl(0.165, 0.165, 0.03, 12).translate(0, H * 1.66, 0), C("#d8b048")]);
      face.push([geo.ball(0.06, 0.6, 0.6, 2.4, 1).rotateX(0.5).translate(0.1, H * 2.0, -0.12), r(3) < 0.5 ? C("#f4f0e8") : primary]);
    } else if (kind === "villager" && r(4) < 0.6) {
      face.push([geo.ball(H * 1.1, 1, 0.8, 1.05, 2).translate(0, H + 0.05, -0.04), r(5) < 0.5 ? primary : C("#c8a050")]); // kerchief
    }
  }
  head.add(mesh(part(face), mat));

  // arms: pivot at the shoulder, hanging down
  const sleeve = kind === "guard" ? C("#8a909a") : kind === "farmer" ? C("#e4dac4") : tunic;
  const arms = [-1, 1].map((side) => {
    const p = pivot(torso, side * 0.2, SH - HIP - 0.03, 0);
    p.add(mesh(part([
      [geo.cap(0.05, 0.22).translate(0, -0.15, 0), sleeve],
      [geo.ball(0.055, 1, 1, 1, 1).translate(0, -0.3, 0.01), kind === "guard" ? C("#7a808a") : skin],
    ]), mat));
    return p;
  });

  // what they carry, in the right hand (gripped across the fist, pointing forward)
  let weapon = null;
  const hand = pivot(arms[1], 0, -0.3, 0.02);
  if (kind === "kael") {
    // a sickle: a short haft and a long curved blade
    const blade = new THREE.TorusGeometry(0.17, 0.018, 4, 14, Math.PI * 0.95).rotateY(Math.PI / 2).translate(0, 0.17, 0.2);
    weapon = mesh(part([
      [geo.cyl(0.022, 0.022, 0.3, 6).rotateX(Math.PI / 2).translate(0, 0, 0.08), C("#5a3a22")],
      [blade.scale(1, 1, 0.9), C("#d8dce4"), { shade: 0.35 }],
    ]), mat);
    hand.add(weapon);
  } else if (kind === "guard") {
    weapon = mesh(part([
      [geo.cyl(0.018, 0.018, 1.5, 6).translate(0, 0.45, 0), C("#6a4a2a")],
      [geo.cone(0.045, 0.16, 6).translate(0, 1.27, 0), C("#c8ced8")],
      [geo.ball(0.04, 1, 1.4, 1, 1).translate(0, 1.13, 0), primary],
    ]), mat);
    hand.add(weapon);
  } else if (kind === "farmer" && r(6) < 0.5) {
    weapon = mesh(part([[geo.cyl(0.12, 0.1, 0.12, 10).translate(0, -0.06, 0.06), C("#a07a40")], [geo.ball(0.08, 1, 0.5, 1, 1).translate(0, 0.01, 0.06), C("#c84a2a")]]), mat);
    hand.add(weapon);
  }

  root.traverse((o) => o.isMesh && (o.castShadow = true));
  return { root, mat, height: 1.25, rig: { body, torso, head, legs, arms, cape, hand, kind } };
}

/**
 * Pose a person. st: { t (seconds), walk (cycle phase, radians), speed (0 idle .. 1 walk .. 1.6 sprint),
 * air (bool), attack (-1, or 0..1 through a swing), hurt (0..1), fall (0..1), carry (spear held upright) }.
 */
export function animatePerson(model, st) {
  const R = model.rig;
  const t = st.t ?? 0;
  const sp = Math.min(1.6, st.speed ?? 0);
  const w = st.walk ?? 0;
  const s = Math.sin(w), c = Math.cos(w);
  // walk: legs swing, arms counter-swing, a bob on every step
  const legA = s * 0.75 * Math.min(1, sp);
  R.legs[0].rotation.x = legA;
  R.legs[1].rotation.x = -legA;
  R.arms[0].rotation.x = -legA * 0.8;
  R.arms[1].rotation.x = R.kind === "guard" ? -0.5 : legA * 0.8;
  R.arms[0].rotation.z = -0.08;
  R.arms[1].rotation.z = 0.08;
  R.body.position.y = Math.abs(c) * 0.05 * Math.min(1, sp);
  R.torso.rotation.x = sp * 0.12; // lean into the run
  R.torso.rotation.y = s * 0.12 * Math.min(1, sp);
  R.head.rotation.x = -sp * 0.08;
  R.torso.scale.y = 1 + Math.sin(t * 2.2) * 0.015 * (1 - Math.min(1, sp)); // breathing
  R.head.rotation.y = 0;
  if (R.cape) R.cape.rotation.x = 0.1 + sp * 0.45 + Math.sin(t * 3 + w) * 0.06;
  R.body.rotation.set(0, 0, 0);
  R.body.position.z = 0;

  if (st.air) {
    R.legs[0].rotation.x = -0.9; R.legs[1].rotation.x = 0.3;
    R.arms[0].rotation.x = -1.6; R.arms[1].rotation.x = -1.2;
    R.arms[0].rotation.z = -0.5; R.arms[1].rotation.z = 0.5;
    if (R.cape) R.cape.rotation.x = 0.9;
  }
  if (st.attack >= 0) {
    // wind up high, cut down and across, recover
    const a = st.attack;
    const up = a < 0.4 ? a / 0.4 : 0, cut = a >= 0.4 && a < 0.65 ? (a - 0.4) / 0.25 : a >= 0.65 ? 1 : 0;
    const back = a >= 0.65 ? (a - 0.65) / 0.35 : 0;
    // the sword arm: raised to -2.8 rad, cut down to -0.5, then back to rest
    R.arms[1].rotation.x = a < 0.4 ? -2.8 * up : a < 0.65 ? -2.8 + 2.3 * cut : -0.5 * (1 - back);
    R.arms[1].rotation.z = 0.3;
    R.arms[0].rotation.x = 0.4 * up - 0.6 * cut * (1 - back);
    R.torso.rotation.y = -0.5 * up + 0.7 * cut * (1 - back);
    R.torso.rotation.x = 0.25 * cut * (1 - back);
    R.body.position.z = 0.18 * cut * (1 - back);
    R.legs[0].rotation.x = -0.5 * cut * (1 - back);
    R.legs[1].rotation.x = 0.4 * cut * (1 - back);
  }
  if (st.hurt > 0) {
    const h = Math.sin(Math.min(1, st.hurt) * Math.PI);
    R.torso.rotation.x = -0.4 * h;
    R.head.rotation.x = -0.3 * h;
    R.arms[0].rotation.x = -0.8 * h; R.arms[1].rotation.x = -0.6 * h;
    R.body.position.z = -0.12 * h;
  }
  if (st.fall > 0) {
    // down on one knee, slumped
    const f = Math.min(1, st.fall);
    R.body.position.y = -0.16 * f;
    R.legs[0].rotation.x = -1.3 * f; R.legs[1].rotation.x = 0.9 * f;
    R.torso.rotation.x = 0.55 * f;
    R.head.rotation.x = 0.4 * f;
    R.arms[0].rotation.x = -0.3 * f; R.arms[1].rotation.x = 0.2 * f;
  }
}

// ---- beasts --------------------------------------------------------------------------------------------

/**
 * Beast shapes. All face +x; sizes in world units. ramp: six colours, darkest first.
 */
const BEAST_SHAPES = {
  wolf: { len: 0.95, h: 0.62, w: 0.34, legLen: 0.36, legR: 0.055, head: 0.17, snout: 0.2, ears: "point", tail: "bushy", neck: 0.1 },
  boar: { len: 0.95, h: 0.55, w: 0.42, legLen: 0.28, legR: 0.07, head: 0.2, snout: 0.16, ears: "small", tail: "thin", tusks: true, bristle: true, neck: 0.02 },
  lynx: { len: 0.82, h: 0.52, w: 0.3, legLen: 0.32, legR: 0.055, head: 0.16, snout: 0.07, ears: "tuft", tail: "stub", neck: 0.08 },
  bear: { len: 1.35, h: 1.0, w: 0.66, legLen: 0.4, legR: 0.12, head: 0.27, snout: 0.16, ears: "round", tail: "stub", hump: true, neck: 0.05 },
  ram: { len: 0.9, h: 0.62, w: 0.44, legLen: 0.32, legR: 0.05, head: 0.15, snout: 0.12, ears: "small", tail: "stub", horns: true, wool: true, neck: 0.1 },
};

export function buildBeast(kind, rampHex, extra = {}) {
  const ramp = rampHex.map(C);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true });
  const root = new THREE.Group();
  if (kind === "scorpion") return buildScorpion(ramp, mat, root);
  const S = BEAST_SHAPES[kind];
  const tmp = new THREE.Color();
  const fur = (x, y, z, ny) => {
    // lighter on the back, darker on the belly, with soft streaks along the body
    const f = 2.2 + ny * 1.6 + Math.sin(x * 23 + z * 7) * Math.sin(y * 19 - x * 5) * 0.5;
    const k = Math.max(0, Math.min(4.999, f));
    return tmp.copy(ramp[Math.floor(k)]).lerp(ramp[Math.min(5, Math.floor(k) + 1)], k % 1);
  };
  const body = pivot(root, 0, S.legLen + S.h * 0.32, 0);
  const torsoPieces = [
    [geo.ball(S.len / 2, 1, (S.h * 0.74) / S.len, (S.w / S.len) * 1.0, 2), ramp[3], { fn: fur, shade: 0.15 }],
    // a deeper chest at the front
    [geo.ball(S.len * 0.3, 1, (S.h * 0.85) / (S.len * 0.6), (S.w * 1.05) / (S.len * 0.6), 2).translate(S.len * 0.22, -S.h * 0.02, 0), ramp[3], { fn: fur, shade: 0.15 }],
  ];
  if (S.hump) torsoPieces.push([geo.ball(S.len * 0.26, 1, 0.8, 1, 1).translate(S.len * 0.2, S.h * 0.22, 0), ramp[3], { fn: fur, shade: 0.15 }]);
  if (S.bristle) for (let k = 0; k < 6; k++) torsoPieces.push([geo.cone(0.05, 0.12, 4).translate(S.len * (0.3 - k * 0.1), S.h * 0.31, 0), ramp[1]]);
  if (S.wool) for (let k = 0; k < 9; k++) torsoPieces.push([geo.ball(0.14, 1, 1, 1, 1).translate(S.len * (0.32 - (k % 3) * 0.3), S.h * 0.12 + Math.floor(k / 3) * 0.04, ((k % 3) - 1) * 0.12), ramp[4 + (k % 2)]]);
  body.add(mesh(part(torsoPieces), mat));

  // neck and head, at the front (+x)
  const neck = pivot(body, S.len * 0.42, S.h * 0.12 + S.neck, 0);
  const hp = [[geo.ball(S.head, 1.1, 0.95, 0.95, 2), ramp[3], { fn: fur, shade: 0.12 }]];
  hp.push([geo.cyl(S.head * 0.55, S.head * 0.38, S.snout + 0.05, 8).rotateZ(-Math.PI / 2).translate(S.head * 0.8 + S.snout * 0.4, -S.head * 0.25, 0), ramp[4]]);
  hp.push([geo.ball(S.head * 0.22, 1, 0.8, 1, 1).translate(S.head * 0.85 + S.snout * 0.9, -S.head * 0.22, 0), C("#141012")]); // nose
  for (const s of [-1, 1]) {
    hp.push([geo.ball(S.head * 0.14, 1, 1, 1, 1).translate(S.head * 0.65, S.head * 0.25, s * S.head * 0.55), extra.eye ? C(extra.eye) : C("#e8c040")]);
    if (S.ears === "point" || S.ears === "tuft") hp.push([geo.cone(S.head * 0.32, S.head * 0.85, 4).translate(-S.head * 0.1, S.head * 1.15, s * S.head * 0.5), ramp[2]]);
    if (S.ears === "tuft") hp.push([geo.cone(0.015, 0.12, 4).translate(-S.head * 0.1, S.head * 1.75, s * S.head * 0.5), C("#141012")]);
    if (S.ears === "round") hp.push([geo.ball(S.head * 0.3, 1, 1, 0.6, 1).translate(-S.head * 0.2, S.head * 0.9, s * S.head * 0.6), ramp[2]]);
    if (S.ears === "small") hp.push([geo.cone(S.head * 0.25, S.head * 0.4, 4).rotateX(s * 0.9).translate(-S.head * 0.3, S.head * 0.75, s * S.head * 0.75), ramp[2]]);
    if (S.tusks) hp.push([geo.cone(0.025, 0.14, 5).rotateZ(-0.6).translate(S.head * 0.95 + S.snout * 0.5, -S.head * 0.25, s * S.head * 0.4), C("#f0e6d0")]);
    if (S.horns) hp.push([new THREE.TorusGeometry(S.head * 0.6, 0.045, 5, 12, Math.PI * 1.5).rotateY(s * 0.4).translate(-S.head * 0.25, S.head * 0.45, s * S.head * 0.9), C("#c8b490")]);
  }
  const headMesh = mesh(part(hp), mat);
  headMesh.position.set(S.head * 0.6, S.head * 0.4, 0);
  neck.add(headMesh);

  // four legs: pivot at the shoulder / hip, hanging down
  const legs = [];
  for (const [fx, fz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const p = pivot(body, fx * S.len * 0.3, -S.h * 0.12, fz * S.w * 0.3);
    const L = S.legLen + S.h * 0.2;
    p.add(mesh(part([
      // a muscled upper leg blending into the body, a slimmer lower leg, a paw
      [geo.ball(S.legR * 2.3, 1, 1.9, 0.8, 1).translate(0, -L * 0.2, 0), ramp[3], { fn: fur, shade: 0.12 }],
      [geo.cyl(S.legR * 1.2, S.legR * 0.85, L, 7).translate(0, -L / 2, 0), ramp[2], { fn: fur, shade: 0.12 }],
      [geo.ball(S.legR * 1.15, 1.35, 0.6, 1.1, 1).translate(S.legR * 0.35, -L, 0), ramp[1]],
    ]), mat));
    legs.push(p);
  }

  // tail, at the back
  const tail = pivot(body, -S.len * 0.47, S.h * 0.1, 0);
  const tp = [];
  if (S.tail === "bushy") tp.push([geo.ball(0.11, 2.6, 0.9, 0.9, 1).translate(-0.24, -0.08, 0), ramp[3], { fn: fur }]);
  else if (S.tail === "thin") tp.push([geo.cyl(0.02, 0.01, 0.25, 5).rotateZ(Math.PI / 2 + 0.6).translate(-0.1, -0.06, 0), ramp[2]]);
  else tp.push([geo.ball(0.07, 1, 1, 1, 1).translate(-0.03, 0.02, 0), ramp[4]]);
  tail.add(mesh(part(tp), mat));

  root.traverse((o) => o.isMesh && (o.castShadow = true));
  return { root, mat, height: S.legLen + S.h, length: S.len + S.head * 2 + S.snout, rig: { kind, body, neck, legs, tail, S } };
}

function buildScorpion(ramp, mat, root) {
  const body = pivot(root, 0, 0.22, 0);
  const shell = (x, y, z, ny, i) => ramp[Math.max(0, Math.min(5, Math.floor(2.5 + ny * 2)))];
  const pieces = [];
  for (let k = 0; k < 4; k++) pieces.push([geo.ball(0.2 - k * 0.012, 1.2, 0.45, 1, 1).translate(0.18 - k * 0.2, 0, 0), ramp[3], { fn: shell }]);
  pieces.push([geo.ball(0.16, 1.3, 0.5, 1, 1).translate(0.38, 0, 0), ramp[3], { fn: shell }]);
  for (const s of [-1, 1]) pieces.push([geo.ball(0.025, 1, 1, 1, 1).translate(0.52, 0.06, s * 0.05), C("#f0d040")]);
  body.add(mesh(part(pieces), mat));
  const legs = [];
  for (let k = 0; k < 8; k++) {
    const s = k < 4 ? 1 : -1, i = k % 4;
    const p = pivot(body, 0.25 - i * 0.16, 0, s * 0.15);
    const g = geo.cyl(0.025, 0.015, 0.32, 5).translate(0, -0.16, 0).rotateX(s * 0.9);
    p.add(mesh(part([[g, ramp[2]]]), mat));
    legs.push(p);
  }
  // pincers, at the front
  for (const s of [-1, 1]) {
    const p = pivot(body, 0.48, 0.02, s * 0.14);
    p.add(mesh(part([
      [geo.cyl(0.03, 0.03, 0.22, 5).rotateZ(-Math.PI / 2).translate(0.11, 0, 0), ramp[3]],
      [geo.ball(0.09, 1.5, 0.6, 0.9, 1).translate(0.28, 0, 0), ramp[4], { fn: shell }],
      [geo.cone(0.03, 0.14, 4).rotateZ(-Math.PI / 2).translate(0.42, 0, s * 0.03), ramp[1]],
    ]), mat));
    p.rotation.y = -s * 0.4;
    legs.push(p);
  }
  // the tail: five segments curling up over the back, ending in a sting
  const tail = pivot(body, -0.42, 0.03, 0);
  tail.rotation.z = -0.5;
  let seg = tail;
  for (let k = 0; k < 5; k++) {
    const next = pivot(seg, k ? -0.15 : -0.05, 0, 0);
    next.rotation.z = -0.5;
    next.add(mesh(part([[geo.ball(0.075 - k * 0.006, 1.3, 0.9, 0.9, 1), ramp[3], { fn: shell }]]), mat));
    seg = next;
  }
  const sting = mesh(part([[geo.cone(0.04, 0.16, 5).rotateZ(Math.PI / 2 + 0.6).translate(-0.06, -0.05, 0), C("#1a1010")]]), mat);
  seg.add(sting);
  root.traverse((o) => o.isMesh && (o.castShadow = true));
  return { root, mat, height: 0.7, length: 1.3, rig: { kind: "scorpion", body, legs, tail, neck: null } };
}

/** Pose a beast. st: { t, walk (phase), speed, attack (-1 or 0..1), hurt (0..1), broken, dead }. */
export function animateBeast(model, st) {
  const R = model.rig;
  const t = st.t ?? 0, sp = Math.min(1.5, st.speed ?? 0), w = st.walk ?? 0;
  const breathe = Math.sin(t * 2.4 + (st.seed ?? 0)) * 0.02;
  R.body.rotation.set(0, 0, 0);
  R.body.position.x = 0;
  if (R.kind === "scorpion") {
    R.legs.forEach((l, k) => {
      if (k < 8) l.rotation.z = Math.sin(w * 2 + k * 1.3) * 0.3 * Math.min(1, sp + 0.1);
    });
    R.tail.rotation.z = -0.5 + Math.sin(t * 2) * 0.08;
    if (st.attack >= 0) {
      const a = Math.sin(Math.min(1, st.attack) * Math.PI);
      R.tail.rotation.z = -0.5 - 0.5 * a;
      R.body.position.x = 0.2 * a;
    }
  } else {
    const legA = Math.sin(w) * 0.6 * Math.min(1, sp);
    R.legs[0].rotation.z = legA; R.legs[3].rotation.z = legA;
    R.legs[1].rotation.z = -legA; R.legs[2].rotation.z = -legA;
    R.body.position.y = R.S.legLen + R.S.h * 0.32 + breathe + Math.abs(Math.cos(w)) * 0.04 * Math.min(1, sp);
    R.neck.rotation.z = Math.sin(t * 1.3 + (st.seed ?? 0)) * 0.05 - sp * 0.1;
    R.tail.rotation.z = Math.sin(t * 2.6) * 0.15;
    R.tail.rotation.y = Math.sin(t * 1.9) * 0.2;
    if (st.attack >= 0) {
      // crouch, then spring forward with the head low, and settle
      const a = st.attack;
      const crouch = a < 0.35 ? a / 0.35 : Math.max(0, 1 - (a - 0.35) / 0.15);
      const lunge = a >= 0.35 ? Math.sin(Math.min(1, (a - 0.35) / 0.65) * Math.PI) : 0;
      R.body.position.y -= crouch * 0.1;
      R.body.rotation.z = -0.15 * lunge + 0.08 * crouch;
      R.neck.rotation.z = -0.4 * lunge;
      R.body.position.x = 0.3 * lunge;
      R.legs[0].rotation.z = 0.6 * lunge; R.legs[1].rotation.z = 0.6 * lunge;
      R.legs[2].rotation.z = -0.5 * lunge; R.legs[3].rotation.z = -0.5 * lunge;
    }
  }
  if (st.hurt > 0) {
    const h = Math.sin(Math.min(1, st.hurt) * Math.PI);
    R.body.rotation.z += 0.18 * h;
    R.body.position.x -= 0.12 * h;
  }
  if (st.broken || st.dead) {
    // reeling: slumped down on its legs, head hanging
    R.body.position.y -= 0.12;
    R.body.rotation.x = 0.12;
    if (R.neck) R.neck.rotation.z = -0.35;
  }
}
