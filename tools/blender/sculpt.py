"""A small sculpting kit for rigged characters, used by creatures.py.

A figure is described as volumes (tapered limbs and ellipsoids, each with a colour and a bone) and hard pieces
(blades, helmets, cloth sheets). Volumes of one group are fused into a single skin with a voxel remesh,
smoothed and thinned; each point of the skin then takes its colour and its bone weights from the volumes
nearest to it, so joints bend smoothly. Ambient occlusion is baked into the vertex colours by casting rays.

Colours are hex strings, or ("ramp", t) for fur coloured in the game from a kind's own colour ramp (t 0..1),
or ("house", k) / ("dark", k) for cloth in the house's livery (k scales its brightness). Those travel in the UVs:
u >= 0 ramp position with v = 1; v = 2 house colour, v = 3 dark colour, v = 4 the kind's
eye colour, v = 5 the person's skin, v = 0 plain vertex colour. The brightness of kinds 2 to 5 is stored halved.
"""

import math
import random

from common import *  # noqa
from mathutils import noise
from mathutils.bvhtree import BVHTree


def V(*a):
    return Vector(a)


class Limb:
    """A tapered capsule from a to b."""

    def __init__(self, a, b, r0, r1, flat=1.0):
        self.a, self.b, self.r0, self.r1 = Vector(a), Vector(b), r0, r1

    def dist(self, p):
        ab = self.b - self.a
        t = max(0.0, min(1.0, (p - self.a).dot(ab) / max(1e-9, ab.length_squared)))
        return (p - (self.a + ab * t)).length - (self.r0 + (self.r1 - self.r0) * t)

    def mesh(self, bm):
        n = max(2, int((self.b - self.a).length / (min(self.r0, self.r1) * 0.45)) + 1)
        for i in range(n + 1):
            t = i / n
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=self.r0 + (self.r1 - self.r0) * t, matrix=Matrix.Translation(self.a.lerp(self.b, t)))


class Ball:
    """An ellipsoid with radii r around c, turned by euler angles (degrees)."""

    def __init__(self, c, r, rot=(0, 0, 0)):
        self.c, self.r = Vector(c), Vector(r if hasattr(r, "__len__") else (r, r, r))
        self.m = Matrix.Rotation(math.radians(rot[2]), 3, "Z") @ Matrix.Rotation(math.radians(rot[1]), 3, "Y") @ Matrix.Rotation(math.radians(rot[0]), 3, "X")
        self.mi = self.m.transposed()

    def dist(self, p):
        q = self.mi @ (p - self.c)
        k = Vector((q.x / self.r.x, q.y / self.r.y, q.z / self.r.z))
        L = k.length
        return (L - 1) * (q.length / L if L > 1e-6 else min(self.r))

    def mesh(self, bm):
        mat = Matrix.Translation(self.c) @ self.m.to_4x4() @ Matrix.Diagonal((*self.r, 1))
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0, matrix=mat)


