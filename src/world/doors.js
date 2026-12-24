// The Thirteen Doors, where the Proving begins: a walled court under the canyon rim with a door for each house
// set into the rock. Twelve are only doors. The one in the middle, Mars's, has a passage behind it, and stays
// locked until the story opens it (setOpen). Nobody can walk into the court from the valley.

import * as THREE from "three";
import { HOUSES } from "../config.js";
import { REGIONS, T, flatten, markSolid, clearSolid } from "./heightmap.js";
import { STONES } from "./stones.js";
import { drawSigil } from "../ui/sigils.js";
import { ArchKit, bbox, parapet, placed, propsMaterial, stoneMaterial } from "./archKit.js";

const CX = 361, FACE = 28, STEP = 3; // the middle door, the wall's front, tiles from door to door
const X0 = 341, X1 = 381, BACK = 25, FRONT = 39;
const Y = 1, WALL = 5.8;

function crest(h) {
  const c = document.createElement("canvas");
  c.width = c.height = 160;
  const g = c.getContext("2d");
  g.fillStyle = "#d8ac52"; g.beginPath(); g.arc(80, 80, 79, 0, 7); g.fill();
  g.fillStyle = h.dark; g.beginPath(); g.arc(80, 80, 70, 0, 7); g.fill();
  g.fillStyle = h.color; g.beginPath(); g.arc(80, 80, 65, 0, 7); g.fill();
  drawSigil(g, h.sigil, 36, 36, 88, "#f7ead0");
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function buildDoors(map, scene) {
  flatten(map, X0 - 1, BACK, X1, FRONT - 1, Y, T.PAVE);
  const kit = new ArchKit(), props = new ArchKit(), fx = [];
  const mid = [CX - 1, CX + 1]; // the passage

  // the great wall, in two halves with the passage between them
  for (const [a, b] of [[X0 - 1, mid[0]], [mid[1], X1 + 1]]) kit.add("stone", bbox(b - a, WALL, FACE - BACK, (a + b) / 2, Y, (BACK + FACE) / 2, 0.08));
  kit.add("stone", bbox(2.1, WALL - 3, FACE - BACK, CX, Y + 3, (BACK + FACE) / 2, 0.05));
  kit.add("stone", bbox(X1 - X0 + 2.4, 0.22, 0.4, CX, Y + WALL - 0.75, FACE + 0.1, 0.06));
  parapet(kit, X0 - 1, FACE, X1 + 1, FACE, Y + WALL, [0, 1], { corbels: true });
  markSolid(map, X0 - 1, BACK, X1 + 1, FACE);

  // the doors, Mars in the middle and the others in the order they stand round the valley
  const rest = HOUSES.filter((h) => !h.player);
  const order = [...rest.slice(0, 6), HOUSES.find((h) => h.player), ...rest.slice(6)];
  const doors = order.map((h, n) => {
    const x = CX + (n - 6) * STEP;
    kit.add("stone", placed("cDoorway", x, Y, FACE + 0.02, 0, [1.2, 1.2, 1]));
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.62, 40), new THREE.MeshLambertMaterial({ map: crest(h) }));
    disc.position.set(x, Y + 4.32, FACE + 0.08);
    scene.add(disc);
    return { id: h.id, house: h, x, y: Y, z: FACE };
  });
  for (let n = 0; n <= 13; n++) {
    const x = CX + (n - 6.5) * STEP;
    kit.add("stone", bbox(0.55, WALL - 0.7, 0.42, x, Y, FACE + 0.12, 0.08));
    kit.add("stone", bbox(0.75, 0.5, 0.62, x, Y, FACE + 0.18, 0.1));
  }
  for (const n of [-6.5, -3.5, -0.5, 0.5, 3.5, 6.5])
    fx.push({ kind: "torch", x: CX + n * STEP, y: Y + 2.3, z: FACE + 0.42, light: { intensity: 9, distance: 7, dy: 0.6 }, cull: 44 });

  // a low wall round the court
  const low = (x0, z0, x1, z1) => {
    kit.add("stone", bbox(x1 - x0, 1.0, z1 - z0, (x0 + x1) / 2, Y, (z0 + z1) / 2, 0.08));
    kit.add("stone", bbox(x1 - x0 + 0.24, 0.2, z1 - z0 + 0.24, (x0 + x1) / 2, Y + 1.0, (z0 + z1) / 2, 0.06));
    markSolid(map, x0, z0, x1, z1);
  };
  low(X0 - 1, FACE, X0, FRONT);
  low(X1, FACE, X1 + 1, FRONT);
  low(X0, FRONT - 1, X1, FRONT);
  for (const s of [-1, 1]) {
    fx.push({ kind: "brazier", x: CX + s * 7.5, y: Y, z: 34.5, light: { intensity: 16, distance: 9, dy: 0.8 }, cull: 44 });
    markSolid(map, CX + s * 7.5 - 0.5, 34, CX + s * 7.5 + 0.5, 35);
    for (const [dx, dz, n] of [[17.8, 36.6, "pCrate"], [18.7, 35.4, "pBarrel"], [18.6, 37.2, "pBarrel"]]) {
      props.add("props", placed(n, CX + s * dx, Y, dz, dx, 1));
      markSolid(map, CX + s * dx - 0.4, dz - 0.4, CX + s * dx + 0.4, dz + 0.4);
    }
  }

  const S = STONES.sandstone;
  const group = new THREE.Group();
  group.add(kit.build({ stone: stoneMaterial(S[4], S[5]) }), props.build({ props: propsMaterial() }));
  const dark = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 3.1), new THREE.MeshBasicMaterial({ color: "#0b0706", fog: false }));
  dark.position.set(CX, Y + 1.5, BACK + 0.8);
  group.add(dark);
  scene.add(group);

  // name the court on the interface
  const region = REGIONS.findIndex((r) => r.id === "doors");
  for (let j = BACK; j < FRONT; j++) for (let i = X0 - 1; i <= X1; i++) { const k = map.idx(i, j); map.region[k] = region; map.territory[k] = -1; }

  return {
    list: doors, fx,
    spawn: { x: CX, z: 36 },
    keeper: { x: CX + 2.2, z: 33.4 },
    passage: { x: CX, z: FACE - 0.9 },
    /** Lock Mars's door, or let Kael through it. The gate itself is in gates.js. */
    setOpen(open) {
      (open ? clearSolid : markSolid)(map, mid[0], BACK + 1, mid[1], FACE);
    },
  };
}
