"""Camere da letto dietro all'avatar (uomo e donna).

blender -b --factory-startup -P build_rooms.py -- <male|female> <cartella uscita> [campioni] [larghezza]

La telecamera è quella del sito (fitday-avatar.tsx, vista "body", avatar di 1,75 m): il pavimento
del rendering coincide con quello su cui poggia l'avatar, che sta nell'origine e guarda verso -Y.
"""
import math, os, random, sys
import bpy
from mathutils import Vector, noise

ROOM, OUT, *REST = sys.argv[sys.argv.index("--") + 1:]
SAMPLES = int(REST[0]) if REST else 160
WIDTH = int(REST[1]) if len(REST) > 1 else 1920
MALE = ROOM == "male"
random.seed(4)
WALL_Y, CEIL = 2.9, 2.95

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------- materiali ----------
def rgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(((v + .055) / 1.055) ** 2.4 if v > .04045 else v / 12.92 for v in c) + (1,)

def mat(name, color, rough=.7, metal=0, bump=0, scale=60, var=0, emit=0, sheen=0, stretch=(1, 1, 1)):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = rgb(color); b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal; b.inputs["Sheen Weight"].default_value = sheen
    if emit:
        b.inputs["Emission Color"].default_value = rgb(color); b.inputs["Emission Strength"].default_value = emit
    if bump or var:
        co = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); n = nt.nodes.new("ShaderNodeTexNoise")
        mp.inputs["Scale"].default_value = stretch; n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = 6
        nt.links.new(co.outputs["Object"], mp.inputs[0]); nt.links.new(mp.outputs[0], n.inputs["Vector"])
        if bump:
            bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = .01
            nt.links.new(n.outputs[0], bp.inputs["Height"]); nt.links.new(bp.outputs[0], b.inputs["Normal"])
        if var:
            r = nt.nodes.new("ShaderNodeValToRGB"); c = rgb(color)
            r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = .3, .7
            r.color_ramp.elements[0].color = tuple(v * (1 - var) for v in c[:3]) + (1,)
            r.color_ramp.elements[1].color = tuple(min(1, v * (1 + var)) for v in c[:3]) + (1,)
            nt.links.new(n.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs["Base Color"])
    return m

def wood(name, color, rough=.45, axis="x"):
    st = {"x": (.6, 9, 9), "y": (9, .6, 9), "z": (9, 9, .6)}[axis]
    return mat(name, color, rough, bump=.08, scale=5, var=.32, stretch=st)

def planks(name, a, b, rough=.38):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; p = nt.nodes["Principled BSDF"]; p.inputs["Roughness"].default_value = rough
    co = nt.nodes.new("ShaderNodeTexCoord"); rot = nt.nodes.new("ShaderNodeMapping"); rot.inputs["Rotation"].default_value = (0, 0, math.pi / 2)
    br = nt.nodes.new("ShaderNodeTexBrick"); br.offset = .37; br.inputs["Color1"].default_value = rgb(a); br.inputs["Color2"].default_value = rgb(b)
    br.inputs["Mortar"].default_value = tuple(v * .25 for v in rgb(a)[:3]) + (1,); br.inputs["Scale"].default_value = 1
    br.inputs["Mortar Size"].default_value = .0025; br.inputs["Brick Width"].default_value = 1.5; br.inputs["Row Height"].default_value = .15
    st = nt.nodes.new("ShaderNodeMapping"); st.inputs["Scale"].default_value = (14, .8, 1)
    n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 3; n.inputs["Detail"].default_value = 8
    r = nt.nodes.new("ShaderNodeValToRGB"); r.color_ramp.elements[0].position = .25; r.color_ramp.elements[0].color = (.6, .6, .6, 1); r.color_ramp.elements[1].position = .75
    mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.blend_type = "MULTIPLY"; mx.inputs[0].default_value = 1
    L = nt.links.new
    L(co.outputs["Object"], rot.inputs[0]); L(rot.outputs[0], br.inputs["Vector"]); L(co.outputs["Object"], st.inputs[0]); L(st.outputs[0], n.inputs["Vector"])
    L(n.outputs[0], r.inputs[0]); L(br.outputs[0], mx.inputs[6]); L(r.outputs[0], mx.inputs[7]); L(mx.outputs[2], p.inputs["Base Color"])
    return m

