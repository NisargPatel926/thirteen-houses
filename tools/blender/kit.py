"""Build the plant and stone kit in Blender and export it to public/models/kit.glb.

Trees are modelled the way stylised game trees usually are: a branching trunk (tubes along a grown
skeleton, bark-textured) and a crown of alpha-cut cards, each showing a rendered leaf cluster or needle
spray from the foliage atlas (atlas.py). The cards' normals are taken from the crown's overall shape, so
the sun lights a crown as one soft volume, and each card's vertex colour carries ambient occlusion (darker
deep inside and underneath). Rocks are displaced, smooth-shaded spheres; grass is crossed cards.

Every model stands at the origin, base at z = 0, about the size it should be in the world (1 unit = 1
tile). Objects are named "<kind>.<variant>"; the game picks a variant per plant.

Run:  python3 tools/blender/kit.py            (re-renders the atlas first if it's missing)
      python3 tools/blender/kit.py --preview  (also renders a contact sheet to tools/blender/.cache)
"""

import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(__file__))
from common import *  # noqa
import atlas
from mathutils import noise

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "public", "models")
CACHE = os.path.join(os.path.dirname(__file__), ".cache")
UP = Vector((0, 0, 1))


class Builder:
    """Accumulates faces with per-corner UVs, colours and custom normals into one bmesh."""

    def __init__(self):
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.col = self.bm.loops.layers.float_color.new("Col")
        self.normals = []  # per loop, in face creation order

    def face(self, pts, uvs, cols, nors):
        vs = [self.bm.verts.new(p) for p in pts]
        f = self.bm.faces.new(vs)
        for lp, uv, c, n in zip(f.loops, uvs, cols, nors):
            lp[self.uv].uv = uv
            lp[self.col] = (*c, 1.0)
        self.normals.extend(Vector(n).normalized() for n in nors)
        return f

    def card(self, center, axis_u, axis_v, w, h, cell, col_fn, nor_fn, base=False, flip=False):
        """A quad spanned by unit axes u (width) and v (height). base=True grows it from `center` along v."""
        u0, v0, u1, v1 = atlas.uv_rect(cell)
        pad = 0.004
        u0, v0, u1, v1 = u0 + pad, v0 + pad, u1 - pad, v1 - pad
        if flip:
            u0, u1 = u1, u0
        c = Vector(center)
        hu, hv = axis_u * (w / 2), axis_v * (h / 2)
        if base:
            c = c + hv
        pts = [c - hu - hv, c + hu - hv, c + hu + hv, c - hu + hv]
        uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        return self.face(pts, uvs, [col_fn(p) for p in pts], [nor_fn(p) for p in pts])

    def tube(self, path, radii, sides, col_fn, cell="bark", nor_scale=1.0, v_scale=1.0):
        """A tapered tube along a polyline: bark-textured rings, smooth normals."""
        u0, v0, u1, v1 = atlas.uv_rect(cell)
        rings = []
        prev_side = None
        for i, (p, r) in enumerate(zip(path, radii)):
            d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            side = prev_side if prev_side is not None else (d.cross(Vector((0.3, 0.7, 0.1))).normalized())
            side = (side - d * side.dot(d)).normalized()
            prev_side = side
            other = d.cross(side)
            ring = []
            for k in range(sides + 1):
                a = k / sides * math.tau
                n = side * math.cos(a) + other * math.sin(a)
                ring.append((p + n * r, n))
            rings.append(ring)
        vlen = 0.0
        for i in range(len(rings) - 1):
            seg = (path[i + 1] - path[i]).length
            va, vb = vlen, vlen + seg * v_scale
            vlen = vb
            for k in range(sides):
                a, b = rings[i][k], rings[i][k + 1]
                c, d = rings[i + 1][k + 1], rings[i + 1][k]
                ua, ub = u0 + (u1 - u0) * k / sides, u0 + (u1 - u0) * (k + 1) / sides
                # wrap the bark vertically inside its cell
                fa, fb = va % 1.0, va % 1.0 + (vb - va)
                if fb > 1.0:
                    fa, fb = 0.0, vb - va
                fa, fb = v0 + (v1 - v0) * fa, v0 + (v1 - v0) * min(1.0, fb)
                pts = [a[0], b[0], c[0], d[0]]
                self.face(pts, [(ua, fa), (ub, fa), (ub, fb), (ua, fb)], [col_fn(p) for p in pts], [a[1], b[1], c[1], d[1]])

    def blob(self, center, radii, col_fn, nor_center=None, cell="solid", subdiv=2):
        """A smooth ellipsoid (solid colour), for crown cores, berries and the like."""
        tmp = bmesh.new()
        bmesh.ops.create_icosphere(tmp, subdivisions=subdiv, radius=1.0)
        u = sum(atlas.uv_rect(cell)[0::2]) / 2, sum(atlas.uv_rect(cell)[1::2]) / 2
        C = Vector(center)
        for f in tmp.faces:
            pts = [C + Vector((v.co.x * radii[0], v.co.y * radii[1], v.co.z * radii[2])) for v in f.verts]
            nors = [v.co.normalized() for v in f.verts]
            self.face(pts, [u] * len(pts), [col_fn(p) for p in pts], nors)
        tmp.free()

    def finish(self, name, mat, coll):
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        for p in me.polygons:
            p.use_smooth = True
        me.normals_split_custom_set(self.normals)
        me.materials.append(mat)
        ob = bpy.data.objects.new(name, me)
        coll.objects.link(ob)
        return ob


