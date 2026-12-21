"""Sculpt, rig and export the people of the Proving and its wild beasts (public/models/creatures.glb), and paint
their portraits for the interface (public/models/portraits/*.webp).

Run:  python3 tools/blender/creatures.py             (models and portraits)
      python3 tools/blender/creatures.py --preview   (a line-up instead of the export, in .cache/creatures.png)
      ... --only kael,wolf                           (just these, with --preview)

People face -y here (+z in the game) and stand about 1.4 units tall; beasts face +x.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import *  # noqa

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "public", "models")
CACHE = os.path.join(HERE, ".cache")

# ---- people ------------------------------------------------------------------------------------------

HIP, KNEE, SHO, NECK, HEAD = 0.72, 0.4, 1.12, 1.18, 1.3
SKIN = ["#d8a07c"]
TONE = ("skin", 1.0)  # townsfolk get their skin colour in the game


def person_bones(cape=False):
    b = {
        "body": (None, (0, 0, HIP), (0, 0, HIP + 0.12)),
        "torso": ("body", (0, 0, HIP + 0.1), (0, 0, SHO - 0.05)),
        "head": ("torso", (0, 0.01, NECK), (0, 0, NECK + 0.22)),
    }
    for s, n in ((1, "L"), (-1, "R")):  # +x is the figure's left
        b["arm" + n] = ("torso", (s * 0.165, 0.01, SHO), (s * 0.2, 0.015, 0.87))
        b["fore" + n] = ("arm" + n, (s * 0.2, 0.015, 0.87), (s * 0.215, -0.03, 0.64))
        b["leg" + n] = ("body", (s * 0.08, 0, HIP - 0.02), (s * 0.09, -0.01, KNEE))
        b["shin" + n] = ("leg" + n, (s * 0.09, -0.01, KNEE), (s * 0.095, 0.015, 0.06))
    if cape:
        b["cape1"] = ("torso", (0, 0.1, SHO + 0.02), (0, 0.17, 0.85))
        b["cape2"] = ("cape1", (0, 0.17, 0.85), (0, 0.21, 0.52))
        b["cape3"] = ("cape2", (0, 0.21, 0.52), (0, 0.24, 0.16))
    return b


def person_base(F, trousers, boots, sleeve, hands, skin, top, girth=1.0, wrap=None):
    """Legs, arms and trunk, fused into one body. Returns nothing; the head is made separately."""
    A = lambda *a: F.add("body", *a)  # noqa
    for s, n in ((1, "L"), (-1, "R")):
        hip, knee, ank = V(s * 0.078, 0, HIP), V(s * 0.09, -0.012, KNEE), V(s * 0.095, 0.02, 0.075)
        A(Limb(hip, knee, 0.074 * girth, 0.055), trousers, "leg" + n)
        A(Limb(knee, knee.lerp(ank, 0.35), 0.054, 0.057), trousers, "shin" + n)
        A(Limb(knee.lerp(ank, 0.3), ank, 0.06, 0.044), boots, "shin" + n)
        A(Limb(ank + V(0, 0.012, -0.035), ank + V(s * 0.012, -0.115, -0.045), 0.04, 0.032), boots, "shin" + n)
        A(Limb(knee.lerp(ank, 0.28) + V(0, 0, 0.0), knee.lerp(ank, 0.36), 0.064, 0.064), boots, "shin" + n)  # the boot's cuff
        sh, el, wr = V(s * 0.165, 0.01, SHO), V(s * 0.205, 0.02, 0.87), V(s * 0.215, -0.03, 0.665)
        A(Ball(sh + V(-s * 0.012, 0, -0.03), (0.06, 0.062, 0.062)), sleeve, "arm" + n)
        A(Limb(sh + V(0, 0, -0.03), el, 0.052, 0.042), sleeve, "arm" + n)
        A(Limb(el, el.lerp(wr, 0.5), 0.043, 0.04), sleeve, "fore" + n)
        A(Limb(el.lerp(wr, 0.45), wr, 0.041, 0.034), wrap or sleeve, "fore" + n)
        A(Ball(wr + V(0, -0.012, -0.045), (0.024, 0.034, 0.046)), hands, "fore" + n)
        A(Limb(wr + V(0, -0.03, -0.02), wr + V(-s * 0.014, -0.05, -0.05), 0.013, 0.011), hands, "fore" + n)
    A(Ball((0, 0.0, HIP + 0.01), (0.125 * girth, 0.092 * girth, 0.085)), trousers, "body")
    A(Limb((0, 0, HIP + 0.09), (0, 0, HIP + 0.16), 0.1 * girth, 0.108 * girth), top, "torso")
    A(Ball((0, 0.005, 1.0), (0.152 * girth, 0.105 * girth, 0.16)), top, "torso")
    A(Limb((-0.1, 0.012, SHO - 0.024), (0.1, 0.012, SHO - 0.024), 0.066, 0.066), top, "torso")
    for s in (-1, 1):
        A(Limb((s * 0.03, 0.018, SHO + 0.045), (s * 0.13, 0.014, SHO - 0.008), 0.034, 0.048), top, "torso")
    A(Limb((0, 0.012, SHO), (0, 0.0, NECK + 0.03), 0.05, 0.043), skin, "torso")


def face(F, skin, hair=None, beard=None, eye="#2a1a10", age=0.0, long_hair=False):
    """A head with a brow, nose, cheekbones, jaw, ears and eyes."""
    A = lambda *a: F.add("head", *a)  # noqa
    z = HEAD
    A(Ball((0, 0.008, z + 0.012), (0.074, 0.09, 0.088)), skin, "head")
    A(Ball((0, -0.03, z - 0.038), (0.058, 0.058, 0.062)), skin, "head")
    A(Ball((0, -0.066, z - 0.084), (0.028, 0.024, 0.02)), skin, "head")  # chin
    A(Limb((0, 0.008, z - 0.13), (0, 0.005, z - 0.04), 0.044, 0.046), skin, "head")
    A(Limb((0, -0.082, z + 0.016), (0, -0.104, z - 0.028), 0.0085, 0.0145), skin, "head")  # nose
    for s in (-1, 1):
        A(Limb((s * 0.012, -0.078, z + 0.03), (s * 0.05, -0.058, z + 0.028), 0.013, 0.011), skin, "head")  # brow
        A(Ball((s * 0.043, -0.052, z - 0.022), (0.02, 0.02, 0.017)), skin, "head")
        A(Ball((s * 0.075, 0.01, z - 0.008), (0.01, 0.02, 0.028)), skin, "head")
        F.ball((s * 0.03, -0.0755, z + 0.008), (0.0125, 0.009, 0.0085), "#e8e0d4", "head", 1)
        F.ball((s * 0.03, -0.083, z + 0.008), (0.0058, 0.0035, 0.0062), eye, "head", 1)
        F.box((s * 0.031, -0.086, z + 0.032), (0.034, 0.008, 0.007), hair or "#3a2a20", "head", rot=(0, s * 6, s * -14), bevel=0.002)
    F.box((0, -0.0885, z - 0.056), (0.032, 0.006, 0.0055), "#8a4a3c", "head", bevel=0.002)
    if hair:
        A(Ball((0, 0.026, z + 0.036), (0.083, 0.088, 0.08)), hair, "head")
        A(Ball((0, 0.06, z - 0.01), (0.072, 0.05, 0.075)), hair, "head")
        for s in (-1, 1):
            A(Limb((s * 0.068, -0.012, z + 0.05), (s * 0.07, 0.012, z - 0.03), 0.02, 0.012), hair, "head")
        A(Limb((-0.045, -0.052, z + 0.082), (0.05, -0.05, z + 0.078), 0.022, 0.018), hair, "head")
        if long_hair:
            A(Limb((0, 0.075, z - 0.02), (0.01, 0.1, z - 0.2), 0.06, 0.035), hair, "head")
    if beard:
        A(Ball((0, -0.045, z - 0.075), (0.052, 0.05, 0.042)), beard, "head")
        A(Limb((-0.024, -0.09, z - 0.044), (0.024, -0.09, z - 0.044), 0.008, 0.008), beard, "head")


def cloak(F, out, lining, length=0.94, width=1.0, folds=7, seed=0, top=SHO + 0.045, flare=1.0):
    """A long cloak from the shoulders, open in front, hanging in folds."""
    def fn(u, v):
        a = (u - 0.5) * math.radians(238) * width  # 0 at the back
        a *= 1 - 0.16 * v
        r = 0.105 + 0.1 * min(1, v * 5) ** 0.6 + 0.125 * v * flare
        f = math.sin(u * folds * math.tau + seed) * 0.022 * v ** 0.7 + math.sin(u * folds * 2.3 * math.tau + seed * 2) * 0.008 * v
        r += f
        z = top - length * v - 0.055 * min(1, v * 6) * abs(math.sin(a)) ** 2 + 0.03 * math.sin(u * 9 + seed) * v
        return V(math.sin(a) * r * 1.12, math.cos(a) * r * 0.98 + 0.018, z)

    def weight(u, v):
        s = math.sin((u - 0.5) * math.radians(238))
        k = max(0.0, 1 - v * 7)
        w1, w2, w3 = max(0, 1 - abs(v - 0.2) * 3), max(0, 1 - abs(v - 0.55) * 3), max(0, min(1, (v - 0.5) * 2.4))
        t = w1 + w2 + w3 + 1e-6
        return {"torso": k + 1e-4, "cape1": (1 - k) * w1 / t, "cape2": (1 - k) * w2 / t, "cape3": (1 - k) * w3 / t}
    F.sheet(fn, 40, 16, out, lining, weight)


def skirt_r(z, z0, z1, r0, r1):
    """How far a skirt stands out at height z, for cloth laid over it."""
    v = max(0.0, (z0 - z) / (z0 - z1))
    return r0 + (r1 - r0) * v ** 0.6 + 0.012 * min(1, v * 6) + 0.012 * v + 0.008


def skirt(F, z0, z1, r0, r1, colour, folds=9, lining="#2a2220", split=0.0, seed=0.0, squash=0.8):
    def fn(u, v):
        a = u * math.tau
        r = r0 + (r1 - r0) * v ** 0.6 + 0.012 * min(1, v * 6) + math.sin(a * folds + seed) * 0.012 * v
        return V(math.sin(a) * r, math.cos(a) * r * squash, z0 + (z1 - z0) * v + 0.008 * math.sin(a * 5 + seed) * v)

    def weight(u, v):
        s = math.sin(u * math.tau)
        k = min(1.0, v * 1.1)
        return {"body": 1 - 0.75 * k, "legL": 0.75 * k * (0.5 + 0.5 * s), "legR": 0.75 * k * (0.5 - 0.5 * s)}
    F.sheet(fn, 32, 6, colour, lining, weight, thick=0.008)


def placket(F, colour, w):
    """The strip of shirt showing down an open vest."""
    def fn(u, v):
        a = (u - 0.5) * w * (1.3 - 0.6 * v)
        z = 1.1 - 0.3 * v
        r = 0.112 + 0.012 * math.sin(math.pi * (0.15 + 0.7 * v))
        return V(math.sin(a) * r * 1.4, -math.cos(a) * r + 0.004, z)
    F.sheet(fn, 6, 8, colour, colour, lambda u, v: {"torso": 1.0}, thick=0.01)


def belt(F, colour, z=HIP + 0.085, r=0.118, buckle="#c89a3c"):
    F.ring((0, 0, z), [(r, -0.022), (r + 0.007, -0.018), (r + 0.007, 0.018), (r, 0.022)], colour, "torso", 20, squash=0.84)
    F.box((0, -(r + 0.006) * 0.84, z), (0.045, 0.012, 0.04), buckle, "torso", bevel=0.006)


def cloth_noise(p, n, col, kind):
    k = 1 + 0.1 * noise.noise(p * 24) + 0.05 * noise.noise(p * 70)
    return [c * k for c in col]


def make_kael():
    F = Figure("kael", person_bones(cape=True))
    rng = random.Random(3)
    leather, dark = "#6a4630", "#2c2422"
    person_base(F, "#4a3c36", "#56392a", "#5a4038", "#b07a58", SKIN[0], "#4a3a36", wrap=leather)
    F.fuse("body", 0.0085, 3000, bump=0.0015, bump_scale=40, streak=cloth_noise)
    # leather cuirass, laced down the front, a crimson sash, belts and a skirted hem
    A = lambda *a: F.add("vest", *a)  # noqa
    A(Ball((0, 0.0, 0.985), (0.163, 0.116, 0.145)), leather, "torso")
    A(Limb((0, 0, HIP + 0.1), (0, 0, HIP + 0.2), 0.112, 0.12), leather, "torso")
    for s in (-1, 1):
        A(Limb((s * 0.085, -0.045, 1.09), (s * 0.09, 0.05, 1.1), 0.036, 0.036), "#5a3c2a", "torso")
    F.fuse("vest", 0.0085, 1100, smooth=5, streak=cloth_noise)
    for k in range(4):
        F.box((0, -0.121 + 0.001 * k, 0.9 + k * 0.045), (0.06, 0.008, 0.01), "#1e1614", "torso", rot=(0, 24 if k % 2 else -24, 0), bevel=0.002)

    def sash(u, v):
        a = (u - 0.5) * 3.0
        z = 0.86 + 0.24 * (0.5 + 0.5 * math.sin(a * 0.98)) + (v - 0.5) * 0.075
        r = 0.171 - 0.03 * abs(z - 0.99)
        return V(math.sin(a) * r * 1.0, -math.cos(a) * r * 0.76, z)
    F.sheet(sash, 18, 3, ("house", 0.95), ("dark", 0.8), lambda u, v: {"torso": 1.0}, thick=0.01)
    belt(F, "#2e1e16", r=0.127)
    skirt(F, HIP + 0.075, HIP - 0.17, 0.125, 0.172, "#3e2a20", folds=11)
    for s in (-1, 1):  # pouches, bracers' straps
        F.box((s * 0.125, -0.05, HIP + 0.045), (0.05, 0.035, 0.06), "#5a3c28", "body", rot=(0, 0, s * 40), bevel=0.01)
    for s, n in ((1, "L"), (-1, "R")):
        for k in range(3):
            F.ring((s * (0.2075 + k * 0.0027), -0.005 - k * 0.012, 0.79 - k * 0.045), [(0.041, -0.006), (0.045, 0), (0.041, 0.006)], "#241812", "fore" + n, 10)
        F.ring((s * 0.092, 0.0, 0.3), [(0.062, -0.008), (0.067, 0), (0.062, 0.008)], "#241812", "shin" + n, 12)
    face(F, SKIN[0], hair="#2a1a12", eye="#6a4a1a")
    F.fuse("head", 0.0052, 1900, smooth=3, blend=0.01, colour_blend=0.0025)
    cloak(F, "#5a2433", ("house", 0.7), length=0.98, folds=6, seed=0.7)
    # the wolf pelt: a hood drawn up over the head, the muzzle above the brow, ears, fur across the shoulders
    fur, pale, deep = "#8d857e", "#c2b8aa", "#4e4844"
    P = lambda *a: F.add("pelt", *a)  # noqa
    z = HEAD
    for k in range(11):  # arcs of the hood behind the face opening
        a = math.radians(-105 + k * 21)
        P(Limb((math.sin(a) * 0.088, 0.0, z + 0.02 + math.cos(a) * 0.092), (math.sin(a) * 0.075, 0.075, z + 0.02 + math.cos(a) * 0.066), 0.026, 0.03), fur, "head")
    P(Ball((0, 0.075, z + 0.02), (0.085, 0.05, 0.095)), fur, "head")
    P(Limb((0, 0.08, z - 0.02), (0, 0.1, SHO + 0.05), 0.06, 0.075), fur, "head")
    P(Ball((0, 0.0, z + 0.108), (0.07, 0.085, 0.036)), fur, "head")
    P(Limb((0, -0.045, z + 0.118), (0, -0.142, z + 0.1), 0.042, 0.023), pale, "head")  # muzzle
    P(Ball((0, -0.052, z + 0.137), (0.055, 0.042, 0.024)), fur, "head")
    P(Ball((0, -0.166, z + 0.106), (0.014, 0.011, 0.011)), "#16110f", "head")
    F.fuse("pelt", 0.0065, 1700, smooth=3, blend=0.012, bump=0.004, bump_scale=60, streak=cloth_noise)
    for s in (-1, 1):
        F.cone((s * 0.056, 0.02, z + 0.12), (s * 0.082, 0.032, z + 0.215), 0.034, deep, "head", sides=6, flat=0.55)
        F.cone((s * 0.057, 0.008, z + 0.125), (s * 0.08, 0.022, z + 0.195), 0.021, "#8a7468", "head", sides=5, flat=0.4)
        F.ball((s * 0.036, -0.078, z + 0.139), (0.008, 0.007, 0.006), "#c8922c", "head", 1)
        F.cone((s * 0.014, -0.146, z + 0.093), (s * 0.015, -0.149, z + 0.07), 0.005, "#efe6d2", "head", sides=4)
    # the mantle: rows of locks over the shoulders
    pts = []
    for ring_, (r, zz) in enumerate(((0.13, 1.17), (0.16, 1.145), (0.19, 1.115), (0.21, 1.08))):
        n = 34 + ring_ * 8
        for k in range(n):
            a = k / n * math.tau + ring_ * 0.4
            if abs(math.atan2(math.sin(a - math.pi), math.cos(a - math.pi))) < 0.5 and ring_ > 1:
                continue  # open at the throat
            x, y = math.sin(a), math.cos(a)
            drop = 0.05 * abs(x) ** 2
            pts.append((V(x * r * 1.12, y * r * 0.72 + 0.015, zz - drop), V(x * 0.7, y * 0.7, -1), V(x, y, 0.9)))
    F.tufts(rng, pts, lambda p: rng.choice([fur, pale, "#756d66", "#a59b8f", deep]), "torso", 0.105, 0.024)
    G = lambda *a: F.add("mantle", *a)  # noqa
    G(Limb((-0.13, 0.02, 1.12), (0.13, 0.02, 1.12), 0.07, 0.07), "#5a5450", "torso")
    G(Ball((0, 0.05, 1.13), (0.17, 0.085, 0.055)), "#5a5450", "torso")
    F.fuse("mantle", 0.012, 500, bump=0.006, bump_scale=45)
    # the sickle: a wrapped haft and a long hooked blade, gripped in the right hand
    hx, hy, hz = -0.215, -0.045, 0.62
    F.cone((hx, hy + 0.1, hz - 0.012), (hx, hy - 0.16, hz + 0.02), 0.0125, "#4a2e1c", "foreR", sides=8, r1=0.0125)
    F.ring((hx, hy - 0.165, hz + 0.02), [(0.016, -0.012), (0.02, 0), (0.016, 0.012)], "#a87c34", "foreR", 10, rot=(90, 0, 0))
    vs, fs = [], []
    N = 16
    for i in range(N + 1):
        t = i / N
        a = -0.45 + t * 3.35
        r = 0.175 - 0.015 * t
        cy, cz = hy - 0.17 - 0.03, hz + 0.175
        w = 0.034 * math.sin(math.pi * min(1, 0.22 + t * 0.78)) + 0.002
        for rr, xx in ((r, 0.0), (r - w * 0.35, 0.0055), (r - w, 0.0), (r - w * 0.35, -0.0055)):
            vs.append(V(hx + xx, cy + math.sin(a) * -rr * 0.95, cz - math.cos(a) * rr))
    for i in range(N):
        for k in range(4):
            j = (k + 1) % 4
            fs.append((i * 4 + k, i * 4 + j, i * 4 + 4 + j, i * 4 + 4 + k))
    F.piece(vs, fs, lambda p: "#b8bec8" if noise.noise(p * 30) < 0.25 else "#dfe4ea", "foreR")
    # a short sword sheathed at the left hip
    F.cone((0.14, -0.01, HIP + 0.06), (0.2, 0.12, HIP - 0.3), 0.024, "#2a1c16", "body", sides=6, flat=0.45, r1=0.014)
    F.cone((0.135, -0.022, HIP + 0.085), (0.118, -0.06, HIP + 0.17), 0.013, "#5a3a24", "body", sides=6, r1=0.012)
    F.box((0.1365, -0.018, HIP + 0.078), (0.075, 0.018, 0.016), "#a87c34", "body", rot=(-20, 10, 0), bevel=0.004)
    F.ball((0.116, -0.065, HIP + 0.178), 0.017, "#a87c34", "body", 1)
    return F


def make_guard():
    F = Figure("guard", person_bones(cape=True))
    steel, steel_d, leather = "#a4a8ae", "#767a82", "#4a3020"
    person_base(F, "#3a2e28", "#4a3020", ("dark", 1.3), "#4a3020", TONE, ("dark", 1.2), wrap=steel_d)
    F.fuse("body", 0.0085, 2800, bump=0.001, streak=cloth_noise)
    A = lambda *a: F.add("plate", *a)  # noqa
    A(Ball((0, -0.002, 0.99), (0.168, 0.124, 0.148)), steel, "torso")
    A(Limb((0, 0, HIP + 0.12), (0, 0, HIP + 0.19), 0.115, 0.125), steel, "torso")
    for s in (-1, 1):
        A(Ball((s * 0.062, -0.086, 1.035), (0.062, 0.034, 0.05)), steel, "torso")
    F.fuse("plate", 0.008, 1100, smooth=4)
    F.ring((0, -0.004, HIP + 0.1), [(0.12, -0.012), (0.133, 0.0), (0.12, 0.014)], "#b08a3a", "torso", 20, squash=0.84)
    for s, n in ((1, "L"), (-1, "R")):
        for k in range(3):  # layered shoulder plates
            F.ring((s * (0.166 + k * 0.013), 0.01, SHO - 0.004 - k * 0.03), [(0.0, 0.05 - k * 0.01), (0.05, 0.036), (0.076, 0.0), (0.074, -0.012)], steel if k % 2 == 0 else "#8c9098", "arm" + n, 12, rot=(0, s * 24, 0))
        F.ring((s * 0.09, -0.004, 0.24), [(0.05, -0.12), (0.054, -0.06), (0.063, 0.06), (0.06, 0.1)], steel_d, "shin" + n, 12)  # greaves
        F.ball((s * 0.09, -0.05, KNEE), (0.04, 0.026, 0.044), steel, "shin" + n, 2)
    skirt(F, HIP + 0.09, HIP - 0.08, 0.108, 0.136, ("house", 0.9), folds=0)
    for k in range(18):  # a kilt of studded leather straps
        a = k / 18 * math.tau
        x, y = math.sin(a), math.cos(a)
        F.box((x * 0.158, y * 0.13, HIP - 0.035), (0.044, 0.01, 0.2), leather, "body" if abs(x) < 0.4 else ("legL" if x > 0 else "legR"), rot=(math.degrees(-0.16 * y), math.degrees(-0.16 * -x), -math.degrees(a)), bevel=0.003)
        F.ball((x * 0.172, y * 0.143, HIP - 0.115), 0.009, "#b08a3a", "body" if abs(x) < 0.4 else ("legL" if x > 0 else "legR"), 1)
    face(F, TONE, hair="#2a1c14")
    F.fuse("head", 0.0055, 1500, smooth=3, blend=0.01, colour_blend=0.0025)
    z = HEAD
    F.ring((0, 0.008, z + 0.03), [(0.094, -0.012), (0.096, 0.0), (0.092, 0.035), (0.075, 0.075), (0.045, 0.1), (0.0, 0.112)], steel, "head", 18, squash=1.12)
    F.ring((0, 0.008, z + 0.02), [(0.097, -0.012), (0.104, -0.004), (0.104, 0.008), (0.097, 0.014)], "#b08a3a", "head", 18, squash=1.12)
    F.box((0, -0.104, z - 0.002), (0.016, 0.012, 0.062), steel, "head", bevel=0.004)
    for s in (-1, 1):
        F.box((s * 0.079, -0.032, z - 0.045), (0.012, 0.062, 0.1), steel, "head", rot=(8, 0, s * -14), bevel=0.005)
    F.box((0, 0.098, z - 0.04), (0.12, 0.014, 0.075), steel, "head", rot=(-24, 0, 0), bevel=0.006)

    def crest(u, v):
        a = math.radians(-58 + u * 170)
        r = 0.112 + 0.075 * v * (0.75 + 0.25 * math.sin(u * math.pi))
        return V(math.sin(u * 60) * 0.004, -math.cos(a + math.pi / 2 - math.pi / 2) * 0 + math.sin(a) * r * 1.12 + 0.008, z + 0.03 + math.cos(a) * r)
    F.sheet(crest, 22, 3, ("house", 1.15), ("house", 1.15), lambda u, v: {"head": 1.0}, thick=0.034)
    cloak(F, ("house", 0.85), ("dark", 0.9), length=0.78, width=0.72, folds=5, seed=2.0)
    # a tall spear in the right hand, a round shield on the left arm
    F.cone((-0.225, -0.07, 0.02), (-0.225, -0.07, 1.86), 0.0135, "#6a4a2c", "foreR", sides=7, r1=0.012)
    F.cone((-0.225, -0.07, 1.86), (-0.225, -0.07, 2.08), 0.034, "#cfd4da", "foreR", sides=4, flat=0.35)
    F.ring((-0.225, -0.07, 1.84), [(0.014, -0.03), (0.022, 0), (0.014, 0.03)], "#b08a3a", "foreR", 8)
    c = V(0.268, -0.05, 0.8)
    F.ring(c, [(0.225, -0.012), (0.232, 0.0), (0.215, 0.012), (0.212, 0.01), (0.12, 0.036), (0.05, 0.045)], lambda p: "#b08a3a" if (p - c).length > 0.213 else ("house", 1.0), "foreL", 28, rot=(0, 78, -18))
    F.ring(c, [(0.224, -0.012), (0.0, 0.02)], "#5a4028", "foreL", 28, rot=(0, 78, -18))
    F.ring(c, [(0.056, 0.038), (0.05, 0.056), (0.028, 0.072), (0.0, 0.078)], "#cfae62", "foreL", 14, rot=(0, 78, -18))
    return F


def make_villager(name, woman):
    F = Figure(name, person_bones())
    linen = "#d8cbb0"
    if woman:
        person_base(F, "#5a4636", "#4a3222", linen, TONE, TONE, ("house", 0.9), girth=0.94)
    else:
        person_base(F, "#5a4c3a", "#4a3222", linen, TONE, TONE, ("house", 0.8))
    F.fuse("body", 0.0085, 2600, bump=0.0015, streak=cloth_noise)
    if woman:
        skirt(F, HIP + 0.1, 0.07, 0.104, 0.235, ("house", 0.85), folds=10, seed=1.0, squash=0.95)

        def apron(u, v):
            a = (u - 0.5) * 1.5
            z = HIP + 0.1 - 0.5 * v
            r = skirt_r(z, HIP + 0.1, 0.07, 0.104, 0.235)
            return V(math.sin(a) * r, -math.cos(a) * r * 0.95, z)
        F.sheet(apron, 10, 6, "#e6dcc6", "#c8bca4", lambda u, v: {"body": 1 - 0.7 * v, "legL": 0.7 * v * (u), "legR": 0.7 * v * (1 - u)}, thick=0.008)
        face(F, TONE, hair="#5a3218", long_hair=True)
        F.add("head", Ball((0, 0.035, HEAD + 0.035), (0.09, 0.09, 0.088)), ("dark", 1.5), "head")
        F.add("head", Limb((0, 0.09, HEAD - 0.03), (0, 0.1, HEAD - 0.12), 0.04, 0.012), ("dark", 1.5), "head")
        # a basket on the left arm
        F.ring((0.265, -0.1, 0.66), [(0.0, -0.06), (0.075, -0.06), (0.1, 0.03), (0.104, 0.036), (0.09, 0.03), (0.0, 0.01)], "#9a7440", "foreL", 14)
        for k in range(6):
            a = k * 1.05
            F.ball((0.265 + math.cos(a) * 0.05, -0.1 + math.sin(a) * 0.05, 0.69), 0.03, ["#b8362a", "#d88a2a", "#8a9a34"][k % 3], "foreL", 1)
    else:
        A = lambda *a: F.add("vest", *a)  # noqa
        A(Ball((0, 0.003, 0.98), (0.162, 0.114, 0.15)), ("house", 0.8), "torso")
        A(Limb((0, 0, HIP + 0.06), (0, 0, HIP + 0.2), 0.12, 0.118), ("house", 0.8), "torso")
        F.fuse("vest", 0.0085, 900, streak=cloth_noise)
        placket(F, linen, 0.24)
        skirt(F, HIP + 0.08, HIP - 0.12, 0.122, 0.16, ("house", 0.75), folds=8)
        face(F, TONE, hair="#1c1410", beard="#241812")
        F.add("head", Ball((0, 0.02, HEAD + 0.075), (0.09, 0.1, 0.045)), ("dark", 1.4), "head")
    F.fuse("head", 0.0055, 1600, smooth=3, blend=0.01, colour_blend=0.0025)
    belt(F, "#4a3222", r=0.114 if woman else 0.128)
    return F


def make_farmer():
    F = Figure("farmer", person_bones())
    linen = "#cdbd98"
    person_base(F, "#6a5638", "#4a3424", linen, TONE, TONE, ("house", 0.7), girth=1.05, wrap=TONE)
    F.fuse("body", 0.0085, 2600, bump=0.0015, streak=cloth_noise)
    skirt(F, HIP + 0.09, HIP - 0.14, 0.126, 0.168, linen, folds=8)
    A = lambda *a: F.add("vest", *a)  # noqa
    A(Ball((0, 0.012, 0.985), (0.162, 0.112, 0.15)), ("house", 0.7), "torso")
    F.fuse("vest", 0.0085, 700, streak=cloth_noise)
    placket(F, linen, 0.5)
    belt(F, "#4a3222", r=0.13)
    face(F, TONE, hair="#8a7a68", beard="#a89a86")
    F.fuse("head", 0.0055, 1500, smooth=3, blend=0.01, colour_blend=0.0025)
    z = HEAD + 0.055
    straw = lambda p: "#d8b45e" if math.sin(math.atan2(p.y, p.x) * 40 + p.length * 90) > 0 else "#c49c48"  # noqa
    F.ring((0, 0.01, z), [(0.09, 0.012), (0.17, 0.0), (0.225, -0.022), (0.228, -0.03), (0.17, -0.01), (0.08, 0.0)], straw, "head", 30, rot=(-5, 0, 0))
    F.ring((0, 0.01, z), [(0.1, 0.004), (0.096, 0.05), (0.08, 0.085), (0.0, 0.098)], straw, "head", 22, rot=(-5, 0, 0))
    F.ring((0, 0.01, z), [(0.1, 0.008), (0.104, 0.012), (0.1, 0.034), (0.096, 0.036)], ("house", 0.9), "head", 22, rot=(-5, 0, 0))
    # a hay fork
    F.cone((-0.225, -0.06, 0.1), (-0.225, -0.06, 1.5), 0.012, "#7a5a36", "foreR", sides=6, r1=0.011)
    for s in (-1, 0, 1):
        F.cone((-0.225 + s * 0.012, -0.06, 1.48), (-0.225 + s * 0.05, -0.075, 1.72), 0.008, "#8a8c90", "foreR", sides=4, r1=0.003)
    return F


def make_noble():
    F = Figure("noble", person_bones(cape=True))
    ivory = "#e6dcc8"
    person_base(F, "#3a2e2a", "#3a2418", ivory, TONE, TONE, ("house", 0.8))
    F.fuse("body", 0.0085, 2500, bump=0.001, streak=cloth_noise)
    skirt(F, HIP + 0.1, 0.09, 0.118, 0.215, ("house", 0.8), folds=9, seed=0.5, squash=0.92)
    # gold hem, and a sash of the house's dark colour
    F.ring((0, 0, 0.115), [(0.236, -0.014), (0.243, 0), (0.234, 0.014)], "#c89a3c", "body", 32, squash=0.92)

    def stole(u, v):
        a = (u - 0.5) * 0.55
        z = 1.1 - 0.93 * v
        r = skirt_r(z, HIP + 0.1, 0.09, 0.118, 0.215) if z < HIP + 0.1 else 0.128
        return V(math.sin(a) * r, -math.cos(a) * r * 0.92, z)
    F.sheet(stole, 4, 14, ("dark", 1.2), ("dark", 0.8), lambda u, v: {"torso": max(0, 1 - v * 2.2), "body": min(1, v * 2.2)}, thick=0.008)
    belt(F, "#c89a3c", r=0.124, buckle="#e8c86a")
    face(F, TONE, hair="#9a9088", beard="#b0a698")
    F.fuse("head", 0.0055, 1600, smooth=3, blend=0.01, colour_blend=0.0025)
    for s in (-1, 1):  # a golden laurel
        for k in range(8):
            a = 0.35 + k * 0.33
            p = V(s * math.sin(a) * 0.088, -math.cos(a) * 0.098 + 0.02, HEAD + 0.065 + 0.012 * math.sin(k * 2))
            F.cone(p, p + V(s * math.sin(a + 0.9) * 0.04, -math.cos(a + 0.9) * 0.04, 0.022), 0.011, "#e2b84c", "head", sides=4, flat=0.4)
    cloak(F, ("house", 0.6), ivory, length=1.0, width=0.86, folds=6, seed=1.2)
    F.ring((0, 0.02, SHO + 0.035), [(0.09, -0.03), (0.125, -0.012), (0.1, 0.03), (0.075, 0.035)], ivory, "torso", 20, squash=0.85)
    return F


# ---- beasts ------------------------------------------------------------------------------------------

RAMPS = {
    "boar": ("boar", ["#1c1210", "#382420", "#58392a", "#7a5238", "#9c7048", "#bd9464"]),
    "ashhog": ("boar", ["#0a080a", "#161216", "#262024", "#3a2c2a", "#8a4422", "#f07c2a"]),
    "wolf": ("wolf", ["#17161c", "#2c2a30", "#4a4648", "#6c6662", "#958c82", "#c4b8a8"]),
    "frostwolf": ("wolf", ["#364254", "#566678", "#7e8fa2", "#a8b6c4", "#d0dae2", "#f2f6f8"]),
    "lynx": ("lynx", ["#2a1a12", "#50341f", "#7c5230", "#a47844", "#c89e66", "#eacfa0"]),
    "sandlynx": ("lynx", ["#4a2a16", "#74441f", "#a0662e", "#c88a40", "#e4b060", "#f8dca0"]),
    "bear": ("bear", ["#120c0a", "#261a16", "#402a20", "#5c3e2c", "#7a563c", "#9a7450"]),
    "snowbear": ("bear", ["#6a6a74", "#8e8e96", "#b0b0b4", "#ccccca", "#e4e2dc", "#f8f6f0"]),
    "ram": ("ram", ["#5a5048", "#7e7468", "#a4988a", "#c6bbaa", "#e0d6c6", "#f4eee2"]),
    "scorpion": ("scorpion", ["#1a0c0a", "#3a1812", "#5e281a", "#8a4024", "#b4622e", "#d88c44"]),
    "cinderscorp": ("scorpion", ["#0a080c", "#19141a", "#2a2026", "#46292a", "#7a3a24", "#d06a28"]),
}


def fur(p, n, col, kind):
    if kind != "ramp":
        return col
    # pale belly, dark back, broken by streaks running along the coat
    t = col[0] + 0.07 * noise.noise(V(p.x * 9, p.y * 26, p.z * 26)) + 0.06 * noise.noise(V(p.x * 22, p.y * 60, p.z * 60))
    return [max(0.02, min(0.98, t))] * 3


def quad_bones(B):
    """Bones of a four-footed beast from its joints: dict of name -> point (left side; mirrored)."""
    b = {
        "body": (None, B["mid"], B["mid"] + V(0.12, 0, 0)),
        "neck": ("body", B["neck"], B["skull"]),
        "head": ("neck", B["skull"], B["nose"]),
        "tail": ("body", B["tail"], B["tail2"]),
        "tail2": ("tail", B["tail2"], B["tail3"]),
    }
    for s, n in ((1, "L"), (-1, "R")):
        m = lambda p: V(p.x, -p.y if s < 0 else p.y, p.z)  # noqa
        for e in ("f", "h"):
            b[f"{e}{n}"] = ("body", m(B[e + "0"]), m(B[e + "1"]))
            b[f"{e}{n}2"] = (f"{e}{n}", m(B[e + "1"]), m(B[e + "3"]))
    return b


def quad_legs(F, B, w, tone, paw):
    """Four legs from joints f0..f3 / h0..h3 (hip, knee, hock, ankle) with widths w."""
    for s, n in ((1, "L"), (-1, "R")):
        m = lambda p: V(p.x, -p.y if s < 0 else p.y, p.z)  # noqa
        for e in ("f", "h"):
            j = [m(B[f"{e}{k}"]) for k in range(4)]
            k = w * (1.0 if e == "f" else 1.12)
            F.add("body", Limb(j[0], j[1], k * 1.75, k * 1.0), ("ramp", tone), f"{e}{n}")
            F.add("body", Limb(j[1], j[2], k * 0.95, k * 0.62), ("ramp", tone - 0.06), f"{e}{n}2")
            F.add("body", Limb(j[2], j[3], k * 0.62, k * 0.6), ("ramp", tone - 0.12), f"{e}{n}2")
            if paw == "hoof":
                F.cone(j[3] + V(0.02, 0, -0.005), V(j[3].x + 0.03, j[3].y, 0.0), k * 0.72, "#241c18", f"{e}{n}2", sides=7, r1=k * 0.95)
            else:
                F.add("body", Ball((j[3].x + k * 0.85, j[3].y, k * 0.62), (k * 1.5, k * 1.02, k * 0.66)), ("ramp", tone - 0.12), f"{e}{n}2")
                for c in (-1, 0, 1):
                    q = V(j[3].x + k * 2.1, j[3].y + c * k * 0.55, k * 0.45)
                    F.cone(q, q + V(k * 0.5, 0, -k * 0.35), k * 0.18, "#1c1614", f"{e}{n}2", sides=4)


def eye(F, p, r, colour="#d8a02c", bone="head"):
    for s in (1, -1):
        c = V(p[0], p[1] * s, p[2])
        F.ball(c, (r, r * 0.8, r), "#120c0a", bone, 2)
        F.ball(c + V(r * 0.32, s * r * 0.34, r * 0.05), (r * 0.72, r * 0.62, r * 0.72), ("eye", 1.0) if colour == "eye" else colour, bone, 1)
        F.ball(c + V(r * 0.72, s * r * 0.72, r * 0.05), (r * 0.36, r * 0.36, r * 0.5), "#080606", bone, 1)


def body_locks(F, rng, rows, colour, length, r, bone_of):
    """Locks of fur along [(centre, radius y, radius z, count, bias)], swept toward the tail."""
    for (c, ry, rz, n, tone) in rows:
        n = int(n * 1.9)
        pts = []
        for k in range(n):
            a = k / n * math.tau + rng.uniform(-0.1, 0.1)
            pts.append((c + V(rng.uniform(-0.05, 0.05), math.sin(a) * ry, math.cos(a) * rz), V(-1.0, math.sin(a) * 0.1, math.cos(a) * 0.1), V(0, math.sin(a) / ry, math.cos(a) / rz)))
        F.tufts(rng, pts, lambda p, tone=tone: ("ramp", tone + 0.04 + 0.2 * max(-1, min(1, (c.z - p.z) / rz))), bone_of, length, r, droop=(0, 0, -0.12))


def make_wolf(name="wolf"):
    B = {
        "mid": V(0, 0, 0.56), "neck": V(0.27, 0, 0.62), "skull": V(0.47, 0, 0.74), "nose": V(0.7, 0, 0.7),
        "tail": V(-0.36, 0, 0.58), "tail2": V(-0.5, 0, 0.48), "tail3": V(-0.66, 0, 0.34),
        "f0": V(0.24, 0.085, 0.54), "f1": V(0.19, 0.09, 0.34), "f2": V(0.22, 0.088, 0.17), "f3": V(0.225, 0.088, 0.055),
        "h0": V(-0.25, 0.08, 0.56), "h1": V(-0.2, 0.095, 0.35), "h2": V(-0.33, 0.09, 0.2), "h3": V(-0.3, 0.09, 0.055),
    }
    F = Figure(name, quad_bones(B))
    rng = random.Random(8)
    A = lambda *a: F.add("body", *a)  # noqa
    A(Ball((0.17, 0, 0.545), (0.2, 0.128, 0.165)), ("ramp", 0.52), "body")
    A(Ball((-0.05, 0, 0.565), (0.24, 0.105, 0.125)), ("ramp", 0.5), "body")
    A(Ball((-0.25, 0, 0.57), (0.15, 0.112, 0.13)), ("ramp", 0.48), "body")
    A(Limb((0.28, 0, 0.6), (0.02, 0, 0.66), 0.075, 0.06), ("ramp", 0.25), "body")
    A(Limb((0.0, 0, 0.655), (-0.3, 0, 0.64), 0.06, 0.055), ("ramp", 0.25), "body")
    A(Limb((0.12, 0, 0.43), (-0.12, 0, 0.47), 0.07, 0.05), ("ramp", 0.82), "body")
    A(Limb((0.26, 0, 0.6), (0.45, 0, 0.73), 0.125, 0.088), ("ramp", 0.5), "neck")
    A(Limb((0.3, 0, 0.5), (0.46, 0, 0.66), 0.085, 0.062), ("ramp", 0.86), "neck")
    quad_legs(F, B, 0.047, 0.55, "paw")
    A(Limb(B["tail"], B["tail2"], 0.045, 0.062), ("ramp", 0.4), "tail")
    A(Limb(B["tail2"], B["tail3"], 0.062, 0.02), ("ramp", 0.3), "tail2")
    F.fuse("body", 0.011, 3600, smooth=4, blend=0.03, colour_blend=0.02, bump=0.007, bump_scale=34, streak=fur)
    H = lambda *a: F.add("head", *a)  # noqa
    H(Ball((0.485, 0, 0.752), (0.092, 0.08, 0.078)), ("ramp", 0.42), "head")
    H(Limb((0.52, 0, 0.735), (0.668, 0, 0.7), 0.05, 0.027), ("ramp", 0.55), "head")
    H(Limb((0.53, 0, 0.756), (0.66, 0, 0.716), 0.028, 0.018), ("ramp", 0.24), "head")
    H(Limb((0.5, 0, 0.688), (0.635, 0, 0.668), 0.038, 0.016), ("ramp", 0.92), "head")
    for s in (1, -1):
        H(Ball((0.488, s * 0.047, 0.716), (0.062, 0.034, 0.046)), ("ramp", 0.84), "head")
        H(Limb((0.545, s * 0.026, 0.782), (0.505, s * 0.058, 0.78), 0.016, 0.018), ("ramp", 0.22), "head")
        F.cone((0.445, s * 0.05, 0.8), (0.43, s * 0.072, 0.925), 0.04, ("ramp", 0.2), "head", sides=6, flat=0.55)
        F.cone((0.458, s * 0.052, 0.805), (0.44, s * 0.072, 0.9), 0.024, "#6a4a40", "head", sides=5, flat=0.4)
        F.cone((0.618, s * 0.02, 0.682), (0.62, s * 0.021, 0.655), 0.006, "#efe8d8", "head", sides=4)
    F.fuse("head", 0.0068, 1900, smooth=3, blend=0.01, colour_blend=0.01, bump=0.0025, bump_scale=70, streak=fur)
    F.ball((0.69, 0, 0.71), (0.02, 0.021, 0.017), "#141012", "head", 2)
    eye(F, (0.545, 0.047, 0.765), 0.0135, "eye")
    bone = lambda p: "neck" if p.x > 0.3 else "body"  # noqa
    body_locks(F, rng, [(V(0.4, 0, 0.7), 0.1, 0.105, 18, 0.5), (V(0.34, 0, 0.66), 0.125, 0.135, 22, 0.48), (V(0.27, 0, 0.61), 0.135, 0.155, 24, 0.45), (V(0.18, 0, 0.58), 0.128, 0.15, 22, 0.42), (V(-0.22, 0, 0.58), 0.108, 0.125, 16, 0.42)], None, 0.14, 0.034, bone)
    F.tufts(rng, [(V(0.12 - k * 0.05, 0.012 * (-1) ** k, 0.7 - 0.002 * k), V(-1, 0, 0.35)) for k in range(9)], ("ramp", 0.16), "body", 0.1, 0.022, droop=(0, 0, 0))
    for k in range(26):
        t = k / 26
        c = B["tail"].lerp(B["tail2"], t * 2) if t < 0.5 else B["tail2"].lerp(B["tail3"], t * 2 - 1)
        a = k * 2.4
        d = (B["tail3"] - B["tail"]).normalized()
        F.tufts(rng, [(c + V(0, math.sin(a) * 0.045, math.cos(a) * 0.045), d * 1.6 + V(0, math.sin(a) * 0.5, math.cos(a) * 0.5), V(0, math.sin(a), math.cos(a)))], ("ramp", 0.34 if math.cos(a) > 0 else 0.6), "tail" if t < 0.5 else "tail2", 0.1, 0.024, droop=(0, 0, 0))
    F.size = (1.35, 0.92)
    return F


def make_boar():
    B = {
        "mid": V(0, 0, 0.5), "neck": V(0.26, 0, 0.54), "skull": V(0.42, 0, 0.5), "nose": V(0.72, 0, 0.34),
        "tail": V(-0.42, 0, 0.55), "tail2": V(-0.48, 0, 0.45), "tail3": V(-0.49, 0, 0.32),
        "f0": V(0.25, 0.11, 0.42), "f1": V(0.21, 0.11, 0.26), "f2": V(0.235, 0.105, 0.14), "f3": V(0.24, 0.105, 0.05),
        "h0": V(-0.27, 0.1, 0.45), "h1": V(-0.23, 0.115, 0.28), "h2": V(-0.33, 0.105, 0.17), "h3": V(-0.305, 0.105, 0.05),
    }
    F = Figure("boar", quad_bones(B))
    rng = random.Random(5)
    A = lambda *a: F.add("body", *a)  # noqa
    A(Ball((0.17, 0, 0.5), (0.25, 0.175, 0.235)), ("ramp", 0.45), "body")
    A(Ball((-0.08, 0, 0.48), (0.28, 0.165, 0.195)), ("ramp", 0.48), "body")
    A(Ball((-0.27, 0, 0.49), (0.17, 0.145, 0.175)), ("ramp", 0.45), "body")
    A(Limb((0.22, 0, 0.66), (-0.2, 0, 0.6), 0.08, 0.07), ("ramp", 0.2), "body")
    A(Limb((0.1, 0, 0.34), (-0.18, 0, 0.36), 0.08, 0.07), ("ramp", 0.68), "body")
    A(Limb((0.26, 0, 0.54), (0.42, 0, 0.51), 0.185, 0.125), ("ramp", 0.42), "neck")
    quad_legs(F, B, 0.046, 0.4, "hoof")
    A(Limb(B["tail"], B["tail2"], 0.018, 0.012), ("ramp", 0.3), "tail")
    A(Limb(B["tail2"], B["tail3"], 0.012, 0.01), ("ramp", 0.2), "tail2")
    F.fuse("body", 0.012, 3400, smooth=4, blend=0.03, colour_blend=0.025, bump=0.008, bump_scale=30, streak=fur)
    H = lambda *a: F.add("head", *a)  # noqa
    H(Ball((0.43, 0, 0.505), (0.12, 0.105, 0.115)), ("ramp", 0.42), "head")
    H(Limb((0.47, 0, 0.475), (0.69, 0, 0.37), 0.085, 0.043), ("ramp", 0.5), "head")
    H(Limb((0.45, 0, 0.415), (0.62, 0, 0.345), 0.06, 0.03), ("ramp", 0.62), "head")
    for s in (1, -1):
        H(Ball((0.455, s * 0.062, 0.45), (0.085, 0.038, 0.06)), ("ramp", 0.6), "head")
        H(Limb((0.525, s * 0.045, 0.535), (0.47, s * 0.075, 0.55), 0.02, 0.022), ("ramp", 0.2), "head")
        F.cone((0.4, s * 0.075, 0.585), (0.35, s * 0.15, 0.68), 0.045, ("ramp", 0.24), "head", sides=6, flat=0.45)
        # tusks: a lower one curling up, a stub above it
        pts = [V(0.6, s * 0.042, 0.355), V(0.628, s * 0.075, 0.37), V(0.635, s * 0.092, 0.41), V(0.622, s * 0.094, 0.455)]
        for i in range(3):
            F.cone(pts[i], pts[i + 1], (0.0155, 0.0135, 0.0095)[i], "#efe3c8", "head", sides=6, r1=(0.0135, 0.0095, 0.001)[i])
        F.cone((0.64, s * 0.04, 0.375), (0.655, s * 0.068, 0.41), 0.01, "#e6d8b8", "head", sides=5)
    F.fuse("head", 0.0075, 1900, smooth=3, blend=0.012, colour_blend=0.012, bump=0.003, bump_scale=60, streak=fur)
    F.ring((0.705, 0, 0.362), [(0.0, 0.016), (0.034, 0.014), (0.046, 0.002), (0.043, -0.014)], "#6a4038", "head", 14, rot=(0, 112, 0), squash=1.05)
    for s in (1, -1):
        F.ball((0.724, s * 0.016, 0.357), (0.005, 0.008, 0.01), "#180c0c", "head", 1)
    eye(F, (0.532, 0.068, 0.51), 0.0125, "eye")
    # the bristling crest along the spine
    for k in range(38):
        t = k / 37
        x = 0.42 - t * 0.75
        z = 0.63 + 0.095 * math.sin(math.pi * min(1, 0.2 + (1 - t) * 0.62)) - 0.05 * max(0, t - 0.6)
        for s in (-1, 1):
            F.tufts(rng, [(V(x, s * 0.018, z), V(-0.8, s * 0.2, 1.0))], ("ramp", 0.1), "neck" if x > 0.33 else "body", 0.14, 0.016, droop=(0, 0, 0))
    bone = lambda p: "neck" if p.x > 0.32 else "body"  # noqa
    body_locks(F, rng, [(V(0.33, 0, 0.53), 0.17, 0.18, 24, 0.4), (V(0.2, 0, 0.5), 0.178, 0.22, 26, 0.4), (V(0.04, 0, 0.49), 0.172, 0.2, 24, 0.42), (V(-0.14, 0, 0.485), 0.16, 0.18, 22, 0.42)], None, 0.13, 0.03, bone)
    F.size = (1.25, 0.8)
    return F


def make_lynx():
    B = {
        "mid": V(0, 0, 0.5), "neck": V(0.24, 0, 0.57), "skull": V(0.38, 0, 0.68), "nose": V(0.51, 0, 0.65),
        "tail": V(-0.32, 0, 0.55), "tail2": V(-0.38, 0, 0.55), "tail3": V(-0.45, 0, 0.52),
        "f0": V(0.2, 0.08, 0.5), "f1": V(0.155, 0.085, 0.3), "f2": V(0.185, 0.082, 0.15), "f3": V(0.19, 0.082, 0.055),
        "h0": V(-0.22, 0.08, 0.53), "h1": V(-0.15, 0.095, 0.33), "h2": V(-0.3, 0.088, 0.2), "h3": V(-0.27, 0.088, 0.055),
    }
    F = Figure("lynx", quad_bones(B))
    rng = random.Random(6)
    A = lambda *a: F.add("body", *a)  # noqa
    A(Ball((0.15, 0, 0.505), (0.18, 0.118, 0.155)), ("ramp", 0.62), "body")
    A(Ball((-0.04, 0, 0.52), (0.22, 0.108, 0.13)), ("ramp", 0.6), "body")
    A(Ball((-0.22, 0, 0.545), (0.15, 0.112, 0.14)), ("ramp", 0.58), "body")
    A(Limb((0.18, 0, 0.6), (-0.24, 0, 0.62), 0.045, 0.05), ("ramp", 0.4), "body")
    A(Limb((0.1, 0, 0.405), (-0.14, 0, 0.44), 0.055, 0.045), ("ramp", 0.95), "body")
    A(Limb((0.23, 0, 0.57), (0.37, 0, 0.67), 0.105, 0.082), ("ramp", 0.6), "neck")
    A(Limb((0.25, 0, 0.5), (0.37, 0, 0.61), 0.065, 0.05), ("ramp", 0.95), "neck")
    quad_legs(F, B, 0.047, 0.62, "paw")
    A(Limb(B["tail"], B["tail2"], 0.034, 0.032), ("ramp", 0.55), "tail")
    A(Limb(B["tail2"], B["tail3"], 0.033, 0.026), "#1c1410", "tail2")

    def spots(p, n, col, kind):
        c = fur(p, n, col, kind)
        if kind == "ramp" and p.z > 0.24 and n.z > -0.4 and noise.noise(V(p.x * 17, p.y * 20 + 3, p.z * 17)) > 0.32:
            return [c[0] * 0.35] * 3
        return c
    F.fuse("body", 0.0105, 3600, smooth=4, blend=0.028, colour_blend=0.018, bump=0.004, bump_scale=40, streak=spots)
    H = lambda *a: F.add("head", *a)  # noqa
    H(Ball((0.39, 0, 0.695), (0.082, 0.082, 0.074)), ("ramp", 0.6), "head")
    H(Ball((0.448, 0, 0.668), (0.044, 0.042, 0.032)), ("ramp", 0.95), "head")
    H(Limb((0.43, 0, 0.71), (0.478, 0, 0.685), 0.022, 0.016), ("ramp", 0.66), "head")
    H(Ball((0.44, 0, 0.64), (0.032, 0.026, 0.018)), ("ramp", 1.0), "head")
    for s in (1, -1):
        H(Ball((0.395, s * 0.05, 0.664), (0.046, 0.03, 0.038)), ("ramp", 0.85), "head")
        F.cone((0.36, s * 0.05, 0.745), (0.345, s * 0.078, 0.855), 0.036, ("ramp", 0.34), "head", sides=6, flat=0.5)
        F.cone((0.371, s * 0.052, 0.748), (0.354, s * 0.076, 0.835), 0.022, ("ramp", 0.9), "head", sides=5, flat=0.4)
        F.cone((0.347, s * 0.075, 0.84), (0.333, s * 0.085, 0.925), 0.009, "#120e0c", "head", sides=4)
        # cheek ruffs, and whiskers' dark bars
        F.tufts(rng, [(V(0.375 - k * 0.008, s * (0.075 + k * 0.004), 0.66 - k * 0.018), V(-0.25, s * 0.7, -1)) for k in range(5)], ("ramp", 0.86), "head", 0.095, 0.02, droop=(0, 0, -0.2))
    F.fuse("head", 0.006, 2000, smooth=3, blend=0.01, colour_blend=0.008, bump=0.0015, bump_scale=80, streak=fur)
    F.ball((0.4895, 0, 0.678), (0.0105, 0.0135, 0.009), "#8a4a44", "head", 1)
    eye(F, (0.446, 0.042, 0.705), 0.0135, "eye")
    body_locks(F, rng, [(V(0.32, 0, 0.63), 0.088, 0.098, 18, 0.62), (V(0.25, 0, 0.57), 0.108, 0.125, 20, 0.6)], None, 0.09, 0.022, lambda p: "neck" if p.x > 0.28 else "body")
    F.size = (1.0, 0.86)
    return F


def make_bear():
    B = {
        "mid": V(0, 0, 0.72), "neck": V(0.42, 0, 0.8), "skull": V(0.62, 0, 0.84), "nose": V(0.88, 0, 0.72),
        "tail": V(-0.58, 0, 0.8), "tail2": V(-0.63, 0, 0.77), "tail3": V(-0.68, 0, 0.72),
        "f0": V(0.36, 0.19, 0.66), "f1": V(0.31, 0.2, 0.4), "f2": V(0.35, 0.2, 0.19), "f3": V(0.355, 0.2, 0.09),
        "h0": V(-0.38, 0.17, 0.66), "h1": V(-0.31, 0.2, 0.41), "h2": V(-0.42, 0.2, 0.2), "h3": V(-0.4, 0.2, 0.09),
    }
    F = Figure("bear", quad_bones(B))
    rng = random.Random(9)
    A = lambda *a: F.add("body", *a)  # noqa
    A(Ball((0.26, 0, 0.74), (0.32, 0.27, 0.315)), ("ramp", 0.5), "body")
    A(Ball((-0.08, 0, 0.72), (0.38, 0.265, 0.285)), ("ramp", 0.5), "body")
    A(Ball((-0.36, 0, 0.72), (0.25, 0.25, 0.275)), ("ramp", 0.46), "body")
    A(Ball((0.22, 0, 0.96), (0.2, 0.14, 0.13)), ("ramp", 0.4), "body")
    A(Limb((0.1, 0, 0.5), (-0.24, 0, 0.5), 0.13, 0.12), ("ramp", 0.3), "body")
    A(Limb((0.4, 0, 0.8), (0.6, 0, 0.84), 0.215, 0.15), ("ramp", 0.5), "neck")
    quad_legs(F, B, 0.088, 0.34, "paw")
    A(Limb(B["tail"], B["tail3"], 0.055, 0.035), ("ramp", 0.4), "tail")
    F.fuse("body", 0.018, 3800, smooth=5, blend=0.05, colour_blend=0.04, bump=0.014, bump_scale=20, streak=fur)
    H = lambda *a: F.add("head", *a)  # noqa
    H(Ball((0.64, 0, 0.86), (0.145, 0.14, 0.13)), ("ramp", 0.52), "head")
    H(Limb((0.71, 0, 0.815), (0.85, 0, 0.765), 0.078, 0.047), ("ramp", 0.78), "head")
    H(Limb((0.7, 0, 0.765), (0.81, 0, 0.725), 0.055, 0.03), ("ramp", 0.6), "head")
    for s in (1, -1):
        H(Ball((0.64, s * 0.085, 0.82), (0.09, 0.05, 0.075)), ("ramp", 0.5), "head")
        H(Ball((0.735, s * 0.052, 0.895), (0.034, 0.03, 0.022)), ("ramp", 0.42), "head")
        H(Ball((0.585, s * 0.108, 0.965), (0.026, 0.045, 0.047)), ("ramp", 0.36), "head")
        F.ball((0.607, s * 0.11, 0.965), (0.012, 0.028, 0.029), "#3a2620", "head", 1)
    F.fuse("head", 0.0105, 2000, smooth=3, blend=0.02, colour_blend=0.018, bump=0.005, bump_scale=42, streak=fur)
    F.ball((0.893, 0, 0.785), (0.024, 0.032, 0.021), "#141012", "head", 2)
    eye(F, (0.752, 0.062, 0.872), 0.0145, "#5a3416")
    bone = lambda p: "neck" if p.x > 0.46 else "body"  # noqa
    body_locks(F, rng, [(V(0.53, 0, 0.82), 0.19, 0.19, 26, 0.48), (V(0.42, 0, 0.8), 0.23, 0.24, 28, 0.46), (V(0.25, 0, 0.76), 0.275, 0.31, 30, 0.44), (V(0.05, 0, 0.73), 0.272, 0.295, 30, 0.44), (V(-0.16, 0, 0.72), 0.265, 0.285, 28, 0.42), (V(-0.36, 0, 0.72), 0.25, 0.27, 26, 0.4)], None, 0.24, 0.062, bone)
    F.size = (1.55, 1.12)
    return F


def make_ram():
    B = {
        "mid": V(0, 0, 0.56), "neck": V(0.24, 0, 0.64), "skull": V(0.4, 0, 0.8), "nose": V(0.58, 0, 0.7),
        "tail": V(-0.34, 0, 0.6), "tail2": V(-0.38, 0, 0.56), "tail3": V(-0.4, 0, 0.48),
        "f0": V(0.2, 0.095, 0.5), "f1": V(0.17, 0.095, 0.31), "f2": V(0.19, 0.092, 0.17), "f3": V(0.195, 0.092, 0.05),
        "h0": V(-0.22, 0.095, 0.52), "h1": V(-0.18, 0.105, 0.33), "h2": V(-0.27, 0.095, 0.19), "h3": V(-0.25, 0.095, 0.05),
    }
    F = Figure("ram", quad_bones(B))
    rng = random.Random(7)
    A = lambda *a: F.add("body", *a)  # noqa
    A(Ball((0.02, 0, 0.56), (0.32, 0.165, 0.19)), ("ramp", 0.72), "body")
    A(Limb((0.22, 0, 0.62), (0.39, 0, 0.79), 0.125, 0.075), ("ramp", 0.7), "neck")
    for k in range(170):  # curls of wool
        a, u = rng.uniform(0, math.tau), rng.uniform(-1, 1)
        s = math.sqrt(1 - u * u * 0.8)
        p = V(0.02 + u * 0.31, math.sin(a) * 0.16 * s, 0.565 + math.cos(a) * 0.185 * s)
        r = rng.uniform(0.032, 0.05)
        A(Ball(p, r), ("ramp", 0.62 + 0.3 * rng.random() - (0.25 if p.z < 0.45 else 0)), "body")
    for k in range(46):
        a, t = rng.uniform(0, math.tau), rng.uniform(0, 0.8)
        c = V(0.22, 0, 0.62).lerp(V(0.39, 0, 0.79), t)
        rr = 0.118 - 0.045 * t
        A(Ball(c + V(math.cos(a) * -0.4 * rr, math.sin(a) * rr, math.cos(a) * rr * 0.9), rng.uniform(0.026, 0.04)), ("ramp", 0.7 + 0.25 * rng.random()), "neck")
    quad_legs(F, B, 0.032, 0.36, "hoof")
    A(Limb(B["tail"], B["tail3"], 0.035, 0.025), ("ramp", 0.7), "tail")
    F.fuse("body", 0.0105, 4200, smooth=2, blend=0.03, colour_blend=0.012, bump=0.003, bump_scale=60, streak=fur)
    H = lambda *a: F.add("head", *a)  # noqa
    H(Ball((0.415, 0, 0.81), (0.07, 0.058, 0.066)), ("ramp", 0.28), "head")
    H(Limb((0.44, 0, 0.8), (0.56, 0, 0.705), 0.05, 0.029), ("ramp", 0.24), "head")
    H(Limb((0.42, 0, 0.76), (0.52, 0, 0.685), 0.034, 0.018), ("ramp", 0.32), "head")
    for s in (1, -1):
        H(Limb((0.385, s * 0.055, 0.795), (0.36, s * 0.125, 0.765), 0.017, 0.012), ("ramp", 0.24), "head")
        # the horns: ridged spirals sweeping back, down and forward
        prev = None
        n = 26
        for i in range(n + 1):
            t = i / n
            a = 1.2 + t * 5.4
            r = 0.125 * (1 - 0.42 * t)
            p = V(0.36 - 0.01 + math.cos(a) * r, s * (0.045 + 0.1 * t), 0.815 + math.sin(a) * r)
            if prev:
                rad = 0.036 * (1 - 0.82 * t) * (1.0 if i % 2 else 0.86)
                F.cone(prev, p, rad, "#b09468" if i % 2 else "#8a7048", "head", sides=7, r1=rad * 0.97)
            prev = p
    F.fuse("head", 0.0065, 1300, smooth=3, blend=0.01, colour_blend=0.01, bump=0.0015, bump_scale=60, streak=fur)
    F.tufts(rng, [(V(0.4 + rng.uniform(-0.03, 0.03), rng.uniform(-0.03, 0.03), 0.865), V(0.6, 0, 0.6)) for _ in range(9)], ("ramp", 0.85), "head", 0.06, 0.02)
    F.tufts(rng, [(V(0.5 - k * 0.012, 0.006 * (-1) ** k, 0.675), V(-0.1, 0, -1)) for k in range(5)], ("ramp", 0.8), "head", 0.08, 0.015)
    eye(F, (0.462, 0.047, 0.815), 0.011, "#c89a3a")
    F.size = (1.05, 0.98)
    return F


def make_scorpion():
    bones = {"body": (None, (0, 0, 0.2), (0.12, 0, 0.2)), "neck": ("body", (0.3, 0, 0.2), (0.42, 0, 0.2)), "head": ("neck", (0.42, 0, 0.2), (0.5, 0, 0.2))}
    tail = [V(-0.42, 0, 0.23), V(-0.58, 0, 0.31), V(-0.68, 0, 0.45), V(-0.69, 0, 0.61), V(-0.6, 0, 0.75), V(-0.45, 0, 0.82), V(-0.3, 0, 0.8)]
    names = ["tail", "tail2", "tail3", "tail4", "tail5", "tail6"]
    for i, n in enumerate(names):
        bones[n] = ("body" if i == 0 else names[i - 1], tail[i], tail[i + 1])
    legs = []
    for s, n in ((1, "L"), (-1, "R")):
        for k in range(4):
            x = 0.2 - k * 0.14
            spread = (0.28, 0.08, -0.12, -0.34)[k]
            j = [V(x, s * 0.13, 0.2), V(x + spread * 0.45, s * 0.3, 0.37), V(x + spread * 0.85, s * 0.46, 0.17), V(x + spread * 1.05, s * 0.54, 0.0)]
            bones[f"leg{n}{k}"] = ("body", j[0], j[1])
            legs.append((f"leg{n}{k}", j))
        bones["claw" + n] = ("body", (0.36, s * 0.12, 0.2), (0.5, s * 0.3, 0.22))
        bones["claw" + n + "2"] = ("claw" + n, (0.5, s * 0.3, 0.22), (0.72, s * 0.24, 0.22))
    F = Figure("scorpion", bones)
    rng = random.Random(2)

    def plate(c, r, tone, bone, rot=(0, 0, 0)):
        c = Vector(c)
        F.ball(c, r, lambda p: ("ramp", max(0.03, min(0.97, tone + (p.z - c.z) / r[2] * 0.24 + 0.08 * noise.noise(p * 40)))), bone, 3, rot)
    for k in range(7):  # overlapping plates down the back
        x = 0.28 - k * 0.105
        w = (0.15, 0.175, 0.19, 0.19, 0.175, 0.15, 0.115)[k]
        plate((x, 0, 0.205 + 0.012 * (k % 2)), (0.085, w, 0.085), 0.46 if k % 2 else 0.54, "body")
    plate((0.36, 0, 0.205), (0.13, 0.145, 0.085), 0.55, "body")
    for i in range(6):
        a, b = tail[i], tail[i + 1]
        r = 0.082 - i * 0.007
        ang = math.degrees(math.atan2(-(b - a).z, (b - a).x))
        plate(a.lerp(b, 0.45), ((b - a).length * 0.6, r, r * 0.92), 0.5 + 0.06 * (i % 2), names[i], (0, ang, 0))
        F.cone(a.lerp(b, 0.75) + V(0, 0, 0), a.lerp(b, 0.75) + V(-(b - a).z, 0, (b - a).x).normalized() * -(r + 0.03) * -1, 0.016, ("ramp", 0.15), names[i], sides=4)
    F.cone(tail[6] + V(-0.03, 0, 0), tail[6] + V(0.07, 0, -0.03), 0.045, ("ramp", 0.3), "tail6", sides=8, r1=0.02)
    F.cone(tail[6] + V(0.065, 0, -0.026), tail[6] + V(0.13, 0, -0.12), 0.02, "#120c0c", "tail6", sides=6)
    for name, j in legs:
        for i, (r0, r1) in enumerate(((0.03, 0.026), (0.024, 0.016), (0.015, 0.004))):
            F.cone(j[i], j[i + 1], r0, ("ramp", 0.36 - 0.1 * i), name, sides=6, r1=r1)
            F.ball(j[i], r0 * 1.15, ("ramp", 0.5), name, 1)
    for s, n in ((1, "L"), (-1, "R")):
        F.cone((0.38, s * 0.11, 0.2), (0.5, s * 0.29, 0.23), 0.034, ("ramp", 0.42), "claw" + n, sides=8, r1=0.04)
        plate((0.6, s * 0.29, 0.225), (0.115, 0.07, 0.06), 0.55, "claw" + n + "2", (0, 0, -s * 12))
        for (y0, y1, z) in ((0.32, 0.225, 0.235), (0.245, 0.2, 0.22)):  # the two fingers
            p0, p1, p2 = V(0.66, s * y0, z), V(0.76, s * (y0 - 0.012 if y0 > 0.3 else y0 - 0.03), z), V(0.835, s * (y1 + 0.02), z - 0.005)
            F.cone(p0, p1, 0.032, ("ramp", 0.4), "claw" + n + "2", sides=6, r1=0.022)
            F.cone(p1, p2, 0.022, ("ramp", 0.18), "claw" + n + "2", sides=6)
        F.ball((0.46, s * 0.05, 0.265), 0.015, "#0c0808", "body", 1)
        F.cone((0.46, s * 0.025, 0.185), (0.52, s * 0.03, 0.17), 0.02, ("ramp", 0.3), "body", sides=5)
    F.size = (1.35, 0.95)
    return F


MAKERS = {
    "kael": make_kael, "guard": make_guard, "villager": lambda: make_villager("villager", False), "goodwife": lambda: make_villager("goodwife", True),
    "farmer": make_farmer, "noble": make_noble,
    "wolf": make_wolf, "boar": make_boar, "lynx": make_lynx, "bear": make_bear, "ram": make_ram, "scorpion": make_scorpion,
}
PEOPLE = ("kael", "guard", "villager", "goodwife", "farmer", "noble")
EYES = {"ashhog": "#ff8a30", "frostwolf": "#8ad8ff"}


# ---- pictures ----------------------------------------------------------------------------------------

def look_material():
    m = bpy.data.materials.new("look")
    m.use_nodes = True
    nt = m.node_tree
    a = nt.nodes.new("ShaderNodeAttribute")
    a.attribute_name = "Look"
    b = nt.nodes["Principled BSDF"]
    nt.links.new(a.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.72
    return m


def studio(res, scale, target, direction, samples=48, bg=None):
    """An orthographic portrait set: warm key from the left, cool fill, a rim light."""
    for o in list(bpy.data.objects):
        if o.type in ("LIGHT", "CAMERA"):
            bpy.data.objects.remove(o)
    cycles(*res, samples=samples, transparent=bg is None)
    bpy.context.scene.cycles.use_denoising = False
    world_light(bg or (0.42, 0.48, 0.62), 0.55)
    d = Vector(direction).normalized()
    cam = ortho_camera(scale, Vector(target) + d * 6, (0, 0, 0))
    cam.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    right = Vector((0, 0, 1)).cross(d).normalized()

    def lamp(v, e, c, angle=0.15):
        s = sun((0, 0, 0), e, angle, srgb(c))
        s.rotation_euler = Vector(v).normalized().to_track_quat("Z", "Y").to_euler()
    lamp(d * 0.8 - right * 1.1 + UP3 * 0.9, 3.6, "#ffe6c0")
    lamp(-d * 0.9 + right * 0.9 + UP3 * 0.5, 3.0, "#ffd9a0")


UP3 = Vector((0, 0, 1))


def figure_look(F, kind):
    if kind in RAMPS:
        F.show(RAMPS[kind][1], eye=EYES.get(kind, "#e0a62e"))
    else:
        F.show()


def main():
    only = None
    if "--only" in sys.argv:
        only = sys.argv[sys.argv.index("--only") + 1].split(",")
    reset()
    coll = bpy.data.collections.new("creatures")
    bpy.context.scene.collection.children.link(coll)
    figs = {}
    for n, make in MAKERS.items():
        if only and n not in only:
            continue
        F = figs[n] = make()
        F.build(coll)
        print(f"  {n:10s} {sum(len(p.vertices) - 2 for p in F.ob.data.polygons):6d} tris", flush=True)
    mat = look_material()
    if "--preview" in sys.argv:
        x = 0.0
        for n, F in figs.items():
            figure_look(F, n)
            F.ob.data.materials.append(mat)
            half = 0.45 if n in PEOPLE else 0.8
            x += half
            F.rig.location.x = x
            F.rig.rotation_euler.z = math.radians(18) if n in PEOPLE else math.radians(-28)
            x += half
        studio((int(min(2000, 380 * x)), 760), x + 0.2, (x / 2, 0, 0.72), (0.0, -1, 0.42), samples=24, bg=(0.35, 0.36, 0.4))
        render(os.path.join(CACHE, f"creatures-{next(iter(figs))}.png"))
        return
    # the game's file: skinned meshes and their skeletons, no materials
    for F in figs.values():
        F.ob.data.color_attributes.active_color = F.ob.data.color_attributes["Col"]
    bpy.ops.object.select_all(action="DESELECT")
    for F in figs.values():
        F.ob.select_set(True)
        F.rig.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, "creatures.glb"), export_format="GLB", use_selection=True, export_normals=True, export_texcoords=True,
        export_vertex_color="ACTIVE", export_materials="NONE", export_animations=False, export_skins=True, export_yup=True, export_apply=False,
    )
    # portraits: head and shoulders of Kael and of every kind of beast
    from PIL import Image
    pdir = os.path.join(OUT, "portraits")
    os.makedirs(pdir, exist_ok=True)
    for F in figs.values():
        F.ob.data.materials.append(mat)
    shots = [("kael", "kael", (0, -0.03, 1.3), (-0.55, -1, 0.12), 0.56)]
    heads = {"wolf": (0.5, 0.72, 0.62), "boar": (0.5, 0.52, 0.72), "lynx": (0.38, 0.7, 0.5), "bear": (0.64, 0.84, 0.86), "ram": (0.4, 0.77, 0.6), "scorpion": (0.1, 0.4, 1.35)}
    for kind, (shape, _) in RAMPS.items():
        hx, hz, sc = heads[shape]
        shots.append((kind, shape, (hx, 0, hz), (1.0, -0.95, 0.28 if shape != "scorpion" else 0.5), sc))
    for kind, shape, at, d, sc in shots:
        for n, F in figs.items():
            F.ob.hide_render = n != shape
        figure_look(figs[shape], kind)
        studio((256, 256), sc, at, d, samples=64)
        p = os.path.join(CACHE, f"portrait_{kind}.png")
        render(p)
        Image.open(p).convert("RGBA").save(os.path.join(pdir, kind + ".webp"), quality=90)
    print("exported creatures.glb and", len(shots), "portraits")


if __name__ == "__main__":
    main()
