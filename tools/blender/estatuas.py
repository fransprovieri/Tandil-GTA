# Estatuas de la plaza (low-poly, estilo GTA SA), hechas con un esqueleto de vértices + modificador Skin:
#   leon_echado, leon_parado, perro_sentado, perro_parado  (bronce dorado sobre pedestal ocre, como en
#   Imagenes referencia/cuadros_video1/102s, 108s, 111s, 126s)
#   mujer_cantaro, mujer_brazo, mujer_flores  (figura con túnica sobre pedestal alto ocre; 084s y esculturas_*.webp)
# Cada una sale en public/models/blender/estatuas/<nombre>.glb (origen = centro de la base, frente = -Y,
# que en three es +Z). Uso: blender -b --factory-startup --python estatuas.py
import bpy, bmesh, math, os
from mathutils import Vector

OUT = r"F:\Tandil GTA\public\models\blender\estatuas"
os.makedirs(OUT, exist_ok=True)

def mat(name, col, metal=0.0, rough=0.9):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True; b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Metallic"].default_value = metal; b.inputs["Roughness"].default_value = rough
    return m
BRONZE = mat("estatua_bronce", (0.30, 0.20, 0.07), 0.35, 0.5)   # bronce dorado oscuro (el look del juego aclara mucho)
OCHRE = mat("estatua_pedestal", (0.62, 0.36, 0.06), 0.0, 0.95)  # ocre amarillo de los pedestales
DARK = mat("estatua_base", (0.12, 0.10, 0.07), 0.3, 0.6)

def clear():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)

def skin(name, pts, edges, m=BRONZE, subdiv=1, decimate=0.6):
    """pts = [(x, y, z, radio)], frente hacia +X (después se gira a -Y)"""
    me = bpy.data.meshes.new(name); me.from_pydata([p[:3] for p in pts], edges, []); me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    sk = ob.modifiers.new("skin", 'SKIN'); sk.use_smooth_shade = True
    for i, p in enumerate(pts): me.skin_vertices[0].data[i].radius = (p[3], p[3])
    me.skin_vertices[0].data[0].use_root = True
    if subdiv: ob.modifiers.new("sub", 'SUBSURF').levels = subdiv
    if decimate < 1: d = ob.modifiers.new("dec", 'DECIMATE'); d.ratio = decimate
    bpy.context.view_layer.objects.active = ob
    for md in list(ob.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
    ob.data.materials.append(m)
    return ob

def box(name, sx, sy, sz, z0, m):
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob = bpy.context.active_object; ob.name = name
    ob.scale = (sx, sy, sz); ob.location = (0, 0, z0 + sz / 2)
    bpy.ops.object.transform_apply(scale=True, location=True)
    ob.data.materials.append(m); return ob

def chain(pts, start):
    return [(start + i, start + i + 1) for i in range(len(pts) - 1)]

def animal(spine, limbs):
    """spine: lista de puntos (cadera -> hocico); limbs: listas que arrancan en un índice del spine"""
    pts = list(spine); edges = chain(spine, 0)
    for anchor, ch in limbs:
        s = len(pts); pts += ch; edges.append((anchor, s)); edges += chain(ch, s)
    return pts, edges

def leg(x0, y, z0, x1, z1, x2, z2, r=(0.11, 0.09, 0.1)):
    return [(x0, y, z0, r[0]), (x1, y, z1, r[1]), (x2, y, z2, r[2])]

def export(name, objs, zlift):
    for o in objs: o.location.z += zlift if o.name.startswith("fig") else 0
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in objs:
        o.select_set(True)
        if o.name.startswith("fig"): o.rotation_euler.z = -math.pi / 2     # frente +X -> -Y
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(rotation=True, location=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), use_selection=True, export_format='GLB', export_yup=True)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)
    return tris

# ---------------------------------------------------------------- figuras
# Cada animal = cuerpo con Skin + piezas sueltas (melena desflecada, cabeza, hocico, orejas). Frente hacia +X.
import random
def ell(name, c, sc, rot=(0, 0, 0), jitter=0.0, seg=12, rings=8, m=BRONZE):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=1.0)
    ob = bpy.context.active_object; ob.name = name
    if jitter:
        rnd = random.Random(sum(map(ord, name)))
        for v in ob.data.vertices: v.co *= 1 + rnd.uniform(-jitter, jitter)
    ob.scale = sc; ob.rotation_euler = rot; ob.location = c
    bpy.ops.object.transform_apply(scale=True, rotation=True, location=True)
    bpy.ops.object.shade_smooth()
    ob.data.materials.append(m); return ob

def rename(o):
    if not o.name.startswith("fig"): o.name = "fig_" + o.name
    return o

def L(pts):                                   # patas: (izquierda, derecha espejada en y)
    return [(x, y, z, r) for x, y, z, r in pts], [(x, -y, z, r) for x, y, z, r in pts]