# ---------- forme ----------
def finish(o, m, smooth=True):
    if m: o.data.materials.append(m)
    if smooth:
        for p in o.data.polygons: p.use_smooth = True
    return o

def box(name, size, at, m, bevel=.008, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=rot); o = bpy.context.object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        b = o.modifiers.new("b", "BEVEL"); b.width = min(bevel, min(size) * .45); b.segments = 4; b.harden_normals = True
    return finish(o, m, bool(bevel))

def cyl(name, r, h, at, m, r2=None, rot=(0, 0, 0), v=48):
    bpy.ops.mesh.primitive_cone_add(vertices=v, radius1=r, radius2=r if r2 is None else r2, depth=h, location=at, rotation=rot)
    o = bpy.context.object; o.name = name; b = o.modifiers.new("b", "BEVEL"); b.width = .004; b.segments = 2
    return finish(o, m)

def ball(name, r, at, m, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=r, location=at); o = bpy.context.object; o.name = name; o.scale = scale
    return finish(o, m)

def grid(name, nx, ny, fn, m, thick=0):
    me = bpy.data.meshes.new(name); vs = [fn(i / nx, j / ny) for j in range(ny + 1) for i in range(nx + 1)]
    fs = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)]
    me.from_pydata(vs, [], fs); o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    if thick:
        s = o.modifiers.new("s", "SOLIDIFY"); s.thickness = thick; s.offset = -1
    return finish(o, m)

def tube(name, pts, r, m, cyclic=False):
    c = bpy.data.curves.new(name, "CURVE"); c.dimensions = "3D"; c.bevel_depth = r; c.bevel_resolution = 4
    s = c.splines.new("POLY"); s.points.add(len(pts) - 1); s.use_cyclic_u = cyclic
    for p, q in zip(s.points, pts): p.co = (*q, 1)
    o = bpy.data.objects.new(name, c); scene.collection.objects.link(o); c.materials.append(m); return o

def pillow(name, w, h, t, at, m, rot, seed=0):
    """Cuscino: due facce bombate, bordo sottile, angoli tirati e pieghe leggere."""
    n = 40; vs = []; fs = []
    for side in (1, -1):
        for j in range(n + 1):
            for i in range(n + 1):
                u, v = i / n * 2 - 1, j / n * 2 - 1
                puff = max(0, (1 - abs(u) ** 2.6) * (1 - abs(v) ** 2.6)) ** .42
                x = u * w / 2 * (1 - .07 * (1 - v * v) * abs(u) ** 3); y = v * h / 2 * (1 - .07 * (1 - u * u) * abs(v) ** 3)
                z = side * (t / 2 * puff * (1 + .22 * noise.noise(Vector((u * 2.2, v * 2.2, seed * 9 + side))))) + .008 * noise.noise(Vector((u * 7, v * 7, seed))) * puff
                vs.append((x, y, z))
        off = 0 if side == 1 else (n + 1) ** 2
        for j in range(n):
            for i in range(n):
                q = [off + j * (n + 1) + i, off + j * (n + 1) + i + 1, off + (j + 1) * (n + 1) + i + 1, off + (j + 1) * (n + 1) + i]
                fs.append(q if side == 1 else q[::-1])
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], fs); o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    o.location = at; o.rotation_euler = rot
    w_ = o.modifiers.new("w", "WELD"); w_.merge_threshold = .0015
    return finish(o, m)

def drape(name, cx, w, y0, y1, top, drop, m, seed, folds=.022, front=True):
    """Coperta sul letto: piana sopra, cade ai lati e ai piedi, con pieghe."""
    r = .07; half = w / 2; L = y1 - y0
    def prof(d, edge):   # d = distanza dal centro, edge = dove finisce il piano -> (posizione, discesa)
        if d <= edge - r: return d, 0
        a = (d - (edge - r)) / r
        if a <= math.pi / 2: return edge - r + r * math.sin(a), r * (1 - math.cos(a))
        return edge, r + (d - (edge - r) - r * math.pi / 2)
    sw = half + drop; sl = L + (drop if front else 0)
    def fn(u, v):
        s = (u * 2 - 1) * sw; x, dz = prof(abs(s), half); x *= 1 if s >= 0 else -1
        d = v * sl; yy, dzy = prof(d, L); y = y1 - yy; z = top - max(dz, dzy)
        n = noise.fractal(Vector((s * 2.3, d * 1.7, seed)), .9, 2, 4); n2 = noise.ridged_multi_fractal(Vector((s * 1.4 + d * .9, d * 1.1 - s * .5, seed + 3)), 1, 2, 3, 1, 2)
        hang = min(1, max(dz, dzy) / drop) if drop else 0
        z += folds * n + folds * .55 * (n2 - 1) * (1 - hang)
        if dz > r: x += math.copysign(.02 + .03 * hang * math.sin(d * 17 + seed) + .012, x)
        if dzy > r: y -= .02 + .03 * hang * math.sin(s * 15 + seed)
        return (cx + x, y, max(z, .03))
    o = grid(name, 150, 150, fn, m, .018); s = o.modifiers.new("ss", "SUBSURF"); s.levels = s.render_levels = 1; return o

