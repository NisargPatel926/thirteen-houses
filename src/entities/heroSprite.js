// Kael's sprite sheet, drawn in code: chibi proportions (a big hooded head on a small body), 24x32 cells.
// A wolf pelt worn as a hood (ears up, the snout as a brim over a black eye mask), a white fur mantle and
// cloak, dark leathers under crossed straps, a red armband with the wolf of House Mars, fur-wrapped boots,
// and a curved sickle blade. Lit from the upper left, one dark outline.
//
// Rows: down, up, right, left (walk 0-3, idle 4-5), then attack right/left (windup, swing, follow, recover)
// and hurt right/left (recoil, kneel).

import { Pix, pixelTexture } from "../world/textures.js";

export const CELL_W = 24, CELL_H = 32, COLS = 6, ROWS = 8;
export const ROW = { down: 0, up: 1, right: 2, left: 3, attackRight: 4, attackLeft: 5, hurtRight: 6, hurtLeft: 7 };

const BAYER = [0, 0.5, 0.75, 0.25];
const C = {
  ink: "#140c10",
  fur: ["#26222a", "#3a343c", "#544a50", "#706266", "#908082", "#b0a09c"], // the wolf pelt: grey-brown
  mantle: ["#6a6270", "#9a929c", "#c4bcbc", "#e2dad4", "#f8f2ea"], // white fur at the shoulders
  cloak: ["#5a5462", "#86808c", "#b4acb0", "#dcd4ce", "#f4eee6"],
  skin: ["#8a523e", "#bc8062", "#e0aa84"],
  mask: "#120a10",
  leather: ["#140e12", "#221a20", "#33262e", "#46363e"],
  strap: ["#4a2412", "#7a3e1c", "#a85e28", "#d08a3c"],
  pants: ["#1e1614", "#30241e", "#46342a"],
  boot: ["#160e0c", "#2a1a14", "#3e2a1e"],
  band: ["#5a0c10", "#9a1a1c", "#d0382e"],
  sleeve: ["#2e2a32", "#46404a", "#5e5862"],
  steel: ["#3e4250", "#7a8090", "#b8bece", "#eef2fa"],
  grip: ["#2a1810", "#5a3420"],
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Filled ellipse shaded by its own surface facing (light from the upper left), ordered dither. */
function ell(p, cx, cy, rx, ry, ramp, bias = 0) {
  const n = ramp.length;
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      const d = dx * dx + dy * dy;
      if (d > 1) continue;
      const lit = 0.62 - dy * 0.42 - dx * 0.3 - d * 0.2 + bias;
      p.set(x, y, ramp[clamp(Math.floor(lit * (n - 1) + BAYER[(y & 1) * 2 + (x & 1)]), 0, n - 1)]);
    }
}

/** Rectangle shaded left-bright to right-dark, darker at the bottom row. */
function slab(p, x, y, w, h, ramp) {
  const n = ramp.length;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const f = w === 1 ? 0.5 : i / (w - 1);
      let k = Math.round((1 - f) * (n - 1) * 0.8 + 0.2 * (n - 1) * (1 - j / Math.max(1, h)));
      if (j === h - 1) k--;
      p.set(x + i, y + j, ramp[clamp(k, 0, n - 1)]);
    }
}

function line(p, pts, col) {
  for (const [x, y] of pts) p.set(x, y, col);
}

// ---- parts -------------------------------------------------------------------------------------------

function legsFront(p, ox, oy, f) {
  const lift = [0, 2, 0, 0][f], liftR = [0, 0, 0, 2][f];
  for (const [x, l] of [[9, lift], [13, liftR]]) {
    slab(p, ox + x, oy + 24, 3, 4 - l, C.pants);
    slab(p, ox + x - 1, oy + 27 - l, 4, 2, C.mantle.slice(1)); // fur wrap
    slab(p, ox + x - 1, oy + 29 - l, 4, 2, C.boot);
  }
}

function legsSide(p, ox, oy, f, crouch = 0) {
  const s = [0, 2, 0, -2][f];
  const back = ox + 10 - s, front = ox + 11 + s;
  slab(p, back, oy + 24 + crouch, 3, 3 - crouch, C.pants.map((_, k) => C.pants[Math.max(0, k - 1)]));
  slab(p, back, oy + 27, 4, 2, C.mantle.slice(0, 3));
  slab(p, back, oy + 29, 4, 2, C.boot);
  const lift = f === 1 || f === 3 ? 1 : 0;
  slab(p, front, oy + 24 + crouch, 3, 3 - lift - crouch, C.pants);
  slab(p, front, oy + 27 - lift, 4, 2, C.mantle.slice(1));
  slab(p, front, oy + 29 - lift, 5, 2, C.boot);
}

