"""Renders the map of the valley, the picture behind the map screen and the round map: the game's own land,
water, roads and woods as a sculpted relief model with little trees and keeps, lit low from the north-west.

Run:  node tools/blender/export_world.mjs && python3 tools/blender/valley.py     (writes public/models/map.webp)
"""

import json
import os
import re
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, ".cache")
SRC = os.path.join(HERE, "..", "..", "src", "world")
LEVEL = 0.3  # the water's height in the game
LIFT = 1.9  # heights are exaggerated so the relief reads from above


def lin(h):
    return np.array(srgb(h), np.float32)


def smooth(a, n):
    for _ in range(n):
        p = np.pad(a, [(1, 1), (1, 1)] + [(0, 0)] * (a.ndim - 2), "edge")
        a = (p[1:-1, 1:-1] * 4 + p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 8
    return a


def main():
    meta = json.load(open(os.path.join(CACHE, "valley.json")))
    W, H, FW, FH = (meta[k] for k in ("W", "H", "FW", "FH"))
    raw = open(os.path.join(CACHE, "valley.bin"), "rb").read()
    pos = 0

    def take(t, h, w):
        nonlocal pos
        a = np.frombuffer(raw, t, h * w, pos).reshape(h, w)
        pos += a.nbytes
        return a.copy()
    field, road = take("<f4", FH, FW), take("<f4", FH, FW)
    under, water, forest, solid, biome = (take(t, H, W) for t in ("u1", "u1", "<f4", "u1", "u1"))

    # the ground palettes are the game's own
    js = open(os.path.join(SRC, "terrainMesh.js")).read()
    hm = open(os.path.join(SRC, "heightmap.js")).read()
    ids = dict(re.findall(r"^\s+([A-Z_]+): (\d+),", hm[hm.index("export const T = {"):hm.index("export const B")], re.M))
    pal = {int(ids[n]): [lin(c) for c in re.findall(r'"(#\w+)"', v)] for n, v in re.findall(r"\[T\.(\w+)\]: (\[\"#.*?\]),", js)}

    rng = np.random.default_rng(5)
    noise_ = smooth(rng.random((H // 8 + 2, W // 8 + 2)), 1)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    n = np.zeros((H, W), np.float32)
    for k, a in ((8, 0.6), (4, 0.4)):
        g = rng.random((H // k + 3, W // k + 3))
        i, j, fy, fx = (yy // k).astype(int), (xx // k).astype(int), (yy % k) / k, (xx % k) / k
        n += a * ((g[i, j] * (1 - fx) + g[i, j + 1] * fx) * (1 - fy) + (g[i + 1, j] * (1 - fx) + g[i + 1, j + 1] * fx) * fy)
    col = np.zeros((H, W, 3), np.float32)
    for t, p in pal.items():
        m = under == t
        x = np.clip((n[m] - 0.2) / 0.6, 0, 0.999) * 3
        a = np.array(p)
        i = x.astype(int)
        f = (x - i)[:, None]
        col[m] = a[[1, 0, 2, 2]][i] * (1 - f) + a[[1, 0, 2, 2]][i + 1] * f
    col = smooth(col, 2)
    # up to the field's resolution
    iy, ix = np.minimum(np.arange(FH) / 2, H - 1).astype(int), np.minimum(np.arange(FW) / 2, W - 1).astype(int)
    C = smooth(col[iy][:, ix], 2)
    wet = smooth((water[iy][:, ix] > 0).astype(np.float32), 1)
    kind = water[iy][:, ix]
    r = np.clip(1.5 - np.maximum(road, 0), 0, 1)[..., None]
    C = C * (1 - r * 0.85) + lin("#dcb478") * r * 0.85
    gy, gx = np.gradient(field, 0.5)
    slope = np.clip((np.hypot(gx, gy) - 0.8) / 1.0, 0, 1)[..., None]
    C = C * (1 - slope * 0.75) + lin("#8a705a") * slope * 0.75

    # Pluto's country lies in the dark, and the whole picture is a little quieter than the ground itself
    X, Y = np.meshgrid(np.arange(FW) / 2, -np.arange(FH) / 2)
    dark = np.clip((1 - np.hypot((X / W - 0.39) / 0.1, (-Y / H - 0.815) / 0.095)) * 2.2, 0, 1)[..., None]
    C = C * (1 - dark * 0.8) + lin("#2b4a5e") * dark * 0.8
    grey = C.mean(-1, keepdims=True)
    C = (grey + (C - grey) * 0.8) * 0.82
    Z = field * LIFT
    verts = np.stack([X, Y, Z], -1).reshape(-1, 3)
    k = np.arange(FH * FW).reshape(FH, FW)
    quads = np.stack([k[:-1, :-1], k[1:, :-1], k[1:, 1:], k[:-1, 1:]], -1).reshape(-1, 4)

    reset()

    def add(name, v, f, c, rough=0.9, smooth_=True, emit=0.0):
        me = bpy.data.meshes.new(name)
        me.vertices.add(len(v))
        me.vertices.foreach_set("co", np.asarray(v, np.float32).ravel())
        f = np.asarray(f, np.int32)
        me.loops.add(f.size)
        me.loops.foreach_set("vertex_index", f.ravel())
        me.polygons.add(len(f))
        me.polygons.foreach_set("loop_start", np.arange(len(f)) * f.shape[1])
        me.update(calc_edges=True)
        me.polygons.foreach_set("use_smooth", np.full(len(f), smooth_))
        a = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        a.data.foreach_set("color", np.concatenate([c, np.ones((len(c), 1))], 1).astype(np.float32).ravel())
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        me.materials.append(vertex_color_material(name, rough, emit))
    add("land", verts, quads, C.reshape(-1, 3))

    # water: a sheet at the river's level, pale at the banks; the lava glows
    deep = smooth(wet, 14)
    d = np.clip((deep - 0.45) / 0.5, 0, 1)[..., None]
    wc = lin("#4fb0b4") * (1 - d) + lin("#1f5f86") * d
    k3 = kind == 3
    near = smooth(wet, 4)
    surf = np.where(smooth((kind == 3).astype(np.float32), 3) > 0.01, field + 0.3, LEVEL) * LIFT
    m = np.where(kind == 3, wet > 0.5, near > 0.01).reshape(-1)  # wider than the water: the land cuts the shoreline
    fm = m[quads].all(1)
    for lava in (False, True):
        q = quads[fm & ((kind.reshape(-1)[quads] == 3).any(1) == lava)]
        if not len(q):
            continue
        c = np.broadcast_to(lin("#ff6a1a") * 1.0, wc.shape) if lava else wc
        V = np.stack([X, Y, surf], -1).reshape(-1, 3)
        used, inv = np.unique(q, return_inverse=True)
        add("lava" if lava else "water", V[used], inv.reshape(q.shape), c.reshape(-1, 3)[used], 0.25 if not lava else 0.6, True, 2.2 if lava else 0.0)

    # woods: a crown for each patch, in the colours of its country
    TREES = {0: ["#8f9a2c", "#c8902a", "#6c8a2a", "#d8a830", "#b8662a"], 1: ["#4c7060", "#e4e0ea", "#58806a"], 2: ["#dcdcea", "#c4cfe0"], 3: ["#8a2c20", "#b4442a", "#5a2424"], 4: ["#6a9a3a", "#88aa40"], 5: ["#3f6a34", "#52803a", "#7a8a30"]}
    vs, fs, cs = [], [], []
    o = 0
    for j in range(0, H, 1):
        for i in range(0, W, 1):
            if forest[j, i] < 0.16 or water[j, i] or road[j * 2, i * 2] < 2 or rng.random() > 0.2 + forest[j, i] * 0.4:
                continue
            x, y = i + rng.random(), j + rng.random()
            z = field[min(FH - 1, int(y * 2)), min(FW - 1, int(x * 2))] * LIFT
            b = int(biome[j, i])
            u, v = i / W, j / H
            c = lin(TREES[b][rng.integers(len(TREES[b]))])
            if ((u - 0.39) / 0.085) ** 2 + ((v - 0.815) / 0.08) ** 2 < 1:
                c = lin(["#2c4a5a", "#37566a"][rng.integers(2)])
            elif ((u - 0.765) / 0.085) ** 2 + ((v - 0.43) / 0.085) ** 2 < 1:
                c = lin(TREES[5][rng.integers(3)])
            r = rng.uniform(0.75, 1.35)
            conifer = b in (1, 2)
            h = r * (2.6 if conifer else 1.7)
            S = 7
            a = np.arange(S) / S * 6.2832 + rng.random()
            rings = [(r * 0.75, 0.0), (0.0, h)] if conifer else [(r * 0.55, 0.0), (r, h * 0.42), (r * 0.62, h * 0.82), (0.0, h)]
            for rr, zz in rings:
                vs.append(np.stack([x + np.cos(a) * rr, -y + np.sin(a) * rr, np.full(S, z + zz)], -1))
                cs.append(np.broadcast_to(c * (0.7 + 0.45 * zz / h) * rng.uniform(0.9, 1.1), (S, 3)))
            for q in range(len(rings) - 1):
                s = np.arange(S)
                t = (s + 1) % S
                fs.append(np.stack([o + q * S + s, o + q * S + t, o + (q + 1) * S + t, o + (q + 1) * S + s], -1))
            o += S * len(rings)
    add("woods", np.concatenate(vs), np.concatenate(fs), np.concatenate(cs))
    print("trees", len(cs) // 3)

    # a little keep for every house
    stone = vertex_color_material("stone", 0.85)

    def block(bm, x, y, z, w, d, h, c, tag, top=1.0):
        g = bmesh.ops.create_cone(bm, cap_ends=True, segments=4 if w == d or top == 1.0 else 10, radius1=w * 0.7071, radius2=w * 0.7071 * top, depth=h, matrix=Matrix.Translation((x, y, z + h / 2)) @ Matrix.Rotation(math.radians(45), 4, "Z"))
        for v in g["verts"]:
            v[tag] = (*c, 1)
    for s in meta["houses"]:
        bm = bmesh.new()
        tag = bm.verts.layers.float_color.new("Col")
        x, y = s["x"], -s["z"]
        z = field[int(s["z"] * 2), int(s["x"] * 2)] * LIFT
        k_ = 1.5 if s["home"] else 1.0
        st, rf = srgb("#d8c4a8"), srgb(s["color"])
        for dx in (-1, 1):
            for dy in (-1, 1):
                block(bm, x + dx * 6 * k_, y + dy * 5 * k_, z, 3 * k_, 3 * k_, 7 * k_, st, tag)
                block(bm, x + dx * 6 * k_, y + dy * 5 * k_, z + 7 * k_, 3.8 * k_, 3.8 * k_, 4 * k_, rf, tag, 0.02)
        for dx in (-1, 1):
            for q in range(-2, 3):
                block(bm, x + dx * 6 * k_, y + q * 2 * k_, z, 2 * k_, 2 * k_, 4 * k_, st, tag)
        for q in range(-3, 4):
            for dy in (-1, 1):
                block(bm, x + q * 2 * k_, y + dy * 5 * k_, z, 2 * k_, 2 * k_, 4 * k_, st, tag)
        block(bm, x, y + k_, z, 5 * k_, 5 * k_, 9 * k_, st, tag)
        block(bm, x, y + k_, z + 9 * k_, 5.8 * k_, 5.8 * k_, 5 * k_, rf, tag, 0.02)
        me = bpy.data.meshes.new("keep")
        bm.to_mesh(me)
        bm.free()
        me.materials.append(stone)
        bpy.context.scene.collection.objects.link(bpy.data.objects.new("keep", me))

    # light and camera: straight down, so places line up with the game's coordinates
    cycles(1440, 1104, samples=40, transparent=False)
    world_light((0.62, 0.72, 0.95), 0.85)
    sun((math.radians(48), math.radians(-30), 0), 4.6, 0.03, srgb("#ffe0b0"))
    ortho_camera(W, (W / 2, -H / 2, 200), (0, 0, 0))
    bpy.context.scene.camera.data.clip_end = 400
    p = os.path.join(CACHE, "map.png")
    render(p)
    from PIL import Image
    Image.open(p).convert("RGB").save(os.path.join(HERE, "..", "..", "public", "models", "map.webp"), quality=88)


if __name__ == "__main__":
    main()
