"""Demo: avatar vestiti con i modelli del sito. blender -b --factory-startup -P blender_demo.py -- <uscita.png> <uomo|donna|...>"""
import bpy, os, sys, math
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
AVATAR = os.path.normpath(os.path.join(HERE, "..", "..", "fitday-fullstack", "public", "avatar"))
args = sys.argv[sys.argv.index("--") + 1:]
out, looks = args[0], [a.split(",") for a in args[1:]]  # sesso,capelli,sopra,sotto,scarpe,rotazione,colore sopra,colore sotto[,shape=valore...]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def mat(name, color, rough=0.85):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    c = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    b.inputs["Base Color"].default_value = (*[v ** 2.2 for v in c], 1); b.inputs["Roughness"].default_value = rough
    return m


def load(f):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(AVATAR, f))
    return [o for o in bpy.data.objects if o not in before]


for n, (sex, hair, top, bottom, shoe, rot, ctop, cbot, *shape) in enumerate(looks):
    root = bpy.data.objects.new("root", None); sc.collection.objects.link(root)
    body = load(f"{sex}.glb"); keep = []
    for o in body:
        if o.type != "MESH": continue
        if o.name.startswith("avatar_"): keep.append(o)
        else: bpy.data.objects.remove(o)
    keep += [o for o in load(f"hair-{hair}-{sex}.glb") if o.type == "MESH"]
    for o in keep:
        for s in o.material_slots:
            nm = s.material.name
            c = "#c18a63" if "skin" in nm else "#2e1f17" if "hair" in nm else None
            if c and "hair" not in nm: s.material = mat("skin", c, 0.55)
            elif c:
                t = s.material.node_tree; b = t.nodes["Principled BSDF"]
                l = b.inputs["Base Color"].links; src = l[0].from_socket; mx = t.nodes.new("ShaderNodeVectorMath"); mx.operation = "MULTIPLY"
                mx.inputs[1].default_value = (0.10, 0.05, 0.03); t.links.new(src, mx.inputs[0]); t.links.new(mx.outputs[0], b.inputs["Base Color"])
    parts = []
    for name, colour in ((top, ctop), (bottom, cbot)):
        if name == "-": continue
        kind = name.split("_")[0]
        for o in load(f"{kind}-{name.split(chr(95))[1]}-{sex}.glb"):
            if o.type == "MESH" and o.name.split(".")[0] == name:
                o.data.materials[0] = mat(name, colour); keep.append(o)
            else: bpy.data.objects.remove(o)
    if shoe != "-":
        for o in load(f"{dict(shoes_low="sneaker", shoes_boot="boot")[shoe]}-{sex}.glb"):
            if o.type == "MESH" and o.name.split(".")[0] == shoe:
                for s in o.material_slots:
                    k = s.material.name
                    s.material = mat(k, "#c9c6bd" if "outsole" in k else "#ffffff" if "sole" in k else "#f4f4f0" if "lace" in k else "#e9e9e4", 0.6)
                keep.append(o)
            else: bpy.data.objects.remove(o)
    for o in keep:
        o.parent = root
        for s in shape:
            k, v = s.split("=")
            if o.data.shape_keys and k in o.data.shape_keys.key_blocks: o.data.shape_keys.key_blocks[k].value = float(v)
    root.location = ((n - (len(looks) - 1) / 2) * float(os.environ.get("GAP", 1.12)), 0, 0.024 if shoe != "-" else 0); root.rotation_euler.z = math.radians(float(rot))
bpy.ops.mesh.primitive_plane_add(size=30); bpy.context.object.data.materials.append(mat("floor", "#d9d6cf"))
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.8, 0.82, 0.85, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 0.55
for loc, e in (((2.5, -4, 4), 330), ((-3.5, -2.5, 2.5), 110)):
    l = bpy.data.lights.new("a", "AREA"); l.energy, l.size = e, 2.2
    o = bpy.data.objects.new("a", l); o.location = loc; o.rotation_euler = (Vector((0, 0, 0.9)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); sc.collection.objects.link(o)
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam
focus = os.environ.get("FOCUS")
if focus:
    z, width = map(float, focus.split(","))
    cam.location = (0, -4, z + float(os.environ.get("UP", 0.35))); cam.rotation_euler = (Vector((0, 0, z)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.type, cam.data.ortho_scale = "ORTHO", width
else:
    cam.location = (0, -8, 1.15); cam.rotation_euler = (math.radians(88.3), 0, 0); cam.data.type = "ORTHO"; cam.data.ortho_scale = max(1.12 * len(looks) + 0.2, 2.1)
sc.render.engine = "CYCLES"; sc.cycles.samples = 24; sc.cycles.use_denoising = True
W = int(os.environ.get("W", 1500)); sc.render.resolution_x = W
sc.render.resolution_y = W * 2 // 3 if focus else int(W * min(1, 2.0 / cam.data.ortho_scale))
sc.view_settings.view_transform = "Standard"; sc.render.filepath = out
bpy.ops.render.render(write_still=True)
