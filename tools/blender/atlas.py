"""Render the foliage atlas: leaf clusters, needle sprays, grass and bark, one 512 px cell each, 4 x 4.

Each cell is a little scene modelled from hundreds of individual leaves, needles or blades and rendered
with Cycles from above (leaves, needles) or from the side (grass), so the texture carries real overlap
and self-shadowing. The cells are then packed into one PNG with the colour bled out past the leaf edges,
so mipmaps don't pick up dark fringes.

Layout (row-major from the top-left): see CELLS below. The game and kit.py both read the layout from here.
"""

import math
import os
import random
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from common import *  # noqa

CELL = 512
GRID = 4
CELLS = [
    "oak", "autumn", "gold", "blossom",
    "birch", "pine", "boreal", "snowpine",
    "bush", "grass", "grassDry", "grassFrost",
    "grassAsh", "grassRed", "bark", "solid",
]

LEAF_COLS = {
    "oak": ["#1e3a16", "#2e5220", "#426a28", "#5a8430", "#78a03c"],
    "autumn": ["#7a2410", "#a83a12", "#cc5a18", "#e07a22", "#eea040"],
    "gold": ["#8a5a10", "#b07e14", "#cfa01e", "#e2bc32", "#f0d458"],
    "blossom": ["#a04a6a", "#c46888", "#dc8aa6", "#eaaac0", "#f6cede"],
    "birch": ["#3e5c1a", "#567822", "#6e9228", "#8aac34", "#a8c450"],
    "bush": ["#1c3a18", "#2a5020", "#3c6828", "#548230", "#709c3a"],
}
NEEDLE_COLS = {
    "pine": ["#1e4a2c", "#2a6034", "#3a763c", "#549048", "#7aac5a"],
    "boreal": ["#183e36", "#22503e", "#2e6446", "#427a52", "#62945e"],
    "snowpine": ["#183e36", "#22503e", "#2e6446", "#427a52", "#62945e"],
}
GRASS_COLS = {
    "grass": ["#34481a", "#526a20", "#78862a", "#a09c38", "#c8b850"],
    "grassDry": ["#5e4c1a", "#8a6c20", "#b48e2a", "#d4ac3c", "#ecce6a"],
    "grassFrost": ["#6a5a72", "#8c7c98", "#b0a2bc", "#d4c6d8", "#f6ecf4"],
    "grassAsh": ["#2a1420", "#44202e", "#6a2c3a", "#94404a", "#c85c50"],
    "grassRed": ["#3e5018", "#5e7422", "#88922e", "#b4aa40", "#dcc864"],
}


def leaf(bm, at, angle, length, width, tilt, col, rng, cups=0.22):
    """One leaf: a pointed oval folded along its midrib. Corner colours carry a light-to-dark sweep."""
    n = 6
    rows = []
    for i in range(n + 1):
        t = i / n
        w = width * math.sin(math.pi * min(1, t * 1.08)) ** 0.75 * (1 - 0.15 * t)
        y = length * t
        fold = w * cups
        rows.append([(-w, y, fold), (0, y, 0), (w, y, fold)])
    rot = Matrix.Rotation(angle, 4, "Z") @ Matrix.Rotation(tilt, 4, "X")
    verts = [[bm.verts.new(Vector(at) + (rot @ Vector(p))) for p in r] for r in rows]
    faces = []
    for i in range(n):
        for a, b in ((0, 1), (1, 2)):
            f = bm.faces.new((verts[i][a], verts[i][b], verts[i + 1][b], verts[i + 1][a]))
            faces.append((f, i / n))
    shade = 0.85 + rng.random() * 0.3
    return [(f, tuple(min(1, c * shade * (0.9 + 0.2 * t)) for c in col)) for f, t in faces]


def leaf_cluster(name, rng):
    """A dense, domed clump of small leaves with a lumpy outline (the union of a few round sub-clumps)."""
    cols = [srgb(c) for c in LEAF_COLS[name]]
    bm = bmesh.new()
    painted = []
    small = name in ("birch", "blossom")
    lobes = [(0.0, 0.0, 0.62)] + [(math.cos(a) * 0.42, math.sin(a) * 0.42, rng.uniform(0.34, 0.46))
                                   for a in (rng.uniform(0, math.tau) + k * math.tau / 5 for k in range(5))]
    n = 420 if small else 300
    placed = 0
    while placed < n:
        x, y = rng.uniform(-0.95, 0.95), rng.uniform(-0.95, 0.95)
        inside = max(1 - math.hypot(x - lx, y - ly) / lr for lx, ly, lr in lobes)
        if inside <= 0:
            continue
        placed += 1
        # a dome: leaves in the middle sit higher, so the sun lights the top and the rim falls into shade
        dome = math.sqrt(max(0.0, inside))
        z = 0.35 * dome + rng.random() * 0.06
        L = (0.15 if small else 0.2) * rng.uniform(0.8, 1.2)
        ang = math.atan2(y, x) - math.pi / 2 + rng.gauss(0, 0.9)
        tilt = (1 - dome) * 0.9 + rng.uniform(-0.35, 0.35)
        t = min(1, 0.15 + dome * 0.55 + rng.uniform(-0.22, 0.22))
        if name == "blossom" and rng.random() < 0.18:
            col = srgb("#4e7a2c")  # a few green leaves among the petals
        else:
            col = ramp(cols, t)
        painted += leaf(bm, (x, y, z), ang, L, L * (0.55 if name != "birch" else 0.65), tilt, col, rng, cups=0.12)
    return bm, painted


