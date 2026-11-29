# Tanda 3 de la vuelta a la plaza (sin IA): altos con piso repetible y esquinas.
# Medidas sacadas de streetview/captura/<código>/guia.jpg (56 px = 1 m, piso en y = 1098).
# Usa el pintor y la geometría de tanda.py. Sale public/models/blender/tanda/<id>/atlas.png + geo.json;
# después tools/blender/tanda_build.py arma model.glb.
# Uso: python -I "F:\Tandil GTA\tools\tanda\tanda3.py" [ids]
import math, sys, os, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tanda as T
from tanda import (Front, build, save, p_wall, p_window, p_door, p_shop, p_solid, p_sign, p_text, p_brick, p_wood,
                   p_stripes, p_chapa, p_rail, p_glass, _arched, _shade, AC)

FICHAS = {}
def ficha(f): FICHAS[f.__name__] = f; return f

def stack_meta(W, H, G, FH, NF, floors_real, tags, depth=12):
    return dict(width=W, floors=floors_real, tags=tags, depth=depth, pinOnly=True,
                stack=dict(ground=round(G / H, 4), top=round((G + FH * NF) / H, 4), floors=NF, groundHeight=G, floorHeight=FH))

# ------------------------------------------------------------------ P04 Plaza Hotel (13 pisos)
@ficha
def a1_plaza_hotel():
    """P04: torre gris de grilla, balcones corridos con baranda de vidrio, aires colgados, marquesina 'PLAZA HOTEL'"""
    W, G, FH, NF = 13.3, 5.4, 2.85, 11   # altura completa (13 pisos): va como fachada sobre la línea
    H = G + FH * NF + 0.7
    gris = (118, 122, 130)
    f = Front(W, H, gris, "revoque_blanco_liso", k=0.55)
    ladr = (112, 112, 118)
    # planta baja: dos vidrieras grandes del restaurante entre columnas de ladrillo
    for x0, x1 in ((0.0, 0.6), (6.35, 6.95), (12.7, W)): f.paint(x0, 0, x1, 3.9, lambda w, h: p_brick(w, h, (126, 70, 58)))
    f.hole(0.6, 0, 6.35, 3.8, 0.4, lambda w, h: p_shop(w, h, (40, 40, 42), 3, door=(0.1, 0.3)))
    f.hole(6.95, 0, 12.7, 3.8, 0.4, lambda w, h: p_shop(w, h, (40, 40, 42), 3))
    f.box(-0.4, 3.9, W + 0.4, 5.1, 2.2, lambda w, h: p_sign(w, h, (38, 38, 40), (236, 236, 236), "PLAZA HOTEL", "bold"))
    for k in range(NF):
        z = G + k * FH
        f.box(0.1, z - 0.05, W - 0.1, z + 0.22, 0.55, lambda w, h: p_solid(w, h, (150, 154, 160)))
        f.rail(0.15, z + 0.22, W - 0.15, z + 1.15, 0.55, (90, 104, 116))
        for j, (x0, x1) in enumerate(((1.25, 3.3), (4.15, 6.25), (7.1, 9.25), (10.05, 12.3))):
            f.hole(x0, z + 0.3, x1, z + 2.6, 0.35, lambda w, h: p_window(w, h, cols=2, glass=(70, 92, 110), frame=(176, 178, 182), pers=0.15 * ((j + k) % 3)))
            if (j + k) % 2 == 0: f.box(x0 + 0.1, z + 0.4, x0 + 0.9, z + 1.0, 0.6, AC)
        for x0, x1 in ((3.3, 4.15), (9.25, 10.05)): f.paint(x0, z + 0.22, x1, z + FH - 0.05, lambda w, h: p_brick(w, h, ladr))
    for x0, x1 in ((0.0, 0.35), (6.45, 6.85), (12.95, W)): f.box(x0, 5.1, x1, H - 0.7, 0.25, lambda w, h: p_solid(w, h, (140, 144, 150)))
    f.box(-0.05, H - 0.7, W + 0.05, H, 0.2, lambda w, h: p_solid(w, h, (150, 154, 160)))
    return [f], dict(width=W, height=round(H, 2), floors=13, tags=["moderna", True], depth=12, pinOnly=True)

