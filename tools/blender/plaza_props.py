# Mobiliario de la plaza en Blender (de las fotos del usuario): banco, farol antiguo y obelisco central.
# Low-poly estilo SA, colores por material (el obelisco lleva una textura pintada de "escamas").
# Exporta public/models/blender/plaza/{banco,farol,obelisco}.glb (origen = centro de la base, frente = -Y).
# Correr en Blender (MCP o en segundo plano):
#   blender -b --factory-startup --python tools/blender/plaza_props.py
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector

OUT = r"F:\Tandil GTA\public\models\blender\plaza"
os.makedirs(OUT, exist_ok=True)
COL = bpy.data.collections.get("PlazaProps") or bpy.data.collections.new("PlazaProps")
if COL.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(COL)
for o in list(COL.objects): bpy.data.objects.remove(o, do_unlink=True)

def mat(name, rgb, rough=0.85, metal=0.0, img=None):
    m = bpy.data.materials.get("pp_" + name) or bpy.data.materials.new("pp_" + name)
    m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial"); b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    b.inputs["Base Color"].default_value = (*[(c / 255) ** 2.2 for c in rgb], 1)
    b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if img is not None:
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = img; nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(b.outputs["BSDF"], o.inputs["Surface"])
    return m

parts = []
def add(obj, m):
    obj.data.materials.clear(); obj.data.materials.append(m)
    for c in obj.users_collection: c.objects.unlink(obj)
    COL.objects.link(obj); parts.append(obj); return obj

def box(sx, sy, sz, x=0, y=0, z=0, m=None, rz=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z + sz / 2), rotation=(0, 0, rz))
    o = bpy.context.active_object; o.scale = (sx, sy, sz); return add(o, m)

def cyl(r1, r2, h, z=0, x=0, y=0, seg=12, m=None, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=r1, radius2=r2, depth=h, location=(x, y, z + h / 2), rotation=rot)
    return add(bpy.context.active_object, m)

