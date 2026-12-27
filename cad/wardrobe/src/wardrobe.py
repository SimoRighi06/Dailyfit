"""Pantaloni, felpe e scarpe dell'avatar, costruiti sulle sezioni del corpo maschile (body.json, da blender_sections.py).
Unità mm, Z in alto, fronte = -Y. Le versioni da donna le ricava blender_export.py."""
import json
import math
from pathlib import Path

import build123d as bd
from cad import model

N = 40
ANGLES = [2 * math.pi * i / N for i in range(N)]


def data():
    with open(Path(__file__).with_name("body.json")) as f:
        return {k: {float(z): h for z, h in d.items() if h} for k, d in json.load(f).items()}


def ray(hull, cx, cy, t):
    dx, dy = math.cos(t), math.sin(t)
    best = 0.0
    for i in range(len(hull)):
        ax, ay = hull[i][0] - cx, hull[i][1] - cy
        ex, ey = hull[(i + 1) % len(hull)][0] - cx - ax, hull[(i + 1) % len(hull)][1] - cy - ay
        den = dx * ey - dy * ex
        if abs(den) < 1e-9:
            continue
        r, s = (ax * ey - ay * ex) / den, (ax * dy - ay * dx) / den
        if r > 0 and -1e-6 <= s <= 1 + 1e-6:
            best = max(best, r)
    return best


def wire(points):
    return bd.Wire([bd.Spline(*[(1000 * x, 1000 * y, 1000 * z) for x, y, z in points], periodic=True)])


def lerp_table(table, z):
    ks = sorted(table)
    lo = max((k for k in ks if k <= z), default=ks[0])
    hi = min((k for k in ks if k >= z), default=ks[-1])
    u = 0 if hi == lo else (z - lo) / (hi - lo)
    a, b = table[lo], table[hi]
    return [p * (1 - u) + q * u for p, q in zip(a, b)]


def loft(rings):
    return bd.Solid.make_loft([wire(r) for r in rings], ruled=False)