def curtain(name, x0, x1, y, z0, z1, m, waves, amp, seed=0):
    def fn(u, v):
        a = amp * (.55 + .45 * (1 - v)); ph = u * waves * 2 * math.pi + .5 * math.sin(u * 7 + seed)
        return (x0 + (x1 - x0) * u + .25 * a * math.cos(ph), y + a * math.sin(ph) + .012 * noise.noise(Vector((u * 9, v * 3, seed))), z0 + (z1 - z0) * v)
    return grid(name, waves * 22, 24, fn, m, .003)

def rug(name, w, d, at, m, rnd=False):
    if rnd: o = cyl(name, w / 2, .018, (at[0], at[1], .009), m, v=96)
    else: o = box(name, (w, d, .016), (at[0], at[1], .008), m, .006)
    return o

def frame(name, w, h, at, border, art, paper):
    x, y, z = at; t = .018
    box(name + "_p", (w, .008, h), (x, y - .006, z), paper, 0)
    for s in (-1, 1):
        box(name + "_v", (t, .028, h + t), (x + s * w / 2, y - .014, z), border, .002); box(name + "_h", (w + t, .028, t), (x, y - .014, z + s * h / 2), border, .002)
    art(x, y - .012, z, w, h)

def text(body, size, at, m, extrude=.001):
    c = bpy.data.curves.new(body, "FONT"); c.body = body; c.size = size; c.align_x = "CENTER"; c.align_y = "CENTER"; c.extrude = extrude
    f = "C:/Windows/Fonts/impact.ttf"
    if os.path.exists(f): c.font = bpy.data.fonts.load(f, check_existing=True)
    o = bpy.data.objects.new(body, c); scene.collection.objects.link(o); o.location = at; o.rotation_euler = (math.pi / 2, 0, 0); c.materials.append(m)

def plant(at, pot, leaf, h, count, spread, pot_r=.14):
    x, y, z = at; cyl("vaso", pot_r * .78, pot_r * 1.9, (x, y, z + pot_r * .95), pot, pot_r); cyl("terra", pot_r * .92, .01, (x, y, z + pot_r * 1.86), DARK)
    for k in range(count):
        a = k * 2.399 + random.random() * .4; bend = spread * (.45 + .55 * random.random()); L = h * (.6 + .4 * random.random()); wd = .05 + .035 * random.random(); base = z + pot_r * 1.85
        def fn(u, v, a=a, bend=bend, L=L, wd=wd):
            r = bend * v ** 1.7; zz = base + L * (v - .32 * v ** 3); lw = wd * math.sin(math.pi * min(1, max(0, (v - .25) / .75)) ** .8) + .004; s = (u * 2 - 1) * lw
            return (x + math.cos(a) * r - math.sin(a) * s, y + math.sin(a) * r + math.cos(a) * s, zz + .35 * abs(s) * (1 if v > .3 else 0))
        grid("foglia", 6, 18, fn, leaf)

def hanging(x, y, z, length, width, m, rail):
    """Capo appeso di lato alla stender: gruccia e stoffa."""
    tube("gruccia", [(x, y, z + .0), (x, y, z - .05), (x, y - width * .5, z - .12), (x, y + width * .5, z - .12), (x, y, z - .05)], .004, rail)
    def fn(u, v):
        t = (u * 2 - 1); sh = z - .11 - .07 * abs(t) ** 1.6; w = width * (.52 + .05 * (1 - v))
        return (x + .018 * math.sin(u * 14 + x * 30) * (1 - v), y + t * w, sh - length * (1 - v))
    o = grid("capo", 30, 20, fn, m, .035); b = o.modifiers.new("b", "BEVEL"); b.width = .01; b.segments = 2

