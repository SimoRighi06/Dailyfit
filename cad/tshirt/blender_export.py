"""Dai solidi CAD (GLB/) alle maglie del sito: apre orlo/collo/polsini, ammorbidisce, tiene il tessuto fuori dalla pelle,
copia le shape key del corpo e salva public/avatar/tshirt-<vestibilità>-<sesso>.glb con i punti di riferimento per la foto.
Le maglie da donna sono quelle da uomo riportate sul corpo femminile (stessa base mesh).
Prima: `cad run src/tshirt.py`. Poi: blender -b --factory-startup -P blender_export.py"""
import bpy, bmesh, os, json
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

HERE = os.path.dirname(os.path.abspath(__file__))
AVATAR = os.path.normpath(os.path.join(HERE, "..", "..", "fitday-fullstack", "public", "avatar"))
A = Vector((0.61, 0, -0.79)).normalized()
MALE_Z = [0.80, 0.86, 0.93, 1.03, 1.24, 1.35, 1.42, 1.483, 1.55]
FEMALE_Z = [0.745, 0.80, 0.87, 0.975, 1.135, 1.23, 1.295, 1.34, 1.40]
# stessi valori di src/tshirt.py
FITS = {
    "slim": dict(hem=0.935, sleeve=0.19, neck=0.074, ua=1.27),
    "regular": dict(hem=0.93, sleeve=0.21, neck=0.074, ua=1.27),
    "oversize": dict(hem=0.86, sleeve=0.28, neck=0.082, ua=1.23),
}
BODY = {
    "male": dict(S=Vector((0.19, 0, 1.42)), ring=(-0.022, 0.066, 0.016), width=1.0, waist=1.03, sleeve=1.0),
    "female": dict(S=Vector((0.17, 0, 1.30)), ring=(-0.014, 0.058, 0.014), width=0.88, waist=1.00, sleeve=0.9),
}


def female_z(z):
    for i in range(len(MALE_Z) - 1):
        a, b = MALE_Z[i], MALE_Z[i + 1]
        if z <= b or i == len(MALE_Z) - 2:
            return FEMALE_Z[i] + (z - a) / (b - a) * (FEMALE_Z[i + 1] - FEMALE_Z[i])


class Skin:
    """Pelle del corpo neutro, con gli spostamenti di ogni shape key."""

    def __init__(self, body):
        me = body.data
        mw = body.matrix_world
        skin_index = next(i for i, m in enumerate(me.materials) if m.name.endswith("_skin"))
        me.calc_loop_triangles()
        self.faces = [tuple(p.vertices) for p in me.polygons if p.material_index == skin_index]
        self.tris = [tuple(t.vertices) for t in me.loop_triangles if t.material_index == skin_index]
        keys = me.shape_keys.key_blocks
        self.co = [mw @ v.co for v in keys[0].data]
        rot = mw.to_3x3()
        self.deltas = {k.name: [rot @ (k.data[i].co - keys[0].data[i].co) for i in range(len(self.co))] for k in keys[1:]}
        self.tree = BVHTree.FromPolygons(self.co, self.tris)

    def outside(self, bm, waist, gap=0.008):
        for v in bm.verts:
            p, n, _, _ = self.tree.find_nearest(v.co, 0.06)
            g = 0.018 if v.co.z < waist + 0.03 else gap  # in vita deve stare sopra ai pantaloni
            if p is not None and (v.co - p).dot(n) < g:
                v.co = p + n * g

    def transfer(self, co):
        """{shape key: [spostamento per ogni punto]} interpolando dal triangolo di pelle più vicino."""
        out = {name: [] for name in self.deltas}
        unit = (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))
        for p in co:
            hit, _, face, _ = self.tree.find_nearest(p)
            a, b, c = self.tris[face]
            w = barycentric_transform(hit, self.co[a], self.co[b], self.co[c], *unit)
            for name, d in self.deltas.items():
                out[name].append(d[a] * w.x + d[b] * w.y + d[c] * w.z)
        return out


