# Parroquia Santísimo Sacramento, v2: con elevaciones ORTOGRÁFICAS de ChatGPT.
# exec(open(r"F:\Tandil GTA\tools\blender\iglesia2.py", encoding="utf-8").read())
# frente.png (fachada), lado_fuerte.png (costado sobre Fuerte Independencia, frente a la izquierda),
# lado_colegio.png (costado del colegio, frente a la derecha).
# Ejes: X = 14.7 - u (+X = Fuerte Independencia), Y = fondo, Z arriba; frente a -Y; origen = centro de
# la línea de fachada de OSM (igual que la v1, así el juego lo ubica con modelFit 'exact').
import bpy, bmesh, math
from mathutils import Vector

DIR = r"F:\Tandil GTA\public\models\blender\iglesia"
IMGS = [DIR + r"\frente.png", DIR + r"\lado_fuerte.png", DIR + r"\lado_colegio.png"]
DIMS = [(1049, 1499), (2000, 667), (1774, 887)]
OUT = DIR + r"\model.glb"

# ---- frente: 1020 px = 29,4 m
SF, AXF, GF = 34.7, 525, 1490
X = lambda px: (px - AXF) / SF
Z = lambda py: (GF - py) / SF
EPS = 0.03
HALF = 14.7
ZB = Z(905)          # cornisa del cuerpo de la fachada (16,9 m)
DEPTH = 10.0

def uvi(i, px, py):
    w, h = DIMS[i]
    return (min(max(px, 0.5), w - 0.5) / w, 1 - min(max(py, 0.5), h - 0.5) / h)

FACES = []
def normal_of(pts):
    a, b, c = (Vector(p) for p in pts[:3])
    n = (b - a).cross(c - a)
    if n.length < 1e-9 and len(pts) > 3: n = (c - a).cross(Vector(pts[3]) - a)
    return n.normalized() if n.length > 1e-9 else Vector((0, 0, 1))

def face(pts, want, uvf, mat):
    pts = [tuple(p) for p in pts]
    if normal_of(pts).dot(Vector(want)) < 0: pts = pts[::-1]
    n = normal_of(pts)
    if isinstance(uvf, Tile): mat = uvf.mat
    FACES.append((pts, [uvf(Vector(p), n) for p in pts], mat))

import numpy as np
TILE_IMGS = []
class Tile:
    """textura que se repite (material propio con REPEAT); UV = proyección plana en metros / size.
    smooth=True: color medio del recorte + ruido suave (para revoque/piedra lisa, sin dibujos)"""
    def __init__(self, name, i, x0, y0, x1, y1, size, smooth=False, color=None):
        self.name, self.src, self.size, self.smooth, self.color = name, (i, x0, y0, x1, y1), size, smooth, color
        self.mat = 3 + len(TILE_IMGS); TILE_IMGS.append(self)
    def __call__(self, p, n):
        ax = max(range(3), key=lambda k: abs(n[k]))
        a, b = ((p.y, p.z), (p.x, p.z), (p.x, p.y))[ax]
        return (a / self.size, b / self.size)
STONE = Tile("piedra", 0, 30, 1395, 70, 1435, 3.0, smooth=True)     # piedra del zócalo/paño del frente
PLAIN = Tile("revoque", 1, 640, 578, 760, 622, 4.0, smooth=True)    # revoque del costado
SLATE = Tile("pizarra", 0, 105, 450, 200, 525, 1.6)    # pizarra de las cúpulas
METAL = Tile("chapa", 1, 300, 395, 600, 450, 4.0)      # chapa de la bóveda
ROOF = Tile("techo", 1, 640, 578, 760, 622, 5.0, smooth=True, color=(0.50, 0.52, 0.49))   # techos planos (membrana gris)
def solid(i, px, py): return lambda p, n: uvi(i, px, py)

# proyección de frente (imagen 0)
def front(p, n):
    if n.y < -0.3 or n.y > 0.6: return uvi(0, AXF + p.x * SF, GF - p.z * SF)
    if abs(n.x) >= abs(n.z): return uvi(0, min(1028, max(22, AXF + (p.x - n.x * EPS) * SF)), GF - p.z * SF)
    if n.z > 0.5: return uvi(0, 45, 1415)
    return uvi(0, AXF + p.x * SF, GF - (p.z - n.z * EPS) * SF)

