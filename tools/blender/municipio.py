# Palacio Municipal de Tandil -> modelo low-poly estilo GTA SA, con elevaciones ortográficas (ChatGPT).
# exec(open(r"F:\Tandil GTA\tools\blender\municipio.py", encoding="utf-8").read())
# m1 = frente, m3 = costado (frente a la izquierda; se usa en los dos costados), m4 = contrafrente.
# (m2, el otro costado, no coincide con la planta de OSM y no se usa.)
# Ejes: X a la derecha mirando el frente, Y hacia el fondo, Z arriba; frente a -Y; origen = centro de
# la línea de fachada (en el juego: modelFit 'exact' + modelOrigin).
import bpy, bmesh, math
import numpy as np
from mathutils import Vector

DIR = r"F:\Tandil GTA\public\models\blender\municipio"
IMGS = [DIR + r"\m1.png", DIR + r"\m3.png", DIR + r"\m4.png", DIR + r"\m2.png"]
DIMS = [(1837, 856), (1774, 887), (1774, 887), (1774, 887)]
OUT = DIR + r"\model.glb"

W2 = 18.25            # medio ancho
HF = 15.15            # cornisa / parapeto
HA = 17.1             # ático central del frente
HR = 14.3             # tramo retirado de los costados (algo más bajo que los pabellones)
RC, YC = 4.0, 30.0    # esquinas redondeadas de atrás (radio, desde dónde)
YB = YC + RC          # contrafrente
XR = 15.1             # cara del tramo retirado
YR0, YR1 = 9.8, 21.8  # tramo retirado (a lo largo)

# ---- frente (m1): 47,3 px/m, vereda y=827, borde izquierdo x=55
S1, G1, X1 = 47.3, 827, 55
fpx = lambda x: X1 + (x + W2) * S1
fpy = lambda z: G1 - z * S1

def uvi(i, px, py):
    w, h = DIMS[i]
    return (min(max(px, 1.5), w - 1.5) / w, 1 - min(max(py, 1.5), h - 1.5) / h)

def interp(v, xs, ys):
    for k in range(len(xs) - 1):
        a, b = xs[k], xs[k + 1]
        if (a <= v <= b) or (a >= v >= b):
            t = (v - a) / (b - a) if b != a else 0
            return ys[k] + t * (ys[k + 1] - ys[k])
    return ys[0] if abs(v - xs[0]) < abs(v - xs[-1]) else ys[-1]

FACES = []
def normal_of(pts):
    a, b, c = (Vector(p) for p in pts[:3])
    n = (b - a).cross(c - a)
    if n.length < 1e-9 and len(pts) > 3: n = (c - a).cross(Vector(pts[3]) - a)
    return n.normalized() if n.length > 1e-9 else Vector((0, 0, 1))

TILES = []
class Tile:
    def __init__(self, name, i, x0, y0, x1, y1, size, color=None, var=0.2, fine=0.2, raw=False):
        self.name, self.src, self.size, self.color = name, (i, x0, y0, x1, y1), size, color
        self.var, self.fine, self.raw = var, fine, raw
        self.mat = 4 + len(TILES); TILES.append(self)
    def __call__(self, p, n):
        ax = max(range(3), key=lambda k: abs(n[k]))
        a, b = ((p.y, p.z), (p.x, p.z), (p.x, p.y))[ax]
        return (a / self.size, b / self.size)
STONE = Tile("piedra", 0, 120, 600, 220, 650, 3.0)                    # revoque/piedra del frente (liso)
ROOF = Tile("techo", 0, 120, 600, 220, 650, 5.0, color=(0.47, 0.47, 0.45))
GRANITE = Tile("granito", 0, 300, 760, 420, 815, 2.2, raw=True)                 # zócalo gris del frente
PAVE = Tile("vereda", 0, 0, 0, 1, 1, 2.0, color=(0.86, 0.85, 0.81), var=0.08, fine=0.1)
GRASS = Tile("pasto", 0, 0, 0, 1, 1, 3.0, color=(0.29, 0.40, 0.20), var=0.3, fine=0.45)
HEDGE = Tile("ligustro", 0, 0, 0, 1, 1, 1.2, color=(0.22, 0.37, 0.15), var=0.55, fine=0.7)
MULCH = Tile("tierra", 0, 0, 0, 1, 1, 2.0, color=(0.27, 0.21, 0.15), var=0.3, fine=0.5)
DARK = Tile("metal", 0, 0, 0, 1, 1, 1.0, color=(0.18, 0.17, 0.15), var=0.1, fine=0.1)
GOLD = Tile("dorado", 0, 0, 0, 1, 1, 1.0, color=(0.55, 0.45, 0.26), var=0.2, fine=0.2)
SKY = Tile("celeste", 0, 0, 0, 1, 1, 1.0, color=(0.45, 0.68, 0.88), var=0.05, fine=0.0)
GRAVEL = Tile("canto", 0, 0, 0, 1, 1, 2.0, color=(0.60, 0.50, 0.41), var=0.35, fine=0.75)   # canto rodado del patio
OCHRE = Tile("ocre", 0, 0, 0, 1, 1, 1.5, color=(0.80, 0.68, 0.48), var=0.12, fine=0.2)      # pedestales y borde de la pileta
WATER = Tile("agua", 0, 0, 0, 1, 1, 3.0, color=(0.12, 0.42, 0.78), var=0.15, fine=0.1)
URN = Tile("terracota", 0, 0, 0, 1, 1, 1.0, color=(0.50, 0.20, 0.13), var=0.2, fine=0.3)
WHITE = Tile("marmol", 0, 0, 0, 1, 1, 1.0, color=(0.88, 0.87, 0.84), var=0.08, fine=0.15)
CYPRESS = Tile("tuya", 0, 0, 0, 1, 1, 1.5, color=(0.15, 0.27, 0.12), var=0.6, fine=0.75)

def face(pts, want, uvf, mat=0):
    pts = [tuple(p) for p in pts]
    if normal_of(pts).dot(Vector(want)) < 0: pts = pts[::-1]
    n = normal_of(pts)
    if isinstance(uvf, Tile): mat = uvf.mat
    mat = getattr(uvf, 'mat', mat)
    FACES.append((pts, [uvf(Vector(p), n) for p in pts], mat))

def front(p, n):                       # proyección del frente; cantos: columna/fila de al lado
    e = 0.03
    if n.y < -0.3 or n.y > 0.6: return uvi(0, fpx(p.x), fpy(p.z))
    if abs(n.x) >= abs(n.z): return uvi(0, fpx(p.x - n.x * e), fpy(p.z))
    return uvi(0, fpx(p.x), fpy(p.z - n.z * e))

