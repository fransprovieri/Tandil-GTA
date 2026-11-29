# Personaje v2: parte del cuerpo bien hecho de models/casual.glb (topología, manos, cabeza y pesos buenos),
# lo adapta a la silueta de la hoja (medidas.json) y le proyecta la textura de la hoja (textura.png).
# exec(open(r"F:\Tandil GTA\tools\blender\personaje_base.py", encoding="utf-8").read())
import bpy, json, math
import numpy as np
from mathutils import Vector

D = r"F:\Tandil GTA\public\models\personaje"
M = json.load(open(D + r"\medidas.json"))
IW, IH = M["size"]; CX, CXB, AXL, AXR = M["cx"], M["cxb"], M["axis_l"], M["axis_r"]
FB, BB, SB = M["bounds"]["front"], M["bounds"]["back"], M["bounds"]["side_l"]
# m por px en ancho/profundidad: la misma escala que en altura (la hoja mide 694 px para 1,86 m), así el
# cuerpo tiene las proporciones del dibujo (con 0,00233 salía un 13 % más flaco)
# Cuerpo base: PJ_BASE = "casual" (models/casual.glb) o "mx" (el de Meshy con esqueleto Mixamo, en pose T)
BASE = globals().get("PJ_BASE", "casual")
if BASE == "mx":
    SRC = r"F:\Tandil GTA\Imagenes referencia\Meshy_AI_Man_in_T_Pose_20261018_animated_mixamo_All_animation.glb"
    SF = 1.66 / 694
    # tobillo, rodilla, entrepierna, hombro, base del cuello, mentón, nariz, ojos, coronilla (medidos en el modelo)
    ZK = [0.0, 0.127, 0.486, 0.80, 1.384, 1.42, 1.462, 1.531, 1.57, 1.66]
    YK = [734, 700, 560, 455, 205, 165, 146, 113, 95, 48]
    BN = {"UpperArm.L": "mixamorig:LeftArm", "UpperArm.R": "mixamorig:RightArm", "Wrist.L": "mixamorig:LeftHand", "Wrist.R": "mixamorig:RightHand"}
    CHIN, ACTS = 1.47, ("Walking", "Running", "Casual_Walk", "Idle")
else:
    SRC = r"F:\Tandil GTA\public\models\casual.glb"
    SF = 0.00268
    # alturas del cuerpo base (m) <-> filas de la hoja (px): piso, tobillo, rodilla, entrepierna, hombro, mentón, coronilla
    # (la cara alineada con puntos medidos: mentón 1,57 m <-> fila 146, nariz 1,638 <-> 113, ojos 1,69 <-> 95)
    ZK = [0.0, 0.12, 0.527, 0.86, 1.43, 1.52, 1.57, 1.638, 1.69, 1.86]
    YK = [734, 700, 560, 455, 205, 160, 146, 113, 95, 40]
    BN = {}
    CHIN, ACTS = 1.565, ("CharacterArmature|",)
def yimg(z): return float(np.interp(z, ZK, YK))
bn = lambda n: BN.get(n, n)

# ---------- cuerpo base
for o in [o for o in bpy.data.objects if o.name.startswith(("PJB_", "PJ_", "MX_", "FL_"))] + [bpy.data.objects.get("personaje")]:
    if o: bpy.data.objects.remove(o, do_unlink=True)
for ac in [a for a in bpy.data.actions if a.name.startswith(ACTS)]: bpy.data.actions.remove(ac)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=SRC)
new = [o for o in bpy.data.objects if o not in before]
arm = next(o for o in new if o.type == "ARMATURE"); arm.name = "PJ_Armature"
if arm.animation_data: arm.animation_data.action = None
for pb in arm.pose.bones: pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
meshes = [o for o in new if o.type == "MESH" and o.name != "Icosphere" and not o.name.startswith("Icosphere")]
for o in new:
    if o.type not in ("ARMATURE",) and o not in meshes: bpy.data.objects.remove(o, do_unlink=True)
for o in bpy.context.selected_objects: o.select_set(False)
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active; ob.name = "personaje"
bpy.context.view_layer.update()
# soldar los vértices duplicados en los cortes de la textura original (Meshy corta la malla en islas): si no,
# al suavizar cada lado del corte se mueve por su cuenta y se abren agujeros. La textura se reemplaza igual.
import bmesh as _bm
_b = _bm.new(); _b.from_mesh(ob.data); _bm.ops.remove_doubles(_b, verts=_b.verts, dist=0.0002); _b.to_mesh(ob.data); _b.free()
me = ob.data; mw = ob.matrix_world; imw = mw.inverted()
B = {b.name: (arm.matrix_world @ b.head_local) for b in arm.data.bones}
gname = {g.index: g.name for g in ob.vertex_groups}

