# Personaje v3: el cuerpo del modelo de Meshy ("Man in T Pose", esqueleto Mixamo) simplificado a la mitad, con
# sus texturas de tela pero recoloreadas (piel a tu tono, musculosa gris oscuro, jean negro gastado) y con TU
# cara y pelo (proyectados desde la hoja). Así es un personaje propio con la calidad del modelo.
# exec(open(r"F:\Tandil GTA\tools\blender\personaje_mix.py", encoding="utf-8").read())
import bpy, json, math, colorsys
import numpy as np
from mathutils import Vector

SRC = r"F:\Tandil GTA\Imagenes referencia\Meshy_AI_Man_in_T_Pose_20261018_animated_mixamo_All_animation.glb"
D = r"F:\Tandil GTA\public\models\personaje"
SKIN = np.array([0.80, 0.60, 0.47])          # tono de la cara de la hoja
TOP = np.array([0.20, 0.21, 0.24])           # musculosa: gris oscuro
JEAN_DARK = 0.55                              # jean: casi sin color y más oscuro

# ---------- importar y simplificar
for o in [o for o in bpy.data.objects if o.name.startswith(("PJB_", "PJ_", "MX_", "FL_"))] + [bpy.data.objects.get("personaje")]:
    if o: bpy.data.objects.remove(o, do_unlink=True)
for ac in [a for a in bpy.data.actions if a.name.startswith(("Walking", "Running", "Casual_Walk", "Idle", "CharacterArmature|"))]: bpy.data.actions.remove(ac)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=SRC)
new = [o for o in bpy.data.objects if o not in before]
arm = next(o for o in new if o.type == "ARMATURE"); arm.name = "PJ_Armature"
if arm.animation_data: arm.animation_data.action = None
for o in new:
    if o.type == "MESH" and o.name.startswith("Icosphere"): bpy.data.objects.remove(o, do_unlink=True)
ob = next(o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm); ob.name = "personaje"
dec = ob.modifiers.new("Simplificar", "DECIMATE"); dec.decimate_type = "COLLAPSE"; dec.ratio = 0.5
dec.use_collapse_triangulate = True; dec.delimit = {"UV", "SEAM"}
ob.modifiers.move(ob.modifiers.find(dec.name), 0)
for o in bpy.context.selected_objects: o.select_set(False)
ob.select_set(True); bpy.context.view_layer.objects.active = ob
bpy.ops.object.modifier_apply(modifier=dec.name)
me = ob.data; mw = ob.matrix_world

# ---------- textura de tela recoloreada
mat = me.materials[0]; nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
n = bsdf.inputs["Base Color"].links[0].from_node
while n.type != "TEX_IMAGE" and n.inputs and n.inputs[0].links: n = n.inputs[0].links[0].from_node
img = n.image.copy(); img.name = "personaje_ropa"; img.scale(1024, 1024)
A = np.array(img.pixels[:], np.float32).reshape(1024, 1024, 4)
rgb = A[..., :3]; mx = rgb.max(2); mn = rgb.min(2); sat = np.where(mx > 1e-3, (mx - mn) / np.maximum(mx, 1e-3), 0)
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
hue = np.zeros_like(mx)
d = np.maximum(mx - mn, 1e-5)
hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
lum = rgb @ np.array([0.3, 0.59, 0.11])
skin = (hue < 45) & (sat > 0.25) & (mx < 0.85) & (mx > 0.06)
jean = (hue > 190) & (hue < 250) & (sat > 0.2)
top = (sat < 0.2) & (mx > 0.3) & ~skin & ~jean     # también los bordes grisáceos de la musculosa blanca
def tint(mask, target, k=1.0):
    ref = np.median(lum[mask]) if mask.any() else 0.5
    rel = (lum / max(ref, 1e-3))[..., None]
    rgb[mask] = np.clip(target[None, :] * (1 + (rel[mask] - 1) * k), 0, 1)