# ---- skeletons ---------------------------------------------------------------------------------------

def grow(rng, start, direction, length, radius, depth, out, tips, bend=0.25, spread=(0.5, 0.9), kids=(2, 3), up_bias=0.3):
    """A branch: a gently bending polyline, and (depth > 0) a few child branches from its upper part."""
    n = max(3, int(length / 0.18))
    pts, rads = [Vector(start)], []
    d = Vector(direction).normalized()
    for i in range(1, n + 1):
        d = (d + Vector((rng.gauss(0, bend), rng.gauss(0, bend), rng.gauss(0, bend * 0.5))) * (1 / n) + UP * (up_bias / n)).normalized()
        pts.append(pts[-1] + d * (length / n))
    rads = [radius * (1 - 0.6 * i / n) for i in range(n + 1)]
    out.append((pts, rads))
    if depth <= 0:
        tips.append((pts[-1], d))
        return
    k = rng.randint(*kids)
    for j in range(k):
        at = rng.randint(int(n * 0.55), n)
        a = rng.uniform(*spread)
        az = j / k * math.tau + rng.uniform(-0.4, 0.4)
        side = d.cross(Vector((math.cos(az), math.sin(az), 0.2))).normalized()
        nd = (Matrix.Rotation(a, 3, side) @ d).normalized()
        grow(rng, pts[at], nd, length * rng.uniform(0.55, 0.75), rads[at] * 0.7, depth - 1, out, tips, bend, spread, kids, up_bias)
    if rng.random() < 0.6:
        tips.append((pts[-1], d))


def bark_col(tint):
    return lambda p: tint


# ---- trees -------------------------------------------------------------------------------------------

def crown_cards(B, rng, clumps, C, R, cell, cards_per, size, tint=(1, 1, 1), core=None, flat=0.0):
    """Leaf cards around clump centres, shaded as one ellipsoid crown centred at C with radii R."""
    Rv = Vector(R)

    def rel(p):
        q = p - C
        return Vector((q.x / Rv.x, q.y / Rv.y, q.z / Rv.z))

    def nor(p):
        n = rel(p)
        if n.length < 1e-4:
            return UP
        return (n.normalized() * 0.85 + UP * 0.35).normalized()

    def col(p):
        q = rel(p)
        depth = min(1.2, q.length)
        ao = 0.42 + 0.58 * min(1.0, depth) ** 0.8
        under = 0.72 + 0.28 * max(0.0, min(1.0, (q.z + 1) / 1.6))
        k = ao * under
        return (tint[0] * k, tint[1] * k, tint[2] * k)

    if core:
        B.blob(C + Vector((0, 0, -R[2] * 0.1)), (R[0] * 0.62, R[1] * 0.62, R[2] * 0.58), lambda p: core, cell="solid", subdiv=2)
    for (c, rc) in clumps:
        for _ in range(cards_per):
            dvec = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1) * 0.8)).normalized()
            p = c + dvec * rc * rng.random() ** 0.4
            out = rel(p)
            n = (out.normalized() if out.length > 1e-3 else UP) * 0.8 + UP * (0.45 + flat) + Vector((rng.gauss(0, 0.3), rng.gauss(0, 0.3), 0))
            n.normalize()
            a = rng.uniform(0, math.tau)
            t1 = n.cross(Vector((0.13, 0.31, 0.94)) if abs(n.z) < 0.9 else Vector((1, 0, 0))).normalized()
            t1 = Matrix.Rotation(a, 3, n) @ t1
            t2 = n.cross(t1)
            s = size * rng.uniform(0.8, 1.15)
            B.card(p, t1, t2, s, s, cell, col, nor, flip=rng.random() < 0.5)


def broadleaf(name, cell, seed, coll, mat, h=2.3, R=(1.15, 1.15, 0.95), lean=0.0, tint=(1, 1, 1), bark=(0.75, 0.62, 0.5), core="#1c3014"):
    rng = random.Random(seed)
    B = Builder()
    branches, tips = [], []
    top = Vector((lean, 0, h))
    # trunk: a curve up to the fork
    grow(rng, Vector((0, 0, -0.1)), (lean / h, 0, 1), h + 0.1, 0.16, 0, branches, [], bend=0.15, up_bias=0.0)
    trunk_top = branches[-1][0][-1]
    tips.clear()
    # limbs from the fork out into the crown
    for j in range(4):
        az = j / 4 * math.tau + rng.uniform(-0.3, 0.3)
        d = Vector((math.cos(az) * 0.75, math.sin(az) * 0.75, 0.9))
        grow(rng, trunk_top - Vector((0, 0, 0.15 * j)), d, R[0] * 0.95, 0.085, 1, branches, tips, bend=0.3, spread=(0.4, 0.8), kids=(1, 2))
    bc = srgb("#%02x%02x%02x" % tuple(int(c * 255) for c in bark))
    for pts, rads in branches:
        B.tube(pts, rads, 7 if rads[0] > 0.1 else 5, lambda p: bc, v_scale=0.9)
    C = trunk_top + Vector((0, 0, R[2] * 0.72))
    clumps = [(p, rng.uniform(0.42, 0.55)) for p, _ in tips]
    # fill the top and the rim of the crown too
    for k in range(7):
        a = rng.uniform(0, math.tau)
        el = rng.uniform(-0.2, 0.9)
        p = C + Vector((math.cos(a) * math.cos(el) * R[0] * 0.7, math.sin(a) * math.cos(el) * R[1] * 0.7, math.sin(el) * R[2] * 0.75))
        clumps.append((p, rng.uniform(0.45, 0.6)))
    crown_cards(B, rng, clumps, C, R, cell, 11, 0.95, tint=tint, core=srgb(core))
    return B.finish(name, mat, coll)


