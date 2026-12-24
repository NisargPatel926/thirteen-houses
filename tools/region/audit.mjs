// Walks the finished region and lists everything that stands in something else: buildings in buildings, on
// streets or in water, trees through roofs and bridges, lamps in doorways. It reads what the bake wrote and
// measures what the page will really draw, so it does not depend on how the bake chose its places.
//
//   npm run region:check            (add --list to print every clash)

import { readFileSync } from "node:fs";
import { TOWNS, SITES, W, H, SEA, tile } from "../../src/region/plan.js";
import { loadLand } from "../../src/region/land.js";
import { Forest } from "../../src/region/trees.js";
import { CANOPY, GROWTH } from "../../src/region/sizes.js";
import * as F from "./footprint.mjs";

const here = new URL("../../public/region/", import.meta.url), Q = 4, GW = W * Q, GH = H * Q;

export async function audit() {
  const file = readFileSync(new URL("land.glb", here)), fetched = globalThis.fetch;
  globalThis.fetch = async () => new Response(file);
  const land = await loadLand("land.glb");
  globalThis.fetch = fetched;
  const data = JSON.parse(readFileSync(new URL("places.json", here)));
  const owner = new Int32Array(GW * GH), things = [null], clashes = new Map();
  const cell = (x, z) => Math.floor(z * Q) * GW + Math.floor(x * Q);
  const road = (x, z) => { const k = land.idx(Math.round(x), Math.round(z)); return land.paveD[k] / 50 - 2 > 0.3 || land.roadD[k] / 40 < 1; };
  const clash = (a, b, x, z) => { const key = a + "|" + b, c = clashes.get(key); if (c) c.n++; else clashes.set(key, { a, b, n: 1, x, z }); };
  const lay = (kind, name, where, s, { road: mind = true, water = true } = {}) => {
    const id = things.push({ kind, name, where }) - 1, seen = new Set(), tris = [], low = [];
    for (let k = 0; k < s.tris.length; k += 9) { // what lies flat on the ground, or under it, is in nobody's way
      const y = Math.max(s.tris[k + 1], s.tris[k + 4], s.tris[k + 7]), x = (s.tris[k] + s.tris[k + 3] + s.tris[k + 6]) / 3, z = (s.tris[k + 2] + s.tris[k + 5] + s.tris[k + 8]) / 3;
      if (y > land.topAt(x, z) + 0.12) for (let q = 0; q < 9; q++) tris.push(s.tris[k + q]);
      if (y > land.topAt(x, z) + 0.12 && Math.min(s.tris[k + 1], s.tris[k + 4], s.tris[k + 7]) < land.topAt(x, z) + 2) for (let q = 0; q < 9; q++) low.push(s.tris[k + q]); // a street may pass under an arch
    }
    F.eachPoint(tris, 0.2, (x, z) => {
      if (x < 0 || z < 0 || x >= W || z >= H) return;
      const c = cell(x, z);
      if (seen.has(c)) return;
      seen.add(c);
      if (owner[c]) clash(owner[c], id, x, z); else owner[c] = id;
      const g = land.idx(x, z);
      if (water && Math.max(land.wl[g], SEA) > land.h[g] + 0.05) clash(id, "water", x, z);
    });
    const trod = new Set();
    if (mind) F.eachPoint(low, 0.2, (x, z) => { const c = cell(x, z); if (!trod.has(c)) { trod.add(c); if (x > 0 && z > 0 && x < W && z < H && road(x, z)) clash(id, "road", x, z); } });
    return id;
  };
  // what is meant to stand in a street, in a square or in the water
  const inSquare = new Set(["fountain", "well", "statue", "clock", "redshrine"]), overWater = new Set(["canalBridge", "pier", "boardwalk", "skywalk", "sunmirrors", "beacon"]);
  for (const t of data.towns) {
    const style = TOWNS.find((p) => p.id === t.id).style;
    for (const m of t.marks) lay("landmark", m.kind, t.id, F.markAt(m, land, tile), { road: !inSquare.has(m.kind) && !overWater.has(m.kind), water: !overWater.has(m.kind) });
    for (const h of t.houses) lay("house", ["gable", "hip", "shop", "dome", "shed", "tower", "cottage", "arch", "row"][h[7]], t.id, F.houseAt(h, style));
    for (const [kind, x, z, yaw, seed] of t.props) if (!F.BLOOM.test(kind) && kind !== "path") lay("prop", kind, t.id, F.propAt(kind, x, land.heightAt(x, z), z, yaw, seed), { road: kind !== "stall" && kind !== "bench" });
    for (const [x, z] of t.lamps) lay("lamp", "lamp", t.id, { tris: [x - 0.15, land.heightAt(x, z) + 3, z - 0.15, x + 0.15, land.heightAt(x, z) + 3, z - 0.15, x, land.heightAt(x, z) + 3, z + 0.15] });
  }
  for (const s of data.sites) if (s.mark) lay("site", s.mark.kind, s.id, F.markAt(s.mark, land, tile), { road: !["summit", "park", "estate", "battlepark", "league"].includes(s.mark.kind), water: false });
  for (const q of data.lone) lay("house", "lone", "country", F.loneAt(q, land.heightAt));
  for (const r of data.bridges) lay("bridge", "bridge", "country", F.bridgeAt(r), { road: false, water: false });
  for (const p of data.portals) lay("tunnel", "tunnel", "country", F.portalAt(p), { road: false, water: false });
  const long = SITES.find((s) => s.span), A = tile(long.span[0]), Z = tile(long.span[1]);
  lay("bridge", "cycling road", "country", F.spanAt(land, [A[0], long.span[0][2], A[1]], [Z[0], long.span[1][2], Z[1]]), { road: false, water: false });

  // the woods and the undergrowth, by the page's own rules
  const f = Object.create(Forest.prototype);
  f.land = land; f.growth = new Map();
  f.busy = (x, z, r = 0) => land.roomAt(x, z) < r;
  const kinds = Object.keys(CANOPY); f.of = Object.fromEntries(kinds.map((k, i) => [k, [i]]));
  const small = Object.keys(GROWTH); f.smallOf = Object.fromEntries(small.map((k, i) => [k, [i]]));
  f.plantAll(data.towns.flatMap((t) => t.trees.map(([kind, x, z, s]) => [kind, x, z, s])));
  const hits = (x, z, r) => { let best = 0; for (let b = -r; b <= r; b += 0.25) for (let a = -r; a <= r; a += 0.25) if (a * a + b * b <= r * r && x + a > 0 && z + b > 0 && x + a < W && z + b < H) { const o = owner[cell(x + a, z + b)]; if (o) best = o; } return best; };
  let trees = 0, stones = 0;
  for (const c of f.cells) for (let k = 0; k < c.length; k += 5) {
    trees++;
    const x = c[k + 1], z = c[k + 3], r = CANOPY[kinds[c[k]]] * c[k + 4], o = hits(x, z, r * 0.75);
    if (o) clash("tree", o, x, z);
    if (road(x, z)) clash("tree", "road", x, z);
  }
  for (let j = 0; j < H / 32; j++) for (let i = 0; i < W / 32; i++) { const g = f.grow(i, j); f.growth.clear(); for (let k = 0; k < g.length; k += 6) { const kind = small[g[k]], r = GROWTH[kind] * g[k + 4]; if (r < 0.75) continue; stones++; const o = hits(g[k + 1], g[k + 3], r * 0.75); if (o) clash(/crag|rock/.test(kind) ? "rock" : "bush", o, g[k + 1], g[k + 3]); if (/crag/.test(kind) && road(g[k + 1], g[k + 3])) clash("rock", "road", g[k + 1], g[k + 3]); } }

  const list = [];
  for (const c of clashes.values()) {
    const plant = typeof c.a === "string", sum = c.n / Q / Q;
    if (!plant && sum < 0.45) continue; // walls that only touch
    const A = plant ? { kind: c.a, name: c.a } : things[c.a], B = typeof c.b === "string" ? { kind: c.b, name: c.b } : things[c.b];
    list.push({ what: [A.kind, B.kind].join(" in "), a: A.name, b: B.name, where: A.where ?? B.where ?? "country", area: +sum.toFixed(1), x: Math.round(c.x), z: Math.round(c.z) });
  }
  return { list, things: things.length - 1, trees, stones };
}

if (process.argv[1]?.endsWith("audit.mjs")) {
  const { list, things, trees, stones } = await audit(), by = {}, at = {};
  for (const c of list) { by[c.what] = (by[c.what] ?? 0) + 1; at[c.where] = (at[c.where] ?? 0) + 1; }
  console.log(`${things} built things, ${trees} trees, ${stones} rocks and bushes: ${list.length} clashes`);
  if (list.length) { console.table(by); console.table(at); }
  if (process.argv.includes("--list")) for (const c of list) console.log(`${c.where}: ${c.a} in ${c.b} (${c.area}) at ${c.x},${c.z}`);
  process.exit(list.length ? 1 : 0);
}
