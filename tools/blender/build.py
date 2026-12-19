"""Render the building materials for the castles, forts and bridges: seamless patches modelled in 3D.

  wall   coursed ashlar, 2 x 2 units, neutral stone (the game tints it per house)
  top    flagstones for wall walks and tower tops, 1 x 1 unit, neutral
  roof   overlapping shingles, 1 x 1 unit, neutral (tinted per house)
  wood   vertical planks with grain, butt joints and nails, 1 x 1 unit, in colour
  hedge  clipped hedge leaves, 1 x 1 unit, in colour
  logs   rough bark for palisade logs, 1 x 1 unit, in colour

Walls and roofs are lit from the top of the image (up the wall, up the roof slope), so each course
shades its own underside the way the sun would. Each patch tiles: whatever crosses an edge is copied
across it (see ground.Patch.wrapped).

Also renders the castle gate, 2 x 3 units, as two layers with alpha: the stone arch and jambs (frame)
and the two oak leaves with iron straps (leaves), side by side in gate.png.

Outputs: public/models/build.jpg (3 x 2 cells of 512 px), public/models/gate.png (1024 x 768)
Run: python3 tools/blender/build.py
"""

import math
import os
import random
import sys

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(__file__))
import ground  # noqa: E402
from ground import Patch, C  # noqa: E402
from common import *  # noqa

CELL = 512
ORDER = ["wall", "top", "roof", "wood", "hedge", "logs"]
SIZE = {"wall": 2.0, "top": 1.0, "roof": 1.0, "wood": 1.0, "hedge": 1.0, "logs": 1.0}


def wave(seed, n=3):
    """A smooth random function of local (u, v), the same wherever the piece is placed."""
    r = random.Random(seed)
    terms = [(r.uniform(4, 14), r.uniform(4, 14), r.uniform(0, math.tau), r.uniform(0.3, 1)) for _ in range(n)]
    tot = sum(t[3] for t in terms)
    return lambda u, v: sum(a * math.sin(fx * u + fy * v + p) for fx, fy, p, a in terms) / tot


class Build(Patch):
    def slab(self, x, y, w, h, hgt, col, seed, bevel=0.04, rough=0.006, tilt=0.0, grain=None, n=14, z0=0.0, round_bottom=0.0, chip=0.0):
        """A dressed block seen face on: a heightfield over a w x h rectangle centred on (x, y) whose
        edges roll off over `bevel`, with chisel roughness, an optional tilt (raised at the bottom
        edge, for shingles) and colour from grain(u, v) (local, 0..1) times col."""
        r = random.Random(seed)
        wv, wv2 = wave(seed, 4), wave(seed + 1, 3)
        shade = r.uniform(0.86, 1.12)
        nx, ny = max(4, int(n * w / max(w, h))), max(4, int(n * h / max(w, h)))
        nx, ny = max(nx, 6), max(ny, 6)

        R = round_bottom * w / 2
        # a chipped corner: a bite out of one corner, for worn stone
        chip_c = (r.choice((0, w)), r.choice((0, h)), chip * r.uniform(0.5, 1.0)) if chip and r.random() < 0.6 else None

        def z_at(i, j):
            u, v = i / nx, j / ny
            X, Y = u * w, v * h
            d = min(X, w - X, Y, h - Y)
            if R and Y < R and (X < R or X > w - R):
                d = min(d, R - math.hypot(X - (R if X < R else w - R), Y - R))
            floor = z0
            if chip_c:
                dc = math.hypot(X - chip_c[0], Y - chip_c[1]) - chip_c[2]
                if dc < d:
                    d, floor = dc, z0 + hgt * 0.45
            if d <= 0:
                return floor
            k = min(1.0, d / bevel) if bevel > 0 else 1.0
            k = 1 - (1 - k) ** 2
            zz = hgt * k + rough * wv(u * w * 0.9, v * h * 0.9) * k + tilt * (1 - v) * k
            return max(floor, z0 + zz)

        def c_at(i, j):
            u, v = i / nx, j / ny
            g = grain(u, v) if grain else 1.0
            k = shade * g * (0.93 + 0.07 * wv2(u * 5, v * 5))
            return tuple(min(1.0, c * k) for c in col)

        Z = [[z_at(i, j) for i in range(nx + 1)] for j in range(ny + 1)]
        Cc = [[c_at(i, j) for i in range(nx + 1)] for j in range(ny + 1)]
        x0, y0 = x - w / 2, y - h / 2
        for j in range(ny):
            for i in range(nx):
                q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                self.face([(x0 + a / nx * w, y0 + b / ny * h, Z[b][a]) for a, b in q], [Cc[b][a] for a, b in q])

    def render_lit(self, path, size, from_top=True, sun_strength=3.0, world=0.85, transparent=False, res=(CELL, CELL)):
        reset()
        ob = mesh_object("patch", self.bm)
        ob.data.shade_smooth()
        ob.data.materials.append(vertex_color_material("m", rough=0.8))
        cycles(res[0], res[1], samples=48, transparent=transparent)
        world_light((0.8, 0.8, 0.84), world)
        w = size if res[0] >= res[1] else size * res[0] / res[1]
        h = size * res[1] / res[0] if res[0] >= res[1] else size
        ortho_camera(max(w, h), (w / 2, h / 2, 5), (0, 0, 0))
        # sun from the top of the image and a little to the left (walls and roofs: from above)
        rot = (math.radians(-48), math.radians(-14), 0) if from_top else (math.radians(24), math.radians(-14), math.radians(20))
        sun(rot, strength=sun_strength, angle=0.2)
        render(path)