# ------------------------------------------------------------------ C07 torre blanca de balcones profundos
@ficha
def a2_torre_blanca():
    """C07: torre blanca moderna sobre pilotes, balcones corridos muy profundos con baranda de vidrio"""
    W, G, FH, NF = 11.0, 5.2, 3.4, 7   # 9 pisos
    H = G + FH * NF + 1.2
    blanco = (236, 236, 232)
    f = Front(W, H, blanco, "revoque_blanco_liso", k=0.45)
    # planta baja retirada: hall vidriado con puerta de madera y una columna
    f.hole(0.3, 0, W - 0.3, 4.4, 2.4, lambda w, h: p_shop(w, h, (200, 200, 196), 4, goods=False, glass=(80, 96, 104)))
    f.paint(4.6, 0.1, 5.9, 3.0, lambda w, h: p_door(w, h, (196, 130, 60), panels=1, fan=0.0, glass=True))
    f.box(2.6, 0, 3.5, 4.4, 0.1, lambda w, h: p_solid(w, h, (226, 226, 222)))
    f.box(-0.3, 4.4, W + 0.3, 5.2, 1.4, lambda w, h: p_solid(w, h, (240, 240, 236)))
    for k in range(NF):
        z = G + k * FH
        f.box(-0.25, z - 0.05, W + 0.25, z + 0.35, 2.0, lambda w, h: p_solid(w, h, (242, 242, 238)))
        f.rail(0.0, z + 0.35, W, z + 1.35, 2.0, (78, 96, 108))
        f.hole(0.7, z + 0.35, W - 0.7, z + 3.0, 0.3, lambda w, h: p_window(w, h, cols=4, glass=(76, 96, 112), frame=(210, 212, 214), pers=0.2 * (k % 2)))
        for x0, x1 in ((-0.25, 0.25), (W - 0.25, W + 0.25)): f.box(x0, z + 0.35, x1, z + FH - 0.05, 2.0, lambda w, h: p_solid(w, h, (228, 228, 224)))
    f.box(-0.25, H - 1.2, W + 0.25, H - 0.85, 2.0, lambda w, h: p_solid(w, h, (242, 242, 238)))
    f.rail(0.0, H - 0.85, W, H, 2.0, (78, 96, 108))
    return [f], dict(width=W, height=round(H, 2), floors=9, tags=["moderna", True], depth=12, pinOnly=True)

# ------------------------------------------------------------------ C10 torre de ladrillo con balcones blancos
@ficha
def a3_torre_ladrillo():
    """C10: torre angosta de ladrillo visto: ventanas a la izquierda y balcones blancos salientes a la derecha"""
    W, G, FH, NF = 8.0, 3.4, 3.0, 7   # 8 pisos
    H = G + FH * NF + 1.0
    ladrillo = (150, 104, 88)
    f = Front(W, H, ladrillo, "revoque_beige_manchado", k=0.6)
    f.paint(0, 0, W, H, lambda w, h: p_brick(w, h, ladrillo))
    f.hole(1.6, 0, 3.0, 2.6, 0.3, lambda w, h: p_door(w, h, (60, 60, 62), panels=2, fan=0.15, glass=True))
    f.hole(3.6, 0, 7.6, 2.9, 1.6, lambda w, h: p_solid(w, h, (34, 32, 30)))
    f.box(0.0, 2.95, W, 3.4, 0.35, lambda w, h: p_solid(w, h, (226, 224, 218)))
    for k in range(NF):
        z = G + k * FH
        f.hole(0.9, z + 0.6, 2.4, z + 2.0, 0.15, lambda w, h: p_window(w, h, cols=2, pers=0.4 + 0.2 * (k % 2), frame=(236, 234, 228)))
        f.hole(3.2, z + 0.3, 7.4, z + 2.4, 0.2, lambda w, h: p_window(w, h, cols=3, pers=0.3 + 0.25 * ((k + 1) % 2), frame=(236, 234, 228)))
        f.box(2.6, z - 0.1, W + 0.1, z + 0.25, 1.3, lambda w, h: p_solid(w, h, (222, 220, 214)))
        f.rail(2.6, z + 0.25, W + 0.1, z + 1.25, 1.3, (226, 224, 218))
        if k % 2 == 0: f.box(2.7, z + 1.4, 3.4, z + 1.9, 0.3, AC)
    f.box(-0.05, H - 1.0, W + 0.05, H, 0.15, lambda w, h: p_solid(w, h, (220, 218, 212)))
    return [f], dict(width=W, height=round(H, 2), floors=8, tags=["moderna", True], depth=11, pinOnly=True)

