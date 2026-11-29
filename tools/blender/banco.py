# Banco (Belgrano y Chacabuco, al lado del municipio) -> modelo low-poly estilo GTA SA con TEXTURA PINTADA POR CÓDIGO
# (provisoria hasta tener la imagen de ChatGPT). exec(open(r"F:\Tandil GTA\tools\blender\banco.py", encoding="utf-8").read())
# Frente = lado largo sobre Belgrano (39,3 m) con la puerta y el frontón; costados de 19,6 m con 3 ventanales.
# Ejes: X a la derecha mirando el frente, Y al fondo, Z arriba; frente a -Y; origen = centro de la línea de fachada.
import bpy, bmesh, math
import numpy as np
from mathutils import Vector

DIR = r"F:\Tandil GTA\public\models\blender\banco"
import os; os.makedirs(DIR, exist_ok=True)
WF, DS = 39.3, 19.6                 # frente, costado
W2 = WF / 2
PZ, EB, ET, BT = 2.4, 11.0, 13.0, 14.2   # zócalo, arranque del entablamento, cornisa, balaustrada
TOPC = 16.0                         # alto del lienzo
P = 32                              # px por metro
CA_W, CA_H = 2048, 1024

# ---------------- distribución de los paños
def layout(total, wins, door=False):
    seq = [('pier', 2.4), ('col', 0.8)]
    for k in range(wins):
        if door and k == wins // 2: seq += [('door', 4.6), ('pair', 2.2)]
        seq += [('win', None)]
        seq += [('pair', 2.2)] if k < wins - 1 else [('col', 0.8)]
    seq += [('pier', 2.4)]
    fixed = sum(w for t, w in seq if w)
    w = (total - fixed) / sum(1 for t, w in seq if w is None)
    out, u = [], 0.0
    for t, ww in seq:
        ww = ww or w; out.append((t, u, u + ww)); u += ww
    return out
FRONT = layout(WF, 4, door=True)
SIDE = layout(DS, 3)

# ---------------- lienzo pintado (numpy)
CAN = np.zeros((CA_H, CA_W, 3), np.float32)
rng = np.random.default_rng(21)
def noise(h, w, cell):
    gh, gw = h // cell + 2, w // cell + 2
    g = rng.random((gh, gw)).astype(np.float32)
    y, x = np.arange(h) / cell, np.arange(w) / cell
    y0, x0 = y.astype(int), x.astype(int); fy, fx = (y - y0)[:, None], (x - x0)[None, :]
    return g[y0][:, x0] * (1 - fx) * (1 - fy) + g[y0][:, x0 + 1] * fx * (1 - fy) + g[y0 + 1][:, x0] * (1 - fx) * fy + g[y0 + 1][:, x0 + 1] * fx * fy

class Panel:
    """zona del atlas con coordenadas en metros (u a la derecha, z hacia arriba)"""
    def __init__(self, x0, y0, wm, hm):
        self.x0, self.y0, self.wm, self.hm = x0, y0, wm, hm
        self.w, self.h = int(round(wm * P)), int(round(hm * P))
        self.A = CAN[y0:y0 + self.h, x0:x0 + self.w]
        yy, xx = np.mgrid[0:self.h, 0:self.w]
        self.U = (xx + 0.5) / P; self.Zm = hm - (yy + 0.5) / P
    def m(self, u0, u1, z0, z1): return (self.U >= u0) & (self.U < u1) & (self.Zm >= z0) & (self.Zm < z1)
    def fill(self, mask, col, k=None):
        c = np.array(col, np.float32)
        if k is None: self.A[mask] = c
        else: self.A[mask] = self.A[mask] * (1 - k) + c * k
    def mul(self, mask, f): self.A[mask] *= f
    def uv(self, u, z):
        px = self.x0 + min(max(u, 0.02), self.wm - 0.02) * P; py = self.y0 + (self.hm - min(max(z, 0.02), self.hm - 0.02)) * P
        return (px / CA_W, 1 - py / CA_H)

STONE, GRANITE, GREEN, GLASS = (0.80, 0.75, 0.66), (0.55, 0.55, 0.56), (0.13, 0.27, 0.20), (0.30, 0.36, 0.38)

