"""
Costruisce public/avatar/fitday-human.dat a partire dalla base mesh e dai target MakeHuman (CC0).

Formato (poi compresso gzip):
  u32 lunghezza header JSON | header JSON (utf8) | padding a 4 | sezioni binarie (offset nel header)

Unità: decimetri (come MakeHuman). Il client converte in metri.

Uso (serve Python 3 + numpy):
  git clone --depth 1 --filter=blob:none --sparse https://github.com/makehumancommunity/makehuman.git mh
  cd mh && git sparse-checkout set makehuman/data/3dobjs makehuman/data/targets && cd ..
  MH_DATA=mh/makehuman/data python3 scripts/avatar/build_human.py public/avatar/fitday-human.dat
"""
import json, struct, gzip, os, sys
import numpy as np

ROOT = os.environ.get("MH_DATA") or os.path.join(os.path.dirname(__file__), "repo/makehuman/data")
T = os.path.join(ROOT, "targets")
OUT = sys.argv[1] if len(sys.argv) > 1 else "fitday-human.dat"

# ---------------------------------------------------------------- base mesh
V = []
groups = {}
g = None
for line in open(os.path.join(ROOT, "3dobjs/base.obj")):
    if line.startswith("v "):
        V.append([float(x) for x in line.split()[1:4]])
    elif line.startswith("g "):
        g = line.split()[1]
        groups.setdefault(g, [])
    elif line.startswith("f "):
        groups[g].append([int(p.split("/")[0]) - 1 for p in line.split()[1:]])
V = np.array(V, dtype=np.float64)

PARTS = {
    "body": ["body"],
    "tights": ["helper-tights"],
    "hair": ["helper-hair"],
    "eyeL": ["helper-l-eye"],
    "eyeR": ["helper-r-eye"],
    "lashes": ["helper-l-eyelashes-1", "helper-l-eyelashes-2", "helper-r-eyelashes-1", "helper-r-eyelashes-2"],
}
JOINTS = [
    "ground", "pelvis", "spine-3", "spine-1", "neck", "head", "head-2", "mouth", "jaw",
    "l-shoulder", "l-elbow", "l-hand", "r-shoulder", "r-elbow", "r-hand",
    "l-upper-leg", "l-knee", "l-ankle", "l-foot-1", "l-foot-2", "r-upper-leg", "r-knee", "r-ankle", "r-foot-1", "r-foot-2",
    "l-eye", "r-eye", "l-clavicle", "r-clavicle",
]

keep = set()
for names in PARTS.values():
    for n in names:
        for f in groups[n]:
            keep.update(f)
joint_verts = {}
for j in JOINTS:
    vs = sorted({i for f in groups["joint-" + j] for i in f})
    joint_verts[j] = vs
    keep.update(vs)
keep = sorted(keep)
remap = {o: n for n, o in enumerate(keep)}
N = len(keep)
P = V[keep]

def tris(names):
    out = []
    for n in names:
        for f in groups[n]:
            f = [remap[i] for i in f]
            if len(f) == 4:
                out += [f[0], f[1], f[2], f[0], f[2], f[3]]
            else:
                out += f[:3]
    return np.array(out, dtype=np.uint32)

part_idx = {k: tris(v) for k, v in PARTS.items()}
part_verts = {k: np.unique(v) for k, v in part_idx.items()}

# ---------------------------------------------------------------- target
def load_target(rel):
    d = {}
    for line in open(os.path.join(T, rel)):
        if not line.strip() or line.startswith("#"):
            continue
        a = line.split()
        i = int(a[0])
        if i in remap:
            d[remap[i]] = np.array([float(a[1]), float(a[2]), float(a[3])])
    return d

def combine(*pairs):
    out = {}
    for w, d in pairs:
        for i, v in d.items():
            out[i] = out.get(i, 0) + w * v
    return out

