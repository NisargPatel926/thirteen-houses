// Lays out a town the way one is built: streets first, then the landmarks along them, lanes through whatever
// block is too deep, houses shoulder to shoulder on one building line, and last the yards behind. Nothing is
// put down before its real outline (footprint.mjs) has been tried against everything already standing.

import { clamp, lerp, Rng } from "../../src/util/rng.js";
import { CANOPY } from "../../src/region/sizes.js";
import { houseAt, markAt, propAt, extent } from "./footprint.mjs";

// ---- shapes: boxes turned any way, and circles ---------------------------------------------------------------
export const box = (x, z, yaw, w, d, tag) => ({ x, z, c: Math.cos(yaw), s: Math.sin(yaw), hw: w / 2, hd: d / 2, R: Math.hypot(w, d) / 2, tag });
export const disc = (x, z, r, tag) => ({ x, z, r, R: r, tag });
export const strip = (a, b, half, tag, tail = 0) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(b[0] - a[0], b[1] - a[1]), half * 2, L + tail * 2, tag); };
/** The box round a local extent [a0, b0, a1, b1] of a thing standing at (x, z) and turned by yaw. */
export const around = (x, z, yaw, e, pad = 0, tag) => {
  const c = Math.cos(yaw), s = Math.sin(yaw), a = (e[0] + e[2]) / 2, b = (e[1] + e[3]) / 2;
  return box(x + a * c + b * s, z - a * s + b * c, yaw, e[2] - e[0] + pad * 2, e[3] - e[1] + pad * 2, tag);
};
export function meets(A, B, pad = 0) {
  const dx = B.x - A.x, dz = B.z - A.z;
  if (dx * dx + dz * dz > (A.R + B.R + pad) ** 2) return false;
  if (A.r !== undefined && B.r !== undefined) return true;
  if (A.r !== undefined) return meets(B, A, pad);
  if (B.r !== undefined) { const u = Math.abs(dx * A.c - dz * A.s) - A.hw, v = Math.abs(dx * A.s + dz * A.c) - A.hd; return Math.hypot(Math.max(u, 0), Math.max(v, 0)) < B.r + pad; }
  const cos = Math.abs(A.c * B.c + A.s * B.s), sin = Math.abs(A.s * B.c - A.c * B.s);
  return Math.abs(dx * A.c - dz * A.s) < A.hw + B.hw * cos + B.hd * sin + pad && Math.abs(dx * A.s + dz * A.c) < A.hd + B.hw * sin + B.hd * cos + pad
    && Math.abs(dx * B.c - dz * B.s) < B.hw + A.hw * cos + A.hd * sin + pad && Math.abs(dx * B.s + dz * B.c) < B.hd + A.hw * sin + A.hd * cos + pad;
}

// ---- streets, drawn on a picture by hand, put straight ------------------------------------------------------------
/** Streets that nearly run square are made to; ends that nearly touch another street are brought up to it. */
export function straighten(streets, squares) {
  const S = streets.map(([w, ...p]) => ({ w, pts: p.map((q) => [...q]) })), near = 0.3;
  const rows = [], cols = [], pull = (list, v) => { let g = list.find((q) => Math.abs(q.v - v) <= 2.2); if (!g) list.push((g = { v })); return g.v; };
  for (const pass of [0, 1]) for (const s of [...S].sort((a, b) => b.w - a.w)) for (let k = 0; k + 1 < s.pts.length; k++) {
    const a = s.pts[k], b = s.pts[k + 1], dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
    if (dx < dy * near) a[0] = b[0] = pull(cols, (a[0] + b[0]) / 2); else if (dy < dx * near) a[1] = b[1] = pull(rows, (a[1] + b[1]) / 2);
  }
  for (const s of S) for (const [end, next] of [[0, 1], [s.pts.length - 1, s.pts.length - 2]]) {
    const p = s.pts[end], q = s.pts[next], upright = Math.abs(p[0] - q[0]) < 0.01, level = Math.abs(p[1] - q[1]) < 0.01;
    for (const o of S) if (o !== s) for (let k = 0; k + 1 < o.pts.length; k++) {
      const [a, b] = [o.pts[k], o.pts[k + 1]];
      if (upright && Math.abs(a[1] - b[1]) < 0.01 && Math.abs(a[1] - p[1]) < 4 && p[0] > Math.min(a[0], b[0]) - 4 && p[0] < Math.max(a[0], b[0]) + 4) p[1] = a[1];
      if (level && Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[0] - p[0]) < 4 && p[1] > Math.min(a[1], b[1]) - 4 && p[1] < Math.max(a[1], b[1]) + 4) p[0] = a[0];
    }
  }
  const Q = squares.map(([x, y, r]) => { const c = cols.find((g) => Math.abs(g.v - x) < 4), w = rows.find((g) => Math.abs(g.v - y) < 4); return [c?.v ?? x, w?.v ?? y, r]; });
  return { streets: S.map((s) => [s.w, ...s.pts]), squares: Q };
}
const legs = (s) => s.pts.slice(1).map((b, k) => { const a = s.pts[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a, b, L, u: [(b[0] - a[0]) / L, (b[1] - a[1]) / L], w: s.w, street: s }; }).filter((l) => l.L > 0.5);