def sphere(r, x=0, y=0, z=0, m=None, seg=12, sz=1.0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=max(6, seg // 2), radius=r, location=(x, y, z))
    o = bpy.context.active_object; o.scale = (1, 1, sz); return add(o, m)

def finish(name):
    global parts
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.join()
    ob = bpy.context.active_object; ob.name = "prop_" + name
    bpy.ops.object.shade_flat()
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_image_format="AUTO")
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    parts = []
    return ob, tris, os.path.getsize(path) // 1024

res = {}
# ------------------------------------------------------------------ BANCO (1,9 m, listones marrón oscuro)
madera = mat("banco_madera", (78, 52, 38), 0.9)
hierro = mat("banco_hierro", (96, 104, 112), 0.6, 0.4)
pata = mat("banco_pata", (62, 62, 60), 0.9)
losa = mat("banco_losa", (168, 166, 160), 0.95)
box(2.2, 0.75, 0.05, m=losa)                                       # losita de hormigón
for x in (-0.78, 0.78):
    box(0.12, 0.45, 0.44, x, 0.0, 0.05, m=pata)                    # pata (fundición)
    box(0.07, 0.06, 0.62, x, 0.2, 0.47, m=hierro)                  # parante del respaldo
for k, y in enumerate((-0.14, 0.02)):
    box(1.9, 0.14, 0.05, 0, y, 0.49, m=madera)                     # asiento (2 tablas)
for k in range(4):
    box(1.95, 0.04, 0.1, 0, 0.24, 0.62 + k * 0.125, m=madera)      # respaldo (4 tablas)
ob, t, kb = finish("banco"); res["banco"] = dict(tris=t, kb=kb)

# ------------------------------------------------------------------ FAROL (pedestal crema, columna acanalada de bronce, 5 globos)
crema = mat("farol_crema", (226, 212, 176), 0.9)
bronce = mat("farol_bronce", (92, 98, 70), 0.55, 0.6)
globo = mat("farol_globo", (236, 232, 214), 0.25)
box(1.15, 1.15, 0.12, m=crema); box(1.0, 1.0, 0.95, z=0.12, m=crema); box(1.12, 1.12, 0.1, z=1.07, m=crema)
box(0.78, 0.78, 0.12, z=1.17, m=bronce)
cyl(0.36, 0.3, 0.25, z=1.29, m=bronce, seg=12); cyl(0.3, 0.22, 0.35, z=1.54, m=bronce, seg=12)
cyl(0.16, 0.12, 3.0, z=1.89, m=bronce, seg=10)                       # fuste (acanalado: 10 caras)
cyl(0.2, 0.2, 0.08, z=2.9, m=bronce, seg=10)                         # anillo
cyl(0.14, 0.32, 0.35, z=4.85, m=bronce, seg=8)                       # capitel
cyl(0.42, 0.42, 0.14, z=5.2, m=bronce, seg=8)                        # cruz de brazos
for k in range(4):
    a = k * math.pi / 2 + math.pi / 4
    x, y = math.cos(a) * 0.62, math.sin(a) * 0.62
    box(0.62, 0.07, 0.07, math.cos(a) * 0.32, math.sin(a) * 0.32, 5.22, m=bronce, rz=a)
    cyl(0.07, 0.11, 0.16, x=x, y=y, z=5.05, m=bronce, seg=8)
    sphere(0.24, x, y, 4.8, m=globo, seg=12)                         # globos colgados
    cyl(0.025, 0.04, 0.32, x=math.cos(a) * 0.4, y=math.sin(a) * 0.4, z=5.34, m=bronce, seg=6)  # remates
cyl(0.12, 0.16, 0.28, z=5.34, m=bronce, seg=8)
sphere(0.3, 0, 0, 5.92, m=globo, seg=14)                              # globo de arriba
ob, t, kb = finish("farol"); res["farol"] = dict(tris=t, kb=kb)

# ------------------------------------------------------------------ OBELISCO (blanco con escamas, placas de bronce, estatua)
def escamas(n=256):
    a = np.ones((n, n, 4), np.float32)
    yy, xx = np.mgrid[0:n, 0:n] / n
    rows = 8; cols = 6
    fy = (yy * rows) % 1; row = np.floor(yy * rows)
    fx = (xx * cols + (row % 2) * 0.5) % 1
    d = np.sqrt((fx - 0.5) ** 2 + (fy - 0.0) ** 2)                    # semicírculos (escamas hacia abajo)
    edge = np.clip(1 - np.abs(d - 0.5) * 18, 0, 1)
    shade = 0.9 + 0.1 * np.clip(1 - d, 0, 1)
    v = shade * (1 - 0.18 * edge)
    a[..., 0] = v * 0.88; a[..., 1] = v * 0.88; a[..., 2] = v * 0.87
    img = bpy.data.images.get("pp_escamas") or bpy.data.images.new("pp_escamas", n, n)
    img.pixels.foreach_set(a.ravel()); img.file_format = "PNG"
    img.filepath_raw = os.path.join(OUT, "escamas.png"); img.save()
    return img
blanco = mat("obelisco_blanco", (222, 220, 214), 0.9)   # no blanco puro: con el sol fuerte el lado en sombra se "quemaba" igual de blanco
escam = mat("obelisco_escamas", (255, 255, 255), 0.9, img=escamas())
marron = mat("obelisco_moldura", (150, 116, 86), 0.8)
placa = mat("obelisco_placa", (96, 84, 58), 0.5, 0.6)
cerco = mat("obelisco_cerco", (60, 96, 46), 1.0)
gris = mat("obelisco_bolardo", (120, 120, 118), 0.8)
# cerco de ligustro con bolardos alrededor
for sx, sy, x, y in ((7.0, 0.7, 0, -3.15), (7.0, 0.7, 0, 3.15), (0.7, 5.6, -3.15, 0), (0.7, 5.6, 3.15, 0)):
    box(sx, sy, 0.65, x, y, 0, m=cerco)
for i in range(6):
    t = -3.6 + i * 1.44
    for x, y in ((t, -3.65), (t, 3.65), (-3.65, t), (3.65, t)):
        cyl(0.09, 0.07, 0.6, x=x, y=y, m=gris, seg=6)
box(3.6, 3.6, 0.35, m=blanco)                                          # escalón
box(3.0, 3.0, 0.25, z=0.35, m=marron)                                  # zócalo
box(2.7, 2.7, 2.2, z=0.6, m=blanco)                                    # base
for k in range(4):                                                     # placas y escudos de bronce en las 4 caras
    a = k * math.pi / 2; nx, ny = math.sin(a), -math.cos(a)
    box(0.55, 0.05, 0.75, nx * 1.37 - ny * 0.45, ny * 1.37 + nx * 0.45, 1.35, m=placa, rz=a)
    box(0.5, 0.05, 0.35, nx * 1.37 + ny * 0.5, ny * 1.37 - nx * 0.5, 1.1, m=placa, rz=a)
    box(2.2, 0.04, 1.6, nx * 1.36, ny * 1.36, 0.9, m=blanco, rz=a)     # marco en relieve
box(3.1, 3.1, 0.3, z=2.8, m=marron)                                    # cornisa marrón
box(2.3, 2.3, 0.6, z=3.1, m=blanco)                                    # dado
cyl(1.1, 0.62, 12.5, z=3.7, m=escam, seg=4, rot=(0, 0, math.pi / 4))   # fuste con escamas (pirámide truncada)
box(1.0, 1.0, 0.35, z=16.2, m=blanco)                                  # remate
# estatua blanca: cuerpo, cabeza, escudo y lanza
cyl(0.32, 0.22, 1.3, z=16.55, m=blanco, seg=8)
sphere(0.17, 0, 0, 18.05, m=blanco, seg=8)
cyl(0.3, 0.3, 0.06, x=0.32, y=-0.05, z=17.1, m=blanco, seg=10, rot=(0, math.pi / 2, 0))
cyl(0.03, 0.03, 2.4, x=-0.32, y=0, z=16.6, m=blanco, seg=6)
cyl(0.0, 0.07, 0.25, x=-0.32, y=0, z=19.0, m=blanco, seg=6)
ob, t, kb = finish("obelisco"); res["obelisco"] = dict(tris=t, kb=kb)

# fotos de revisión (sólo en segundo plano: workbench)
if bpy.app.background:
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"; sc.display.shading.light = "STUDIO"; sc.display.shading.color_type = "MATERIAL"
    for o in bpy.data.objects:
        if o.type == "MESH" and not o.name.startswith("prop_"): o.hide_render = True
    cam = bpy.data.objects.get("Camera") or bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    sc.camera = cam
    props = [o for o in COL.objects]
    for o in props: o.hide_render = True
    for o in props:
        o.hide_render = False
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        h = max(v.z for v in bb); w = max(max(v.x for v in bb) - min(v.x for v in bb), h)
        tgt = Vector((0, 0, h * 0.5))
        cam.location = tgt + Vector((0.7, -1.0, 0.3)).normalized() * w * 1.9
        cam.rotation_euler = (tgt - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.resolution_x, sc.render.resolution_y = 480, 640
        sc.render.filepath = os.path.join(r"F:\Tandil GTA\tools\tanda\renders", o.name + ".png")
        bpy.ops.render.render(write_still=True)
        o.hide_render = True
print("PLAZA_PROPS", res)
