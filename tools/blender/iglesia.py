# Parroquia Santísimo Sacramento (Belgrano y Fuerte Independencia) -> modelo low-poly estilo GTA SA.
# exec(open(r"F:\Tandil GTA\tools\blender\iglesia.py", encoding="utf-8").read())
#
# Ejes (iguales a iglesia_bloques.py): X = 14.7 - u (u = metros a lo largo del frente desde la esquina
# con Fuerte Independencia), Y = v (metros hacia el fondo), Z arriba. El frente mira a -Y (en el
# juego, +Z) y el origen es el centro de la línea de fachada de OSM.
#
# Fachada y torres: textura = concepto (concepto.png, 1024x1024). Se usa la mitad DERECHA de la
# imagen (la más de frente) y se espeja. Las torres del concepto son petisas: arriba de la cornisa
# la imagen se estira K veces en altura.
# Resto (nave, laterales, crucero, casa parroquial, anexos): atlas pintado por código (atlas.png).
import bpy, bmesh, math
import numpy as np
from mathutils import Vector

DIR = r"F:\Tandil GTA\public\models\blender\iglesia"
CONCEPT, ATLAS, OUT = DIR + r"\concepto.png", DIR + r"\atlas.png", DIR + r"\model.glb"

# ---------------------------------------------------------------- concepto: medidas en px
IW = 1024
S, G, Y0, K, AX = 30.3, 978, 575, 1.3, 455    # px/m, vereda, cornisa, estirado de torres, eje
Z0 = (G - Y0) / S
Z = lambda py: (G - py) / S if py >= Y0 else Z0 + (Y0 - py) / S * K
PY = lambda z: G - z * S if z <= Z0 else Y0 - (z - Z0) * S / K
XR = lambda px: (px - AX) / S
EDGE = 905                       # borde derecho del frente (px)
HALF = XR(EDGE)                  # medio ancho de la fachada (m)
TOP = 558                        # px: terraza del cuerpo de la fachada
DEPTH = 10.0                     # fondo del cuerpo de la fachada
EPS = 0.03

def cuv(px, py): return (min(max(px, 0.5), IW - 0.5) / IW, 1 - min(max(py, 0.5), IW - 0.5) / IW)

# ---------------------------------------------------------------- atlas pintado
A, PXM = 1024, 32
img = np.ones((A, A, 3), np.float32) * 0.5
rng = np.random.default_rng(11)
TILES = {}

def noise(h, w, cell):
    gh, gw = h // cell + 2, w // cell + 2
    g = rng.random((gh, gw)).astype(np.float32)
    y, x = np.arange(h) / cell, np.arange(w) / cell
    y0, x0 = np.floor(y).astype(int), np.floor(x).astype(int)
    fy, fx = (y - y0)[:, None], (x - x0)[None, :]
    a, b, c, d = g[y0][:, x0], g[y0][:, x0 + 1], g[y0 + 1][:, x0], g[y0 + 1][:, x0 + 1]
    return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy

def tile(name, x0, y0, wm, hm):
    w, h = int(round(wm * PXM)), int(round(hm * PXM))
    TILES[name] = (x0, y0, w, h)
    return img[y0:y0 + h, x0:x0 + w]

def grid(T):
    h, w = T.shape[:2]; yy, xx = np.mgrid[0:h, 0:w]
    return (xx + 0.5) / PXM, (yy + 0.5) / PXM

def rect(T, x0, y0, x1, y1, c, mul=False):
    X, Y = grid(T); m = (X >= x0) & (X < x1) & (Y >= y0) & (Y < y1)
    if mul: T[m] *= np.array(c, np.float32)
    else: T[m] = np.array(c, np.float32)
    return m

def stucco(T, base, var=0.07, grime=0.22):
    h, w = T.shape[:2]
    n = 0.6 * noise(h, w, 7) + 0.4 * noise(h, w, 2)
    T[:] = np.array(base, np.float32) * (1 - var + 2 * var * n)[..., None]
    X, Y = grid(T); top = h / PXM
    col = 0.5 + 0.5 * noise(1, w, 2)[0]
    streak = np.clip(1 - (top - Y) / 2.8, 0, 1) * col[None, :] * (0.5 + 0.5 * noise(h, w, 5))
    dirt = np.clip(1 - Y / 1.1, 0, 1) * 0.6
    T *= (1 - grime * np.clip(streak + dirt, 0, 1))[..., None]

def cornice(T, y0, y1, k=1.08):
    rect(T, 0, y0, 99, y1, (k, k, k), True)
    rect(T, 0, y0 - 0.09, 99, y0, (0.62, 0.62, 0.62), True)       # sombra abajo
    rect(T, 0, y1 - 0.05, 99, y1, (0.85, 0.85, 0.85), True)

def pilasters(T, wm, pw=0.38):
    for x0, x1 in ((0, pw), (wm - pw, wm)): rect(T, x0, 0, x1, 99, (1.06, 1.06, 1.06), True)
    rect(T, pw, 0, pw + 0.05, 99, (0.75, 0.75, 0.75), True)
    rect(T, wm - pw - 0.05, 0, wm - pw, 99, (0.82, 0.82, 0.82), True)

def arch_mask(X, Y, cx, y0, w, ys):
    r = w / 2
    return (np.abs(X - cx) <= r) & (Y >= y0) & ((Y <= ys) | ((X - cx) ** 2 + (Y - ys) ** 2 <= r * r))

