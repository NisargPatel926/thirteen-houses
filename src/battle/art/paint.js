// Shared painting tools for the beast battle sprites (one module per beast in this folder).
// Sprites are side views facing RIGHT (toward Kael), lit from the upper left, shaded with ordered
// dithering and finished with a dark outline. Each beast module exports draw(ramp) -> canvas, where
// ramp is six colours from darkest to lightest; recoloured variants (frost wolf, ice bear...) reuse it.

import { Pix } from "../../world/textures.js";
import { hash2 } from "../../util/rng.js";

export { Pix, hash2 };
export const INK = "#120a0c";
export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const dither = (x, y) => BAYER4[(y & 3) * 4 + (x & 3)];

/** Pick a ramp colour for a light level 0..1 with ordered dithering at (x, y). */
export function shade(ramp, lit, x, y) {
  const n = ramp.length;
  return ramp[clamp(Math.floor(clamp(lit, 0, 1) * (n - 1) + dither(x, y)), 0, n - 1)];
}

/** Union of ellipses [cx, cy, rx, ry], each pixel shaded by its own ellipse's surface facing. */
export function blob(p, parts, ramp, { seed = 1, fur = 0.12, light = 0 } = {}) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [cx, cy, rx, ry] of parts) {
    x0 = Math.min(x0, cx - rx); x1 = Math.max(x1, cx + rx);
    y0 = Math.min(y0, cy - ry); y1 = Math.max(y1, cy + ry);
  }
  for (let y = Math.floor(y0); y <= y1; y++)
    for (let x = Math.floor(x0); x <= x1; x++) {
      let best = null;
      for (const [cx, cy, rx, ry] of parts) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        const d = dx * dx + dy * dy;
        if (d <= 1 && (!best || d < best.d)) best = { d, dx, dy };
      }
      if (!best) continue;
      let lit = 0.55 + light - best.dy * 0.45 - best.dx * 0.18 - best.d * 0.18;
      lit += (hash2(x, y >> 1, seed) - 0.5) * fur;
      p.set(x, y, shade(ramp, lit, x, y));
    }
}

/**
 * A tapered limb segment from (ax, ay) to (bx, by), radius ra at a and rb at b, shaded across its width
 * (lit on the upper-left side). Chain segments (upper leg, lower leg, pastern) to build jointed legs.
 */
export function limb(p, ax, ay, bx, by, ra, rb, ramp, { light = 0 } = {}) {
  const x0 = Math.floor(Math.min(ax - ra, bx - rb)), x1 = Math.ceil(Math.max(ax + ra, bx + rb));
  const y0 = Math.floor(Math.min(ay - ra, by - rb)), y1 = Math.ceil(Math.max(ay + ra, by + rb));
  const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1;
  const nx = -vy / Math.sqrt(L2), ny = vx / Math.sqrt(L2);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay;
      const t = clamp((px * vx + py * vy) / L2, 0, 1);
      const r = ra + (rb - ra) * t;
      const ex = px - vx * t, ey = py - vy * t;
      const d = Math.hypot(ex, ey);
      if (d > r) continue;
      const side = (ex * nx + ey * ny) / r; // -1..1 across the limb
      const facing = side * (nx < 0 || (nx === 0 && ny < 0) ? -1 : 1);
      p.set(x, y, shade(ramp, 0.5 + light - facing * 0.35 - (d / r) * 0.15, x, y));
    }
}

/** A small eye: dark pupil with a coloured iris and a glint. */
export function eye(p, x, y, iris = "#f0c84a", glint = "#fff6e0") {
  p.set(x, y, INK); p.set(x + 1, y, INK); p.set(x, y + 1, iris); p.set(x + 1, y + 1, INK);
  p.set(x + 1, y, glint);
}