def sneaker(x, y, z, c, sole):
    """Scarpa bassa vista di punta: tomaia a sezioni (punta verso -Y), suola, collo aperto e lacci."""
    prof = [(-.145, .012, .03), (-.135, .034, .045), (-.11, .043, .054), (-.07, .046, .064), (-.03, .042, .084), (.01, .037, .1), (.06, .036, .104), (.1, .036, .108), (.125, .03, .108), (.135, .012, .1)]
    def fn(u, v):
        t = v * (len(prof) - 1); k = min(int(t), len(prof) - 2); f = t - k; yy, w, h = (prof[k][q] * (1 - f) + prof[k + 1][q] * f for q in range(3))
        a = math.pi * u; return (x - math.cos(a) * w, y + yy, z + .022 + (h - .022) * math.sin(a) ** .7)
    grid("tomaia", 20, 36, fn, c)
    o = cyl("suola", .05, .028, (x, y - .004, z + .014), sole); o.scale = (.98, 2.95, 1)
    o = cyl("collo", .024, .006, (x, y + .07, z + .106), DARK); o.scale = (1, 1.75, 1)
    for k in range(4): tube("laccio", [(x - .02, y - .035 + k * .014, z + .084 + k * .005), (x, y - .035 + k * .014, z + .09 + k * .005), (x + .02, y - .035 + k * .014, z + .084 + k * .005)], .003, sole)

# ---------- palette ----------
P = dict(wall="#78858a", floor=("#a47e58", "#8b6846"), wood="#7a5636", sheet="#d9dad6", duvet="#424c55", throw="#b7a98f", curtain="#b9bab4", rug="#8b8d8a", metal="#1c1c1c") if MALE else \
    dict(wall="#d9c6b6", floor=("#c9a981", "#b89468"), wood="#c19a6b", sheet="#f3eee6", duvet="#eadfd2", throw="#b9735a", curtain="#efe7dc", rug="#efe8dc", metal="#b48a4a")
DARK = mat("scuro", "#241c16", .9); VOLT = mat("volt", "#d8ff00", .75, bump=.25, scale=220, sheen=.2); WHITE = mat("bianco", "#efeee9", .6); BLACK = mat("nero", "#141414", .5)
wall = mat("parete", P["wall"], .92, bump=.05, scale=160); floor_m = planks("parquet", *P["floor"])
WX = wood("legno_x", P["wood"]); WZ = wood("legno_z", P["wood"], axis="z"); METAL = mat("metallo", P["metal"], .35, .9 if not MALE else .4)
fabric = lambda n, c, b=.25: mat(n, c, .95, bump=b, scale=260, sheen=.35, var=.06)
sheet, duvet, throw, curt = fabric("lenzuolo", P["sheet"], .1), fabric("piumone", P["duvet"], .12), mat("plaid", P["throw"], .95, bump=.6, scale=90, sheen=.4, var=.12), fabric("tenda", P["curtain"], .1)
rug_m = mat("tappeto", P["rug"], 1, bump=1, scale=120, var=.14, sheen=.4); LEAF = mat("foglia", "#3f6b3c", .45, var=.25, scale=4); LAMP = mat("luce", "#ffd9a0", .5, emit=9)

