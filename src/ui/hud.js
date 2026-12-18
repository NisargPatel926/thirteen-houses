// The HUD is drawn at the same low internal resolution as the scene, with pixelfx's pixel fonts, then
// scaled up with nearest-neighbour filtering. Panel, HP/stamina, region banner, minimap and full map.

import { rasterText, textWidth } from "pixelfx/core/font";
import { HOUSES, PLAYER, WORLD_W, WORLD_H } from "../config.js";
import { drawSigilCtx } from "./sigils.js";
import { T } from "../world/heightmap.js";

const GOLD = "#d9b25a", GOLD_DARK = "#6a4a1a", INK = "#120c0e", PANEL = "rgba(18,10,14,0.78)";

function text(ctx, str, x, y, font = "mini", color = "#f4e6c8", shadow = INK) {
  x = Math.round(x); y = Math.round(y);
  if (shadow) {
    ctx.fillStyle = shadow;
    rasterText(str, font, (px, py) => ctx.fillRect(x + px + 1, y + py + 1, 1, 1));
  }
  ctx.fillStyle = color;
  rasterText(str, font, (px, py) => ctx.fillRect(x + px, y + py, 1, 1));
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL;
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = GOLD;
  ctx.fillRect(x + 2, y, w - 4, 1); ctx.fillRect(x + 2, y + h - 1, w - 4, 1);
  ctx.fillRect(x, y + 2, 1, h - 4); ctx.fillRect(x + w - 1, y + 2, 1, h - 4);
  ctx.fillRect(x + 1, y + 1, 1, 1); ctx.fillRect(x + w - 2, y + 1, 1, 1);
  ctx.fillRect(x + 1, y + h - 2, 1, 1); ctx.fillRect(x + w - 2, y + h - 2, 1, 1);
  ctx.fillStyle = GOLD_DARK;
  ctx.fillRect(x + 2, y + 1, w - 4, 1);
}

function bar(ctx, x, y, w, v, max, c1, c2, flash) {
  ctx.fillStyle = INK;
  ctx.fillRect(x - 1, y - 1, w + 2, 6);
  ctx.fillStyle = "#2a1e22";
  ctx.fillRect(x, y, w, 4);
  const f = Math.round((w * v) / max);
  ctx.fillStyle = flash ? "#f4e6c8" : c1;
  ctx.fillRect(x, y, f, 4);
  ctx.fillStyle = c2;
  ctx.fillRect(x, y, f, 1);
}

const MAP_COL = {
  [T.GRASS]: "#5a7a34", [T.GRASS_DRY]: "#8c8044", [T.SOIL]: "#94503a", [T.SAND]: "#c8a878", [T.ROCK]: "#6e564a",
  [T.ROCK_LIGHT]: "#94827a", [T.PAVE]: "#8a7468", [T.ROAD]: "#a8845e", [T.FOREST]: "#2e4a24", [T.RIVERBED]: "#2e6482", [T.SNOW]: "#d8d8e2",
};