def arch_window(T, cx, y0, w, ys, frame=(0.96, 0.94, 0.89), glass=(0.17, 0.19, 0.23), fw=0.13, step=0.42):
    X, Y = grid(T)
    outer = arch_mask(X, Y, cx, y0 - fw, w + 2 * fw, ys)
    T[outer] = np.array(frame, np.float32) * 0.97
    inner = arch_mask(X, Y, cx, y0, w, ys)
    T[inner] = np.array(glass, np.float32)
    mull = inner & ((np.abs(X - cx) < 0.04) | (((Y - y0) % step) < 0.05))
    T[mull] = np.array(frame, np.float32) * 0.75
    sill = (np.abs(X - cx) <= w / 2 + fw + 0.08) & (Y >= y0 - fw - 0.12) & (Y < y0 - fw)
    T[sill] = np.array(frame, np.float32) * 0.85
    # sombra del vano arriba y a la izquierda (luz de SA desde arriba a la derecha)
    sh = inner & (((Y > ys) & ((X - cx) ** 2 + (Y - ys) ** 2 > (w / 2 - 0.12) ** 2)) | (X < cx - w / 2 + 0.1))
    T[sh] *= 0.55

def bar_window(T, cx, y0, w, h, frame=(0.95, 0.95, 0.93)):
    rect(T, cx - w / 2 - 0.14, y0 - 0.14, cx + w / 2 + 0.14, y0 + h + 0.14, frame)
    rect(T, cx - w / 2 - 0.24, y0 + h + 0.14, cx + w / 2 + 0.24, y0 + h + 0.34, (frame[0] * 0.97,) * 3)   # dintel
    rect(T, cx - w / 2 - 0.2, y0 + h + 0.12, cx + w / 2 + 0.2, y0 + h + 0.16, (0.6, 0.6, 0.6), True)
    m = rect(T, cx - w / 2, y0, cx + w / 2, y0 + h, (0.22, 0.26, 0.3))
    X, Y = grid(T)
    T[m & (np.abs(X - cx) < 0.04)] = (0.75, 0.72, 0.66)
    T[m & ((Y - y0) > h * 0.62) & ((Y - y0) < h * 0.66)] = (0.75, 0.72, 0.66)
    bars = m & ((((X - cx + 5) % 0.13) < 0.035) | (np.abs(Y - y0 - h * 0.15) < 0.03) | (np.abs(Y - y0 - h * 0.85) < 0.03))
    T[bars] = (0.07, 0.07, 0.07)
    T[m & (X < cx - w / 2 + 0.08)] *= 0.6

BEIGE, WHITE = (0.81, 0.76, 0.65), (0.88, 0.87, 0.83)   # beige = piedra del concepto

# crucero: paño alto con pilastras y ventanal de arco con reja de hierro (Street View)
T = tile("crucero", 0, 0, 4.75, 10); stucco(T, BEIGE); pilasters(T, 4.75)
rect(T, 0, 0, 9, 0.9, (0.8, 0.8, 0.8), True); rect(T, 0, 0.9, 9, 0.98, (0.65, 0.65, 0.65), True)
arch_window(T, 2.375, 2.9, 1.9, 7.0, step=0.3)
cornice(T, 8.3, 8.6); cornice(T, 9.4, 10.0, 1.1)

# lateral (muro de la nave lateral sobre el jardín): pilastras y ventana de arco
T = tile("lateral", 160, 0, 4, 8); stucco(T, BEIGE); pilasters(T, 4)
rect(T, 0, 0, 9, 0.8, (0.8, 0.8, 0.8), True)
arch_window(T, 2.0, 2.6, 1.3, 5.5)
cornice(T, 6.9, 7.2); cornice(T, 7.5, 8.0, 1.1)

# casa parroquial: blanca, ventana rectangular con rejas, cornisa
T = tile("parwin", 296, 0, 4, 6.5); stucco(T, WHITE, grime=0.18)
rect(T, 0, 0, 9, 0.6, (0.78, 0.78, 0.78), True)
bar_window(T, 2.0, 0.95, 1.35, 2.5)
cornice(T, 5.1, 5.35); cornice(T, 5.8, 6.5, 1.04)
T = tile("pardoor", 432, 0, 4, 6.5); stucco(T, WHITE, grime=0.18)
rect(T, 0, 0, 9, 0.6, (0.78, 0.78, 0.78), True)
rect(T, 1.15, 0, 2.85, 3.55, (0.97, 0.96, 0.93)); rect(T, 1.15, 0, 1.3, 3.55, (0.8, 0.8, 0.8), True)
m = rect(T, 1.35, 0, 2.65, 3.25, (0.42, 0.3, 0.2))
for py0 in (0.3, 1.5): rect(T, 1.5, py0, 1.95, py0 + 0.95, (0.8, 0.8, 0.8), True); rect(T, 2.05, py0, 2.5, py0 + 0.95, (0.8, 0.8, 0.8), True)
rect(T, 1.35, 2.6, 2.65, 3.25, (0.25, 0.27, 0.3)); rect(T, 1.98, 0, 2.02, 2.55, (0.25, 0.18, 0.12))
cornice(T, 5.1, 5.35); cornice(T, 5.8, 6.5, 1.04)

# claraboya de la nave (muro alto sobre los laterales)
T = tile("clere", 568, 0, 4, 4); stucco(T, BEIGE); pilasters(T, 4, 0.3)
arch_window(T, 2.0, 0.8, 0.9, 2.4); cornice(T, 3.3, 3.55); cornice(T, 3.7, 4.0, 1.1)

# balaustrada
T = tile("balus", 704, 0, 4, 0.9); T[:] = np.array(WHITE, np.float32)
X, Y = grid(T)
gaps = (Y > 0.16) & (Y < 0.74) & ((X % 0.26) > 0.14)
T[gaps] = (0.38, 0.39, 0.41)
T[(Y > 0.16) & (Y < 0.74) & ((X % 0.26) <= 0.14) & ((X % 0.26) > 0.1)] *= 0.8
T[(Y >= 0.74) & (Y < 0.78)] *= 0.75