def mortar(P, col):
    P.ground(lambda x, y: (0.0, tuple(c * (0.9 + 0.1 * ground.pnoise(x, y, 77)) for c in col)), n=16)


def build_cell(name, seed):
    ground.S = SIZE[name]
    S = ground.S
    P = Build(seed)
    rng = P.rng
    if name == "wall":
        # five courses of 0.4; block lengths vary, joints staggered; neutral light stone
        mortar(P, C("#5c5852"))
        greys = [C(c) for c in ("#c8c4bc", "#d4d0c6", "#bcb8b0", "#dcd8ce", "#c2bcb2")]
        rows = 5
        for j in range(rows):
            y = (j + 0.5) * S / rows
            x = rng.uniform(0, 0.3)
            start = x
            while x < start + S - 0.2:
                L = rng.uniform(0.38, 0.8)
                if x + L > start + S - 0.15:
                    L = start + S - x
                sd, c = rng.random(), rng.choice(greys)
                hh = S / rows - 0.03 + rng.uniform(-0.015, 0.005)
                cx = x + L / 2
                P.wrapped(cx % S, y, L, lambda xx, yy, L=L, hh=hh, c=c, sd=sd: P.slab(xx, yy, L - 0.03, hh, 0.05, c, sd, bevel=0.06, rough=0.022, chip=0.09, n=22))
                x += L
        # chips and stains
        for _ in range(120):
            x, y = rng.uniform(0, S), rng.uniform(0, S)
            c = C(rng.choice(["#8a8478", "#a49e92", "#6e6a62"]))
            r = rng.uniform(0.006, 0.014)
            P.wrapped(x, y, 0.03, lambda xx, yy, c=c, r=r: P.disc(xx, yy, r, c, z=0.06, n=5))
        return P
    if name == "top":
        mortar(P, C("#4e4a44"))
        greys = [C(c) for c in ("#c4c0b6", "#d0ccc2", "#b8b4aa", "#cac4b8")]
        rows = 3
        for j in range(rows):
            y = (j + 0.5) * S / rows
            x = rng.uniform(0, 0.2)
            start = x
            while x < start + S - 0.1:
                L = rng.uniform(0.22, 0.45)
                if x + L > start + S - 0.12:
                    L = start + S - x
                sd, c = rng.random(), rng.choice(greys)
                P.wrapped((x + L / 2) % S, y, L, lambda xx, yy, L=L, c=c, sd=sd: P.slab(xx, yy, L - 0.02, S / rows - 0.02, 0.02, c, sd, bevel=0.025, rough=0.006))
                x += L
        return P
    if name == "roof":
        mortar(P, C("#3a3632"))
        greys = [C(c) for c in ("#d0ccc6", "#c4c0ba", "#dad6d0", "#bab6b0")]
        rows, spacing = 4, S / 4
        for j in range(rows):
            y0 = j * spacing  # bottom of the row
            off = (j % 2) * 0.1
            for i in range(5):
                w = 0.2 - 0.014
                x = off + (i + 0.5) * 0.2 + rng.uniform(-0.008, 0.008)
                hgt = spacing * 1.3 + rng.uniform(-0.01, 0.01)
                c, sd = rng.choice(greys), rng.random()
                yc = y0 + hgt / 2
                P.wrapped(x % S, yc % S, 0.4, lambda xx, yy, c=c, sd=sd, hgt=hgt, w=w: P.slab(xx, yy, w, hgt, 0.006, c, sd, bevel=0.02, rough=0.004, tilt=0.04, n=18, z0=0.0, round_bottom=0.9))
        return P
    if name == "wood":
        mortar(P, C("#1e140c"))
        browns = [C(c) for c in ("#7a5232", "#6e4a2c", "#86603a", "#644226")]
        for i in range(4):
            x = (i + 0.5) * 0.25
            y = rng.uniform(0, S)
            segs = rng.choice([1, 2])
            for s in range(segs):
                L = S / segs
                c, sd = rng.choice(browns), rng.random()
                ph = rng.uniform(0, 9)
                grain = lambda u, v, ph=ph: 0.86 + 0.14 * math.sin(u * 40 + 3 * math.sin(v * 5 + ph)) + (0.1 if math.sin(u * 13 + ph) > 0.92 else 0)
                yc = (y + s * L + L / 2) % S
                P.wrapped(x, yc, L, lambda xx, yy, c=c, sd=sd, L=L, grain=grain: P.slab(xx, yy, 0.235, L - 0.012, 0.025, c, sd, bevel=0.012, rough=0.004, grain=grain, n=24))
                # nails near the joints
                for ny in (yc - L / 2 + 0.04, yc + L / 2 - 0.04):
                    P.wrapped(x, ny % S, 0.03, lambda xx, yy: P.disc(xx, yy, 0.009, C("#3a3634"), z=0.032, n=6))
        return P
    if name == "hedge":
        P.ground(lambda x, y: (0.0, C("#122412")), n=8)
        greens = [C(c) for c in ("#2a5a24", "#36702c", "#457e30", "#2e6428", "#5a8e3a", "#244a1e")]
        for _ in range(2600):
            x, y = rng.uniform(0, S), rng.uniform(0, S)
            c = rng.choice(greens)
            L = rng.uniform(0.04, 0.065)
            a = rng.uniform(0, math.tau)
            z = rng.uniform(0.0, 0.08)
            k = 0.7 + 0.3 * z / 0.08
            cc = tuple(v * k for v in c)
            P.wrapped(x, y, 0.08, lambda xx, yy, c=cc, L=L, a=a, z=z: P.leaf(xx, yy, L, a, c, z=z))
        return P
    if name == "logs":
        # bark: long narrow plates in loose columns, split by dark fissures
        mortar(P, C("#30221a"))
        barks = [C(c) for c in ("#5a3e26", "#4e3420", "#664830", "#523a24")]
        cols = 12
        for i in range(cols):
            x = (i + 0.5) * S / cols + rng.uniform(-0.01, 0.01)
            y = rng.uniform(0, S)
            end = y + S
            while y < end - 0.08:
                L = min(rng.uniform(0.15, 0.4), end - y)
                w = S / cols * rng.uniform(0.85, 1.0)
                c, sd = rng.choice(barks), rng.random()
                ph = rng.uniform(0, 9)
                grain = lambda u, v, ph=ph: 0.85 + 0.15 * math.sin(u * 18 + ph)
                P.wrapped(x, (y + L / 2) % S, L, lambda xx, yy, c=c, sd=sd, w=w, L=L, grain=grain: P.slab(xx, yy, w, L - 0.02, 0.025, c, sd, bevel=0.02, rough=0.008, grain=grain, n=10))
                y += L
        return P
    raise ValueError(name)


