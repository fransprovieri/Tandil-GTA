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
def leon_parado():
    spine = [(-0.05, 0, 0.78, 0.2), (0.3, 0, 0.8, 0.22), (0.6, 0, 0.84, 0.25), (0.84, 0, 0.98, 0.31), (1.0, 0, 1.08, 0.19), (1.16, 0, 1.13, 0.15), (1.34, 0, 1.06, 0.08)]
    limbs = [(2, leg(0.66, 0.17, 0.62, 0.7, 0.35, 0.74, 0.06, (0.13, 0.1, 0.11))), (2, leg(0.66, -0.17, 0.62, 0.66, 0.35, 0.7, 0.06, (0.13, 0.1, 0.11))),
             (0, leg(0.02, 0.18, 0.62, 0.14, 0.38, 0.02, 0.06, (0.15, 0.1, 0.1))), (0, leg(0.02, -0.18, 0.62, 0.1, 0.38, -0.02, 0.06, (0.15, 0.1, 0.1))),
             (0, [(-0.35, 0, 0.62, 0.05), (-0.55, 0, 0.42, 0.04), (-0.62, 0, 0.3, 0.08)]),
             (5, [(1.13, 0.1, 1.26, 0.045)]), (5, [(1.13, -0.1, 1.26, 0.045)])]
    return animal(spine, limbs)

def leon_echado():
    spine = [(-0.05, 0, 0.3, 0.21), (0.3, 0, 0.33, 0.23), (0.6, 0, 0.4, 0.26), (0.84, 0, 0.62, 0.31), (0.99, 0, 0.74, 0.19), (1.15, 0, 0.8, 0.15), (1.32, 0, 0.74, 0.08)]
    limbs = [(2, [(0.75, 0.18, 0.3, 0.12), (1.0, 0.2, 0.1, 0.1), (1.28, 0.2, 0.07, 0.11)]), (2, [(0.75, -0.18, 0.3, 0.12), (1.0, -0.2, 0.1, 0.1), (1.28, -0.2, 0.07, 0.11)]),
             (0, [(0.05, 0.27, 0.28, 0.16), (0.3, 0.32, 0.14, 0.11), (0.5, 0.3, 0.07, 0.1)]), (0, [(0.05, -0.27, 0.28, 0.16), (0.3, -0.32, 0.14, 0.11), (0.5, -0.3, 0.07, 0.1)]),
             (0, [(-0.35, 0.05, 0.2, 0.05), (-0.6, 0.2, 0.06, 0.04), (-0.75, 0.3, 0.06, 0.07)]),
             (5, [(1.12, 0.1, 0.93, 0.045)]), (5, [(1.12, -0.1, 0.93, 0.045)])]
    return animal(spine, limbs)

def perro_parado():
    spine = [(0.0, 0, 0.6, 0.15), (0.3, 0, 0.6, 0.16), (0.55, 0, 0.63, 0.2), (0.72, 0, 0.8, 0.11), (0.82, 0, 0.92, 0.12), (1.0, 0, 0.87, 0.065)]
    limbs = [(2, leg(0.58, 0.09, 0.5, 0.6, 0.28, 0.62, 0.03, (0.07, 0.05, 0.055))), (2, leg(0.58, -0.09, 0.5, 0.6, 0.28, 0.62, 0.03, (0.07, 0.05, 0.055))),
             (0, leg(0.02, 0.09, 0.5, 0.1, 0.3, 0.0, 0.03, (0.09, 0.055, 0.055))), (0, leg(0.02, -0.09, 0.5, 0.1, 0.3, 0.0, 0.03, (0.09, 0.055, 0.055))),
             (0, [(-0.12, 0, 0.72, 0.035), (-0.16, 0, 0.9, 0.03), (-0.12, 0, 1.06, 0.022)]),
             (4, [(0.8, 0.11, 0.86, 0.05), (0.82, 0.13, 0.74, 0.035)]), (4, [(0.8, -0.11, 0.86, 0.05), (0.82, -0.13, 0.74, 0.035)])]
    return animal(spine, limbs)

def perro_sentado():
    spine = [(0.0, 0, 0.22, 0.16), (0.1, 0, 0.42, 0.14), (0.2, 0, 0.6, 0.15), (0.28, 0, 0.82, 0.08), (0.32, 0, 0.96, 0.1), (0.5, 0, 0.93, 0.055)]
    limbs = [(2, [(0.3, 0.09, 0.5, 0.065), (0.33, 0.09, 0.25, 0.05), (0.36, 0.09, 0.03, 0.055)]), (2, [(0.3, -0.09, 0.5, 0.065), (0.33, -0.09, 0.25, 0.05), (0.36, -0.09, 0.03, 0.055)]),
             (0, [(0.02, 0.16, 0.2, 0.12), (0.2, 0.18, 0.08, 0.07), (0.3, 0.15, 0.03, 0.055)]), (0, [(0.02, -0.16, 0.2, 0.12), (0.2, -0.18, 0.08, 0.07), (0.3, -0.15, 0.03, 0.055)]),
             (0, [(-0.18, 0.05, 0.06, 0.035), (-0.36, 0.15, 0.03, 0.03)]),
             (4, [(0.32, 0.11, 0.9, 0.05), (0.34, 0.13, 0.78, 0.035)]), (4, [(0.32, -0.11, 0.9, 0.05), (0.34, -0.13, 0.78, 0.035)])]
    return animal(spine, limbs)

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
SPECS = {
    "leon_parado": (leon_parado, (1.9, 0.75)), "leon_echado": (leon_echado, (1.9, 0.85)),
    "perro_parado": (perro_parado, (1.3, 0.5)), "perro_sentado": (perro_sentado, (0.9, 0.55)),
}
for name, (fn, (L, W)) in SPECS.items():
    clear()
    pts, edges = fn()
    fig = skin("fig_" + name, pts, edges, decimate=0.6)
    # centrar la figura sobre el pedestal (a lo largo de X)
    xs = [v.co.x for v in fig.data.vertices]; cx = (min(xs) + max(xs)) / 2; zs = min(v.co.z for v in fig.data.vertices)
    for v in fig.data.vertices: v.co.x -= cx; v.co.z -= zs
    ped, top = pedestal_animal(L, W)
    res[name] = export(name, [fig] + ped, top)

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