def region(v):
    best = {}
    for g in v.groups:
        n = gname[g.group]
        k = "arm" if any(s in n for s in ("Arm", "Wrist", "Hand", "Index", "Middle", "Ring", "Pinky", "Thumb")) else \
            "leg" if any(s in n for s in ("Leg", "Foot", "Toe")) else "core"
        best[k] = best.get(k, 0) + g.weight
    return max(best, key=best.get) if best else "core"

P = np.array([tuple(mw @ v.co) for v in me.vertices])
REG = [region(v) for v in me.vertices]
isarm = np.array([r == "arm" for r in REG]); isleg = np.array([r == "leg" for r in REG]); iscore = ~isarm & ~isleg

# ---------- medidas de la hoja por fila (interpoladas)
rows = M["rows"]
def table(part, key):
    rs = [r for r in rows if r["part"] == part]
    return np.array([r["y"] for r in rs]), rs
ty, trs = table("torso", None); ly, lrs = table("legs", None)
def side_at(rs, y):
    ys = np.array([r["y"] for r in rs]); i = int(np.argmin(abs(ys - y))); s = rs[i]["side"]
    return s if s else (AXL - 40, AXL + 40)

# ---------- ajuste por alturas (franjas de 2 cm): torso/cabeza y cada pierna
def fit(mask, target_x, ky=1.0):
    """ky: cuánto se corre el centro adelante/atrás hacia el del perfil (0 = queda derecho como el cuerpo base)"""
    zs = P[mask, 2]; zb = np.arange(zs.min(), zs.max() + 0.02, 0.02)
    sx, sy, cx_t, cy_t, cx_c, cy_c = [], [], [], [], [], []
    for z in zb:
        m = mask & (abs(P[:, 2] - z) < 0.02)
        if m.sum() < 4: sx.append(np.nan); sy.append(np.nan); cx_t.append(np.nan); cy_t.append(np.nan); cx_c.append(np.nan); cy_c.append(np.nan); continue
        xs, ys_ = P[m, 0], P[m, 1]
        x0, x1 = np.percentile(xs, 3), np.percentile(xs, 97); y0, y1 = np.percentile(ys_, 3), np.percentile(ys_, 97)
        (tx0, tx1), (ty0, ty1) = target_x(z)
        sx.append(np.clip((tx1 - tx0) / max(x1 - x0, 1e-3), 0.75, 1.7)); sy.append(np.clip((ty1 - ty0) / max(y1 - y0, 1e-3), 0.75, 1.7))
        cx_t.append((tx0 + tx1) / 2); cy_t.append((ty0 + ty1) / 2); cx_c.append((x0 + x1) / 2); cy_c.append((y0 + y1) / 2)
    arrs = [np.array(a, float) for a in (sx, sy, cx_t, cy_t, cx_c, cy_c)]
    good = ~np.isnan(arrs[0])
    arrs = [np.interp(zb, zb[good], a[good]) for a in arrs]
    k = np.ones(5) / 5
    arrs = [np.convolve(np.pad(a, 2, mode="edge"), k, mode="valid") for a in arrs]   # suavizado entre franjas
    idx = np.where(mask)[0]
    for i in idx:
        z = P[i, 2]; f = [np.interp(z, zb, a) for a in arrs]
        P[i, 0] = f[2] + (P[i, 0] - f[4]) * f[0]
        cy = f[5] + (f[3] - f[5]) * ky
        P[i, 1] = cy + (P[i, 1] - f[5]) * f[1]

def tgt_core(z):
    y = yimg(z); i = int(np.argmin(abs(ty - y))); r = trs[i]
    a, b = r["x"]; f, bk = side_at(trs, y)
    if bk - f > 125 and y > 150: bk = f + 125
    if 128 < y < 190: f = max(f, AXL - 32); bk = min(bk, AXL + 73)
    return ((a - CX) * SF, (b - CX) * SF), ((f - AXL) * SF, (bk - AXL) * SF)