# ---------- stanza (finestra a sinistra nella parete di fondo) ----------
wx0, wx1, wz0, wz1 = (-1.95, -.7, .75, 2.35)
box("pavimento", (9, 9, .1), (0, 0, -.05), floor_m, 0); box("soffitto", (9, 9, .1), (0, 0, CEIL + .05), WHITE, 0)
box("par_sx", (4.5 + wx0, .16, CEIL), ((wx0 - 4.5) / 2, WALL_Y + .08, CEIL / 2), wall, 0); box("par_dx", (4.5 - wx1, .16, CEIL), ((wx1 + 4.5) / 2, WALL_Y + .08, CEIL / 2), wall, 0)
box("par_giu", (wx1 - wx0, .16, wz0), ((wx0 + wx1) / 2, WALL_Y + .08, wz0 / 2), wall, 0); box("par_su", (wx1 - wx0, .16, CEIL - wz1), ((wx0 + wx1) / 2, WALL_Y + .08, (CEIL + wz1) / 2), wall, 0)
for s in (-1, 1): box("lato", (.16, 9, CEIL), (s * 3.6, 0, CEIL / 2), wall, 0)
box("battiscopa", (7.2, .018, .09), (0, WALL_Y - .009, .045), WHITE if not MALE else BLACK, .004)
fr = WHITE if not MALE else BLACK
for x in (wx0, (wx0 + wx1) / 2, wx1): box("infisso", (.05, .07, wz1 - wz0), (x, WALL_Y + .05, (wz0 + wz1) / 2), fr, .004)
for z in (wz0, wz1): box("infisso", (wx1 - wx0 + .05, .07, .05), ((wx0 + wx1) / 2, WALL_Y + .05, z), fr, .004)
box("davanzale", (wx1 - wx0, .1, .03), ((wx0 + wx1) / 2, WALL_Y + .03, wz0 - .02), fr, .006)
sky = mat("cielo", "#dbe8f2", 1, emit=2.6); box("cielo", (5, .02, 4), (-1.3, WALL_Y + 1.6, 1.6), sky, 0)
tube("bastone", [(wx0 - .35, WALL_Y - .1, 2.52), (wx1 + .35, WALL_Y - .1, 2.52)], .012, METAL)
curtain("tenda_sx", wx0 - .3, wx0 + .22, WALL_Y - .1, .03, 2.5, curt, 5, .045, 1); curtain("tenda_dx", wx1 - .22, wx1 + .3, WALL_Y - .1, .03, 2.5, curt, 5, .045, 5)

# ---------- letto (testata sulla parete di fondo, a destra) ----------
BX, BW, B0, B1 = 1.02, 1.62, .78, 2.78
if MALE:
    box("pannello", (2.75, .03, 1.28), (BX + .1, WALL_Y - .015, .64), mat("fondo_doghe", "#2a2019", .8), 0)
    for k in range(38): box("doga", (.045, .03, 1.28), (BX + .1 - 1.35 + k * .073, WALL_Y - .045, .64), WZ, .004)
    box("testata", (BW + .1, .09, .62), (BX, B1 + .02, .62), mat("pelle", "#33383b", .5, bump=.2, scale=140), .035)
else:
    for k in range(7): box("testata", (BW / 7 + .006, .13, 1.08), (BX - BW / 2 + BW / 14 + k * BW / 7, B1 + .03, .62), fabric("velluto%d" % k, "#c98f7c", .15), .06)
box("base", (BW, B1 - B0, .2), (BX, (B0 + B1) / 2, .2), WX, .02); box("materasso", (BW - .02, B1 - B0 - .02, .24), (BX, (B0 + B1) / 2, .41), sheet, .07)
for sx in (-1, 1):
    for yy in (B0 + .1, B1 - .1): cyl("piede", .025, .1, (BX + sx * (BW / 2 - .1), yy, .05), METAL)
drape("piumone", BX, BW + .05, B0 - .02, B1 - .62, .585, .3, duvet, 2, .026)
drape("risvolto", BX, BW + .07, B1 - .86, B1 - .5, .612, .22, sheet, 8, .014, False)
drape("plaid", BX, BW + .09, B0 + .22, B0 + .78, .612, .34, throw, 13, .018, False)
lean = math.radians(62)
for k, sx in enumerate((-1, 1)):
    pillow("guanciale", .72, .48, .2, (BX + sx * .4, B1 - .2, .8), sheet, (lean, 0, sx * .05), k)
    pillow("cuscino", .56, .46, .19, (BX + sx * .37, B1 - .38, .775), duvet if MALE else throw, (lean - .1, 0, -sx * .07), k + 4)
pillow("volt", .44, .3, .16, (BX - .02, B1 - .55, .73), VOLT, (lean - .15, 0, .05), 11)

# ---------- comodino e lampada ----------
NX = BX - BW / 2 - .34
if MALE:
    box("comodino", (.46, .4, .36), (NX, WALL_Y - .3, .3), WX, .012); box("cassetto", (.42, .012, .15), (NX, WALL_Y - .505, .36), mat("frontale", "#2b2f31", .6), .004)
    for sx in (-1, 1): box("gamba", (.03, .36, .12), (NX + sx * .19, WALL_Y - .3, .06), METAL, .004)
    cyl("lampada_base", .07, .02, (NX, WALL_Y - .28, .49), METAL); tube("asta", [(NX, WALL_Y - .28, .49), (NX, WALL_Y - .28, .82)], .007, METAL)
    cyl("paralume", .13, .17, (NX, WALL_Y - .28, .86), mat("paralume", "#e8d2ae", .8, emit=1.6), .09)
    bulb = (NX, WALL_Y - .28, .74)