morphs = []  # (name, dict)
for gnd in ("female", "male"):
    for m in ("minmuscle", "averagemuscle", "maxmuscle"):
        for w in ("minweight", "averageweight", "maxweight"):
            d = load_target(f"macrodetails/universal-{gnd}-young-{m}-{w}.target")
            if d:
                morphs.append((f"u-{gnd}-{m}-{w}", d))
    for w in ("minweight", "averageweight", "maxweight"):
        for h in ("minheight", "maxheight"):
            morphs.append((f"h-{gnd}-{w}-{h}", load_target(f"macrodetails/height/{gnd}-young-averagemuscle-{w}-{h}.target")))
    races = [load_target(f"macrodetails/{r}-{gnd}-young.target") for r in ("caucasian", "african", "asian")]
    morphs.append((f"race-{gnd}", combine(*[(1 / 3, r) for r in races])))
for cup in ("mincup", "maxcup"):
    morphs.append((f"breast-{cup}", load_target(f"breast/female-young-averagemuscle-averageweight-{cup}-averagefirmness.target")))

FACE = [
    "head/head-oval", "head/head-round", "head/head-square", "head/head-triangular", "head/head-invertedtriangular",
    "head/head-rectangular", "head/head-diamond", "head/head-fat-incr", "head/head-fat-decr",
    "chin/chin-width-incr", "chin/chin-width-decr", "chin/chin-prominent-incr", "chin/chin-prominent-decr",
    "nose/nose-scale-horiz-incr", "nose/nose-scale-horiz-decr", "nose/nose-scale-vert-incr", "nose/nose-scale-vert-decr",
    "mouth/mouth-scale-horiz-incr", "mouth/mouth-scale-horiz-decr",
    "mouth/mouth-upperlip-volume-incr", "mouth/mouth-upperlip-volume-decr",
    "mouth/mouth-lowerlip-volume-incr", "mouth/mouth-lowerlip-volume-decr",
    "eyes/l-eye-scale-incr", "eyes/l-eye-scale-decr", "eyes/r-eye-scale-incr", "eyes/r-eye-scale-decr",
    "cheek/l-cheek-bones-incr", "cheek/r-cheek-bones-incr", "cheek/l-cheek-bones-decr", "cheek/r-cheek-bones-decr",
    "eyebrows/eyebrows-trans-up", "eyebrows/eyebrows-trans-down",
]
for f in FACE:
    morphs.append((f.split("/")[1], load_target(f + ".target")))

# ---------------------------------------------------------------- landmark e regioni (sulla mesh neutra)
J = {j: V[vs].mean(0) for j, vs in joint_verts.items()}

def seg_param(p, a, b):
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), -0.5, 1.5)
    proj = a + np.outer(t, ab)
    return t, np.linalg.norm(p - proj, axis=1)

# kind: 0 tronco, 1 braccio sx, 2 braccio dx, 3 gamba sx, 4 gamba dx, 5 testa/collo
kind = np.zeros(N, np.uint8)
limbT = np.full(N, -1.0, np.float32)
armW = np.zeros(N, np.float32)  # peso della rotazione "abbassa le braccia"
foreW = np.zeros(N, np.float32)  # peso piega del gomito
for side, k in (("l", 1), ("r", 2)):
    S, E, H = J[f"{side}-shoulder"], J[f"{side}-elbow"], J[f"{side}-hand"]
    t1, d1 = seg_param(P, S, E)
    t2, d2 = seg_param(P, E, H)
    sign = 1 if side == "l" else -1
    lateral = P[:, 0] * sign
    t = np.where(t1 < 1, t1, 1 + np.clip(t2, 0, 2))
    d = np.where(t1 < 1, d1, d2)
    is_arm = (lateral > 0.6) & (P[:, 1] > -1.0) & (((t1 > -0.05) & (t1 < 1) & (d1 < 0.85)) | ((t1 >= 1) & (d2 < 0.8)) | ((t1 >= 1) & (lateral > 2.6) & (d2 < 2.0)))
    kind[is_arm] = k
    limbT[is_arm] = t[is_arm]
    # peso: 0 dentro al tronco, 1 dal deltoide in giù (transizione morbida per non "strappare" l'ascella)
    w = np.clip((t1 + 0.15) / 0.45, 0, 1)
    w = w * w * (3 - 2 * w)
    armW[is_arm] = np.maximum(armW[is_arm], w[is_arm])
    f = np.clip((t - 0.85) / 0.3, 0, 1)
    foreW[is_arm] = f[is_arm]
