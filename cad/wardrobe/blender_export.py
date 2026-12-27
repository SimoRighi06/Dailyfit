"""Dai solidi CAD (GLB/) ai capi del sito: pants-, crew-, hoodie-<sesso>.glb e shoes-<sesso>.glb in public/avatar.
Rende uniforme la maglia, apre i bordi, aggiunge le pieghe, tiene il tessuto fuori dalla pelle e copia le shape key del corpo.
I capi da donna sono quelli maschili spostati sul corpo femminile (stessa base mesh).
Prima: `cad run src/wardrobe.py`. Poi: blender -b --factory-startup -P blender_export.py"""
import bpy, bmesh, os, math
import numpy as np
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
AVATAR = os.path.normpath(os.path.join(HERE, "..", "..", "fitday-fullstack", "public", "avatar"))
S, A = Vector((0.19, 0, 1.42)), Vector((0.6111623, 0, -0.79)).normalized()
AXES = dict(use_axis_x=True, use_axis_y=True, use_axis_z=True)
PANTS_HEM = {"slim": 0.075, "regular": 0.055, "wide": 0.030}
CUFF, CUFF_DIR = Vector((0.4705, -0.1838, 1.0777)), Vector((0.5224, -0.7223, -0.4531)).normalized()  # polso
SWEAT = {"slim": (0.915, 0.073), "regular": (0.90, 0.075), "oversize": (0.865, 0.079)}


class Skin:
    def __init__(self, sex):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=os.path.join(AVATAR, f"{sex}.glb"))
        body = next(o for o in bpy.data.objects if o.name.startswith("avatar_"))
        me, rot = body.data, np.array(body.matrix_world.to_3x3())
        idx = next(i for i, m in enumerate(me.materials) if m.name.endswith("_skin"))
        self.faces = [tuple(p.vertices) for p in me.polygons if p.material_index == idx]
        me.calc_loop_triangles()
        self.tris = [tuple(t.vertices) for t in me.loop_triangles if t.material_index == idx]

        def coords(k):
            a = np.empty(len(k.data) * 3)
            k.data.foreach_get("co", a)
            return a.reshape(-1, 3) @ rot.T
        keys = me.shape_keys.key_blocks
        self.co = coords(keys[0])
        self.deltas = {k.name: coords(k) - self.co for k in keys[1:]}
        self.tree = BVHTree.FromPolygons([Vector(c) for c in self.co], self.tris)
        self.used = sorted({i for f in self.faces for i in f})
        self.kd = KDTree(len(self.used))
        for i in self.used:
            self.kd.insert(self.co[i], i)
        self.kd.balance()

    def weights(self, co, n=28):
        """Per ogni punto: vertici di pelle vicini e pesi gaussiani (campo di spostamento liscio)."""
        idx, w = np.zeros((len(co), n), int), np.zeros((len(co), n))
        for i, p in enumerate(co):
            hits = self.kd.find_n(p, n)
            d = np.array([h[2] for h in hits])
            s = max(0.012, d[0] * 0.6 + 0.01)
            v = np.exp(-((d - d[0]) / s) ** 2)
            idx[i], w[i] = [h[1] for h in hits], v / v.sum()
        return idx, w

    def outside(self, bm, gap):
        for v in bm.verts:
            g = gap(v.co)
            if g is None:
                continue
            p, n, _, _ = self.tree.find_nearest(v.co, 0.09)
            if p is not None and (v.co - p).dot(n) < g:
                v.co = p + n * g


def smooth_borders(bm, rounds):
    border = [v for v in bm.verts if v.is_boundary]
    for _ in range(rounds):
        target = {}
        for v in border:
            near = [e.other_vert(v).co for e in v.link_edges if e.is_boundary]
            if len(near) == 2:
                target[v] = v.co.lerp((near[0] + near[1]) / 2, 0.5)
        for v, co in target.items():
            v.co = co