def build(sex, fit, skin):
    body, c = BODY[sex], FITS[fit]
    Z = female_z if sex == "female" else (lambda z: z)
    S, hem, ua = body["S"], Z(c["hem"]), Z(c["ua"])
    sleeve, neck = c["sleeve"] * body["sleeve"], c["neck"] * body["width"]
    ry, depth, tilt = body["ring"]
    ring_z = Z(1.483)

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, "GLB", f"{sex}_{fit}.glb"))
    new = list(set(bpy.data.objects) - before)
    bm = bmesh.new()
    for o in new:
        if o.type == "MESH":
            t = o.data.copy(); t.transform(o.matrix_world); bm.from_mesh(t); bpy.data.meshes.remove(t)
    for o in new:
        bpy.data.objects.remove(o)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0008)
    bm.normal_update()

    def along(co, s):
        return (co - Vector((S.x * s, 0, S.z))).dot(Vector((A.x * s, 0, A.z)))

    def cap(f):
        n = f.normal
        if n.z < -0.9 and all(abs(v.co.z - hem) < 0.0025 for v in f.verts):
            return True
        if n.z > 0.75 and all(abs(v.co.z - (ring_z + tilt * (v.co.y - ry) / depth)) < 0.002 and abs(v.co.x) < neck + 0.004 for v in f.verts):
            return True
        return any(n.dot(Vector((A.x * s, 0, A.z))) > 0.97 and all(abs(along(v.co, s) - sleeve) < 0.0025 for v in f.verts) for s in (1, -1))

    bmesh.ops.delete(bm, geom=[f for f in bm.faces if cap(f)], context="FACES")
    for _ in range(4):
        edges = [e for e in bm.edges if e.calc_length() > 0.022]
        if not edges:
            break
        bmesh.ops.subdivide_edges(bm, edges=edges, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
    inner = [v for v in bm.verts if not v.is_boundary]
    axes = dict(use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for _ in range(9):
        bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, **axes)
    bm.normal_update()
    amp = {"slim": 0.0025, "regular": 0.0035, "oversize": 0.006}[fit]
    for v in inner:
        k = noise.noise(Vector((v.co.x * 14, v.co.y * 14, v.co.z * 6 + v.co.x * 9)))
        t = max(0, min(1, (Z(1.33) - v.co.z) / 0.25))
        v.co += v.normal * (k * amp * (0.25 + 0.75 * t))
    waist = body["waist"]
    skin.outside(bm, waist)
    bmesh.ops.smooth_vert(bm, verts=inner, factor=0.4, **axes)
    skin.outside(bm, waist)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    # la mesh è aperta: il ricalcolo può orientarla tutta verso l'interno (la foto finirebbe solo sul retro)
    outward = sum(f.normal.dot(Vector((f.calc_center_median().x, f.calc_center_median().y - S.y + 0.025, 0))) * f.calc_area()
                  for f in bm.faces if abs(f.calc_center_median().x) < 0.12)
    if outward < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        print("FLIPPED", sex, fit)
    bm.normal_update()

    # punti di riferimento sul capo, nello stesso ordine di src/lib/avatar/tshirt-warp.ts ([x, altezza])
    cuffs = {s: [v.co.copy() for v in bm.verts if v.is_boundary and v.co.x * s > 0.12 and abs(along(v.co, s) - sleeve) < 0.008] for s in (-1, 1)}
    halfw = lambda z: max(abs(v.co.x) for v in bm.verts if abs(v.co.z - z) < 0.016 and abs(v.co.x) < S.x + 0.06)
    top = lambda s: max(cuffs[s], key=lambda p: p.z)
    bot = lambda s: min(cuffs[s], key=lambda p: p.z)
    mid = (hem + ua) / 2
    wu, wm, wh = min(halfw(ua), S.x + 0.01), halfw(mid), halfw(hem + 0.008)
    marks = [(-neck, ring_z), (neck, ring_z), (0, ring_z - tilt), (-S.x, S.z + 0.02), (S.x, S.z + 0.02),
             (top(-1).x, top(-1).z), (bot(-1).x, bot(-1).z), (top(1).x, top(1).z), (bot(1).x, bot(1).z),
             (-wu, ua), (wu, ua), (-wm, mid), (wm, mid), (-wh, hem), (wh, hem), (0, hem)]

    return finish(sex, fit, skin, bm, marks)


def finish(sex, fit, skin, bm, marks):
    smooth_borders(bm, 3)
    me = bpy.data.meshes.new(f"tshirt_{fit}")
    bm.to_mesh(me); bm.free()
    mat = bpy.data.materials.get("tshirt") or bpy.data.materials.new("tshirt")
    me.materials.clear(); me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = True
        p.material_index = 0
    ob = bpy.data.objects.new(f"tshirt_{fit}", me)
    bpy.context.scene.collection.objects.link(ob)
    ob["landmarks"] = [round(float(n), 4) for xz in marks for n in xz]

    base = [v.co.copy() for v in me.vertices]
    ob.shape_key_add(name="Basis", from_mix=False)
    kept = 0
    for name, deltas in skin.transfer(base).items():
        if max(d.length for d in deltas) < 0.002:  # morph del viso: non muovono la maglia
            continue
        key = ob.shape_key_add(name=name, from_mix=False)
        for i, d in enumerate(deltas):
            key.data[i].co = base[i] + d
        key.value = 0.0
        kept += 1
    print("BUILT", sex, fit, "verts", len(base), "keys", kept, "size", [round(d, 3) for d in ob.dimensions])
    return ob, marks


def smooth_borders(bm, rounds=8):
    """Orlo, collo e polsini lisci: ogni punto del bordo va verso la media dei due vicini sul bordo."""
    border = [v for v in bm.verts if v.is_boundary]
    for _ in range(rounds):
        target = {}
        for v in border:
            near = [e.other_vert(v).co for e in v.link_edges if e.is_boundary]
            if len(near) == 2:
                target[v] = v.co.lerp((near[0] + near[1]) / 2, 0.5)
        for v, co in target.items():
            v.co = co


def to_female(source, male_skin, female_skin, fit):
    """Riporta la maglia maschile sul corpo femminile: stessa base, quindi stessi triangoli di pelle."""
    male_ob, male_marks = source
    bm = bmesh.new(); bm.from_mesh(male_ob)
    unit = (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))

    def moved(p):
        hit, normal, face, _ = male_skin.tree.find_nearest(p)
        w = barycentric_transform(hit, *[male_skin.co[i] for i in male_skin.tris[face]], *unit)
        a, b, c = [female_skin.co[match[i]] for i in male_skin.tris[face]]
        n = (b - a).cross(c - a).normalized()
        return a * w.x + b * w.y + c * w.z + n * max((p - hit).dot(normal), 0.006) * 0.9

    # i punti di riferimento seguono il vertice più vicino sul davanti
    front = [v.co for v in bm.verts]
    nearest = [min(range(len(front)), key=lambda i: (front[i].x - x) ** 2 + (front[i].z - z) ** 2 + 0.05 * front[i].y) for x, z in male_marks]
    for v in bm.verts:
        v.co = moved(v.co.copy())
    bm.normal_update()
    inner = [v for v in bm.verts if not v.is_boundary]
    axes = dict(use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for _ in range(6):
        bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, **axes)
    bm.normal_update()
    female_skin.outside(bm, BODY["female"]["waist"], 0.013)
    bmesh.ops.smooth_vert(bm, verts=inner, factor=0.3, **axes)
    female_skin.outside(bm, BODY["female"]["waist"], 0.012)
    front = [v for v in inner if v.co.y < -0.02 and 0.92 < v.co.z < 1.27 and abs(v.co.x) < 0.17]
    for _ in range(14):  # tessuto teso sul petto: può solo sporgere, non rientrare
        old = {v: v.co.copy() for v in front}
        bmesh.ops.smooth_vert(bm, verts=front, factor=0.5, **axes)
        for v in front:
            v.co.y = min(v.co.y, old[v].y)
    bmesh.ops.smooth_vert(bm, verts=front, factor=0.5, **axes)
    smooth_borders(bm)
    bm.verts.ensure_lookup_table()
    marks = [(bm.verts[i].co.x, bm.verts[i].co.z) for i in nearest]
    return finish("female", fit, female_skin, bm, marks)