def needle(bm, base, direction, length, width, col_base, col_tip):
    """One needle: a long thin diamond, darker at the base."""
    d = Vector(direction).normalized()
    side = Vector((-d.y, d.x, 0)) * width
    b = Vector(base)
    v = [bm.verts.new(b), bm.verts.new(b + d * length * 0.3 + side + Vector((0, 0, 0.01))),
         bm.verts.new(b + d * length), bm.verts.new(b + d * length * 0.3 - side + Vector((0, 0, 0.01)))]
    f = bm.faces.new(v)
    return [(f, [col_base, col_base, col_tip, col_base])]


def needle_spray(name, rng):
    """A conifer branch tip seen from above: a stem along +y, side twigs, a coat of needles."""
    cols = [srgb(c) for c in NEEDLE_COLS[name]]
    bm = bmesh.new()
    painted = []
    snow = name == "snowpine"
    stem = [(0, -0.95 + i * 0.05, 0.05) for i in range(39)]

    def coat(points, dirn, scale, depth):
        for (x, y, z) in points:
            for s in (-1, 1):
                a = math.atan2(dirn[1], dirn[0]) + s * rng.uniform(0.6, 1.05)
                L = rng.uniform(0.1, 0.15) * scale
                t = rng.random()
                painted.extend(needle(bm, (x, y, z + rng.random() * 0.02), (math.cos(a), math.sin(a), rng.uniform(-0.1, 0.25)), L, 0.016,
                                      ramp(cols, 0.1 + depth * 0.3 + t * 0.2), ramp(cols, 0.5 + depth * 0.3 + t * 0.2)))

    coat(stem[::1], (0, 1), 1.1, 0.4)
    snow_pts = []
    y = -0.85
    side = 1
    while y < 0.8:
        f = (y + 0.95) / 1.9
        L = 0.62 * (1 - f) ** 0.7 + 0.08
        a = math.radians(rng.uniform(45, 62))
        dx, dy = math.sin(a) * side, math.cos(a)
        pts = [(dx * L * t, y + dy * L * t, 0.05 + 0.04 * t) for t in np.linspace(0, 1, max(4, int(L / 0.02)))]
        coat(pts, (dx, dy), 1.0 - f * 0.3, 0.2 + 0.6 * rng.random())
        snow_pts += pts[1::2]
        y += rng.uniform(0.045, 0.065)
        side = -side
    if snow:
        # snow lies in soft lumps over the twigs
        for (x, y, z) in snow_pts + stem[::2]:
            if rng.random() < 0.62:
                r = rng.uniform(0.026, 0.046)
                m = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r)
                for v in m["verts"]:
                    v.co = Vector((v.co.x * 1.4 + x + rng.uniform(-0.02, 0.02), v.co.y * 1.4 + y, v.co.z * 0.35 + z + 0.09))
                fs = {f for v in m["verts"] for f in v.link_faces}
                painted += [(f, srgb("#f2ecf6")) for f in fs]
    return bm, painted


def grass_tuft(name, rng):
    """Blades seen from the side, rooted along the bottom of the cell."""
    cols = [srgb(c) for c in GRASS_COLS[name]]
    bm = bmesh.new()
    painted = []
    for k in range(70):
        x0 = rng.gauss(0, 0.32)
        h = rng.uniform(0.9, 1.75) * (1 - min(0.5, abs(x0)))
        lean = rng.gauss(0, 0.35) + x0 * 0.6
        w = rng.uniform(0.025, 0.045)
        seg = 6
        pts = []
        for i in range(seg + 1):
            t = i / seg
            pts.append((x0 + lean * t * t, rng.uniform(-0.3, 0.3) if i == 0 else None, -0.98 + h * t - abs(lean) * t * t * 0.3, w * (1 - t) ** 0.8 + 0.002))
        depth = pts[0][1]
        vl, vr = [], []
        for (x, _, z, ww) in pts:
            vl.append(bm.verts.new((x - ww, depth, z)))
            vr.append(bm.verts.new((x + ww, depth, z)))
        tone = rng.random()
        for i in range(seg):
            f = bm.faces.new((vl[i], vr[i], vr[i + 1], vl[i + 1]))
            t = i / seg
            painted.append((f, ramp(cols, 0.05 + t * 0.7 + tone * 0.25)))
    return bm, painted