def cad_solid(name, voxel):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, "GLB", f"{name}.glb"))
    new = [o for o in bpy.data.objects if o not in before]
    bm = bmesh.new()
    for o in new:
        if o.type == "MESH":
            t = o.data.copy(); t.transform(o.matrix_world); bm.from_mesh(t); bpy.data.meshes.remove(t)
    for o in new:
        bpy.data.objects.remove(o)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0008)
    me = bpy.data.meshes.new("solid"); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new("solid", me); bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new("remesh", "REMESH")
    mod.mode, mod.voxel_size, mod.adaptivity = "VOXEL", voxel, 0
    bm = bmesh.new(); bm.from_object(ob, bpy.context.evaluated_depsgraph_get())
    bpy.data.objects.remove(ob)
    assert len(bm.verts) > 5000, f"{name}: solido non chiuso"
    for _ in range(3):
        bmesh.ops.smooth_vert(bm, verts=bm.verts[:], factor=0.5, **AXES)
    return bm


def slice_off(bm, origin, normal, region):
    """Taglia con un piano ed elimina la parte dal lato della normale, solo tra le facce scelte."""
    faces = [f for f in bm.faces if region(f.calc_center_median())]
    geom = list({v for f in faces for v in f.verts}) + list({e for f in faces for e in f.edges}) + faces
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=origin, plane_no=normal, dist=0.0015)
    bad = [f for f in bm.faces if region(f.calc_center_median()) and (f.calc_center_median() - origin).dot(normal) > 0]
    bmesh.ops.delete(bm, geom=bad, context="FACES")


def fold(co, k, fx, fz):
    return noise.noise(Vector((co.x * fx, co.y * fx, co.z * fz + co.x * 9 + k)))


def make_pants(fit, skin):
    hem = PANTS_HEM[fit]
    bm = cad_solid(f"pants_{fit}", 0.0125)
    slice_off(bm, Vector((0, 0, 1.027)), Vector((0, 0, 1)), lambda c: c.z > 0.95)
    slice_off(bm, Vector((0, 0, hem + 0.006)), Vector((0, 0, -1)), lambda c: c.z < 0.2)
    bm.normal_update()
    amp = {"slim": 0.0025, "regular": 0.0045, "wide": 0.006}[fit]
    for v in bm.verts:
        if v.is_boundary:
            continue
        z = v.co.z
        # pieghe: orizzontali dietro/davanti al ginocchio e accumulo sulla scarpa
        knee = math.exp(-((z - 0.48) / 0.09) ** 2)
        low = max(0, min(1, (0.26 - z) / 0.16))
        crotch = math.exp(-((z - 0.80) / 0.07) ** 2)
        k = fold(v.co, 3.1, 7, 26) * (0.35 + 0.9 * knee + 1.0 * low + 0.6 * crotch)
        if z > 0.92:
            k *= max(0, (1.02 - z) / 0.1)
        v.co += v.normal * k * amp

    def gap(c):
        return None if c.z < 0.105 else 0.0065 if c.z > 0.88 else 0.009
    inner = [v for v in bm.verts if not v.is_boundary]
    skin.outside(bm, gap)
    bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, **AXES)
    skin.outside(bm, gap)
    return bm


def sweat_gap(waist, chest=None):
    """chest: (z minimo, z massimo) dove il tessuto passa teso sul davanti invece di seguire il corpo."""
    return lambda c: 0.021 if c.z < waist + 0.04 else 0.022 if chest and c.y < -0.05 and chest[0] < c.z < chest[1] else 0.013


def make_sweat(kind, fit, skin):
    hem, neck = SWEAT[fit]
    bm = cad_solid(f"{kind}_{fit}", 0.0125)
    slice_off(bm, Vector((0, 0, hem + 0.006)), Vector((0, 0, -1)), lambda c: c.z < hem + 0.06 and abs(c.x) < 0.27)
    for s in (1, -1):
        n = Vector((CUFF_DIR.x * s, CUFF_DIR.y, CUFF_DIR.z))
        slice_off(bm, Vector((CUFF.x * s, CUFF.y, CUFF.z)), n, lambda c: c.x * s > 0.42)
    ry, depth, tilt, rz = -0.022, 0.066, 0.016, 1.487
    bm.normal_update()
    bad = [f for f in bm.faces if f.normal.z > 0.6 and ((c := f.calc_center_median()).x / (neck - 0.004)) ** 2 + ((c.y - ry) / (depth - 0.004)) ** 2 < 1 and c.z > rz - 0.04]
    bmesh.ops.delete(bm, geom=bad, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.normal_update()
    amp = {"slim": 0.004, "regular": 0.0055, "oversize": 0.0075}[fit]
    inner = [v for v in bm.verts if not v.is_boundary]
    for v in inner:
        along = (Vector((abs(v.co.x), v.co.y, v.co.z)) - CUFF).dot(CUFF_DIR)
        arm = max(0, min(1, (abs(v.co.x) - 0.2) / 0.08))
        cuff = 0 if along > -0.045 and arm > 0 else 1
        body = max(0.2, min(1, (1.36 - v.co.z) / 0.25)) * (0 if v.co.z < hem + 0.055 else 1)
        v.co += v.normal * amp * (arm * cuff * fold(v.co, 1.7, 16, 16) + (1 - arm) * body * fold(v.co, 5.2, 10, 8))
    gap = sweat_gap(1.03)
    skin.outside(bm, gap)
    bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, **AXES)
    skin.outside(bm, gap)
    smooth_borders(bm, 6)
    # costine ai polsi e all'orlo: righe sottili lungo il bordo
    return bm