def load(sex):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(AVATAR, f"{sex}.glb"))
    return Skin(next(o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith("avatar_")))


def export(sex, objects):
    for ob in objects:  # un file per vestibilità: il telefono scarica solo quello che serve
        for o in bpy.context.scene.objects:
            o.select_set(o is ob)
        export_one(f"{ob.name.split('.')[0].replace('_', '-')}-{sex}")


def export_one(name):
    bpy.ops.export_scene.gltf(filepath=os.path.join(AVATAR, f"{name}.glb"), export_format="GLB", use_selection=True,
                              export_extras=True, export_morph=True, export_morph_normal=False, export_texcoords=False,
                              export_materials="EXPORT", export_yup=True, export_apply=False)


FITS_ORDER = ("slim", "regular", "oversize")
male_skin = load("male")
shirts = [build("male", fit, male_skin) for fit in FITS_ORDER]
export("male", [ob for ob, _ in shirts])
# copie delle geometrie maschili: il reset della scena le cancellerebbe
library = os.path.join(HERE, "male_shirts.tmp.blend")
saved = [(ob.data.name, marks) for ob, marks in shirts]
bpy.data.libraries.write(library, {ob.data for ob, _ in shirts})

female_skin = load("female")
# il GLB duplica alcuni vertici in modo diverso nei due corpi, ma l'ordine dei triangoli è lo stesso:
# la corrispondenza si fa triangolo per triangolo, e si controlla che sia coerente
match, wrong = {}, 0
for fm, ff in zip(male_skin.faces, female_skin.faces):
    for i, j in zip(fm, ff):
        k = match.setdefault(i, j)
        if (female_skin.co[k] - female_skin.co[j]).length > 0.003:
            wrong += 1
print("TOPOLOGY", len(male_skin.faces), len(female_skin.faces), "incoerenze", wrong)
assert len(male_skin.faces) == len(female_skin.faces) and wrong < len(male_skin.faces) * 0.002, "i due corpi non corrispondono"
with bpy.data.libraries.load(library) as (src, dst):
    dst.meshes = [name for name, _ in saved]
made = [to_female((mesh, marks), male_skin, female_skin, fit) for mesh, (_, marks), fit in zip(dst.meshes, saved, FITS_ORDER)]
export("female", [ob for ob, _ in made])
os.remove(library)
