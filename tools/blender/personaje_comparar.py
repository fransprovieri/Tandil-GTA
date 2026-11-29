# Compara el personaje con la hoja: lo pone en pose A (brazos bajados como en el dibujo), renderiza de frente y
# de perfil en ortográfica con fondo transparente -> tools/personaje/cmp_frente.png, cmp_perfil.png
# exec(open(r"F:\Tandil GTA\tools\blender\personaje_comparar.py", encoding="utf-8").read())
import bpy, math
from mathutils import Matrix, Vector
sc = bpy.context.scene; cam = sc.camera; arm = bpy.data.objects["PJ_Armature"]
APOSE = globals().get("APOSE_DEG", 52)
ad = arm.animation_data or arm.animation_data_create(); ad.action = None
for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()
mw = arm.matrix_world; imw = mw.inverted()
for side, sgn in (("L", 1), ("R", -1)):
    pb = arm.pose.bones["UpperArm." + side]
    h = mw @ pb.head
    R = Matrix.Translation(h) @ Matrix.Rotation(math.radians(APOSE) * sgn, 4, "Y") @ Matrix.Translation(-h)
    pb.matrix = imw @ R @ mw @ pb.matrix
    bpy.context.view_layer.update()
keep = {"personaje", "PJ_Armature"}; hidden = []
for o in sc.objects:
    if o.name in keep or o.hide_render or o.type not in ("MESH", "EMPTY", "ARMATURE"): continue
    if o.type == "MESH" and o.dimensions.x > 200: continue
    o.hide_render = True; hidden.append(o.name)
film = sc.render.film_transparent; sc.render.film_transparent = True
sc.render.resolution_x, sc.render.resolution_y = 600, 800
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2.4
tgt = Vector((0, 0, 0.93))
for name, d in (("frente", (0, -1, 0)), ("perfil", (-1, 0, 0))):
    v = Vector(d); cam.location = tgt + v * 6
    cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = r"F:\Tandil GTA\tools\personaje\cmp_%s.png" % name
    bpy.ops.render.render(write_still=True)
for n in hidden: bpy.data.objects[n].hide_render = False
sc.render.film_transparent = film; cam.data.type = 'PERSP'; sc.render.resolution_x, sc.render.resolution_y = 1200, 900
for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
result = {"ok": True}