def sweat_marks(bm, fit):
    """Vertici di riferimento, nell'ordine di tshirt-warp.ts."""
    hem, neck = SWEAT[fit]
    vs = [v for v in bm.verts if v.co.y < 0.03]
    ua = 1.24 if fit != "oversize" else 1.21

    def near(x, z):
        return min(vs, key=lambda v: (v.co.x - x) ** 2 + (v.co.z - z) ** 2 + 0.05 * v.co.y).index
    cuffs = {s: [v for v in bm.verts if v.co.x * s > 0.42 and abs((Vector((v.co.x * s, v.co.y, v.co.z)) - CUFF).dot(CUFF_DIR)) < 0.012] for s in (-1, 1)}
    hw = lambda z: max(abs(v.co.x) for v in bm.verts if abs(v.co.z - z) < 0.016 and abs(v.co.x) < S.x + 0.06)
    top = lambda s: max(cuffs[s], key=lambda v: v.co.z).index
    bot = lambda s: min(cuffs[s], key=lambda v: v.co.z).index
    mid = (hem + ua) / 2
    wu, wm, wh = min(hw(ua), S.x + 0.015), hw(mid), hw(hem + 0.02)
    return [near(-neck, 1.487), near(neck, 1.487), near(0, 1.471), near(-S.x, S.z + 0.02), near(S.x, S.z + 0.02),
            top(-1), bot(-1), top(1), bot(1), near(-wu, ua), near(wu, ua), near(-wm, mid), near(wm, mid), near(-wh, hem + 0.006), near(wh, hem + 0.006), near(0, hem + 0.006)]