def conifer(name, cell, seed, coll, mat, h=3.7, R=1.05, droop=0.35, tint=(1, 1, 1), core="#1c3c2a", upward=False):
    rng = random.Random(seed)
    B = Builder()
    bc = srgb("#5a4030")
    trunk = [Vector((rng.gauss(0, 0.01), rng.gauss(0, 0.01), z)) for z in [i * h / 10 - 0.05 for i in range(11)]]
    B.tube(trunk, [0.13 * (1 - i / 10) + 0.015 for i in range(11)], 6, lambda p: bc)

    def nor_for(axis_dir):
        def f(p):
            r = Vector((p.x, p.y, 0))
            rl = r.length
            radial = r / rl if rl > 1e-3 else axis_dir
            return (radial * 0.85 + UP * 0.55).normalized()
        return f

    def col_for(L, f):
        def c(p):
            rr = min(1.0, Vector((p.x, p.y, 0)).length / max(0.2, L))
            k = (0.62 + 0.38 * rr ** 0.7) * (0.8 + 0.2 * f)
            return (tint[0] * k, tint[1] * k, tint[2] * k)
        return c

    # a dark core so you never see straight through
    B.blob(Vector((0, 0, h * 0.42)), (R * 0.42, R * 0.42, h * 0.42), lambda p: srgb(core), subdiv=2)
    z = 0.45
    whorl = 0
    while z < h - 0.45:
        f = (z - 0.45) / (h - 0.9)
        L = R * (1 - f) ** 0.95 + 0.22
        m = 7 + rng.randint(0, 2) - int(f * 3)
        off = rng.uniform(0, math.tau)
        for j in range(m):
            az = off + j / m * math.tau + rng.uniform(-0.25, 0.25)
            radial = Vector((math.cos(az), math.sin(az), 0))
            dz = (-0.55 if upward else droop * (0.6 + 0.8 * (1 - f))) + rng.uniform(-0.1, 0.1)
            d = (radial + Vector((0, 0, -dz))).normalized()
            side = Vector((-radial.y, radial.x, 0))
            side = Matrix.Rotation(rng.uniform(-0.35, 0.35), 3, d) @ side
            for layer in range(2):
                s = 1.0 if layer == 0 else 0.75
                base = Vector((0, 0, z - 0.06 * layer)) + radial * 0.03
                # u = -side so the card's face points up (side x d would point down)
                B.card(base, -side, d, L * 0.95 * s, L * 1.25 * s, cell, col_for(L, f), nor_for(radial), base=True, flip=rng.random() < 0.5)
        z += 0.2 + rng.uniform(-0.03, 0.03) - f * 0.05
        whorl += 1
    # the leader at the very top
    for j in range(3):
        a = j / 3 * math.pi
        side = Vector((math.cos(a), math.sin(a), 0))
        B.card(Vector((0, 0, h - 0.8)), side, UP, 0.42, 0.95, cell, col_for(0.4, 1.0), nor_for(side), base=True)
    return B.finish(name, mat, coll)


def birch(name, seed, coll, mat):
    rng = random.Random(seed)
    B = Builder()
    branches, tips = [], []
    grow(rng, Vector((0, 0, -0.1)), (0.08, 0, 1), 2.6, 0.1, 0, branches, [], bend=0.12, up_bias=0.0)
    top = branches[-1][0][-1]
    for j in range(4):
        az = j / 4 * math.tau + rng.uniform(-0.4, 0.4)
        grow(rng, top - Vector((0, 0, 0.35 * j + 0.1)), (math.cos(az) * 0.5, math.sin(az) * 0.5, 1), 0.75, 0.05, 1, branches, tips, bend=0.3, kids=(1, 2))
    white, dark = srgb("#e6e0d2"), srgb("#2e2824")

    def band(p):
        return dark if noise.noise(Vector((p.x * 3, p.y * 3, p.z * 7))) > 0.35 else white
    for pts, rads in branches:
        B.tube(pts, rads, 6, band, cell="solid")
    C = top + Vector((0, 0, 0.25))
    R = (0.85, 0.85, 1.15)
    clumps = [(p, rng.uniform(0.35, 0.45)) for p, _ in tips]
    for k in range(6):
        a = rng.uniform(0, math.tau)
        clumps.append((C + Vector((math.cos(a) * 0.5, math.sin(a) * 0.5, rng.uniform(-0.6, 0.8))), 0.42))
    crown_cards(B, rng, clumps, C, R, "birch", 9, 0.8, core=srgb("#2c4416"))
    return B.finish(name, mat, coll)


