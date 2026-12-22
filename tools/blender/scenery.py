"""Scenery of the diorama: hexagonal stones and crags, palms, ember trees, flowering scrub, ruins, and the
stone arch bridges (built to the measure of the crossings listed in bridges.json, which
tools/blender/export_world.mjs writes from the game's own map). kit.py builds and exports these with the rest.
"""

import json
import os

import kit as K
from kit import *  # noqa

HERE = os.path.dirname(os.path.abspath(__file__))

# stone colours: foot, side (dark), side (light), top edge, top
STONES = {
    "": ["#4a3c30", "#7c6654", "#a68e78", "#e0ccb4", "#ccb8a2"],
    "Red": ["#4a1a10", "#8a3a20", "#b45430", "#e08c58", "#cc6c3e"],
    "Dark": ["#0e0a10", "#1c161e", "#2e2630", "#5a4c58", "#3c323c"],
    "Snow": ["#4a3430", "#7a5648", "#a07c6a", "#fff4f8", "#f4e6ee"],
}


def column(B, x, y, r, h, sides, cols, rng, tilt=(0, 0), snow=False, tiers=1, z0=-1.0, sharp=False):
    """A standing stone: a prism with an uneven polygon plan, slightly tapered, its top edge chamfered."""
    a0 = rng.uniform(0, math.tau)
    plan = [(a0 + (k + rng.uniform(-0.16, 0.16)) / sides * math.tau, rng.uniform(0.9, 1.1)) for k in range(sides)]
    shade = rng.uniform(0.84, 1.12)
    top_tilt = (rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12))
    bev = min(0.03 if sharp else 0.065, r * 0.2)

    def ring(k, z, tp):
        out = []
        for a, m in plan:
            px, py = math.cos(a) * r * k * m, math.sin(a) * r * k * m
            pz = z + (px * top_tilt[0] + py * top_tilt[1]) * tp
            out.append(Vector((x + px + tilt[0] * pz, y + py + tilt[1] * pz, pz)))
        return out

    levels = [(1.06, z0, 0)]
    for t in range(tiers):  # sandstone stands in worn ledges, each set in a little from the one below
        k = 1.0 - 0.1 * t
        zb, zt = h * (t / tiers), h * ((t + 1) / tiers)
        if t:
            levels.append((k, zb, 0.4))
        levels += [(k * 0.98, zt - bev, 1), (k * 0.98 - bev / r, zt, 1)]
    rings = [ring(*l) for l in levels]
    foot, dark, light, edge, top = cols
    seedv = Vector((rng.random() * 40, rng.random() * 40, 0))

    def side_col(p, n, lit):
        t = max(0.0, min(1.0, p.z / max(0.25, h)))
        c = lerp(foot, lerp(dark, light, 0.35 + 0.5 * lit), min(1.0, 0.15 + t * 1.5))
        k = shade * (1 + 0.16 * noise.noise(p * 5 + seedv))
        return tuple(v * k for v in c)

    for i in range(len(rings) - 1):
        lo, hi = rings[i], rings[i + 1]
        cham = levels[i + 1][0] < levels[i][0] - 0.02 and abs(levels[i + 1][1] - levels[i][1]) < bev * 1.5
        lit = rng.random()
        for k in range(sides):
            j = (k + 1) % sides
            pts = [lo[k], lo[j], hi[j], hi[k]]
            n = (pts[1] - pts[0]).cross(pts[3] - pts[0])
            n = n.normalized() if n.length > 1e-9 else UP
            l2 = (lit + k * 0.37) % 1.0
            if cham or n.z > 0.85:
                cs = [tuple(v * shade for v in edge)] * 4
                ns = [(n + UP * 0.4).normalized()] * 4
            else:
                cs = [side_col(p, n, l2) for p in pts]
                ns = [n] * 4
            B.face(pts, [solid_uv()] * 4, cs, ns)
    cap = rings[-1]
    c = sum(cap, Vector()) / sides
    if snow:
        # a pillow of snow on the cap
        c = c + Vector((0, 0, r * 0.22))
    nt = Vector((-top_tilt[0], -top_tilt[1], 1)).normalized()
    for k in range(sides):
        j = (k + 1) % sides
        v = 1 + 0.1 * noise.noise(cap[k] * 6 + seedv)
        B.face([cap[k], cap[j], c], [solid_uv()] * 3, [tuple(q * shade * v for q in top)] * 2 + [tuple(q * shade * 1.04 for q in top)],
               [(nt + (cap[k] - c) * (1.2 if snow else 0)).normalized(), (nt + (cap[j] - c) * (1.2 if snow else 0)).normalized(), nt])