def finish(name, bm, skin, marks=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    out = sum(f.normal.y * (f.calc_center_median().y + 0.03) * f.calc_area() for f in bm.faces)
    if out < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(bpy.data.materials.get("fabric") or bpy.data.materials.new("fabric"))
    me.shade_smooth()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    co = np.array([v.co for v in me.vertices])
    if marks:
        ob["landmarks"] = [round(float(co[i][a]), 4) for i in marks for a in (0, 2)]
    idx, w = skin.weights([v.co for v in me.vertices])
    ob.shape_key_add(name="Basis", from_mix=False)
    kept = 0
    for key, d in skin.deltas.items():
        m = np.einsum("ij,ijk->ik", w, d[idx])
        if np.abs(m).max() < 0.003:
            continue
        k = ob.shape_key_add(name=key, from_mix=False)
        k.data.foreach_set("co", (co + m).ravel()); k.value = 0
        kept += 1
    print("BUILT", name, "verts", len(co), "keys", kept, "size", [round(d, 3) for d in ob.dimensions])
    return ob


def on_female(co, faces, male, field):
    """Riporta una maglia sul corpo femminile con il campo di spostamento tra i due corpi."""
    idx, w = male.weights([Vector(c) for c in co])
    moved = co + np.einsum("ij,ijk->ik", w, field[idx])
    bm = bmesh.new()
    vs = [bm.verts.new(c) for c in moved]
    for f in faces:
        bm.faces.new([vs[i] for i in f])
    bm.verts.ensure_lookup_table(); bm.verts.index_update()
    return bm


def tighten(bm, skin, keep, base):
    """Avvicina il tessuto al corpo: conserva `keep` dell'agio oltre la distanza minima."""
    for v in bm.verts:
        p, n, _, _ = skin.tree.find_nearest(v.co, 0.12)
        if p is not None:
            d = (v.co - p).length
            if d > base:
                v.co = p + (v.co - p) * ((base + (d - base) * keep) / d)


def drape_chest(bm, skin, inner):
    """Il tessuto passa teso tra i seni e sotto, invece di seguirli: sul davanti non può rientrare oltre la linea retta
    tra petto e vita, poi si liscia."""
    front = [v for v in inner if v.co.y < -0.02 and 0.92 < v.co.z < 1.27 and abs(v.co.x) < 0.17]
    for _ in range(14):
        old = {v: v.co.copy() for v in front}
        bmesh.ops.smooth_vert(bm, verts=front, factor=0.5, **AXES)
        for v in front:
            if v.co.y > old[v].y:  # solo verso l'esterno
                v.co.y = old[v].y
    bmesh.ops.smooth_vert(bm, verts=front, factor=0.5, **AXES)


def shoe_parts(kind):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, "GLB", f"{kind}.glb"))
    new = [o for o in bpy.data.objects if o not in before]
    parts = []
    for o in new:
        if o.type != "MESH":
            continue
        bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0002)
        nm = o.name.lower() + (o.parent.name.lower() if o.parent else "")
        t = bpy.data.meshes.new("t"); bm.to_mesh(t); bm.free()
        tmp = bpy.data.objects.new("t", t); bpy.context.scene.collection.objects.link(tmp)
        dm = tmp.modifiers.new("d", "DECIMATE"); dm.ratio = 0.10 if "lace" in nm or len(t.polygons) > 3000 and "shoe" not in nm else 0.45
        bm = bmesh.new(); bm.from_object(tmp, bpy.context.evaluated_depsgraph_get()); bpy.data.objects.remove(tmp)
        bm.normal_update()
        name, up = o.name.lower(), o
        while up.parent and not any(k in name for k in ("lace", "tongue", "outsole", "sole", "shoe")):
            up = up.parent; name = up.name.lower()
        mat = "lace" if "lace" in name else "outsole" if "outsole" in name else "sole" if "sole" in name else "shoe"
        co = np.array([v.co for v in bm.verts]); bm.verts.index_update()
        parts.append((mat, co, [[v.index for v in f.verts] for f in bm.faces]))
        bm.free()
    for o in new:
        bpy.data.objects.remove(o)
    print("SHOE", kind, [(m, len(c)) for m, c, _ in parts])
    return parts


def foot_box(skin):
    c = skin.co[skin.used]
    c = c[(c[:, 0] > 0) & (c[:, 2] < 0.10)]
    return c.min(0), c.max(0)


def make_shoes(name, parts, skin, ref):
    (lo, hi), (rlo, rhi) = foot_box(skin), ref
    k = (hi - lo) / (rhi - rlo); k[2] = 1.0 if skin is male else 0.88
    c0, c1 = (rlo + rhi) / 2, (lo + hi) / 2
    c0[2] = c1[2] = 0
    bm = bmesh.new(); mats = ["shoe", "sole", "outsole", "lace"]
    for mat, co, faces in parts:
        co = (co - c0) * k + c1
        if skin is not male and "low" in name:  # linguetta e lacci restano sotto l'orlo dei jeans
            co[:, 2] = np.where(co[:, 2] > 0.06, 0.06 + (co[:, 2] - 0.06) * 0.45, co[:, 2])
        for side in (1, -1):
            vs = [bm.verts.new((c[0] * side, c[1], c[2])) for c in co]
            for f in faces:
                try:
                    bm.faces.new([vs[i] for i in (f if side > 0 else f[::-1])]).material_index = mats.index(mat)
                except ValueError:
                    pass
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(bpy.data.materials.get("model_" + m) or bpy.data.materials.new("model_" + m))
    me.set_sharp_from_angle(angle=math.radians(38))
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    co = np.array([v.co for v in me.vertices])
    ob.shape_key_add(name="Basis", from_mix=False)
    # ogni shape key muove il piede: per la scarpa se ne prende la parte affine, così non si deforma
    base = skin.co[skin.used]
    kept = 0
    fits = {}
    for s in (1, -1):
        sel = np.array(skin.used)[(base[:, 0] * s > 0) & (base[:, 2] < 0.11)]
        X = np.c_[skin.co[sel], np.ones(len(sel))]
        fits[s] = (sel, np.linalg.pinv(X))
    for key, d in skin.deltas.items():
        m = np.zeros_like(co)
        for s in (1, -1):
            sel, inv = fits[s]
            T = inv @ d[sel]
            on = co[:, 0] * s > 0
            m[on] = np.c_[co[on], np.ones(on.sum())] @ T
        m[:, 2] = np.where(co[:, 2] < 0.012, 0, m[:, 2])
        if np.abs(m).max() < 0.001:
            continue
        kb = ob.shape_key_add(name=key, from_mix=False)
        kb.data.foreach_set("co", (co + m).ravel()); kb.value = 0
        kept += 1
    print("BUILT", name, "verts", len(co), "keys", kept)
    return ob