# costado (m3, frente a la izquierda): tramo a lo largo Y -> px; alturas por tramo
SIDE_Y = [0.0, YR0, YR1, YC, YB]
SIDE_PX = [160, 568, 1118, 1490, 1703]
def side(p, n, top_py=71, top_z=HF):
    px = interp(p.y, SIDE_Y, SIDE_PX)
    return uvi(1, px, 807 - p.z / top_z * (807 - top_py))
def side_rec(p, n): return side(p, n, 151, HR)
# contrafrente (m4): X -> px (mirando desde atrás, +X queda a la izquierda)
BACK_X = [W2, W2 - RC, -(W2 - RC), -W2]
BACK_PX = [53, 417, 1357, 1721]
def back(p, n): return uvi(2, interp(p.x, BACK_X, BACK_PX), 834 - p.z / HF * (834 - 98))
side.mat = side_rec.mat = 1; back.mat = 2       # cada vista con su imagen

def box(x0, x1, y0, y1, z0, z1, uvf, skip=()):
    F = {'-y': ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)),
         '+y': ([(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], (0, 1, 0)),
         '-x': ([(x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)], (-1, 0, 0)),
         '+x': ([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], (1, 0, 0)),
         '+z': ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1)),
         '-z': ([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], (0, 0, -1))}
    for k, (pts, nn) in F.items():
        if k not in skip: face(pts, nn, uvf)

