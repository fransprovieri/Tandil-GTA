# Auto genérico de Meshy (text-to-3d smart-topology ~3k tris + textura blanca) → modelo del juego.
#  - frente a +X, ruedas apoyadas en z = 0, medidas de un hatchback chico (Meshy lo hizo muy petiso/ancho:
#    se escala distinto en cada eje, las ruedas quedan apenas ovaladas)
#  - textura a 1024 con una MÁSCARA DE PINTURA en el canal alfa (1 = chapa): el juego tiñe sólo la chapa con el
#    color de cada auto; vidrios, gomas, tazas, ópticas y plásticos quedan como están
# exec(open(r"F:\Tandil GTA\tools\blender\auto_meshy.py", encoding="utf-8").read())
import bpy, os, numpy as np

SRC = r"F:\Tandil GTA\tools\auto\refine\model.glb"
OUT = r"F:\Tandil GTA\public\models\autos"
G = globals()
LARGO, ANCHO, ALTO = G.get("AUTO_LARGO", 3.75), G.get("AUTO_ANCHO", 1.72), G.get("AUTO_ALTO", 1.52)
DEBUG = G.get("AUTO_DEBUG", False)
os.makedirs(OUT, exist_ok=True)

for o in [o for o in bpy.data.objects if o.name.startswith("AUTO")]: bpy.data.objects.remove(o, do_unlink=True)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=SRC)
ob = next(o for o in bpy.data.objects if o not in before and o.type == "MESH"); ob.name = "AUTO_meshy"
me = ob.data
for o in bpy.context.selected_objects: o.select_set(False)
ob.select_set(True); bpy.context.view_layer.objects.active = ob
ob.rotation_mode = "XYZ"                                                 # el glTF entra en cuaterniones
ob.rotation_euler = (0, 0, 3.14159265)                                   # el frente venía en -X
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
co = np.array([v.co[:] for v in me.vertices])
mn, mx = co.min(0), co.max(0); size = mx - mn
sx, sy, sz = LARGO / size[0], ANCHO / size[1], ALTO / size[2]
ctr = (mn + mx) / 2
for v in me.vertices:
    v.co.x = (v.co.x - ctr[0]) * sx; v.co.y = (v.co.y - ctr[1]) * sy; v.co.z = (v.co.z - mn[2]) * sz
me.update()

# ---- textura + máscara de pintura ----
mat = me.materials[0]; nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
n = bsdf.inputs["Base Color"].links[0].from_node
while n.type != "TEX_IMAGE" and n.inputs and n.inputs[0].links: n = n.inputs[0].links[0].from_node
img = n.image.copy(); img.name = "auto_meshy"; img.scale(1024, 1024)
S = 1024
T = np.array(img.pixels[:], np.float32).reshape(S, S, 4)

P = np.array([v.co[:] for v in me.vertices], np.float32)
POS = np.zeros((S, S, 3), np.float32); COV = np.zeros((S, S), bool)
uvl = me.uv_layers.active
for poly in me.polygons:
    vids = list(poly.vertices); uv = [tuple(uvl.data[li].uv) for li in poly.loop_indices]
    for i in range(1, len(vids) - 1):
        tri = (0, i, i + 1)
        (x0, y0), (x1, y1), (x2, y2) = [(uv[j][0] * S, uv[j][1] * S) for j in tri]
        xa, xb = int(max(0, min(x0, x1, x2) - 1)), int(min(S - 1, max(x0, x1, x2) + 1) + 1)
        ya, yb = int(max(0, min(y0, y1, y2) - 1)), int(min(S - 1, max(y0, y1, y2) + 1) + 1)
        den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if xb <= xa or yb <= ya or abs(den) < 1e-12: continue
        X, Y = np.meshgrid(np.arange(xa, xb) + 0.5, np.arange(ya, yb) + 0.5)
        l0 = ((y1 - y2) * (X - x2) + (x2 - x1) * (Y - y2)) / den
        l1 = ((y2 - y0) * (X - x2) + (x0 - x2) * (Y - y2)) / den
        l2 = 1 - l0 - l1
        ins = (l0 >= -0.15) & (l1 >= -0.15) & (l2 >= -0.15)
        pv = [P[vids[j]] for j in tri]
        p3 = l0[..., None] * pv[0] + l1[..., None] * pv[1] + l2[..., None] * pv[2]
        POS[ya:yb, xa:xb][ins] = p3[ins]; COV[ya:yb, xa:xb][ins] = True

