# Personaje del jugador desde la hoja de referencia (tools/personaje/prep.py -> medidas.json + textura.png).
# Malla low-poly de anillos medidos en la imagen (frente = ancho, perfil = profundidad), brazos en pose T,
# textura proyectada por vista (frente/espalda/perfiles), y el esqueleto + animaciones de models/casual.glb.
# exec(open(r"F:\Tandil GTA\tools\blender\personaje.py", encoding="utf-8").read())
import bpy, bmesh, json, math, os
import numpy as np
from mathutils import Vector

D = r"F:\Tandil GTA\public\models\personaje"
M = json.load(open(D + r"\medidas.json"))
IW, IH = M["size"]
S = 0.00255                       # m por px
CX, CXB, AXL, AXR = M["cx"], M["cxb"], M["axis_l"], M["axis_r"]
FB, BB, SB = M["bounds"]["front"], M["bounds"]["back"], M["bounds"]["side_l"]
Z = lambda py: (FB[1] - py) * S
PY = lambda z: FB[1] - z / S
N = 10                            # vértices por anillo
EXP = 2.6                         # superelipse (más cuadrada que un círculo)

def ring(cx, cy, z, rx, ry, n=N):
    out = []
    for k in range(n):
        t = 2 * math.pi * k / n - math.pi / 2
        c, s = math.cos(t), math.sin(t)
        out.append((cx + rx * math.copysign(abs(c) ** (2 / EXP), c), cy + ry * math.copysign(abs(s) ** (2 / EXP), s), z))
    return out

def uv_view(view, x, y, z):
    """punto del modelo (en el espacio de la hoja: pose A) -> uv de la vista elegida"""
    py = max(PY(z), FB[0] + 10)                 # el borde de arriba de la cabeza tiene restos del fondo azul
    if view == "front": px = CX + x / S
    elif view == "back": px = CXB - x / S; py = BB[0] + (py - FB[0]) * (BB[1] - BB[0]) / (FB[1] - FB[0])
    elif view == "left": px = AXL + y / S; py = SB[0] + (py - FB[0]) * (SB[1] - SB[0]) / (FB[1] - FB[0])
    else: px = AXR - y / S; py = SB[0] + (py - FB[0]) * (SB[1] - SB[0]) / (FB[1] - FB[0])
    return (min(max(px, 1), IW - 1) / IW, 1 - min(max(py, 1), IH - 1) / IH)

def pick_view(nrm, z=0.0):
    nx, ny, nz = nrm
    h = math.hypot(nx, ny)
    # caras que miran arriba/abajo (tapa de la cabeza, hombros, capucha): la espalda trae pelo y capucha
    if abs(nz) > h: return "back" if nz > 0 else "front"
    if z > 1.53:
        # cabeza y cuello: el perfil sólo atrás (oreja, pelo); adelante y en diagonal, la vista de frente
        # (si no, la cara del perfil queda pegada al costado: "dos caras")
        if ny < 0 and abs(nx) < 2.2 * -ny: return "front"
        if ny > 0 and abs(nx) < 1.0 * ny: return "back"
        return "left" if nx > 0 else "right"
    if abs(ny) >= abs(nx): return "front" if ny < 0 else "back"
    return "left" if nx > 0 else "right"

FACES = []        # (verts world, verts hoja(pose A) para uv, vista forzada o None, parte)
def tube(rings_world, rings_sheet, part, cap0=True, cap1=True, view_fn=None):
    n = len(rings_world[0])
    for i in range(len(rings_world) - 1):
        for k in range(n):
            q = [rings_world[i][k], rings_world[i][(k + 1) % n], rings_world[i + 1][(k + 1) % n], rings_world[i + 1][k]]
            qs = [rings_sheet[i][k], rings_sheet[i][(k + 1) % n], rings_sheet[i + 1][(k + 1) % n], rings_sheet[i + 1][k]]
            FACES.append((q, qs, view_fn(k) if view_fn else None, part))
    for cap, idx in ((cap0, 0), (cap1, -1)):
        if cap:
            r = rings_world[idx]; rs = rings_sheet[idx]
            FACES.append((r[::-1] if idx == 0 else r, rs[::-1] if idx == 0 else rs, None, part))