def stones(name, seed, coll, mat, kind, n, r, h, spread):
    """A huddle of n standing stones, the tallest near the middle, packed shoulder to shoulder."""
    rng = random.Random(seed)
    B = Builder()
    cols = [srgb(c) for c in STONES[kind]]
    placed = []
    tries = 0
    while len(placed) < n and tries < 400:
        tries += 1
        rr = rng.uniform(*r)
        if not placed:
            x = y = 0.0
        else:
            bx, by, br = rng.choice(placed)
            a = rng.uniform(0, math.tau)
            d = (br + rr) * rng.uniform(0.86, 0.98)
            x, y = bx + math.cos(a) * d, by + math.sin(a) * d * 0.9
        if math.hypot(x, y * 1.25) > spread or any(math.hypot(x - q[0], y - q[1]) < (rr + q[2]) * 0.8 for q in placed):
            continue
        placed.append((x, y, rr))
    for x, y, rr in placed:
        fall = 1 - 0.55 * min(1.0, math.hypot(x, y) / max(0.3, spread))
        hh = rng.uniform(*h) * fall * (0.7 + 0.5 * rr / r[1])
        column(B, x, y, rr, hh, rng.choice((5, 6, 6, 7)) if kind != "Red" else rng.choice((4, 5, 5, 6)), cols, rng,
               tilt=(rng.gauss(0, 0.05), rng.gauss(0, 0.05)), snow=kind == "Snow", tiers=2 if kind == "Red" and hh > 0.5 else 1, sharp=kind == "Dark")
    return B.finish(name, mat, coll)


def palm(name, seed, coll, mat, h):
    rng = random.Random(seed)
    B = Builder()
    lean = rng.uniform(0.25, 0.55)
    path = [Vector((lean * (t ** 1.7) * h * 0.4, 0, -0.1 + t * h)) for t in [i / 14 for i in range(15)]]
    d0, d1 = srgb("#5a3a20"), srgb("#a87a48")
    B.tube(path, [0.15 * (1 - 0.45 * i / 14) + (0.022 if i % 2 else 0) + (0.05 if i == 0 else 0) for i in range(15)], 7,
           lambda p: lerp(d0, d1, 0.5 + 0.5 * math.sin(p.z * 22)), cell="solid")
    top = path[-1]
    lo, hi, tip = srgb("#2e4414"), srgb("#6e8420"), srgb("#a89a30")
    fronds = 15
    for f in range(fronds):
        az = f / fronds * math.tau * 2.0 + rng.uniform(-0.2, 0.2)
        upper = f >= fronds // 2
        L = rng.uniform(1.25, 1.6) * (0.88 if upper else 1.0)
        el = rng.uniform(0.5, 0.85) if upper else rng.uniform(0.05, 0.3)
        rad = Vector((math.cos(az), math.sin(az), 0))
        side = Vector((-rad.y, rad.x, 0))
        seg = 9
        spine = []
        for i in range(seg + 1):
            t = i / seg
            spine.append(top + rad * (L * t * math.cos(el * (1 - t))) + UP * (L * (math.sin(el) * t - (0.62 if upper else 0.75) * t * t)))
        for i in range(seg):
            t = i / seg
            w = 0.36 * math.sin(math.pi * min(1, 0.12 + t * 0.92)) ** 0.7 + 0.03
            a, b = spine[i], spine[i + 1]
            along = (b - a).normalized()
            for s in (-1, 1):
                for sub in (0.0, 0.5):
                    base = a.lerp(b, sub)
                    p1 = base + along * 0.105
                    q = base + side * s * w + along * w * 0.75 - UP * w * 0.42
                    c = lerp(lo, hi, 0.25 + 0.6 * t + rng.uniform(-0.12, 0.12))
                    n = (UP * 0.9 + rad * 0.35 + side * s * 0.3).normalized()
                    pts = [base, p1, q] if s < 0 else [p1, base, q]
                    B.face(pts, [solid_uv()] * 3, [c, c, lerp(c, tip, 0.55)], [n] * 3)
    for k in range(4):
        a = k * 1.7
        B.blob(top + Vector((math.cos(a) * 0.12, math.sin(a) * 0.12, -0.1)), (0.075, 0.075, 0.085), lambda p: srgb("#7a4a1e"), subdiv=1)
    return B.finish(name, mat, coll)