# torres: cada cara muestra el frente de la torre (franja de la imagen centrada en cxp)
def tower(cxp, c, lim=3.05):
    def f(p, n):
        h = Vector((n.x, n.y))
        if h.length < 0.25: return STONE(p, n)
        h.normalize(); t = Vector((-h.y, h.x))
        lat = (p.x - c[0]) * t.x + (p.y - c[1]) * t.y
        lat = max(-lim, min(lim, lat))          # no salirse del dibujo (fondo transparente)
        return uvi(0, cxp + lat * SF, GF - p.z * SF)
    return f

# muro proyectado con un recorte de una imagen: 'a' = coordenada a lo largo (x o y del mundo)
def wallmap(i, axis, a0, a1, px0, px1, z0, z1, py0, py1):
    def f(p, n):
        a = p.y if axis == 'y' else p.x
        return uvi(i, px0 + (a - a0) / (a1 - a0) * (px1 - px0), py0 + (p.z - z0) / (z1 - z0) * (py1 - py0))
    return f

def box(x0, x1, y0, y1, z0, z1, uvf, mat, skip=()):
    F = {'-y': ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)),
         '+y': ([(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], (0, 1, 0)),
         '-x': ([(x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)], (-1, 0, 0)),
         '+x': ([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], (1, 0, 0)),
         '+z': ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1)),
         '-z': ([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], (0, 0, -1))}
    for k, (pts, nn) in F.items():
        if k not in skip: face(pts, nn, uvf, mat)

def pyramid(x0, x1, y0, y1, z0, z1, uvf, mat=0):
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    for a, b, nn in (((x0, y0), (x1, y0), (0, -1, .3)), ((x1, y0), (x1, y1), (1, 0, .3)), ((x1, y1), (x0, y1), (0, 1, .3)), ((x0, y1), (x0, y0), (-1, 0, .3))):
        face([(a[0], a[1], z0), (b[0], b[1], z0), (cx, cy, z1)], nn, uvf, mat)

def cross_gables(x0, x1, y0, y1, zb, zp, uvf):
    xc, yc = (x0 + x1) / 2, (y0 + y1) / 2
    for y, nn in ((y0, (0, -1, 0)), (y1, (0, 1, 0))): face([(x0, y, zb), (x1, y, zb), (xc, y, zp)], nn, uvf, 0)
    for x, nn in ((x0, (-1, 0, 0)), (x1, (1, 0, 0))): face([(x, y0, zb), (x, y1, zb), (x, yc, zp)], nn, uvf, 0)
    face([(x1, y0, zb), (x1, y1, zb), (xc, y1, zp), (xc, y0, zp)], (1, 0, 1), SLATE, 0)
    face([(x0, y0, zb), (x0, y1, zb), (xc, y1, zp), (xc, y0, zp)], (-1, 0, 1), SLATE, 0)
    face([(x0, y0, zb), (x1, y0, zb), (x1, yc, zp), (x0, yc, zp)], (0, -1, 1), SLATE, 0)
    face([(x0, y1, zb), (x1, y1, zb), (x1, yc, zp), (x0, yc, zp)], (0, 1, 1), SLATE, 0)