export class Hud {
  constructor(canvas, map) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.map = map;
    this.banner = null;
    this.lastTerritory = -2;
    this.showMap = false;
    this.fade = 1;
    this.mapImg = this.bakeMap();
  }

  bakeMap() {
    const m = this.map;
    const c = document.createElement("canvas");
    c.width = m.W; c.height = m.H;
    const ctx = c.getContext("2d");
    for (let j = 0; j < m.H; j++)
      for (let i = 0; i < m.W; i++) {
        const k = m.idx(i, j);
        let col = m.water[k] ? (m.bridge[k] ? "#6e4428" : "#2e6482") : MAP_COL[m.type[k]] ?? "#5a7a34";
        if (m.solid[k] && !m.water[k]) col = "#c9b8a8";
        ctx.fillStyle = col;
        ctx.fillRect(i, j, 1, 1);
        // relief: darken tiles whose southern neighbour is higher, lighten cliff tops
        const hs = j + 1 < m.H ? m.height[m.idx(i, j + 1)] : 0;
        const h = m.height[k];
        if (!m.water[k] && h > hs + 0.4) { ctx.fillStyle = "rgba(255,240,220,0.18)"; ctx.fillRect(i, j, 1, 1); }
        if (!m.water[k] && h < hs - 0.4) { ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fillRect(i, j, 1, 1); }
        if (!m.water[k]) { ctx.fillStyle = `rgba(255,255,255,${Math.min(0.25, h * 0.025)})`; ctx.fillRect(i, j, 1, 1); }
      }
    return c;
  }

  resize(iw, ih) {
    this.canvas.width = iw;
    this.canvas.height = ih;
    this.ctx.imageSmoothingEnabled = false;
  }

  update(dt, player) {
    const k = this.map.idx(Math.floor(player.pos.x), Math.floor(player.pos.z));
    const t = this.map.territory[k] ?? -1;
    if (t !== this.lastTerritory) {
      if (t >= 0) {
        const h = HOUSES[t];
        this.banner = { title: "HOUSE " + h.name.toUpperCase(), sub: h.hall.toUpperCase(), house: h, t: 0 };
      } else if (this.lastTerritory >= 0) {
        this.banner = { title: "THE VALLEY", sub: "NO HOUSE HOLDS THIS GROUND", t: 0 };
      }
      this.lastTerritory = t;
    }
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t > 4) this.banner = null;
    }
    this.fade = Math.max(0, this.fade - dt * 0.8);
  }

  draw(player, time) {
    const { ctx } = this;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);

    // --- status panel
    const me = HOUSES.find((h) => h.id === PLAYER.house);
    panel(ctx, 6, 6, 118, 40);
    ctx.fillStyle = me.dark;
    ctx.fillRect(10, 10, 16, 16);
    ctx.fillStyle = me.color;
    ctx.fillRect(11, 11, 14, 14);
    drawSigilCtx(ctx, me.sigil, 13, 13, 1, INK, "#f4e6c8");
    text(ctx, PLAYER.name.toUpperCase(), 30, 10, "big", "#f4e6c8");
    text(ctx, "HOUSE " + me.name.toUpperCase(), 30, 20, "mini", GOLD);
    text(ctx, "HP", 10, 31, "mini", "#f08a7a");
    bar(ctx, 22, 31, 64, player.hp, player.maxHp, "#c8323a", "#f0707a");
    text(ctx, String(Math.round(player.hp)), 90, 31, "mini");
    text(ctx, "ST", 10, 39, "mini", "#b6d86a");
    const flash = player.exhausted && Math.floor(time * 6) % 2 === 0;
    bar(ctx, 22, 39, 64, player.stamina, player.maxStamina, player.exhausted ? "#8a6a3a" : "#8cbc3a", "#d4f07a", flash);
    text(ctx, String(Math.round(player.stamina)), 90, 39, "mini");

    // --- region banner, Octopath-style: rules either side of the title
    if (this.banner) {
      const b = this.banner;
      const a = Math.min(1, b.t * 2.5, (4 - b.t) * 1.5);
      ctx.globalAlpha = Math.max(0, a);
      const tw = textWidth(b.title, "big");
      const cx = Math.round(W / 2), y = 22;
      ctx.fillStyle = "rgba(18,10,14,0.55)";
      ctx.fillRect(cx - tw / 2 - 40, y - 5, tw + 80, 26);
      ctx.fillStyle = GOLD;
      ctx.fillRect(cx - tw / 2 - 34, y + 3, 26, 1);
      ctx.fillRect(cx + tw / 2 + 8, y + 3, 26, 1);
      ctx.fillRect(cx - tw / 2 - 36, y + 2, 2, 3);
      ctx.fillRect(cx + tw / 2 + 34, y + 2, 2, 3);
      if (b.house) {
        drawSigilCtx(ctx, b.house.sigil, cx - tw / 2 - 20, y - 2, 1, b.house.color, "#f4e6c8");
        drawSigilCtx(ctx, b.house.sigil, cx + tw / 2 + 11, y - 2, 1, b.house.color, "#f4e6c8");
      }
      text(ctx, b.title, cx - tw / 2, y, "big", "#f8ecd0");
      const sw = textWidth(b.sub, "mini");
      text(ctx, b.sub, cx - sw / 2, y + 11, "mini", GOLD);
      ctx.globalAlpha = 1;
    }

    // --- minimap
    const mw = 64, mh = 44, mx = W - mw - 6, my = H - mh - 6;
    panel(ctx, mx - 3, my - 3, mw + 6, mh + 6);
    const sx = Math.round(player.pos.x - mw / 2), sz = Math.round(player.pos.z - mh / 2);
    ctx.save();
    ctx.beginPath();
    ctx.rect(mx, my, mw, mh);
    ctx.clip();
    ctx.fillStyle = "#1d3f5a";
    ctx.fillRect(mx, my, mw, mh);
    ctx.drawImage(this.mapImg, mx - sx, my - sz);
    this.drawMarkers(ctx, mx - sx, my - sz, 1, false);
    ctx.restore();
    if (Math.floor(time * 3) % 2 === 0) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(mx + mw / 2 - 1, my + mh / 2 - 1, 3, 3);
      ctx.fillStyle = "#c8323a";
      ctx.fillRect(mx + mw / 2, my + mh / 2, 1, 1);
    }
    text(ctx, "M  MAP", mx, my - 10, "mini", GOLD);

    // --- controls
    text(ctx, "WASD MOVE   SHIFT SPRINT", 8, H - 12, "mini", "#e8d8bc");

    // --- full map
    if (this.showMap) this.drawFullMap(player, time);

    // --- keyboard needs focus (the game may sit in a frame): say so until it has it
    if (!document.hasFocus() && Math.floor(time * 2) % 2 === 0) {
      const s = "CLICK TO PLAY";
      const w = textWidth(s, "big");
      panel(ctx, Math.round((W - w) / 2) - 8, Math.round(H * 0.62) - 6, w + 16, 19);
      text(ctx, s, Math.round((W - w) / 2), Math.round(H * 0.62), "big", "#f8ecd0");
    }

    // --- fade in from black at the start
    if (this.fade > 0) {
      ctx.fillStyle = `rgba(8,4,6,${this.fade})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  drawMarkers(ctx, ox, oy, scale, labels) {
    for (const h of HOUSES) {
      const x = Math.round(ox + h.u * WORLD_W * scale), y = Math.round(oy + h.v * WORLD_H * scale);
      ctx.fillStyle = INK;
      ctx.fillRect(x - 6, y - 6, 12, 12);
      ctx.fillStyle = h.color;
      ctx.fillRect(x - 5, y - 5, 10, 10);
      drawSigilCtx(ctx, h.sigil, x - 5, y - 5, 1, INK, "#f4e6c8");
      if (labels) {
        const s = h.name.toUpperCase();
        const w = textWidth(s, "mini");
        text(ctx, s, x - w / 2, y + 8, "mini", "#f8ecd0");
      }
    }
  }

  drawFullMap(player, time) {
    const { ctx } = this;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.fillStyle = "rgba(10,6,8,0.7)";
    ctx.fillRect(0, 0, W, H);
    const scale = Math.max(1, Math.floor(Math.min((W - 40) / WORLD_W, (H - 50) / WORLD_H)));
    const mw = WORLD_W * scale, mh = WORLD_H * scale;
    const x0 = Math.round((W - mw) / 2), y0 = Math.round((H - mh) / 2) + 6;
    panel(ctx, x0 - 4, y0 - 4, mw + 8, mh + 8);
    ctx.drawImage(this.mapImg, x0, y0, mw, mh);
    this.drawMarkers(ctx, x0, y0, scale, true);
    if (Math.floor(time * 3) % 2 === 0) {
      const px = x0 + player.pos.x * scale, py = y0 + player.pos.z * scale;
      ctx.fillStyle = "#fff";
      ctx.fillRect(Math.round(px) - 2, Math.round(py) - 2, 5, 5);
      ctx.fillStyle = "#c8323a";
      ctx.fillRect(Math.round(px) - 1, Math.round(py) - 1, 3, 3);
    }
    const title = "THE PROVING - VALLES MARINERIS";
    text(ctx, title, Math.round((W - textWidth(title, "big")) / 2), y0 - 16, "big", "#f8ecd0");
  }
}