def dead_tree(name, seed, coll, mat):
    rng = random.Random(seed)
    B = Builder()
    branches, tips = [], []
    grow(rng, Vector((0, 0, -0.1)), (0.1, 0, 1), 1.5, 0.14, 0, branches, [], bend=0.25, up_bias=0.0)
    top = branches[-1][0][-1]
    for j in range(4):
        az = j / 4 * math.tau + rng.uniform(-0.4, 0.4)
        start = branches[0][0][rng.randint(4, len(branches[0][0]) - 1)]
        grow(rng, start, (math.cos(az) * 0.9, math.sin(az) * 0.9, 0.8), 1.0, 0.07, 2, branches, tips, bend=0.6, spread=(0.5, 1.0), kids=(1, 2))
    g = srgb("#6a5c52")
    for pts, rads in branches:
        B.tube(pts, rads, 6 if rads[0] > 0.08 else 4, lambda p: g)
    return B.finish(name, mat, coll)


def bush(name, cell, seed, coll, mat, r=0.6, tint=(1, 1, 1), berries=None):
    rng = random.Random(seed)
    B = Builder()
    C = Vector((0, 0, r * 0.55))
    R = (r, r, r * 0.75)
    clumps = [(C + Vector((math.cos(a) * r * 0.45, math.sin(a) * r * 0.45, rng.uniform(-0.05, 0.2))), r * 0.55) for a in [k * math.tau / 5 + rng.random() for k in range(5)]]
    clumps.append((C + Vector((0, 0, r * 0.35)), r * 0.5))
    crown_cards(B, rng, clumps, C, R, cell, 9, r * 1.1, tint=tint, core=srgb("#1a3014"))
    if berries:
        bc = srgb(berries)
        for k in range(14):
            a = rng.uniform(0, math.tau)
            el = rng.uniform(0.0, 1.1)
            p = C + Vector((math.cos(a) * math.cos(el) * R[0] * 1.0, math.sin(a) * math.cos(el) * R[1], math.sin(el) * R[2] * 1.05))
            B.blob(p, (0.045, 0.045, 0.045), lambda q: bc, subdiv=1)
    return B.finish(name, mat, coll)


def scrub(name, seed, coll, mat):
    rng = random.Random(seed)
    B = Builder()
    branches, tips = [], []
    for j in range(5):
        az = j / 5 * math.tau + rng.random()
        grow(rng, Vector((0, 0, 0)), (math.cos(az) * 0.6, math.sin(az) * 0.6, 1), 0.55, 0.03, 1, branches, tips, bend=0.6, kids=(1, 2))
    g = srgb("#6e5a44")
    for pts, rads in branches:
        B.tube(pts, rads, 4, lambda p: g)
    grass(B, rng, "grassDry", 3, 0.75, 0.6)
    return B.finish(name, mat, coll)


def cactus(name, seed, coll, mat):
    rng = random.Random(seed)
    B = Builder()
    dark, light = srgb("#2a5030"), srgb("#6a9a58")

    def column(base, h, r):
        ribs = 12
        rows = 14
        u = (sum(atlas.uv_rect("solid")[0::2]) / 2, sum(atlas.uv_rect("solid")[1::2]) / 2)
        ring = []
        for i in range(rows + 1):
            t = i / rows
            z = h * t
            cap = math.sqrt(max(0.0, 1 - max(0.0, (z - (h - r)) / r) ** 2))
            ring.append([])
            for k in range(ribs + 1):
                a = k / ribs * math.tau
                rr = r * cap * (1.0 if k % 2 == 0 else 0.86)
                ring[-1].append((base + Vector((math.cos(a) * rr, math.sin(a) * rr, z)), Vector((math.cos(a), math.sin(a), 0.4 * t)), k % 2 == 0))
        for i in range(rows):
            for k in range(ribs):
                q = [ring[i][k], ring[i][k + 1], ring[i + 1][k + 1], ring[i + 1][k]]
                B.face([v[0] for v in q], [u] * 4, [lerp(dark, light, 0.75 if v[2] else 0.25) for v in q], [v[1] for v in q])

    column(Vector((0, 0, 0)), 1.5, 0.2)
    for s in (-1, 1):
        h0 = rng.uniform(0.45, 0.75)
        arm = [Vector((s * t * 0.32, 0, h0 + (t ** 2) * 0.1)) for t in [i / 5 for i in range(6)]]
        B.tube(arm, [0.12] * 6, 10, lambda p: lerp(dark, light, 0.5), cell="solid")
        column(Vector((s * 0.32, 0, h0)), rng.uniform(0.4, 0.65), 0.12)
    return B.finish(name, mat, coll)


# ---- stones ------------------------------------------------------------------------------------------

