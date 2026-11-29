# Personaje v5: TU personaje generado por Meshy desde la hoja (frente + espalda, multi-image-to-3d) y con
# esqueleto de Meshy (rigging, con caminar/correr). Acá: importar, sumar las animaciones, simplificar a
# estilo SA, textura a 1024 mate. Después: personaje_idle.py (quieto) y exportar.
# exec(open(r"F:\Tandil GTA\tools\blender\personaje_meshy.py", encoding="utf-8").read())
import bpy, os

R = r"F:\Tandil GTA\tools\personaje\meshy_pj_rig"
D = r"F:\Tandil GTA\public\models\personaje"
# triángulos finales. La textura de Meshy viene en muchas islas chicas: simplificar abre las costuras
# (puntitos blancos en cara y campera), así que por defecto se deja completo (~10 mil, liviano igual)
TRIS = globals().get("PJ_TRIS", 1e9)

for o in [o for o in bpy.data.objects if o.name.startswith(("PJB_", "PJ_", "MX_", "FL_", "TMP_"))] + [bpy.data.objects.get("personaje")]:
    if o: bpy.data.objects.remove(o, do_unlink=True)
for ac in [a for a in bpy.data.actions if a.name.startswith(("Walking", "Running", "Idle", "Armature", "CharacterArmature|"))]: bpy.data.actions.remove(ac)

def imp(path):
    before = set(bpy.data.objects); acts = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before], [a for a in bpy.data.actions if a not in acts]

new, acts0 = imp(R + r"\rigged_character.glb")
arm = next(o for o in new if o.type == "ARMATURE"); arm.name = "PJ_Armature"
ob = next(o for o in new if o.type == "MESH"); ob.name = "personaje"
for a in acts0: bpy.data.actions.remove(a)
if arm.animation_data: arm.animation_data.action = None

# animaciones: de los glb de caminar/correr (mismo esqueleto); se tiran sus objetos
for name, f in (("Walking", "walking_armature_glb.glb"), ("Running", "running_armature_glb.glb")):
    objs, acts = imp(os.path.join(R, f))
    a = max(acts, key=lambda a: a.frame_range[1] - a.frame_range[0]); a.name = name; a.use_fake_user = True
    for x in acts:
        if x is not a: bpy.data.actions.remove(x)
    for o in objs: bpy.data.objects.remove(o, do_unlink=True)

# simplificar (respeta las costuras de UV y los pesos)
tris0 = sum(len(p.vertices) - 2 for p in ob.data.polygons)
dec = ob.modifiers.new("Simplificar", "DECIMATE"); dec.decimate_type = "COLLAPSE"
dec.ratio = min(1.0, TRIS / max(tris0, 1)); dec.use_collapse_triangulate = True; dec.delimit = {"UV", "SEAM"}
ob.modifiers.move(ob.modifiers.find(dec.name), 0)
for o in bpy.context.selected_objects: o.select_set(False)
ob.select_set(True); bpy.context.view_layer.objects.active = ob
bpy.ops.object.modifier_apply(modifier=dec.name)

# material: sólo color base a 1024, mate (sin mapas PBR)
mat = ob.data.materials[0]; nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
n = bsdf.inputs["Base Color"].links[0].from_node
while n.type != "TEX_IMAGE" and n.inputs and n.inputs[0].links: n = n.inputs[0].links[0].from_node
img = n.image.copy(); img.name = "personaje_meshy"; img.scale(1024, 1024)
img.filepath_raw = D + r"\pj_meshy.png"; img.file_format = "PNG"; img.save()
if img.packed_file: img.unpack(method="REMOVE")             # si no, se exportan los bytes viejos (2048 px)
img.filepath = D + r"\pj_meshy.png"; img.source = "FILE"; img.reload()
m = bpy.data.materials.get("personaje_meshy") or bpy.data.materials.new("personaje_meshy")
m.use_nodes = True; t = m.node_tree; t.nodes.clear()
o_ = t.nodes.new("ShaderNodeOutputMaterial"); b_ = t.nodes.new("ShaderNodeBsdfPrincipled"); i_ = t.nodes.new("ShaderNodeTexImage")
i_.image = img; t.links.new(i_.outputs["Color"], b_.inputs["Base Color"]); t.links.new(b_.outputs["BSDF"], o_.inputs["Surface"])
b_.inputs["Roughness"].default_value = 1.0; b_.inputs["Metallic"].default_value = 0.0
ob.data.materials.clear(); ob.data.materials.append(m)

bones = [b.name for b in arm.data.bones]
result = {"tris_antes": tris0, "tris": sum(len(p.vertices) - 2 for p in ob.data.polygons), "huesos": len(bones),
          "ej_huesos": bones[:6], "acciones": [a.name for a in bpy.data.actions if a.name in ("Walking", "Running")],
          "alto": round(max((arm.matrix_world @ ob.matrix_world @ v.co).z for v in ob.data.vertices) if False else ob.dimensions.z, 3)}