def ember_tree(name, seed, coll, mat):
    """A charred tree with clumps of glowing leaves, for the lava fields."""
    rng = random.Random(seed)
    B = Builder()
    branches, tips = [], []
    grow(rng, Vector((0, 0, -0.1)), (0.12, 0, 1), 1.3, 0.13, 0, branches, [], bend=0.3, up_bias=0.0)
    for j in range(5):
        az = j / 5 * math.tau + rng.uniform(-0.4, 0.4)
        start = branches[0][0][rng.randint(3, len(branches[0][0]) - 1)]
        grow(rng, start, (math.cos(az) * 0.9, math.sin(az) * 0.9, 0.7), 0.9, 0.06, 1, branches, tips, bend=0.6, spread=(0.5, 1.0), kids=(1, 2))
    g = srgb("#2a1c20")
    for pts, rads in branches:
        B.tube(pts, rads, 6 if rads[0] > 0.08 else 4, lambda p: g)
    clumps = [(p, rng.uniform(0.2, 0.34)) for p, _ in tips]
    crown_cards(B, rng, clumps, Vector((0, 0, 1.6)), (1.2, 1.2, 0.9), "autumn", 6, 0.5, tint=(1.5, 0.95, 0.7))
    return B.finish(name, mat, coll)


def blossom_scrub(name, seed, coll, mat, petals, twig="#5a4a34", n=7, h=0.42):
    """A low twiggy shrub dotted with small bright blossoms."""
    rng = random.Random(seed)
    B = Builder()
    tc = srgb(twig)
    cs = [srgb(c) for c in petals]
    for j in range(n):
        az = j / n * math.tau + rng.uniform(-0.3, 0.3)
        branches, tips = [], []
        grow(rng, Vector((math.cos(az) * 0.05, math.sin(az) * 0.05, -0.02)), (math.cos(az) * 0.75, math.sin(az) * 0.75, 0.8), h, 0.016, 1, branches, tips, bend=0.7, spread=(0.4, 0.9), kids=(2, 3), up_bias=0.1)
        for pts, rads in branches:
            B.tube(pts[::2] if len(pts) > 4 else pts, (rads[::2] if len(pts) > 4 else rads), 3, lambda p: tc, cell="solid")
            for p in pts[1:]:
                for _ in range(2):
                    q = p + Vector((rng.gauss(0, 0.035), rng.gauss(0, 0.035), rng.uniform(0, 0.05)))
                    s = rng.uniform(0.02, 0.036)
                    a = rng.uniform(0, math.pi)
                    u, v = Vector((math.cos(a), math.sin(a), rng.uniform(-0.3, 0.3))) * s, Vector((-math.sin(a), math.cos(a), rng.uniform(-0.3, 0.3))) * s
                    c = rng.choice(cs)
                    B.face([q - u, q - v, q + u, q + v], [solid_uv()] * 4, [c] * 4, [UP] * 4)
    return B.finish(name, mat, coll)


# ---- ruins -------------------------------------------------------------------------------------------

RUIN = ["#8e7a5e", "#a8926e", "#c0a884", "#d2bc98", "#9a8a6c"]


def masonry(B, rng, L, H_of, depth, hole=None, x0=0.0, course=0.26, y=0.0, moss=0.3):
    """A wall of laid stones along x, its broken top following H_of(x); stones inside hole(x, z) are left out."""
    z = -0.1
    row = 0
    while z < 6:
        x = -L / 2 - (0.0 if row % 2 else 0.2)
        any_ = False
        while x < L / 2:
            w = rng.uniform(0.3, 0.5)
            a, b = max(-L / 2, x), min(L / 2, x + w)
            x += w
            if b - a < 0.1:
                continue
            cx = (a + b) / 2
            if z + course * 0.6 > H_of(cx):
                continue
            any_ = True
            if hole and hole(cx, z + course / 2):
                continue
            c = srgb(rng.choice(RUIN))
            top = z + course * 1.7 > H_of(cx)
            if top and rng.random() < moss:
                c = lerp(c, srgb("#6a7a2a"), 0.6)
            block(B, (x0 + cx, y + rng.uniform(-0.025, 0.025), z + course / 2), (b - a - 0.015, depth * rng.uniform(0.92, 1.06), course - 0.012), c,
                  bevel=0.035, yaw=rng.uniform(-0.03, 0.03), seed=rng.random(), ao=0.2)
        if not any_ and z > 0.2:
            break
        z += course
        row += 1