def lion_head(name, x, z):
    """melena desflecada + cabeza + hocico + orejas (x, z = centro de la melena)"""
    return [ell(name + "_melena", (x, 0, z), (0.25, 0.33, 0.37), jitter=0.12, seg=16, rings=10),
            ell(name + "_melena2", (x - 0.12, 0, z - 0.1), (0.22, 0.28, 0.3), jitter=0.14, seg=14, rings=8),
            ell(name + "_cabeza", (x + 0.17, 0, z + 0.04), (0.16, 0.15, 0.15)),
            ell(name + "_hocico", (x + 0.31, 0, z - 0.03), (0.09, 0.09, 0.075)),
            ell(name + "_nariz", (x + 0.38, 0, z + 0.0), (0.035, 0.05, 0.035)),
            ell(name + "_oreja1", (x + 0.1, 0.12, z + 0.17), (0.04, 0.05, 0.05)),
            ell(name + "_oreja2", (x + 0.1, -0.12, z + 0.17), (0.04, 0.05, 0.05))]

def leon_parado():
    spine = [(0.0, 0, 0.62, 0.17), (0.32, 0, 0.64, 0.19), (0.58, 0, 0.66, 0.22), (0.78, 0, 0.8, 0.17)]
    fl, fr = L([(0.62, 0.13, 0.5, 0.1), (0.64, 0.13, 0.25, 0.08), (0.66, 0.13, 0.06, 0.085), (0.74, 0.13, 0.045, 0.07)])
    hl, hr = L([(0.02, 0.13, 0.55, 0.13), (0.1, 0.13, 0.3, 0.085), (-0.02, 0.13, 0.13, 0.065), (0.04, 0.13, 0.045, 0.07)])
    tail = [(-0.15, 0, 0.6, 0.04), (-0.35, 0, 0.4, 0.035), (-0.42, 0, 0.15, 0.03), (-0.32, 0, 0.06, 0.05)]
    pts, e = animal(spine, [(2, fl), (2, fr), (0, hl), (0, hr), (0, tail)])
    return [skin("fig_leon_p", pts, e, decimate=0.7)] + [rename(o) for o in lion_head("lp", 0.82, 0.88)]

def leon_echado():
    spine = [(0.0, 0, 0.3, 0.18), (0.32, 0, 0.32, 0.2), (0.6, 0, 0.38, 0.22), (0.78, 0, 0.56, 0.17)]
    fl, fr = L([(0.66, 0.14, 0.25, 0.1), (0.95, 0.15, 0.09, 0.08), (1.18, 0.15, 0.06, 0.08)])
    hl, hr = L([(0.02, 0.18, 0.24, 0.15), (0.25, 0.22, 0.1, 0.09), (0.44, 0.2, 0.06, 0.07)])
    tail = [(-0.18, 0, 0.15, 0.04), (-0.32, 0.12, 0.06, 0.035), (-0.18, 0.3, 0.05, 0.035)]
    pts, e = animal(spine, [(2, fl), (2, fr), (0, hl), (0, hr), (0, tail)])
    return [skin("fig_leon_e", pts, e, decimate=0.7)] + [rename(o) for o in lion_head("le", 0.82, 0.64)]

def hound_head(name, x, z, tilt=0.0):
    return [ell(name + "_cabeza", (x, 0, z), (0.11, 0.085, 0.085)),
            ell(name + "_hocico", (x + 0.14, 0, z - 0.035 - tilt), (0.1, 0.06, 0.055)),
            ell(name + "_nariz", (x + 0.23, 0, z - 0.04 - tilt), (0.03, 0.04, 0.03)),
            ell(name + "_oreja1", (x - 0.02, 0.085, z - 0.09), (0.05, 0.018, 0.12), rot=(0.15, 0, 0)),
            ell(name + "_oreja2", (x - 0.02, -0.085, z - 0.09), (0.05, 0.018, 0.12), rot=(-0.15, 0, 0)),
            ell(name + "_collar", (x - 0.12, 0, z - 0.12), (0.06, 0.075, 0.07))]

def perro_parado():
    spine = [(0.0, 0, 0.6, 0.1), (0.25, 0, 0.6, 0.085), (0.5, 0, 0.58, 0.13), (0.66, 0, 0.74, 0.075)]
    fl, fr = L([(0.52, 0.07, 0.45, 0.055), (0.54, 0.07, 0.22, 0.04), (0.56, 0.07, 0.035, 0.045)])
    hl, hr = L([(0.0, 0.07, 0.52, 0.08), (0.08, 0.07, 0.3, 0.05), (-0.02, 0.07, 0.12, 0.035), (0.03, 0.07, 0.035, 0.04)])
    chest = [(0.52, 0, 0.47, 0.11)]
    tail = [(-0.08, 0, 0.66, 0.03), (-0.18, 0, 0.86, 0.024), (-0.14, 0, 1.02, 0.018)]
    pts, e = animal(spine, [(2, fl), (2, fr), (0, hl), (0, hr), (2, chest), (0, tail)])
    return [skin("fig_perro_p", pts, e, decimate=0.75)] + [rename(o) for o in hound_head("pp", 0.76, 0.86)]