else:
    cyl("comodino", .23, .03, (NX, WALL_Y - .32, .52), WX); cyl("piantana", .13, .5, (NX, WALL_Y - .32, .25), WZ, .05)
    ball("globo", .115, (NX, WALL_Y - .3, .7), mat("globo", "#fff0d8", .4, emit=3.2)); cyl("base_globo", .055, .06, (NX, WALL_Y - .3, .56), METAL)
    bulb = (NX, WALL_Y - .45, .74)
for k, c in enumerate(("#d8d2c4", "#7d3f2d" if not MALE else "#2f4a5a")): box("libro", (.17, .12, .022), (NX + .12, WALL_Y - .42, (.497 if MALE else .546) + k * .023), mat("copertina%d" % k, c, .7), .002, (0, 0, .2 + k * .25))

# ---------- parete sopra il letto ----------
if MALE:
    paper = mat("carta", "#e9e7e0", .8)
    def art_a(x, y, z, w, h): box("sfondo_a", (w * .84, .002, h * .88), (x, y, z), VOLT, 0); text("FIT", .27, (x, y - .003, z + .06), BLACK); text("DAY", .27, (x, y - .003, z - .19), BLACK)
    def art_b(x, y, z, w, h):
        cyl("sole", w * .3, .002, (x, y, z + h * .12), mat("arancio", "#c4562c", .8), rot=(math.pi / 2, 0, 0)); [box("riga", (w * .74, .002, .012), (x, y - .001, z - h * (.18 + .06 * k)), BLACK, 0) for k in range(4)]
    frame("poster_a", .56, .76, (BX - .36, WALL_Y, 1.86), BLACK, art_a, paper); frame("poster_b", .5, .68, (BX + .36, WALL_Y, 1.82), BLACK, art_b, paper)
else:
    paper = mat("carta", "#f4eee4", .8)
    def art_a(x, y, z, w, h):
        for k, (r, c, dx, dz) in enumerate(((.15, "#c98f7c", -.03, .08), (.1, "#d9b48f", .08, -.1), (.055, "#6d7a5c", -.1, -.15))): cyl("forma", r, .002, (x + dx, y - k * .002, z + dz), mat("tinta%d" % k, c, .85), rot=(math.pi / 2, 0, 0))
    def art_b(x, y, z, w, h):
        for k in range(5): tube("linea", [(x + (-.16 + .08 * k) + .03 * math.sin(t * .6 + k), y - .002, z - .2 + t * .02) for t in range(21)], .003, mat("linea%d" % k, "#b9735a", .8))
    frame("quadro_a", .5, .66, (BX - .33, WALL_Y, 1.83), WX, art_a, paper); frame("quadro_b", .44, .58, (BX + .3, WALL_Y, 1.79), WX, art_b, paper)
    lum = mat("lucina", "#ffd08a", .5, emit=26); xs = [BX - 1.25 + k * .1 for k in range(28)]
    zf = lambda x: 2.5 - .16 * abs(math.sin((x - BX) * 2.4 + .4)); tube("filo", [(x, WALL_Y - .02, zf(x)) for x in xs], .0025, METAL)
    for x in xs[::2]: ball("lucina", .011, (x, WALL_Y - .025, zf(x) - .018), lum)

# ---------- angolo vestiti a sinistra ----------
SX, SY = -1.62, 2.05
def stender(x0, x1, y, h, tone):
    for x in (x0, x1): tube("montante", [(x, y, .02), (x, y, h)], .013, METAL); tube("piede_s", [(x, y - .24, .02), (x, y + .24, .02)], .013, METAL)
    tube("asta_s", [(x0, y, h), (x1, y, h)], .013, METAL); tube("asta_b", [(x0, y, .2), (x1, y, .2)], .01, METAL)
    n = len(tone)
    for k, (c, L) in enumerate(tone): hanging(x0 + .1 + (x1 - x0 - .2) * k / (n - 1), y, h - .01, L, .44, fabric("capo%d" % k, c, .3), METAL)
