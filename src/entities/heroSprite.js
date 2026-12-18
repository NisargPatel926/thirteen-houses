// Kael's sprite sheet, drawn in code: 24x32 cells, 4 rows (down, up, right, left) x 6 columns
// (4 walk frames, 2 idle breaths). Big-headed HD-2D proportions, light from the upper left, one dark outline.

import { Pix, pixelTexture } from "../world/textures.js";

export const CELL_W = 24, CELL_H = 32, COLS = 6, ROWS = 4;
export const ROW = { down: 0, up: 1, right: 2, left: 3 };

const C = {
  ink: "#1a0f12",
  skin: ["#b77a5a", "#e0a882", "#f6c9a2"],
  hair: ["#22140f", "#3a2219", "#5a3726"],
  scarf: ["#5c0f14", "#9a1c22", "#cf3a34"],
  vest: ["#4a3020", "#6e4a2e", "#8e6640"],
  shirt: ["#6a5a50", "#8a7a6e", "#a89a8c"],
  pants: ["#26232e", "#383444", "#4c475a"],
  boots: ["#2a1a12", "#4a2e1c", "#6a4428"],
  belt: ["#2a1a12", "#7a5a2a", "#c9a24a"],
  steel: ["#4a4c58", "#8a8e9e", "#d0d4e0"],
  eye: "#1a0f12",
};

// shaded block: left/top column bright, right column dark
function block(p, x, y, w, h, r) {
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let c = 1;
      if (i === 0 || j === 0) c = 2;
      if (i === w - 1 || j === h - 1) c = 0;
      p.set(x + i, y + j, r[c]);
    }
}

function legsFront(p, ox, oy, f) {
  // f: 0 stand, 1 left up, 2 stand, 3 right up
  const lift = [0, 2, 0, 0][f], liftR = [0, 0, 0, 2][f];
  block(p, ox + 9, oy + 22, 3, 6 - lift, C.pants);
  block(p, ox + 13, oy + 22, 3, 6 - liftR, C.pants);
  block(p, ox + 9, oy + 28 - lift, 3, 3, C.boots);
  block(p, ox + 13, oy + 28 - liftR, 3, 3, C.boots);
}

function legsSide(p, ox, oy, f) {
  // stride: back leg and front leg offsets
  const s = [0, 2, 0, -2][f];
  const backX = ox + 11 - s, frontX = ox + 11 + s;
  block(p, backX, oy + 22, 3, 6, C.pants.map((c, k) => C.pants[Math.max(0, k - 1)]));
  block(p, backX, oy + 28, 4, 3, C.boots.map((c, k) => C.boots[Math.max(0, k - 1)]));
  const lift = f === 1 || f === 3 ? 1 : 0;
  block(p, frontX, oy + 22, 3, 6 - lift, C.pants);
  block(p, frontX, oy + 28 - lift, 4, 3, C.boots);
}

function headFront(p, ox, oy, by) {
  const y = oy + by;
  // hair mass
  block(p, ox + 7, y + 2, 11, 9, C.hair);
  // face
  block(p, ox + 8, y + 6, 9, 7, C.skin);
  // fringe over the forehead, swept to one side
  p.rect(ox + 8, y + 5, 9, 2, C.hair[1]);
  p.rect(ox + 8, y + 7, 3, 1, C.hair[1]);
  p.rect(ox + 15, y + 7, 2, 2, C.hair[1]);
  p.set(ox + 9, y + 4, C.hair[2]); p.set(ox + 10, y + 3, C.hair[2]); p.set(ox + 11, y + 3, C.hair[2]);
  // sideburns
  p.rect(ox + 7, y + 7, 1, 4, C.hair[0]);
  p.rect(ox + 17, y + 7, 1, 4, C.hair[0]);
  // eyes and mouth
  p.rect(ox + 10, y + 9, 1, 2, C.eye);
  p.rect(ox + 14, y + 9, 1, 2, C.eye);
  p.set(ox + 11, y + 9, C.skin[2]);
  p.set(ox + 12, y + 12, C.skin[0]);
  p.set(ox + 13, y + 12, C.skin[0]);
}

function headBack(p, ox, oy, by) {
  const y = oy + by;
  block(p, ox + 7, y + 2, 11, 10, C.hair);
  p.rect(ox + 9, y + 4, 4, 1, C.hair[2]);
  p.rect(ox + 8, y + 6, 2, 1, C.hair[2]);
  p.rect(ox + 12, y + 8, 4, 1, C.hair[0]);
  p.rect(ox + 10, y + 12, 5, 1, C.skin[0]); // nape
}

function headSide(p, ox, oy, by) {
  const y = oy + by;
  block(p, ox + 7, y + 2, 10, 9, C.hair);
  block(p, ox + 11, y + 6, 7, 7, C.skin);
  p.rect(ox + 11, y + 5, 7, 2, C.hair[1]);
  p.set(ox + 17, y + 7, C.hair[1]);
  p.rect(ox + 7, y + 7, 4, 4, C.hair[1]);
  p.set(ox + 12, y + 8, C.skin[0]); // ear
  p.rect(ox + 15, y + 9, 1, 2, C.eye);
  p.set(ox + 18, y + 10, C.skin[1]); // nose
  p.set(ox + 16, y + 12, C.skin[0]);
}