/** The hooded head facing the camera. */
function headFront(p, ox, oy, y) {
  // ears
  for (const [x, dir] of [[6, -1], [17, 1]]) {
    line(p, [[ox + x, oy + y + 1], [ox + x, oy + y + 2], [ox + x + dir, oy + y + 2], [ox + x, oy + y + 3], [ox + x + dir, oy + y + 3], [ox + x + 2 * dir, oy + y + 3], [ox + x + dir, oy + y + 4], [ox + x + 2 * dir, oy + y + 4]], C.fur[3]);
    p.set(ox + x + dir, oy + y + 3, "#3a1e22");
  }
  ell(p, ox + 12, oy + y + 8.5, 7, 6.5, C.fur);
  // the snout brim over the brow, darker beneath
  ell(p, ox + 12, oy + y + 7, 3.2, 2.2, C.fur, 0.25);
  line(p, [[ox + 11, oy + y + 5], [ox + 12, oy + y + 5], [ox + 12, oy + y + 6]], C.fur[1]); // bridge stripe
  p.set(ox + 11, oy + y + 8, C.ink); p.set(ox + 12, oy + y + 8, C.ink); // nose of the pelt
  // pale fur at the cheeks of the pelt, like the muzzle of a grey wolf
  p.set(ox + 9, oy + y + 8, C.mantle[2]); p.set(ox + 15, oy + y + 8, C.mantle[1]);
  // face in the hood's opening
  slab(p, ox + 9, oy + y + 10, 7, 4, C.skin);
  p.rect(ox + 8, oy + y + 10, 9, 2, C.mask); // eye mask
  p.set(ox + 10, oy + y + 11, "#b8b0c8"); p.set(ox + 14, oy + y + 11, "#b8b0c8"); // a glint of eyes
  p.set(ox + 12, oy + y + 13, C.skin[0]); p.set(ox + 13, oy + y + 13, C.skin[0]); // set mouth
  // hood sides frame the face
  p.rect(ox + 7, oy + y + 10, 2, 5, C.mantle[2]);
  p.rect(ox + 16, oy + y + 10, 2, 5, C.mantle[1]);
}

function headBack(p, ox, oy, y) {
  for (const [x, dir] of [[6, -1], [17, 1]]) {
    line(p, [[ox + x, oy + y + 1], [ox + x, oy + y + 2], [ox + x + dir, oy + y + 2], [ox + x, oy + y + 3], [ox + x + dir, oy + y + 3], [ox + x + 2 * dir, oy + y + 3], [ox + x + dir, oy + y + 4]], C.fur[3]);
  }
  ell(p, ox + 12, oy + y + 8.5, 7, 6.8, C.fur);
  // the pelt's spine stripe running down
  for (let k = 3; k < 15; k++) p.set(ox + 12, oy + y + k, C.fur[k % 3 === 0 ? 1 : 2]);
}

function headSide(p, ox, oy, y) {
  line(p, [[ox + 9, oy + y + 1], [ox + 9, oy + y + 2], [ox + 10, oy + y + 2], [ox + 9, oy + y + 3], [ox + 10, oy + y + 3], [ox + 11, oy + y + 3]], C.fur[2]);
  line(p, [[ox + 13, oy + y + 1], [ox + 13, oy + y + 2], [ox + 14, oy + y + 2], [ox + 13, oy + y + 3], [ox + 14, oy + y + 3], [ox + 15, oy + y + 3]], C.fur[4]);
  ell(p, ox + 11, oy + y + 8.5, 6.5, 6.5, C.fur);
  // snout brim jutting forward
  ell(p, ox + 16, oy + y + 7.5, 3, 2, C.fur, 0.25);
  p.set(ox + 19, oy + y + 7, C.ink); p.set(ox + 19, oy + y + 8, C.ink);
  p.set(ox + 15, oy + y + 9, C.mantle[2]); p.set(ox + 16, oy + y + 9, C.mantle[3]);
  // face
  slab(p, ox + 13, oy + y + 10, 5, 4, C.skin);
  p.rect(ox + 13, oy + y + 10, 5, 2, C.mask);
  p.set(ox + 16, oy + y + 11, "#b8b0c8");
  p.set(ox + 17, oy + y + 13, C.skin[0]);
  p.rect(ox + 11, oy + y + 10, 2, 5, C.mantle[2]);
}

function swordDown(p, x, y) {
  // grip in the fist, then the blade hooking forward like a sickle
  line(p, [[x, y], [x, y + 1]], C.grip[1]);
  p.set(x, y + 2, C.steel[1]);
  line(p, [[x, y + 3], [x + 1, y + 4], [x + 2, y + 5], [x + 3, y + 5], [x + 4, y + 4], [x + 4, y + 3]], C.steel[3]);
  line(p, [[x - 1, y + 3], [x, y + 4], [x + 1, y + 5], [x + 2, y + 6], [x + 3, y + 6]], C.steel[1]);
}

