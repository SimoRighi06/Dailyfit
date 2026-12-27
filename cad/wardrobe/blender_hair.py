"""Capelli del sito: hair-<stile>-<sesso>.glb. Ciocche CAD (src/hair.py) + base sul cuoio capelluto, colori per ciocca,
shape key del viso e del corpo. Prima: `cad run src/hair.py`. Poi: blender -b --factory-startup -P blender_hair.py"""
import bpy, bmesh, os, random, runpy
import numpy as np
from mathutils import Vector
import importlib.util, sys

HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, "blender_export.py"), encoding="utf8").read().split('male = Skin("male")')[0]
exec(compile(src, "blender_export", "exec"))
STYLES = ("buzz", "short", "medium", "long", "curly", "bun")


def hairline(y):
    """Quota minima dei capelli alla profondità y: fronte alta, giù davanti all'orecchio, nuca bassa."""
    pts = [(-0.20, 1.697), (-0.135, 1.694), (-0.115, 1.680), (-0.098, 1.664), (-0.080, 1.655), (-0.066, 1.632), (-0.052, 1.640), (-0.035, 1.652), (-0.018, 1.640), (-0.004, 1.585), (0.012, 1.553), (0.10, 1.548)]
    for (a, p), (b, q) in zip(pts, pts[1:]):
        if y <= b:
            return p + (q - p) * max(0, (y - a) / (b - a))
    return pts[-1][1]


def cap(skin, thick):
    bm = bmesh.new()
    vs = {i: bm.verts.new(skin.co[i]) for i in skin.used if skin.co[i][2] > 1.50}
    for f in skin.faces:
        if all(i in vs for i in f):
            bm.faces.new([vs[i] for i in f])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0002)
    # solo la superficie esterna della testa
    bad = [f for f in bm.faces if (c := f.calc_center_median()).z < hairline(c.y) or abs(c.x) > 0.079 and c.z < 1.66]
    bmesh.ops.delete(bm, geom=bad, context="FACES")
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 0.012], cuts=1, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    # resta il pezzo più grande
    left, best = set(bm.verts), []
    while left:
        stack, comp = [left.pop()], []
        while stack:
            v = stack.pop(); comp.append(v)
            for e in v.link_edges:
                o = e.other_vert(v)
                if o in left:
                    left.discard(o); stack.append(o)
        best = max(best, comp, key=len)
    keep = set(best)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep], context="VERTS")
    for _ in range(3):  # via i dentini: facce con due lati sul bordo
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if sum(e.is_boundary for e in f.edges) > 1], context="FACES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    for _ in range(6):  # il bordo si appoggia alla linea dell'attaccatura, restando sulla pelle
        smooth_borders(bm, 4)
        for v in bm.verts:
            if v.is_boundary:
                v.co.z += (max(-0.006, min(0.006, hairline(v.co.y) - v.co.z))) * 0.5
                v.co = skin.tree.find_nearest(v.co)[0]
    smooth_borders(bm, 6)
    inside = [v for v in bm.verts if not v.is_boundary]
    for _ in range(2):
        bmesh.ops.smooth_vert(bm, verts=inside, factor=0.4, **AXES)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * (0.0012 if v.is_boundary else thick)
    out = [v.co.copy() for v in bm.verts]
    bm.verts.index_update()
    faces = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return np.array(out), faces


def strands(style):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, "GLB", f"hair_{style}.glb"))
    new = [o for o in bpy.data.objects if o not in before]
    rnd, parts = random.Random(1), []
    total = sum(len(o.data.polygons) for o in new if o.type == "MESH")
    for o in new:
        if o.type != "MESH":
            continue
        bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0002)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=0.0003)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        if total > 16000:  # troppi poligoni per il telefono
            t = bpy.data.meshes.new("t"); bm.to_mesh(t); bm.free()
            tmp = bpy.data.objects.new("t", t); bpy.context.scene.collection.objects.link(tmp)
            tmp.modifiers.new("d", "DECIMATE").ratio = 15000 / total
            bm = bmesh.new(); bm.from_object(tmp, bpy.context.evaluated_depsgraph_get()); bpy.data.objects.remove(tmp)
        bm.verts.index_update()
        co = np.array([v.co for v in bm.verts])
        tone = rnd.uniform(0.72, 1.12)
        parts.append((co, [[v.index for v in f.verts] for f in bm.faces], tone))
        bm.free()
    for o in new:
        bpy.data.objects.remove(o)
    return parts


def build(sex, style, parts, skin, move):
    co = np.concatenate([p[0] for p in parts]); faces, tone, n = [], [], 0
    for c, f, t in parts:
        faces += [[i + n for i in q] for q in f]
        # più scure sotto, vicino alla testa
        tone += [t] * len(c); n += len(c)
    co = move(co)
    # via i capelli del file del corpo: altrimenti il nome diventa hair_x.001 e l'app non lo riconosce
    for o in [o for o in bpy.data.objects if o.name.startswith("hair_")]:
        bpy.data.objects.remove(o)
    me = bpy.data.meshes.new(f"hair_{style}")
    me.from_pydata([tuple(c) for c in co], [], faces); me.update()
    attr = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    attr.data.foreach_set("color", np.c_[np.repeat(np.array(tone)[:, None], 3, 1), np.ones(len(co))].ravel())
    m = bpy.data.materials.get(f"{sex}_hair") or bpy.data.materials.new(f"{sex}_hair")
    m.use_nodes = True
    node = m.node_tree.nodes.get("vc") or m.node_tree.nodes.new("ShaderNodeVertexColor"); node.name = "vc"; node.layer_name = "Color"
    m.node_tree.links.new(node.outputs[0], m.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.55
    me.materials.append(m); me.shade_smooth()
    ob = bpy.data.objects.new(f"hair_{style}", me); bpy.context.scene.collection.objects.link(ob)
    idx, w = skin.weights([Vector(c) for c in co], 20)
    ob.shape_key_add(name="Basis", from_mix=False)
    kept = 0
    for key, d in skin.deltas.items():
        mv = np.einsum("ij,ijk->ik", w, d[idx])
        if np.abs(mv).max() < 0.002:
            continue
        k = ob.shape_key_add(name=key, from_mix=False)
        k.data.foreach_set("co", (co + mv).ravel()); k.value = 0; kept += 1
    assert ob.name == f"hair_{style}", ob.name
    print("BUILT hair", sex, style, "verts", len(co), "keys", kept)
    export(f"hair-{style}-{sex}", [ob])


male = Skin("male")
base = {s: cap(male, 0.003 if s in ("buzz",) else 0.004) for s in STYLES}
stock = {s: [(*base[s], 0.62 if s != "buzz" else 0.95)] + (strands(s) if s != "buzz" else []) for s in STYLES}
for s, parts in stock.items():
    build("male", s, parts, male, lambda c: c)
female = Skin("female")
match = {}
for a, b in zip(male.faces, female.faces):
    for i, j in zip(a, b):
        match.setdefault(i, j)
field = np.zeros_like(male.co)
for i, j in match.items():
    field[i] = female.co[j] - male.co[i]


def to_female(co):
    idx, w = male.weights([Vector(c) for c in co])
    return co + np.einsum("ij,ijk->ik", w, field[idx])


for s, parts in stock.items():
    build("female", s, parts, female, to_female)