def export(name, objects):
    for o in bpy.context.scene.objects:
        o.select_set(o in objects)
    bpy.ops.export_scene.gltf(filepath=os.path.join(AVATAR, f"{name}.glb"), export_format="GLB", use_selection=True, export_extras=True,
                              export_morph=True, export_morph_normal=False, export_texcoords=False, export_yup=True, export_apply=False)


def raw(bm):
    bm.verts.index_update()
    return np.array([v.co for v in bm.verts]), [[v.index for v in f.verts] for f in bm.faces]


male = Skin("male")
ref = foot_box(male)
stock = {}
for fit in PANTS_HEM:
    bm = make_pants(fit, male)
    stock["pants", fit] = (*raw(bm), None)
    stock["pants", fit, "ob"] = finish(f"pants_{fit}", bm, male)
for kind in ("crew", "hoodie"):
    for fit in SWEAT:
        bm = make_sweat(kind, fit, male)
        co, faces = raw(bm)
        marks = sweat_marks(bm, fit)
        stock[kind, fit] = (co, faces, marks)
        stock[kind, fit, "ob"] = finish(f"{kind}_{fit}", bm, male, marks)
shoes = {k: shoe_parts(k) for k in ("sneaker", "boot")}
for k, o in stock.items():
    if len(k) == 3:
        export(f"{k[0]}-{k[1]}-male", [o])
for kind, node in (("sneaker", "shoes_low"), ("boot", "shoes_boot")):
    export(f"{kind}-male", [make_shoes(node, shoes[kind], male, ref)])
stock = {k: v for k, v in stock.items() if len(k) == 2}

female = Skin("female")
match = {}
for a, b in zip(male.faces, female.faces):
    for i, j in zip(a, b):
        match.setdefault(i, j)
field = np.zeros_like(male.co)
for i, j in match.items():
    field[i] = female.co[j] - male.co[i]
for (kind, fit), (co, faces, marks) in stock.items():
    bm = on_female(co, faces, male, field)
    inner = [v for v in bm.verts if not v.is_boundary]
    gap = (lambda c: None if c.z < 0.10 else 0.007 if c.z > 0.80 else 0.009) if kind == "pants" else sweat_gap(1.0, (1.08, 1.25))
    if kind != "pants":
        tighten(bm, female, {"slim": 0.35, "regular": 0.55, "oversize": 0.9}[fit], 0.016)
    for _ in range(5):
        bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, **AXES)
    female.outside(bm, gap)
    for _ in range(3):
        bmesh.ops.smooth_vert(bm, verts=inner, factor=0.4, **AXES)
        female.outside(bm, gap)
    if kind != "pants":
        drape_chest(bm, female, inner)
    arms = [v for v in inner if abs(v.co.x) > 0.27] if kind != "pants" else [v for v in inner if v.co.z < 0.7]
    for _ in range(4):
        bmesh.ops.smooth_vert(bm, verts=arms, factor=0.5, **AXES)
    smooth_borders(bm, 4)
    export(f"{kind}-{fit}-female", [finish(f"{kind}_{fit}", bm, female, marks)])
for kind, node in (("sneaker", "shoes_low"), ("boot", "shoes_boot")):
    export(f"{kind}-female", [make_shoes(node, shoes[kind], female, ref)])