def tgt_leg(key):
    def t(z):
        y = yimg(z)
        if y < ly.min(): y = ly.min()
        i = int(np.argmin(abs(ly - y))); r = lrs[i]; a, b = r[key]
        if b - a > 64: c = (a + b) / 2; a, b = c - 32, c + 32      # jean recto: sin "bombacha" en los muslos
        f, bk = side_at(lrs, y)
        if y > 662: f, bk = AXL - 0.25 / SF * 0.0 - 105, AXL + 10        # zapatilla: la del cuerpo base
        elif bk - f > 70: bk = f + 70
        return ((a - CX) * SF, (b - CX) * SF), ((f - AXL) * SF, (bk - AXL) * SF)
    return t
# postura derecha como la hoja: el torso se corre poco hacia el centro del perfil y las piernas nada
# (en el perfil se superponen los dos pies y el brazo, y el centro "camina")
fit(iscore, tgt_core, ky=0.35)
shoe = P[:, 2] < 0.13
fit(isleg & (P[:, 0] > 0) & ~shoe, tgt_leg("r"), ky=0.0)
fit(isleg & (P[:, 0] < 0) & ~shoe, tgt_leg("l"), ky=0.0)

# ---------- brazos: grosor de la manga de la hoja a lo largo del brazo
AR = {}
for side, A in M["arms"].items():
    S0, T0 = np.array(A["S"]), np.array(A["T"]); ax = (T0 - S0) / np.linalg.norm(T0 - S0); pp = np.array([-ax[1], ax[0]])
    ts, cs, rs = [], [], []
    ref = next(s for s in A["samples"] if s["t"] > 0.28)
    for s in A["samples"]:
        w0, w1 = s["w"] if s["t"] > 0.28 else ref["w"]
        ts.append(s["t"]); cs.append(np.array(s["c"]) + pp * (w0 - w1) / 2); rs.append(max(6, (w0 + w1) / 2))
    AR[side] = dict(t=np.array(ts), c=np.array(cs), r=np.array(rs), pp=pp)
for side, sgn in (("L", 1), ("R", -1)):
    m = isarm & (np.sign(P[:, 0]) == sgn)
    sh = B[bn("UpperArm." + side)]; wr = B[bn("Wrist." + side)]; L = np.abs(P[m, 0]).max() - abs(sh.x)
    idx = np.where(m)[0]; ts = np.clip((np.abs(P[idx, 0]) - abs(sh.x)) / L, 0, 1)
    # mangas abultadas como la campera de la hoja: por franjas a lo largo del brazo, el centro y el radio de
    # la malla base -> radio de la manga del dibujo (hasta 2,3 veces)
    # 1) por franjas: centro y factores; 2) curvas suavizadas e interpoladas para cada vértice (sin escalones:
    #    aplicar el factor de cada franja tal cual dejaba la manga "en serrucho")
    bins = np.linspace(0, 1, 21); tc, CY, CZ, KY, KZ = [], [], [], [], []
    tw = (abs(wr.x) - abs(sh.x)) / L                                 # dónde empieza la mano
    for b0, b1 in zip(bins, bins[1:]):
        sel = idx[(ts >= b0) & (ts < b1 + (1e-9 if b1 == 1 else 0))]
        if len(sel) < 6: continue
        tm = (b0 + b1) / 2
        cy, cz = np.median(P[sel, 1]), np.median(P[sel, 2])
        # la manga del cuerpo base es ovalada (finita de frente, ancha de adelante a atrás): cada eje por separado
        rz_c = np.percentile(np.abs(P[sel, 2] - cz), 92); ry_c = np.percentile(np.abs(P[sel, 1] - cy), 92)
        r_img = np.interp(tm, AR[side]["t"], AR[side]["r"]) * SF * 1.15     # mangas infladas de campera
        kz = np.clip(r_img / max(rz_c, 1e-3), 0.8, 3.0); ky = np.clip(r_img * 0.95 / max(ry_c, 1e-3), 0.75, 2.2)
        if tm >= tw: kz = ky = 1.0
        elif tm < 0.06: kz = 1 + (kz - 1) * tm / 0.06; ky = 1 + (ky - 1) * tm / 0.06
        tc.append(tm); CY.append(cy); CZ.append(cz); KY.append(ky); KZ.append(kz)
    sm = lambda a: np.convolve(np.pad(np.array(a), 2, mode="edge"), np.ones(5) / 5, mode="valid")
    CY, CZ, KY, KZ = sm(CY), sm(CZ), sm(KY), sm(KZ)
    tc = np.array(tc)
    # la muñeca: el puño se achica de a poco hasta la mano (si no queda un escalón donde termina la manga)
    KY = np.where(tc > tw - 0.08, 1 + (KY - 1) * np.clip((tw - tc) / 0.08, 0, 1), KY)
    KZ = np.where(tc > tw - 0.08, 1 + (KZ - 1) * np.clip((tw - tc) / 0.08, 0, 1), KZ)
    cyv, czv = np.interp(ts, tc, CY), np.interp(ts, tc, CZ)
    P[idx, 1] = cyv + (P[idx, 1] - cyv) * np.interp(ts, tc, KY)
    P[idx, 2] = czv + (P[idx, 2] - czv) * np.interp(ts, tc, KZ)
    # manos más grandes (las de la hoja son grandotas): escala desde la muñeca
    hand = idx[np.abs(P[idx, 0]) > abs(wr.x) - 0.005]
    c = np.array([wr.x, wr.y, wr.z]); P[hand] = c + (P[hand] - c) * 1.3