# ---------------------------------------------------------------- pantaloni
def pants(thigh, knee, hem, hem_z):
    """thigh, knee, hem: agio (m) alla coscia, al ginocchio e al fondo; hem_z: altezza del fondo."""
    d = data()
    cy = -0.02
    hips = {z: [ray(h, 0, cy, t) for t in ANGLES] for z, h in d["hips"].items()}
    rings = []
    for z, ease in ((1.035, 0.006), (1.0, 0.007), (0.95, 0.008), (0.90, 0.008 + thigh * 0.3), (0.85, 0.008 + thigh * 0.6), (0.805, 0.008 + thigh * 0.7)):
        r = lerp_table(hips, z)
        rings.append([((q + ease) * math.cos(t), cy + (q + ease) * math.sin(t), z) for q, t in zip(r, ANGLES)])
    result = loft(rings)

    centre, radius = {}, {}
    for z, h in d["leg"].items():
        if z < 0.12:
            continue
        xs, ys = [p[0] for p in h], [p[1] for p in h]
        c = ((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2)
        centre[z], radius[z] = c, [ray(h, *c, t) for t in ANGLES]

    def ease(z):
        if z > 0.48:
            return knee + (thigh - knee) * min(1, (z - 0.48) / 0.26)
        return hem + (knee - hem) * max(0, (z - 0.10) / 0.38)

    for side in (1, -1):
        rings = []
        for z in (0.86, 0.79, 0.72, 0.62, 0.52, 0.42, 0.32, 0.22, 0.13, hem_z):
            q = max(0.12, min(0.79, z))
            (cx, cyy), r = lerp_table(centre, q), lerp_table(radius, q)
            if z > 0.8:
                cx, cyy = 0.093, -0.018
                r = [0.074] * N
            # sotto al ginocchio il tessuto cade dritto: niente polpaccio in rilievo
            if z < 0.5:
                m = sum(r) / N
                r = [m * 0.5 + 0.5 * v for v in r]
            pts = []
            for v, t in zip(r, ANGLES):
                e = ease(z) if z <= 0.8 else 0
                x = cx + (v + e) * math.cos(t)
                if z > 0.55:
                    x = max(x, 0.005)
                pts.append((side * x, cyy + (v + e) * math.sin(t), z))
            rings.append(pts)
        result = result.fuse(loft(rings))
    part = result.clean()
    part.label, part.color = "pants", "#2f4166"
    return part


# ---------------------------------------------------------------- felpe
def ring(c, e1, e2, radius, side):
    pts = [c + e1 * (radius * math.cos(t)) + e2 * (radius * math.sin(t)) for t in ANGLES]
    return [(side * p.X, p.Y, p.Z) for p in pts]


def sweat(ease, hem, sleeve_ease, neck, hood):
    d = data()
    cy, wmax = -0.025, 0.19
    torso = {z: [min(ray(h, 0, cy, t), (0.172 if z < 1.34 else 0.186) / max(abs(math.cos(t)), 1e-3)) for t in ANGLES] for z, h in d["torso"].items()}
    chest = [max(torso[z][i] for z in (1.24, 1.30)) for i in range(N)]
    rings = []
    # orlo a costine: stretto in basso, poi il tessuto sbuffa
    for z, grow in ((hem, -0.006), (hem + 0.045, -0.004), (hem + 0.075, 0.010), (1.06, 0.006), (1.14, 0.002), (1.22, 0), (1.29, 0), (1.35, 0), (1.40, 0), (1.44, 0)):
        pts = []
        for r, c, t in zip(lerp_table(torso, max(z, 0.9)), chest, ANGLES):
            r = r + ease
            if z < 1.29:
                r = max(r, (c + ease) * 0.97)
            r = min(r + grow, (wmax + ease * 0.45 + grow) / max(abs(math.cos(t)), 1e-3))
            pts.append((r * math.cos(t), cy + r * math.sin(t), z))
        rings.append(pts)
    ry, depth, tilt, rz = -0.022, 0.066, 0.016, 1.487
    rings.append([(neck * math.cos(t), ry + depth * math.sin(t), rz + tilt * math.sin(t)) for t in ANGLES])
    result = loft(rings)

    S, A = bd.Vector(0.19, 0, 1.42), bd.Vector(0.6111623, 0, -0.79).normalized()
    e1 = bd.Vector(0, 1, 0)
    e2 = A.cross(e1).normalized()
    arm = d["arm"]
    for side in (1, -1):
        rings = []
        for s in (-0.015, 0.05, 0.11, 0.17, 0.225):  # braccio, dritto
            h = arm[min((q for q in arm if q >= 0.16), key=lambda q: abs(q - max(s, 0.16)))]
            us, vs = [p[0] for p in h], [p[1] for p in h]
            cu, cv = (min(us) + max(us)) / 2, (min(vs) + max(vs)) / 2
            rb = min(max(math.hypot(p[0] - cu, p[1] - cv) for p in h), 0.052) + sleeve_ease
            drop = 0.022 if s < 0 else 0.008 if s < 0.08 else 0.0
            c = S + A * s + e1 * cu + e2 * (cv - drop)
            rings.append(ring(c, e1, e2, rb, side))
        # avambraccio: segue la piega in avanti; il polsino a costine stringe
        for s, k in ((0.32, 1), (0.38, 1), (0.43, 1.0), (0.455, 0.9), (0.475, 0.42), (0.51, 0.36)):
            x, y, z, r, far, dx, dy, dz = lerp_table(d["forearm"], s)
            axis = bd.Vector(dx, dy, dz).normalized()
            f1 = (e1 - axis * e1.dot(axis)).normalized()
            rings.append(ring(bd.Vector(x, y, z), f1, axis.cross(f1).normalized(), far + 0.002 + sleeve_ease * k, side))
        result = result.fuse(loft(rings))
    if hood:
        rings = []
        for i in range(13):  # cappuccio abbassato: un rotolo che cresce verso la nuca e scende sulla schiena
            a = math.radians(-84 + i * (348 / 12))
            k = max(0, math.sin((a + math.radians(84)) / math.radians(348) * math.pi)) ** 1.6
            w, hgt = 0.009 + 0.034 * k, 0.012 + 0.046 * k
            c = ((neck + 0.012 + 0.018 * k) * math.cos(a), ry + (depth + 0.012 + 0.022 * k) * math.sin(a), rz + tilt * math.sin(a) - 0.004 + 0.006 * k)
            out = (math.cos(a), math.sin(a))
            rings.append([(c[0] + out[0] * (w * math.cos(t) + 0.5 * w * k * (1 - math.sin(t))), c[1] + out[1] * (w * math.cos(t) + 0.5 * w * k * (1 - math.sin(t))), c[2] + hgt * math.sin(t) - 0.62 * hgt * k) for t in ANGLES])
        roll = loft(rings)
        roll.label, roll.color = "hood", "#9a8f80"
    part = result.clean()
    part.label, part.color = "sweat", "#9a8f80"
    if hood:  # due solidi: li unisce la voxelizzazione in Blender
        return bd.Compound(label="hoodie", children=[part, roll])
    return part


# ---------------------------------------------------------------- scarpe (piede destro, x > 0)
# forma della scarpa: quota y -> centro x, mezza larghezza; punta e tallone si chiudono a ellisse
LAST = {-0.224: (0.193, 0.044), -0.19: (0.198, 0.049), -0.15: (0.2035, 0.053), -0.12: (0.206, 0.053), -0.085: (0.2065, 0.0475),
        -0.045: (0.2045, 0.042), 0.0: (0.202, 0.040), 0.062: (0.200, 0.038)}
TOE, HEEL = -0.226, 0.060


def last(y, grow=0.0):
    """(centro, mezza larghezza) della scarpa a quota y."""
    lo, hi = TOE - grow, HEEL + grow
    c, w = smooth(LAST, y)
    w += grow
    if y < lo + 0.052:
        w *= math.sqrt(max(0, 1 - ((lo + 0.052 - y) / 0.052) ** 2))
    if y > hi - 0.040:
        w *= math.sqrt(max(0, 1 - ((y - hi + 0.040) / 0.040) ** 2))
    return c, w


def smooth(table, y):
    """Interpolazione cubica (Catmull-Rom) di una tabella."""
    ks = sorted(table)
    y = max(ks[0], min(ks[-1], y))
    i = max(0, min(len(ks) - 2, sum(k <= y for k in ks) - 1))
    a, b, c, d = (table[ks[max(0, min(len(ks) - 1, j))]] for j in (i - 1, i, i + 1, i + 2))
    u = (y - ks[i]) / (ks[i + 1] - ks[i])
    return [0.5 * (2 * q + (r - p) * u + (2 * p - 5 * q + 4 * r - s) * u * u + (3 * q - p - 3 * r + s) * u ** 3) for p, q, r, s in zip(a, b, c, d)]


def sole_outline(grow):
    n, lo, hi = 22, TOE - grow, HEEL + grow
    ys = [(lo + hi) / 2 - (hi - lo) / 2 * math.cos(math.pi * i / n) for i in range(n + 1)]
    side = [(y, *last(y, grow)) for y in ys]
    return [(c - w, y) for y, c, w in side[:-1]] + [(c + w, y) for y, c, w in side[:0:-1]]


def plate(points, z0, z1, scale=1.0):
    w = bd.Wire([bd.Spline(*[(1000 * x, 1000 * y, 1000 * z0) for x, y in points], periodic=True)])
    return bd.extrude(bd.Face(w), amount=1000 * (z1 - z0), dir=(0, 0, 1))


HEIGHT = {-0.226: (0.024,), -0.20: (0.036,), -0.17: (0.043,), -0.14: (0.051,), -0.11: (0.064,), -0.08: (0.080,), -0.055: (0.093,),
          -0.02: (0.084,), 0.01: (0.080,), 0.04: (0.092,), 0.062: (0.096,)}


def arch(y, t, grow=0.0):
    """Punto della tomaia alla quota y; t da 0 (lato esterno) a pi (interno)."""
    c, w = last(y)
    h = smooth(HEIGHT, y)[0]
    if y < TOE + 0.03:
        h *= 0.55 + 0.45 * math.sqrt(max(0, 1 - ((TOE + 0.03 - y) / 0.03) ** 2))
    e = 0.72  # superellisse: fianchi dritti e dorso tondo
    cx, sz = math.cos(t), math.sin(t)
    return (c + (w + grow) * math.copysign(abs(cx) ** e, cx), y, (h + grow) * abs(sz) ** e)


def shoe(boot):
    rings = []
    for y in (-0.2245, -0.221, -0.214, -0.20, -0.18, -0.155, -0.13, -0.105, -0.08, -0.055, -0.03, -0.005, 0.02, 0.038, 0.05, 0.056, 0.0588):
        pts = [bd.Vector(*(1000 * v for v in arch(y, math.pi * i / 16))) for i in range(17)]
        rings.append(bd.Wire([bd.Spline(*pts), bd.Line(pts[-1], pts[0])]))
    upper = bd.Solid.make_loft(rings, ruled=False)
    ankle = bd.Pos(202, 4, 52) * bd.extrude(bd.Ellipse(33, 48), 90)
    if boot:
        shaft = []
        for z, gx, gy in ((0.05, 0.036, 0.052), (0.10, 0.038, 0.054), (0.15, 0.040, 0.054), (0.205, 0.043, 0.056)):
            shaft.append([(0.202 + gx * math.cos(t), -0.006 + gy * math.sin(t), z) for t in ANGLES])
        upper = upper.fuse(loft(shaft))
        ankle = bd.Pos(202, -6, 70) * bd.extrude(bd.Ellipse(36, 48), 200)
    upper = upper.cut(ankle)
    upper.label = "shoe"

    lift = -0.030 if boot else -0.024
    outline = sole_outline(0.0045 if boot else 0.0035)
    mid = plate(outline, lift + 0.006, 0.012)
    try:
        mid = bd.fillet(mid.faces().sort_by(bd.Axis.Z)[-1].edges(), 3)
    except Exception:
        pass
    mid.label = "sole"
    out = plate(sole_outline(0.0025 if boot else 0.0015), lift, lift + 0.0065)
    out.label = "outsole"

    laces = []
    for i in range(6 if boot else 5):
        y = -0.135 + i * 0.0155
        path = [arch(y + 0.004 * math.sin(math.pi * j / 6), math.radians(58 + 64 * j / 6), grow=0.001) for j in range(7)]
        spline = bd.Spline(*[(1000 * x, 1000 * q, 1000 * z) for x, q, z in path])
        laces.append(bd.sweep(bd.Plane(spline @ 0, z_dir=spline % 0) * bd.Circle(2.3), path=spline))
    if boot:
        for i in range(4):
            z = 0.112 + i * 0.024
            arc = bd.Spline(*[(1000 * (0.202 + 0.0415 * math.cos(a)), 1000 * (-0.006 - 0.0565 * math.sin(a)), 1000 * z) for a in [math.radians(55 + 70 * j / 6) for j in range(7)]])
            laces.append(bd.sweep(bd.Plane(arc @ 0, z_dir=arc % 0) * bd.Circle(2.3), path=arc))
    lace = bd.Compound(label="lace", children=[bd.Solid(s.solids()[0].wrapped) for s in laces])
    # linguetta
    tongue = bd.Pos(203, -53, 90) * bd.Rot(24, 0, 0) * bd.Box(40, 5, 28)
    tongue = bd.fillet(tongue.edges(), 1.8)
    tongue.label = "tongue"
    upper.color, mid.color, out.color = "#f2f2ee", "#ffffff", "#c9c6bd"
    parts = [upper, mid, out, lace] + ([] if boot else [tongue])
    return bd.Compound(label="boot" if boot else "sneaker", children=parts)


PANTS = {
    "slim": dict(thigh=0.007, knee=0.007, hem=0.008, hem_z=0.075),
    "regular": dict(thigh=0.014, knee=0.020, hem=0.030, hem_z=0.055),
    "wide": dict(thigh=0.026, knee=0.042, hem=0.062, hem_z=0.030),
}
SWEATS = {
    "slim": dict(ease=0.014, hem=0.915, sleeve_ease=0.010, neck=0.073),
    "regular": dict(ease=0.022, hem=0.90, sleeve_ease=0.016, neck=0.075),
    "oversize": dict(ease=0.042, hem=0.865, sleeve_ease=0.028, neck=0.079),
}


@model
def pants_slim():
    return pants(**PANTS["slim"])


@model
def pants_regular():
    return pants(**PANTS["regular"])


@model
def pants_wide():
    return pants(**PANTS["wide"])


@model
def crew_slim():
    return sweat(**SWEATS["slim"], hood=False)


@model
def crew_regular():
    return sweat(**SWEATS["regular"], hood=False)


@model
def crew_oversize():
    return sweat(**SWEATS["oversize"], hood=False)


@model
def hoodie_slim():
    return sweat(**SWEATS["slim"], hood=True)


@model
def hoodie_regular():
    return sweat(**SWEATS["regular"], hood=True)


@model
def hoodie_oversize():
    return sweat(**SWEATS["oversize"], hood=True)


@model
def sneaker():
    return shoe(False)


@model
def boot():
    return shoe(True)


if __name__ == "__main__":
    import sys
    wanted = sys.argv[1:]
    out = Path(__file__).parent.parent / "GLB"
    out.mkdir(exist_ok=True)
    for make in (pants_slim, pants_regular, pants_wide, crew_slim, crew_regular, crew_oversize, hoodie_slim, hoodie_regular, hoodie_oversize, sneaker, boot):
        if wanted and make.__name__ not in wanted:
            continue
        handle = make()
        handle.export(str(out / f"{make.__name__}.glb"), **(dict(tolerance=0.5, angle=24) if make in (sneaker, boot) else dict(tolerance=1.5)))
        print("MODEL", make.__name__, handle.id)
