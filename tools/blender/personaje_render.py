# Renders de revisión del personaje: frente, 3/4, costado y espalda -> tools/personaje/render_<vista>.png
import bpy, math
from mathutils import Vector
OBJ = globals().get("PJ_OBJ", "personaje")
sc = bpy.context.scene; cam = sc.camera
keep = {OBJ, globals().get("PJ_ARM", "")}
hidden = []
for o in sc.objects:
    if o.type in ("MESH", "EMPTY", "ARMATURE") and o.name not in keep and not o.hide_render:
        if o.type == "MESH" and o.parent and o.parent.name in keep: continue
        if o.dimensions.x < 200 or o.type != "MESH": o.hide_render = True; hidden.append(o.name)
sc.render.resolution_x, sc.render.resolution_y = 520, 720
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2.1
tgt = Vector((0, 0, 0.92))
out = []
for name, d in (("frente", (0, -1, 0.05)), ("tres_cuartos", (0.8, -1, 0.15)), ("costado", (1, 0, 0.05)), ("espalda", (0, 1, 0.05))):
    v = Vector(d).normalized(); cam.location = tgt + v * 6
    cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = r"F:\Tandil GTA\tools\personaje\render_%s%s.png" % (globals().get("PJ_PREFIX", ""), name)
    bpy.ops.render.render(write_still=True); out.append(name)
for n in hidden: bpy.data.objects[n].hide_render = False
cam.data.type = 'PERSP'; sc.render.resolution_x, sc.render.resolution_y = 1200, 900
result = {"renders": out}