class Figure:
    def __init__(self, name, bones):
        """bones: {name: (parent or None, head, tail)} in model space."""
        self.name = name
        self.bones = bones
        self.groups = {}
        self.floor = 0.0  # the darkest occlusion may make the pieces added now
        self.pieces = []  # finished geometry: dicts of verts, faces, smooth, colour per vertex, weights per vertex

    def add(self, group, shape, colour, bone):
        self.groups.setdefault(group, []).append((shape, colour, bone))

    def fuse(self, group, voxel, tris, smooth=4, blend=0.018, colour_blend=0.006, bump=0.0, bump_scale=30, streak=None):
        """Fuse a group's volumes into one skin."""
        vols = self.groups.pop(group)
        bm = bmesh.new()
        for shape, _, _ in vols:
            shape.mesh(bm)
        me = bpy.data.meshes.new("tmp")
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new("tmp", me)
        bpy.context.scene.collection.objects.link(ob)
        m = ob.modifiers.new("r", "REMESH")
        m.mode = "VOXEL"
        m.voxel_size = voxel
        m = ob.modifiers.new("s", "SMOOTH")
        m.factor, m.iterations = 0.5, smooth
        dg = bpy.context.evaluated_depsgraph_get()
        count = sum(len(p.vertices) - 2 for p in ob.evaluated_get(dg).data.polygons)
        m = ob.modifiers.new("d", "DECIMATE")
        m.ratio = min(1.0, tris / max(1, count))
        dg = bpy.context.evaluated_depsgraph_get()
        out = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        bpy.data.objects.remove(ob)
        verts = [v.co.copy() for v in out.vertices]
        nors = [v.normal.copy() for v in out.vertices]
        faces = [tuple(p.vertices) for p in out.polygons]
        cols, weights = [], []
        for i, p in enumerate(verts):
            ds = [(s.dist(p), c, b) for s, c, b in vols]
            dmin = min(d for d, _, _ in ds)
            # colour: the nearest volume's, with a narrow blend at the seams
            acc, tot, uv = [0, 0, 0], 0, None
            best = min(ds, key=lambda e: e[0])
            for d, c, _ in ds:
                w = math.exp(-(d - dmin) / colour_blend)
                if w < 0.02 or self.kind_of(c) != self.kind_of(best[1]):
                    continue
                r = self.raw(c)
                for q in range(3):
                    acc[q] += r[q] * w
                tot += w
            col = [q / tot for q in acc]
            if streak:
                col = streak(p, nors[i], col, self.kind_of(best[1]))
            cols.append((self.kind_of(best[1]), col))
            per = {}
            for d, _, b in ds:
                per[b] = min(per.get(b, 9), d)
            ws = {b: math.exp(-(d - dmin) / blend) for b, d in per.items()}
            top = sorted(ws.items(), key=lambda e: -e[1])[:4]
            s = sum(w for _, w in top)
            weights.append({b: w / s for b, w in top if w / s > 0.01})
        if bump:
            for i, p in enumerate(verts):
                verts[i] = p + nors[i] * bump * (noise.noise(p * bump_scale) + 0.5 * noise.noise(p * bump_scale * 2.1))
        self.pieces.append({"v": verts, "f": faces, "smooth": True, "c": cols, "w": weights})

    @staticmethod
    def kind_of(c):
        return c[0] if isinstance(c, tuple) else "plain"

    @staticmethod
    def raw(c):
        """Three numbers for a colour: linear rgb, or its ramp position / brightness repeated."""
        return srgb(c) if isinstance(c, str) else (c[1],) * 3

    def piece(self, verts, faces, colour, bone, smooth=False, weights=None):
        """A hard piece: colour a hex/tuple or fn(point) -> colour; bone a name, or per-vertex weights."""
        f = colour if callable(colour) else (lambda p: colour)
        verts = [Vector(v) for v in verts]
        cols = [(self.kind_of(f(p)), list(self.raw(f(p)))) for p in verts]
        self.pieces.append({"v": verts, "f": faces, "smooth": smooth, "c": cols, "w": weights or [{bone: 1.0}] * len(verts), "floor": self.floor})

    # ---- ready-made pieces ----------------------------------------------------------------------------

    def bm_piece(self, bm, colour, bone, smooth=False, mat=None):
        if mat:
            bmesh.ops.transform(bm, matrix=mat, verts=bm.verts)
        bm.verts.index_update()
        vs = [v.co.copy() for v in bm.verts]
        fs = [tuple(v.index for v in f.verts) for f in bm.faces]
        bm.free()
        self.piece(vs, fs, colour, bone, smooth)

    def box(self, c, size, colour, bone, rot=(0, 0, 0), bevel=0.006):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((*size, 1)))
        if bevel:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(size) * 0.4), segments=1, profile=0.5, affect="EDGES")
        self.bm_piece(bm, colour, bone, mat=Matrix.Translation(c) @ Ball((0, 0, 0), 1, rot).m.to_4x4())

    def cone(self, base, tip, r, colour, bone, sides=6, flat=1.0, smooth=True, r1=0.0):
        """A cone (or taper) from base to tip, optionally flattened across."""
        base, tip = Vector(base), Vector(tip)
        d = tip - base
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r, radius2=max(1e-4, r1), depth=d.length)
        q = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
        self.bm_piece(bm, colour, bone, smooth, Matrix.Translation(base + d / 2) @ q @ Matrix.Diagonal((1, flat, 1, 1)))

    def ball(self, c, r, colour, bone, sub=2, rot=(0, 0, 0)):
        bm = bmesh.new()
        b = Ball(c, r, rot)
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0, matrix=Matrix.Translation(b.c) @ b.m.to_4x4() @ Matrix.Diagonal((*b.r, 1)))
        self.bm_piece(bm, colour, bone, True)

    def ring(self, c, profile, colour, bone, sides=14, rot=(0, 0, 0), squash=1.0):
        """A solid of revolution about z: profile [(radius, z), ...]."""
        m = Ball((0, 0, 0), 1, rot).m
        vs, fs = [], []
        for r, z in profile:
            for k in range(sides):
                a = k / sides * math.tau
                vs.append(Vector(c) + m @ Vector((math.cos(a) * r, math.sin(a) * r * squash, z)))
        for i in range(len(profile) - 1):
            for k in range(sides):
                j = (k + 1) % sides
                fs.append((i * sides + k, i * sides + j, (i + 1) * sides + j, (i + 1) * sides + k))
        self.piece(vs, fs, colour, bone, True)

    def sheet(self, fn, nu, nv, colour_out, colour_in, weight, thick=0.012):
        """Cloth: a grid fn(u, v) -> point (u, v in 0..1), two layers `thick` apart, weight(u, v) -> bone weights."""
        P = [[Vector(fn(i / nu, j / nv)) for i in range(nu + 1)] for j in range(nv + 1)]
        N = [[None] * (nu + 1) for _ in range(nv + 1)]
        for j in range(nv + 1):
            for i in range(nu + 1):
                du = P[j][min(nu, i + 1)] - P[j][max(0, i - 1)]
                dv = P[min(nv, j + 1)][i] - P[max(0, j - 1)][i]
                n = du.cross(dv)
                N[j][i] = n.normalized() if n.length > 1e-9 else Vector((0, 0, 1))
        idx = lambda i, j: j * (nu + 1) + i  # noqa
        W = [weight(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]
        for s, col in ((0.5, colour_out), (-0.5, colour_in)):
            vs = [P[j][i] + N[j][i] * thick * s for j in range(nv + 1) for i in range(nu + 1)]
            fs = []
            for j in range(nv):
                for i in range(nu):
                    q = (idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1))
                    fs.append(q if s > 0 else q[::-1])
            self.piece(vs, fs, col, None, True, W)
        # hem and side edges
        border = [(i, 0) for i in range(nu)] + [(nu, j) for j in range(nv)] + [(i, nv) for i in range(nu, 0, -1)] + [(0, j) for j in range(nv, 0, -1)]
        vs, fs, ws = [], [], []
        for k, (i, j) in enumerate(border):
            vs += [P[j][i] + N[j][i] * thick * 0.5, P[j][i] - N[j][i] * thick * 0.5]
            ws += [W[idx(i, j)]] * 2
        n = len(border)
        for k in range(n):
            a, b = k * 2, ((k + 1) % n) * 2
            fs.append((a, a + 1, b + 1, b))
        self.piece(vs, fs, colour_out, None, False, ws)

    def tufts(self, rng, points, colour, bone, length, r, droop=(0, 0, -0.3)):
        """Locks of fur: soft leaf shapes lying along the coat, at [(point, direction[, surface normal]), ...]."""
        self.floor = 0.82
        for q in points:
            p, d = Vector(q[0]), Vector(q[1]).normalized() + Vector(droop)
            d = (d + Vector((rng.gauss(0, 0.13), rng.gauss(0, 0.13), rng.gauss(0, 0.13)))).normalized()
            n = Vector(q[2]).normalized() if len(q) > 2 else d.cross(Vector((0.3, 1, 0.2))).normalized()
            side = d.cross(n).normalized()
            n = side.cross(d)
            L, w = length * rng.uniform(0.7, 1.25), r * rng.uniform(0.8, 1.2)
            c = colour(p) if callable(colour) else colour
            if isinstance(c, tuple):
                c = (c[0], max(0, min(1, c[1] + rng.uniform(-0.05, 0.05))))
            vs = [p - d * L * 0.3 - n * w * 0.9]
            for t, k, h in ((0.0, 0.5, 0.3), (0.32, 0.46, 0.34)):
                o = p + d * L * t
                vs += [o + side * w * k - n * w * 0.25, o + n * w * h, o - side * w * k - n * w * 0.25]
            vs.append(p + d * L * 0.85 - n * w * 0.15)
            fs = [(0, 2, 1), (0, 3, 2), (1, 2, 5, 4), (2, 3, 6, 5), (4, 5, 7), (5, 6, 7), (0, 1, 4, 7, 6, 3)]
            tone = c if not isinstance(c, tuple) else None
            root = p.copy()

            def shade(v, c=c, root=root, L=L):
                if isinstance(c, tuple):
                    return (c[0], min(1, c[1] + 0.07 * (v - root).length / L))  # paler tips
                return c
            self.piece(vs, fs, shade if tone is None else c, bone(p) if callable(bone) else bone, True)
        self.floor = 0.0

    # ---- finishing ------------------------------------------------------------------------------------

    def build(self, coll, ao_reach=0.4, ao_strength=0.75, rays=40):
        verts, faces, smooth, cols, weights, floors = [], [], [], [], [], []
        for q in self.pieces:
            o = len(verts)
            verts += q["v"]
            faces += [tuple(i + o for i in f) for f in q["f"]]
            smooth += [q["smooth"]] * len(q["f"])
            cols += q["c"]
            weights += q["w"]
            floors += [q.get("floor", 0.0)] * len(q["v"])
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(verts, [], faces)
        me.update()
        for p, s in zip(me.polygons, smooth):
            p.use_smooth = s
        # ambient occlusion, a ray fan from every vertex
        tree = BVHTree.FromPolygons(verts, faces)
        rng = random.Random(4)
        fan = []
        for k in range(rays):
            z = 1 - (k + 0.5) / rays * 0.94
            a = k * 2.39996
            s = math.sqrt(1 - z * z)
            fan.append(Vector((math.cos(a) * s, math.sin(a) * s, z)))
        ao = []
        for v in me.vertices:
            q = Vector((0, 0, 1)).rotation_difference(v.normal)
            o = v.co + v.normal * 0.004
            hit = 0.0
            for d in fan:
                w = q @ d
                h = tree.ray_cast(o, w, ao_reach)
                if h[0] is not None:
                    hit += 1 - h[3] / ao_reach
            sky = 0.86 + 0.14 * v.normal.z  # undersides a little darker
            ao.append(max(floors[v.index], 1 - ao_strength * hit / rays) * sky)
        # attributes: colour (or shade), and the recolouring mask in the UVs
        col = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        uv = me.uv_layers.new(name="UVMap")
        mask = []
        for i, (kind, c) in enumerate(cols):
            k = ao[i]
            if kind == "plain":
                col.data[i].color = (c[0] * k, c[1] * k, c[2] * k, 1)
                mask.append((0.0, 0.0))
            elif kind == "ramp":
                col.data[i].color = (k, k, k, 1)
                mask.append((max(0.0, min(1.0, c[0])), 1.0))
            else:
                kk = min(2.0, c[0]) * k * 0.5
                col.data[i].color = (kk, kk, kk, 1)
                mask.append((0.0, {"house": 2.0, "dark": 3.0, "eye": 4.0, "skin": 5.0}[kind]))
        for lp in me.loops:
            uv.data[lp.index].uv = mask[lp.vertex_index]
        self.cols, self.ao = cols, ao
        ob = bpy.data.objects.new(self.name, me)
        coll.objects.link(ob)
        # the skeleton
        arm = bpy.data.armatures.new(self.name + "Rig")
        rig = bpy.data.objects.new(self.name + "Rig", arm)
        coll.objects.link(rig)
        bpy.context.view_layer.objects.active = rig
        bpy.ops.object.mode_set(mode="EDIT")
        for b, (parent, head, tail) in self.bones.items():
            e = arm.edit_bones.new(f"{self.name}_{b}")
            e.head, e.tail = Vector(head), Vector(tail)
            if parent:
                e.parent = arm.edit_bones[f"{self.name}_{parent}"]
        bpy.ops.object.mode_set(mode="OBJECT")
        groups = {b: ob.vertex_groups.new(name=f"{self.name}_{b}") for b in self.bones}
        for i, w in enumerate(weights):
            for b, x in w.items():
                groups[b].add([i], x, "REPLACE")
        ob.parent = rig
        ob.modifiers.new("a", "ARMATURE").object = rig
        self.ob, self.rig = ob, rig
        return ob

    def show(self, ramp=None, house="#b3262a", dark="#5c1014", eye="#e0a62e", skin="#c48a64"):
        """Resolve the recolourable parts into a "Look" colour attribute, for rendering in Blender."""
        me = self.ob.data
        a = me.color_attributes.get("Look") or me.color_attributes.new("Look", "FLOAT_COLOR", "POINT")
        rc = [srgb(c) for c in ramp] if ramp else None
        flat = {"house": srgb(house), "dark": srgb(dark), "eye": srgb(eye), "skin": srgb(skin)}
        for i, (kind, c) in enumerate(self.cols):
            k = self.ao[i]
            if kind == "plain":
                v = c
            elif kind == "ramp":
                v = ramp_at(rc, c[0]) if rc else (0.5, 0.5, 0.5)
            else:
                v = tuple(x * c[0] for x in flat[kind])
            a.data[i].color = (*[x * k for x in v], 1)


def ramp_at(cols, t):
    return ramp(cols, t)