if MALE:
    stender(-1.72, -.68, SY, 1.52, [("#23282c", .72), ("#e6e4dd", .66), ("#54624a", .74), ("#2f4166", .7), ("#8c8f90", .72), ("#d8ff00", .66), ("#1a1a1a", .78), ("#8b5a3a", .72)])
    for k, (c, s) in enumerate((("#e9e8e3", "#ffffff"), ("#1c1c1c", "#e9e8e3"), ("#8e2f2a", "#f2efe6"))):
        for d in (0, .11): sneaker(-1.55 + k * .3 + d, SY - .12, .0, mat("sneaker%d%d" % (k, d > 0), c, .6), mat("suola%d%d" % (k, d > 0), s, .7))
    plant((-2.3, 2.45, 0), mat("vaso", "#30363a", .7), LEAF, 1.25, 17, .55, .17)
else:
    stender(-1.72, -.68, SY, 1.52, [("#f3ece2", .95), ("#c98f7c", 1.02), ("#8f9a7c", .78), ("#e7d3b5", .98), ("#5f7596", .74), ("#f0eee8", .8), ("#b9735a", 1.0)])
    for k, c in enumerate(("#efe9df", "#c08a5a")):
        for d in (0, .11): sneaker(-1.45 + k * .34 + d, SY - .12, .0, mat("scarpa%d%d" % (k, d > 0), c, .6), mat("suola%d%d" % (k, d > 0), "#ffffff", .7))
    plant((-2.3, 2.45, 0), mat("vaso", "#f1ece4", .6), LEAF, 1.1, 20, .6, .17)
    cyl("pouf", .21, .36, (-.08, 1.9, .18), fabric("pouf", "#d7a08d", .4))

rug("tappeto", 2.9, 2.1, (.15, .25, 0), rug_m, False) if MALE else rug("tappeto", 2.6, 2.6, (0, .2, 0), rug_m, True)

# ---------- luci ----------
def area(name, at, to, size, power, color):
    l = bpy.data.lights.new(name, "AREA"); l.energy = power; l.size = size; l.color = color; o = bpy.data.objects.new(name, l); scene.collection.objects.link(o)
    o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = False
area("chiave", (2.6, -3.2, 2.75), (.2, 1.6, .7), 1.8, 135 if MALE else 100, (1, .955, .9)); area("riempi", (-2.8, -3, 2.4), (-.4, 1.8, .8), 2.4, 85 if MALE else 60, (.93, .96, 1))
area("finestra", (-1.3, WALL_Y - .2, 1.6), (.4, -.4, .4), 1.3, 60, (.9, .95, 1))
p = bpy.data.lights.new("lampadina", "POINT"); p.energy = 9 if MALE else 6; p.color = (1, .74, .45); p.shadow_soft_size = .05; o = bpy.data.objects.new("lampadina", p); o.location = bulb; scene.collection.objects.link(o)
w = bpy.data.worlds.new("w"); scene.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.9, .93, 1, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .35

# ---------- telecamera del sito ----------
H = 1.75; dist = (H * .56 + .14) / math.tan(math.radians(15))
cam = bpy.data.cameras.new("sito"); cam.sensor_fit = "VERTICAL"; cam.angle_y = math.radians(30); co = bpy.data.objects.new("sito", cam); scene.collection.objects.link(co); scene.camera = co
tgt = Vector((0, 0, H * .47)); co.location = (0, -math.sqrt(dist ** 2 - .12 ** 2), H * .47 + .12); co.rotation_euler = (tgt - co.location).to_track_quat("-Z", "Y").to_euler()
cam.dof.use_dof = True; cam.dof.focus_distance = dist; cam.dof.aperture_fstop = 1.6   # sfondo appena sfocato: l'avatar resta protagonista

r = scene.render; r.engine = "CYCLES"; r.resolution_x = WIDTH; r.resolution_y = round(WIDTH * 9 / 16); scene.cycles.samples = SAMPLES; scene.cycles.use_denoising = True
prefs = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI"):
    try:
        prefs.compute_device_type = kind; prefs.get_devices(); gpus = [d for d in prefs.devices if d.type == kind]
        if gpus:
            for d in prefs.devices: d.use = d.type == kind
            scene.cycles.device = "GPU"; print("GPU", kind); break
    except TypeError: pass
scene.view_settings.view_transform = "AgX"; scene.view_settings.look = "AgX - Medium High Contrast"; scene.view_settings.exposure = .35
r.image_settings.file_format = "PNG"; r.filepath = os.path.join(OUT, f"room-{ROOM}.png")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"room-{ROOM}.blend"))
bpy.ops.render.render(write_still=True)
print("FATTO", r.filepath)