# ---- the gate -------------------------------------------------------------------------------------

GW, GH = 2.0, 3.0
ARCH_C, ARCH_A, ARCH_B, JAMB = (1.0, 1.875), 0.875, 0.48, 0.125


def inside_opening(x, y):
    """The door opening: between the jambs and under the arch."""
    if x < JAMB or x > GW - JAMB:
        return False
    if y <= ARCH_C[1]:
        return True
    dx, dy = (x - ARCH_C[0]) / ARCH_A, (y - ARCH_C[1]) / ARCH_B
    return dx * dx + dy * dy <= 1


def gate_frame():
    ground.S = 3.0
    P = Build(901)
    rng = P.rng
    greys = [C(c) for c in ("#8a847a", "#9a9488", "#7c766c", "#a29c90")]
    P.ground(lambda x, y: (0.0, C("#2a2620")), n=8)
    # spandrel wall: courses of 0.25 over the whole gate (the arch stones go over them)
    for j in range(12):
        y = (j + 0.5) * 0.25
        x = -rng.uniform(0, 0.3)
        while x < GW:
            L = rng.uniform(0.3, 0.6)
            c, sd = rng.choice(greys), rng.random()
            P.slab(x + L / 2, y, L - 0.03, 0.22, 0.03, tuple(v * 0.8 for v in c), sd, bevel=0.03, rough=0.008)
            x += L
    # jambs: tall blocks either side
    for side in (JAMB / 2 + 0.01, GW - JAMB / 2 - 0.01):
        y = 0
        while y < ARCH_C[1] - 0.05:
            h = min(rng.uniform(0.3, 0.45), ARCH_C[1] - y)
            P.slab(side, y + h / 2, JAMB + 0.06, h - 0.03, 0.06, rng.choice(greys), rng.random(), bevel=0.03, rough=0.01, z0=0.01)
            y += h
    # voussoirs: wedge stones round the elliptical arch, the keystone proud of the rest
    n = 11
    for k in range(n):
        a0, a1 = math.pi * k / n, math.pi * (k + 1) / n
        key = k == n // 2
        depth = 0.3 if key else 0.24
        pts_in = [(ARCH_C[0] + math.cos(a) * ARCH_A, ARCH_C[1] + math.sin(a) * ARCH_B) for a in (a0 + 0.012, a1 - 0.012)]
        pts_out = [(ARCH_C[0] + math.cos(a) * (ARCH_A + depth), ARCH_C[1] + math.sin(a) * (ARCH_B + depth)) for a in (a1 - 0.012, a0 + 0.012)]
        c = tuple(v * (1.08 if key else 1.0) for v in rng.choice(greys))
        z = 0.09 if key else 0.07
        quad = pts_in + pts_out
        # a raised wedge with rolled edges: inner quad on top, outer ring down to the wall
        cx = sum(p[0] for p in quad) / 4
        cy = sum(p[1] for p in quad) / 4
        inner = [(cx + (p[0] - cx) * 0.86, cy + (p[1] - cy) * 0.86, z) for p in quad]
        outer = [(p[0], p[1], 0.035) for p in quad]
        P.face(inner, [c] * 4)
        for i in range(4):
            a, b = i, (i + 1) % 4
            P.face([outer[a], outer[b], inner[b], inner[a]], [tuple(v * 0.75 for v in c)] * 4)
    return P