# ------------------------------------------------------------------ P07 blanco y ladrillo con arco arriba
@ficha
def a4_blanco_ladrillo():
    """P07: 4 plantas + ático con medio punto; recova con columnas beige y locales; terraza con baranda de vidrio"""
    W, H = 13.0, 14.0
    blanco, beige, ladr = (232, 230, 224), (210, 192, 146), (152, 72, 52)
    f = Front(W, H, blanco, "revoque_blanco_liso", k=0.6)
    f.paint(3.6, 3.4, 6.4, 12.6, lambda w, h: p_brick(w, h, ladr))
    f.paint(10.6, 7.9, W, 11.6, lambda w, h: p_brick(w, h, ladr))
    # recova: locales retirados detrás de columnas
    f.hole(0, 0, W, 3.4, 2.0, lambda w, h: p_shop(w, h, (70, 66, 60), 6, door=(0.42, 0.5)))
    for x in (0.1, 3.0, 6.1, 9.1, 12.45): f.box(x, 0, x + 0.45, 3.4, 0.15, lambda w, h: p_solid(w, h, beige))
    f.box(-0.05, 3.4, W + 0.05, 4.0, 0.3, lambda w, h: p_solid(w, h, beige))
    for x0, x1 in ((1.0, 2.6), (4.3, 5.7), (7.4, 9.0), (10.4, 12.0)):
        f.hole(x0, 4.4, x1, 6.0, 0.15, lambda w, h: p_window(w, h, cols=2, pers=0.3, frame=(238, 236, 230)))
    f.box(-0.05, 6.3, W + 0.05, 6.9, 0.6, lambda w, h: p_solid(w, h, beige))
    f.rail(0.0, 6.9, W, 7.9, 0.5, (70, 80, 88))
    for z0 in (8.4, 10.8):
        for x0, x1 in ((1.0, 2.6), (4.3, 5.7), (7.4, 9.0)):
            f.hole(x0, z0, x1, z0 + 1.5, 0.15, lambda w, h: p_window(w, h, cols=2, pers=0.45, frame=(238, 236, 230)))
    f.hole(11.0, 9.0, 12.6, 10.6, 0.15, lambda w, h: p_window(w, h, cols=1, pers=0.6, frame=(238, 236, 230)))
    f.cut(10.4, 11.6, W, H)
    f.paint(0, 12.6, 10.4, H, lambda w, h: p_wall(w, h, beige, "revoque_beige_manchado", 0.8))
    _arched(f, 3.6, 12.0, 6.4, 13.85, 0.2, lambda w, h: p_window(w, h, cols=3, rows=1, glass=(60, 62, 66), frame=(110, 110, 112)))
    f.box(-0.05, 12.5, 10.45, 12.7, 0.15, lambda w, h: p_solid(w, h, _shade(beige, 0.92)))
    return [f], dict(width=W, height=H, floors=4, tags=["moderna", True], depth=12, pinOnly=True)

# ------------------------------------------------------------------ esquinas (convención de K4: esquina en
# (0, 0), frente A por +X mirando a -Y, frente B por +Y mirando a -X, ochava o curva en el medio)
def corner_fronts(WA, WB, H, wall, tile, k, r, kind):
    s2 = 1 / math.sqrt(2)
    fA = Front(WA, H, wall, tile, p0=(r, 0, 0), u=(1, 0, 0), n=(0, -1, 0), k=k)
    fB = Front(WB, H, wall, tile, p0=(0, r + WB, 0), u=(0, -1, 0), n=(-1, 0, 0), k=k)
    mids, pts = [], [(r, 0)]
    if kind == "ochava":
        mids.append(Front(r * math.sqrt(2), H, wall, tile, p0=(0, r, 0), u=(s2, -s2, 0), n=(-s2, -s2, 0), k=k)); pts.append((0, r))
    else:                                     # curva: arco de centro (r, r) en 3 tramos, de (0, r) a (r, 0)
        n = 3
        P = [(r + r * math.cos(math.radians(180 + 90 * i / n)), r + r * math.sin(math.radians(180 + 90 * i / n))) for i in range(n + 1)]
        for a, b in zip(P, P[1:]):
            L = math.dist(a, b); u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
            mids.append(Front(L, H, wall, tile, p0=(a[0], a[1], 0), u=(u[0], u[1], 0), n=(u[1], -u[0], 0), k=k))
        pts += list(reversed(P[:-1]))         # de (r,0) hacia (0,r)
    return fA, mids, fB, pts