def boulder(name, seed, coll, mat, cols, snow=False, n=None):
    """Chunky river stones: the convex hull of points on a squashed ellipsoid (flat facets), with the
    edges softened by one smoothing subdivision, lighter on top and darker in the crevices."""
    rng = random.Random(seed)
    B = Builder()
    cols = [srgb(c) for c in cols]
    count = n or rng.randint(1, 3)
    u = (sum(atlas.uv_rect("solid")[0::2]) / 2, sum(atlas.uv_rect("solid")[1::2]) / 2)
    for k in range(count):
        r = 0.42 if k == 0 else rng.uniform(0.2, 0.3)
        a = k * 2.4 + rng.random()
        off = Vector((math.cos(a) * 0.45, math.sin(a) * 0.45, 0)) if k else Vector((0, 0, 0))
        sx, sy, sz = rng.uniform(1.0, 1.35), rng.uniform(0.8, 1.05), rng.uniform(0.62, 0.85)
        tmp = bmesh.new()
        for _ in range(16):
            d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
            tmp.verts.new(Vector((d.x * r * sx, d.y * r * sy, max(-0.15, d.z) * r * sz)))
        bmesh.ops.convex_hull(tmp, input=tmp.verts)
        bmesh.ops.triangulate(tmp, faces=tmp.faces)
        bmesh.ops.subdivide_edges(tmp, edges=tmp.edges, cuts=1, use_grid_fill=True, smooth=0.6)
        bmesh.ops.triangulate(tmp, faces=tmp.faces)
        bmesh.ops.smooth_vert(tmp, verts=tmp.verts, factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        seedv = Vector((rng.random() * 50, rng.random() * 50, rng.random() * 50))
        zmin = min(v.co.z for v in tmp.verts)
        for v in tmp.verts:
            v.co += off + Vector((0, 0, -zmin - 0.04))
        tmp.normal_update()
        zmax = max(v.co.z for v in tmp.verts)
        for f in tmp.faces:
            pts = [v.co.copy() for v in f.verts]
            # mostly flat facets, a touch of smoothing across the edges
            nors = [(f.normal * 0.6 + v.normal * 0.4).normalized() for v in f.verts]
            cs = []
            for p, nn in zip(pts, nors):
                t = 0.25 + 0.45 * (nn.z * 0.5 + 0.5) + 0.25 * min(1, p.z / max(0.1, zmax)) + 0.1 * noise.noise(p * 7 + seedv)
                c = ramp(cols, t)
                if snow and nn.z > 0.72 + 0.12 * noise.noise(p * 5):
                    c = srgb("#eef2f8")
                cs.append(c)
            B.face(pts, [u] * len(pts), cs, nors)
        tmp.free()
    return B.finish(name, mat, coll)


def cliff(name, seed, coll, mat):
    """A cliff-wall module: a stack of chunky stones 1 unit wide and 1 tall, bulging out of the wall plane.

    The wall plane is Blender's XZ plane (y = 0) and the stones stand out toward -y, which becomes +z in the
    game: the game turns each module to face out of the cliff and stretches it to the cliff's height. The
    tops are cut flat just under 1, so the grass lip of the ground above hangs over them. Grey vertex
    colours (light on the stones' faces, dark in the joints and at the foot); the game tints them per region.
    """
    rng = random.Random(seed)
    B = Builder()
    u = (sum(atlas.uv_rect("solid")[0::2]) / 2, sum(atlas.uv_rect("solid")[1::2]) / 2)
    stones = []
    for x in (-0.3, 0.12, 0.5):
        stones.append((x + rng.uniform(-0.08, 0.08), rng.uniform(0.18, 0.28), rng.uniform(0.27, 0.36)))
    for x in (-0.42, -0.08, 0.3):
        stones.append((x + rng.uniform(-0.08, 0.08), rng.uniform(0.62, 0.74), rng.uniform(0.22, 0.3)))
    for (cx, cz, r) in stones:
        tmp = bmesh.new()
        depth = rng.uniform(0.5, 0.75)
        for _ in range(14):
            d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
            tmp.verts.new(Vector((cx + d.x * r * rng.uniform(1.0, 1.25), -abs(d.y) * r * depth - 0.02, cz + d.z * r * 0.9)))
        # back points on the wall plane, so the stone sits flush against the cliff
        for k in range(6):
            a = k / 6 * math.tau
            tmp.verts.new(Vector((cx + math.cos(a) * r * 0.9, 0.04, cz + math.sin(a) * r * 0.8)))
        bmesh.ops.convex_hull(tmp, input=tmp.verts)
        for v in tmp.verts:
            v.co.z = max(-0.04, min(0.97, v.co.z))
        tmp.normal_update()
        for f in tmp.faces:
            if f.normal.y > 0.6:
                continue  # the back, against the cliff, is never seen
            pts = [v.co.copy() for v in f.verts]
            nors = [(f.normal * 0.65 + v.normal * 0.35).normalized() for v in f.verts]
            cs = []
            for p, nn in zip(pts, nors):
                k = 0.62 + 0.25 * max(0.0, nn.z) + 0.13 * max(0.0, -nn.y) + 0.08 * noise.noise(p * 6 + Vector((seed, 0, 0)))
                k *= 0.6 + 0.4 * min(1.0, (p.z + 0.04) / 0.3)  # darker at the foot
                cs.append((k, k, k))
            B.face(pts, [u] * len(pts), cs, nors)
        tmp.free()
    return B.finish(name, mat, coll)


# ---- bridges -----------------------------------------------------------------------------------------

def beam(B, center, size, col, seed, bevel=0.015, grain_axis=0, yaw=0.0):
    """A bevelled timber: a box of `size` around `center` with rolled edges, its colour streaked with grain
    along `grain_axis` and darkened toward the ends and the underside."""
    rng = random.Random(seed)
    u = (sum(atlas.uv_rect("solid")[0::2]) / 2, sum(atlas.uv_rect("solid")[1::2]) / 2)
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    for v in tmp.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    # cut it along its length so the grain has vertices to live on
    long_edges = [e for e in tmp.edges if abs((e.verts[0].co - e.verts[1].co)[grain_axis]) > 1e-6]
    bmesh.ops.subdivide_edges(tmp, edges=long_edges, cuts=3, use_grid_fill=False)
    bmesh.ops.bevel(tmp, geom=[e for e in tmp.edges if e.is_boundary is False and e.calc_face_angle(0) > 1.0] , offset=bevel, segments=1, profile=0.5, affect="EDGES", clamp_overlap=True)
    tmp.normal_update()
    ph = rng.uniform(0, 9)
    shade = rng.uniform(0.85, 1.1)
    c, s_ = math.cos(yaw), math.sin(yaw)
    C0 = Vector(center)
    L = size[grain_axis]
    for f in tmp.faces:
        pts, nors, cs = [], [], []
        for v in f.verts:
            p = v.co
            g = p[grain_axis] / max(L, 1e-6)
            k = shade * (0.88 + 0.1 * math.sin(g * 23 + ph + 3 * math.sin(g * 7 + ph)))
            k *= 0.72 + 0.28 * max(0.0, f.normal.z) + 0.12 * (1 - abs(f.normal.z))
            k *= 1 - 0.25 * max(0.0, abs(g) * 2 - 0.8) / 0.2 if abs(g) * 2 > 0.8 else 1
            cs.append(tuple(x * k for x in col))
            q = Vector((p.x * c - p.y * s_, p.x * s_ + p.y * c, p.z)) + C0
            pts.append(q)
            n = (f.normal * 0.6 + v.normal * 0.4).normalized()
            nors.append(Vector((n.x * c - n.y * s_, n.x * s_ + n.y * c, n.z)))
        B.face(pts, [u] * len(pts), cs, nors)
    tmp.free()


WOODS = ["#7a5232", "#6e4a2c", "#86603a", "#644226", "#7e5834"]


def bridge_deck(name, seed, coll, mat):
    """One tile of bridge deck, 1 x 1, its top at z = 0: five planks across (along x) on two stringers.
    Travel runs along y (the game's z); the game turns it a quarter for bridges that run east-west."""
    rng = random.Random(seed)
    B = Builder()
    n = 5
    for i in range(n):
        y = -0.5 + (i + 0.5) / n
        col = srgb(rng.choice(WOODS))
        L = 1.04 + rng.uniform(-0.04, 0.03)
        beam(B, (rng.uniform(-0.02, 0.02), y, -0.035 + rng.uniform(-0.006, 0.006)), (L, 1 / n - 0.014, 0.06), col, rng.random(), bevel=0.012, grain_axis=0, yaw=rng.uniform(-0.02, 0.02))
    for x in (-0.36, 0.36):
        beam(B, (x, 0, -0.13), (0.11, 1.02, 0.13), tuple(c * 0.7 for c in srgb("#5a3c22")), rng.random(), grain_axis=1)
    return B.finish(name, mat, coll)


def bridge_rail(name, seed, coll, mat):
    """A rail along x, 1 long: a top rail at 0.72 and a lower one at 0.36 (posts come separately)."""
    rng = random.Random(seed)
    B = Builder()
    beam(B, (0, 0, 0.72), (1.02, 0.09, 0.08), srgb(rng.choice(WOODS)), rng.random(), grain_axis=0)
    beam(B, (0, 0, 0.38), (1.02, 0.06, 0.06), tuple(c * 0.85 for c in srgb(rng.choice(WOODS))), rng.random(), grain_axis=0)
    return B.finish(name, mat, coll)


def bridge_post(name, seed, coll, mat):
    """A square post from the deck to just over the rail, with a pyramid cap."""
    rng = random.Random(seed)
    B = Builder()
    col = srgb("#6a4628")
    beam(B, (0, 0, 0.42), (0.13, 0.13, 0.86), col, rng.random(), grain_axis=2)
    u = (sum(atlas.uv_rect("solid")[0::2]) / 2, sum(atlas.uv_rect("solid")[1::2]) / 2)
    top, h, r = 0.85, 0.1, 0.085
    corners = [(-r, -r), (r, -r), (r, r), (-r, r)]
    for k in range(4):
        a, b = corners[k], corners[(k + 1) % 4]
        pa, pb, apex = Vector((a[0], a[1], top)), Vector((b[0], b[1], top)), Vector((0, 0, top + h))
        n = (pb - pa).cross(apex - pa).normalized()
        B.face([pa, pb, apex], [u] * 3, [tuple(c * 0.9 for c in col)] * 3, [n] * 3)
    return B.finish(name, mat, coll)


def bridge_pile(name, seed, coll, mat):
    """A round log driven into the river bed, from z = -1.4 up to the deck's underside, bark-textured."""
    rng = random.Random(seed)
    B = Builder()
    path = [Vector((rng.uniform(-0.02, 0.02), rng.uniform(-0.02, 0.02), z)) for z in (-1.4, -0.9, -0.5, -0.16)]
    tint = srgb("#8a6a4c")
    B.tube(path, [0.15, 0.145, 0.14, 0.14], 9, lambda p: tuple(c * (0.55 + 0.45 * min(1, (p.z + 1.4) / 1.2)) for c in tint), v_scale=0.6)
    # the sawn top
    u = (sum(atlas.uv_rect("solid")[0::2]) / 2, sum(atlas.uv_rect("solid")[1::2]) / 2)
    c = path[-1]
    ring = [c + Vector((math.cos(a / 9 * math.tau) * 0.14, math.sin(a / 9 * math.tau) * 0.14, 0)) for a in range(9)]
    B.face(ring, [u] * 9, [srgb("#a8865a")] * 9, [UP] * 9)
    return B.finish(name, mat, coll)


# ---- grass -------------------------------------------------------------------------------------------

def grass(B, rng, cell, n, w, h, spread=0.12):
    def nor(p):
        return Vector((p.x * 0.3, p.y * 0.3, 1))

    def col(p):
        k = 0.65 + 0.35 * min(1, p.z / h)
        return (k, k, k)
    for j in range(n):
        a = j / n * math.pi + rng.uniform(-0.2, 0.2)
        side = Vector((math.cos(a), math.sin(a), 0))
        c = Vector((rng.gauss(0, spread), rng.gauss(0, spread), -0.02))
        lean = Vector((-side.y, side.x, 0)) * rng.uniform(-0.15, 0.15)
        B.card(c, side, (UP + lean).normalized(), w * rng.uniform(0.85, 1.1), h * rng.uniform(0.85, 1.1), cell, col, nor, base=True, flip=rng.random() < 0.5)


def grass_model(name, cell, seed, coll, mat, n, w, h):
    rng = random.Random(seed)
    B = Builder()
    grass(B, rng, cell, n, w, h)
    return B.finish(name, mat, coll)


# ---- export ------------------------------------------------------------------------------------------

def foliage_material(png):
    m = bpy.data.materials.new("foliage")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(png)
    attr = nt.nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "Col"
    mul = nt.nodes.new("ShaderNodeMix")
    mul.data_type = "RGBA"
    mul.blend_type = "MULTIPLY"
    mul.inputs["Factor"].default_value = 1.0
    nt.links.new(tex.outputs["Color"], mul.inputs[6])
    nt.links.new(attr.outputs["Color"], mul.inputs[7])
    nt.links.new(mul.outputs[2], bsdf.inputs["Base Color"])
    # alpha clip at 0.5 (Cycles previews; the game makes its own material)
    gt = nt.nodes.new("ShaderNodeMath")
    gt.operation = "GREATER_THAN"
    gt.inputs[1].default_value = 0.5
    nt.links.new(tex.outputs["Alpha"], gt.inputs[0])
    nt.links.new(gt.outputs[0], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = 0.8
    return m


def build_all(coll, mat):
    T = lambda h: srgb(h)  # noqa
    objs = []
    for v in range(3):
        objs.append(broadleaf(f"oak.{v}", "oak", 10 + v, coll, mat, h=2.0 + v * 0.2))
        objs.append(broadleaf(f"autumn.{v}", "autumn", 20 + v, coll, mat, h=2.0 + v * 0.25, core="#5a2010"))
        objs.append(broadleaf(f"autumnLean.{v}", "gold", 30 + v, coll, mat, h=1.9 + v * 0.2, lean=0.45, R=(1.0, 1.0, 0.85), core="#6a4a10"))
        objs.append(conifer(f"pine.{v}", "pine", 40 + v, coll, mat, h=3.5 + v * 0.3, R=1.0))
        objs.append(conifer(f"boreal.{v}", "boreal", 50 + v, coll, mat, h=3.9 + v * 0.3, R=0.95))
        objs.append(conifer(f"snowPine.{v}", "snowpine", 60 + v, coll, mat, h=3.6 + v * 0.3, R=1.0, core="#24403a"))
        objs.append(birch(f"birch.{v}", 70 + v, coll, mat))
    for v in range(2):
        objs.append(broadleaf(f"oakVine.{v}", "oak", 80 + v, coll, mat, h=2.1, tint=(0.92, 0.95, 0.9)))
        objs.append(broadleaf(f"lean.{v}", "oak", 90 + v, coll, mat, h=1.9, lean=0.55, R=(1.0, 1.0, 0.85)))
        objs.append(broadleaf(f"blossom.{v}", "blossom", 100 + v, coll, mat, h=1.8, lean=0.25, R=(1.05, 1.05, 0.85), core="#6a3048", bark=(0.45, 0.36, 0.32)))
        objs.append(conifer(f"cypress.{v}", "boreal", 110 + v, coll, mat, h=3.4, R=0.42, upward=True))
        objs.append(dead_tree(f"dead.{v}", 120 + v, coll, mat))
        objs.append(bush(f"bush.{v}", "bush", 130 + v, coll, mat))
        objs.append(bush(f"vine.{v}", "bush", 140 + v, coll, mat, r=0.65, tint=(0.85, 0.85, 0.9), berries="#6a2a70"))
        objs.append(scrub(f"scrub.{v}", 150 + v, coll, mat))
        objs.append(cactus(f"cactus.{v}", 160 + v, coll, mat))
    for v in range(3):
        objs.append(boulder(f"rock.{v}", 200 + v, coll, mat, ["#5a5048", "#7c6e62", "#a09080", "#c0b098", "#d8ccb4"]))
        objs.append(boulder(f"rockPale.{v}", 210 + v, coll, mat, ["#5e6474", "#7e8696", "#a0a8b6", "#c4cad4", "#e6eaf0"], snow=True))
        objs.append(boulder(f"rockDark.{v}", 220 + v, coll, mat, ["#18161c", "#26232a", "#36323a", "#4a444e", "#605a64"]))
    for v in range(4):
        objs.append(cliff(f"cliff.{v}", 400 + v, coll, mat))
    for v in range(3):
        objs.append(bridge_deck(f"bridgeDeck.{v}", 450 + v, coll, mat))
    objs.append(bridge_rail("bridgeRail.0", 460, coll, mat))
    objs.append(bridge_post("bridgePost.0", 461, coll, mat))
    objs.append(bridge_pile("bridgePile.0", 462, coll, mat))
    for v in range(2):
        objs.append(grass_model(f"tuft.{v}", "grass", 300 + v, coll, mat, 3, 0.42, 0.36))
        objs.append(grass_model(f"tuftDry.{v}", "grassDry", 310 + v, coll, mat, 3, 0.42, 0.36))
        objs.append(grass_model(f"tuftFrost.{v}", "grassFrost", 320 + v, coll, mat, 3, 0.42, 0.34))
        for kind, cell in (("brush_green", "grass"), ("brush_dry", "grassDry"), ("brush_frost", "grassFrost"), ("brush_ash", "grassAsh"), ("brush_red", "grassRed")):
            objs.append(grass_model(f"{kind}.{v}", cell, 330 + v + len(objs), coll, mat, 5, 0.95, 0.95))
    return objs


def preview(objs, path):
    """A contact sheet: every model in a grid under a warm sun, for checking the kit by eye."""
    cols = 8
    for i, ob in enumerate(objs):
        ob.location = ((i % cols) * 3.4, -(i // cols) * 3.4, 0)
    rows = (len(objs) + cols - 1) // cols
    ground = bpy.data.meshes.new("g")
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=60)
    bm.to_mesh(ground)
    g = bpy.data.objects.new("ground", ground)
    gm = bpy.data.materials.new("gm")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*srgb("#7c8a4a"), 1)
    ground.materials.append(gm)
    link(g)
    cycles(1600, int(1600 * rows / cols * 0.85), samples=24, transparent=False)
    world_light((0.55, 0.62, 0.8), 0.8)
    sun((math.radians(40), math.radians(-25), math.radians(30)), strength=3.5, angle=0.1, color=srgb("#fff0d8"))
    cam = bpy.data.cameras.new("c")
    cam.type = "ORTHO"
    cam.ortho_scale = cols * 3.4 + 1
    co = bpy.data.objects.new("c", cam)
    cx, cy = (cols - 1) * 3.4 / 2, -(rows - 1) * 3.4 / 2
    co.location = (cx, cy - 30, 30 * math.tan(math.radians(50)) + 2)
    co.rotation_euler = (math.radians(40), 0, 0)
    link(co)
    bpy.context.scene.camera = co
    render(path)
    for ob in objs:
        ob.location = (0, 0, 0)


def main():
    png = os.path.join(OUT, "foliage.png")
    if not os.path.exists(png) or "--atlas" in sys.argv:
        atlas.build(png, CACHE)
    reset()
    coll = bpy.data.collections.new("kit")
    bpy.context.scene.collection.children.link(coll)
    mat = foliage_material(png)
    objs = build_all(coll, mat)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)
    print(f"{len(objs)} models, {tris} triangles in all")
    for o in objs:
        print(f"  {o.name:16s} {sum(len(p.vertices) - 2 for p in o.data.polygons):6d} tris")
    if "--preview" in sys.argv:
        preview(objs, os.path.join(CACHE, "kit_preview.png"))
    for o in bpy.context.scene.objects:
        o.select_set(o.name in coll.objects)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, "kit.glb"),
        export_format="GLB",
        use_selection=True,
        export_normals=True,
        export_texcoords=True,
        export_vertex_color="ACTIVE",
        export_materials="NONE",
        export_apply=True,
        export_yup=True,
    )
    print("exported", os.path.join(OUT, "kit.glb"))


if __name__ == "__main__":
    main()