# ---------- cabeza + torso: anillos por fila
rows = M["rows"]
tr = [r for r in rows if r["part"] == "torso"]
sel = [r for r in tr if r["y"] < 140 or (r["y"] - tr[0]["y"]) % 12 == 0]
TR = []
for r in sel:
    a, b = r["x"]; z = Z(r["y"])
    if r["side"]:
        f, bk = r["side"]
        if bk - f > 125 and r["y"] > 150: bk = f + 125            # el brazo de perfil agranda el torso
        if 128 < r["y"] < 190:                                     # cuello y capucha: sin "bufanda" bajo el mentón
            f = max(f, AXL - 0.075 / S); bk = min(bk, AXL + 0.17 / S)
        y0, y1 = (f - AXL) * S, (bk - AXL) * S
    else: y0, y1 = -0.08, 0.08
    TR.append(ring(((a + b) / 2 - CX) * S, (y0 + y1) / 2, z, (b - a) / 2 * S, (y1 - y0) / 2))
top = TR[0][0][2] + 0.012
TR.insert(0, ring(TR[0][0][0] * 0 + sum(p[0] for p in TR[0]) / N, sum(p[1] for p in TR[0]) / N, top, 0.02, 0.02))
tube(TR, TR, "torso")

# ---------- piernas
lg = [r for r in rows if r["part"] == "legs"]
lgs = [r for r in lg if (r["y"] - lg[0]["y"]) % 12 == 0] + [lg[-1]]
for side, key in ((-1, "l"), (1, "r")):     # 'l' = corrida izquierda de la imagen = pierna derecha (-X)
    L = []
    for r in [dict(lgs[0], y=lgs[0]["y"] - 30)] + lgs:
        a, b = r[key]; z = max(Z(r["y"]), 0.0)
        f, bk = r["side"] if r["side"] else (AXL - 40, AXL + 40)
        # en el perfil se superponen los dos pies: la zapatilla tiene largo fijo y la pantorrilla ancho máximo
        if r["y"] > 662: f = AXL - 0.25 / S; bk = AXL + 0.02 / S   # pie real: punta 19 cm adelante del tobillo, talón 8 cm atrás
        elif r["y"] > 560: bk = min(bk, f + 0.16 / S)
        elif bk - f > 80: bk = f + 80
        y0, y1 = (f - AXL) * S, (bk - AXL) * S
        k_in = 0.85 if r["y"] < lgs[0]["y"] else 1.0      # el arranque de la pierna queda adentro de la campera
        L.append(ring(((a + b) / 2 - CX) * S, (y0 + y1) / 2, z, (b - a) / 2 * S * k_in, (y1 - y0) / 2 * k_in, 8))
    L[-1] = [(x, y, 0.0) for x, y, _ in L[-1]]
    tube(L, L, "leg_" + ("R" if side < 0 else "L"))