# ---------- manos tipo mitón (como el GTA viejo): los 4 dedos juntos en una paleta, el pulgar aparte, y todo
# pesado a la mano (los dedos ya no se doblan por separado)
FINGERS = ("Index", "Middle", "Ring", "Pinky")
fing = np.array([any(any(f in gname[g.group] for f in FINGERS) and g.weight > 0.3 for g in v.groups) for v in me.vertices])
thumb = np.array([any("Thumb" in gname[g.group] and g.weight > 0.3 for g in v.groups) for v in me.vertices])
for side, sg in (("L", 1), ("R", -1)):
    m = fing & (np.sign(P[:, 0]) == sg)
    if m.sum() < 4: continue
    cy = np.median(P[m, 1]); cz = np.median(P[m, 2])
    P[m, 1] = cy + (P[m, 1] - cy) * 0.45                           # dedos pegados
    P[m, 2] = cz + (P[m, 2] - cz) * 0.8
HAND_GRP = {s: ob.vertex_groups.get(bn("Wrist." + s)) for s in ("L", "R")}
for vi in np.where(fing | thumb)[0]:
    v = me.vertices[vi]; side = "L" if P[vi, 0] > 0 else "R"
    for g in list(v.groups):
        n = gname[g.group]
        if any(f in n for f in FINGERS + ("Thumb",)): ob.vertex_groups[g.group].remove([int(vi)])
    if HAND_GRP[side]: HAND_GRP[side].add([int(vi)], 1.0, "ADD")

# ---------- pelo más inflado (rulos): la parte de arriba y de atrás de la cabeza, sin tocar la cara
HAIR_Z = ZK[-2]                                                   # desde la altura de los ojos
head = iscore & (P[:, 2] > HAIR_Z - 0.02)
if head.any():
    hc = np.array([np.median(P[head, 0]), np.median(P[head, 1]) + 0.01, HAIR_Z - 0.01])
    for i in np.where(head)[0]:
        d = P[i] - hc; up = np.clip((P[i, 2] - HAIR_Z + 0.02) / 0.05, 0, 1)
        face = np.clip((hc[1] - 0.035 - P[i, 1]) / 0.03, 0, 1) * np.clip((HAIR_Z + 0.05 - P[i, 2]) / 0.05, 0, 1)
        P[i] = hc + d * (1 + 0.30 * up * (1 - face)) + np.array([0, 0, 0.012 * up * (1 - face)])

for i, v in enumerate(me.vertices): v.co = imw @ Vector(P[i])

# ---------- suavizado que conserva el volumen: fuerte en piernas y mangas (pantalón liso, mangas sin serrucho),
# más fuerte en las manos (mitón), leve en el torso; la cara no se toca
import bmesh
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
def smooth(mask, fac, it):
    # suavizado simple (promedio con los vecinos): el laplaciano "con volumen" mandaba vértices de los dedos al
    # origen (púas). Achica un poco; se compensa inflando lo suavizado hacia afuera de su eje.
    vs = [bm.verts[i] for i in np.where(mask)[0]]
    for _ in range(it):
        bmesh.ops.smooth_vert(bm, verts=vs, factor=fac, use_axis_x=True, use_axis_y=True, use_axis_z=True)
not_face = ~(iscore & (P[:, 2] > ZK[5] - 0.03))
smooth(isleg & (P[:, 2] > 0.15), 0.5, 4)
smooth(isarm & ~fing & ~thumb, 0.5, 4)
smooth(fing | thumb, 0.5, 5)
smooth(iscore & not_face, 0.3, 2)
bm.to_mesh(me); bm.free(); me.update()
P = np.array([tuple(mw @ v.co) for v in me.vertices])

