"""Misura il corpo maschile neutro (public/avatar/male.glb) e scrive src/body.json: contorni convessi in metri,
Z in alto, fronte = -Y. Uso: blender -b --factory-startup -P blender_sections.py"""
import bpy, bmesh, os, json
from mathutils import Vector
from mathutils.geometry import convex_hull_2d

HERE = os.path.dirname(os.path.abspath(__file__))
AVATAR = os.path.normpath(os.path.join(HERE, "..", "..", "fitday-fullstack", "public", "avatar"))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(AVATAR, "male.glb"))
body = next(o for o in bpy.data.objects if o.name.startswith("avatar_"))
skin = next(i for i, m in enumerate(body.data.materials) if m.name.endswith("_skin"))
base = bmesh.new(); base.from_mesh(body.data); base.transform(body.matrix_world)
bmesh.ops.delete(base, geom=[f for f in base.faces if f.material_index != skin], context="FACES")
bmesh.ops.remove_doubles(base, verts=base.verts[:], dist=0.0002)


def cut(origin, normal, keep):
    bm = base.copy()
    r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=origin, plane_no=normal)
    pts = [g.co.copy() for g in r["geom_cut"] if isinstance(g, bmesh.types.BMVert) and keep(g.co)]
    bm.free()
    return pts


def hull(pts):
    return [[round(pts[i][0], 5), round(pts[i][1], 5)] for i in convex_hull_2d(pts)] if len(pts) > 2 else []


Z, X, Y = Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, 1, 0))
out = {"hips": {}, "leg": {}, "foot": {}, "arm": {}, "torso": {}, "head": {}}
for z in (0.78, 0.80, 0.82, 0.86, 0.90, 0.94, 0.98, 1.02, 1.06):
    out["hips"][z] = hull([(p.x, p.y) for p in cut(Vector((0, 0, z)), Z, lambda c: abs(c.x) < 0.24)])
for z in (0.03, 0.06, 0.09, 0.12, 0.18, 0.25, 0.32, 0.39, 0.46, 0.53, 0.60, 0.67, 0.74, 0.79):
    out["leg"][z] = hull([(p.x, p.y) for p in cut(Vector((0, 0, z)), Z, lambda c: 0 < c.x < 0.3)])
for i in range(16):  # sezioni trasversali del piede destro (x > 0), punti (x, z)
    y = -0.215 + i * 0.018
    out["foot"][round(y, 3)] = hull([(p.x, p.z) for p in cut(Vector((0, y, 0)), Y, lambda c: 0 < c.x < 0.35 and c.z < 0.12)])
S, A = Vector((0.19, 0, 1.42)), Vector((0.6111623, 0, -0.79)).normalized()
e2 = A.cross(Y).normalized()
for i in range(7):
    s = i * 0.04
    pts = cut(S + A * s, A, lambda c: c.x > 0.12 and (c - S - A * s).length < 0.16)
    out["arm"][round(s, 2)] = hull([((p - S).dot(Y), (p - S).dot(e2)) for p in pts])
# avambraccio: dal gomito in poi piega in avanti, si segue la sua linea; [centro x, y, z, raggio] a ogni passo
c, d = S + A * 0.24 + Y * -0.024 + e2 * -0.02, A.copy()
out["forearm"] = {}
for i in range(1, 15):
    guess = c + d * 0.02
    pts = cut(guess, d, lambda q: (q - guess).length < 0.075 and q.x > 0.2)
    centre = sum(pts, Vector()) / len(pts)
    d = (d * 0.6 + (centre - c).normalized() * 0.4).normalized(); c = centre
    r = sum((q - c).length for q in pts) / len(pts)
    out["forearm"][round(0.24 + i * 0.02, 2)] = [round(v, 4) for v in (*c, r, max((q - c).length for q in pts), *d)]
for z in (0.9, 0.96, 1.03, 1.1, 1.17, 1.24, 1.3, 1.35, 1.39, 1.42, 1.45, 1.47, 1.49, 1.51):
    out["torso"][z] = hull([(p.x, p.y) for p in cut(Vector((0, 0, z)), Z, lambda c: abs(c.x) < 0.205)])
for i in range(16):
    z = 1.49 + i * 0.016
    out["head"][round(z, 3)] = hull([(p.x, p.y) for p in cut(Vector((0, 0, z)), Z, lambda c: abs(c.x) < 0.12)])
json.dump(out, open(os.path.join(HERE, "src", "body.json"), "w"))
for k, d in out.items():
    for z, h in d.items():
        if k == 'forearm':
            print('SEC', k, z, h)
            continue
        if h:
            a, b = [p[0] for p in h], [p[1] for p in h]
            print("SEC", k, z, len(h), [round(v, 3) for v in (min(a), max(a), min(b), max(b))])
