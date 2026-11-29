# Tomas de revisión del personaje: SHOTS = [(accion|None, frame, nombre, objetivo, dirección, distancia)]
# exec(open(r"F:\Tandil GTA\tools\blender\personaje_shots.py", encoding="utf-8").read())
import bpy
from mathutils import Vector
sc = bpy.context.scene; cam = sc.camera
arm = bpy.data.objects["PJ_Armature"]
keep = {"personaje", "PJ_Armature"}
hidden = []
for o in sc.objects:
    if o.name in keep or o.hide_render or o.type not in ("MESH", "EMPTY", "ARMATURE"): continue
    if o.type == "MESH" and o.dimensions.x > 200: continue
    o.hide_render = True; hidden.append(o.name)
sc.render.resolution_x, sc.render.resolution_y = globals().get("SHOT_RES", (600, 600))
cam.data.type = 'PERSP'; cam.data.lens = 50
ad = arm.animation_data or arm.animation_data_create()
done = []
for act, fr, name, t, d, dist in SHOTS:
    if act:
        a = bpy.data.actions.get("CharacterArmature|" + act) or bpy.data.actions.get(act); ad.action = a
        if hasattr(ad, "action_slot") and a.slots: ad.action_slot = a.slots[0]
    else:
        ad.action = None
        for pb in arm.pose.bones: pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.scale = (1, 1, 1)
    sc.frame_set(fr)
    tgt = Vector(t); v = Vector(d).normalized(); cam.location = tgt + v * dist
    cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = r"F:\Tandil GTA\tools\personaje\s_%s.png" % name
    bpy.ops.render.render(write_still=True); done.append(name)
for n in hidden: bpy.data.objects[n].hide_render = False
sc.render.resolution_x, sc.render.resolution_y = 1200, 900
result = {"shots": done}