def corner_extra(WA, WB, r, D, H, pts):
    def extra(geo, plain, roof, pu):
        XA, YB = r + WA, r + WB
        Pp = lambda x, y, z: [x, y, z]
        geo.face([Pp(XA, 0, 0), Pp(XA, D, 0), Pp(XA, D, H), Pp(XA, 0, H)], pu(plain), (1, 0, 0))
        geo.face([Pp(0, YB, 0), Pp(D, YB, 0), Pp(D, YB, H), Pp(0, YB, H)], pu(plain), (0, 1, 0))
        geo.face([Pp(D, D, 0), Pp(XA, D, 0), Pp(XA, D, H), Pp(D, D, H)], pu(plain), (0, 1, 0))
        geo.face([Pp(D, D, 0), Pp(D, YB, 0), Pp(D, YB, H), Pp(D, D, H)], pu(plain), (1, 0, 0))
        rr = pu(roof)
        # contorno antihorario: (r,0) → (XA,0) → (XA,D) → (D,D) → (D,YB) → (0,YB) → (0,r) → curva/ochava → (r,0)
        outline = [(r, 0), (XA, 0), (XA, D), (D, D), (D, YB), (0, YB)] + list(reversed(pts[1:]))
        geo.face([Pp(x, y, H) for x, y in outline], [rr[0]] * len(outline), (0, 0, 1))
    return extra

@ficha
def k5_esquina_curva_helados():
    """B01-B02: esquina art déco curva de 2 plantas: locales con toldos abajo, banda blanca con ventanitas y cantero arriba"""
    WA, WB, r, H, D = 12.0, 8.0, 3.5, 8.8, 10.0
    blanco, local = (236, 232, 222), (176, 148, 118)
    fA, mids, fB, pts = corner_fronts(WA, WB, H, blanco, "revoque_blanco_liso", 0.5, r, "curva")
    def dress(f, sign=None, shop=True):
        f.band(0, 4.4, lambda w, h: p_wall(w, h, local, "revoque_beige_manchado", 0.7))
        if shop: f.hole(0.25, 0, f.W - 0.25, 3.3, 0.3, lambda w, h: p_shop(w, h, (60, 46, 34), max(1, round(f.W / 2.2)), door=(0.4, 0.6) if f.W < 5 else None))
        if sign: f.box(0.6, 3.45, min(f.W - 0.6, 6.0), 4.2, 0.12, lambda w, h: p_sign(w, h, (94, 58, 36), (240, 226, 196), sign, "serif", border=(206, 150, 80)))
        f.box(-0.02, 4.4, f.W + 0.02, 4.9, 0.9, lambda w, h: p_solid(w, h, (232, 228, 218)))
        f.box(-0.02, 4.9, f.W + 0.02, 5.4, 0.9, lambda w, h: p_wall(w, h, (98, 130, 70), "revoque_beige_manchado", 0.95))
        n = max(1, int(f.W / 1.3))
        for i in range(n):
            x0 = 0.3 + i * (f.W - 0.6) / n
            f.hole(x0 + 0.1, 6.3, x0 + (f.W - 0.6) / n - 0.15, 7.0, 0.12, lambda w, h: p_window(w, h, cols=1, pers=0.5, frame=(240, 238, 232)))
        f.box(-0.02, 7.4, f.W + 0.02, 7.6, 0.15, lambda w, h: p_solid(w, h, (226, 222, 212)))
        f.box(-0.02, 8.5, f.W + 0.02, H, 0.15, lambda w, h: p_solid(w, h, (214, 196, 160)))
    dress(fA, "HELADERÍA"); [dress(m) for m in mids]; dress(fB, "CAFÉ")
    fA.awning(6.6, 11.6, 3.35, 0.5, 1.4, lambda w, h: p_stripes(w, h, (52, 50, 48), (64, 62, 60), 6), 0.25)
    return [fA] + mids + [fB], dict(corner=True, floors=2, height=H, tags=["antigua", True], depth=D, pinOnly=True,
                                     extra=corner_extra(WA, WB, r, D, H, pts))