function torsoFront(p, ox, oy, by, f) {
  const y = oy + by;
  block(p, ox + 8, y + 14, 9, 9, C.vest);
  p.rect(ox + 11, y + 15, 3, 6, C.shirt[1]);
  p.set(ox + 12, y + 16, C.shirt[2]);
  // belt with buckle
  p.rect(ox + 8, y + 21, 9, 1, C.belt[0]);
  p.set(ox + 12, y + 21, C.belt[2]);
  // the crimson scarf, its tail over the left shoulder
  p.rect(ox + 8, y + 13, 9, 2, C.scarf[1]);
  p.rect(ox + 8, y + 13, 9, 1, C.scarf[2]);
  p.rect(ox + 15, y + 15, 2, 4, C.scarf[1]);
  p.set(ox + 16, y + 18, C.scarf[0]);
  // arms swing a pixel up/down against the stride
  const a = [0, 1, 0, -1][f];
  block(p, ox + 6, y + 15 + a, 2, 6, C.shirt);
  block(p, ox + 17, y + 15 - a, 2, 6, C.shirt);
  p.rect(ox + 6, y + 21 + a, 2, 1, C.skin[1]);
  p.rect(ox + 17, y + 21 - a, 2, 1, C.skin[1]);
}

function torsoBack(p, ox, oy, by, f) {
  const y = oy + by;
  const a = [0, 1, 0, -1][f];
  block(p, ox + 6, y + 15 - a, 2, 6, C.shirt);
  block(p, ox + 17, y + 15 + a, 2, 6, C.shirt);
  block(p, ox + 8, y + 14, 9, 9, C.vest);
  // sword across the back: hilt over the right shoulder
  for (let k = 0; k < 9; k++) p.set(ox + 9 + k, y + 21 - k, k < 6 ? C.steel[1] : C.belt[1]);
  p.rect(ox + 16, y + 12, 3, 1, C.belt[2]);
  p.set(ox + 18, y + 11, C.belt[1]);
  // half-cape of the scarf
  block(p, ox + 8, y + 13, 9, 6, C.scarf);
  p.set(ox + 9, y + 19, C.scarf[0]);
  p.set(ox + 12, y + 19, C.scarf[1]);
  p.set(ox + 15, y + 19, C.scarf[0]);
  p.rect(ox + 8, y + 21, 9, 1, C.belt[0]);
}

function torsoSide(p, ox, oy, by, f) {
  const y = oy + by;
  // trailing scarf behind
  const flutter = f % 2;
  p.rect(ox + 5, y + 14 + flutter, 4, 2, C.scarf[1]);
  p.set(ox + 4, y + 15 + flutter, C.scarf[0]);
  block(p, ox + 9, y + 14, 7, 9, C.vest);
  p.rect(ox + 9, y + 13, 7, 2, C.scarf[2]);
  p.rect(ox + 9, y + 21, 7, 1, C.belt[0]);
  // hilt at the shoulder
  p.rect(ox + 8, y + 11, 1, 3, C.belt[1]);
  p.set(ox + 8, y + 10, C.belt[2]);
  // the near arm swings with the stride
  const s = [0, -2, 0, 2][f];
  block(p, ox + 11 + s, y + 15, 3, 6, C.shirt);
  p.rect(ox + 11 + s, y + 21, 3, 1, C.skin[1]);
}

function drawFrame(p, col, row, f, bob) {
  const ox = col * CELL_W, oy = row * CELL_H;
  const by = bob; // whole upper body bobs a pixel
  if (row === 0) {
    legsFront(p, ox, oy, f);
    torsoFront(p, ox, oy, by, f);
    headFront(p, ox, oy, by);
  } else if (row === 1) {
    legsFront(p, ox, oy, f);
    torsoBack(p, ox, oy, by, f);
    headBack(p, ox, oy, by);
  } else {
    legsSide(p, ox, oy, f);
    torsoSide(p, ox, oy, by, f);
    headSide(p, ox, oy, by);
  }
  p.outline(ox, oy, CELL_W, CELL_H, C.ink);
}

export function buildHeroSheet() {
  const p = new Pix(CELL_W * COLS, CELL_H * ROWS);
  for (const row of [0, 1, 2]) {
    for (let f = 0; f < 4; f++) drawFrame(p, f, row, f, f === 1 || f === 3 ? 1 : 0);
    drawFrame(p, 4, row, 0, 0);
    drawFrame(p, 5, row, 0, 1);
  }
  // left = right mirrored, cell by cell
  for (let c = 0; c < COLS; c++)
    for (let y = 0; y < CELL_H; y++)
      for (let x = 0; x < CELL_W; x++) {
        const src = p.get(c * CELL_W + x, 2 * CELL_H + y);
        if (src) p.set(c * CELL_W + (CELL_W - 1 - x), 3 * CELL_H + y, src);
      }
  const canvasEl = p.flush();
  return { canvas: canvasEl, tex: pixelTexture(canvasEl) };
}