def stone(pn, z0=PZ, z1=TOPC, rust=True):
    msk = pn.m(0, 99, z0, z1)
    n = 0.6 * noise(pn.h, pn.w, 24) + 0.4 * noise(pn.h, pn.w, 6)
    base = np.array(STONE, np.float32)[None, None, :] * (0.92 + 0.12 * n[..., None])
    pn.A[msk] = base[msk]
    # sillares: juntas horizontales cada 0,6 m y verticales cada 1,2 m (trabadas)
    row = np.floor((pn.Zm - z0) / 0.6)
    joint = (((pn.Zm - z0) % 0.6) < 0.035) | ((((pn.U + (row % 2) * 0.6) % 1.2) < 0.03))
    pn.mul(msk & joint, 0.82)

def granite(pn, u0, u1, z0, z1):
    msk = pn.m(u0, u1, z0, z1)
    n = 0.5 * noise(pn.h, pn.w, 10) + 0.5 * noise(pn.h, pn.w, 3)
    base = np.array(GRANITE, np.float32)[None, None, :] * (0.88 + 0.2 * n[..., None])
    pn.A[msk] = base[msk]
    joint = (((pn.Zm - z0) % 0.8) < 0.03) | (((pn.U - u0) % 1.6) < 0.03)
    pn.mul(msk & joint, 0.75)
    pn.mul(pn.m(u0, u1, z1 - 0.12, z1), 1.12)           # moldura de remate
    pn.mul(pn.m(u0, u1, z1 - 0.18, z1 - 0.12), 0.7)

def grille(pn, u0, u1, z0, z1):                       # reja verde del sótano (círculos y cuadros)
    pn.fill(pn.m(u0, u1, z0, z1), (0.05, 0.07, 0.06))
    cell = 0.45
    du, dz = ((pn.U - u0) % cell) - cell / 2, ((pn.Zm - z0) % cell) - cell / 2
    ring = (np.abs(np.sqrt(du ** 2 + dz ** 2) - 0.15) < 0.03) | (np.abs(du) < 0.02) | (np.abs(dz) < 0.02)
    pn.fill(pn.m(u0, u1, z0, z1) & ring, GREEN)
    pn.fill(pn.m(u0, u1, z0, z1) & ~pn.m(u0 + 0.06, u1 - 0.06, z0 + 0.06, z1 - 0.06), GREEN)

def arch_window(pn, u0, u1, z0, ztop):
    cu, r = (u0 + u1) / 2, (u1 - u0) / 2; zs = ztop - r
    inside = (pn.U >= u0) & (pn.U < u1) & (pn.Zm >= z0) & ((pn.Zm < zs) | ((pn.U - cu) ** 2 + (pn.Zm - zs) ** 2 < r * r))
    ring = (pn.Zm >= zs) & ((pn.U - cu) ** 2 + (pn.Zm - zs) ** 2 < (r + 0.35) ** 2) & ~inside
    pn.mul(ring, 1.1); pn.mul(ring & ((pn.U - cu) ** 2 + (pn.Zm - zs) ** 2 > (r + 0.28) ** 2), 0.8)   # archivolta
    pn.fill(inside, GLASS)
    bars = inside & ((((pn.U - u0) % 0.38) < 0.05) | (((pn.Zm - z0) % 0.65) < 0.05))
    pn.fill(bars, GREEN)
    pn.fill(inside & ~((pn.U >= u0 + 0.12) & (pn.U < u1 - 0.12)), GREEN)                         # marco
    zt = z0 + (zs - z0) * 0.62                                                                   # dintel verde con frontoncito
    band = inside & (pn.Zm >= zt) & (pn.Zm < zt + 0.7)
    pn.fill(band, (0.16, 0.29, 0.22))
    tri = band & (pn.Zm - zt - 0.25 < 0.45 * (1 - np.abs(pn.U - cu) / (r * 0.8)))
    pn.fill(tri & (pn.Zm > zt + 0.25), (0.22, 0.36, 0.28))
    pn.mul(inside & (pn.U < u0 + 0.25), 0.7)                                                     # sombra del vano
    key = pn.m(cu - 0.22, cu + 0.22, ztop - 0.05, ztop + 0.6)                                    # clave / ménsula
    pn.fill(key, (0.86, 0.82, 0.74)); pn.mul(key & ~pn.m(cu - 0.17, cu + 0.17, ztop, ztop + 0.55), 0.75)