tint(skin, SKIN, 0.9)
tint(top, TOP, 0.8)
jl = lum[jean][:, None]
rgb[jean] = np.clip(jl * JEAN_DARK + (rgb[jean] - jl) * 0.18, 0, 1)
A[..., :3] = rgb
img.pixels.foreach_set(A.ravel()); img.filepath_raw = D + r"\ropa_mix.png"; img.file_format = "PNG"; img.save()
# la copia hereda el archivo empaquetado del glb (2048 px, colores originales) y el exportador usa esos
# bytes en vez de los píxeles editados: se suelta el empaquetado y se lee el PNG recién guardado
if img.packed_file: img.unpack(method="REMOVE")
img.filepath = D + r"\ropa_mix.png"; img.source = "FILE"; img.reload()

# ---------- material: tela (0) y cabeza con la hoja (1)
def make_mat(name, image):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    o_ = t.nodes.new("ShaderNodeOutputMaterial"); b_ = t.nodes.new("ShaderNodeBsdfPrincipled"); i_ = t.nodes.new("ShaderNodeTexImage")
    i_.image = image; t.links.new(i_.outputs["Color"], b_.inputs["Base Color"]); t.links.new(b_.outputs["BSDF"], o_.inputs["Surface"])
    b_.inputs["Roughness"].default_value = 1.0; b_.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in b_.inputs: b_.inputs["Specular IOR Level"].default_value = 0.0
    return m
