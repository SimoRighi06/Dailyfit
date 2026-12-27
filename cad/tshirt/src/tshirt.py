"""T-shirt parametriche (tre vestibilità) sulle sezioni del corpo maschile dell'avatar.
Unità mm, Z in alto, fronte = -Y. Le sezioni vengono da male_sections.json; quelle da donna le ricava blender_export.py."""
import json
import math
from pathlib import Path

import build123d as bd
from cad import model

N = 40  # punti per sezione

CY = -0.025  # centro delle sezioni (Y)
WMAX = 0.19  # mezza larghezza massima
RING = (-0.022, 0.066, 0.016)  # girocollo: centro Y, mezza profondità, inclinazione


def data():
    with open(Path(__file__).with_name("male_sections.json")) as f:
        return json.load(f)


def ray(hull, cx, cy, t):
    """Distanza dal centro (cx, cy) al contorno convesso, nella direzione t."""
    dx, dy = math.cos(t), math.sin(t)
    best = 0.0
    for i in range(len(hull)):
        ax, ay = hull[i][0] - cx, hull[i][1] - cy
        bx, by = hull[(i + 1) % len(hull)]
        ex, ey = bx - cx - ax, by - cy - ay
        den = dx * ey - dy * ex
        if abs(den) < 1e-9:
            continue
        r = (ax * ey - ay * ex) / den
        s = (ax * dy - ay * dx) / den
        if r > 0 and -1e-6 <= s <= 1 + 1e-6:
            best = max(best, r)
    return best


def wire(points):
    return bd.Wire([bd.Spline(*points, periodic=True)])


def shirt(ease, hem, drape, sleeve, cuff_ease, neck):
    """ease: agio al torace (m); hem: altezza orlo; drape: quanto cade dritta dal petto (0-1); sleeve: lunghezza manica."""
    d = data()
    torso = {float(k): v for k, v in d["torso"].items()}  # quota -> contorno
    zs = sorted(torso)
    angles = [2 * math.pi * i / N for i in range(N)]
    cy = CY
    # sotto le ascelle le sezioni includono un po' di braccio: si taglia la larghezza
    limit = {z: 0.172 if z < 1.34 else 0.186 for z in zs}
    radius = {z: [min(ray(torso[z], 0, cy, t), limit[z] / max(abs(math.cos(t)), 1e-3)) for t in angles] for z in zs}
    chest = [max(radius[z][i] for z in (1.24, 1.30)) for i in range(N)]

    def around(z, i):
        lo = max((k for k in zs if k <= z), default=zs[0])
        hi = min((k for k in zs if k >= z), default=zs[-1])
        u = 0 if hi == lo else (z - lo) / (hi - lo)
        return radius[lo][i] * (1 - u) + radius[hi][i] * u

    wires = []
    for z in [hem, hem + 0.07] + [z for z in (1.06, 1.14, 1.22, 1.29, 1.35, 1.40, 1.44) if z > hem + 0.09]:
        pts = []
        for i, t in enumerate(angles):
            r = around(z, i) + ease
            if z < 1.29:  # sotto il petto il tessuto cade, non segue la vita
                r = max(r, (chest[i] + ease) * drape)
            r = min(r, (WMAX + ease * 0.45) / max(abs(math.cos(t)), 1e-3))
            pts.append((1000 * r * math.cos(t), 1000 * (cy + r * math.sin(t)), 1000 * z))
        wires.append(wire(pts))
    ry, depth, tilt = RING
    rx, rz = neck, 1.483
    wires.append(wire([(1000 * rx * math.cos(t), 1000 * (ry + depth * math.sin(t)), 1000 * (rz + tilt * math.sin(t))) for t in angles]))
    result = bd.Solid.make_loft(wires, ruled=False)

    S, A = bd.Vector(*d["S"]) * 1000, bd.Vector(*d["A"]).normalized()
    e1 = bd.Vector(0, 1, 0)
    e2 = A.cross(e1).normalized()
    arm = {float(k): v["hull"] for k, v in d["arm"].items()}
    for side in (1, -1):
        rings = []
        for s in (-0.015, 0.05, 0.11, sleeve * 0.75, sleeve):
            h = arm[min(arm, key=lambda k: abs(k - max(s, 0.14)))]
            cu = (min(p[0] for p in h) + max(p[0] for p in h)) / 2
            cv = (min(p[1] for p in h) + max(p[1] for p in h)) / 2
            rb = max(math.hypot(p[0] - cu, p[1] - cv) for p in h) + cuff_ease
            drop = 0.022 if s < 0 else 0.008 if s < 0.08 else 0.0  # la spalla scende, niente punte
            centre = S + A * (s * 1000) + e1 * (cu * 1000) + e2 * ((cv - drop) * 1000)
            pts = []
            for t in angles:
                p = centre + e1 * (1000 * rb * math.cos(t)) + e2 * (1000 * rb * math.sin(t))
                pts.append((side * p.X, p.Y, p.Z))
            rings.append(wire(pts))
        result = result.fuse(bd.Solid.make_loft(rings, ruled=False))
    part = result.clean()
    part.label = "tshirt"
    part.color = "#e8e6e1"
    return part


FITS = {
    "slim": dict(ease=0.007, hem=0.935, drape=0.86, sleeve=0.19, cuff_ease=0.005, neck=0.074),
    "regular": dict(ease=0.012, hem=0.93, drape=0.93, sleeve=0.21, cuff_ease=0.009, neck=0.074),
    "oversize": dict(ease=0.032, hem=0.86, drape=1.0, sleeve=0.28, cuff_ease=0.022, neck=0.082),
}


@model
def male_slim():
    return shirt(**FITS["slim"])


@model
def male_regular():
    return shirt(**FITS["regular"])


@model
def male_oversize():
    return shirt(**FITS["oversize"])


if __name__ == "__main__":
    for make in (male_slim, male_regular, male_oversize):
        handle = make()
        handle.export(str(Path(__file__).parent.parent / "GLB" / f"{make.__name__}.glb"), tolerance=1.5)
