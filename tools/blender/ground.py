"""Render the ground textures: one seamless 2 x 2 world-unit patch per ground type, 512 px each.

Every patch is a small modelled scene seen from straight above: thousands of grass blades, clover and
little flowers on soil; pebbles and clods; rippled sand; cobbles; leaf litter; snow drifts; ice; ash and
cinders; crop rows. Anything near an edge is copied across the wrap, so the patch tiles without seams.
The sun stands high, so the texture carries small-scale shading and contact shadows, while the game's
own sun does the big lighting.

Layout: 4 x 4 cells in tile-type order (src/world/heightmap.js T): the game reads cell t for type t.
Output: public/models/ground.jpg
"""

import math
import os
import random
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from common import *  # noqa

S = 2.0  # world units per patch
CELL = 512
ORDER = ["grass", "grassDry", "soil", "sand", "rock", "rockLight", "pave", "road",
         "forest", "riverbed", "snow", "tundra", "ice", "ash", "dune", "field"]


class Patch:
    def __init__(self, seed):
        self.rng = random.Random(seed)
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new("Col")

    def face(self, pts, cols):
        vs = [self.bm.verts.new(p) for p in pts]
        f = self.bm.faces.new(vs)
        for lp, c in zip(f.loops, cols):
            lp[self.col] = (*c, 1)
        return f

    def wrapped(self, x, y, r, fn):
        """Call fn(x, y) at (x, y) and at its copies across the edges it comes within r of."""
        for dx in (-S, 0, S):
            for dy in (-S, 0, S):
                xx, yy = x + dx, y + dy
                if -r <= xx <= S + r and -r <= yy <= S + r:
                    fn(xx, yy)

    # ---- pieces --------------------------------------------------------------------------------

    def ground(self, fn, n=96):
        """The base: a grid whose height and colour come from fn(x, y) -> (z, colour). Periodic fns tile."""
        step = S / n
        grid = [[fn(i * step, j * step) for i in range(n + 1)] for j in range(n + 1)]
        for j in range(n):
            for i in range(n):
                q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                self.face([(a * step, b * step, grid[b][a][0]) for a, b in q], [grid[b][a][1] for a, b in q])

    def blade(self, x, y, h, w, lean_dir, lean, base_col, tip_col):
        """A grass blade: a tapered, bending strip in two segments."""
        dx, dy = math.cos(lean_dir), math.sin(lean_dir)
        px, py = -dy * w, dx * w
        p0 = (x, y, 0)
        p1 = (x + dx * lean * 0.35 * h, y + dy * lean * 0.35 * h, h * 0.55)
        p2 = (x + dx * lean * h, y + dy * lean * h, h)
        mid = lerp(base_col, tip_col, 0.55)
        self.face([(p0[0] - px, p0[1] - py, 0), (p0[0] + px, p0[1] + py, 0), (p1[0] + px * 0.7, p1[1] + py * 0.7, p1[2]), (p1[0] - px * 0.7, p1[1] - py * 0.7, p1[2])],
                  [base_col, base_col, mid, mid])
        self.face([(p1[0] - px * 0.7, p1[1] - py * 0.7, p1[2]), (p1[0] + px * 0.7, p1[1] + py * 0.7, p1[2]), p2], [mid, mid, tip_col])

    def stone(self, x, y, r, col, squash=0.45, subdiv=1, jag=0.25, sx=1.0, sy=1.0, z0=0.0, seed=0.0):
        tmp = bmesh.new()
        bmesh.ops.create_icosphere(tmp, subdivisions=subdiv, radius=r)
        rng = random.Random(seed)  # its own generator, so the copies across the wrap match
        k = [rng.uniform(1 - jag, 1 + jag) for _ in tmp.verts]
        cols = {}
        for v, kk in zip(tmp.verts, k):
            v.co = Vector((v.co.x * kk * sx + x, v.co.y * kk * sy + y, max(-r * 0.2, v.co.z) * squash * kk + z0))
        shade = rng.uniform(0.8, 1.15)
        for f in tmp.faces:
            pts = [v.co.copy() for v in f.verts]
            cs = [tuple(min(1, c * shade * (0.75 + 0.35 * max(0, (p.z - z0) / max(1e-4, r * squash)))) for c in col) for p in pts]
            self.face(pts, cs)
        tmp.free()

    def cobble(self, x, y, w, h, hgt, col, seed=0.0):
        """A squarish stone with rounded edges: a smoothed, subdivided box."""
        rng = random.Random(seed)
        tmp = bmesh.new()
        bmesh.ops.create_cube(tmp, size=1.0)
        bmesh.ops.subdivide_edges(tmp, edges=tmp.edges, cuts=2, use_grid_fill=True, smooth=1.0)
        a = rng.uniform(-0.12, 0.12)
        ca, sa = math.cos(a), math.sin(a)
        shade = rng.uniform(0.82, 1.12)
        for v in tmp.verts:
            px, py, pz = v.co.x * w, v.co.y * h, max(-0.2, v.co.z) * hgt
            v.co = Vector((x + px * ca - py * sa, y + px * sa + py * ca, pz + hgt * 0.2))
        for f in tmp.faces:
            pts = [v.co.copy() for v in f.verts]
            self.face(pts, [tuple(min(1, c * shade * (0.7 + 0.3 * min(1, p.z / (hgt * 0.7)))) for c in col) for p in pts])
        tmp.free()

    def leaf(self, x, y, L, ang, col, z=0.004):
        w = L * 0.45
        ca, sa = math.cos(ang), math.sin(ang)
        pts = []
        for t, ww in ((0, 0), (0.3, w), (0.7, w * 0.8), (1, 0), (0.7, -w * 0.8), (0.3, -w)):
            pts.append((x + ca * L * t - sa * ww, y + sa * L * t + ca * ww, z + 0.01 * t))
        self.face(pts, [col] * len(pts))

    def disc(self, x, y, r, col, z=0.003, n=7):
        pts = [(x + math.cos(a / n * math.tau) * r, y + math.sin(a / n * math.tau) * r, z) for a in range(n)]
        self.face(pts, [col] * n)

    # ---- render ----------------------------------------------------------------------------------

    def render(self, path, sun_strength=3.0, world=0.9, emit=0.0):
        reset()
        ob = mesh_object("patch", self.bm)
        ob.data.materials.append(vertex_color_material("m", rough=0.85, emission=emit))
        cycles(CELL, CELL, samples=48, transparent=False)
        world_light((0.78, 0.8, 0.86), world)
        ortho_camera(S, (S / 2, S / 2, 5), (0, 0, 0))
        sun((math.radians(24), math.radians(-14), math.radians(20)), strength=sun_strength, angle=0.25)
        render(path)