# ---------- brazos: tubo en el espacio de la hoja (pose A) y el mismo tubo puesto horizontal (pose T)
SH = {"R": Vector((-0.165, -0.05, 1.415)), "L": Vector((0.165, -0.05, 1.415))}
ARM_K = 0.92                                   # el brazo de la hoja es un poco más largo que el esqueleto
arm_axis_len = {}
for side, A in M["arms"].items():
    S0, T0 = np.array(A["S"]), np.array(A["T"]); ax = (T0 - S0) / np.linalg.norm(T0 - S0); pp = np.array([-ax[1], ax[0]])
    smp = A["samples"]; ref = next(s for s in smp if s["t"] > 0.28)
    rings_w, rings_s = [], []
    for s in smp:
        if s["t"] < 0.14: continue
        w0, w1 = (s["w"] if s["t"] > 0.28 else ref["w"])
        rad = max(6, (w0 + w1) / 2); off = (w0 - w1) / 2
        c = np.array(s["c"]) + pp * off
        dep = rad * (0.95 if s["t"] < 0.78 else 0.6)
        lp = float(np.dot(c - S0, ax)) * S * ARM_K
        rw, rs = [], []
        for k in range(8):
            t = 2 * math.pi * k / 8
            u, v = math.cos(t), math.sin(t)          # u: perpendicular en la imagen, v: profundidad
            pimg = c + pp * u * rad
            rs.append(((pimg[0] - CX) * S, v * dep * S + (-0.05), Z(pimg[1])))
            dirx = 1 if side == "L" else -1
            # pose T: eje del brazo = ±X; la perpendicular de la imagen (pp) apunta hacia arriba/afuera -> +Z
            up = u * rad * S * (1 if side == "R" else 1)
            rw.append((SH[side].x + dirx * lp, SH[side].y + v * dep * S, SH[side].z + (up if side == "R" else -up) * -1))
        rings_w.append(rw); rings_s.append(rs)
    arm_axis_len[side] = True
    # vista de cada cara del brazo: según la profundidad local (adelante/atrás) o la de frente
    def vf(k):
        v = math.sin(2 * math.pi * (k + 0.5) / 8)
        return "back" if v > 0.5 else "front"
    tube(rings_w, rings_s, "arm_" + side, cap0=False, view_fn=vf)

# ---------- malla
for nm in ("personaje",):
    o = bpy.data.objects.get(nm)
    if o: bpy.data.objects.remove(o, do_unlink=True)
bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap"); PL = bm.faces.layers.int.new("part")
part_of = []
for q, qs, view, part in FACES:
    try: f = bm.faces.new([bm.verts.new(p) for p in q])
    except ValueError: continue
    a, b, c = (Vector(p) for p in qs[:3]); nrm = (b - a).cross(c - a)
    if nrm.length < 1e-12 and len(qs) > 3: nrm = (c - a).cross(Vector(qs[3]) - a)
    nrm = -nrm                                  # los anillos se arman con las normales hacia adentro
    zc = sum(p[2] for p in qs) / len(qs)
    v = view or pick_view(nrm.normalized() if nrm.length > 0 else nrm, zc)
    # en los perfiles cuelga la mano a la altura de la cadera: ahí los costados toman el borde del frente
    if v in ("left", "right") and 0.58 < zc < 1.0: v = "front" if nrm[1] <= 0 else "back"
    for lp, ps in zip(f.loops, qs): lp[uvl].uv = uv_view(v, *ps)
    part_of.append(part); f.material_index = 0
    f[PL] =["torso", "leg_R", "leg_L", "arm_R", "arm_L"].index(part)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0003)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bmesh.ops.triangulate(bm, faces=list(bm.faces))
me = bpy.data.meshes.new("personaje"); bm.to_mesh(me); bm.free()
ob = bpy.data.objects.new("personaje", me); bpy.context.scene.collection.objects.link(ob)
for p in me.polygons: p.use_smooth = True

# material
mat = bpy.data.materials.get("personaje") or bpy.data.materials.new("personaje")
mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear()
o_ = nt.nodes.new("ShaderNodeOutputMaterial"); b_ = nt.nodes.new("ShaderNodeBsdfPrincipled"); t_ = nt.nodes.new("ShaderNodeTexImage")
t_.image = bpy.data.images.load(D + r"\textura.png", check_existing=True)
nt.links.new(t_.outputs["Color"], b_.inputs["Base Color"]); nt.links.new(b_.outputs["BSDF"], o_.inputs["Surface"])
b_.inputs["Roughness"].default_value = 1.0
if "Specular IOR Level" in b_.inputs: b_.inputs["Specular IOR Level"].default_value = 0.0
me.materials.append(mat)
result = {"tris": len(me.polygons), "verts": len(me.vertices), "dims": [round(v, 2) for v in ob.dimensions]}