def perro_sentado():
    spine = [(0.0, 0, 0.2, 0.14), (0.12, 0, 0.42, 0.12), (0.22, 0, 0.58, 0.13), (0.28, 0, 0.74, 0.075)]
    fl, fr = L([(0.28, 0.07, 0.5, 0.055), (0.3, 0.07, 0.25, 0.045), (0.33, 0.07, 0.035, 0.045)])
    hl, hr = L([(0.03, 0.12, 0.2, 0.12), (0.18, 0.13, 0.1, 0.07), (0.28, 0.11, 0.035, 0.045)])
    tail = [(-0.14, 0, 0.05, 0.03), (-0.3, 0.1, 0.03, 0.025)]
    pts, e = animal(spine, [(2, fl), (2, fr), (0, hl), (0, hr), (0, tail)])
    return [skin("fig_perro_s", pts, e, decimate=0.75)] + [rename(o) for o in hound_head("ps", 0.33, 0.88, tilt=0.03)]

def luchadores():
    """dos luchadores: uno abajo en cuatro patas y otro encima tomándolo, una pierna estirada atrás y el puño en alto"""
    a_sp = [(-0.3, 0, 0.5, 0.17), (0.0, 0, 0.55, 0.18), (0.28, 0, 0.52, 0.19), (0.42, 0, 0.44, 0.08), (0.52, 0, 0.38, 0.11)]
    al, ar = L([(0.28, 0.2, 0.46, 0.085), (0.33, 0.22, 0.26, 0.07), (0.36, 0.22, 0.05, 0.065)])
    ll, lr = L([(-0.3, 0.14, 0.45, 0.11), (-0.32, 0.16, 0.1, 0.085), (-0.65, 0.16, 0.06, 0.06)])
    pa, ea = animal(a_sp, [(2, al), (2, ar), (0, ll), (0, lr)])
    b_sp = [(-0.15, 0.12, 0.88, 0.17), (0.12, 0.04, 0.95, 0.18), (0.36, -0.02, 0.98, 0.19), (0.5, -0.05, 0.98, 0.08), (0.6, -0.08, 0.94, 0.11)]
    b_limbs = [(0, [(-0.15, 0.3, 0.82, 0.11), (-0.12, 0.38, 0.4, 0.085), (-0.05, 0.4, 0.06, 0.065)]),
               (0, [(-0.2, 0.0, 0.82, 0.11), (-0.55, -0.02, 0.5, 0.085), (-0.9, 0.0, 0.08, 0.065), (-1.0, 0.0, 0.045, 0.05)]),
               (2, [(0.3, 0.24, 1.05, 0.085), (0.2, 0.3, 1.3, 0.07), (0.3, 0.26, 1.48, 0.085)]),
               (2, [(0.34, -0.22, 0.92, 0.085), (0.44, -0.25, 0.7, 0.07), (0.4, -0.24, 0.5, 0.065)])]
    pb, eb = animal(b_sp, b_limbs)
    return [skin("fig_luchador_a", pa, ea, decimate=0.8), skin("fig_luchador_b", pb, eb, decimate=0.8)]

def mujer(arms):
    """figura de pie con túnica hasta los pies (frente +X); arms = lista de cadenas que salen del pecho (índice 3)"""
    spine = [(0, 0, 0.05, 0.3), (0, 0, 0.6, 0.22), (0, 0, 1.0, 0.15), (0, 0, 1.28, 0.16), (0, 0, 1.46, 0.055), (0.02, 0, 1.58, 0.1), (0.0, 0, 1.7, 0.08)]
    return animal(spine, arms)

def pedestal_animal(L, W):
    a = box("pedestal_a", L + 0.25, W + 0.25, 0.32, 0.0, OCHRE)
    b = box("pedestal_b", L, W, 0.18, 0.32, OCHRE)
    c = box("base_bronce", L - 0.1, W - 0.1, 0.07, 0.5, DARK)
    return [a, b, c], 0.57