def gate_leaves():
    ground.S = 3.0
    P = Build(902)
    rng = P.rng
    browns = [C(c) for c in ("#6e4628", "#5e3c22", "#7a5030", "#664026")]
    P.ground(lambda x, y: (0.0, C("#1a100a")), n=8)
    planks = 8
    for i in range(planks):
        x = (i + 0.5) * GW / planks
        c, sd, ph = rng.choice(browns), rng.random(), rng.uniform(0, 9)
        grain = lambda u, v, ph=ph: 0.86 + 0.14 * math.sin(u * 30 + 4 * math.sin(v * 3 + ph))
        P.slab(x, GH / 2, GW / planks - 0.018, GH, 0.03, c, sd, bevel=0.015, rough=0.004, grain=grain, n=30)
    # iron straps across each leaf, studded
    iron = C("#3c3a40")
    for sy in (0.45, 1.25, 2.05):
        for x0, x1 in ((0.06, 0.96), (1.04, 1.94)):
            P.slab((x0 + x1) / 2, sy, x1 - x0, 0.12, 0.05, iron, rng.random(), bevel=0.02, rough=0.003, z0=0.0)
            x = x0 + 0.08
            while x < x1 - 0.04:
                P.stone(x, sy, 0.018, C("#8a8890"), squash=0.8, subdiv=1, jag=0.05, z0=0.06, seed=rng.random())
                x += 0.16
    # the seam between the leaves and two ring handles
    P.face([(0.99, 0, 0.04), (1.01, 0, 0.04), (1.01, GH, 0.04), (0.99, GH, 0.04)], [C("#0e0806")] * 4)
    for hx in (0.86, 1.14):
        for k in range(12):
            a0, a1 = k / 12 * math.tau, (k + 1) / 12 * math.tau
            p = lambda a, r: (hx + math.cos(a) * r, 1.15 + math.sin(a) * r, 0.07)
            P.face([p(a0, 0.07), p(a1, 0.07), p(a1, 0.09), p(a0, 0.09)], [C("#c8a050")] * 4)
    return P