def ruin_wall(name, seed, coll, mat, L, H):
    rng = random.Random(seed)
    B = Builder()
    ph = rng.random() * 10
    masonry(B, rng, L, lambda x: H * (0.55 + 0.45 * math.sin(x * 1.5 + ph) + 0.22 * math.sin(x * 4.1 + ph * 2)) + 0.35, 0.46)
    # fallen stones at the foot
    for _ in range(7):
        c = srgb(rng.choice(RUIN))
        block(B, (rng.uniform(-L / 2, L / 2), rng.choice((-1, 1)) * rng.uniform(0.4, 0.95), 0.07), (rng.uniform(0.2, 0.38), rng.uniform(0.18, 0.3), rng.uniform(0.16, 0.26)), c,
              bevel=0.04, yaw=rng.uniform(0, 3), seed=rng.random(), tilt=(rng.uniform(-0.2, 0.2), 0))
    return B.finish(name, mat, coll)


def ruin_window(name, seed, coll, mat):
    """The end wall of a fallen hall: a tall pointed window with stone tracery, its gable broken."""
    rng = random.Random(seed)
    B = Builder()
    L, H = 3.6, 3.9
    half, spring, sill = 0.95, 1.9, 0.75

    def inside(x, z, g=0.0):
        a = half - g
        if z < sill + g:
            return False
        if z < spring:
            return abs(x) < a
        # a pointed arch: two arcs struck from the opposite springings
        return math.hypot(abs(x) + half, z - spring) < 2 * half - g

    masonry(B, rng, L, lambda x: H - 0.25 * abs(x - 0.5) - (0.9 if x < -1.1 else 0) + 0.3 * math.sin(x * 5), 0.5, hole=lambda x, z: inside(x, z, -0.08))
    trim = srgb("#d8c4a2")
    # the arch's moulded frame
    N = 12
    for s in (-1, 1):
        for i in range(N):
            t = (i + 0.5) / N * (math.pi / 3)
            x, z = -s * half + s * 2 * half * math.cos(t), spring + 2 * half * math.sin(t)
            block(B, (x, 0, z), (0.17, 0.62, 2 * half * math.pi / 3 / N * 1.05), trim, bevel=0.03, seed=i * s, tilt=(-s * math.tan(t) if t < 1.0 else -s * 1.4, 0), ao=0)
        for z in (0.95, 1.25, 1.55, 1.8):
            block(B, (s * (half + 0.04), 0, z), (0.17, 0.62, 0.29), trim, bevel=0.03, seed=z)
    block(B, (0, 0, sill), (2.2, 0.66, 0.14), trim, bevel=0.03)
    # tracery: two mullions, small arches between them, a ring in the head
    for x in (-0.32, 0.32):
        block(B, (x, 0, (sill + spring + 0.2) / 2), (0.08, 0.14, spring + 0.2 - sill), trim, bevel=0.02, ao=0)
    for i in range(14):
        a = i / 14 * math.tau
        block(B, (math.cos(a) * 0.36, 0, spring + 0.72 + math.sin(a) * 0.36), (0.09, 0.14, 0.17), trim, bevel=0.02, ao=0, seed=i)
    for c in (-0.64, 0, 0.64):
        for i in range(6):
            a = (i + 0.5) / 6 * math.pi
            block(B, (c + math.cos(a) * 0.3, 0, spring + 0.02 + math.sin(a) * 0.28), (0.07, 0.13, 0.15), trim, bevel=0.015, ao=0, seed=i)
    for s in (-1, 1):  # buttresses either side
        block(B, (s * 1.62, -0.36, 0.95), (0.44, 0.5, 2.1), srgb("#a8926e"), bevel=0.06)
        block(B, (s * 1.62, -0.28, 2.15), (0.38, 0.34, 0.5), srgb("#b8a27c"), bevel=0.06)
    return B.finish(name, mat, coll)