function torsoFront(p, ox, oy, y, f) {
  // the cloak hangs behind, seen either side of the body, flaring to the knees
  for (let j = 0; j < 12; j++) {
    const w = 6 + Math.floor(j / 2.5);
    slab(p, ox + 12 - w, oy + y + 15 + j, 3, 1, C.cloak);
    slab(p, ox + 12 + w - 3, oy + y + 15 + j, 3, 1, C.cloak.slice(0, 4));
  }
  slab(p, ox + 8, oy + y + 16, 9, 8, C.leather);
  // crossed straps
  for (let k = 0; k < 7; k++) { p.set(ox + 9 + k, oy + y + 16 + k, C.strap[2]); p.set(ox + 15 - k, oy + y + 16 + k, C.strap[1]); }
  p.rect(ox + 8, oy + y + 23, 9, 1, C.strap[0]);
  p.set(ox + 12, oy + y + 23, C.strap[3]);
  p.rect(ox + 9, oy + y + 24, 2, 1, C.strap[1]); // pouch
  // fur mantle over the shoulders
  ell(p, ox + 12, oy + y + 16, 7.5, 2.6, C.mantle, 0.1);
  // arms swing against the stride
  const a = [0, 1, 0, -1][f];
  slab(p, ox + 5, oy + y + 17 + a, 2, 6, C.sleeve);
  p.rect(ox + 5, oy + y + 18 + a, 2, 2, C.band[1]);
  p.set(ox + 5, oy + y + 18 + a, C.band[2]);
  slab(p, ox + 17, oy + y + 17 - a, 2, 6, C.sleeve);
  p.rect(ox + 5, oy + y + 23 + a, 2, 1, C.grip[0]);
  p.rect(ox + 17, oy + y + 23 - a, 2, 1, C.grip[0]);
  swordDown(p, ox + 18, oy + y + 23 - a);
}

function torsoBack(p, ox, oy, y, f) {
  const a = [0, 1, 0, -1][f];
  slab(p, ox + 5, oy + y + 17 - a, 2, 6, C.sleeve);
  slab(p, ox + 17, oy + y + 17 + a, 2, 6, C.sleeve);
  p.rect(ox + 17, oy + y + 18 + a, 2, 2, C.band[1]);
  // the cloak covers the back, hem swinging a little
  for (let j = 0; j < 12; j++) {
    const w = 6 + Math.floor(j / 2.5);
    slab(p, ox + 12 - w, oy + y + 15 + j, w * 2, 1, C.cloak);
  }
  for (let k = 0; k < 5; k++) p.set(ox + 8 + k * 2 + (f % 2), oy + y + 26, C.cloak[1]);
  ell(p, ox + 12, oy + y + 16, 7.5, 2.6, C.mantle, 0.1);
  swordDown(p, ox + 4, oy + y + 23 + a);
}

function torsoSide(p, ox, oy, y, f, arm = "down") {
  // cloak trailing behind, fluttering with the stride
  const fl = f % 2;
  for (let j = 0; j < 12; j++) {
    const w = 3 + Math.floor(j / 3) + (j > 6 ? fl : 0);
    slab(p, ox + 11 - w - Math.floor(j / 4), oy + y + 15 + j, w + 2, 1, C.cloak);
  }
  slab(p, ox + 10, oy + y + 16, 6, 8, C.leather);
  for (let k = 0; k < 7; k++) p.set(ox + 10 + Math.floor(k * 0.7), oy + y + 16 + k, C.strap[2]);
  p.rect(ox + 10, oy + y + 23, 6, 1, C.strap[0]);
  ell(p, ox + 11, oy + y + 16, 5, 2.4, C.mantle, 0.1);
  const s = [0, -2, 0, 2][f];
  if (arm === "down") {
    slab(p, ox + 12 + s, oy + y + 17, 3, 6, C.sleeve);
    p.rect(ox + 12 + s, oy + y + 18, 3, 2, C.band[1]);
    p.set(ox + 12 + s, oy + y + 18, C.band[2]);
    p.rect(ox + 12 + s, oy + y + 23, 3, 1, C.grip[0]);
    swordDown(p, ox + 14 + s, oy + y + 23);
  }
}

// ---- attack poses: the near arm and the sickle --------------------------------------------------------