def entablature(pn):
    pn.mul(pn.m(0, 99, EB, EB + 0.35), 1.05); pn.mul(pn.m(0, 99, EB + 0.33, EB + 0.38), 0.75)    # arquitrabe
    pn.mul(pn.m(0, 99, EB + 0.7, EB + 0.74), 0.75)
    msk = pn.m(0, 99, ET - 0.95, ET - 0.75)                                                      # dentículos
    pn.mul(msk & (((pn.U % 0.3) < 0.13)), 0.6)
    pn.mul(pn.m(0, 99, ET - 0.75, ET - 0.6), 0.65)                                               # sombra de la cornisa
    pn.mul(pn.m(0, 99, ET - 0.1, ET), 1.1)

def pier(pn, u0, u1):                                   # pilar de esquina almohadillado
    msk = pn.m(u0, u1, PZ, EB)
    pn.mul(msk & (((pn.Zm - PZ) % 0.6) < 0.06), 0.7)
    pn.mul(msk & ((pn.U < u0 + 0.06) | (pn.U > u1 - 0.06)), 0.8)

def grime(pn):
    h, w = pn.h, pn.w
    col = noise(1, w, 6)[0]
    streak = np.clip(col[None, :] * 1.6 - 0.75, 0, 1) * np.clip(1 - (TOPC - pn.Zm) / 4.0, 0, 1)
    blot = np.clip((noise(h, w, 40) - 0.55) * 2.5, 0, 1)
    d = np.clip(0.18 * streak + 0.10 * blot, 0, 0.35)
    pn.A *= (1 - d)[..., None]

def paint_face(pn, lay, door=False):
    stone(pn, 0, TOPC)
    entablature(pn)
    for t, u0, u1 in lay:
        if t == 'pier': pier(pn, u0, u1)
        if t == 'win':
            arch_window(pn, u0 + 0.45, u1 - 0.45, PZ + 0.5, EB - 0.9)
            grille(pn, u0 + 0.5, u1 - 0.5, 0.5, 1.9)
        if t == 'door':
            cu = (u0 + u1) / 2
            pn.fill(pn.m(cu - 1.35, cu + 1.35, 0.4, 7.2), (0.85, 0.81, 0.73))                     # marco de piedra
            pn.fill(pn.m(cu - 1.1, cu + 1.1, 0.4, 7.0), (0.11, 0.25, 0.18))                      # puerta verde
            for zz in (1.0, 3.2, 5.2):
                for s in (-1, 1): pn.mul(pn.m(cu + s * 0.55 - 0.4, cu + s * 0.55 + 0.4, zz, zz + 1.6), 0.75)
            pn.mul(pn.m(cu - 0.02, cu + 0.02, 0.4, 7.0), 0.5)
            arch_window(pn, cu - 1.0, cu + 1.0, 7.6, 10.0)
            pn.fill(pn.m(cu - 1.2, cu + 1.2, 7.2, 7.6), (0.88, 0.84, 0.76))                      # cartela
    granite(pn, 0, pn.wm, 0, PZ)
    for t, u0, u1 in lay:
        if t == 'win': grille(pn, u0 + 0.5, u1 - 0.5, 0.45, 1.9)
        if t == 'door':
            cu = (u0 + u1) / 2
            pn.fill(pn.m(cu - 1.35, cu + 1.35, 0, 0.4), (0.62, 0.62, 0.62))
            pn.fill(pn.m(cu - 1.1, cu + 1.1, 0.4, 7.0), (0.11, 0.25, 0.18))
    if door:                                                                                      # frontón sobre la puerta
        for t, u0, u1 in lay:
            if t == 'door':
                cu = (u0 + u1) / 2; hw = 4.2
                tri = (pn.Zm >= ET) & (pn.Zm < ET + 2.2 * (1 - np.abs(pn.U - cu) / hw))
                pn.fill(tri, (0.83, 0.79, 0.70))
                edge = tri & ~((pn.Zm < ET + 2.2 * (1 - np.abs(pn.U - cu) / hw) - 0.3) & (pn.Zm > ET + 0.25))
                pn.mul(edge, 0.82)
    grime(pn)