T = tile("plain", 840, 0, 4, 4); stucco(T, BEIGE, grime=0.25)
T = tile("metal", 0, 336, 4, 4); stucco(T, (0.74, 0.76, 0.78), var=0.05, grime=0.1)
X, Y = grid(T); T[(X % 0.25) < 0.035] *= 0.72; T[((X + 0.04) % 0.25) < 0.02] *= 1.12
T = tile("green", 136, 336, 4, 4); stucco(T, (0.43, 0.56, 0.38), var=0.1, grime=0.1)
T = tile("grey", 272, 336, 4, 4); stucco(T, (0.57, 0.56, 0.53), var=0.12, grime=0.15)
T = tile("tiles", 544, 336, 4, 4); stucco(T, (0.62, 0.36, 0.28), var=0.1, grime=0.1)
X, Y = grid(T); T[(X % 0.5) < 0.03] *= 0.8; T[(Y % 0.5) < 0.03] *= 0.8
T = tile("roof_lat", 408, 336, 4, 4); stucco(T, (0.62, 0.58, 0.52), var=0.1, grime=0.12)

def auv(name, s, t):
    x0, y0, w, h = TILES[name]
    return ((x0 + 0.5 + s * (w - 1)) / A, (y0 + 0.5 + t * (h - 1)) / A)

# ---------------------------------------------------------------- geometría
FACES = []          # (pts, uvs, material)  material 0 = concepto, 1 = atlas

def normal_of(pts):
    a, b, c = Vector(pts[0]), Vector(pts[1]), Vector(pts[2])
    n = (b - a).cross(c - a)
    if n.length < 1e-9 and len(pts) > 3: n = (c - a).cross(Vector(pts[3]) - a)
    return n.normalized()

HALFF = []          # mitad derecha de la fachada: (pts, función de UV, material); se espeja al final

def uvs_for(pts, uvf):
    if hasattr(uvf, "corners"): return uvf.corners[:4] if len(pts) == 4 else uvf.tri
    n = normal_of(pts)
    return [uvf(Vector(p), n) for p in pts]

def face(pts, want, uvf, mat, store=FACES):
    pts = [tuple(p) for p in pts]
    if normal_of(pts).dot(Vector(want)) < 0: pts = pts[::-1]
    if store is HALFF: store.append((pts, uvf, mat)); return   # la UV se calcula con la posición real (también en la copia espejada)
    store.append((pts, uvs_for(pts, uvf), mat))

# ---------------------------------------------------------------- textura de la fachada (fachada.png)
# No se proyecta la foto entera (tiene perspectiva: las cornisas salen torcidas). Se arma un lienzo
# a 40 px/m: piedra y bandas (zócalo, cornisas, friso) RECTAS repetidas, y encima se pegan sólo las
# piezas del concepto (ventanas, portales, calle central, torres). El centro no se espeja.
def load_np(path):
    im = bpy.data.images.load(path, check_existing=True)
    w, h = im.size
    return np.array(im.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, :3].copy()
SRC = load_np(CONCEPT)

def sample(px, py):
    px = np.clip(px, 0, IW - 1.001); py = np.clip(py, 0, IW - 1.001)
    x0, y0 = np.floor(px).astype(int), np.floor(py).astype(int)
    fx, fy = (px - x0)[..., None], (py - y0)[..., None]
    return (SRC[y0, x0] * (1 - fx) * (1 - fy) + SRC[y0, x0 + 1] * fx * (1 - fy)
            + SRC[y0 + 1, x0] * (1 - fx) * fy + SRC[y0 + 1, x0 + 1] * fx * fy)

CA, P = 2048, 40
CAN = np.zeros((CA, CA, 3), np.float32)
REG = {}

def region(name, cx0, cy0, l0, l1, z0, z1):
    REG[name] = (cx0, cy0, l0, l1, z0, z1)

def reg_uv(name, lat, z):
    cx0, cy0, l0, l1, z0, z1 = REG[name]
    lat = min(max(lat, l0 + 0.6 / P), l1 - 0.6 / P); z = min(max(z, z0 + 0.6 / P), z1 - 0.6 / P)
    return ((cx0 + (lat - l0) * P) / CA, 1 - (cy0 + (z1 - z) * P) / CA)

def paint(name, lat0, lat1, z0, z1, src):
    """src(lat, z) -> (px, py) en el concepto (arrays)"""
    cx0, cy0, l0, l1, rz0, rz1 = REG[name]
    c0, c1 = int(round(cx0 + (lat0 - l0) * P)), int(round(cx0 + (lat1 - l0) * P))
    r0, r1 = int(round(cy0 + (rz1 - z1) * P)), int(round(cy0 + (rz1 - z0) * P))
    if c1 <= c0 or r1 <= r0: return
    cc, rr = np.meshgrid(np.arange(c0, c1) + 0.5, np.arange(r0, r1) + 0.5)
    lat = l0 + (cc - cx0) / P; z = rz1 - (rr - cy0) / P
    px, py = src(lat, z)
    CAN[r0:r1, c0:c1] = sample(np.broadcast_to(px, lat.shape), np.broadcast_to(py, lat.shape))

def proj(fx):                     # proyección de frente (con el estirado de las torres)
    def s(lat, z):
        zz = np.where(z <= Z0, G - z * S, Y0 - (z - Z0) * S / K)
        return fx(lat, z), zz
    return s

def band(sx0, sy0, sx1, sy1, lat0, z0, z1):
    """repite horizontalmente un recorte; en vertical lo estira justo a la banda [z0, z1]"""
    tw = (sx1 - sx0) / S
    def s(lat, z):
        return sx0 + ((lat - lat0) % tw) * S, sy0 + (z1 - z) / (z1 - z0) * (sy1 - sy0)
    return s

def tile2(sx0, sy0, sx1, sy1):    # repite en las dos direcciones (piedra de fondo)
    tw, th = (sx1 - sx0) / S, (sy1 - sy0) / S
    return lambda lat, z: (sx0 + (lat % tw) * S, sy0 + ((-z) % th) * S)

ZT = Z(TOP)
STONE_SRC = (724, 802, 770, 888)
mir = lambda c: (lambda lat, z: c + np.abs(lat) * S)        # mitad derecha espejada
fwd = lambda c: (lambda lat, z: c + lat * S)                # sin espejo