# ---------- textura proyectada
def uv_of(view, px, py):
    if view == "back": px = CXB - (px - CX); py = BB[0] + (py - FB[0]) * (BB[1] - BB[0]) / (FB[1] - FB[0])
    elif view in ("left", "right"): py = SB[0] + (py - FB[0]) * (SB[1] - SB[0]) / (FB[1] - FB[0])
    py = max(py, FB[0] + 18)                    # la coronilla tiene restos del fondo azul
    return (min(max(px, 1), IW - 1) / IW, 1 - min(max(py, 1), IH - 1) / IH)

def sheet_core(p, view):
    py = yimg(p[2])
    # en los perfiles de la hoja las zapatillas están dibujadas mirando hacia atrás: ahí se lee espejado
    flip = -1 if p[2] < ZK[1] + 0.02 else 1
    if view in ("front", "back"): px = CX + p[0] / SF
    elif view == "left": px = AXL + flip * p[1] / SF
    else: px = AXR - flip * p[1] / SF
    return px, py

ARM_LEN = {s: float(np.abs(P[isarm & (np.sign(P[:, 0]) == sg), 0]).max() - abs(B[bn("UpperArm." + s)].x)) for s, sg in (("L", 1), ("R", -1))}
def sheet_arm(p, side):
    sh = B[bn("UpperArm." + side)]; A = AR[side]
    t = np.clip((abs(p[0]) - abs(sh.x)) / ARM_LEN[side], 0, 1)
    c = np.array([np.interp(t, A["t"], A["c"][:, 0]), np.interp(t, A["t"], A["c"][:, 1])]); r = np.interp(t, A["t"], A["r"])
    up = (p[2] - sh.z) / max(r * SF * 1.15, 0.03)               # -1..1 a lo ancho de la manga
    q = c + A["pp"] * np.clip(up, -1, 1) * r * (1 if side == "R" else -1) * -1
    return q[0], q[1]

def pick(n, z, region_):
    nx, ny, nz = n
    if region_ == "arm": return "back" if ny > 0.35 else "front"
    h = math.hypot(nx, ny)
    if abs(nz) > h * 1.2: return "back" if nz > 0 else "front"
    if z > CHIN:
        if ny < 0 and abs(nx) < 2.2 * -ny: return "front"
        if ny > 0 and abs(nx) < 1.0 * ny: return "back"
        return "left" if nx > 0 else "right"
    if abs(ny) >= abs(nx) * 0.8: return "front" if ny < 0 else "back"
    v = "left" if nx > 0 else "right"
    if 350 < yimg(z) < 505: v = "front" if ny <= 0 else "back"   # en el perfil cuelga la mano a la altura de la cadera
    return v

uvl = me.uv_layers[0]
for poly in me.polygons:
    n = (mw.to_3x3() @ poly.normal).normalized()
    vs = [P[me.loops[li].vertex_index] for li in poly.loop_indices]
    zc = sum(v[2] for v in vs) / len(vs)
    rg = REG[me.loops[poly.loop_indices[0]].vertex_index]
    view = pick(n, zc, rg)
    for li in poly.loop_indices:
        p = P[me.loops[li].vertex_index]
        if rg == "arm":
            px, py = sheet_arm(p, "L" if p[0] > 0 else "R")
            if view == "back": px, py = px, py
        else:
            px, py = sheet_core(p, view)
        uvl.data[li].uv = uv_of(view, px, py)

mat = bpy.data.materials.get("personaje") or bpy.data.materials.new("personaje")
mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear()
o_ = nt.nodes.new("ShaderNodeOutputMaterial"); b_ = nt.nodes.new("ShaderNodeBsdfPrincipled"); t_ = nt.nodes.new("ShaderNodeTexImage")
t_.image = bpy.data.images.load(D + r"\textura.png", check_existing=True)
nt.links.new(t_.outputs["Color"], b_.inputs["Base Color"]); nt.links.new(b_.outputs["BSDF"], o_.inputs["Surface"])
b_.inputs["Roughness"].default_value = 1.0
if "Specular IOR Level" in b_.inputs: b_.inputs["Specular IOR Level"].default_value = 0.0
me.materials.clear(); me.materials.append(mat)
for p in me.polygons: p.material_index = 0
result = {"verts": len(me.vertices), "tris": sum(len(p.vertices) - 2 for p in me.polygons), "arm": int(isarm.sum()), "leg": int(isleg.sum()),
          "dims": [round(v, 2) for v in ob.dimensions]}