def ruin_pillar(name, seed, coll, mat, h, cap=True):
    rng = random.Random(seed)
    B = Builder()
    c = srgb("#c0a884")
    block(B, (0, 0, 0.1), (0.8, 0.8, 0.34), srgb("#a8926e"), bevel=0.05)
    z = 0.27
    while z < h:
        d = rng.uniform(0.34, 0.46)
        k = rng.uniform(0.9, 1.08)
        ox, oy = rng.uniform(-0.02, 0.02), rng.uniform(-0.02, 0.02)
        r = 0.27 * (1 - 0.1 * z / h)
        lathe(B, [(r * 0.94, z), (r, z + 0.03), (r, z + d - 0.03), (r * 0.94, z + d)], 10, lambda p, k=k: tuple(v * k for v in c), center=(ox, oy, 0))
        z += d
    if cap:
        block(B, (0, 0, z + 0.06), (0.62, 0.62, 0.14), srgb("#d2bc98"), bevel=0.04)
        block(B, (0, 0, z + 0.2), (0.78, 0.78, 0.16), srgb("#c0a884"), bevel=0.05)
    else:
        for _ in range(3):
            a = rng.uniform(0, 6.28)
            block(B, (math.cos(a) * 0.75, math.sin(a) * 0.75, 0.1), (0.4, 0.34, 0.24), c, bevel=0.06, yaw=a, seed=a)
    return B.finish(name, mat, coll)


# ---- stone bridges -----------------------------------------------------------------------------------