# --- frente de la fachada
region("front", 0, 0, -HALF, HALF, 0, Z(498))
paint("front", -HALF, HALF, 0, Z(498), tile2(*STONE_SRC))
xs0 = XR(577)
BANDS = [(0, Z(900), (740, 906, 890, 975)), (Z(774), Z(740), (600, 740, 700, 774)),
         (Z(625), Z(597), (600, 597, 700, 625)), (Z(597), ZT, (600, 566, 700, 597))]
for z0, z1, sr in BANDS:
    for a, b in ((xs0, HALF), (-HALF, -xs0)): paint("front", a, b, z0, z1, band(*sr, a if a > 0 else -b, z0, z1))
DECALS = [(588, 645, 702, 735), (758, 636, 858, 735), (778, 798, 862, 898), (596, 800, 720, 978)]
for x0, y0, x1, y1 in DECALS + [(510, 560, 577, 978)]:
    for a, b in ((XR(x0), XR(x1)), (-XR(x1), -XR(x0))): paint("front", a, b, Z(y1), Z(y0), proj(mir(AX)))
paint("front", -XR(510), XR(510), 0, Z(498), proj(fwd(455)))        # calle central entera, sin espejo
# --- costado del cuerpo de la fachada (sobre las calles laterales): 2 paños de 5 m
region("side", 1200, 0, 0, DEPTH, 0, ZT)
paint("side", 0, DEPTH, 0, ZT, tile2(*STONE_SRC))
for z0, z1, sr in BANDS: paint("side", 0, DEPTH, z0, z1, band(*sr, 0, z0, z1))
for c in (2.5, 7.5):
    for x0, y0, x1, y1 in (DECALS[1], DECALS[2]):
        sc = (x0 + x1) / 2; hw = (x1 - x0) / 2 / S
        paint("side", c - hw, c + hw, Z(y1), Z(y0), proj(lambda lat, z, sc=sc, c=c: sc + (lat - c) * S))
# --- torre lateral (cada cara igual, sin espejo)
TZ1 = Z(355)
region("tower", 1610, 0, -3.7, 3.7, ZT, TZ1)
paint("tower", -3.7, 3.7, ZT, TZ1, tile2(*STONE_SRC))
paint("tower", -3.3, 3.3, ZT, Z(466), proj(lambda lat, z: 792 + lat * S * 0.96))
paint("tower", -3.7, 3.7, Z(466), Z(452), band(700, 452, 880, 466, -3.7, Z(466), Z(452)))
# frontón: en el concepto el vértice está corrido (perspectiva); se lo endereza para que quede centrado
gz0, gz1 = Z(452), Z(360)
def gable_src(lat, z):
    t = np.clip((z - gz0) / (gz1 - gz0), 0, 1)
    base_c, apex_c = 782, 772
    return base_c + (apex_c - base_c) * t + lat * (67 / 2.85), np.where(z <= Z0, G - z * S, Y0 - (z - Z0) * S / K)
paint("tower", -3.3, 3.3, gz0, TZ1, gable_src)
region("drum", 0, 700, -0.95, 0.95, Z(400), Z(300)); paint("drum", -0.95, 0.95, Z(400), Z(300), proj(fwd(790)))
region("dome", 90, 700, -1.0, 1.0, Z(300), Z(215)); paint("dome", -1.0, 1.0, Z(300), Z(215), proj(fwd(780)))
# --- campanario central (sin espejo: la estatua queda una sola)
region("ctower", 1610, 360, -3.2, 3.2, ZT, Z(168)); paint("ctower", -3.2, 3.2, ZT, Z(168), proj(fwd(460)))
region("cdrum", 190, 700, -0.8, 0.8, Z(171), Z(118)); paint("cdrum", -0.8, 0.8, Z(171), Z(118), proj(fwd(467)))
region("cdome", 260, 700, -0.85, 0.85, Z(122), Z(52)); paint("cdome", -0.85, 0.85, Z(122), Z(52), proj(fwd(478)))
# --- parches
region("stone", 340, 700, 0, 1.6, 0, 1.6); paint("stone", 0, 1.6, 0, 1.6, tile2(*STONE_SRC))
region("slate", 420, 700, 0, 1.4, 0, 1.4); paint("slate", 0, 1.4, 0, 1.4, tile2(757, 242, 800, 284))
region("dark", 500, 700, 0, 0.4, 0, 0.4); CAN[700:716, 500:516] = 0.12

class Patch:
    """parche fijo del lienzo para caras que no se ven de frente (techitos inclinados, pináculos)"""
    def __init__(self, name):
        cx0, cy0, l0, l1, z0, z1 = REG[name]
        a, b = reg_uv(name, l0, z0), reg_uv(name, l1, z1)
        self.corners = [(a[0], a[1]), (b[0], a[1]), (b[0], b[1]), (a[0], b[1])]
        self.tri = [(a[0], a[1]), (b[0], a[1]), ((a[0] + b[0]) / 2, b[1])]
STONE, SLATE = Patch("stone"), Patch("slate")

# fachada: el lienzo "front" cubre las dos mitades (el espejo ya está pintado)
def uv_front(p, n):
    if n.y < -0.3 or n.y > 0.6: return reg_uv("front", p.x, p.z)
    if abs(n.x) >= abs(n.z): return reg_uv("front", p.x - n.x * EPS, p.z)
    if n.z > 0.7: return reg_uv("stone", abs(p.x) % 1.6, abs(p.y) % 1.6)     # arriba de cornisas
    return reg_uv("front", p.x, p.z - n.z * EPS)

# torres: cada cara muestra el frente de su lienzo; el centro sale de la X real (sirve espejado)
def uv_tower(name, cx_abs, cy):
    def f(p, n):
        cx = math.copysign(cx_abs, p.x) if cx_abs else 0.0
        h = Vector((n.x, n.y))
        if h.length < 0.25: return reg_uv("stone", abs(p.x - cx) % 1.6, abs(p.y - cy) % 1.6)
        h.normalize(); t = Vector((-h.y, h.x))
        return reg_uv(name, (p.x - cx) * t.x + (p.y - cy) * t.y, p.z)
    return f