def pedestal_alto():
    objs = [box("ped_z", 0.95, 0.95, 0.3, 0.0, OCHRE), box("ped_d", 0.7, 0.7, 1.4, 0.3, OCHRE),
            box("ped_c", 0.86, 0.86, 0.14, 1.7, OCHRE), box("ped_p", 0.5, 0.5, 0.12, 1.84, OCHRE)]
    # guirnaldas en relieve (cajitas) en las cuatro caras del dado
    for k, (dx, dy) in enumerate(((0.36, 0), (-0.36, 0), (0, 0.36), (0, -0.36))):
        g = box("ped_g%d" % k, 0.06 if dx else 0.3, 0.3 if dx else 0.06, 0.5, 0.75, OCHRE); g.location.x += dx; g.location.y += dy
        bpy.context.view_layer.objects.active = g; bpy.ops.object.transform_apply(location=True)
    return objs, 1.96

res = {}
def pedestal_leon():
    return [box("pedestal_a", 1.6, 0.85, 0.32, 0.0, OCHRE), box("pedestal_b", 1.45, 0.7, 0.18, 0.32, OCHRE),
            box("base_bronce", 1.35, 0.6, 0.07, 0.5, DARK)], 0.57

def pedestal_perro(L_, W_):
    blk = box("pedestal_a", L_, W_, 0.5, 0.0, OCHRE)
    roca = ell("base_roca", (0, 0, 0.53), (L_ * 0.47, W_ * 0.44, 0.06), jitter=0.06, seg=10, rings=5)
    return [blk, roca], 0.56

def pedestal_ochavado():
    objs = []
    for r, d, z in ((0.95, 0.42, 0.21), (0.85, 0.12, 0.48)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=r, depth=d, location=(0, 0, z))
        o = bpy.context.active_object; o.name = "pedestal_%d" % len(objs); o.rotation_euler.z = math.pi / 8
        bpy.ops.object.transform_apply(rotation=True); o.data.materials.append(OCHRE); objs.append(o)
    objs.append(ell("base_roca", (0, 0, 0.57), (0.8, 0.55, 0.06), jitter=0.05, seg=12, rings=5))
    return objs, 0.6

SPECS = {"leon_parado": (leon_parado, pedestal_leon), "leon_echado": (leon_echado, pedestal_leon),
         "perro_parado": (perro_parado, lambda: pedestal_perro(1.15, 0.55)), "perro_sentado": (perro_sentado, lambda: pedestal_perro(0.8, 0.6)),
         "luchadores": (luchadores, pedestal_ochavado)}
for name, (fn, ped_fn) in SPECS.items():
    clear()
    figs = fn()
    # centrar las piezas de la figura sobre el pedestal (a lo largo de X) y apoyarlas en z = 0
    vs = [o.matrix_world @ v.co for o in figs for v in o.data.vertices]
    cx = (min(v.x for v in vs) + max(v.x for v in vs)) / 2; z0 = min(v.z for v in vs)
    for o in figs:
        for v in o.data.vertices: v.co.x -= cx; v.co.z -= z0
    ped, top = ped_fn()
    res[name] = export(name, figs + ped, top)

WOMEN = {
    # brazo izquierdo sostiene un cántaro sobre la cadera, el derecho cae
    "mujer_cantaro": [(3, [(0.04, 0.24, 1.25, 0.065), (0.12, 0.3, 1.0, 0.055), (0.2, 0.22, 0.88, 0.05)]),
                      (3, [(0.02, -0.24, 1.25, 0.065), (0.04, -0.27, 0.98, 0.055), (0.06, -0.26, 0.75, 0.05)]),
                      (1, [(0.12, 0.3, 0.78, 0.13), (0.14, 0.32, 0.95, 0.09)])],
    # brazo derecho en alto con una antorcha/corona
    "mujer_brazo": [(3, [(0.02, 0.24, 1.25, 0.065), (0.04, 0.27, 0.98, 0.055), (0.06, 0.26, 0.75, 0.05)]),
                    (3, [(0.02, -0.26, 1.38, 0.065), (0.04, -0.3, 1.66, 0.055), (0.06, -0.3, 1.95, 0.05), (0.06, -0.3, 2.1, 0.08)])],
    # dos brazos al frente con un ramo de flores
    "mujer_flores": [(3, [(0.06, 0.24, 1.25, 0.065), (0.22, 0.16, 1.1, 0.055), (0.32, 0.06, 1.15, 0.05)]),
                     (3, [(0.06, -0.24, 1.25, 0.065), (0.22, -0.16, 1.1, 0.055), (0.32, -0.06, 1.15, 0.05)]),
                     (2, [(0.36, 0.0, 1.2, 0.12), (0.4, 0.0, 1.32, 0.15)])],
}
for name, arms in WOMEN.items():
    clear()
    pts, edges = mujer(arms)
    fig = skin("fig_" + name, pts, edges, decimate=0.55)
    ped, top = pedestal_alto()
    for v in fig.data.vertices: v.co *= 1.15
    zs = min(v.co.z for v in fig.data.vertices)
    for v in fig.data.vertices: v.co.z -= zs
    res[name] = export(name, [fig] + ped, top)
print("ESTATUAS", res)