def opening_mask(w, h, ss=4):
    m = Image.new("L", (w * ss, h * ss), 0)
    px = m.load()
    for j in range(h * ss):
        y = GH * (1 - (j + 0.5) / (h * ss))
        for i in range(w * ss):
            if inside_opening(GW * (i + 0.5) / (w * ss), y):
                px[i, j] = 255
    return m.resize((w, h), Image.LANCZOS)


def build_gate(out, tmp):
    W, H = 512, 768
    fpath, lpath = os.path.join(tmp, "gate_frame.png"), os.path.join(tmp, "gate_leaves.png")
    gate_frame().render_lit(fpath, GH, from_top=True, sun_strength=2.6, res=(W, H))
    gate_leaves().render_lit(lpath, GH, from_top=True, sun_strength=2.6, res=(W, H))
    mask = opening_mask(W, H)
    frame = Image.open(fpath).convert("RGB")
    leaves = Image.open(lpath).convert("RGB")
    inv = mask.point(lambda v: 255 - v)
    sheet = Image.new("RGBA", (W * 2, H))
    sheet.paste(Image.merge("RGBA", (*frame.split(), inv)), (0, 0))
    sheet.paste(Image.merge("RGBA", (*leaves.split(), mask)), (W, 0))
    sheet.save(out)
    print("gate", flush=True)


def build(out, tmp, only=None):
    os.makedirs(tmp, exist_ok=True)
    atlas = Image.new("RGB", (CELL * 3, CELL * 2))
    for i, name in enumerate(ORDER):
        path = os.path.join(tmp, f"build_{name}.png")
        if not only or name in only:
            P = build_cell(name, 700 + i)
            P.render_lit(path, SIZE[name], from_top=name not in ("hedge", "top"), sun_strength=1.9, world=0.6)
            print("build", name, flush=True)
        if os.path.exists(path):
            atlas.paste(Image.open(path).convert("RGB"), ((i % 3) * CELL, (i // 3) * CELL))
    atlas.save(out, quality=90)


if __name__ == "__main__":
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    tmp = os.path.join(os.path.dirname(__file__), ".cache")
    os.makedirs(tmp, exist_ok=True)
    args = sys.argv[1:]
    only = [a for a in args if not a.startswith("-")]
    if not args or "--gate" in args:
        build_gate(os.path.join(root, "public", "models", "gate.png"), tmp)
    if not args or only:
        build(os.path.join(root, "public", "models", "build.jpg"), tmp, only or None)