def stone_bridge(name, seed, coll, mat, br, snow=False):
    """A humped stone bridge along x, `len` long and `width` wide, on round arches springing from the water."""
    rng = random.Random(seed)
    B = Builder()
    L, W, y0, rise = br["len"], br["width"], br["y"], br["rise"]

    def prof(x):
        t = min(1.0, abs(x) / (L / 2))
        return y0 + rise * (1 - t * t) ** 1.2
    wet = L - 3.2
    n = max(1, round(wet / 3.0))
    span = wet / n
    half = span / 2 - 0.3
    spring = 0.12
    arches = [(-wet / 2 + span * (i + 0.5), min(half, prof(-wet / 2 + span * (i + 0.5)) - spring - 0.36)) for i in range(n)]

    def in_arch(x, z, g=0.0):
        for c, b in arches:
            if z < spring:
                if abs(x - c) < half + g:
                    return True
            elif ((x - c) / (half + g)) ** 2 + ((z - spring) / (b + g)) ** 2 < 1:
                return True
        return False

    pal = ["#a48c68", "#b89e78", "#c8b08a", "#94805e", "#d2bc98"]
    trim = srgb("#d8c4a0")
    for s in (-1, 1):
        y = s * (W / 2 - 0.2)
        # spandrel stones, course by course up to the roadway
        z, row = -0.8, 0
        while z < y0 + rise:
            x = -L / 2 - (row % 2) * 0.2
            while x < L / 2:
                w = rng.uniform(0.32, 0.5)
                a, b = max(-L / 2, x), min(L / 2, x + w)
                x += w
                cx = (a + b) / 2
                if b - a < 0.08 or z > prof(cx) - 0.05 or in_arch(cx, z + 0.12, 0.13):
                    continue
                top = min(z + 0.25, prof(cx))
                c = srgb(rng.choice(pal))
                if z < 0.35:
                    c = lerp(c, srgb("#4a5238"), 0.55)  # weed at the waterline
                block(B, (cx, y, (z + top) / 2), (b - a - 0.012, 0.4 * rng.uniform(0.94, 1.05), top - z - 0.01), c, bevel=0.03, seed=rng.random(), ao=0.15)
            z += 0.25
            row += 1
        # rubble backing, so no daylight shows between the arches' crowns and the parapet
        m = int(L / 0.3)
        for i in range(m):
            cx = -L / 2 + (i + 0.5) * L / m
            lo = max([spring + b * math.sqrt(max(0.0, 1 - ((cx - c) / half) ** 2)) for c, b in arches if abs(cx - c) < half] or [-0.8])
            block(B, (cx, y, (lo + 0.06 + prof(cx)) / 2), (L / m + 0.01, 0.3, prof(cx) - lo - 0.04), srgb("#8a7654"), bevel=0, ao=0.1)
        # voussoirs round each arch
        for c, b in arches:
            m = max(9, int((half + b) * 1.6 / 0.24))
            for i in range(m):
                t = (i + 0.5) / m * math.pi
                px, pz = c + math.cos(t) * (half + 0.1), spring + math.sin(t) * (b + 0.1)
                seg = math.pi * (half + b) / 2 / m
                # a wedge pointing at the arch's centre
                u = Vector((math.cos(t) / half, 0, math.sin(t) / b)).normalized()
                v = Vector((-u.z, 0, u.x))
                P = Vector((px, y, pz))
                sh = rng.uniform(0.88, 1.08)
                cc = tuple(q * sh for q in trim)
                pts = []
                for du, dv in ((-0.12, -1), (0.12, -1.12), (0.12, 1.12), (-0.12, 1)):
                    for yy in (-0.24, 0.24):
                        pts.append(P + u * du + v * dv * seg * 0.48 + Vector((0, yy, 0)))
                hull(B, pts, lambda p, n: cc, smooth=0.1)
        # the parapet: upright stones under a coping, following the hump, taller piers at the ends
        x = -L / 2
        while x < L / 2 - 0.05:
            w = min(rng.uniform(0.34, 0.5), L / 2 - x)
            cx = x + w / 2
            c = srgb(rng.choice(pal))
            hh = 0.46 + rng.uniform(-0.03, 0.05)
            for part, (zz, dz, dy, cc) in enumerate(((prof(cx) + hh / 2 - 0.08, hh + 0.08, 0.34, c), (prof(cx) + hh + 0.02, 0.13, 0.46, trim))):
                block(B, (cx, y, zz), (w - 0.012, dy, dz), srgb("#f4e8f0") if snow and part else cc, bevel=0.03, seed=rng.random(), ao=0.12)
            x += w
        for e in (-1, 1):
            block(B, (e * (L / 2 - 0.05), y, y0 + 0.32), (0.56, 0.56, 1.0), srgb("#b89e78"), bevel=0.05, seed=e)
            block(B, (e * (L / 2 - 0.05), y, y0 + 0.88), (0.68, 0.68, 0.16), srgb("#f4e8f0") if snow else trim, bevel=0.05, seed=e + 5)
    # the vault under the roadway
    dark = srgb("#5a4a36")
    for c, b in arches:
        m = 12
        for i in range(m):
            t0, t1 = i / m * math.pi, (i + 1) / m * math.pi
            p0, p1 = (c + math.cos(t0) * half, spring + math.sin(t0) * b), (c + math.cos(t1) * half, spring + math.sin(t1) * b)
            yy = W / 2 - 0.1
            nn = Vector((-math.cos((t0 + t1) / 2), 0, -math.sin((t0 + t1) / 2)))
            B.face([Vector((p0[0], -yy, p0[1])), Vector((p1[0], -yy, p1[1])), Vector((p1[0], yy, p1[1])), Vector((p0[0], yy, p0[1]))], [solid_uv()] * 4, [dark] * 4, [nn] * 4)
        for e in (-1, 1):  # pier faces down to the bed
            xx = c + e * half
            q = [Vector((xx, -W / 2 + 0.1, -1.2)), Vector((xx, W / 2 - 0.1, -1.2)), Vector((xx, W / 2 - 0.1, spring)), Vector((xx, -W / 2 + 0.1, spring))]
            if e > 0:
                q = q[::-1]
            B.face(q, [solid_uv()] * 4, [dark] * 4, [Vector((-e, 0, 0))] * 4)
    # cutwaters on the piers between arches
    for i in range(1, n):
        x = -wet / 2 + span * i
        for s in (-1, 1):
            hull(B, [(x - 0.32, s * W / 2 * 0.98, -1.2), (x + 0.32, s * W / 2 * 0.98, -1.2), (x, s * (W / 2 + 0.42), -1.2),
                     (x - 0.32, s * W / 2 * 0.98, 0.7), (x + 0.32, s * W / 2 * 0.98, 0.7), (x, s * (W / 2 + 0.36), 0.62), (x, s * W / 2 * 0.98, 0.95)],
                 lambda p, n_: lerp(srgb("#5a5a40"), srgb("#b89e78"), max(0, min(1, p.z + 0.4))), smooth=0.1)
    # the roadway: worn boards laid across it, dusty with trodden earth
    x = -L / 2 - 0.3
    boards = ["#b08048", "#a07240", "#bc9058", "#947044", "#c49c62"]
    while x < L / 2 + 0.3:
        w = rng.uniform(0.17, 0.23)
        cx = x + w / 2
        z0, z1 = prof(x), prof(x + w)
        c = srgb("#ecdcea") if snow and rng.random() < 0.85 else srgb(rng.choice(boards))
        k = rng.uniform(0.86, 1.1)
        yy = W / 2 - 0.36
        off = rng.uniform(-0.012, 0.014)
        n_ = Vector((-(z1 - z0), 0, w)).normalized()
        g = 0.012
        for ya, yb in ((-yy, -yy * 0.33), (-yy * 0.33, yy * 0.33), (yy * 0.33, yy)):
            kk = k * (0.82 if abs(ya + yb) < 0.1 else 1.0)
            B.face([Vector((x + g, ya, z0 + off)), Vector((x + w - g, ya, z1 + off)), Vector((x + w - g, yb, z1 + off)), Vector((x + g, yb, z0 + off))],
                   [solid_uv()] * 4, [tuple(q * kk for q in c)] * 4, [n_] * 4)
        x += w
    # packed earth just beneath, showing dark in the gaps
    m = 24
    for i in range(m):
        a, b = -L / 2 - 0.3 + (L + 0.6) * i / m, -L / 2 - 0.3 + (L + 0.6) * (i + 1) / m
        yy = W / 2 - 0.1
        B.face([Vector((a, -yy, prof(a) - 0.05)), Vector((b, -yy, prof(b) - 0.05)), Vector((b, yy, prof(b) - 0.05)), Vector((a, yy, prof(a) - 0.05))],
               [solid_uv()] * 4, [srgb("#5a4028")] * 4, [UP] * 4)
    return B.finish(name, mat, coll)