@ficha
def k6_esquina_bar_deco():
    """P10: esquina art déco curva gris claro: vidrieras entre pilastras, toldo negro corrido, banda negra y filetes rojos"""
    WA, WB, r, H, D = 14.0, 8.0, 2.2, 7.6, 10.0
    gris = (206, 206, 202)
    fA, mids, fB, pts = corner_fronts(WA, WB, H, gris, "revoque_blanco_liso", 0.55, r, "curva")
    def dress(f, sign=False):
        n = max(1, round(f.W / 2.4))
        for i in range(n):
            x0 = i * f.W / n
            f.hole(x0 + 0.35, 0.5, x0 + f.W / n - 0.35, 3.6, 0.25, lambda w, h: p_window(w, h, cols=2, rows=2, glass=(36, 40, 44), frame=(30, 30, 32)))
        f.band(0, 0.5, lambda w, h: p_solid(w, h, (178, 178, 174)))
        f.box(-0.02, 1.7, f.W + 0.02, 3.2, 0.35, lambda w, h: p_solid(w, h, (24, 24, 26)))
        f.box(-0.02, 4.3, f.W + 0.02, 5.2, 0.25, lambda w, h: p_solid(w, h, (28, 28, 30)))
        f.paint(0.3, 5.7, f.W - 0.3, 5.8, lambda w, h: p_solid(w, h, (170, 50, 40)))
        if sign: f.paint(f.W / 2 - 2.0, 5.85, f.W / 2 + 2.0, 6.6, lambda w, h: p_text(w, h, "CERVECERÍA", (40, 86, 52), "bold"))
        f.box(-0.02, 6.8, f.W + 0.02, 7.2, 0.35, lambda w, h: p_solid(w, h, (214, 214, 210)))
    dress(fA, True); [dress(m) for m in mids]; dress(fB)
    return [fA] + mids + [fB], dict(corner=True, floors=2, height=H, tags=["antigua", True], depth=D, pinOnly=True,
                                     extra=corner_extra(WA, WB, r, D, H, pts))

@ficha
def k7_esquina_gris():
    """C02: esquina moderna gris oscura de 2 plantas: ochava con puerta, ventanal doble altura, pilares arriba"""
    WA, WB, r, H, D = 8.3, 6.0, 2.3, 9.3, 10.0
    gris = (124, 126, 124)
    fA, mids, fB, pts = corner_fronts(WA, WB, H, gris, "piedra_almohadillada", 0.35, r, "ochava")
    fC = mids[0]
    fA.hole(0.9, 0.1, 4.6, 6.8, 0.35, lambda w, h: p_window(w, h, cols=2, rows=3, glass=(44, 56, 66), frame=(36, 36, 38)))
    fA.box(0.9, 3.3, 4.6, 3.75, 0.05, lambda w, h: p_solid(w, h, (36, 36, 38)))
    fA.hole(5.9, 0.3, 6.7, 2.7, 0.2, lambda w, h: p_window(w, h, cols=1, glass=(44, 56, 66), frame=(40, 40, 42)))
    fA.box(0.6, 6.8, 4.9, 7.2, 0.25, lambda w, h: p_solid(w, h, (112, 114, 112)))
    fC.hole(0.6, 0, fC.W - 0.6, 3.9, 0.3, lambda w, h: p_door(w, h, (34, 34, 36), panels=2, fan=0.25, glass=True))
    fC.box(0.4, 3.9, fC.W - 0.4, 4.5, 0.15, lambda w, h: p_solid(w, h, (100, 102, 100)))
    fB.hole(2.0, 4.5, 3.6, 6.8, 0.2, lambda w, h: p_window(w, h, cols=2, glass=(44, 56, 66), frame=(40, 40, 42)))
    for f in (fA, fC, fB):
        f.box(-0.02, 8.7, f.W + 0.02, H, 0.2, lambda w, h: p_solid(w, h, (112, 114, 112)))
    for x0 in (0.0, WA - 1.3): fA.box(x0, 0, x0 + 1.3, H, 0.12)
    return [fA, fC, fB], dict(corner=True, floors=2, height=H, tags=["moderna", True], depth=D, pinOnly=True,
                               extra=corner_extra(WA, WB, r, D, H, pts))