function attackArm(p, ox, oy, y, pose) {
  if (pose === 0) {
    // windup: arm cocked back over the shoulder, blade high behind the head
    slab(p, ox + 8, oy + y + 14, 3, 5, C.sleeve);
    p.rect(ox + 8, oy + y + 15, 3, 2, C.band[1]);
    line(p, [[ox + 8, oy + y + 13], [ox + 7, oy + y + 12], [ox + 6, oy + y + 11]], C.grip[1]);
    line(p, [[ox + 5, oy + y + 10], [ox + 4, oy + y + 9], [ox + 3, oy + y + 7], [ox + 3, oy + y + 6], [ox + 4, oy + y + 5], [ox + 5, oy + y + 5]], C.steel[3]);
    line(p, [[ox + 4, oy + y + 10], [ox + 3, oy + y + 9], [ox + 2, oy + y + 7], [ox + 2, oy + y + 6]], C.steel[1]);
  } else if (pose === 1) {
    // the swing: arm straight out, blade sweeping forward
    slab(p, ox + 14, oy + y + 18, 6, 2, C.sleeve);
    p.rect(ox + 15, oy + y + 18, 2, 2, C.band[1]);
    p.rect(ox + 20, oy + y + 18, 1, 2, C.grip[0]);
    line(p, [[ox + 21, oy + y + 18], [ox + 22, oy + y + 18]], C.grip[1]);
    line(p, [[ox + 23, oy + y + 17], [ox + 23, oy + y + 16], [ox + 22, oy + y + 15], [ox + 21, oy + y + 14], [ox + 20, oy + y + 14]], C.steel[3]);
    line(p, [[ox + 22, oy + y + 17], [ox + 22, oy + y + 16], [ox + 21, oy + y + 15]], C.steel[2]);
  } else {
    // follow-through: arm low and across, blade trailing down
    slab(p, ox + 13, oy + y + 19, 3, 5, C.sleeve);
    p.rect(ox + 13, oy + y + 20, 3, 2, C.band[1]);
    p.rect(ox + 13, oy + y + 24, 3, 1, C.grip[0]);
    line(p, [[ox + 16, oy + y + 25], [ox + 17, oy + y + 26]], C.grip[1]);
    line(p, [[ox + 18, oy + y + 27], [ox + 19, oy + y + 28], [ox + 20, oy + y + 28], [ox + 21, oy + y + 27], [ox + 22, oy + y + 26]], C.steel[3]);
    line(p, [[ox + 18, oy + y + 28], [ox + 19, oy + y + 29], [ox + 20, oy + y + 29]], C.steel[1]);
  }
}

function drawFrame(p, col, row, f, bob) {
  const ox = col * CELL_W, oy = row * CELL_H;
  const y = bob;
  if (row === 0) {
    legsFront(p, ox, oy, f);
    torsoFront(p, ox, oy, y, f);
    headFront(p, ox, oy, y);
  } else if (row === 1) {
    legsFront(p, ox, oy, f);
    torsoBack(p, ox, oy, y, f);
    headBack(p, ox, oy, y);
  } else if (row === 2) {
    legsSide(p, ox, oy, f);
    torsoSide(p, ox, oy, y, f);
    headSide(p, ox, oy, y);
  } else if (row === 4) {
    // attack: lean into it
    const lean = [-1, 2, 1, 0][f];
    legsSide(p, ox, oy, f === 1 ? 3 : f === 2 ? 1 : 0);
    torsoSide(p, ox + lean, oy, y, 0, f === 3 ? "down" : "none");
    headSide(p, ox + lean, oy, y + (f === 1 ? 1 : 0));
    if (f < 3) attackArm(p, ox + lean, oy, y, f);
  } else if (row === 6) {
    // hurt: recoil back, then down on one knee
    const k = f === 0 ? 0 : 4;
    const lean = f === 0 ? -2 : -1;
    legsSide(p, ox, oy, 0, f === 0 ? 0 : 2);
    torsoSide(p, ox + lean, oy, y + k, 0);
    headSide(p, ox + lean, oy, y + k + (f === 0 ? -1 : 0));
  }
  p.outline(ox, oy, CELL_W, CELL_H, C.ink);
}

function mirrorRow(p, from, to) {
  for (let c = 0; c < COLS; c++)
    for (let y = 0; y < CELL_H; y++)
      for (let x = 0; x < CELL_W; x++) {
        const src = p.get(c * CELL_W + x, from * CELL_H + y);
        if (src) p.set(c * CELL_W + (CELL_W - 1 - x), to * CELL_H + y, src);
      }
}

export function buildHeroSheet() {
  const p = new Pix(CELL_W * COLS, CELL_H * ROWS);
  for (const row of [0, 1, 2]) {
    for (let f = 0; f < 4; f++) drawFrame(p, f, row, f, f === 1 || f === 3 ? 1 : 0);
    drawFrame(p, 4, row, 0, 0);
    drawFrame(p, 5, row, 0, 1);
  }
  for (let f = 0; f < 4; f++) drawFrame(p, f, 4, f, 0);
  drawFrame(p, 0, 6, 0, 0);
  drawFrame(p, 1, 6, 1, 0);
  mirrorRow(p, 2, 3);
  mirrorRow(p, 4, 5);
  mirrorRow(p, 6, 7);
  const canvasEl = p.flush();
  return { canvas: canvasEl, tex: pixelTexture(canvasEl) };
}
