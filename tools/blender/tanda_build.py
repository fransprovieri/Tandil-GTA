# Arma en Blender los edificios de la tanda (geo.json + atlas.png de tools/tanda/tanda.py) y exporta model.glb.
# exec(open(r"F:\Tandil GTA\tools\blender\tanda_build.py", encoding="utf-8").read())
# Variables opcionales antes del exec: TANDA_IDS = [...] (por defecto todos), TANDA_LAYOUT = True (los pone en fila para render)
import bpy, bmesh, json, os, struct
DIR = r"F:\Tandil GTA\public\models\blender\tanda"
ids = globals().get("TANDA_IDS") or sorted(d for d in os.listdir(DIR) if os.path.exists(os.path.join(DIR, d, "geo.json")))
col = bpy.data.collections.get("Tanda") or bpy.data.collections.new("Tanda")
if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)

def patch_alpha(path):
    """el exportador no siempre marca MASK: se escribe alphaMode/alphaCutoff en el JSON del GLB"""
    b = open(path, "rb").read()
    jl = struct.unpack_from("<I", b, 12)[0]; js = json.loads(b[20:20 + jl])
    for m in js.get("materials", []): m["alphaMode"] = "MASK"; m["alphaCutoff"] = 0.5; m["doubleSided"] = True
    nj = json.dumps(js, separators=(",", ":")).encode(); nj += b" " * ((4 - len(nj) % 4) % 4)
    rest = b[20 + jl:]
    out = b[:8] + struct.pack("<I", 12 + 8 + len(nj) + len(rest)) + struct.pack("<I", len(nj)) + b"JSON" + nj + rest
    open(path, "wb").write(out)

res = {}
x_off = 0.0
for bid in ids:
    d = os.path.join(DIR, bid); g = json.load(open(os.path.join(d, "geo.json")))
    old = bpy.data.objects.get("tanda_" + bid)
    if old: bpy.data.objects.remove(old, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for it in [i for i in coll if i.name.startswith("tanda_" + bid)]: coll.remove(it)
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
    for pts, uvs in g["faces"]:
        try: f = bm.faces.new([bm.verts.new(p) for p in pts])
        except ValueError: continue
        for lp, uv in zip(f.loops, uvs): lp[uvl].uv = uv
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.0005)
    bmesh.ops.triangulate(bm, faces=list(bm.faces), quad_method="BEAUTY", ngon_method="EAR_CLIP")
    me = bpy.data.meshes.new("tanda_" + bid); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new("tanda_" + bid, me); col.objects.link(ob)
    img = bpy.data.images.load(os.path.join(d, "atlas.png"), check_existing=False); img.name = "tanda_" + bid
    m = bpy.data.materials.new("tanda_" + bid); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial"); b = nt.nodes.new("ShaderNodeBsdfPrincipled"); t = nt.nodes.new("ShaderNodeTexImage")
    t.image = img; t.interpolation = "Linear"; t.extension = "EXTEND"
    nt.links.new(t.outputs["Color"], b.inputs["Base Color"]); nt.links.new(b.outputs["BSDF"], o.inputs["Surface"])
    if g.get("alpha"):
        nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"])
        if hasattr(m, "surface_render_method"): m.surface_render_method = "DITHERED"
        if hasattr(m, "blend_method"):
            try: m.blend_method = "CLIP"
            except Exception: pass
    b.inputs["Roughness"].default_value = 1.0
    if "Specular IOR Level" in b.inputs: b.inputs["Specular IOR Level"].default_value = 0.0
    me.materials.append(m)
    for so in bpy.context.selected_objects: so.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    out = os.path.join(d, "model.glb")
    bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_yup=True, export_format="GLB")
    if g.get("alpha"): patch_alpha(out)
    tris = len(me.polygons)
    if globals().get("TANDA_LAYOUT", True):
        bb = [v.co.x for v in me.vertices]
        ob.location.x = x_off - min(bb); x_off += (max(bb) - min(bb)) + 4
    res[bid] = dict(tris=tris, kb=os.path.getsize(out) // 1024)
result = res