FR = Panel(0, 0, WF, TOPC); paint_face(FR, FRONT, door=True)
SD = Panel(1270, 0, DS, TOPC); paint_face(SD, SIDE)
# piezas chicas
COL = Panel(0, 530, 1.4, 8.6)                                  # fuste acanalado (u = vuelta)
n = noise(COL.h, COL.w, 8)
COL.A[:] = np.array(STONE, np.float32) * (0.95 + 0.08 * n[..., None])
COL.mul((COL.U % 0.175) < 0.05, 0.78); COL.mul(((COL.U + 0.06) % 0.175) < 0.03, 1.1)
COL.mul(COL.m(0, 9, 0, 0.35), 0.85); COL.mul(COL.m(0, 9, 0.35, 0.42), 0.7)
CAP = Panel(60, 530, 1.4, 0.7)                                 # capitel jónico (volutas)
CAP.A[:] = np.array((0.86, 0.82, 0.74), np.float32)
for cu in (0.25, 1.15):
    CAP.mul(((CAP.U - cu) ** 2 + (CAP.Zm - 0.38) ** 2 < 0.03) & ((CAP.U - cu) ** 2 + (CAP.Zm - 0.38) ** 2 > 0.012), 0.6)
CAP.mul(CAP.m(0, 9, 0.55, 0.7), 1.08); CAP.mul(CAP.m(0, 9, 0.0, 0.08), 0.8)
BAL = Panel(110, 530, 4.0, 1.2)                                # balaustrada
BAL.A[:] = np.array((0.84, 0.8, 0.72), np.float32)
gap = BAL.m(0, 9, 0.2, 0.95) & ((BAL.U % 0.33) > 0.17)
BAL.fill(gap, (0.30, 0.33, 0.38)); BAL.mul(BAL.m(0, 9, 0.95, 1.05), 0.8); BAL.mul(BAL.m(0, 9, 0.1, 0.2), 0.8)
RUST = Panel(250, 530, 4.0, 4.0)                               # chapa roja oxidada
r = noise(RUST.h, RUST.w, 10)
RUST.A[:] = np.array((0.52, 0.24, 0.17), np.float32) * (0.8 + 0.35 * r[..., None])
RUST.mul((RUST.U % 0.5) < 0.04, 0.75)
FLAT = Panel(390, 530, 4.0, 4.0)
FLAT.A[:] = np.array((0.58, 0.58, 0.56), np.float32) * (0.9 + 0.15 * noise(FLAT.h, FLAT.w, 12)[..., None])
STN = Panel(530, 530, 4.0, 4.0); stone(STN, 0, 4.0)
GRN = Panel(670, 530, 3.2, 2.4); granite(GRN, 0, 3.2, 0, 2.4)

# ---------------- geometría
FACES = []
def normal_of(pts):
    a, b, c = (Vector(p) for p in pts[:3])
    nn = (b - a).cross(c - a)
    if nn.length < 1e-9 and len(pts) > 3: nn = (c - a).cross(Vector(pts[3]) - a)
    return nn.normalized() if nn.length > 1e-9 else Vector((0, 0, 1))
def face(pts, want, uvf):
    pts = [tuple(p) for p in pts]
    if normal_of(pts).dot(Vector(want)) < 0: pts = pts[::-1]
    nn = normal_of(pts)
    FACES.append((pts, [uvf(Vector(p), nn) for p in pts]))

