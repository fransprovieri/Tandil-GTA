# Retoque de la textura del personaje de Meshy (después de personaje_meshy.py, antes de exportar):
#  - barba más suave: menos intensa y con bordes difusos (se separa "cuánto oscurece la barba" y se difumina)
#  - zonas claras de las sienes / patillas (manchas color piel dentro del pelo) pintadas color pelo
# Las zonas se definen en 3D (posición de cada píxel de la textura), así no hay cortes en las costuras.
# Parte siempre de pj_meshy_orig.png (la textura tal cual vino), así se puede correr varias veces.
# exec(open(r"F:\Tandil GTA\tools\blender\personaje_meshy_cara.py", encoding="utf-8").read())
import bpy, os, numpy as np

D = r"F:\Tandil GTA\public\models\personaje"
G = globals()
BARBA_K = G.get("BARBA_K", 0.88)     # cuánto queda de la barba (1 = igual)
BARBA_R = G.get("BARBA_R", 5)           # radio del difuminado del borde (px de 1024)
DEBUG = G.get("CARA_DEBUG", False)      # pinta las zonas de magenta/cian para revisarlas

ob = bpy.data.objects["personaje"]; me = ob.data; mw = ob.matrix_world
img = next(n.image for n in ob.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE")
orig = os.path.join(D, "pj_meshy_orig.png")
if not os.path.exists(orig):
    import shutil; shutil.copy(os.path.join(D, "pj_meshy.png"), orig)
src = bpy.data.images.load(orig, check_existing=False)
S = src.size[0]
T = np.array(src.pixels[:], np.float32).reshape(S, S, 4); bpy.data.images.remove(src)

# posición 3D de cada píxel (sólo triángulos de la cabeza y el cuello)
P = np.array([tuple(mw @ v.co) for v in me.vertices])
POS = np.zeros((S, S, 3), np.float32); COV = np.zeros((S, S), bool); PID = np.full((S, S), -1, np.int32)
uvl = me.uv_layers.active
for poly in me.polygons:
    vids = list(poly.vertices)
    if P[vids, 2].min() < 1.40: continue
    uv = [tuple(uvl.data[li].uv) for li in poly.loop_indices]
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
        ins = (l0 >= -0.1) & (l1 >= -0.1) & (l2 >= -0.1)
        pv = [P[vids[j]] for j in tri]
        p3 = l0[..., None] * pv[0] + l1[..., None] * pv[1] + l2[..., None] * pv[2]
        POS[ya:yb, xa:xb][ins] = p3[ins]; COV[ya:yb, xa:xb][ins] = True; PID[ya:yb, xa:xb][ins] = poly.index

def ss(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)
def box(a, r):
    for ax in (0, 1):
        c = np.cumsum(np.pad(a, [(r + 1, r) if k == ax else (0, 0) for k in range(a.ndim)], mode="edge"), axis=ax)
        hi = [slice(None)] * a.ndim; lo = [slice(None)] * a.ndim
        hi[ax] = slice(2 * r + 1, None); lo[ax] = slice(0, -2 * r - 1)
        a = (c[tuple(hi)] - c[tuple(lo)]) / (2 * r + 1)
    return a
def nblur(a, w, r):                       # difuminado que sólo mezcla píxeles válidos (no cruza costuras)
    wa = box(w, r); wa2 = wa if a.ndim == 2 else wa[..., None]
    ww = w if a.ndim == 2 else w[..., None]
    return box(a * ww, r) / np.maximum(wa2, 1e-4)

x, y, z = POS[..., 0], POS[..., 1], POS[..., 2]
ax_ = np.abs(x)
C = T[..., :3].copy()
L = C @ np.array([0.299, 0.587, 0.114], np.float32)
front = y < -0.02                                          # la cara mira a -Y

# ---------- barba ----------
# zona: mentón, bigote, mejillas y mandíbula (desde abajo de la nariz hasta el cuello)
# (medido al centro: fosas nasales z 1.548, bigote 1.536-1.544, boca 1.528, labios 1.512-1.524)
top = 1.545 + 0.012 * ss(0.05, 0.09, ax_)
boca = ss(1.509, 1.513, z) * (1 - ss(1.529, 1.533, z)) * (1 - ss(0.028, 0.036, ax_))   # labios: no se tocan
R = COV * front * ss(1.425, 1.445, z) * (1 - ss(top - 0.003, top + 0.002, z)) * (1 - ss(0.115, 0.13, ax_)) * (1 - boca)
skin_m = COV & front & (z > 1.56) & (z < 1.6) & (ax_ > 0.02) & (ax_ < 0.06)
skin = np.median(C[skin_m], 0); Ls = float(skin @ [0.299, 0.587, 0.114])
beard_m = (R > 0.5) & (L < Ls * 0.62)
bcol = np.median(C[beard_m], 0) if beard_m.sum() > 50 else skin * 0.45
Lb = float(bcol @ [0.299, 0.587, 0.114])
L0b = Ls * 0.88                                               # sombras suaves de la piel no cuentan como barba
a = np.clip((L0b - L) / max(L0b - Lb, 1e-3), 0, 1) * R         # cuánto "barba" hay en cada píxel
a2 = nblur(a, (R > 0.02).astype(np.float32), BARBA_R)          # bordes difusos
a_new = a2 * BARBA_K
# se saca la barba que había y se pone la nueva (lo demás de la textura queda: luces, sombras, labios)
d = (a - a_new)[..., None] * R[..., None]
C = C + d * (skin * 0.88 - bcol)[None, None, :]

# ---------- pelo en sienes y patillas ----------
hair_m = COV & (z > 1.70) & (L < 0.15)
hcol = np.median(C[hair_m], 0) if hair_m.sum() > 50 else np.array([0.03, 0.025, 0.02], np.float32)
# (medido: la patilla de Meshy va de y -0.035 a la oreja (y ~0); delante queda piel con rayitas, y en la
#  esquina de la sien hay un hueco color piel dentro del rulo)
# sien: esquina de la frente arriba del final de la ceja
sien = ss(0.06, 0.07, ax_) * ss(1.588, 1.597, z) * (1 - ss(1.65, 1.66, z)) * ss(-0.08, -0.07, y) * (1 - ss(-0.03, -0.02, y))
# patilla: se ensancha hacia adelante hasta y -0.05 arriba (-0.043 abajo) y baja hasta la barba
yf = -0.036 - 0.012 * ss(1.565, 1.61, z)                  # angosta abajo, más ancha arriba
pat = ss(0.062, 0.072, ax_) * ss(1.56, 1.572, z) * (1 - ss(1.612, 1.62, z)) * ss(yf - 0.004, yf + 0.004, y) * (1 - ss(-0.018, -0.008, y))
# rulo de la sien: un mechón que sobresale delante de la frente y vino pintado color piel. Se buscan con rayos
# (de frente y en 3/4) las caras que se ven en la sien y que tienen OTRA superficie a menos de 2.5 cm detrás:
# eso es geometría que sobresale (el rulo), no la frente (detrás de la frente está el interior de la cabeza)
import math
from mathutils import Vector
from mathutils.bvhtree import BVHTree
bvh = BVHTree.FromPolygons([Vector(p) for p in P], [tuple(p.vertices) for p in me.polygons])
curl = set()
for side in (-1, 1):
    for ang in (0, 20, 40, 60):
        a_ = math.radians(ang); d = Vector((-side * math.sin(a_), math.cos(a_), 0))
        for xx in np.arange(0.04, 0.095, 0.002):
            for zz in np.arange(1.585, 1.665, 0.002):
                hit = bvh.ray_cast(Vector((side * xx, 0, zz)) - d * 0.3, d, 1.0)
                if hit[0] is None or hit[0].z < 1.585: continue
                if bvh.ray_cast(hit[0] + d * 0.0015, d, 0.025)[0] is not None: curl.add(hit[2])
rulo = (np.isin(PID, list(curl)) & COV & (z > 1.585) & (ax_ > 0.04) & (y < -0.025)).astype(np.float32)  # y: la oreja no
# también el margen de las islas de UV (píxeles fuera de toda cara): si no, al filtrar la textura se cuelan
# rayitas color piel en los bordes del rulo
rulo = np.maximum(rulo, ((box(rulo, 4) > 0.01) & (PID < 0)).astype(np.float32))
H = np.maximum(np.maximum(sien, pat), rulo) * COV
H = nblur(H, COV.astype(np.float32), 2) * COV
light = ss(0.12, 0.3, C @ np.array([0.299, 0.587, 0.114], np.float32))   # sólo lo que está claro
k = np.maximum(H * np.maximum(light, 0.6), rulo)[..., None]   # el rulo, entero
C = C * (1 - k) + hcol[None, None, :] * k

if DEBUG:
    C = C * 0.6 + np.stack([R * 0.4 + H * 0.4, H * 0.4 + rulo * 0.4, R * 0.4 + rulo * 0.4], -1)

T[..., :3] = np.clip(C, 0, 1)
img.pixels.foreach_set(T.ravel())
img.filepath_raw = os.path.join(D, "pj_meshy.png"); img.file_format = "PNG"; img.save()
if img.packed_file: img.unpack(method="REMOVE")
img.filepath = os.path.join(D, "pj_meshy.png"); img.source = "FILE"; img.reload()
result = {"piel": skin.round(3).tolist(), "barba": bcol.round(3).tolist(), "pelo": hcol.round(3).tolist(),
          "px_barba": int((a > 0.3).sum()), "px_pelo": int((H > 0.3).sum()), "debug": DEBUG}
