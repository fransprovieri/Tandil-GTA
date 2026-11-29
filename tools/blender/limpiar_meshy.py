# Limpia los frentes de Meshy que se siguen usando de relleno (A1, A2, A3, A5):
# 1) une vértices duplicados, 2) borra pedacitos sueltos (islas de muy poca superficie),
# 3) decimado PLANAR (junta caras casi coplanares respetando costuras de UV: la textura no cambia)
# y exporta model.glb en el mismo lugar (el original queda en data/meshy_raw/<id>_model_meshy.glb).
# Uso: blender -b --factory-startup --python limpiar_meshy.py
import bpy, bmesh, os, shutil, math
ROOT = r"F:\Tandil GTA\public\models\meshy"
IDS = globals().get("LIMPIAR_IDS") or ["casa-a1", "casa-a2", "casa-a3", "casa-a5"]
ANGLE = math.radians(globals().get("LIMPIAR_ANGULO", 4.0))
res = {}
for mid in IDS:
    d = os.path.join(ROOT, mid); src = os.path.join(d, "model.glb")
    orig = os.path.join(r"F:\Tandil GTA\data\meshy_raw", mid + "_model_meshy.glb")   # original de Meshy (fuera de public)
    if not os.path.exists(orig): shutil.copy2(src, orig)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.import_scene.gltf(filepath=orig)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    before = after = 0
    for ob in meshes:
        bm = bmesh.new(); bm.from_mesh(ob.data)
        before += sum(len(f.verts) - 2 for f in bm.faces)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
        # islas sueltas chicas
        bm.faces.ensure_lookup_table()
        total = sum(f.calc_area() for f in bm.faces) or 1
        seen, kill = set(), []
        for f in bm.faces:
            if f.index in seen: continue
            isl, st = [], [f]
            while st:
                g = st.pop()
                if g.index in seen: continue
                seen.add(g.index); isl.append(g)
                for e in g.edges:
                    for h in e.link_faces:
                        if h.index not in seen: st.append(h)
            if sum(g.calc_area() for g in isl) < total * 0.0015: kill += isl
        bmesh.ops.delete(bm, geom=list(set(kill)), context='FACES')
        bm.to_mesh(ob.data); bm.free()
        bpy.context.view_layer.objects.active = ob
        for o in bpy.context.selected_objects: o.select_set(False)
        ob.select_set(True)
        m = ob.modifiers.new("plano", 'DECIMATE'); m.decimate_type = 'DISSOLVE'; m.angle_limit = ANGLE
        m.delimit = {'UV', 'SEAM', 'MATERIAL'}
        bpy.ops.object.modifier_apply(modifier=m.name)
        bm = bmesh.new(); bm.from_mesh(ob.data)
        bmesh.ops.triangulate(bm, faces=list(bm.faces), quad_method='BEAUTY', ngon_method='EAR_CLIP')
        after += len(bm.faces); bm.to_mesh(ob.data); bm.free()
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in bpy.context.scene.objects: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=src, use_selection=True, export_format='GLB', export_yup=True)
    res[mid] = (before, after)
print("LIMPIEZA", res)