def relief(pn, EL, W, nrm, udir):
    """relieve en metros del lienzo (u, z): paño 0, salientes +, huecos -"""
    nrm, udir = Vector(nrm), Vector(udir)
    xs = sorted({min(max(v, 0), pn.wm) for e in EL for v in e[:2]} | {0, pn.wm})
    zs = sorted({min(max(v, 0), ET) for e in EL for v in e[2:4]} | {0, ET})
    def off(cu, cz):
        o = 0.0
        for e in EL:
            if e[0] <= cu <= e[1] and e[2] <= cz <= e[3]: o = e[4]
        return o
    nx, nz = len(xs) - 1, len(zs) - 1
    F = [[off((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2) for j in range(nz)] for i in range(nx)]
    def add(q, want, su=0.0, sz=0.0):
        pts = [W(u, z, o) for u, z, o in q]; uvs = [pn.uv(u + su, z + sz) for u, z, o in q]
        if normal_of(pts).dot(Vector(want)) < 0: pts, uvs = pts[::-1], uvs[::-1]
        FACES.append((pts, uvs))
    used = [[False] * nz for _ in range(nx)]
    for j in range(nz):
        for i in range(nx):
            if used[i][j]: continue
            o = F[i][j]; k = i
            while k + 1 < nx and not used[k + 1][j] and F[k + 1][j] == o: k += 1
            m = j
            while m + 1 < nz and all(not used[c][m + 1] and F[c][m + 1] == o for c in range(i, k + 1)): m += 1
            for c in range(i, k + 1):
                for rr in range(j, m + 1): used[c][rr] = True
            add([(xs[i], zs[j], o), (xs[k + 1], zs[j], o), (xs[k + 1], zs[m + 1], o), (xs[i], zs[m + 1], o)], nrm)
    val = lambda i, j: F[i][j] if 0 <= i < nx and 0 <= j < nz else 0.0
    for i in range(nx + 1):
        j = 0
        while j < nz:
            a, b = val(i - 1, j), val(i, j)
            if a == b or (i in (0, nx) and max(a, b) <= 0): j += 1; continue
            k = j
            while k + 1 < nz and val(i - 1, k + 1) == a and val(i, k + 1) == b: k += 1
            sg = 1 if a > b else -1
            add([(xs[i], zs[j], a), (xs[i], zs[j], b), (xs[i], zs[k + 1], b), (xs[i], zs[k + 1], a)], udir * sg, su=-sg * 0.05)
            j = k + 1
    for j in range(nz + 1):
        i = 0
        while i < nx:
            dn, up = val(i, j - 1), val(i, j)          # fila de abajo (z menor) / de arriba
            if dn == up or (j in (0, nz) and max(dn, up) <= 0): i += 1; continue
            k = i
            while k + 1 < nx and val(k + 1, j - 1) == dn and val(k + 1, j) == up: k += 1
            top = dn > up                                # sobresale el de abajo: cara hacia arriba
            add([(xs[i], zs[j], dn), (xs[k + 1], zs[j], dn), (xs[k + 1], zs[j], up), (xs[i], zs[j], up)], (0, 0, 1 if top else -1),
                sz=-0.05 if top else 0.05)
            i = k + 1

def arch_hole(pn, u0, u1, z0, ztop, fo, ro, W, segs=4):
    cu, r = (u0 + u1) / 2, (u1 - u0) / 2; zc = ztop - r
    arc = [(cu - r * math.cos(math.pi * k / segs), zc + r * math.sin(math.pi * k / segs)) for k in range(segs + 1)]
    h = segs // 2
    def add(q, want):
        pts = [W(u, z, o) for u, z, o in q]; uvs = [pn.uv(u, z) for u, z, o in q]
        if normal_of(pts).dot(Vector(want)) < 0: pts, uvs = pts[::-1], uvs[::-1]
        FACES.append((pts, uvs))
    nrm = Vector(W(cu, zc, 1.0)) - Vector(W(cu, zc, 0.0))
    add([(u0, ztop, fo)] + [(u, z, fo) for u, z in arc[:h + 1]], nrm)
    add([(u, z, fo) for u, z in arc[h:]] + [(u1, ztop, fo)], nrm)
    c = Vector(W(cu, zc, fo))
    for k in range(segs):
        (ua, za), (ub, zb) = arc[k], arc[k + 1]
        mm = (Vector(W(ua, za, fo)) + Vector(W(ub, zb, fo))) / 2
        add([(ua, za, fo), (ub, zb, fo), (ub, zb, ro), (ua, za, ro)], c - mm)

def facade(pn, lay, W, nrm, udir, door=False):
    nrm, udir = Vector(nrm), Vector(udir)
    EL = [(0, pn.wm, 0, PZ, 0.35),                     # zócalo de granito
          (0, pn.wm, EB, EB + 0.75, 0.25), (0, pn.wm, EB + 0.75, ET - 0.8, 0.2), (0, pn.wm, ET - 0.8, ET, 0.6)]   # entablamento
    holes = []
    for t, u0, u1 in lay:
        if t == 'pier': EL.append((u0, u1, PZ, EB, 0.25))
        if t == 'win':
            a, b = u0 + 0.45, u1 - 0.45
            EL.append((a, b, PZ + 0.5, EB - 0.9, -0.3)); holes.append((a, b, PZ + 0.5, EB - 0.9, 0.0, -0.3))
            EL.append((u0 + 0.5, u1 - 0.5, 0.45, 1.9, 0.15))                          # reja del sótano (más adentro que el zócalo)
        if t == 'door':
            cu = (u0 + u1) / 2
            EL.append((cu - 1.1, cu + 1.1, 0.4, 7.0, -0.45))
            EL.append((cu - 1.0, cu + 1.0, 7.6, 10.0, -0.3)); holes.append((cu - 1.0, cu + 1.0, 7.6, 10.0, 0.0, -0.3))
            EL.append((cu - 1.35, cu + 1.35, 0.0, 0.4, 0.0))
    relief(pn, EL, W, nrm, udir)
    for a, b, z0, zt, fo, ro in holes: arch_hole(pn, a, b, z0, zt, fo, ro, W)
    # columnas acanaladas (media columna de 8 lados) con base y capitel
    def column(u, W):
        r = 0.42; N = 4
        pts = [(u + r * math.cos(math.pi * k / N), r * math.sin(math.pi * k / N)) for k in range(N + 1)]
        for k in range(N):
            (ua, oa), (ub, ob) = pts[k], pts[k + 1]
            q = [W(ua, PZ + 0.35, oa), W(ub, PZ + 0.35, ob), W(ub, EB - 0.55, ob), W(ua, EB - 0.55, oa)]
            uvs = [COL.uv(k / N * 1.4, 0.36), COL.uv((k + 1) / N * 1.4, 0.36), COL.uv((k + 1) / N * 1.4, 8.4), COL.uv(k / N * 1.4, 8.4)]
            mm = (Vector(q[0]) + Vector(q[1])) / 2; ctr = Vector(W(u, PZ + 0.35, 0.0))
            if normal_of(q).dot(mm - ctr) < 0: q, uvs = q[::-1], uvs[::-1]
            FACES.append((q, uvs))
        for z0, z1, hw, pnl in ((PZ + 0.35, PZ, 0.55, COL), (EB - 0.55, EB, 0.6, CAP)):   # base y capitel (cajas)
            lo, hi = min(z0, z1), max(z0, z1)
            for (ua, oa), (ub, ob), want in (((u - hw, 0.62), (u + hw, 0.62), nrm), ((u - hw, 0), (u - hw, 0.62), -udir), ((u + hw, 0.62), (u + hw, 0), udir)):
                q = [W(ua, lo, oa), W(ub, lo, ob), W(ub, hi, ob), W(ua, hi, oa)]
                uvs = [pnl.uv(0.05, 0.05), pnl.uv(1.35, 0.05), pnl.uv(1.35, pnl.hm - 0.05), pnl.uv(0.05, pnl.hm - 0.05)]
                if normal_of(q).dot(Vector(want)) < 0: q, uvs = q[::-1], uvs[::-1]
                FACES.append((q, uvs))
    for t, u0, u1 in lay:
        cu = (u0 + u1) / 2
        if t == 'col': column(cu, W)
        if t == 'pair': column(cu - 0.55, W); column(cu + 0.55, W)
    # balaustrada sobre la cornisa: tramos con textura y pilares
    for t, u0, u1 in lay:
        if t in ('win', 'door'):
            q = [W(u0, ET, 0.3), W(u1, ET, 0.3), W(u1, BT, 0.3), W(u0, BT, 0.3)]
            L = u1 - u0
            uvs = [BAL.uv(0.02, 0.02), BAL.uv(min(L, 3.98), 0.02), BAL.uv(min(L, 3.98), 1.18), BAL.uv(0.02, 1.18)]
            if normal_of(q).dot(nrm) < 0: q, uvs = q[::-1], uvs[::-1]
            FACES.append((q, uvs))
        else:
            for (ua, ub) in ((u0, u1),):
                for (pa, pb, want) in (((ua, ub), None, nrm),):
                    q = [W(ua, ET, 0.45), W(ub, ET, 0.45), W(ub, BT + 0.4, 0.45), W(ua, BT + 0.4, 0.45)]
                    uvs = [STN.uv(0.1, 0.1), STN.uv(ub - ua, 0.1), STN.uv(ub - ua, 1.6), STN.uv(0.1, 1.6)]
                    if normal_of(q).dot(nrm) < 0: q, uvs = q[::-1], uvs[::-1]
                    FACES.append((q, uvs))
                    top = [W(ua, BT + 0.4, 0.45), W(ub, BT + 0.4, 0.45), W(ub, BT + 0.4, -0.4), W(ua, BT + 0.4, -0.4)]
                    tu = [STN.uv(0.1, 0.1), STN.uv(1, 0.1), STN.uv(1, 1), STN.uv(0.1, 1)]
                    if normal_of(top).z < 0: top, tu = top[::-1], tu[::-1]
                    FACES.append((top, tu))
                    for uu, sg in ((ua, -1), (ub, 1)):
                        sd = [W(uu, ET, 0.45), W(uu, ET, -0.4), W(uu, BT + 0.4, -0.4), W(uu, BT + 0.4, 0.45)]
                        su = [STN.uv(0.1, 0.1), STN.uv(0.9, 0.1), STN.uv(0.9, 1.6), STN.uv(0.1, 1.6)]
                        if normal_of(sd).dot(udir * sg) < 0: sd, su = sd[::-1], su[::-1]
                        FACES.append((sd, su))

# frente (-Y), costados (±X) y contrafrente
WFr = lambda u, z, o: (u - W2, -o, z)
facade(FR, FRONT, WFr, (0, -1, 0), (1, 0, 0), door=True)
WSr = lambda u, z, o: (W2 + o, u, z)                  # costado derecho: u crece hacia el fondo
WSl = lambda u, z, o: (-W2 - o, DS - u, z)            # costado izquierdo: u crece hacia el frente
facade(SD, SIDE, WSr, (1, 0, 0), (0, 1, 0))
facade(SD, SIDE, WSl, (-1, 0, 0), (0, -1, 0))
q = [(-W2, DS, 0), (W2, DS, 0), (W2, DS, ET), (-W2, DS, ET)]
FACES.append((q[::-1], [STN.uv(0.1, 0.1), STN.uv(3.9, 0.1), STN.uv(3.9, 3.9), STN.uv(0.1, 3.9)][::-1]))
# frontón sobre la puerta (triángulo de frente + techitos)
for t, u0, u1 in FRONT:
    if t == 'door':
        cu = (u0 + u1) / 2 - W2; hw = 4.2; zp = ET + 2.2; y = -0.62
        tri = [(cu - hw, y, ET), (cu + hw, y, ET), (cu, y, zp)]
        FACES.append((tri, [FR.uv(cu - hw + W2, ET + 0.02), FR.uv(cu + hw + W2, ET + 0.02), FR.uv(cu + W2, zp - 0.02)]))
        for s in (-1, 1):
            sl = [(cu, y, zp), (cu + s * hw, y, ET), (cu + s * hw, 3.0, ET), (cu, 3.0, zp)]
            if normal_of(sl).z < 0: sl = sl[::-1]
            FACES.append((sl, [STN.uv(0.1, 0.1), STN.uv(2, 0.1), STN.uv(2, 2), STN.uv(0.1, 2)]))
# techo: plano gris dentro del parapeto + cuatro aguas de chapa roja (foto de drone)
FACES.append(([(-W2, 0, ET - 0.1), (W2, 0, ET - 0.1), (W2, DS, ET - 0.1), (-W2, DS, ET - 0.1)],
              [FLAT.uv(0.1, 0.1), FLAT.uv(3.9, 0.1), FLAT.uv(3.9, 3.9), FLAT.uv(0.1, 3.9)]))
hx0, hx1, hy0, hy1, hz, rz = -W2 + 4, W2 - 6, 3.0, DS - 3.0, ET - 0.1, ET + 3.0
ridge = [(hx0 + (hy1 - hy0) / 2, (hy0 + hy1) / 2, rz), (hx1 - (hy1 - hy0) / 2, (hy0 + hy1) / 2, rz)]
corn = [(hx0, hy0, hz), (hx1, hy0, hz), (hx1, hy1, hz), (hx0, hy1, hz)]
for poly, want in (([corn[0], corn[1], ridge[1], ridge[0]], (0, -1, 1)), ([corn[2], corn[3], ridge[0], ridge[1]], (0, 1, 1)),
                   ([corn[1], corn[2], ridge[1]], (1, 0, 1)), ([corn[3], corn[0], ridge[0]], (-1, 0, 1))):
    face(poly, want, lambda p, n: RUST.uv((p.x - hx0) * 0.3 % 3.9 + 0.05 if False else 0.1 + ((p.x - hx0) / (hx1 - hx0)) * 3.8, 0.1 + ((p.y - hy0) / (hy1 - hy0)) * 3.8))
# escalones frente a la puerta
for t, u0, u1 in FRONT:
    if t == 'door':
        cu = (u0 + u1) / 2 - W2
        for k in range(3):
            y0 = -0.35 - 0.38 * (3 - k); z1 = 0.4 * (k + 1) / 3; hw = 1.8 + 0.25 * (3 - k)
            for poly, want in (([(cu - hw, y0, 0), (cu + hw, y0, 0), (cu + hw, y0, z1), (cu - hw, y0, z1)], (0, -1, 0)),
                               ([(cu - hw, y0, z1), (cu + hw, y0, z1), (cu + hw, -0.35, z1), (cu - hw, -0.35, z1)], (0, 0, 1))):
                face(poly, want, lambda p, n: GRN.uv(0.2 + abs(p.x - cu) * 0.5, 0.2 + p.z))


def build():
    col = bpy.data.collections.get("Banco") or bpy.data.collections.new("Banco")
    if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)
    old = bpy.data.objects.get("banco")
    if old: bpy.data.objects.remove(old, do_unlink=True)
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
    for pts, uvs in FACES:
        try: f = bm.faces.new([bm.verts.new(p) for p in pts])
        except ValueError: continue
        for lp, uv in zip(f.loops, uvs): lp[uvl].uv = uv
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.0005)
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new("banco"); bm.to_mesh(me); bm.free(); me.validate(clean_customdata=False)
    ob = bpy.data.objects.new("banco", me); col.objects.link(ob)
    im = bpy.data.images.get("banco_atlas")
    if im and tuple(im.size) != (CA_W, CA_H): bpy.data.images.remove(im); im = None
    im = im or bpy.data.images.new("banco_atlas", CA_W, CA_H)
    rgba = np.concatenate([np.clip(CAN[::-1], 0, 1), np.ones((CA_H, CA_W, 1), np.float32)], axis=2)
    im.pixels.foreach_set(rgba.ravel()); im.filepath_raw = DIR + r"\atlas.png"; im.file_format = 'PNG'; im.save()
    m = bpy.data.materials.get("banco_mat") or bpy.data.materials.new("banco_mat")
    m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial"); b = nt.nodes.new("ShaderNodeBsdfPrincipled"); t = nt.nodes.new("ShaderNodeTexImage")
    t.image = im; t.extension = 'EXTEND'
    nt.links.new(t.outputs["Color"], b.inputs["Base Color"]); nt.links.new(b.outputs["BSDF"], o.inputs["Surface"])
    b.inputs["Roughness"].default_value = 1.0
    if "Specular IOR Level" in b.inputs: b.inputs["Specular IOR Level"].default_value = 0.0
    me.materials.append(m)
    return ob

ob = build()
result = {"tris": len(ob.data.polygons), "dims": [round(v, 1) for v in ob.dimensions]}