def build_scenery(coll, mat):
    objs = []
    for kind in STONES:
        for v in range(6):
            n = (1, 2, 1, 3, 2, 1)[v]
            objs.append(stones(f"rock{kind}.{v}", 600 + v, coll, mat, kind, n, (0.24, 0.42), (0.55, 0.95), 0.75))
        for v in range(4):
            objs.append(stones(f"crag{kind}.{v}", 640 + v, coll, mat, kind, (6, 8, 7, 10)[v], (0.34, 0.62), (0.9, 1.9), 1.5))
        for v in range(3):
            objs.append(stones(f"cairn{kind}.{v}", 660 + v, coll, mat, kind, (4, 5, 6)[v], (0.22, 0.42), (0.45, 0.85), 1.2))
    for v in range(3):
        objs.append(palm(f"palm.{v}", 700 + v, coll, mat, 2.3 + v * 0.4))
    for v in range(2):
        objs.append(ember_tree(f"ember.{v}", 710 + v, coll, mat))
    objs.append(blossom_scrub("scrubWhite.0", 720, coll, mat, ["#fff8ec", "#f0e6d0", "#e8dcae"]))
    objs.append(blossom_scrub("scrubPink.0", 721, coll, mat, ["#ff3a92", "#e81a78", "#ff70b4"], twig="#4a2030"))
    objs.append(blossom_scrub("scrubPink.1", 722, coll, mat, ["#ff3a92", "#d81a88", "#ff86c0"], twig="#4a2030", n=5))
    objs.append(blossom_scrub("scrubViolet.0", 723, coll, mat, ["#8a5ac8", "#b086e0", "#6a3aa8"], twig="#4a4030", n=6, h=0.34))
    objs.append(blossom_scrub("scrubRose.0", 724, coll, mat, ["#e85a78", "#c83058", "#f08a9a"], twig="#6a4038", n=5, h=0.4))
    for v in range(3):
        objs.append(ruin_wall(f"ruinWall.{v}", 740 + v, coll, mat, 3.4 + v * 0.5, 1.5 + v * 0.3))
    objs.append(ruin_window("ruinWindow.0", 750, coll, mat))
    objs.append(ruin_pillar("ruinPillar.0", 755, coll, mat, 2.6))
    objs.append(ruin_pillar("ruinPillar.1", 756, coll, mat, 1.3, cap=False))
    with open(os.path.join(HERE, "bridges.json")) as f:
        for i, br in enumerate(json.load(f)):
            objs.append(stone_bridge(f"stoneBridge.{i}", 760 + i, coll, mat, br))
    return objs