# ------------------------------------------------------------------ frentes que faltaban (vuelta de la plaza)
@ficha
def a5_basamento_torres():
    """C08-C09: basamento blanco de una planta delante de las torres gemelas: dos halls vidriados, portón de cochera, cantero"""
    W, H = 22.2, 4.4
    blanco = (236, 236, 232)
    f = Front(W, H, blanco, "revoque_blanco_liso", k=0.45)
    f.band(0, 0.5, lambda w, h: p_solid(w, h, (176, 176, 172)))
    for x0, x1 in ((1.0, 6.0), (12.4, 17.4)):
        f.hole(x0, 0, x1, 3.2, 0.5, lambda w, h: p_shop(w, h, (200, 200, 196), 3, goods=False, glass=(70, 88, 100), door=(0.4, 0.6)))
        f.box(x0, 3.25, x1, 3.75, 0.1, lambda w, h: p_sign(w, h, (40, 70, 130), (240, 240, 240), "HALL", "bold"))
    f.hole(7.2, 0, 11.2, 2.8, 1.2, lambda w, h: p_window(w, h, cols=8, rows=1, glass=(44, 44, 46), frame=(70, 70, 72)))
    f.box(18.4, 0, 21.8, 0.9, 0.6, lambda w, h: p_wall(w, h, (80, 110, 60), "revoque_beige_manchado", 0.95))
    f.box(-0.05, 4.0, W + 0.05, H, 0.3, lambda w, h: p_solid(w, h, (242, 242, 238)))
    return [f], dict(width=W, height=H, floors=1, tags=["moderna", True], depth=6, pinOnly=True)

@ficha
def a6_casa_blanca_postigos():
    """P03 (al lado del Plaza Hotel): casa blanca de 2 plantas con persianas de madera y alero"""
    W, H = 7.2, 7.6
    blanco = (232, 228, 220)
    f = Front(W, H, blanco, "revoque_blanco_liso", k=0.6)
    madera = (150, 100, 60)
    f.hole(0.8, 0, 2.2, 2.6, 0.25, lambda w, h: p_door(w, h, (110, 70, 40), panels=2, fan=0.2))
    f.hole(3.2, 0.6, 6.4, 2.6, 0.2, lambda w, h: p_window(w, h, cols=3, pers=0.85, pers_col=madera))
    f.box(-0.05, 2.9, W + 0.05, 3.2, 1.0, lambda w, h: p_solid(w, h, (220, 218, 212)))
    for x0 in (0.9, 4.1):
        f.hole(x0, 4.0, x0 + 2.2, 6.0, 0.2, lambda w, h: p_window(w, h, cols=2, pers=0.9, pers_col=madera))
    f.box(-0.05, H - 0.4, W + 0.05, H, 0.2, lambda w, h: p_solid(w, h, (222, 220, 214)))
    return [f], dict(width=W, height=H, floors=2, tags=["antigua", False], depth=8, pinOnly=True)

