// Hands the game's own map to Blender. Run after changing rivers, roads or the land:
//   node tools/blender/export_world.mjs
// Writes bridges.json, so scenery.py can build each bridge to measure, and .cache/valley.{json,bin} (heights,
// ground, water and woods, two samples a tile), which valley.py turns into the picture of the valley map.
import { mkdirSync, writeFileSync } from "node:fs";
import { buildHeightmap } from "../../src/world/heightmap.js";
import { HOUSES } from "../../src/config.js";

const at = (p) => new URL(p, import.meta.url);
const round = (v) => Math.round(v * 1000) / 1000;
const map = buildHeightmap();
const out = map.bridges.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, round(v)])));
writeFileSync(at("./bridges.json"), JSON.stringify(out, null, 1) + "\n");
console.log(out.length, "bridges");

map.settle();
mkdirSync(at("./.cache/"), { recursive: true });
const { W, H, FW, FH } = map;
const meta = { W, H, FW, FH, houses: HOUSES.map((h) => ({ x: h.u * W, z: h.v * H, color: h.color, home: !!h.player })), crater: map.crater, order: ["field f32 FH*FW", "road f32 FH*FW", "under u8", "water u8", "forest f32", "solid u8", "biome u8"] };
writeFileSync(at("./.cache/valley.json"), JSON.stringify(meta));
const parts = [Float32Array.from(map.field), Float32Array.from(map.road), Uint8Array.from(map.under), Uint8Array.from(map.water), Float32Array.from(map.forest), Uint8Array.from(map.solid), Uint8Array.from(map.biome)];
writeFileSync(at("./.cache/valley.bin"), Buffer.concat(parts.map((p) => Buffer.from(p.buffer))));
console.log("valley", FW, FH, parts.map((p) => p.length).join(" "));