m_ropa = make_mat("personaje_ropa", img)
if globals().get("MIX_FACE", "hoja") == "pintada":
    # cara propia pintada sobre la textura original: la geometría no se toca. Por zona de la cabeza (en 3D) se
    # pinta en el espacio de la textura: barba completa, pelo tupido con la línea más baja y cejas marcadas.
    # (Blender no trae PIL: triángulos y desenfoque con numpy)
    class _M:
        def __init__(s, S): s.a = np.zeros((S, S), np.float32)
    def fill_poly(m, pts):
        S_ = m.a.shape[0]
        for i in range(1, len(pts) - 1):
            (x0, y0), (x1, y1), (x2, y2) = pts[0], pts[i], pts[i + 1]
            xa, xb = int(max(0, min(x0, x1, x2))), int(min(S_ - 1, max(x0, x1, x2)) + 1)
            ya, yb = int(max(0, min(y0, y1, y2))), int(min(S_ - 1, max(y0, y1, y2)) + 1)
            if xb <= xa or yb <= ya: continue
            X, Y = np.meshgrid(np.arange(xa, xb) + 0.5, np.arange(ya, yb) + 0.5)
            den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if abs(den) < 1e-9: continue
            l0 = ((y1 - y2) * (X - x2) + (x2 - x1) * (Y - y2)) / den
            l1 = ((y2 - y0) * (X - x2) + (x0 - x2) * (Y - y2)) / den
            ins = (l0 >= -0.02) & (l1 >= -0.02) & (1 - l0 - l1 >= -0.02)
            m.a[ya:yb, xa:xb][ins] = 1.0
    def blur(a, r):
        for ax in (0, 1):
            c = np.cumsum(np.pad(a, [(r + 1, r) if k == ax else (0, 0) for k in range(2)], mode="edge"), axis=ax)
            hi = [slice(None)] * 2; lo = [slice(None)] * 2; hi[ax] = slice(2 * r + 1, None); lo[ax] = slice(0, -2 * r - 1)
            a = (c[tuple(hi)] - c[tuple(lo)]) / (2 * r + 1)
        return a
    gname = {gg.index: gg.name for gg in ob.vertex_groups}
    P = np.array([tuple(mw @ v.co) for v in me.vertices])
    hw = np.array([sum(gg.weight for gg in v.groups if gname[gg.group].endswith(("Head", "HeadTop_End", "headfront"))) for v in me.vertices])
    hm = hw > 0.5
    hc = np.array([np.median(P[hm, 0]), np.median(P[hm, 1]), 1.55])
    front_y = np.percentile(P[hm, 1], 5)                   # lo más adelantado (nariz)
    S = 1024
    # posición 3D de cada píxel de la textura (interpolada en cada triángulo): las zonas se definen en 3D con
    # bordes suaves, así no quedan manchas por polígono ni cortes en las costuras de UV
    POS = np.zeros((S, S, 3), np.float32); COV = np.zeros((S, S), bool)
    uvl = me.uv_layers.active
    for poly in me.polygons:
        vids = list(poly.vertices)
        if not any(hm[v] for v in vids): continue
        uv = [tuple(uvl.data[li].uv) for li in poly.loop_indices]
        for i in range(1, len(vids) - 1):
            tri = (0, i, i + 1)
            (x0, y0), (x1, y1), (x2, y2) = [(uv[j][0] * S, uv[j][1] * S) for j in tri]
            xa, xb = int(max(0, min(x0, x1, x2) - 1)), int(min(S - 1, max(x0, x1, x2) + 1) + 1)
            ya, yb = int(max(0, min(y0, y1, y2) - 1)), int(min(S - 1, max(y0, y1, y2) + 1) + 1)
            den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if xb <= xa or yb <= ya or abs(den) < 1e-9: continue
            X, Y = np.meshgrid(np.arange(xa, xb) + 0.5, np.arange(ya, yb) + 0.5)
            l0 = ((y1 - y2) * (X - x2) + (x2 - x1) * (Y - y2)) / den
            l1 = ((y2 - y0) * (X - x2) + (x0 - x2) * (Y - y2)) / den
            l2 = 1 - l0 - l1
            ins = (l0 >= -0.08) & (l1 >= -0.08) & (l2 >= -0.08)      # un poco de margen: tapa las costuras
            pv = [P[vids[j]] for j in tri]
            p3 = l0[..., None] * pv[0] + l1[..., None] * pv[1] + l2[..., None] * pv[2]
            POS[ya:yb, xa:xb][ins] = p3[ins]; COV[ya:yb, xa:xb][ins] = True
    ss = lambda e0, e1, x: np.clip((x - e0) / (e1 - e0), 0, 1) ** 2 * (3 - 2 * np.clip((x - e0) / (e1 - e0), 0, 1))
    z = POS[..., 2]; dx = POS[..., 0]; dy = POS[..., 1] - hc[1]   # simétrico respecto de x = 0
    A = np.abs(np.degrees(np.arctan2(dx, -dy)))           # 0 = de frente, 90 = costados, 180 = nuca
    masks = {k: _M(S) for k in ("barba", "pelo", "cejas")}
    # barba: mentón, bigote y mejillas bajas; el borde de arriba sube hacia las patillas
    top = 1.492 + 0.03 * ss(35, 80, A)
    masks["barba"].a = ss(1.448, 1.462, z) * (1 - ss(top - 0.008, top + 0.008, z)) * (1 - ss(78, 92, A))
    # pelo: línea un poco más baja adelante, curva hacia las sienes, y patillas finas delante de las orejas
    hl = 1.603 - 0.018 * ss(20, 60, A) - 0.03 * ss(85, 110, A)
    masks["pelo"].a = ss(hl - 0.007, hl + 0.007, z)
    masks["cejas"].a = ss(1.562, 1.566, z) * (1 - ss(1.575, 1.579, z)) * ss(9, 13, A) * (1 - ss(40, 48, A))
    for m in masks.values(): m.a = (m.a * COV).astype(np.float32)
    rng = np.random.default_rng(5)
    def noise(cell):
        g = rng.random((S // cell + 1, S // cell + 1)).astype(np.float32)
        return blur(np.kron(g, np.ones((cell, cell), np.float32))[:S, :S], max(1, cell // 2))
    curls = 0.6 * noise(6) + 0.4 * noise(2)
    curls = (curls - curls.min()) / max(curls.max() - curls.min(), 1e-6)
    T = np.array(img.pixels[:], np.float32).reshape(S, S, 4)
    for k, color, alpha, br in (("barba", (0.2, 0.145, 0.11), 0.62, 1), ("pelo", (0.10, 0.075, 0.06), 0.95, 1), ("cejas", (0.12, 0.09, 0.07), 0.75, 1)):
        m = blur(masks[k].a, br)[..., None] * alpha
        tex = np.array(color, np.float32)[None, None, :] * (0.7 + 0.6 * curls[..., None])
        T[..., :3] = T[..., :3] * (1 - m) + tex * m
    img.pixels.foreach_set(T.ravel()); img.save(); img.reload()
m_cara = make_mat("personaje_cara", bpy.data.images.load(D + r"\textura.png", check_existing=True))
me.materials.clear(); me.materials.append(m_ropa); me.materials.append(m_cara)

if globals().get("MIX_FACE", "hoja") == "pintada":
    me.materials.pop(index=1)
    for p in me.polygons: p.material_index = 0
    result = {"tris": sum(len(p.vertices) - 2 for p in me.polygons), "zonas_px": {k: int(m.a.sum()) for k, m in masks.items()}}
    raise SystemExit
# ---------- cabeza: pelo un poco más inflado y tu cara proyectada
M = json.load(open(D + r"\medidas.json"))
IW, IH = M["size"]; CX, CXB, AXL, AXR = M["cx"], M["cxb"], M["axis_l"], M["axis_r"]
FB, BB, SB = M["bounds"]["front"], M["bounds"]["back"], M["bounds"]["side_l"]
SF = 1.66 / 694
ZK = [1.384, 1.42, 1.462, 1.531, 1.57, 1.66]; YK = [205, 165, 146, 113, 95, 48]
yimg = lambda z: float(np.interp(z, ZK, YK))
gname = {gg.index: gg.name for gg in ob.vertex_groups}
P = np.array([tuple(mw @ v.co) for v in me.vertices])
headw = np.array([sum(gg.weight for gg in v.groups if gname[gg.group].endswith(("Head", "HeadTop_End", "headfront"))) for v in me.vertices])
HEAD_Z = 1.47                                  # desde el mentón (más abajo tomaba la capucha de la hoja)
ishead = (headw > 0.5) & (P[:, 2] > HEAD_Z)
hc = np.array([np.median(P[ishead, 0]), np.median(P[ishead, 1]) + 0.01, 1.56])
for i in np.where(ishead)[0]:
    dd = P[i] - hc; up = np.clip((P[i, 2] - 1.555) / 0.05, 0, 1)
    face = np.clip((hc[1] - 0.035 - P[i, 1]) / 0.03, 0, 1) * np.clip((1.62 - P[i, 2]) / 0.05, 0, 1)
    P[i] = hc + dd * (1 + 0.22 * up * (1 - face)) + np.array([0, 0, 0.01 * up * (1 - face)])
for i, v in enumerate(me.vertices): v.co = mw.inverted() @ Vector(P[i])

def uv_of(view, px, py):
    if view == "back": px = CXB - (px - CX); py = BB[0] + (py - FB[0]) * (BB[1] - BB[0]) / (FB[1] - FB[0])
    elif view in ("left", "right"): py = SB[0] + (py - FB[0]) * (SB[1] - SB[0]) / (FB[1] - FB[0])
    py = max(py, FB[0] + 18)
    return (min(max(px, 1), IW - 1) / IW, 1 - min(max(py, 1), IH - 1) / IH)
def pick(nrm, z):
    nx, ny, nz = nrm
    if abs(nz) > math.hypot(nx, ny) * 1.2: return "back" if nz > 0 else "front"
    if ny < 0 and abs(nx) < 2.2 * -ny: return "front"
    if ny > 0 and abs(nx) < 1.0 * ny: return "back"
    return "left" if nx > 0 else "right"
uvl = me.uv_layers.active
for poly in me.polygons:
    vids = list(poly.vertices)
    if sum(ishead[v] for v in vids) < len(vids): poly.material_index = 0; continue
    poly.material_index = 1
    nrm = (mw.to_3x3() @ poly.normal).normalized(); zc = float(np.mean(P[vids, 2]))
    view = pick(nrm, zc)
    for li in poly.loop_indices:
        p = P[me.loops[li].vertex_index]; py = yimg(p[2])
        px = CX + p[0] / SF if view in ("front", "back") else (AXL + p[1] / SF if view == "left" else AXR - p[1] / SF)
        uvl.data[li].uv = uv_of(view, px, py)
result = {"tris": sum(len(p.vertices) - 2 for p in me.polygons), "cabeza_vertices": int(ishead.sum()),
          "px": {"piel": int(skin.sum()), "musculosa": int(top.sum()), "jean": int(jean.sum())}}
