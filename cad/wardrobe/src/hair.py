"""Capelli a ciocche per l'avatar maschile (la versione femminile la ricava blender_hair.py). Unità mm, Z in alto, fronte = -Y.
Ogni ciocca parte dal cuoio capelluto, segue la forma della testa e poi cade: la sezione è una lente che si assottiglia."""
import math
import random
from pathlib import Path

import build123d as bd
from cad import model

C, R = (0.0, -0.052, 1.640), (0.078, 0.104, 0.092)  # ellissoide del cranio (m)


def add(a, b, k=1.0):
    return tuple(p + q * k for p, q in zip(a, b))


def dot(a, b):
    return sum(p * q for p, q in zip(a, b))


def unit(a):
    n = math.sqrt(dot(a, a)) or 1e-9
    return tuple(p / n for p in a)


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def scalp(direction, layer):
    k = 1 / math.sqrt(sum((d / (r * layer)) ** 2 for d, r in zip(direction, R)))
    return add(C, direction, k)


def normal(p):
    return unit(tuple((a - c) / r ** 2 for a, c, r in zip(p, C, R)))


def level(p):
    return math.sqrt(sum(((a - c) / r) ** 2 for a, c, r in zip(p, C, R)))


def limits(z):
    """Spazio da lasciare a petto e schiena (vestiti compresi) sotto al collo."""
    t = max(0.0, min(1.0, (1.55 - z) / 0.12))
    return -0.085 - 0.055 * t - 0.05 * max(0, min(1, (1.42 - z) / 0.12)), 0.03 + 0.085 * t


def grow(root, comb, layer, end_z=None, length=None, hug=1.0, fall=1.0, wave=0.0, phase=0.0, step=0.009):
    p, n = root, normal(root)
    d = unit(add(comb, n, -dot(comb, n)))
    side = 1 if root[1] > -0.035 or comb[1] > 0.75 else -1
    path, run = [p], 0.0
    while len(path) < 60:
        run += step
        n = normal(p)
        g = (0, 0, -1)
        d = unit(add(d, g, 0.16 * fall))
        if p[2] > 1.60:
            d = unit(add(d, n, -dot(d, n) * hug))
        q = add(p, d, step)
        lv = level(q)
        if lv < layer:
            q = tuple(c + (a - c) * layer / lv for a, c in zip(q, C))
        front, back = limits(q[2])
        if q[2] < 1.55:
            y = q[1]
            y = min(y, front) if side < 0 else max(y, back)
            q = (q[0], p[1] + max(-0.006, min(0.006, y - p[1])), q[2])
        if q[2] < 1.60 and wave:
            q = add(q, (math.cos(run * 60 + phase) * wave, math.sin(run * 60 + phase) * wave * 0.6, 0))
        d = unit(add(q, p, -1))
        path.append(q)
        p = q
        if (end_z is not None and p[2] < end_z) or (length is not None and run >= length):
            break
    return path


def resample(path, n):
    acc = [0.0]
    for a, b in zip(path, path[1:]):
        acc.append(acc[-1] + math.dist(a, b))
    out = []
    for i in range(n):
        s = acc[-1] * i / (n - 1)
        j = max(1, next((k for k, v in enumerate(acc) if v >= s - 1e-9), len(acc) - 1))
        u = (s - acc[j - 1]) / max(1e-9, acc[j] - acc[j - 1])
        out.append(tuple(a + (b - a) * u for a, b in zip(path[j - 1], path[j])))
    return out


def lock(path, width, thick, stations=9, tip=0.22, root=0.55, sides=8):
    pts = resample(path, stations)
    rings = []
    for i, p in enumerate(pts):
        t = unit(add(pts[min(i + 1, stations - 1)], pts[max(i - 1, 0)], -1))
        n = normal(p) if p[2] > 1.56 else unit((p[0] * 1.2, p[1] + 0.045, 0))
        n = unit(add(n, t, -dot(n, t)))
        b = cross(t, n)
        u = i / (stations - 1)
        k = (root + (1 - root) * min(1, u / 0.2)) * (1 if u < 0.6 else 1 - (1 - tip) * ((u - 0.6) / 0.4) ** 1.5)
        w, h = width * k / 2, thick * (0.4 + 0.6 * k) / 2
        ring = [add(add(p, b, w * math.cos(a)), n, h * math.sin(a) * (1.0 if math.sin(a) > 0 else 0.6)) for a in [2 * math.pi * j / sides for j in range(sides)]]
        rings.append(bd.Wire.make_polygon([tuple(1000 * v for v in q) for q in ring], close=True))
    return bd.Solid.make_loft(rings, ruled=True)


def head_of(locks, name):
    part = bd.Compound(label=name, children=locks)
    for k in locks:
        k.color = "#4f3423"
    return part