def octa(cx, cy, r, z0, z1, uvf, sides=8):
    ang = [math.pi / 2 + 2 * math.pi * k / sides for k in range(sides)]
    P = [(cx + r * math.cos(a), cy + r * math.sin(a)) for a in ang]
    for k in range(sides):
        a, b = P[k], P[(k + 1) % sides]
        face([(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], ((a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cy, 0), uvf, 0)

def dome(cx, cy, r, z0, h, uvf, sides=8, rings=4):
    ang = [math.pi / 2 + 2 * math.pi * k / sides for k in range(sides)]
    prof = [(r * (1.04 * math.cos(t * math.pi / 2) ** 0.75) if k < rings else 0.0, z0 + h * math.sin(t * math.pi / 2) ** 1.2)
            for k, t in ((k, k / rings) for k in range(rings + 1))]
    for k in range(rings):
        (r0, za), (r1, zb) = prof[k], prof[k + 1]
        for j in range(sides):
            a0, a1 = ang[j], ang[(j + 1) % sides]
            q = [(cx + r0 * math.cos(a0), cy + r0 * math.sin(a0), za), (cx + r0 * math.cos(a1), cy + r0 * math.sin(a1), za)]
            q += [(cx + r1 * math.cos(a1), cy + r1 * math.sin(a1), zb), (cx + r1 * math.cos(a0), cy + r1 * math.sin(a0), zb)] if r1 > 0 else [(cx, cy, zb)]
            face(q, ((math.cos(a0) + math.cos(a1)) / 2, (math.sin(a0) + math.sin(a1)) / 2, 0.6), uvf, 0)

def cross_on(cx, cy, z0, z1):
    d = solid(0, 525, 40)
    box(cx - 0.1, cx + 0.1, cy - 0.1, cy + 0.1, z0, z1, d, 0)
    box(cx - 0.55, cx + 0.55, cy - 0.08, cy + 0.08, z1 - 0.95, z1 - 0.72, d, 0)

# ====================== FACHADA: relieve (sin espejo; la imagen ya es simétrica) ======================
def sym(x0, x1, y0, y1, o):
    return [(x0, x1, y0, y1, o), (1050 - x1, 1050 - x0, y0, y1, o)]
EL = [(15, 1035, 905, GF, 0.0)]                                   # paño
EL += sym(15, 355, 1440, GF, 0.15)                                # zócalo
EL += sym(15, 355, 1148, 1186, 0.35)                              # cornisa baja
EL += sym(15, 355, 905, 936, 0.35)                                # cornisa alta
EL += [(420, 630, 895, GF, 0.6)]                                  # calle central
EL += sym(355, 420, 880, GF, 0.9)                                 # pilastras de la calle central
EL += sym(252, 330, 1274, GF, -0.45)                              # puertas laterales (vano completo; el arco lo cierran las enjutas)
EL += [(470, 579, 1264, GF, 0.1)]                                 # puerta central (0,6 - 0,5)
EL += sym(75, 158, 1262, 1360, -0.15)                             # ventanas bajas
EL += sym(78, 168, 1025, 1122, -0.15) + sym(232, 352, 1025, 1122, -0.15)   # ventanas altas
EL += [(482, 568, 970, 1055, 0.35)]                               # rosetón (caja; el círculo lo arman las enjutas)
xs = sorted({v for e in EL for v in e[:2]}); ys = sorted({v for e in EL for v in e[2:4]})
def off(cx, cy):
    o = None
    for e in EL:
        if e[0] <= cx <= e[1] and e[2] <= cy <= e[3]: o = e[4]
    return o
nx, ny = len(xs) - 1, len(ys) - 1
F = [[off((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2) for j in range(ny)] for i in range(nx)]
X_, Z_ = (lambda i: X(xs[i])), (lambda j: Z(ys[j]))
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
        face([(X_(i), -o, Z_(prev + 1)), (X_(k + 1), -o, Z_(prev + 1)), (X_(k + 1), -o, Z_(start)), (X_(i), -o, Z_(start))], (0, -1, 0), front, 0)
        if j is not None: start = prev = j
for i in range(0, nx + 1):
    x = X(xs[i])
    for j in range(ny):
        a = F[i - 1][j] if i > 0 else None; b = F[i][j] if i < nx else None
        if a == b: continue
        zt, zb = Z_(j), Z_(j + 1)
        if a is None or b is None:
            o = b if a is None else a
            if o <= 0: continue
            face([(x, -o, zb), (x, 0, zb), (x, 0, zt), (x, -o, zt)], ((-1 if a is None else 1), 0, 0), front, 0)
        else:
            face([(x, -a, zb), (x, -b, zb), (x, -b, zt), (x, -a, zt)], ((1 if a > b else -1), 0, 0), front, 0)
for j in range(ny):
    z = Z_(j)
    for i in range(nx):
        up = F[i][j - 1] if j > 0 else None; lo = F[i][j]
        if up == lo or lo is None: continue
        x0, x1 = X_(i), X_(i + 1)
        if up is None:
            if lo <= 0: continue
            face([(x0, -lo, z), (x1, -lo, z), (x1, 0, z), (x0, 0, z)], (0, 0, 1), front, 0)
        else:
            face([(x0, -up, z), (x1, -up, z), (x1, -lo, z), (x0, -lo, z)], (0, 0, (-1 if up > lo else 1)), front, 0)

# puertas con arco de medio punto y rosetón redondo: el relieve deja una caja; las enjutas (en el
# plano de la pared) le dan la forma y el intradós la profundidad
def opening(kind, x0, x1, ytop, ybot, fo, ro, segs):
    cxm, r = X((x0 + x1) / 2), (x1 - x0) / 2 / SF
    yf, yr = -fo, -ro
    if kind == 'arch':
        zc = Z(ytop) - r
        arc = [(cxm + r * math.cos(a), zc + r * math.sin(a)) for a in (math.pi - math.pi * k / segs for k in range(segs + 1))]
        h = segs // 2
        face([(X(x0), yf, Z(ytop))] + [(x, yf, z) for x, z in arc[:h + 1]], (0, -1, 0), front, 0)
        face([(x, yf, z) for x, z in arc[h:]] + [(X(x1), yf, Z(ytop))], (0, -1, 0), front, 0)
        ring = arc
    else:
        zc = Z((ytop + ybot) / 2)
        ring = [(cxm + r * math.cos(a), zc + r * math.sin(a)) for a in (2 * math.pi * k / segs for k in range(segs + 1))]
        q = segs // 4
        corners = [(X(x1), Z(ytop)), (X(x0), Z(ytop)), (X(x0), Z(ybot)), (X(x1), Z(ybot))]
        for c in range(4):
            face([(corners[c][0], yf, corners[c][1])] + [(x, yf, z) for x, z in ring[c * q:(c + 1) * q + 1]], (0, -1, 0), front, 0)
    for k in range(len(ring) - 1):
        (xa, za), (xb, zb) = ring[k], ring[k + 1]
        face([(xa, yf, za), (xb, yf, zb), (xb, yr, zb), (xa, yr, za)], (cxm - (xa + xb) / 2, 0, zc - (za + zb) / 2), front, 0)
opening('arch', 252, 330, 1274, GF, 0.0, -0.45, 8)
opening('arch', 720, 798, 1274, GF, 0.0, -0.45, 8)
opening('arch', 470, 579, 1264, GF, 0.6, 0.1, 10)
opening('circle', 482, 568, 970, 1055, 0.6, 0.35, 12)

# frontón central, pináculos de las pilastras, balcón
gb, gp = Z(895), Z(812)            # el frontón apoya justo sobre la calle central (sin rendija)
face([(X(372), -0.6, gb), (X(678), -0.6, gb), (0, -0.6, gp)], (0, -1, 0), front, 0)
face([(X(372), -0.6, gb), (0, -0.6, gp), (0, 2.0, gp), (X(372), 2.0, gb)], (-1, 0, 1), SLATE, 0)
face([(X(678), -0.6, gb), (0, -0.6, gp), (0, 2.0, gp), (X(678), 2.0, gb)], (1, 0, 1), SLATE, 0)
for a, b in ((358, 418), (632, 692)):
    box(X(a), X(b), -0.9, 0.2, Z(880), Z(845), front, 0, skip=('-z', '+y', '-x', '+x', '+z'))
    box(X(a), X(b), -0.9, 0.2, Z(880), Z(845), STONE, 0, skip=('-z', '-y'))
    pyramid(X(a), X(b), -0.9, 0.2, Z(845), Z(778), STONE)
box(X(435), X(615), -1.6, -0.6, Z(1135), Z(1095), front, 0)

# cuerpo de la fachada: terraza, contrafrente
face([(-HALF, 0, ZB), (HALF, 0, ZB), (HALF, DEPTH, ZB), (-HALF, DEPTH, ZB)], (0, 0, 1), SLATE, 0)
face([(-HALF, DEPTH, 0), (HALF, DEPTH, 0), (HALF, DEPTH, ZB), (-HALF, DEPTH, ZB)], (0, 1, 0), PLAIN, 1)

# ====================== TORRES ======================
for cxp in (152, 897):
    tx, tw, ty0, ty1 = X(cxp), 3.4, 0.0, 6.8
    tyc = (ty0 + ty1) / 2; uvt = tower(cxp, (tx, tyc))
    box(tx - tw, tx + tw, ty0, ty1, ZB, Z(772), uvt, 0, skip=('-z',))
    box(tx - tw - 0.15, tx + tw + 0.15, ty0 - 0.15, ty1 + 0.15, Z(772), Z(758), uvt, 0)
    cross_gables(tx - tw + 1.15, tx + tw - 1.15, ty0 + 1.15, ty1 - 1.15, Z(758), Z(655), uvt)
    for dx in (-1, 1):
        for dy in (-1, 1):
            px0, py0 = tx + dx * (tw - 0.6), tyc + dy * (ty1 - tyc - 0.6)
            box(px0 - 0.55, px0 + 0.55, py0 - 0.55, py0 + 0.55, Z(758), Z(718), uvt, 0, skip=('-z',))
            pyramid(px0 - 0.55, px0 + 0.55, py0 - 0.55, py0 + 0.55, Z(718), Z(662), STONE)
    octa(tx, tyc, 2.45, Z(700), Z(562), uvt)
    octa(tx, tyc, 2.6, Z(568), Z(556), uvt)
    dome(tx, tyc, 2.4, Z(560), Z(425) - Z(560), uvt)
    cross_on(tx, tyc, Z(425), Z(345))

# campanario central
cy0, cy1 = 1.6, 9.0; cyc = (cy0 + cy1) / 2; uvc = tower(525, (0, cyc), 3.85)
box(X(388), X(662), cy0, cy1, ZB, Z(605), uvc, 0, skip=('-z',))
box(X(375), X(675), cy0 - 0.3, cy1 + 0.3, Z(605), Z(575), uvc, 0)
box(X(398), X(652), cy0 + 0.3, cy1 - 0.3, Z(575), Z(440), uvc, 0, skip=('-z',))
box(X(392), X(658), cy0 + 0.25, cy1 - 0.25, Z(447), Z(432), uvc, 0)
cross_gables(X(436), X(614), cy0 + 0.9, cy1 - 0.9, Z(432), Z(305), uvc)
for xp in ((400, 434), (616, 650)):
    for dy in (-1, 1):
        py0 = cyc + dy * (cy1 - cyc - 0.9)
        box(X(xp[0]), X(xp[1]), py0 - 0.5, py0 + 0.5, Z(432), Z(400), uvc, 0, skip=('-z',))
        pyramid(X(xp[0]), X(xp[1]), py0 - 0.5, py0 + 0.5, Z(400), Z(345), STONE)
octa(0, cyc, 2.6, Z(330), Z(220), uvc)
octa(0, cyc, 2.75, Z(305), Z(292), uvc)
dome(0, cyc, 2.6, Z(222), Z(88) - Z(222), uvc)
cross_on(0, cyc, Z(88), Z(8))

# ====================== CUERPO: costados con las vistas laterales ======================
# lado Fuerte Independencia (imagen 1: vereda y=655; frente a la izquierda)
WT = 9.5                        # altura de los muros laterales (= cornisa intermedia de la fachada, Street View)
XF, XC = 9.7, -9.8              # muros de la nave (Fuerte / colegio)
for y0, y1 in ((0, DEPTH / 2), (DEPTH / 2, DEPTH)):     # paño de esquina del frente (x 15-200 px = 5,3 m)
    face([(HALF, y0, 0), (HALF, y1, 0), (HALF, y1, ZB), (HALF, y0, ZB)], (1, 0, 0), wallmap(0, 'y', y0, y1, 24, 200, 0, ZB, GF, 905), 0)
face([(XF, DEPTH, 0), (XF, 31, 0), (XF, 31, WT), (XF, DEPTH, WT)], (1, 0, 0), wallmap(1, 'y', DEPTH, 31, 480, 995, 0, WT, 655, 460), 1)
face([(XF, DEPTH, 0), (HALF, DEPTH, 0), (HALF, DEPTH, ZB), (XF, DEPTH, ZB)], (0, 1, 0), PLAIN, 1)
# lado colegio (imagen 2: vereda y=870; frente a la derecha)
for y0, y1 in ((0, DEPTH / 2), (DEPTH / 2, DEPTH)):
    face([(-HALF, y0, 0), (-HALF, y1, 0), (-HALF, y1, ZB), (-HALF, y0, ZB)], (-1, 0, 0), wallmap(0, 'y', y0, y1, 1026, 850, 0, ZB, GF, 905), 0)
face([(XC, DEPTH, 0), (XC, 31, 0), (XC, 31, WT), (XC, DEPTH, WT)], (-1, 0, 0), wallmap(2, 'y', DEPTH, 31, 1460, 595, 0, WT, 870, 655), 2)
face([(XC, DEPTH, 0), (-HALF, DEPTH, 0), (-HALF, DEPTH, ZB), (XC, DEPTH, ZB)], (0, 1, 0), PLAIN, 1)

# nave central: murete sobre los techos laterales y bóveda de chapa SOLO en el medio (foto satelital)
NV, NWT = 5.7, WT + 0.8
VY1, SEG, RISE = 44.0, 10, 3.4
prof = [(NV * math.cos(math.pi * k / SEG), NWT + RISE * math.sin(math.pi * k / SEG)) for k in range(SEG + 1)]
for k in range(SEG):
    (xa, za), (xb, zb) = prof[k], prof[k + 1]
    face([(xa, DEPTH, za), (xb, DEPTH, zb), (xb, VY1, zb), (xa, VY1, za)], (0, 0, 1), METAL, 1)
face([(x, VY1, z) for x, z in prof], (0, 1, 0), PLAIN, 1)          # tímpano del fondo
for x, nn in ((NV, (1, 0, 0)), (-NV, (-1, 0, 0))):
    face([(x, DEPTH, WT), (x, VY1, WT), (x, VY1, NWT), (x, DEPTH, NWT)], nn, PLAIN, 1)
for x0, x1 in ((NV, XF), (XC, -NV)):                                   # techos planos laterales
    face([(x0, DEPTH, WT), (x1, DEPTH, WT), (x1, 31, WT), (x0, 31, WT)], (0, 0, 1), ROOF, 1)
    face([(x0, 40.5, WT), (x1, 40.5, WT), (x1, VY1, WT), (x0, VY1, WT)], (0, 0, 1), ROOF, 1)
# muros detrás del crucero hasta el fondo (lisos)
for x, nn in ((XF, (1, 0, 0)), (XC, (-1, 0, 0))):
    face([(x, 40.5, 0), (x, VY1, 0), (x, VY1, WT), (x, 40.5, WT)], nn, PLAIN, 1)
face([(XF, VY1, 0), (XC, VY1, 0), (XC, VY1, WT), (XF, VY1, WT)], (0, 1, 0), PLAIN, 1)

# crucero: muro hasta CZ y remate redondeado (como en la vista de Fuerte Independencia)
CY0, CY1, CXF, CXC, CZ, CTOP, CR = 31.0, 40.5, 13.9, -15.1, 9.9, 11.6, 1.1
def cap_outline():
    pts = [(CY0, 0), (CY1, 0), (CY1, CZ)]
    for k in range(5):
        a = k / 4 * math.pi / 2
        pts.append((CY1 - CR + CR * math.cos(a), CTOP - CR + CR * math.sin(a)))
    for k in range(5):
        a = math.pi / 2 + k / 4 * math.pi / 2
        pts.append((CY0 + CR + CR * math.cos(a), CTOP - CR + CR * math.sin(a)))
    pts.append((CY0, CZ))
    return pts
OL = cap_outline()
face([(CXF, y, z) for y, z in OL], (1, 0, 0), wallmap(1, 'y', CY0, CY1, 1034, 1268, 0, CTOP, 655, 378), 1)
face([(CXC, y, z) for y, z in OL], (-1, 0, 0), wallmap(2, 'y', CY0, CY1, 575, 305, 0, CTOP, 870, 548), 2)
top = OL[2:]                                      # borde superior completo (de CY1 a CY0, bajando hasta CZ)
for k in range(len(top) - 1):
    (ya, za), (yb, zb) = top[k], top[k + 1]
    face([(CXC, ya, za), (CXF, ya, za), (CXF, yb, zb), (CXC, yb, zb)], (0, (ya + yb) / 2 - (CY0 + CY1) / 2, 1), ROOF, 1)
face([(XF, CY0, 0), (CXF, CY0, 0), (CXF, CY0, CZ), (XF, CY0, CZ)], (0, -1, 0), wallmap(1, 'x', XF, CXF, 995, 1060, 0, CZ, 655, 430), 1)
face([(CXC, CY0, 0), (XC, CY0, 0), (XC, CY0, CZ), (CXC, CY0, CZ)], (0, -1, 0), PLAIN, 1)
face([(CXC, CY1, 0), (CXF, CY1, 0), (CXF, CY1, CZ), (CXC, CY1, CZ)], (0, 1, 0), PLAIN, 1)

# casa parroquial (una planta con balaustrada) sobre Fuerte Independencia
PX0, PX1, PY0, PY1, PZ = 0.7, 8.9, 40.5, 72.0, 7.4
face([(PX1, PY0, 0), (PX1, PY1, 0), (PX1, PY1, PZ), (PX1, PY0, PZ)], (1, 0, 0), wallmap(1, 'y', PY0, PY1, 1318, 1940, 0, PZ, 655, 452), 1)
face([(PX0, PY1, 0), (PX1, PY1, 0), (PX1, PY1, PZ), (PX0, PY1, PZ)], (0, 1, 0), PLAIN, 1)
face([(PX0, PY0, 0), (PX0, PY1, 0), (PX0, PY1, PZ), (PX0, PY0, PZ)], (-1, 0, 0), PLAIN, 1)
face([(PX0, PY0, PZ - 0.9), (PX1, PY0, PZ - 0.9), (PX1, PY1, PZ - 0.9), (PX0, PY1, PZ - 0.9)], (0, 0, 1), STONE, 0)
# anexos del fondo (lado colegio)
AZ = 5.0
for (x0, x1, y0, y1) in ((-11.8, 0.7, 44.5, 72.0), (-16.3, -10.3, 54.2, 71.0)):
    face([(x0, y0, 0), (x0, y1, 0), (x0, y1, AZ), (x0, y0, AZ)], (-1, 0, 0), wallmap(2, 'y', y0, y1, 295, 100, 0, AZ, 870, 728), 2)
    face([(x0, y1, 0), (x1, y1, 0), (x1, y1, AZ), (x0, y1, AZ)], (0, 1, 0), PLAIN, 1)
    face([(x0, y0, AZ), (x1, y0, AZ), (x1, y1, AZ), (x0, y1, AZ)], (0, 0, 1), STONE, 0)
face([(-16.3, 54.2, 0), (-11.8, 54.2, 0), (-11.8, 54.2, AZ), (-16.3, 54.2, AZ)], (0, -1, 0), PLAIN, 1)


def build():
    col = bpy.data.collections.get("Iglesia2") or bpy.data.collections.new("Iglesia2")
    if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)
    old = bpy.data.objects.get("iglesia2")
    if old: bpy.data.objects.remove(old, do_unlink=True)
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
    for pts, uvs, mat in FACES:
        try: f = bm.faces.new([bm.verts.new(p) for p in pts])
        except ValueError: continue
        f.material_index = mat
        for lp, uv in zip(f.loops, uvs): lp[uvl].uv = uv
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.0005)
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new("iglesia2"); bm.to_mesh(me); bm.free(); me.validate(clean_customdata=False)
    ob = bpy.data.objects.new("iglesia2", me); col.objects.link(ob)
    raw = [bpy.data.images.load(p, check_existing=True) for p in IMGS]
    arrs, srcs = [], []
    for k, im in enumerate(raw):
        a = np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)[::-1].copy()
        ok = a[..., 3] > 0.98
        er = ok.copy()                                   # se come 2 px del borde (el halo de color)
        for _ in range(2):
            er = er & np.roll(er, 1, 0) & np.roll(er, -1, 0) & np.roll(er, 1, 1) & np.roll(er, -1, 1)
        rgb = a[..., :3].copy(); okm = er
        for _ in range(24):                              # y lo rellena con el color de al lado
            if okm.all(): break
            acc = np.zeros_like(rgb); cnt = np.zeros(okm.shape, np.float32)
            for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
                m = np.roll(okm, sh, ax); acc += np.roll(rgb, sh, ax) * m[..., None]; cnt += m
            fill = (~okm) & (cnt > 0)
            rgb[fill] = acc[fill] / cnt[fill][:, None]; okm = okm | fill
        rgb[~okm] = np.median(rgb[er], axis=0)
        a = np.concatenate([rgb, np.ones(okm.shape + (1,), np.float32)], axis=2)
        arrs.append(a)
        name = "ig2_limpia_%d" % k
        ci = bpy.data.images.get(name)
        if ci and tuple(ci.size) != tuple(im.size): bpy.data.images.remove(ci); ci = None
        ci = ci or bpy.data.images.new(name, im.size[0], im.size[1])
        ci.pixels.foreach_set(a[::-1].ravel()); ci.filepath_raw = IMGS[k].replace(".png", "_limpia.png"); ci.file_format = 'PNG'; ci.save()
        srcs.append(ci)
    tiles = []
    for tl in TILE_IMGS:
        i, x0, y0, x1, y1 = tl.src
        c = arrs[i][y0:y1, x0:x1, :3]
        if tl.smooth:
            rng = np.random.default_rng(5)
            def nz(cell, n=128):
                g = rng.random((n // cell + 1, n // cell + 1)).astype(np.float32); g[-1] = g[0]; g[:, -1] = g[:, 0]
                yy = np.arange(n) / cell; y0_ = yy.astype(int); fy = (yy - y0_)[:, None]; fx = (yy - y0_)[None, :]
                return (g[y0_][:, y0_] * (1 - fx) * (1 - fy) + g[y0_][:, y0_ + 1] * fx * (1 - fy) + g[y0_ + 1][:, y0_] * (1 - fx) * fy + g[y0_ + 1][:, y0_ + 1] * fx * fy)
            base = np.array(tl.color, np.float32) if tl.color else np.median(c.reshape(-1, 3), axis=0)
            v = 0.5 * nz(32) + 0.3 * nz(16) + 0.2 * nz(4)
            c = np.clip(base[None, None, :] * (0.9 + 0.2 * v[..., None]), 0, 1)
            c = np.concatenate([c, c[:, ::-1]], axis=1); c = np.concatenate([c, c[::-1]], axis=0)
        else:
            c = np.concatenate([c, c[:, ::-1]], axis=1); c = np.concatenate([c, c[::-1]], axis=0)
        c = c.astype(np.float32); h, w = c.shape[:2]
        im = bpy.data.images.get("ig2_" + tl.name)
        if im and tuple(im.size) != (w, h): bpy.data.images.remove(im); im = None
        im = im or bpy.data.images.new("ig2_" + tl.name, w, h)
        im.pixels.foreach_set(np.concatenate([c[::-1], np.ones((h, w, 1), np.float32)], axis=2).ravel())
        im.filepath_raw = DIR + "\\tile_%s.png" % tl.name; im.file_format = 'PNG'; im.save()
        tiles.append(im)
    for k, path in enumerate(IMGS + [None] * len(TILE_IMGS)):
        name = "iglesia2_%d" % k
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
        o = nt.nodes.new("ShaderNodeOutputMaterial"); b = nt.nodes.new("ShaderNodeBsdfPrincipled"); t = nt.nodes.new("ShaderNodeTexImage")
        if path: t.image = srcs[k]; t.extension = 'EXTEND'
        else: t.image = tiles[k - len(IMGS)]; t.extension = 'REPEAT'
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"]); nt.links.new(b.outputs["BSDF"], o.inputs["Surface"])
        b.inputs["Roughness"].default_value = 1.0
        if "Specular IOR Level" in b.inputs: b.inputs["Specular IOR Level"].default_value = 0.0
        me.materials.append(m)
    return ob

ob = build()
result = {"tris": len(ob.data.polygons), "dims": [round(v, 1) for v in ob.dimensions]}