for side, k in (("l", 3), ("r", 4)):
    Hp, K, A, F = J[f"{side}-upper-leg"], J[f"{side}-knee"], J[f"{side}-ankle"], J[f"{side}-foot-1"]
    sign = 1 if side == "l" else -1
    t1, _ = seg_param(P, Hp, K)
    t2, _ = seg_param(P, K, A)
    t = np.where(P[:, 1] > K[1], np.clip(t1, 0, 1), 1 + np.clip(t2, 0, 1))
    foot = P[:, 1] < A[1] + 0.25
    t = np.where(foot, 2 + np.clip((P[:, 2] - (A[2] - 0.6)) / 2.4, 0, 1), t)
    is_leg = (P[:, 0] * sign > -0.05) & (P[:, 1] < J["pelvis"][1] - 0.35) & (kind == 0)
    kind[is_leg] = k
    limbT[is_leg] = t[is_leg]
is_head = (kind == 0) & (P[:, 1] > J["neck"][1] - 0.35)
kind[is_head] = 5
limbT[kind == 0] = -1
# Tronco: limbT = altezza normalizzata tra cavallo (0) e base del collo (1)
crotch = J["pelvis"][1] - 0.8
torsoT = (P[:, 1] - crotch) / (J["neck"][1] - crotch)

# ---------------------------------------------------------------- maschere colore (vertici del corpo)
def mask_from(names):
    m = np.zeros(N)
    for n in names:
        for i, v in load_target(n).items():
            m[i] = max(m[i], np.linalg.norm(v))
    return m / max(m.max(), 1e-6)

lips = mask_from(["mouth/mouth-upperlip-volume-incr.target", "mouth/mouth-lowerlip-volume-incr.target"])
# Sopracciglia: arco geometrico sopra ogni occhio (le maschere dai target coprono tutta la fronte).
brows = np.zeros(N)
for part, sign in (("helper-l-eye", 1), ("helper-r-eye", -1)):
    ev = sorted({i for f in groups[part] for i in f})
    ce = V[ev].mean(0)
    bv = part_verts["body"]
    q = P[bv]
    dx = (q[:, 0] - ce[0]) * sign            # verso l'esterno positivo
    u = (dx + 0.20) / 0.50                   # 0 = attaccatura interna, 1 = coda
    yb = ce[1] + 0.215 + 0.05 * np.sin(np.pi * np.clip(u * 1.25, 0, 1)) - 0.04 * np.clip(u - 0.75, 0, 1) / 0.25
    th = 0.055 * (1.15 - 0.55 * np.clip(u, 0, 1))
    w = np.exp(-((q[:, 1] - yb) / th) ** 4)
    w *= np.clip(u / 0.08, 0, 1) * np.clip((1.02 - u) / 0.12, 0, 1)
    w *= (q[:, 2] > ce[2] - 0.05)
    brows[bv] = np.maximum(brows[bv], w)