def solid(name):
    return lambda p, n: reg_uv(name, 0.2, 0.2)

def box(x0, x1, y0, y1, z0, z1, uvf, mat=0, skip=(), store=FACES):
    P = lambda x, y, z: (x, y, z)
    F = {
        '-y': ([P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], (0, -1, 0)),
        '+y': ([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], (0, 1, 0)),
        '-x': ([P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)], (-1, 0, 0)),
        '+x': ([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], (1, 0, 0)),
        '+z': ([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], (0, 0, 1)),
        '-z': ([P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0)], (0, 0, -1)),
    }
    for k, (pts, n) in F.items():
        if k not in skip: face(pts, n, uvf, mat, store)

def pyramid(x0, x1, y0, y1, z0, z1, uvf, store=FACES):
    cxm, cym = (x0 + x1) / 2, (y0 + y1) / 2
    for a, b, n in (((x0, y0), (x1, y0), (0, -1, .3)), ((x1, y0), (x1, y1), (1, 0, .3)), ((x1, y1), (x0, y1), (0, 1, .3)), ((x0, y1), (x0, y0), (-1, 0, .3))):
        face([(a[0], a[1], z0), (b[0], b[1], z0), (cxm, cym, z1)], n, STONE, 0, store)

def cross_gables(x0, x1, y0, y1, zb, zp, uvf, half=False, store=FACES):
    """dos frontones cruzados (techo de las torres). half=True: sólo X >= x0 (x0 = eje)"""
    xc = x0 if half else (x0 + x1) / 2; yc = (y0 + y1) / 2
    # cumbrera a lo largo de Y (triángulos al frente y atrás)
    for y, n in ((y0, (0, -1, 0)), (y1, (0, 1, 0))):
        face([(x1, y, zb), (xc, y, zp)] + ([(xc, y, zb)] if half else [(x0, y, zb)]), n, uvf, 0, store)
    face([(x1, y0, zb), (x1, y1, zb), (xc, y1, zp), (xc, y0, zp)], (1, 0, 1), SLATE, 0, store)
    if not half: face([(x0, y0, zb), (x0, y1, zb), (xc, y1, zp), (xc, y0, zp)], (-1, 0, 1), SLATE, 0, store)
    # cumbrera a lo largo de X (triángulos a los costados)
    face([(x1, y0, zb), (x1, y1, zb), (x1, yc, zp)], (1, 0, 0), uvf, 0, store)
    if not half: face([(x0, y0, zb), (x0, y1, zb), (x0, yc, zp)], (-1, 0, 0), uvf, 0, store)
    xa = xc if half else x0
    face([(xa, y0, zb), (x1, y0, zb), (x1, yc, zp), (xa, yc, zp)], (0, -1, 1), SLATE, 0, store)
    face([(xa, y1, zb), (x1, y1, zb), (x1, yc, zp), (xa, yc, zp)], (0, 1, 1), SLATE, 0, store)