def paint_and_render(name, bm, painted, out, view="top"):
    reset()
    lay = bm.loops.layers.float_color.new("Col")
    for f, c in painted:
        cs = c if isinstance(c, list) else [c] * len(f.loops)
        for lp, cc in zip(f.loops, cs):
            lp[lay] = (*cc, 1)
    me_ob = mesh_object(name, bm)
    me = me_ob.data
    me_ob.data.materials.append(vertex_color_material("m", rough=0.65))
    for p in me.polygons:
        p.use_smooth = False
    cycles(CELL, CELL, samples=40)
    world_light((0.75, 0.78, 0.85), 0.9)
    if view == "top":
        ortho_camera(2.08, (0, 0, 5), (0, 0, 0))
        sun((math.radians(28), math.radians(-18), 0), strength=3.2, angle=0.35)
    else:
        ortho_camera(2.08, (0, -5, 0.04), (math.radians(90), 0, 0))
        sun((math.radians(60), math.radians(-25), 0), strength=3.2, angle=0.35)
    render(out)


def bark_cell(rng):
    """Bark: fibrous vertical ridges, made directly from noise."""
    h = w = CELL
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    v = np.zeros((h, w), np.float32)
    for k in range(5):
        f = 2 ** k
        ph = rng.random() * 10
        v += np.sin(x / w * math.tau * (3 * f) + np.sin(y / h * math.tau * (1 + k) + ph) * (2.5 / f) + ph) / f
    v = (v - v.min()) / (v.max() - v.min())
    ridges = np.abs(np.sin(x / w * math.tau * 9 + np.sin(y / h * math.tau * 2) * 1.5)) ** 0.6
    t = 0.55 * v + 0.45 * ridges
    lo, hi = np.array([60, 42, 30], np.float32), np.array([150, 116, 88], np.float32)
    rgb = lo[None, None] + (hi - lo)[None, None] * t[..., None]
    a = np.full((h, w, 1), 255, np.float32)
    return Image.fromarray(np.concatenate([rgb, a], -1).astype(np.uint8), "RGBA")


def bleed(img, steps=24):
    """Spread colour into the fully transparent pixels so filtering never pulls in black."""
    a = np.asarray(img).astype(np.float32)
    rgb, al = a[..., :3], a[..., 3]
    known = al > 8
    out = rgb.copy()
    out[~known] = 0
    k = known.astype(np.float32)
    for _ in range(steps):
        acc = np.zeros_like(out)
        cnt = np.zeros(k.shape, np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                acc += np.roll(np.roll(out * k[..., None], dy, 0), dx, 1)
                cnt += np.roll(np.roll(k, dy, 0), dx, 1)
        fill = (~known) & (cnt > 0)
        out[fill] = acc[fill] / cnt[fill][:, None]
        k = np.where(fill, 1.0, k)
        known = known | fill
    mean = rgb[al > 8].mean(0) if (al > 8).any() else np.zeros(3)
    out[~known] = mean
    return Image.fromarray(np.concatenate([out, al[..., None]], -1).clip(0, 255).astype(np.uint8), "RGBA")


def build(out_png, tmp, only=None):
    os.makedirs(tmp, exist_ok=True)
    atlas = Image.new("RGBA", (CELL * GRID, CELL * GRID), (0, 0, 0, 0))
    for i, name in enumerate(CELLS):
        rng = random.Random(1000 + i)
        path = os.path.join(tmp, f"cell_{name}.png")
        if only and name not in only and os.path.exists(path):
            atlas.paste(bleed(Image.open(path).convert("RGBA")), ((i % GRID) * CELL, (i // GRID) * CELL))
            continue
        if name in LEAF_COLS:
            paint_and_render(name, *leaf_cluster(name, rng), path)
        elif name in NEEDLE_COLS:
            paint_and_render(name, *needle_spray(name, rng), path)
        elif name in GRASS_COLS:
            paint_and_render(name, *grass_tuft(name, rng), path, view="side")
        elif name == "bark":
            bark_cell(rng).save(path)
        else:
            Image.new("RGBA", (CELL, CELL), (255, 255, 255, 255)).save(path)
        cell = bleed(Image.open(path).convert("RGBA"))
        atlas.paste(cell, ((i % GRID) * CELL, (i // GRID) * CELL))
        print("cell", name, flush=True)
    atlas.save(out_png, optimize=True)


def uv_rect(name):
    """The cell's (u0, v0, u1, v1) in Blender UV space (v up)."""
    i = CELLS.index(name)
    c, r = i % GRID, i // GRID
    return c / GRID, 1 - (r + 1) / GRID, (c + 1) / GRID, 1 - r / GRID


if __name__ == "__main__":
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    # python3 atlas.py [cells...]: re-render only those cells (the rest come from the cache)
    build(os.path.join(root, "public", "models", "foliage.png"), os.path.join(root, "tools", "blender", ".cache"), sys.argv[1:] or None)