@ficha
def a7_beige_balcones():
    """P04-P05 (al lado del Plaza Hotel): edificio beige de 6 pisos con persianas, balcones de hierro a la derecha y fotocopiadora abajo"""
    W, G, FH, NF = 12.3, 3.6, 2.9, 5
    H = G + FH * NF + 0.8
    beige = (192, 176, 138)
    f = Front(W, H, beige, "revoque_beige_manchado", k=0.75)
    f.hole(0.4, 0, 3.4, 2.9, 0.3, lambda w, h: p_shop(w, h, (90, 60, 40), 2, door=(0.1, 0.4)))
    f.box(0.3, 2.95, 3.5, 3.5, 0.1, lambda w, h: p_sign(w, h, (200, 40, 70), (255, 230, 90), "FOTOCOPIAS", "impact"))
    f.hole(4.0, 0, 5.4, 2.7, 0.3, lambda w, h: p_door(w, h, (120, 76, 44), panels=2, fan=0.2, glass=True))
    f.hole(6.0, 0, 11.8, 2.9, 0.3, lambda w, h: p_shop(w, h, (70, 70, 72), 3))
    for k in range(NF):
        z = G + k * FH
        f.hole(1.4, z + 0.5, 3.0, z + 2.2, 0.15, lambda w, h: p_window(w, h, cols=1, pers=0.55 + 0.15 * (k % 2), frame=(236, 234, 228)))
        f.hole(5.0, z + 0.5, 6.6, z + 2.2, 0.15, lambda w, h: p_window(w, h, cols=1, pers=0.4 + 0.2 * ((k + 1) % 2), frame=(236, 234, 228)))
        f.hole(8.6, z + 0.1, 11.6, z + 2.3, 0.2, lambda w, h: p_window(w, h, cols=2, pers=0.35, frame=(236, 234, 228)))
        f.box(8.3, z - 0.1, 12.0, z + 0.1, 1.0, lambda w, h: p_solid(w, h, (206, 200, 186)))
        f.rail(8.3, z + 0.1, 12.0, z + 1.1, 1.0, (30, 30, 32))
        if k % 2 == 0: f.box(6.9, z + 1.0, 7.7, z + 1.5, 0.3, AC)
    f.box(-0.05, H - 0.8, W + 0.05, H, 0.15, lambda w, h: p_solid(w, h, (206, 194, 160)))
    return [f], dict(width=W, height=round(H, 2), floors=6, tags=["moderna", True], depth=10, pinOnly=True)

@ficha
def a8_estacionamiento_bar():
    """P12: estacionamiento con muro bajo y reja negra (portón), y al lado un barcito de una planta con pérgola de madera"""
    W, H = 10.0, 3.6
    f = Front(W, H, (214, 210, 200), "revoque_blanco_liso", k=0.6)
    # estacionamiento (0-6.6): muro bajo + reja; arriba, cielo
    f.band(0, 0.6, lambda w, h: p_solid(w, h, (176, 172, 164)), 0, 6.6)
    f.rail(0.05, 0.6, 6.55, 2.2, 0.05, (26, 26, 28))
    f.cut(0, 0.6, 6.6, H)
    for x in (0.0, 3.2, 6.4): f.box(x, 0, x + 0.2, 2.3, 0.1, lambda w, h: p_solid(w, h, (150, 146, 140)))
    # barcito (6.6-10)
    f.paint(6.6, 0, W, H, lambda w, h: p_wall(w, h, (196, 170, 128), "revoque_beige_manchado", 0.8))
    f.hole(7.0, 0, 8.2, 2.4, 0.2, lambda w, h: p_door(w, h, (90, 60, 36), panels=1, fan=0.0, glass=True))
    f.hole(8.5, 0.8, 9.7, 2.4, 0.15, lambda w, h: p_window(w, h, cols=2))
    f.box(6.7, 2.6, 9.9, 3.1, 0.12, lambda w, h: p_sign(w, h, (36, 30, 26), (236, 200, 120), "BAR", "serif"))
    f.awning(6.5, W, 3.3, 0.3, 1.6, lambda w, h: p_wood(w, h, (150, 104, 60)), 0.15)
    return [f], dict(width=W, height=H, floors=1, tags=["antigua", True], depth=6, pinOnly=True)

TANDA3 = list(FICHAS)

if __name__ == "__main__":
    ids = sys.argv[1:] or TANDA3
    res = {}
    for name in ids:
        fronts, meta = FICHAS[name]()
        extra = meta.pop("extra", None)
        img, geo = build(fronts, extra_geo=extra, depth=meta.get("depth", 6), aw=2048 if max(f.w for f in fronts) > 900 else 1024)
        n = save(name, img, geo, meta)
        res[name] = dict(caras=n, atlas=list(img.shape[:2]), **{k: v for k, v in meta.items() if k != "tags"})
    print(json.dumps(res, ensure_ascii=False, indent=1))
