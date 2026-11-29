# Render de revisión de la tanda: cada edificio en 3/4 y de frente, en tools/tanda/renders/<id>_{a,b}.png
# exec(open(r"F:\Tandil GTA\tools\blender\tanda_render.py", encoding="utf-8").read())
import bpy, os, math
from mathutils import Vector
OUTD = r"F:\Tandil GTA\tools\tanda\renders"; os.makedirs(OUTD, exist_ok=True)
sc = bpy.context.scene; cam = sc.camera
_ids = globals().get("TANDA_IDS")
objs = [o for o in bpy.data.collections["Tanda"].objects if not _ids or o.name.replace("tanda_", "") in _ids]
for o in bpy.data.collections["Tanda"].objects:
    if o not in objs: o.hide_render = True
vis = {o.name: o.hide_render for o in objs}
sc.render.resolution_x, sc.render.resolution_y = 640, 640
cam.data.type = 'PERSP'; cam.data.lens = 35
done = []
for ob in objs:
    for o in objs: o.hide_render = (o is not ob)
    bpy.context.view_layer.update()
    pts = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    c = (mn + mx) / 2; size = max(mx.x - mn.x, mx.z - mn.z)
    tgt = Vector((c.x, mn.y, c.z))
    corner = "esquina" in ob.name
    right_corner = ob.name.replace("tanda_", "") in globals().get("TANDA_CORNER_RIGHT", ())
    if corner: tgt = Vector((mn.x, mn.y, c.z))
    if right_corner: tgt = Vector((mx.x, mn.y, c.z * 0.8))
    views = (("a", Vector((-0.9, -1, 0.25))), ("b", Vector((-0.2, -1, 0.1)))) if corner else \
            (("a", Vector((1.0, -1, 0.35))), ("b", Vector((0.25, -1, 0.12)))) if right_corner else \
            (("a", Vector((0.55, -1, 0.18))), ("b", Vector((0, -1, 0.05))))
    if right_corner: size *= 0.75
    for tag, dirv in views:
        dirv.normalize(); cam.location = tgt + dirv * size * (1.45 if corner else 1.1)
        cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(OUTD, ob.name.replace("tanda_", "") + "_" + tag + ".png")
        bpy.ops.render.render(write_still=True)
    done.append(ob.name)
for o in objs: o.hide_render = False
sc.render.resolution_x, sc.render.resolution_y = 1200, 900
result = {"renders": done}