# Zona barba: viso anteriore sotto al naso, fino a sotto la mandibola; escluse le labbra.
mouth = J["mouth"]
eyeY = (J["l-eye"][1] + J["r-eye"][1]) / 2
beard = np.zeros(N)
body_v = part_verts["body"]
p = P[body_v]
dy_top = (eyeY - 0.55) - p[:, 1]
inside = (p[:, 1] < eyeY - 0.38) & (p[:, 1] > J["neck"][1] - 0.15) & (p[:, 2] > -0.25) & (np.abs(p[:, 0]) < 0.95)
beard[body_v] = np.where(inside, np.clip(dy_top / 0.25 + 0.4, 0, 1), 0)
# morbido ai lati (basette) e sul collo
beard[body_v] *= np.clip((p[:, 2] + 0.25) / 0.5, 0, 1)
beard = np.clip(beard - lips * 1.5, 0, 1)

# Distanza orizzontale dall'asse del collo (per i colletti) e maschera delle orecchie (per i capelli)
neckR = np.hypot(P[:, 0] - J["neck"][0], P[:, 2] - J["neck"][2]).astype(np.float32)
ce = (J["l-eye"] + J["r-eye"]) / 2
ear = ((kind == 5) & (np.abs(P[:, 0]) > 0.68) & (P[:, 1] > ce[1] - 0.6) & (P[:, 1] < ce[1] + 0.07)
       & (P[:, 2] < ce[2] - 0.55) & (P[:, 2] > ce[2] - 1.45)).astype(np.uint8)
print("ear verts", int(ear.sum()), "eye", ce.round(2))

# ---------------------------------------------------------------- serializzazione
sections = []
offset = 0
def add(name, arr):
    global offset
    b = arr.tobytes()
    pad = (-len(b)) % 4
    sections.append(b + b"\0" * pad)
    meta = {"offset": offset, "length": int(arr.size), "type": str(arr.dtype)}
    offset += len(b) + pad
    return meta

header = {"version": 1, "units": "dm", "vertexCount": N, "parts": {}, "morphs": [], "joints": {}, "attributes": {}, "license": "MakeHuman base mesh and targets: CC0 1.0"}
header["positions"] = add("positions", P.astype(np.float32).ravel())
for k, idx in part_idx.items():
    header["parts"][k] = add(k, idx)
for j, vs in joint_verts.items():
    header["joints"][j] = [remap[i] for i in vs]

QUANT = 1 / 5000.0  # 0.02 mm
total = 0
for name, d in morphs:
    if not d:
        continue
    items = sorted((i, v) for i, v in d.items() if np.abs(v).max() > 0.0015)
    idx = np.array([i for i, _ in items], np.uint16)
    dl = np.array([v for _, v in items])
    scale = max(QUANT, float(np.abs(dl).max()) / 32000)
    dl = np.round(dl / scale).astype(np.int16).ravel()
    header["morphs"].append({"name": name, "scale": scale, "index": add(name + ".i", idx), "delta": add(name + ".d", dl)})
    total += len(items)
header["quant"] = QUANT
header["attributes"]["kind"] = add("kind", kind)
header["attributes"]["limbT"] = add("limbT", limbT)
header["attributes"]["torsoT"] = add("torsoT", torsoT.astype(np.float32))
header["attributes"]["armW"] = add("armW", armW)
header["attributes"]["foreW"] = add("foreW", foreW)
header["attributes"]["neckR"] = add("neckR", neckR)
header["attributes"]["ear"] = add("ear", ear)
header["attributes"]["lips"] = add("lips", (lips * 255).astype(np.uint8))
header["attributes"]["brows"] = add("brows", (brows * 255).astype(np.uint8))
header["attributes"]["beard"] = add("beard", (beard * 255).astype(np.uint8))

hj = json.dumps(header, separators=(",", ":")).encode()
hj += b" " * ((-len(hj)) % 4)
raw = struct.pack("<I", len(hj)) + hj + b"".join(sections)
open(OUT, "wb").write(gzip.compress(raw, 9))
print("vertici", N, "morph", len(header["morphs"]), "voci", total, "raw", len(raw), "gz", os.path.getsize(OUT))
print({k: int(v.size // 3) for k, v in part_idx.items()})
print("kinds", np.bincount(kind))