def pnoise(x, y, seed, octaves=((1, 1, 0.5), (2, 3, 0.3), (5, 4, 0.2))):
    """Periodic noise over the patch (integer frequencies), about -1..1."""
    r = random.Random(seed)
    v = 0.0
    for fx, fy, a in octaves:
        for _ in range(2):
            px, py = r.uniform(0, math.tau), r.uniform(0, math.tau)
            sx, sy = r.choice((-1, 1)), r.choice((-1, 1))
            v += a * 0.5 * math.sin(math.tau * (sx * fx * x + sy * fy * y) / S + px) * math.cos(math.tau * fy * y / S + py * 0.5)
    return v


def C(h):
    return srgb(h)


# ---- the ground types -----------------------------------------------------------------------------

def meadow(seed, cols, soil, blades=5200, flowers=("#f4f0e0", "#f2d04a", "#a088d8"), flower_n=40, clover=True, h=(0.07, 0.15)):
    P = Patch(seed)
    rng = P.rng
    cols = [C(c) for c in cols]
    soil = C(soil)
    P.ground(lambda x, y: (0.0, tuple(c * (0.85 + 0.15 * pnoise(x, y, seed)) for c in soil)), n=24)
    if clover:
        for _ in range(140):
            cx, cy = rng.uniform(0, S), rng.uniform(0, S)
            c = ramp(cols, rng.uniform(0.35, 0.75))
            for k in range(3):
                a = k / 3 * math.tau + rng.random()
                z = 0.02 + rng.random() * 0.02
                P.wrapped(cx + math.cos(a) * 0.012, cy + math.sin(a) * 0.012, 0.05, lambda xx, yy, c=c, z=z: P.disc(xx, yy, 0.013, c, z=z, n=6))
    for _ in range(blades):
        x, y = rng.uniform(0, S), rng.uniform(0, S)
        patch = 0.5 + 0.5 * pnoise(x, y, seed + 7)  # thicker and lighter in drifts
        hh = rng.uniform(*h) * (0.75 + 0.5 * patch)
        t = rng.uniform(0, 0.6) + patch * 0.35
        base, tip = ramp(cols, t * 0.5), ramp(cols, min(1, t + 0.25))
        ld, ln = rng.uniform(0, math.tau), rng.uniform(0.3, 0.9)
        P.wrapped(x, y, 0.25, lambda xx, yy: P.blade(xx, yy, hh, 0.007, ld, ln, base, tip))
    for _ in range(flower_n):
        x, y = rng.uniform(0, S), rng.uniform(0, S)
        c = C(rng.choice(flowers))
        fz = rng.uniform(0.08, 0.14)
        P.wrapped(x, y, 0.05, lambda xx, yy: P.disc(xx, yy, 0.012, c, z=fz, n=5))
    return P