def parted(end_front, end_back, x0, wave, width, back_comb):
    """Capelli con la riga: le ciocche scendono ai due lati e dietro."""
    rnd = random.Random(7)
    locks = []
    for layer, count, grow_w in ((1.03, 11, 1.15), (1.075, 11, 1.0), (1.115, 8, 0.8)):
        for side in (1, -1):
            for i in range(count):
                u = (i + (0.5 if layer > 1.05 else 0) * 0.8) / count
                a = math.radians(38 + 92 * u)  # dalla fronte alla nuca, lungo la riga
                root = scalp((x0 + side * 0.03, -math.cos(a), math.sin(a)), layer)
                comb = (side * 1.0, back_comb * (1 - u) + 0.25 + 0.5 * u, -0.1)
                end = end_front + (end_back - end_front) * min(1, u * 1.6) + rnd.uniform(-0.014, 0.014)
                path = grow(root, comb, layer, end_z=end, wave=wave, phase=rnd.uniform(0, 6))
                locks.append(lock(path, width * grow_w * rnd.uniform(0.9, 1.1), 0.011, 12))
    for layer in (1.04, 1.09):  # nuca
        for i in range(9):
            a = math.radians(-76 + 152 * i / 8 + (8 if layer > 1.05 else 0))
            root = scalp((math.sin(a) * 0.5, 0.55, 0.85), layer)
            path = grow(root, (math.sin(a), 0.9 * math.cos(a) + 0.2, -0.3), layer, end_z=end_back + rnd.uniform(-0.014, 0.014), wave=wave, phase=rnd.uniform(0, 6))
            locks.append(lock(path, width * 1.15, 0.012, 12))
    return locks


@model
def hair_long():
    return head_of(parted(1.415, 1.375, 0.0, 0.0011, 0.030, 0.75), "hair_long")


@model
def hair_medium():
    return head_of(parted(1.565, 1.545, 0.28, 0.0008, 0.028, 0.95), "hair_medium")


@model
def hair_short():
    rnd = random.Random(3)
    locks = []
    for layer, rows in ((1.035, 7), (1.075, 6)):
        for r in range(rows):  # dalla nuca alla fronte, pettinati in avanti e di lato
            a = math.radians(140 - (100 * r / (rows - 1)))
            half = 0.74 if 45 < math.degrees(a) < 125 else 0.6
            for j in range(9):
                x = -half + 2 * half * j / 8 + rnd.uniform(-0.05, 0.05)
                root = scalp((x, -math.cos(a) * 1.0, math.sin(a) + 0.05), layer)
                if root[2] < 1.672:
                    continue
                comb = (0.45 + rnd.uniform(-0.25, 0.25) + x * 0.5, -1.0, 0.2)
                path = grow(root, comb, layer + 0.02, length=rnd.uniform(0.036, 0.048), hug=0.75, fall=0.35)
                locks.append(lock(path, 0.020, 0.010, 7, tip=0.25))
    return head_of(locks, "hair_short")


@model
def hair_curly():
    rnd = random.Random(5)
    locks, n = [], 165
    for i in range(n):  # riccioli distribuiti su tutto il cuoio capelluto
        z = 1 - 1.32 * (i + 0.5) / n
        t = i * math.pi * (3 - math.sqrt(5))
        q = math.sqrt(max(0, 1 - z * z))
        d = (q * math.cos(t), q * math.sin(t), z)
        root = scalp(d, 1.0)
        if d[1] < -0.35 and root[2] < 1.700 or d[1] < 0.15 and root[2] < 1.655:
            continue
        nrm = normal(root)
        e1 = unit(cross(nrm, (0.3, 0.2, 1)))
        e2 = cross(nrm, e1)
        ph, rad, turn = rnd.uniform(0, 6.28), rnd.uniform(0.0065, 0.0085), rnd.choice((-1, 1))
        path = []
        for k in range(11):
            a = ph + turn * k * 0.72
            path.append(add(add(add(root, nrm, 0.002 + 0.0017 * k), e1, rad * math.cos(a)), e2, rad * math.sin(a)))
        locks.append(lock(path, 0.0150, 0.0135, 9, tip=0.45, root=0.8, sides=6))
    return head_of(locks, "hair_curly")


@model
def hair_bun():
    rnd = random.Random(9)
    knot = (0.0, 0.052, 1.722)
    locks = []
    for i in range(34):  # dall'attaccatura verso lo chignon
        a = 2 * math.pi * i / 34
        d = (math.sin(a), -math.cos(a), 0.50 if math.cos(a) > 0.3 else 0.20 if math.cos(a) > -0.3 else -0.50)
        if math.cos(a) > 0.3:
            d = (d[0], d[1], 0.62)
        start = scalp(unit((d[0] * R[0], d[1] * R[1], d[2] * R[2])), 1.03)
        pts = []
        for k in range(12):
            u = k / 11
            q = add(start, add(knot, start, -1), u)
            lv = level(q)
            m = 1.03 + 0.05 * math.sin(math.pi * u)
            pts.append(tuple(c + (v - c) * m / lv for v, c in zip(q, C)) if lv < m else q)
        locks.append(lock(pts, 0.021, 0.009, 9, tip=0.5))
    for i in range(9):  # lo chignon: ciocche avvolte
        tilt = math.pi * i / 9
        ax = unit((math.cos(tilt), math.sin(tilt) * 0.6, 0.45 + 0.3 * math.sin(3 * tilt)))
        e1 = unit(cross(ax, (0.1, 0.9, 0.3)))
        e2 = cross(ax, e1)
        centre = (0.0, 0.070, 1.736)
        rad = 0.021 + rnd.uniform(-0.002, 0.002)
        path = [add(add(centre, e1, rad * math.cos(t)), e2, rad * math.sin(t)) for t in [0.2 + 5.6 * k / 13 for k in range(14)]]
        locks.append(lock(path, 0.017, 0.016, 11, tip=0.6, root=0.8))
    return head_of(locks, "hair_bun")


if __name__ == "__main__":
    out = Path(__file__).parent.parent / "GLB"
    out.mkdir(exist_ok=True)
    for make in (hair_long, hair_medium, hair_short, hair_curly, hair_bun):
        handle = make()
        handle.export(str(out / f"{make.__name__}.glb"), tolerance=6)
        print("MODEL", make.__name__, handle.id)