def column(cx, cy, r, z0, z1, uvf, sides=8):
    P = [(cx + r * math.cos(2 * math.pi * k / sides), cy + r * math.sin(2 * math.pi * k / sides)) for k in range(sides)]
    for k in range(sides):
        a, b = P[k], P[(k + 1) % sides]
        face([(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], ((a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cy, 0), uvf)

# ================= RELIEVE EN ESPACIO DE IMAGEN =================
# Cada fachada se describe en px de su imagen: paño (offset 0), salientes (+) y huecos (-).
# W(px, py, off) da el punto 3D; la UV es directamente (px, py) de la imagen.
def relief(img, u0, u1, vt, vb, EL, W, nrm, udir):
    nrm, udir = Vector(nrm), Vector(udir)
    xs = sorted({min(max(v, u0), u1) for e in EL for v in e[:2]} | {u0, u1})
    ys = sorted({min(max(v, vt), vb) for e in EL for v in e[2:4]} | {vt, vb})
    def off(cx, cy):
        o = 0.0
        for e in EL:
            if e[0] <= cx <= e[1] and e[2] <= cy <= e[3]: o = e[4]
        return o
    nx, ny = len(xs) - 1, len(ys) - 1
    F = [[off((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2) for j in range(ny)] for i in range(nx)]
    def add(pts_img, want, sample=None):
        pts = [W(px, py, o) for px, py, o in pts_img]
        uvs = [uvi(img, *(sample(px, py) if sample else (px, py))) for px, py, o in pts_img]
        if normal_of(pts).dot(Vector(want)) < 0: pts, uvs = pts[::-1], uvs[::-1]
        FACES.append((pts, uvs, img))
    used = [[False] * ny for _ in range(nx)]
    for j in range(ny):
        for i in range(nx):
            if used[i][j]: continue
            o = F[i][j]; k = i
            while k + 1 < nx and not used[k + 1][j] and F[k + 1][j] == o: k += 1
            m = j
            while m + 1 < ny and all(not used[c][m + 1] and F[c][m + 1] == o for c in range(i, k + 1)): m += 1
            for c in range(i, k + 1):
                for r in range(j, m + 1): used[c][r] = True
            add([(xs[i], ys[m + 1], o), (xs[k + 1], ys[m + 1], o), (xs[k + 1], ys[j], o), (xs[i], ys[j], o)], nrm)
    for i in range(nx + 1):                      # costados entre columnas (filas seguidas iguales: una sola cara)
        px = xs[i]; j = 0
        while j < ny:
            a = F[i - 1][j] if i > 0 else 0.0; b = F[i][j] if i < nx else 0.0
            if a == b or (i == 0 and b <= 0) or (i == nx and a <= 0): j += 1; continue
            k = j
            while k + 1 < ny and (F[i - 1][k + 1] if i > 0 else 0.0) == a and (F[i][k + 1] if i < nx else 0.0) == b: k += 1
            sgn = 1 if a > b else -1
            add([(px, ys[k + 1], a), (px, ys[k + 1], b), (px, ys[j], b), (px, ys[j], a)], udir * sgn,
                lambda x, y, d=sgn: (x - d * 1.5, y))
            j = k + 1
    for j in range(ny + 1):                      # techitos / bajos (columnas seguidas iguales: una sola cara)
        py = ys[j]; i = 0
        while i < nx:
            up = F[i][j - 1] if j > 0 else 0.0; lo = F[i][j] if j < ny else 0.0
            if up == lo or (j == 0 and lo <= 0) or (j == ny and up <= 0): i += 1; continue
            k = i
            while k + 1 < nx and (F[k + 1][j - 1] if j > 0 else 0.0) == up and (F[k + 1][j] if j < ny else 0.0) == lo: k += 1
            dn = up > lo
            add([(xs[i], py, up), (xs[k + 1], py, up), (xs[k + 1], py, lo), (xs[i], py, lo)], (0, 0, -1 if dn else 1),
                lambda x, y, d=dn: (x, y - 1.5 if d else y + 1.5))
            i = k + 1

def arch(img, x0, x1, ytop, fo, ro, W, segs=4):
    """enjutas + intradós de un vano con arco (en px de la imagen)"""
    cx, r = (x0 + x1) / 2, (x1 - x0) / 2
    yc = ytop + r
    arc = [(cx - r * math.cos(math.pi * k / segs), yc - r * math.sin(math.pi * k / segs)) for k in range(segs + 1)]
    h = segs // 2
    def add(pts_img, want):
        pts = [W(px, py, o) for px, py, o in pts_img]; uvs = [uvi(img, px, py) for px, py, o in pts_img]
        if normal_of(pts).dot(Vector(want)) < 0: pts, uvs = pts[::-1], uvs[::-1]
        FACES.append((pts, uvs, img))
    nrm = Vector(W(cx, yc, 1.0)) - Vector(W(cx, yc, 0.0))
    add([(x0, ytop, fo)] + [(x, y, fo) for x, y in arc[:h + 1]], nrm)
    add([(x, y, fo) for x, y in arc[h:]] + [(x1, ytop, fo)], nrm)
    c = Vector(W(cx, yc, fo))
    for k in range(segs):
        (xa, ya), (xb, yb) = arc[k], arc[k + 1]
        m = (Vector(W(xa, ya, fo)) + Vector(W(xb, yb, fo))) / 2
        add([(xa, ya, fo), (xb, yb, fo), (xb, yb, ro), (xa, ya, ro)], c - m)

# ================= FRENTE (m1) =================
g1 = 1.837
WF = lambda px, py, o: ((px - X1) / S1 - W2, -o, (G1 - py) / S1)
def gr(*v): return [x * g1 for x in v]
ELF = []
for a, b in ((30, 382), (618, 970)): ELF += [(*gr(a, b, 85, 100), 0.4)]   # cornisa principal (cortada en el ático: el reloj queda entero)
for a, b in ((30, 382), (618, 970)): ELF += [(*gr(a, b, 268, 292), 0.3)]  # cornisa intermedia
ELF += [(55, 1782, *gr(405, 450), 0.2)]                                  # zócalo
UPW = [(113, 153), (202, 241), (287, 326)]
LOW = [(110, 155), (198, 243), (283, 328)]
for a, b in UPW + [(1000 - b, 1000 - a) for a, b in UPW]:
    ELF += [(*gr(a, b, 170, 253), -0.25)]
for a, b in ((100, 338), (662, 900)): ELF += [(*gr(a, b, 253, 268), 0.2)]   # balaustradas (una por lado)
for a, b in LOW + [(1000 - b, 1000 - a) for a, b in LOW]:
    ELF += [(*gr(a, b, 310, 398), -0.25)]
ELF += [(*gr(472, 528, 145, 225), -0.25), (*gr(472, 528, 325, 420), -0.5)]        # ventana central, puerta
relief(0, 55, 1782, fpy(HF), G1, ELF, WF, (0, -1, 0), (1, 0, 0))
for a, b in LOW + [(1000 - b, 1000 - a) for a, b in LOW]:
    arch(0, a * g1, b * g1, 310 * g1, 0.0, -0.25, WF)
arch(0, 472 * g1, 528 * g1, 145 * g1, 0.0, -0.25, WF)
ax_l, ax_r = (382 * g1 - X1) / S1 - W2, (618 * g1 - X1) / S1 - W2       # ático
face([(ax_l, 0, HF), (ax_r, 0, HF), (ax_r, 0, HA), (ax_l, 0, HA)], (0, -1, 0), front)
def attic_uv(p, n):
    if abs(n.x) > 0.5: return uvi(0, fpx(ax_l) + 6 + p.y / 6.0 * 40, fpy(p.z))        # franja de piedra del ático
    if n.z > 0.5: return uvi(0, fpx(ax_l) + 20 + (p.x - ax_l) * 3, fpy(HA) + 6 + p.y * 2)
    return uvi(0, fpx(ax_l) + 20 + (p.x - ax_l) / (ax_r - ax_l) * 380, fpy(p.z))
box(ax_l, ax_r, 0, 6.0, HF, HA, attic_uv, skip=('-y', '-z'))
# pórtico profundo (3,6 m) con plataforma, escalinata al frente y rampas a los costados (fotos reales)
PD, PZ = 3.6, 1.1
zb = (G1 - 290 * g1) / S1                                        # piso del balcón (6,2 m)
box(-4.75, 4.75, -PD, 0, 0, PZ, GRANITE, skip=('+y', '+z', '-z'))
face([(-4.75, -PD, PZ), (4.75, -PD, PZ), (4.75, 0, PZ), (-4.75, 0, PZ)], (0, 0, 1), PAVE)
NST = 6
for k in range(NST):                                             # escalinata (de abajo hacia arriba)
    y0 = -PD - 0.36 * (NST - k); z1 = PZ * (k + 1) / NST
    box(-3.4, 3.4, y0, y0 + 0.36, 0, z1, GRANITE, skip=('+y', '-z', '+z'))
    face([(-3.4, y0, z1), (3.4, y0, z1), (3.4, y0 + 0.36, z1), (-3.4, y0 + 0.36, z1)], (0, 0, 1), PAVE)
for xg in (404, 433, 567, 596):                                  # 4 columnas al frente del pórtico
    column((xg * g1 - X1) / S1 - W2, -PD + 0.45, 0.33, PZ, zb - 0.9, front, sides=6)
box(-4.9, 4.9, -PD - 0.15, 0, zb - 0.9, zb, front, skip=('+y',))           # entablamento
box(-4.9, 4.9, -PD - 0.25, 0, zb, zb + 0.45, front, skip=('+y',))          # piso del balcón
bz1 = (G1 - 225 * g1) / S1
def rail_uv(p, n):
    if abs(n.x) > 0.5: return uvi(0, fpx(-4.4 + (p.y + PD) / PD * 3.2), fpy(p.z))
    return front(p, n)
box(-4.7, 4.7, -PD - 0.15, -PD + 0.1, zb + 0.45, bz1, rail_uv, skip=('-z',))
for sx in (-1, 1):
    box(sx * 4.7 - 0.12, sx * 4.7 + 0.12, -PD + 0.1, 0, zb + 0.45, bz1, rail_uv, skip=('-z',))
# rampas pegadas a la fachada (suben desde los costados hasta la plataforma)
RW, RX = 2.4, 13.0
for sx in (-1, 1):
    a, b = sx * 4.75, sx * RX
    face([(a, -RW, PZ), (b, -RW, 0), (b, 0, 0), (a, 0, PZ)], (0, 0, 1), PAVE)
    face([(a, -RW, 0), (b, -RW, 0), (a, -RW, PZ)], (0, -1, 0), GRANITE)
    face([(a, -PD, 0), (a, -RW, 0), (a, -RW, PZ), (a, -PD, PZ)], (sx, 0, 0), GRANITE)
# canteros curvos con arbustos delante de las rampas, y faroles en las puntas
def half_dome(cx, cy, z0, r, h, uvf, segs=6):
    ring = [(cx + r * math.cos(2 * math.pi * k / segs), cy + r * math.sin(2 * math.pi * k / segs)) for k in range(segs)]
    mid = [(cx + 0.7 * r * math.cos(2 * math.pi * (k + 0.5) / segs), cy + 0.7 * r * math.sin(2 * math.pi * (k + 0.5) / segs)) for k in range(segs)]
    for k in range(segs):
        a, b, m = ring[k], ring[(k + 1) % segs], mid[k]
        face([(a[0], a[1], z0), (b[0], b[1], z0), (m[0], m[1], z0 + h * 0.75)], (a[0] + b[0] - 2 * cx, a[1] + b[1] - 2 * cy, 0.5), uvf)
        m2 = mid[(k + 1) % segs]
        face([(b[0], b[1], z0), (m2[0], m2[1], z0 + h * 0.75), (m[0], m[1], z0 + h * 0.75)], (b[0] - cx, b[1] - cy, 0.7), uvf)
    face([(m[0], m[1], z0 + h * 0.75) for m in mid], (0, 0, 1), uvf)
for sx in (-1, 1):
    cx, cy, rx, ry, NA = sx * 8.6, -RW, 3.9, 3.2, 8
    arc = [(cx + rx * math.cos(math.pi + math.pi * k / NA), cy + ry * math.sin(math.pi + math.pi * k / NA)) for k in range(NA + 1)]
    for k in range(NA):                                        # cordón de granito
        (xa, ya), (xb, yb) = arc[k], arc[k + 1]
        face([(xa, ya, 0), (xb, yb, 0), (xb, yb, 0.45), (xa, ya, 0.45)], (xa + xb - 2 * cx, ya + yb - 2 * cy, 0), GRANITE)
    face([(x, y, 0.4) for x, y in arc], (0, 0, 1), MULCH)
    for t in (0.2, 0.4, 0.6, 0.8):
        a = math.pi + math.pi * t
        half_dome(cx + rx * 0.62 * math.cos(a), cy + ry * 0.62 * math.sin(a), 0.4, 0.55, 0.9, HEDGE)
    lx, ly = sx * (RX + 0.4), -RW - 0.3                         # farol
    column(lx, ly, 0.38, 0, 0.9, GRANITE, sides=6)
    column(lx, ly, 0.09, 0.9, 4.0, DARK, sides=4)
    half_dome(lx, ly, 3.9, 0.35, 0.6, PAVE, segs=4)

# ================= COSTADOS: pabellón + tramo retirado con balcón + pabellón (imagen m2) =================
# m2 (costado, frente a la derecha): pabellón con columnas y balcón (grilla x 145-495) y tramo del
# medio con ventanas y balcón corrido (x 500-905). Igual que las fotos reales de los dos costados.
g2 = 1.774
def g(*v): return [x * g2 for x in v]
# alturas por tramos: vereda, piso del balcón (= baranda del frente, 7,08 m), cornisa y remate
zp = lambda py: interp(py / g2, [10, 100, 290, 455], [HF, 13.6, 7.08, 0.0])
zm = lambda py: interp(py / g2, [28, 100, 290, 455], [HR, 13.3, 7.08, 0.0])
pyz = lambda z: g2 * interp(z, [0.0, 7.08, 13.6, HF], [455, 290, 100, 10])
PAV = [(0, 9999, *g(60, 100), 0.35), (0, 9999, *g(445, 480), 0.15),
       (*g(293, 345, 165, 262), -0.25), (*g(248, 375, 262, 290), 0.35), (*g(293, 345, 335, 440), -0.25)]
MID = [(0, 9999, *g(75, 100), 0.3), (0, 9999, *g(445, 480), 0.15), (*g(505, 735, 262, 290), 0.3)]
MIDW = [(530, 580), (652, 700), (792, 838)]
for a, b in MIDW: MID += [(*g(a, b, 168, 262), -0.25), (*g(a, b, 337, 440), -0.25)]
SEC = [  # (Y0, Y1, px en Y0, px en Y1 (grilla), base X, z(py), top py, elementos, arcos (x0, x1, ytop))
    (0.0, YR0, 482, 158, W2, zp, 18, PAV, [(293, 345, 335)]),
    (YR0, YR1, 900, 505, XR, zm, 50, MID, [(a, b, 337) for a, b in MIDW]),
    (YR1, YC, 470, 170, W2, zp, 18, PAV, [(293, 345, 335)]),
]
for sgn in (1, -1):
    for y0, y1, pa, pb, bx, zf, top, EL, arcs in SEC:
        pa2, pb2 = pa * g2, pb * g2
        Wf = (lambda y0=y0, y1=y1, pa2=pa2, pb2=pb2, bx=bx, zf=zf, sgn=sgn:
              (lambda px, py, o: (sgn * (bx + o), y0 + (px - pa2) / (pb2 - pa2) * (y1 - y0), zf(py))))()
        relief(3, pb2, pa2, top, 807, EL, Wf, (sgn, 0, 0), (0, -1, 0))
        for a, b, t in arcs: arch(3, a * g2, b * g2, t * g2, 0.0, -0.25, Wf, segs=3)
    XRs, X = sgn * XR, sgn * W2
    # franja alta sobre el tramo retirado (de HR a HF): el ático del pabellón
    face([(XRs, YR0, HR), (XRs, YR1, HR), (XRs, YR1, HF), (XRs, YR0, HF)], (sgn, 0, 0),
         lambda p, n: uvi(3, (200 + (p.y - YR0) / (YR1 - YR0) * 260) * g2, pyz(p.z)), 3)
    # vueltas del retiro (3,1 m): pilastra almohadillada del pabellón (grilla x 432-495)
    for yy, nn in ((YR0, (0, 1, 0)), (YR1, (0, -1, 0))):
        face([(XRs, yy, 0), (X, yy, 0), (X, yy, HF), (XRs, yy, HF)], nn,
             lambda p, n: uvi(3, (432 + (abs(p.x) - XR) / (W2 - XR) * 63) * g2, pyz(p.z)), 3)
    # esquina redondeada: una sola imagen (la esquina del contrafrente), estirada por largo de arco
    cxr = sgn * (W2 - RC); NS = 6
    pts = [(cxr + sgn * RC * math.cos(a), YC + RC * math.sin(a)) for a in (math.pi / 2 * k / NS for k in range(NS + 1))]
    p0, p1 = (53, 417) if sgn > 0 else (1721, 1357)
    for k in range(NS):
        (xa, ya), (xb, yb) = pts[k], pts[k + 1]
        ua, ub = p0 + (p1 - p0) * k / NS, p0 + (p1 - p0) * (k + 1) / NS
        q = [(xa, ya, 0), (xb, yb, 0), (xb, yb, HF), (xa, ya, HF)]
        uv = [uvi(2, ua, 834), uvi(2, ub, 834), uvi(2, ub, 98), uvi(2, ua, 98)]
        if normal_of(q).dot(Vector(((xa + xb) / 2 - cxr, (ya + yb) / 2 - YC, 0))) < 0: q, uv = q[::-1], uv[::-1]
        FACES.append((q, uv, 2))
# contrafrente
face([(W2 - RC, YB, 0), (-(W2 - RC), YB, 0), (-(W2 - RC), YB, HF), (W2 - RC, YB, HF)], (0, 1, 0), back)

# ================= JARDÍN del costado izquierdo (según fotos: caminito junto al edificio,
# cantero de ~6 m con borde de ligustro bajo, plantas recortadas chicas, reloj de pie y mástil) =================
PX0 = -W2 - 1.35                                              # caminito de baldosas junto al zócalo
face([(PX0, 0.0, 0.03), (-W2, 0.0, 0.03), (-W2, YR0, 0.03), (-XR, YR0, 0.03), (-XR, YR1, 0.03), (-W2, YR1, 0.03), (-W2, 31.0, 0.03), (PX0, 31.0, 0.03)], (0, 0, 1), PAVE)
GX0, GX1, GY0, GY1 = PX0 - 6.0, PX0, 0.0, 30.5
ZG = 0.19   # en el juego la vereda/lote está a 0,16 m: el pasto va apenas arriba para que se vea
face([(GX0, GY0, ZG), (GX1, GY0, ZG), (GX1, GY1, ZG), (GX0, GY1, ZG)], (0, 0, 1), GRASS)
def hedge(x0, x1, y0, y1, h=0.55):
    box(x0, x1, y0, y1, 0, h, HEDGE, skip=('-z',))
T = 0.4
hedge(GX0, GX0 + T, GY0, GY1)                                 # cuatro bordes bajos
hedge(GX1 - T, GX1, GY0, GY1)
hedge(GX0 + T, GX1 - T, GY0, GY0 + T)
hedge(GX0 + T, GX1 - T, GY1 - T, GY1)
gcx = (GX0 + GX1) / 2
def topiary(cx, cy):                                          # bola de ligustro con conito arriba (~1,1 m)
    half_dome(cx, cy, 0.05, 0.55, 0.55, HEDGE)
    ring = [(cx + 0.28 * math.cos(2 * math.pi * k / 6), cy + 0.28 * math.sin(2 * math.pi * k / 6)) for k in range(6)]
    for k in range(6):
        a, b = ring[k], ring[(k + 1) % 6]
        face([(a[0], a[1], 0.4), (b[0], b[1], 0.4), (cx, cy, 1.15)], (a[0] + b[0] - 2 * cx, a[1] + b[1] - 2 * cy, 0.4), HEDGE)
for yy in (5.0, 16.0, 25.0):
    topiary(gcx, yy)
for yy in (9.5, 21.0):                                        # matas bajas redondas
    half_dome(gcx - 1.6, yy, 0.05, 0.45, 0.5, HEDGE); half_dome(gcx + 1.6, yy, 0.05, 0.45, 0.5, HEDGE)
# reloj de pie dentro del cantero (esfera = el reloj del edificio)
cxk, cyk = gcx, 11.5
column(cxk, cyk, 0.35, 0.05, 0.45, GRANITE, sides=6)
column(cxk, cyk, 0.08, 0.45, 3.0, DARK, sides=4)
def clock_uv(p, n):
    if abs(n.y) > 0.5:
        u = (p.x - (cxk - 0.35)) / 0.7; v = (p.z - 3.0) / 0.7
        return uvi(0, 880 + u * 76, 198 - v * 76)
    return uvi(0, 905, 205)
clock_uv.mat = 0
box(cxk - 0.35, cxk + 0.35, cyk - 0.12, cyk + 0.12, 3.0, 3.7, clock_uv)
# mástil en la esquina del frente: base redonda escalonada, pie dorado, palo blanco y bandera
fx, fy = GX0 + 0.2, GY0 - 1.4
for k, (r, h) in enumerate(((1.3, 0.22), (1.0, 0.44), (0.7, 0.66))):
    column(fx, fy, r, 0, h, GRANITE, sides=8)
column(fx, fy, 0.32, 0.66, 2.6, GOLD, sides=6)
column(fx, fy, 0.09, 2.6, 13.0, PAVE, sides=4)
for k, mat in enumerate((SKY, PAVE, SKY)):                    # bandera (celeste, blanca, celeste)
    z1 = 12.8 - k * 0.45
    box(fx + 0.1, fx + 2.1, fy - 0.02, fy + 0.02, z1 - 0.45, z1, mat)

# ================= piezas de jardín (pedestales, estatuas, faroles bajos, urnas, tuyas, bancos) =================
def prism(cx, cy, r, z0, z1, uvf, sides=8, rot=0.0):          # prisma con tapa
    P = [(cx + r * math.cos(rot + 2 * math.pi * k / sides), cy + r * math.sin(rot + 2 * math.pi * k / sides)) for k in range(sides)]
    for k in range(sides):
        a, b = P[k], P[(k + 1) % sides]
        face([(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], ((a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cy, 0), uvf)
    face([(x, y, z1) for x, y in P], (0, 0, 1), uvf)

def lathe(cx, cy, prof, uvf, sides=8, z0=0.0):                # perfil [(radio, z)] de abajo hacia arriba
    rings = [[(cx + r * math.cos(2 * math.pi * k / sides), cy + r * math.sin(2 * math.pi * k / sides), z0 + z) for k in range(sides)] for r, z in prof]
    for j in range(len(prof) - 1):
        A, B = rings[j], rings[j + 1]
        for k in range(sides):
            a0, a1, b0, b1 = A[k], A[(k + 1) % sides], B[k], B[(k + 1) % sides]
            mx, my = (a0[0] + a1[0]) / 2 - cx, (a0[1] + a1[1]) / 2 - cy
            dr = prof[j][0] - prof[j + 1][0]
            if prof[j + 1][0] < 1e-4: face([a0, a1, b0], (mx, my, max(dr, 0.05)), uvf)
            elif prof[j][0] < 1e-4: face([a0, b1, b0], (mx, my, -0.3), uvf)
            else: face([a0, a1, b1, b0], (mx, my, dr * 2), uvf)
    if prof[-1][0] > 1e-4: face(rings[-1], (0, 0, 1), uvf)

def pedestal(cx, cy, s=0.7, h=1.2):                           # pedestal ocre: zócalo, dado y cornisa
    box(cx - s / 2 - 0.12, cx + s / 2 + 0.12, cy - s / 2 - 0.12, cy + s / 2 + 0.12, 0, 0.42, OCHRE, skip=('-z',))
    box(cx - s / 2, cx + s / 2, cy - s / 2, cy + s / 2, 0.42, h, OCHRE, skip=('-z',))
    box(cx - s / 2 - 0.07, cx + s / 2 + 0.07, cy - s / 2 - 0.07, cy + s / 2 + 0.07, h, h + 0.12, OCHRE, skip=('-z',))
    return h + 0.12

def statue(cx, cy):                                           # figura de mármol blanco sobre pedestal ocre
    z = pedestal(cx, cy)
    lathe(cx, cy, [(0.26, 0), (0.27, 0.12), (0.22, 0.6), (0.17, 1.0), (0.2, 1.22), (0.14, 1.36), (0.07, 1.42)], WHITE, sides=7, z0=z)
    lathe(cx, cy, [(0.06, 1.42), (0.12, 1.5), (0.11, 1.66), (0.0, 1.74)], WHITE, sides=6, z0=z)
    box(cx + 0.14, cx + 0.24, cy - 0.06, cy + 0.06, z + 0.75, z + 1.3, WHITE)               # brazo

def bollard(cx, cy):                                          # farol bajo de jardín: poste negro y difusor blanco
    prism(cx, cy, 0.09, 0, 0.62, DARK, sides=6)
    prism(cx, cy, 0.12, 0.62, 0.86, WHITE, sides=6)
    prism(cx, cy, 0.14, 0.86, 0.92, DARK, sides=6)

def urn(cx, cy):                                              # urna de terracota sobre pedestal ocre
    box(cx - 0.42, cx + 0.42, cy - 0.42, cy + 0.42, 0, 0.3, OCHRE, skip=('-z',))
    box(cx - 0.32, cx + 0.32, cy - 0.32, cy + 0.32, 0.3, 0.95, OCHRE, skip=('-z',))
    box(cx - 0.38, cx + 0.38, cy - 0.38, cy + 0.38, 0.95, 1.05, OCHRE, skip=('-z',))
    lathe(cx, cy, [(0.13, 0), (0.2, 0.1), (0.33, 0.38), (0.35, 0.58), (0.24, 0.84), (0.3, 0.92), (0.3, 0.98), (0.16, 1.04), (0.0, 1.16)], URN, sides=8, z0=1.05)

def cypress(cx, cy, hgt, r=0.75):                             # tuya alta y angosta contra el muro
    lathe(cx, cy, [(0.3, 0.1), (r, 0.9), (r * 0.95, hgt * 0.45), (r * 0.6, hgt * 0.8), (0.0, hgt)], CYPRESS, sides=7)

def bench(cx, cy, ang):                                       # banco blanco de hierro (asiento, respaldo y patas)
    ca, sa = math.cos(ang), math.sin(ang)
    def bx(x0, x1, y0, y1, z0, z1):                             # caja en el marco del banco (x a lo largo, y hacia atrás)
        P = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
        Q = [(cx + x * ca - y * sa, cy + x * sa + y * ca) for x, y in P]
        for k in range(4):
            a, b = Q[k], Q[(k + 1) % 4]
            face([(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], ((a[0] + b[0]) / 2 - cx - (x0 + x1) / 2 * ca + (y0 + y1) / 2 * sa,
                 (a[1] + b[1]) / 2 - cy - (x0 + x1) / 2 * sa - (y0 + y1) / 2 * ca, 0), WHITE)
        face([(x, y, z1) for x, y in Q], (0, 0, 1), WHITE)
    bx(-0.75, 0.75, -0.25, 0.25, 0.42, 0.48)
    bx(-0.75, 0.75, 0.22, 0.28, 0.48, 0.95)
    for x in (-0.68, 0.62):
        for y in (-0.22, 0.2): bx(x, x + 0.06, y, y + 0.06, 0.0, 0.42)

# ================= JARDÍN del otro costado (fotos: césped con cercos de ligustro, conos recortados,
# estatuas en pedestales ocres, escultura de pájaro y faroles bajos; caminito de baldosas junto al zócalo) =================
SX0, SX1, SY0, SY1 = W2 + 1.5, 27.0, 1.0, 33.0
face([(W2, -1.0, ZG - 0.005), (SX0, -1.0, ZG - 0.005), (SX0, SY1 + 1.0, ZG - 0.005), (W2, SY1 + 1.0, ZG - 0.005)], (0, 0, 1), PAVE)
face([(SX0, SY0, ZG), (SX1, SY0, ZG), (SX1, SY1, ZG), (SX0, SY1, ZG)], (0, 0, 1), GRASS)
hedge(SX1 - T, SX1, SY0, SY1, 0.7)                            # cerco del lado de afuera, más alto
hedge(SX0, SX1 - T, SY0, SY0 + T, 0.6)
hedge(SX0, SX1 - T, SY1 - T, SY1, 0.6)
for y0, y1 in ((SY0 + T, 7.0), (10.0, 16.0), (19.0, 25.0), (28.0, SY1 - T)):   # cerco bajo junto al caminito, con pasos
    hedge(SX0, SX0 + T, y0, y1, 0.5)
scx = (SX0 + SX1) / 2
for y0 in (11.6, 22.4):                                       # cercos transversales con paso al medio
    hedge(SX0 + T, scx - 0.8, y0, y0 + T, 0.55); hedge(scx + 0.8, SX1 - T, y0, y0 + T, 0.55)
for yy in (4.2, 15.0, 26.0, 30.5):
    topiary(scx - 1.9, yy); topiary(scx + 1.9, yy)
for yy in (8.2, 19.0, 26.0):
    half_dome(scx, yy, ZG, 0.6, 0.65, HEDGE)
statue(scx, 6.8)
statue(scx, 29.0)
cbx, cby = scx, 17.2                                          # escultura de pájaro sobre un poste
box(cbx - 0.05, cbx + 0.05, cby - 0.05, cby + 0.05, 0, 1.45, DARK)
lathe(cbx, cby, [(0.0, 1.4), (0.2, 1.5), (0.22, 1.6), (0.0, 1.72)], DARK, sides=6)
face([(cbx - 0.1, cby, 1.6), (cbx - 0.75, cby + 0.15, 1.82), (cbx - 0.4, cby + 0.05, 1.58)], (0, -1, 0.3), DARK)
face([(cbx + 0.1, cby, 1.6), (cbx + 0.75, cby + 0.15, 1.82), (cbx + 0.4, cby + 0.05, 1.58)], (0, -1, 0.3), DARK)
box(cbx - 0.25, cbx + 0.25, cby - 0.25, cby + 0.25, 0, 0.3, GRANITE, skip=('-z',))
box(cbx + 1.2, cbx + 1.6, cby - 0.2, cby + 0.2, 0, 0.4, DARK, skip=('-z',))   # placa
for yy in (3.0, 9.0, 15.0, 21.0, 27.0, 32.0):
    bollard(SX0 + 0.75, yy)

# ================= PATIO DE LA FUENTE (atrás): canto rodado, pileta larga con bordes redondeados, tres urnas,
# palmeras (las pone el juego: config.streetProps.extraTrees), bancos blancos, banco curvo, hilera de tuyas
# contra el muro del fondo y reja negra hacia la calle =================
BX0, BX1, BY0, BY1 = -31.0, 28.5, 37.6, 49.0
face([(BX0, YB, ZG - 0.005), (BX1, YB, ZG - 0.005), (BX1, BY0, ZG - 0.005), (BX0, BY0, ZG - 0.005)], (0, 0, 1), PAVE)   # vereda junto al contrafrente
face([(BX0, BY0, ZG), (BX1, BY0, ZG), (BX1, BY1 + 0.4, ZG), (BX0, BY1 + 0.4, ZG)], (0, 0, 1), GRAVEL)
box(BX0, BX1, BY0 - 0.12, BY0, 0, ZG + 0.06, GRANITE, skip=('-z',))           # cordón entre vereda y canto rodado
# pileta: contorno de estadio (rectángulo con medias lunas), borde ocre y agua azul
PCX, PCY, PL, PR, RIM = -5.0, 43.3, 12.0, 1.55, 0.35
def stadium(r, n=7):
    pts = [(PCX + PL / 2 + r * math.cos(-math.pi / 2 + math.pi * k / n), PCY + r * math.sin(-math.pi / 2 + math.pi * k / n)) for k in range(n + 1)]
    pts += [(PCX - PL / 2 + r * math.cos(math.pi / 2 + math.pi * k / n), PCY + r * math.sin(math.pi / 2 + math.pi * k / n)) for k in range(n + 1)]
    return pts
OUT_, IN_ = stadium(PR + RIM), stadium(PR)
ZR, ZW = 0.68, 0.5
for k in range(len(OUT_)):
    a, b = OUT_[k], OUT_[(k + 1) % len(OUT_)]; c, d = IN_[k], IN_[(k + 1) % len(IN_)]
    mo = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    cxp = min(max(mo[0], PCX - PL / 2), PCX + PL / 2)
    outw = (mo[0] - cxp, mo[1] - PCY, 0)
    face([(a[0], a[1], 0), (b[0], b[1], 0), (b[0], b[1], ZR), (a[0], a[1], ZR)], outw, OCHRE)
    face([(a[0], a[1], ZR), (b[0], b[1], ZR), (d[0], d[1], ZR), (c[0], c[1], ZR)], (0, 0, 1), OCHRE)
    face([(c[0], c[1], ZW), (d[0], d[1], ZW), (d[0], d[1], ZR), (c[0], c[1], ZR)], (-outw[0], -outw[1], 0), GRANITE)
face([(x, y, ZW) for x, y in IN_], (0, 0, 1), WATER)
for xx in (PCX - 3.5, PCX, PCX + 3.5):                        # surtidores chiquitos (platitos)
    prism(xx, PCY, 0.22, ZW, ZW + 0.04, DARK, sides=6)
for xx in (PCX - 4.0, PCX, PCX + 4.0):                        # tres urnas entre la pileta y el muro
    urn(xx, 46.6)
for k in range(19):                                           # hilera de tuyas contra el muro del fondo
    xx = -28.0 + k * 2.95
    if -23.5 < xx < -20.5: continue                           # hueco detrás del banco curvo
    cypress(xx, 48.2 + (0.25 if k % 2 else 0.0), 5.2 + 1.4 * ((k * 37) % 5) / 4.0)
# banco curvo de mampostería (del lado de la reja), abierto hacia la pileta
ccx, ccy, cr, NA = -21.5, PCY, 3.2, 8
arc = [(ccx - cr * math.cos(a), ccy + cr * math.sin(a)) for a in (-1.1 + 2.2 * k / NA for k in range(NA + 1))]
arc2 = [(ccx - (cr + 0.45) * math.cos(a), ccy + (cr + 0.45) * math.sin(a)) for a in (-1.1 + 2.2 * k / NA for k in range(NA + 1))]
for k in range(NA):
    a, b, c, d = arc[k], arc[k + 1], arc2[k], arc2[k + 1]
    face([(a[0], a[1], 0), (b[0], b[1], 0), (b[0], b[1], 0.62), (a[0], a[1], 0.62)], (ccx - a[0], ccy - a[1], 0), OCHRE)
    face([(c[0], c[1], 0), (d[0], d[1], 0), (d[0], d[1], 0.62), (c[0], c[1], 0.62)], (c[0] - ccx, c[1] - ccy, 0), OCHRE)
    face([(a[0], a[1], 0.62), (b[0], b[1], 0.62), (d[0], d[1], 0.62), (c[0], c[1], 0.62)], (0, 0, 1), OCHRE)
for p, q, nxt in ((arc[0], arc2[0], arc[1]), (arc[-1], arc2[-1], arc[-2])):   # puntas
    face([(p[0], p[1], 0), (q[0], q[1], 0), (q[0], q[1], 0.62), (p[0], p[1], 0.62)], (p[0] - nxt[0], p[1] - nxt[1], 0), OCHRE)
# bancos blancos mirando a la pileta
for bxp, byp, ang in ((-14.5, 40.0, math.pi), (4.5, 40.0, math.pi), (-14.5, 46.9, 0.0), (6.5, 46.9, 0.0), (14.0, 43.3, -math.pi / 2)):
    bench(bxp, byp, ang)
# farol antiguo junto a la entrada
column(BX0 + 2.0, 47.2, 0.2, 0, 0.6, DARK, sides=6)
column(BX0 + 2.0, 47.2, 0.07, 0.6, 3.6, DARK, sides=6)
prism(BX0 + 2.0, 47.2, 0.22, 3.6, 4.1, WHITE, sides=6)
prism(BX0 + 2.0, 47.2, 0.26, 4.1, 4.2, DARK, sides=6)
# reja negra hacia la calle (pilares, dos travesaños y barrotes)
FY0, FY1 = YB + 1.0, BY1 + 0.4
box(BX0 - 0.05, BX0 + 0.05, FY0, FY1, 0.25, 0.32, DARK)
box(BX0 - 0.05, BX0 + 0.05, FY0, FY1, 1.55, 1.62, DARK)
nb = int((FY1 - FY0) / 0.16)
for k in range(nb + 1):
    yy = FY0 + (FY1 - FY0) * k / nb
    box(BX0 - 0.015, BX0 + 0.015, yy - 0.015, yy + 0.015, 0, 1.78, DARK, skip=('-z', '+z'))
for yy in (FY0, (FY0 + FY1) / 2, FY1):
    box(BX0 - 0.18, BX0 + 0.18, yy - 0.18, yy + 0.18, 0, 1.95, GRANITE, skip=('-z',))
box(BX0 - 0.12, BX0 + 0.12, FY0, FY1, 0, 0.3, GRANITE, skip=('-z',))           # murete bajo
# pájaros de hierro pegados al muro del fondo (edificio vecino, cara en y = 49,1)
BIRD = [(-1.0, 0.32), (-0.5, 0.06), (-0.12, 0.02), (0.0, -0.12), (0.12, 0.02), (0.5, 0.06), (1.0, 0.32), (0.42, -0.06), (0.08, -0.32), (-0.08, -0.32), (-0.42, -0.06)]
for k, (bxp, bzp, s, rt) in enumerate(((-6.0, 6.2, 0.42, 0.2), (-3.5, 5.3, 0.36, -0.15), (-1.2, 6.6, 0.4, 0.1), (0.8, 4.6, 0.34, 0.3), (2.6, 5.9, 0.45, -0.2),
                                       (4.8, 6.8, 0.38, 0.15), (6.1, 4.9, 0.33, -0.3), (8.4, 6.0, 0.44, 0.25), (10.2, 5.0, 0.36, -0.1), (12.5, 6.5, 0.4, 0.2),
                                       (14.0, 4.4, 0.32, -0.25), (16.3, 5.6, 0.42, 0.1), (18.6, 6.7, 0.36, -0.2), (20.5, 4.9, 0.4, 0.3))):
    cr_, sr_ = math.cos(rt), math.sin(rt)
    face([(bxp + s * (x * cr_ - z * sr_), 48.95, bzp + s * (x * sr_ + z * cr_)) for x, z in BIRD], (0, -1, 0), DARK)

# ================= TECHO (contorno con el retiro y las esquinas redondeadas) =================
outline = [(-W2, 0), (W2, 0), (W2, YR0), (XR, YR0), (XR, YR1), (W2, YR1), (W2, YC)]
outline += [(W2 - RC + RC * math.cos(a), YC + RC * math.sin(a)) for a in (math.pi / 2 * k / 4 for k in range(1, 5))]
outline += [(-(W2 - RC) - RC * math.cos(a), YC + RC * math.sin(a)) for a in (math.pi / 2 - math.pi / 2 * k / 4 for k in range(0, 4))]
outline += [(-W2, YC), (-W2, YR1), (-XR, YR1), (-XR, YR0), (-W2, YR0)]
face([(x, y, HF) for x, y in outline], (0, 0, 1), ROOF)


exec(open(r"F:\Tandil GTA\tools\blender\sa_style.py", encoding="utf-8").read())
STYLE = globals().get("STYLE_OVERRIDE", True)    # filtro SA en versión suave (SA_SUAVE)

def clean(a):
    ok = a[..., 3] > 0.98; er = ok.copy()
    for _ in range(2): er = er & np.roll(er, 1, 0) & np.roll(er, -1, 0) & np.roll(er, 1, 1) & np.roll(er, -1, 1)
    rgb = a[..., :3].copy(); okm = er
    for _ in range(24):
        if okm.all(): break
        acc = np.zeros_like(rgb); cnt = np.zeros(okm.shape, np.float32)
        for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
            m = np.roll(okm, sh, ax); acc += np.roll(rgb, sh, ax) * m[..., None]; cnt += m
        fill = (~okm) & (cnt > 0); rgb[fill] = acc[fill] / cnt[fill][:, None]; okm = okm | fill
    rgb[~okm] = np.median(rgb[er], axis=0)
    return np.concatenate([rgb, np.ones(okm.shape + (1,), np.float32)], axis=2)

def build():
    col = bpy.data.collections.get("Municipio") or bpy.data.collections.new("Municipio")
    if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)
    old = bpy.data.objects.get("municipio")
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
    me = bpy.data.meshes.new("municipio"); bm.to_mesh(me); bm.free(); me.validate(clean_customdata=False)
    ob = bpy.data.objects.new("municipio", me); col.objects.link(ob)
    srcs, arrs = [], []
    for k, p in enumerate(IMGS):
        im = bpy.data.images.load(p, check_existing=True)
        a = clean(np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)[::-1].copy())
        if STYLE: a = sa_style(a, **SA_SUAVE)               # look GTA SA suave (tools/blender/sa_style.py)
        arrs.append(a)
        name = "mun_limpia_%d" % k
        ci = bpy.data.images.get(name)
        if ci and tuple(ci.size) != tuple(im.size): bpy.data.images.remove(ci); ci = None
        ci = ci or bpy.data.images.new(name, im.size[0], im.size[1])
        ci.pixels.foreach_set(a[::-1].ravel()); ci.filepath_raw = p.replace(".png", "_limpia.png"); ci.file_format = 'PNG'; ci.save()
        srcs.append(ci)
    rng = np.random.default_rng(3)
    def nz(cell, n=128):
        g = rng.random((n // cell + 1, n // cell + 1)).astype(np.float32); g[-1] = g[0]; g[:, -1] = g[:, 0]
        yy = np.arange(n) / cell; i0 = yy.astype(int); fy = (yy - i0)[:, None]; fx = (yy - i0)[None, :]
        return g[i0][:, i0] * (1 - fx) * (1 - fy) + g[i0][:, i0 + 1] * fx * (1 - fy) + g[i0 + 1][:, i0] * (1 - fx) * fy + g[i0 + 1][:, i0 + 1] * fx * fy
    timgs = []
    for tl in TILES:
        i, x0, y0, x1, y1 = tl.src
        if tl.raw:
            c = arrs[i][y0:y1, x0:x1, :3].copy()
        else:
            base = np.array(tl.color, np.float32) if tl.color else np.median(arrs[i][y0:y1, x0:x1, :3].reshape(-1, 3), axis=0)
            v = (1 - tl.fine) * (0.6 * nz(32) + 0.4 * nz(16)) + tl.fine * nz(2)
            c = np.clip(base[None, None, :] * (1 - tl.var / 2 + tl.var * v[..., None]), 0, 1)
        c = np.concatenate([c, c[:, ::-1]], axis=1); c = np.concatenate([c, c[::-1]], axis=0).astype(np.float32)
        h, w = c.shape[:2]
        im = bpy.data.images.get("mun_" + tl.name) or bpy.data.images.new("mun_" + tl.name, w, h)
        im.pixels.foreach_set(np.concatenate([c[::-1], np.ones((h, w, 1), np.float32)], axis=2).ravel())
        im.filepath_raw = DIR + "\\tile_%s.png" % tl.name; im.file_format = 'PNG'; im.save()
        timgs.append(im)
    for k, img in enumerate(srcs + timgs):
        name = "mun_mat_%d" % k
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
        o = nt.nodes.new("ShaderNodeOutputMaterial"); b = nt.nodes.new("ShaderNodeBsdfPrincipled"); t = nt.nodes.new("ShaderNodeTexImage")
        t.image = img; t.extension = 'EXTEND' if k < len(srcs) else 'REPEAT'
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"]); nt.links.new(b.outputs["BSDF"], o.inputs["Surface"])
        b.inputs["Roughness"].default_value = 1.0
        if "Specular IOR Level" in b.inputs: b.inputs["Specular IOR Level"].default_value = 0.0
        me.materials.append(m)
    return ob

ob = build()
result = {"tris": len(ob.data.polygons), "dims": [round(v, 1) for v in ob.dimensions]}