def octa(cxm, cym, r, z0, z1, uvf, sides=8, top=False, store=FACES):
    ang = [math.pi / 2 + 2 * math.pi * i / sides for i in range(sides)]   # vértice sobre el eje X = cxm
    P = [(cxm + r * math.cos(a), cym + r * math.sin(a)) for a in ang]
    for i in range(sides):
        a, b = P[i], P[(i + 1) % sides]
        m = ((a[0] + b[0]) / 2 - cxm, (a[1] + b[1]) / 2 - cym, 0)
        face([(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], m, uvf, 0, store)
    if top: face([(x, y, z1) for x, y in P], (0, 0, 1), uvf, 0, store)

def egg_dome(cxm, cym, r, z0, h, uvf, sides=8, rings=4, store=FACES):
    ang = [math.pi / 2 + 2 * math.pi * i / sides for i in range(sides)]
    prof = []
    for k in range(rings + 1):
        t = k / rings
        prof.append((r * (1.06 * math.cos(t * math.pi / 2) ** 0.8 if k < rings else 0), z0 + h * (math.sin(t * math.pi / 2) ** 1.25)))
    for k in range(rings):
        (r0, za), (r1, zb) = prof[k], prof[k + 1]
        for i in range(sides):
            a0, a1 = ang[i], ang[(i + 1) % sides]
            q = [(cxm + r0 * math.cos(a0), cym + r0 * math.sin(a0), za), (cxm + r0 * math.cos(a1), cym + r0 * math.sin(a1), za)]
            if r1 > 0: q += [(cxm + r1 * math.cos(a1), cym + r1 * math.sin(a1), zb), (cxm + r1 * math.cos(a0), cym + r1 * math.sin(a0), zb)]
            else: q += [(cxm, cym, zb)]
            mid = Vector(((math.cos(a0) + math.cos(a1)) / 2, (math.sin(a0) + math.sin(a1)) / 2, 0.6))
            face(q, mid, uvf, 0, store)

def cross_on(cxm, cym, z0, z1, store=FACES):
    dark = solid("dark")
    box(cxm - 0.08, cxm + 0.08, cym - 0.08, cym + 0.08, z0, z1, dark, 0, store=store)
    box(cxm - 0.45, cxm + 0.45, cym - 0.07, cym + 0.07, z1 - 0.75, z1 - 0.58, dark, 0, store=store)
    box(cxm - 0.22, cxm + 0.22, cym - 0.22, cym + 0.22, z0, z0 + 0.35, dark, 0, store=store)

# ======================= MITAD DERECHA DE LA FACHADA (se espeja) =======================
EL = [
    (577, EDGE, TOP, G, 0.0),        # paño lateral
    (455, 510, 575, G, 0.6),         # calle central adelantada
    (510, 577, 560, G, 0.9),         # pilastra
    (577, EDGE, 900, G, 0.15),       # zócalo
    (577, EDGE, 742, 772, 0.35),     # cornisa baja
    (577, EDGE, 562, 596, 0.35),     # cornisa alta
    (600, 715, 830, G, -0.5),        # portal lateral
    (783, 857, 805, 893, -0.15),     # ventana doble baja
    (590, 700, 650, 730, -0.15),     # ventana triple alta
    (762, 855, 640, 730, -0.15),     # ventana doble alta
    (455, 500, 840, G, -0.3),        # puerta central
    (455, 490, 615, 690, 0.45),      # rosetón
]
xs = sorted({v for e in EL for v in e[:2]})
ys = sorted({v for e in EL for v in e[2:4]} | {TOP})
def off(cx, cy):
    o = None
    for e in EL:
        if e[0] <= cx <= e[1] and e[2] <= cy <= e[3]: o = e[4]
    return o
nx, ny = len(xs) - 1, len(ys) - 1
F = [[off((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2) for j in range(ny)] for i in range(nx)]
X_, Z_ = lambda i: XR(xs[i]), lambda j: Z(ys[j])
# caras de frente, fusionadas en rectángulos (filas -> columnas)
spans = {}
for j in range(ny):
    i = 0
    while i < nx:
        o = F[i][j]
        if o is None: i += 1; continue
        k = i
        while k + 1 < nx and F[k + 1][j] == o: k += 1
        spans.setdefault((i, k, o), []).append(j); i = k + 1
for (i, k, o), rows in spans.items():
    rows.sort(); start = prev = rows[0]
    for j in rows[1:] + [None]:
        if j is not None and j == prev + 1: prev = j; continue
        x0, x1, zt, zb = X_(i), X_(k + 1), Z_(start), Z_(prev + 1)
        face([(x0, -o, zb), (x1, -o, zb), (x1, -o, zt), (x0, -o, zt)], (0, -1, 0), uv_front, 0, HALFF)
        if j is not None: start = prev = j
# costados entre columnas
for i in range(1, nx + 1):
    x = X_(i)
    for j in range(ny):
        a = F[i - 1][j]; b = F[i][j] if i < nx else None
        if a == b: continue
        zt, zb = Z_(j), Z_(j + 1)
        if b is None:
            if a is None or a <= 0: continue
            face([(x, -a, zb), (x, 0, zb), (x, 0, zt), (x, -a, zt)], (1, 0, 0), uv_front, 0, HALFF)
        elif a is None:
            if b <= 0: continue
            face([(x, -b, zb), (x, 0, zb), (x, 0, zt), (x, -b, zt)], (-1, 0, 0), uv_front, 0, HALFF)
        else:
            face([(x, -a, zb), (x, -b, zb), (x, -b, zt), (x, -a, zt)], ((1 if a > b else -1), 0, 0), uv_front, 0, HALFF)
# techitos / bajos entre filas
for j in range(0, ny):
    z = Z_(j)
    for i in range(nx):
        up = F[i][j - 1] if j > 0 else None; lo = F[i][j]
        if up == lo or lo is None: continue
        x0, x1 = X_(i), X_(i + 1)
        if up is None:
            if lo <= 0: continue
            face([(x0, -lo, z), (x1, -lo, z), (x1, 0, z), (x0, 0, z)], (0, 0, 1), uv_front, 0, HALFF)
        else:
            face([(x0, -up, z), (x1, -up, z), (x1, -lo, z), (x0, -lo, z)], (0, 0, (-1 if up > lo else 1)), uv_front, 0, HALFF)

ZT = Z(TOP)
# frontón central, pináculo de la pilastra, balcón del rosetón
gx = XR(520)
face([(0, -0.6, Z(575)), (gx, -0.6, Z(575)), (0, -0.6, Z(505))], (0, -1, 0), uv_front, 0, HALFF)
face([(gx, -0.6, Z(575)), (gx, 1.3, Z(575)), (0, 1.3, Z(505)), (0, -0.6, Z(505))], (1, 0, 1), STONE, 0, HALFF)
pyramid(XR(515), XR(575), -0.85, 0.1, Z(560), Z(512), uv_front, HALFF)
box(0, XR(505), -1.5, -0.6, Z(738), Z(702), uv_front, 0, skip=('-x',), store=HALFF)
# costado del cuerpo de la fachada (sobre Fuerte Independencia): dos paños con el frente lateral
face([(HALF, 0, 0), (HALF, DEPTH, 0), (HALF, DEPTH, ZT), (HALF, 0, ZT)], (1, 0, 0), lambda p, n: reg_uv("side", p.y, p.z), 0, HALFF)
# terraza y contrafrente del cuerpo de la fachada (atlas)
face([(0, 0, ZT), (HALF, 0, ZT), (HALF, DEPTH, ZT), (0, DEPTH, ZT)], (0, 0, 1), lambda p, n: auv("tiles", abs(p.x) / HALF, p.y / DEPTH), 1, HALFF)
face([(0, DEPTH, 0), (HALF, DEPTH, 0), (HALF, DEPTH, ZT), (0, DEPTH, ZT)], (0, 1, 0), lambda p, n: auv("plain", abs(p.x) / HALF, p.z / ZT), 1, HALFF)

# torre lateral derecha
TX, TW = XR(792), 3.3
ty0, ty1 = -0.36, 6.9; tyc = (ty0 + ty1) / 2
w792 = uv_tower("tower", TX, tyc)
box(TX - TW, TX + TW, ty0, ty1, ZT, Z(465), w792, 0, skip=('-z',), store=HALFF)
box(TX - TW - 0.2, TX + TW + 0.2, ty0 - 0.2, ty1 + 0.2, Z(465), Z(452), w792, 0, store=HALFF)
cross_gables(TX - TW + 0.45, TX + TW - 0.45, ty0 + 0.45, ty1 - 0.45, Z(452), Z(360), w792, store=HALFF)
for dx in (-1, 1):
    for dy in (-1, 1):
        px0, py0 = TX + dx * (TW - 0.35), tyc + dy * (ty1 - tyc - 0.35)
        box(px0 - 0.35, px0 + 0.35, py0 - 0.35, py0 + 0.35, Z(452), Z(412), STONE, 0, skip=('-z',), store=HALFF)
        pyramid(px0 - 0.35, px0 + 0.35, py0 - 0.35, py0 + 0.35, Z(412), Z(378), w792, HALFF)
octa(TX, tyc, 2.2, Z(400), Z(300), uv_tower("drum", TX, tyc), store=HALFF)
octa(TX, tyc, 2.45, Z(304), Z(296), uv_tower("drum", TX, tyc), store=HALFF)
egg_dome(TX, tyc, 2.25, Z(300), Z(215) - Z(300), uv_tower("dome", TX, tyc), store=HALFF)
cross_on(TX, tyc, Z(215), Z(170), store=HALFF)

# campanario central (mitad, eje X = 0)
CW, cy0, cy1 = 2.65, 1.3, 6.6; cyc = (cy0 + cy1) / 2
wc = uv_tower("ctower", 0, cyc)
box(0, CW + 0.15, cy0, cy1, ZT, Z(380), wc, 0, skip=('-x', '-z'), store=HALFF)
box(0, CW + 0.45, cy0 - 0.3, cy1 + 0.3, Z(380), Z(345), wc, 0, skip=('-x',), store=HALFF)
box(0, CW, cy0, cy1, Z(345), Z(232), wc, 0, skip=('-x', '-z'), store=HALFF)
box(0, CW + 0.2, cy0 - 0.2, cy1 + 0.2, Z(240), Z(228), wc, 0, skip=('-x',), store=HALFF)
cross_gables(0, CW - 0.4, cy0 + 0.4, cy1 - 0.4, Z(228), Z(170), wc, half=True, store=HALFF)
for dy in (-1, 1):
    py0 = cyc + dy * (cy1 - cyc - 0.3)
    box(CW - 0.6, CW, py0 - 0.3, py0 + 0.3, Z(228), Z(200), STONE, 0, skip=('-z',), store=HALFF)
    pyramid(CW - 0.6, CW, py0 - 0.3, py0 + 0.3, Z(200), Z(175), wc, HALFF)

# ---- espejo de la mitad derecha
for pts, uvf, mat in HALFF:
    FACES.append((pts, uvs_for(pts, uvf), mat))
    mp = [(-x, y, z) for x, y, z in pts][::-1]
    FACES.append((mp, uvs_for(mp, uvf), mat))

# linterna, cúpula y cruz del campanario (enteras, sobre el eje)
octa(0, cyc, 1.75, Z(171), Z(122), uv_tower("cdrum", 0, cyc))
octa(0, cyc, 1.95, Z(126), Z(118), uv_tower("cdrum", 0, cyc))
egg_dome(0, cyc, 1.8, Z(122), Z(52) - Z(122), uv_tower("cdome", 0, cyc))
cross_on(0, cyc, Z(52), Z(14))

# ======================= CUERPO DE LA IGLESIA (atlas) =======================
def wall(a, b, z0, z1, tilename, bay, want, tiles=None):
    """muro de a=(x,y) a b, en paños de ~bay metros; tiles: lista de nombres por paño (opcional)"""
    L = math.dist(a, b); n = max(1, round(L / bay))
    for k in range(n):
        p = (a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)
        q = (a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n)
        tn = tiles[k] if tiles else tilename
        pts = [(p[0], p[1], z0), (q[0], q[1], z0), (q[0], q[1], z1), (p[0], p[1], z1)]
        uvs = [auv(tn, 0, 0), auv(tn, 1, 0), auv(tn, 1, 1), auv(tn, 0, 1)]
        if normal_of(pts).dot(Vector(want)) < 0: pts, uvs = pts[::-1], uvs[::-1]
        FACES.append((pts, uvs, 1))

def roof(x0, x1, y0, y1, z, tilename, rep=4.0):
    pts = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]
    FACES.append((pts, [auv(tilename, 0, 0), auv(tilename, 1, 0), auv(tilename, 1, 1), auv(tilename, 0, 1)], 1))

def block(x0, x1, y0, y1, z0, z1, sides, roof_tile="grey"):
    """sides: {'+x': (tile, bay), ...}"""
    E = {'-y': ((x0, y0), (x1, y0), (0, -1, 0)), '+y': ((x1, y1), (x0, y1), (0, 1, 0)),
         '-x': ((x0, y1), (x0, y0), (-1, 0, 0)), '+x': ((x1, y0), (x1, y1), (1, 0, 0))}
    for k, (a, b, n) in E.items():
        if k in sides and sides[k]: wall(a, b, z0, z1, *sides[k], n)
    if roof_tile: roof(x0, x1, y0, y1, z1, roof_tile)

NW = 5.7                     # medio ancho de la nave
# nave: muros (claraboya arriba de los laterales) y bóveda de chapa con remate redondo
for x, n in ((NW, (1, 0, 0)), (-NW, (-1, 0, 0))):
    wall((x, DEPTH), (x, 44), 0, 8, "plain", 8.5, n)
    wall((x, DEPTH), (x, 44), 8, 12, "clere", 4.25, n)
SEG, VH = 10, 4.6
prof = [(NW * math.cos(math.pi * i / SEG), 12 + VH * math.sin(math.pi * i / SEG)) for i in range(SEG + 1)]
for i in range(SEG):
    (xa, za), (xb, zb) = prof[i], prof[i + 1]
    pts = [(xa, DEPTH, za), (xb, DEPTH, zb), (xb, 44, zb), (xa, 44, za)]
    uvs = [auv("metal", i / SEG, 0), auv("metal", (i + 1) / SEG, 0), auv("metal", (i + 1) / SEG, 1), auv("metal", i / SEG, 1)]
    if normal_of(pts).z < 0: pts, uvs = pts[::-1], uvs[::-1]
    FACES.append((pts, uvs, 1))
# tímpano de la bóveda (asoma sobre la terraza de la fachada)
pts = [(x, DEPTH, z) for x, z in prof]
FACES.append((pts[::-1] if normal_of(pts).y > 0 else pts, [auv("plain", (x + NW) / (2 * NW), (z - 12) / VH) for x, _, z in (pts[::-1] if normal_of(pts).y > 0 else pts)], 1))
# remate redondo al fondo (cuarto de esfera)
RR = 4
prev = [(x, 44, z) for x, z in prof]
for k in range(1, RR + 1):
    a = k / RR * math.pi / 2
    ring = [(x * math.cos(a), 44 + NW * math.sin(a) * (abs(x) / NW * 0 + 1) * math.sqrt(max(0, 1 - (x / NW) ** 2)) if False else 44 + math.sqrt(max(0.0, NW * NW - x * x)) * math.sin(a), 12 + (z - 12) * math.cos(a)) for x, z in prof]
    for i in range(SEG):
        q = [prev[i], prev[i + 1], ring[i + 1], ring[i]]
        uv = [auv("metal", i / SEG, (k - 1) / RR), auv("metal", (i + 1) / SEG, (k - 1) / RR), auv("metal", (i + 1) / SEG, k / RR), auv("metal", i / SEG, k / RR)]
        if normal_of(q).y < 0 and normal_of(q).z < 0.99: q, uv = q[::-1], uv[::-1]
        FACES.append((q, uv, 1))
    prev = ring
wall((NW, 44), (-NW, 44), 0, 12, "plain", 11.4, (0, 1, 0))

# laterales (techo plano)
block(NW, 9.7, DEPTH, 31, 0, 8, {'+x': ("lateral", 4.2)}, "roof_lat")
block(-9.8, -NW, DEPTH, 31, 0, 8, {'-x': ("plain", 7)}, "roof_lat")
# crucero: sale a la vereda de Fuerte Independencia
block(-15.1, 13.9, 31, 40.5, 0, 10, {'+x': ("crucero", 4.75), '-x': ("plain", 9.5), '+y': ("plain", 9)}, "grey")
wall((9.7, 31), (13.9, 31), 0, 10, "crucero", 4.2, (0, -1, 0))
wall((-15.1, 31), (-9.8, 31), 0, 10, "plain", 5.3, (0, -1, 0))
# casa parroquial (blanca, rejas, balaustrada) sobre Fuerte Independencia
n_b = 8; tl = ["parwin"] * n_b; tl[4] = "pardoor"
block(0.7, 8.9, 40.5, 72, 0, 6.5, {'+y': ("plain", 8.2)}, "grey")
wall((8.9, 40.5), (8.9, 72), 0, 6.5, "parwin", 31.5 / n_b, (1, 0, 0), tiles=tl)
for (x0, x1) in ((8.75, 8.95),):
    box(x0, x1, 40.5, 72, 6.5, 7.4, lambda p, n: auv("balus", ((p.y - 40.5) % 4) / 4 if n.x > 0.5 else 0.5, (p.z - 6.5) / 0.9), 1, skip=('-z',))
# el balaustre de 31 m necesita repetirse: paños de 4 m
FACES[:] = [f for f in FACES if not (f[2] == 1 and all(abs(p[0] - 8.95) < 1e-6 for p in f[0]))]
wall((8.95, 40.5), (8.95, 72), 6.5, 7.4, "balus", 4.0, (1, 0, 0))
# anexos del fondo
block(-11.8, 0.7, 44.5, 72, 0, 5, {'+y': ("plain", 6), '-x': ("plain", 7)}, "grey")
block(-16.3, -10.3, 54.2, 71, 0, 5, {'+y': ("plain", 6), '-x': ("plain", 6), '-y': ("plain", 6)}, "grey")


def build():
    col = bpy.data.collections.get("Iglesia") or bpy.data.collections.new("Iglesia")
    if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)
    old = bpy.data.objects.get("iglesia")
    if old: bpy.data.objects.remove(old, do_unlink=True)
    im = bpy.data.images.get("iglesia_atlas") or bpy.data.images.new("iglesia_atlas", A, A)
    rgba = np.concatenate([np.clip(img, 0, 1), np.ones((A, A, 1), np.float32)], axis=2)
    im.pixels.foreach_set(rgba.ravel()); im.filepath_raw = ATLAS; im.file_format = 'PNG'; im.save()
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
    for pts, uvs, mat in FACES:
        try: f = bm.faces.new([bm.verts.new(p) for p in pts])
        except ValueError: continue
        f.material_index = mat
        for lp, uv in zip(f.loops, uvs): lp[uvl].uv = uv
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.0005)
    me = bpy.data.meshes.new("iglesia"); bm.to_mesh(me); bm.free()
    me.validate(clean_customdata=False)
    ob = bpy.data.objects.new("iglesia", me); col.objects.link(ob)
    fim = bpy.data.images.get("iglesia_fachada") or bpy.data.images.new("iglesia_fachada", CA, CA)
    rgba = np.concatenate([np.clip(CAN[::-1], 0, 1), np.ones((CA, CA, 1), np.float32)], axis=2)
    fim.pixels.foreach_set(rgba.ravel()); fim.filepath_raw = DIR + r"\fachada.png"; fim.file_format = 'PNG'; fim.save()
    for name, path in (("iglesia_concepto", CONCEPT), ("iglesia_atlas", ATLAS)):
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
        o = nt.nodes.new("ShaderNodeOutputMaterial"); b = nt.nodes.new("ShaderNodeBsdfPrincipled"); t = nt.nodes.new("ShaderNodeTexImage")
        t.image = fim if name == "iglesia_concepto" else im
        t.extension = 'EXTEND'
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"]); nt.links.new(b.outputs["BSDF"], o.inputs["Surface"])
        b.inputs["Roughness"].default_value = 1.0
        if "Specular IOR Level" in b.inputs: b.inputs["Specular IOR Level"].default_value = 0.0
        me.materials.append(m)
    return ob

ob = build()
result = {"tris": len(ob.data.polygons), "dims": [round(v, 1) for v in ob.dimensions]}