const CENTRE = ["fountain", "well", "statue", "redshrine"], GATES = ["gatelodge", "gatehouse"], STAY = ["pier", "boardwalk", "skywalk", "beacon", "canalBridge", "flowerfield", "arena", "lookout"];
export const BLOOMS = ["flowers", "flowers", "scrubPink", "scrubViolet", "scrubWhite"];
const KINDS = { gable: 0, hip: 1, shop: 2, dome: 3, shed: 4, tower: 5, cottage: 6, arch: 7, row: 8 };
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * t: the town in world units. ctx: ground(x, z) is it fit to build on, edge(x, z) signed distance to the town's
 * edge, tile, flat (a level stand-in for the land), roads: lines [[x, z]...] of the country roads.
 */
export function layTown(t, ctx, seed) {
  const rng = new Rng(seed), st = t.style, city = st.dense > 0.7, solid = [], ways = [], houses = [], lamps = [], props = [], trees = [], doors = [], { ground } = ctx;
  const FACE = city ? 2.1 : 3, BACK = city ? 1.2 : 3.4, KERB = 0.45, deep = city ? 6.4 : 5.8;
  const free = (b, pad = 0, skip) => !solid.some((o) => o !== skip && meets(b, o, pad)) && !ways.some((o) => (!skip || o.street !== skip) && meets(b, o, pad * 0.5));
  const dry = (b, pad = 0) => { const nx = Math.ceil((b.hw + pad) * 2 / 1.2), nz = Math.ceil((b.hd + pad) * 2 / 1.2); for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const a = (i / nx - 0.5) * 2 * (b.hw + pad), q = (j / nz - 0.5) * 2 * (b.hd + pad); if (!ground(b.x + a * b.c + q * b.s, b.z - a * b.s + q * b.c)) return false; } return true; };
  const pave = (s) => { for (const l of legs(s)) { const b = strip(l.a, l.b, s.w, "way", s.w); b.street = s; ways.push(b); } };
  t.streets.forEach(pave);
  for (const [x, z, r] of t.squares) solid.push(disc(x, z, r + 0.4, "square"));
  for (const line of ctx.roads) for (let k = 0; k < line.length - 1; k += 4) if (ctx.edge(...line[k]) < 30) ways.push(strip(line[k], line[Math.min(line.length - 1, k + 4)], 2.4, "road", 0.6));

  solid.push(...ctx.things); // tunnels and bridges are there already

  // ---- landmarks
  const shape = (m) => extent(markAt({ kind: m.kind, x: 0, y: 0, z: 0, turn: 0, o: m.o }, ctx.flat, ctx.tile).tris);
  const seat = (m, e, b) => { m.fit = around(m.x, m.z, (m.turn * Math.PI) / 180, e, 0.5, "mark"); solid.push(m.fit); };
  const fronts = () => t.streets.flatMap((s) => legs(s).flatMap((l) => [1, -1].map((side) => ({ ...l, n: [-l.u[1] * side, l.u[0] * side] }))));
  for (const m of t.marks) {
    if (CENTRE.includes(m.kind)) { const q = t.squares.find(([x, z, r]) => Math.hypot(x - m.x, z - m.z) < r + 4); if (q) [m.x, m.z] = q; solid.push(disc(m.x, m.z, m.kind === "redshrine" ? 5 : 4, "mark")); }
    else if (GATES.includes(m.kind)) { // astride the nearest street, or the road that leaves it
      m.o = { ...m.o, gap: Math.max(2.4, ...t.streets.flatMap(legs).filter((l) => Math.hypot(clamp((m.x - l.a[0]) * l.u[0] + (m.z - l.a[1]) * l.u[1], 0, l.L) * l.u[0] + l.a[0] - m.x, clamp((m.x - l.a[0]) * l.u[0] + (m.z - l.a[1]) * l.u[1], 0, l.L) * l.u[1] + l.a[1] - m.z) < 16).map((l) => l.w)) + 0.5 };
      let best = null; const e = shape(m);
      for (const l of [...t.streets.flatMap(legs), ...ctx.roads.flatMap((r) => r.slice(3).map((b, k) => { const a = r[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a, b, L, u: [(b[0] - a[0]) / L, (b[1] - a[1]) / L], far: 2 }; }))]) for (let v = 0; v <= l.L; v += 1) {
        const p = [l.a[0] + l.u[0] * v, l.a[1] + l.u[1] * v], d = Math.hypot(p[0] - m.x, p[1] - m.z) + (l.far ?? 0), yaw = Math.atan2(l.u[0], l.u[1]);
        if ((!best || d < best.d) && !solid.some((o) => meets(around(...p, yaw, e, 0.5), o))) best = { d, p, yaw };
      }
      [m.x, m.z] = best.p; m.turn = (best.yaw * 180) / Math.PI; seat(m, e);
    } else if (m.kind === "flowerfield") solid.push(disc(m.x, m.z, m.o.r + 0.6, "field"));
    else if (m.kind === "canalBridge") solid.push(around(m.x, m.z, 0, [-13, -2.6, 13, 2.6], 0.4, "mark"));
    else if (m.kind === "skywalk") skywalk(m);
    else if (m.kind === "boardwalk" || m.kind === "arena") continue;
    else if (m.kind === "pier") { // from the shore straight out: the nearest place where all of it is over water
      let best = null;
      for (let j = -60; j <= 60; j += 1) for (let i = -60; i <= 60; i += 1) for (const turn of [m.turn, 0, 90, 180, 270]) {
        const x = m.x + i, z = m.z + j, a = (turn * Math.PI) / 180, c = Math.cos(a), q = Math.sin(a), wet = (u, v) => ctx.water(x + u * c + v * q, z - u * q + v * c), d = Math.hypot(i, j) + (turn === m.turn ? 0 : 9);
        if ((best && d >= best.d) || wet(0, -1.5) || wet(0, -4) || !wet(0, 2.5)) continue;
        let ok = true; for (let v = 4; v <= 19 && ok; v += 1.5) for (const u of [-4.5, 0, 4.5]) if (!wet(u, v)) ok = false;
        if (ok) best = { d, x, z, turn };
      }
      if (best) Object.assign(m, { x: best.x, z: best.z, turn: best.turn }); else ctx.log(`${t.id}: no shore for the pier`);
      seat(m, shape(m));
    } else if (STAY.includes(m.kind)) seat(m, shape(m));
  }
  function skywalk(m) { // over the streets, on posts at their kerbs, with stairs down at one end
    const [first, ...path] = m.o.way.map(t.f), P = [first, ...path], decks = [], posts = [];
    m.x = first[0]; m.z = first[1]; m.turn = 0;
    const last = P.at(-1), prev = P.at(-2), L = Math.hypot(last[0] - prev[0], last[1] - prev[1]), u = [(last[0] - prev[0]) / L, (last[1] - prev[1]) / L];
    for (let k = 0; k + 1 < P.length; k++) decks.push([P[k][0] - m.x, P[k][1] - m.z, P[k + 1][0] - m.x, P[k + 1][1] - m.z]);
    const foot = strip([last[0] - u[0] * 1.5, last[1] - u[1] * 1.5], [last[0] + u[0] * 9.5, last[1] + u[1] * 9.8], 2.7, "mark"); solid.push(foot, ...P.slice(1).map((b, k) => strip(P[k], b, 1.8, "deck", 1.7)));
    for (let k = 0; k + 1 < P.length; k++) { const [a, b] = [P[k], P[k + 1]], D = Math.hypot(b[0] - a[0], b[1] - a[1]), v = [(b[0] - a[0]) / D, (b[1] - a[1]) / D], n = Math.max(1, Math.round(D / 9));
      for (let q = 0; q <= n; q++) { const s = (q / n) * D; for (let off = 0; off < 5; off += 0.5) { const pair = [1, -1].map((h) => [a[0] + v[0] * (s + off) - v[1] * h * 2.55, a[1] + v[1] * (s + off) + v[0] * h * 2.55]); if (s + off < D && pair.every(([x, z]) => free(box(x, z, 0, 0.7, 0.7), 0.05))) { posts.push([pair[0][0] - m.x, pair[0][1] - m.z, pair[1][0] - m.x, pair[1][1] - m.z]); for (const [x, z] of pair) solid.push(box(x, z, 0, 0.8, 0.8, "post")); break; } } } }
    m.o = { decks, posts, stair: [last[0] - m.x, last[1] - m.z, Math.atan2(u[0], u[1])] };
  }
  const site = (m, lean = 14) => { // face to the street, as near as can be to where the picture has it
    const e = shape(m), w = e[2] - e[0], want = (m.turn * Math.PI) / 180; let best = null;
    for (const l of fronts()) for (let s = w / 2 - 3; s < l.L - w / 2 + 3; s += 1) {
      const yaw = Math.atan2(-l.n[0], -l.n[1]), out = l.w + 1.5 + e[3], mid = (e[0] + e[2]) / 2, c = Math.cos(yaw), q = Math.sin(yaw);
      const x = l.a[0] + l.u[0] * s + l.n[0] * out - mid * c, z = l.a[1] + l.u[1] * s + l.n[1] * out + mid * q, d = Math.hypot(x - m.x, z - m.z) + lean * (1 - Math.cos(yaw - want));
      if (best && d >= best.d) continue;
      const b = around(x, z, yaw, e, 0.6);
      if (free(b, 0, l.street) && !ways.some((o) => o.street === l.street && meets(around(x, z, yaw, e, 0), o, 0.4)) && dry(b)) best = { d, x, z, yaw };
    }
    if (!best) return false;
    Object.assign(m, { x: best.x, z: best.z, turn: (best.yaw * 180) / Math.PI }); seat(m, e);
    return true;
  };
  const sizeOf = (m) => { const e = shape(m); return (e[2] - e[0]) * (e[3] - e[1]); };
  const rest = t.marks.filter((m) => !CENTRE.includes(m.kind) && !GATES.includes(m.kind) && !STAY.includes(m.kind)).map((m) => [sizeOf(m), m]).sort((a, b) => b[0] - a[0]);
  for (const [, m] of rest) if (!site(m)) ctx.log(`${t.id}: no room on any street for the ${m.kind}`);
  for (const kind of ["inn", "store"]) { const [x, z] = t.squares[0] ?? t.centre, m = { kind, x, z, turn: 0, r: 5.5, o: {} }; if (site(m, 11)) t.marks.push(m); else ctx.log(`${t.id}: no room for the ${kind}`); }

  // ---- lanes, until no house lot is out of reach of a street
  const [x0, z0, x1, z1] = t.box, gx = Math.floor(x0) - 4, gz = Math.floor(z0) - 4, nx = Math.ceil(x1 - x0) + 9, nz = Math.ceil(z1 - z0) + 9, lw = city ? 1.7 : 1.4, reach = lw + FACE + deep + 0.8;
  const open = new Uint8Array(nx * nz), way = new Uint8Array(nx * nz), far = new Uint8Array(nx * nz);
  const survey = () => { for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const p = disc(gx + i, gz + j, 0.1), k = j * nx + i;
    way[k] = ways.some((o) => meets(p, o, 0.4)) ? 1 : 0;
    open[k] = ground(p.x, p.z) && !solid.some((o) => meets(p, o, 0.6)) ? 1 : 0;
    far[k] = open[k] && !ways.some((o) => meets(p, o, FACE + deep + BACK)) ? 1 : 0;
  } };
  for (let round = 0; round < 14; round++) {
    survey();
    const lines = t.streets.flatMap(legs).flatMap((l) => (Math.abs(l.u[0]) < 0.01 ? [{ dir: 1, c: l.a[0], lo: Math.min(l.a[1], l.b[1]), hi: Math.max(l.a[1], l.b[1]) }] : Math.abs(l.u[1]) < 0.01 ? [{ dir: 0, c: l.a[1], lo: Math.min(l.a[0], l.b[0]), hi: Math.max(l.a[0], l.b[0]) }] : []));
    let best = null;
    for (const dir of [0, 1]) { const A = dir ? nz : nx, B = dir ? nx : nz, at = (a, b) => (dir ? a * nx + b : b * nx + a); // along a, at b
      for (let b = 3; b < B - 3; b++) for (let a = 0; a < A; a++) {
        if (!open[at(a, b)] || way[at(a, b)]) continue;
        let e = a, bad = 0; const side = Math.ceil(lw + 0.6);
        while (e < A && !way[at(e, b)] && open[at(e, b)] && open[at(e, Math.max(0, b - side))] && open[at(e, Math.min(B - 1, b + side))]) e++;
        const touch0 = a > 0 && way[at(a - 1, b)], touch1 = e < A && way[at(e, b)], L = e - a;
        const c = (dir ? gx : gz) + b, beside = lines.some((o) => o.dir === dir && Math.abs(o.c - c) > 0.55 && Math.abs(o.c - c) < 9 && o.lo < (dir ? gz : gx) + e + 14 && o.hi > (dir ? gz : gx) + a - 14);
        if (L >= 16 && (touch0 || touch1) && !beside) {
          let gain = 0, near = 0;
          for (let q = a; q < e; q++) for (let r = -Math.ceil(reach); r <= reach; r++) if (b + r >= 0 && b + r < B && far[at(q, b + r)]) gain++;
          for (let q = a + 13; q < e - (touch1 ? 13 : 0); q++) for (const r of [-side, side]) if (!far[at(q, b + r)]) near++;
          const score = gain / L - (near / L) * 9 + (touch0 && touch1 ? 2 : 0) + lines.some((o) => o.dir === dir && Math.abs(o.c - c) <= 0.55) * 2;
          if (gain / L > 7.5 && (!best || score * Math.sqrt(L) > best.score)) best = { score: score * Math.sqrt(L), dir, a, e, b, touch0, touch1 };
        }
        a = Math.max(a, e);
      } }
    if (!best) break;
    const { dir, a, e, b } = best, on = lines.find((o) => o.dir === dir && Math.abs(o.c - ((dir ? gx : gz) + b)) <= 0.55)?.c ?? (dir ? gx : gz) + b, p = (q) => (dir ? [on, gz + q] : [gx + q, on]), s = { w: lw, pts: [p(a - (best.touch0 ? 2 : 0)), p(e - 1 + (best.touch1 ? 2.6 : 0))], lane: true };
    t.streets.push(s); pave(s);
  }

  // ---- houses, in rows
  const middle = (x, z) => clamp(1 - Math.hypot(x - t.centre[0], z - t.centre[1]) / t.radius);
  const choose = (z) => {
    if (st.domes && rng.next() < st.domes) return 3;
    if (st.tall > 1 && rng.next() < 0.13) return 2;
    let q = rng.next(), last = "gable";
    if (st.north) { const f = (z - t.box[1]) / (t.box[3] - t.box[1]); if (f < st.north && rng.next() < 0.8) return 6; if (rng.next() < 0.7) return 5; }
    for (const [k, w] of Object.entries(st.mix)) { last = k; if ((q -= w) < 0) break; }
    return KINDS[last];
  };
  const LEAN = [0.6, 0.6, 0.6, 0.35, 0.4, 0.4, 0.85, 0.9, 0.3]; // how far each kind's roof reaches past its walls
  const raise = (x, z, yaw, w, d, kind, storeys) => {
    const h = [r2(x), r2(z), 0, r2(yaw * 100) / 100, r2(w), r2(d), storeys, kind, rng.int(0, st.roofs.length - 1), rng.int(0, st.walls.length - 1), rng.int(0, 9999)];
    const s = houseAt([0, 0, 0, 0, ...h.slice(4)], st), e = extent(s.tris), b = around(x, z, yaw, e, 0, "house");
    if (!free(b, 0.28) || !dry(b)) return null;
    solid.push(b);
    houses.push(h);
    const c = Math.cos(yaw), q = Math.sin(yaw), P = (a, v) => [x + a * c + v * q, z - a * q + v * c];
    if (s.doors[0]) { const at = P(s.doors[0][0], e[3] + 0.6); doors.push(disc(...at, 0.7, "door")); }
    return { x, z, yaw, w, d, e, kind, P, door: s.doors[0]?.[0] ?? 0, box: b };
  };
  const built = [], storeysAt = (x, z, kind) => { const n = Math.max(1, Math.min(st.tall, Math.round(1 + (st.tall - 1) * (middle(x, z) * 0.85 + rng.next() * 0.6) - 0.2))); return kind === 5 ? Math.max(2, n) : kind === 6 ? 1 : n; };
  const line = fronts().sort((a, b) => b.w - a.w);
  for (const l of line) {
    const yaw = Math.atan2(-l.n[0], -l.n[1]), D = deep + rng.range(-0.3, 0.4), out = (v) => l.w + v, P = (s, v) => [l.a[0] + l.u[0] * s + l.n[0] * out(v), l.a[1] + l.u[1] * s + l.n[1] * out(v)];
    let run = -1;
    const runs = [], step = 0.4;
    for (let s = 0; s <= l.L + step; s += step) {
      const [x, z] = P(s, (0.5 + FACE + D + 0.9) / 2), b = box(x, z, yaw, step, FACE + D + 0.4), ok = s <= l.L && free(b, 0.05, l.street) && !ways.some((o) => o.street === l.street && meets(b, o, -0.1)) && dry(b);
      if (ok && run < 0) run = s; if (!ok && run >= 0) { runs.push([run - step / 2 + 0.15, s - step / 2 - 0.15]); run = -1; }
    }
    for (const [a, b] of runs) {
      const [ax, az] = P((a + b) / 2, 5), lots = [], L = b - a; let used = 0, since = 0;
      for (;;) {
        const kind = choose(az), w = kind === 6 ? rng.range(5.6, 7) : city ? rng.range(5.2, 7.6) : rng.range(5.8, 7.4);
        const alley = city && since >= 4 && rng.next() < 0.4, gap = !lots.length ? 0 : city ? (alley ? 2.4 : 0.32) : lerp(4.6, 1.7, st.dense) * rng.range(0.85, 1.15), need = gap + w + LEAN[kind] * 2;
        if (used + need > L) { if (!lots.length && L > 5) { const k = city ? (st.mix.row ? 8 : 5) : kind, fit = L - LEAN[k] * 2 - 0.1; if (fit > 4.6) lots.push({ kind: k, w: Math.min(fit, 7), gap: 0 }), (used = lots[0].w + LEAN[k] * 2); } break; }
        lots.push({ kind, w, gap, alley }); used += need; since = alley ? 0 : since + 1;
      }
      if (!lots.length) continue;
      let spare = L - used;
      if (city) for (const q of lots) { const more = Math.min(spare / lots.length, (q.kind === 6 ? 7 : 8.4) - q.w); if (more > 0) q.w += more; } // stretch the fronts to close the row
      spare = L - lots.reduce((n, q) => n + q.gap + q.w + LEAN[q.kind] * 2, 0);
      const each = spare / (lots.length + 1), row = [];
      let s = a + (city ? 0 : each) + (lots.length === 1 && city ? spare / 2 : 0);
      for (const q of lots) {
        s += q.gap + LEAN[q.kind] + (city ? 0 : q === lots[0] ? 0 : each); const at = s + q.w / 2; s += q.w + LEAN[q.kind];
        if (!city && lots.length > 2 && rng.next() < (1 - st.dense) * 0.16) continue; // a garden with no house to it
        const d = q.kind === 3 ? Math.min(D, q.w) : D, [x, z] = P(at, FACE + d / 2), h = raise(x, z, yaw, q.w, d, q.kind, storeysAt(x, z, q.kind));
        if (h) { h.s = at; row.push(h); built.push(h); }
      }
      if (!city) { // a paling joins house to house, with a flagged path to each door
        for (let k = 0; k + 1 < row.length; k++) { const p = row[k], q = row[k + 1], s0 = p.s + Math.max(p.e[2], -p.e[0]) + 0.25, s1 = q.s - Math.max(q.e[2], -q.e[0]) - 0.25, len = s1 - s0; if (len < 0.8 || len > 14 || p.kind === 3 || q.kind === 3) continue; const [x, z] = P((s0 + s1) / 2, FACE + 0.9), f = box(x, z, yaw, len, 0.24, "fence"); if (!solid.some((o) => o.tag !== "house" && meets(f, o)) && !ways.some((o) => meets(f, o))) { props.push(["fence", r2(x), r2(z), r2(yaw), Math.round(len * 100)]); solid.push(f); } }
        for (const h of row) { const [x, z] = h.P(h.door, h.d / 2 + FACE / 2 + 0.2); props.push(["path", r2(x), r2(z), r2(yaw), Math.round((FACE - 0.4) * 100)]); }
      }
    }
  }

  // ---- lamps at the kerb, turn about, never before a door
  const post = (x, z, yaw) => { const b = disc(x, z, 0.3, "lamp"); if (!free(b, 0.12) || doors.some((o) => meets(b, o)) || !ctx.dry(x, z)) return false; solid.push(b); lamps.push([r2(x), r2(z), r2(yaw)]); return true; };
  for (const s of t.streets) { let q = 0; const gap = city ? 17 : 24; for (const l of legs(s)) for (let n = 7; n < l.L - 3; n += gap, q++) { const side = q % 2 ? 1 : -1; for (const off of [0, 1.2, -1.2, 2.4, -2.4, 3.6, -3.6, 5, -5]) { const v = clamp(n + off, 1, l.L - 1), nx = -l.u[1] * side, nz = l.u[0] * side; if (post(l.a[0] + l.u[0] * v + nx * (l.w + KERB), l.a[1] + l.u[1] * v + nz * (l.w + KERB), Math.atan2(-nx, -nz))) break; } } }
  for (const [x, z, r] of t.squares) for (let q = 0; q < 8; q++) { const a = (q + 0.5) * (Math.PI / 4), px = x + Math.cos(a) * (r + 0.75), pz = z + Math.sin(a) * (r + 0.75); if (!ways.some((o) => meets(disc(px, pz, 0.3), o, 0.2))) post(px, pz, Math.atan2(x - px, z - pz)); }

  // ---- market stalls and benches round the squares, clear of the streets that cross them
  const put = (kind, x, z, yaw, seed, test) => { const b = around(x, z, yaw, extent(propAt(kind, 0, 0, 0, 0, seed).tris), 0.3, "prop"); if (!test(b)) return false; solid.push(b); props.push([kind, r2(x), r2(z), r2(yaw), seed]); return true; };
  for (const [x, z, r] of t.squares) {
    if (r < 5) continue;
    const want = r > 8 ? 8 : city ? 5 : 4, ring = r - 1.3; let got = 0;
    for (let q = 0; q < 48 && got < want; q++) { const a = Math.PI / 4 + (q % 4) * (Math.PI / 2) + (Math.ceil(Math.floor(q / 4) / 2) * (Math.floor(q / 4) % 2 ? 1 : -1)) * 0.1, px = x + Math.cos(a) * ring, pz = z + Math.sin(a) * ring; if (put(got % 3 === 2 ? "bench" : "stall", px, pz, Math.atan2(x - px, z - pz), rng.int(0, 99), (b) => !solid.some((o) => o.tag !== "square" && meets(b, o, 0.35)) && !ways.some((o) => meets(b, o, r > 6 ? 0 : -0.35)))) got++; }
  }

  // ---- yards: a shed at the back, stores against the wall, trees where a crown has room
  const clear = (b) => free(b, 0.05) && dry(b) && !doors.some((o) => meets(b, o));
  for (const h of built) {
    if (!city && rng.next() < 0.4) { const w = rng.range(3, 3.8), d = rng.range(2.8, 3.4), side = rng.next() < 0.5 ? 1 : -1, [x, z] = h.P(side * (h.w / 2 - w / 2), h.e[1] - 1.2 - d / 2 - 0.6); if (dry(around(x, z, h.yaw, [-w / 2, -d / 2, w / 2, d / 2], 1.4)) && free(around(x, z, h.yaw, [-w / 2, -d / 2, w / 2, d / 2], 1.3))) raise(x, z, h.yaw, w, d, 4, 1); }
    if (rng.next() < (city ? 0.3 : 0.55)) { const kind = rng.pick(["barrel", "crate", "woodpile", "barrel"]), seed = rng.int(0, 99), [x, z] = h.P(rng.range(-0.3, 0.3) * h.w, h.e[1] - 1); put(kind, x, z, h.yaw + Math.PI, seed, clear); }
    if (!city && rng.next() < 0.14) { const [x, z] = h.P((h.e[2] + 1.6) * (rng.next() < 0.5 ? 1 : -1), 0.4); put("cart", x, z, h.yaw + Math.PI, rng.int(0, 99), clear); }
    if (!city) for (const s of [1, -1]) if (rng.next() < 0.6) { const [x, z] = h.P(s * h.w * 0.32, h.d / 2 + 1.15), b = disc(x, z, 0.5, "bloom"); if (Math.abs(s * h.w * 0.32 - h.door) > 1.3 && free(b, 0, h.box)) { solid.push(b); props.push([st.snow ? "scrubRose" : rng.pick(BLOOMS), r2(x), r2(z), 0, rng.int(0, 99)]); } }
  }
  const greens = st.snow ? ["snowPine"] : st.palms ? ["palm", "palm", "bush"] : t.id === "floaroma" ? ["blossom", "bush", "blossom"] : ["oak", "birch", "gold", "bush", "autumn"], area = (x1 - x0) * (z1 - z0);
  for (let q = 0; q < area * 0.3; q++) {
    const x = rng.range(x0 - 2, x1 + 2), z = rng.range(z0 - 2, z1 + 2), kind = rng.pick(greens), s = rng.range(0.75, 1.05), b = disc(x, z, CANOPY[kind] * s * 1.35 + 0.1, "tree");
    if (!ground(x, z) || (rng.next() < 0.5 && !city) || !clear(b)) continue;
    solid.push(b); trees.push([kind, r2(x), r2(z), r2(s)]);
  }
  for (let q = 0; q < area * 0.05; q++) { const x = rng.range(x0, x1), z = rng.range(z0, z1), b = disc(x, z, 0.45, "bloom"); if (ground(x, z) && clear(b)) { solid.push(b); props.push([st.snow ? "scrubRose" : rng.pick(BLOOMS), r2(x), r2(z), 0, rng.int(0, 99)]); } }
  return { houses, lamps, props, trees };
}