C = T[..., :3]
L = C @ np.array([0.299, 0.587, 0.114], np.float32)
sat = C.max(-1) - C.min(-1)
def ss(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)
x, y, z = POS[..., 0], POS[..., 1], POS[..., 2]
# chapa = claro y sin color (la textura vino blanca); no las ruedas (cerca del eje de cada rueda)
paint = ss(0.42, 0.58, L) * (1 - ss(0.08, 0.16, sat))
# ruedas: buscar sus centros (vértices bajos cerca de los cuatro extremos)
low = P[P[:, 2] < ALTO * 0.3]
wheels = []
for fx in (1, -1):
    for fy in (1, -1):
        q = low[(np.sign(low[:, 0]) == fx) & (np.sign(low[:, 1]) == fy) & (np.abs(low[:, 0]) > LARGO * 0.15)]
        if len(q):
            wheels.append((float(np.median(q[:, 0])), 0.0))
R_W = G.get("AUTO_RUEDA", 0.34)
for cx, cz in wheels:
    d = np.hypot(x - cx, z - R_W)
    paint *= 1 - (1 - ss(R_W * 1.02, R_W * 1.12, d)) * ss(ANCHO * 0.30, ANCHO * 0.36, np.abs(y))
# ópticas delanteras (blancas): adelante, a media altura
paint *= 1 - ss(LARGO / 2 - 0.12, LARGO / 2 - 0.05, x) * ss(0.55, 0.62, z) * (1 - ss(0.82, 0.9, z)) * ss(0.22, 0.3, np.abs(y))
paint *= COV
# se expande al margen de las islas de UV (para que el filtrado no deje bordes blancos)
def box(a, r):
    for ax in (0, 1):
        c = np.cumsum(np.pad(a, [(r + 1, r) if k == ax else (0, 0) for k in range(2)], mode="edge"), axis=ax)
        hi = [slice(None)] * 2; lo = [slice(None)] * 2; hi[ax] = slice(2 * r + 1, None); lo[ax] = slice(0, -2 * r - 1)
        a = (c[tuple(hi)] - c[tuple(lo)]) / (2 * r + 1)
    return a
grown = box(paint, 3) / np.maximum(box(COV.astype(np.float32), 3), 1e-3)
paint = np.where(COV, paint, np.clip(grown, 0, 1))
# la chapa queda en un blanco parejo (el color lo pone el juego); se conservan las sombras suaves
if DEBUG:
    T[..., :3] = T[..., :3] * (1 - paint[..., None] * 0.7) + np.array([1, 0, 0.6]) * paint[..., None] * 0.7
T[..., 3] = paint
img.pixels.foreach_set(T.ravel())
p = os.path.join(OUT, "auto1.png")
img.filepath_raw = p; img.file_format = "PNG"; img.save()
if img.packed_file: img.unpack(method="REMOVE")
img.filepath = p; img.source = "FILE"; img.alpha_mode = "STRAIGHT"; img.reload()

m = bpy.data.materials.get("auto_meshy") or bpy.data.materials.new("auto_meshy")
m.use_nodes = True; t = m.node_tree; t.nodes.clear()
o_ = t.nodes.new("ShaderNodeOutputMaterial"); b_ = t.nodes.new("ShaderNodeBsdfPrincipled"); i_ = t.nodes.new("ShaderNodeTexImage")
i_.image = img; t.links.new(i_.outputs["Color"], b_.inputs["Base Color"]); t.links.new(b_.outputs["BSDF"], o_.inputs["Surface"])
b_.inputs["Roughness"].default_value = 0.4; b_.inputs["Metallic"].default_value = 0.2
me.materials.clear(); me.materials.append(m)

result = {"tris": sum(len(p.vertices) - 2 for p in me.polygons), "dims": [round(v, 3) for v in ob.dimensions],
          "ruedas": [[round(a, 3), round(b, 3)] for a, b in wheels], "pintura_px": int((paint > 0.5).sum())}