def grit(P, n, cols, rmin, rmax, squash=0.4):
    rng = P.rng
    for _ in range(n):
        x, y = rng.uniform(0, S), rng.uniform(0, S)
        r = rng.uniform(rmin, rmax)
        c = rng.choice(cols)
        sx, sy, sd = rng.uniform(0.8, 1.3), rng.uniform(0.8, 1.2), rng.random()
        P.wrapped(x, y, r * 1.5, lambda xx, yy: P.stone(xx, yy, r, c, squash=squash, sx=sx, sy=sy, seed=sd))


def build_patch(name, seed):
    rng = random.Random(seed)
    if name == "grass":
        return meadow(seed, ["#3a5a1e", "#527a26", "#6e962e", "#8eb03c", "#b4c85a"], "#3e4a1e")
    if name == "grassDry":
        return meadow(seed, ["#6e6426", "#8e8030", "#ae9c3c", "#c8b452", "#dccc78"], "#5e5224", flowers=("#f2e0a0", "#d8a040"), flower_n=15, clover=False)
    if name == "forest":
        P = meadow(seed, ["#24381a", "#30481e", "#406026", "#567a2e", "#6e8e38"], "#2a2418", blades=1600, flower_n=6, clover=True, h=(0.05, 0.1))
        for _ in range(900):
            x, y = P.rng.uniform(0, S), P.rng.uniform(0, S)
            c = C(P.rng.choice(["#6a4a24", "#7e5a2a", "#8a6a30", "#5a3e1e", "#9a7034", "#4a5a24"]))
            L = P.rng.uniform(0.04, 0.07)
            a = P.rng.uniform(0, math.tau)
            lz = 0.002 + P.rng.random() * 0.01
            P.wrapped(x, y, 0.08, lambda xx, yy: P.leaf(xx, yy, L, a, c, z=lz))
        return P
    if name == "tundra":
        P = meadow(seed, ["#4e5a48", "#6a7660", "#8a947c", "#a8b09a", "#ccd2c4"], "#4a4a40", blades=2200, flowers=("#e8eef6",), flower_n=10, clover=False, h=(0.05, 0.1))
        grit(P, 60, [C("#7a7a74"), C("#8e8c84"), C("#686660")], 0.02, 0.06)
        return P
    if name in ("soil", "road", "dune", "sand"):
        P = Patch(seed)
        base = {"soil": "#7c6044", "road": "#9a7652", "dune": "#c07a4e", "sand": "#d8b67e"}[name]
        b = C(base)
        ripple = {"soil": 0.0, "road": 0.0, "dune": 1.0, "sand": 0.6}[name]

        def fn(x, y):
            # sand ripples: crests running across, bent by noise (periodic)
            w = pnoise(x, y, seed, ((1, 1, 1.0),))
            r = math.sin(math.tau * (6 * y / S + 0.35 * w)) if ripple else 0
            z = 0.012 * ripple * r + 0.004 * pnoise(x, y, seed + 1)
            k = 0.88 + 0.1 * pnoise(x, y, seed + 2) + 0.06 * ripple * r
            return z, tuple(c * k for c in b)
        P.ground(fn, n=128 if ripple else 48)
        if name == "soil":
            grit(P, 700, [C("#6a5038"), C("#86684a"), C("#94765a"), C("#725840")], 0.008, 0.025)
            grit(P, 40, [C("#8a7a6a"), C("#6e625a")], 0.02, 0.04)
        elif name == "road":
            grit(P, 500, [C("#8c6440"), C("#b08458"), C("#c29866")], 0.006, 0.018)
            grit(P, 120, [C("#9a9080"), C("#b0a696"), C("#807668")], 0.015, 0.035)
        elif name == "sand":
            grit(P, 30, [C("#c8b8a0"), C("#e8dcc8"), C("#a89880")], 0.01, 0.025)
        return P
    if name in ("rock", "rockLight"):
        P = Patch(seed)
        light = name == "rockLight"
        cols = [C(c) for c in (["#6e665e", "#857a6e", "#9a8e80", "#7a7066"] if light else ["#4e443e", "#62564c", "#766a5e", "#5a4e46"])]
        P.ground(lambda x, y: (0.0, tuple(c * 0.55 for c in cols[0])), n=8)
        # slabs of bedrock: flattened stones packed edge to edge, grit in the cracks
        for _ in range(260):
            x, y = P.rng.uniform(0, S), P.rng.uniform(0, S)
            r = P.rng.uniform(0.05, 0.13)
            c = P.rng.choice(cols)
            sx, sy, sd = P.rng.uniform(0.9, 1.4), P.rng.uniform(0.8, 1.2), P.rng.random()
            P.wrapped(x, y, r * 1.4, lambda xx, yy: P.stone(xx, yy, r, c, squash=0.12, subdiv=2, jag=0.12, sx=sx, sy=sy, seed=sd))
        grit(P, 900, cols, 0.005, 0.018)
        return P
    if name == "pave":
        P = Patch(seed)
        P.ground(lambda x, y: (0.0, C("#2e2a22")), n=8)
        cols = [C(c) for c in ("#5e564c", "#70665a", "#827668", "#685e52", "#8a8070")]
        rows = 8
        for j in range(rows):
            y = (j + 0.5) * S / rows
            n = 7
            off = (j % 2) * 0.5
            for i in range(n):
                x = (i + off + 0.5) * S / n + P.rng.uniform(-0.02, 0.02)
                c = P.rng.choice(cols)
                w, h = S / n * 0.74, S / rows * 0.68
                sd = P.rng.random()
                P.wrapped(x, y, 0.2, lambda xx, yy: P.cobble(xx, yy, w, h, 0.05, c, seed=sd))
        # moss between some of the stones
        for _ in range(500):
            x, y = P.rng.uniform(0, S), P.rng.uniform(0, S)
            mc = C(P.rng.choice(["#4a6224", "#5a7228"]))
            P.wrapped(x, y, 0.03, lambda xx, yy: P.disc(xx, yy, 0.012, mc, z=0.004, n=5))
        return P
    if name == "riverbed":
        P = Patch(seed)
        P.ground(lambda x, y: (0.0, C("#3e3c34")), n=8)
        grit(P, 520, [C(c) for c in ("#5e5a50", "#76705e", "#8a8270", "#6a645a", "#9a9282", "#4e4a42")], 0.025, 0.07, squash=0.5)
        return P
    if name == "snow":
        P = Patch(seed)

        def fn(x, y):
            z = 0.07 * pnoise(x, y, seed) + 0.025 * pnoise(x, y, seed + 3, ((3, 4, 0.6), (7, 6, 0.4)))
            return z, lerp(C("#dfe8f4"), C("#f6f8fc"), 0.5 + 0.5 * pnoise(x, y, seed + 9))
        P.ground(fn, n=128)
        grit(P, 18, [C("#e8eef6")], 0.03, 0.07)
        return P
    if name == "ice":
        P = Patch(seed)
        def ice(x, y):
            frost = max(0.0, pnoise(x, y, seed + 5, ((2, 3, 0.6), (5, 4, 0.4))))
            return 0.0, lerp(tuple(c * (0.92 + 0.08 * pnoise(x, y, seed)) for c in C("#a8cce2")), C("#e8f4fa"), min(1, frost * 1.6))
        P.ground(ice, n=64)
        # cracks: thin dark wandering lines; frost spots
        for _ in range(14):
            x, y = P.rng.uniform(0, S), P.rng.uniform(0, S)
            a = P.rng.uniform(0, math.tau)
            for k in range(22):
                a += P.rng.gauss(0, 0.4)
                nx, ny = x + math.cos(a) * 0.03, y + math.sin(a) * 0.03
                P.wrapped(x, y, 0.05, lambda xx, yy, nx=nx - x, ny=ny - y: P.face(
                    [(xx, yy, 0.002), (xx + 0.004, yy + 0.004, 0.002), (xx + nx + 0.004, yy + ny + 0.004, 0.002), (xx + nx, yy + ny, 0.002)], [C("#6a90aa")] * 4))
                x, y = nx % S, ny % S
        return P
    if name == "ash":
        P = Patch(seed)
        P.ground(lambda x, y: (0.004 * pnoise(x, y, seed), tuple(c * (0.85 + 0.15 * pnoise(x, y, seed + 1)) for c in C("#3a3438"))), n=48)
        grit(P, 600, [C(c) for c in ("#2a262a", "#423c40", "#585054", "#1e1a1e")], 0.006, 0.022)
        for _ in range(60):
            x, y = P.rng.uniform(0, S), P.rng.uniform(0, S)
            P.wrapped(x, y, 0.03, lambda xx, yy: P.disc(xx, yy, 0.006, C("#ff7a2a"), z=0.006, n=5))
        return P
    if name == "field":
        P = Patch(seed)
        rows = 4
        P.ground(lambda x, y: (0.02 * math.cos(math.tau * rows * x / S), lerp(C("#6a4e22"), C("#8a6a2e"), 0.5 + 0.5 * math.cos(math.tau * rows * x / S))), n=64)
        cols = [C(c) for c in ("#8c7424", "#b8982e", "#dcbe48", "#f0dc7a")]
        for i in range(rows):
            x0 = (i + 0.0) * S / rows
            for _ in range(500):
                x, y = x0 + P.rng.gauss(0, 0.05), P.rng.uniform(0, S)
                hh = P.rng.uniform(0.12, 0.2)
                t = P.rng.random()
                ld, ln = P.rng.uniform(0, math.tau), P.rng.uniform(0.1, 0.4)
                P.wrapped(x, y, 0.3, lambda xx, yy: P.blade(xx, yy, hh, 0.008, ld, ln, ramp(cols, t * 0.4), ramp(cols, 0.5 + t * 0.5)))
        return P
    raise ValueError(name)


def build(out, tmp, only=None):
    os.makedirs(tmp, exist_ok=True)
    atlas = Image.new("RGB", (CELL * 4, CELL * 4))
    for i, name in enumerate(ORDER):
        path = os.path.join(tmp, f"ground_{name}.png")
        if only and name not in only and os.path.exists(path):
            atlas.paste(Image.open(path).convert("RGB"), ((i % 4) * CELL, (i // 4) * CELL))
            continue
        P = build_patch(name, 500 + i)
        # bright ground (snow, ice, sand) under gentler light, so it keeps its shading instead of clipping
        bright = name in ("snow", "ice")
        P.render(path, sun_strength=1.7 if bright else 3.0, world=0.55 if bright else 0.9)
        atlas.paste(Image.open(path).convert("RGB"), ((i % 4) * CELL, (i // 4) * CELL))
        print("ground", name, flush=True)
    atlas.save(out, quality=90)


if __name__ == "__main__":
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    # python3 ground.py [names...]: re-render only those cells (the rest come from the cache)
    build(os.path.join(root, "public", "models", "ground.jpg"), os.path.join(os.path.dirname(__file__), ".cache"), sys.argv[1:] or None)
