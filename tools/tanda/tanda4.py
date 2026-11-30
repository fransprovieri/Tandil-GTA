# Tanda 4 (sin IA): reemplazo de los modelos de Meshy por fichas limpias de pocos polígonos.
# Medidas sacadas de streetview/full/<código>.jpg (48 px = 1 m, la vereda es el borde de abajo).
# m_b1, m_b2, m_b3, m_b5, m_c3 = casas de las facadeModels/pins; m_e2 = torre de balcones curvos
# (piso repetible, 'stack'); m_e3 = oficina vidriada de Chacabuco.
# Usa el pintor y la geometría de tanda.py. Sale public/models/blender/tanda/<id>/atlas.png + geo.json;
# después tools/blender/tanda_build.py arma model.glb.
# Uso: python -I "F:\Tandil GTA\tools\tanda\tanda4.py" [ids]
import math, sys, os, json
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tanda as T
from tanda import (Front, build, save, p_wall, p_window, p_door, p_shop, p_solid, p_sign, p_brick, p_wood,
                   p_chapa, p_rail, p_glass, p_piece, p_strip, p_slats, p_shutter, _shade, _arr, _fill, AC, PPM)

FICHAS = {}
def ficha(f): FICHAS[f.__name__] = f; return f

def stack_meta(W, H, G, FH, NF, floors_real, tags, depth=12, **kw):
    kw.setdefault("pinOnly", True)
    return dict(width=W, floors=floors_real, tags=tags, depth=depth,
                stack=dict(ground=round(G / H, 4), top=round((G + FH * NF) / H, 4), floors=NF, groundHeight=G, floorHeight=FH), **kw)

def p_roller(w, h, col=(60, 58, 56)):
    """persiana de enrollar (cortina de tablillas horizontales)"""
    return p_shutter(w, h, col)

def p_slate(w, h, col=(120, 126, 132)):
    """pizarra de mansarda: escamas redondeadas en hileras"""
    im = _fill(w, h, _shade(col, 0.7)); d = ImageDraw.Draw(im)
    sw, sh = max(6, int(0.3 * PPM)), max(4, int(0.18 * PPM))
    for j, y in enumerate(range(0, h + sh, sh)):
        off = (j % 2) * sw // 2
        for x in range(-off, w + sw, sw):
            f = 0.9 + 0.2 * T.RNG.random()
            d.ellipse([x, y - sh, x + sw - 1, y + sh], fill=_shade(col, f), outline=_shade(col, 0.6))
    return _arr(im)

def p_balusters(w, h, col=(236, 234, 228), every=0.32):
    """balaustrada blanca (balaustres torneados) con fondo transparente"""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    t = max(3, int(0.09 * PPM)); s = max(6, int(every * PPM)); bw = max(3, int(0.09 * PPM))
    d.rectangle([0, 0, w, t], fill=col + (255,)); d.rectangle([0, h - t, w, h], fill=col + (255,))
    for x in range(s // 2, w, s):
        d.rectangle([x - bw // 2, t, x + bw // 2, h - t], fill=_shade(col, 0.92) + (255,))
        d.ellipse([x - bw, int(h * 0.42), x + bw, int(h * 0.62)], fill=col + (255,))
    return _arr(im)

# ------------------------------------------------------------------ B1 Chacabuco (panadería PIN-PUN-PAN)
@ficha
def m_b1():
    """B1: 2 plantas revoque gris claro; panadería con vidriera y cartel en arco, losa en voladizo con baranda
    de hierro trabajada; arriba persianas de enrollar y paños de ladrillo visto"""
    W, H = 8.1, 8.9
    wall = (206, 206, 200)
    f = Front(W, H, wall, "revoque_descascarado", k=0.75)
    f.paint(0, 0, 1.6, 3.6, lambda w, h: p_wall(w, h, (196, 186, 170), "revoque_beige_manchado"))
    f.hole(0.05, 0, 0.3, 2.4, 0.15, lambda w, h: p_door(w, h, (150, 150, 146), panels=3, fan=0.0))
    f.hole(0.5, 0, 1.45, 2.4, 0.18, lambda w, h: p_door(w, h, (150, 150, 146), panels=3, fan=0.18))
    f.paint(6.0, 0, 7.4, 0.9, lambda w, h: p_solid(w, h, (226, 170, 40)))                  # base amarilla del local
    f.hole(2.4, 0.4, 7.4, 2.45, 0.3, lambda w, h: p_shop(w, h, (60, 54, 46), 4, door=(0.68, 0.86)))
    f.paint(2.4, 0, 6.0, 0.4, lambda w, h: p_solid(w, h, (226, 170, 40)))
    f.box(3.55, 2.6, 5.35, 3.2, 0.12, lambda w, h: p_sign(w, h, (196, 44, 40), (250, 236, 210), "PIN-PUN-PAN", "impact", border=(250, 236, 210)))
    f.box(-0.05, 3.85, W + 0.05, 4.45, 0.85, lambda w, h: p_wall(w, h, (196, 196, 190), "revoque_descascarado"))   # losa
    # primer piso
    f.hole(0.2, 4.6, 1.3, 6.7, 0.15, lambda w, h: p_roller(w, h, (202, 202, 198)))
    f.hole(1.65, 4.6, 2.55, 6.7, 0.15, lambda w, h: p_roller(w, h, (202, 202, 198)))
    f.paint(2.85, 4.45, 4.0, 6.9, lambda w, h: p_brick(w, h, (150, 82, 62)))
    f.hole(4.1, 4.6, 5.75, 6.7, 0.15, lambda w, h: p_roller(w, h, (198, 198, 194)))
    f.paint(6.0, 4.45, 7.3, 6.9, lambda w, h: p_brick(w, h, (150, 82, 62)))
    f.hole(7.4, 4.6, W, 6.7, 0.15, lambda w, h: p_roller(w, h, (198, 198, 194)))
    f.rail(0, 4.45, W, 5.45, 0.85, (40, 40, 42), ornate=True)
    f.box(-0.05, 6.9, W + 0.05, 7.25, 0.15, lambda w, h: p_solid(w, h, (214, 214, 208)))
    f.box(-0.05, H - 0.2, W + 0.05, H, 0.08, lambda w, h: p_solid(w, h, (220, 220, 214)))
    return [f], dict(width=W, height=H, floors=2, tags=["moderna", False], depth=8, pinOnly=True)

# ------------------------------------------------------------------ B2 General Pinto
@ficha
def m_b2():
    """B2: 2 plantas revoque gris; local con carpintería de madera, entrada oscura y portón de madera;
    losa corrida con baranda de caño, ventanal de madera y persiana de madera arriba"""
    W, H = 10.4, 8.4
    wall = (176, 178, 172)
    f = Front(W, H, wall, "revoque_blanco_liso", k=0.7)
    f.paint(0, 0, W, 0.5, lambda w, h: p_solid(w, h, (52, 54, 56)))                        # zócalo negro
    f.hole(0.05, 0, 1.25, 2.4, 0.6, lambda w, h: p_solid(w, h, (40, 38, 36)))              # zaguán
    f.hole(2.2, 0, 6.1, 2.6, 0.25, lambda w, h: p_shop(w, h, (130, 82, 46), 4, door=(0.42, 0.62), glass=(70, 80, 84)))
    f.hole(7.0, 0, 9.8, 2.7, 0.2, lambda w, h: p_wood(w, h, (150, 98, 56)))
    f.box(1.95, 2.6, 6.35, 2.75, 0.06, lambda w, h: p_solid(w, h, (160, 162, 156)))
    f.box(-0.05, 3.55, W + 0.05, 4.4, 1.0, lambda w, h: p_wall(w, h, (184, 186, 180), "revoque_blanco_liso"))
    f.hole(0.55, 4.4, 5.0, 6.05, 0.2, lambda w, h: p_window(w, h, frame=(134, 84, 46), cols=4, rows=1))
    f.hole(7.1, 4.4, 9.3, 6.05, 0.2, lambda w, h: p_wood(w, h, (160, 104, 62)))
    f.box(0.45, 6.05, 5.1, 6.25, 0.1, lambda w, h: p_solid(w, h, (134, 84, 46)))
    f.rail(0, 4.4, W, 5.4, 1.0, (52, 44, 40))
    f.box(-0.05, 6.55, W + 0.05, 6.7, 0.05, lambda w, h: p_solid(w, h, (160, 162, 156)))
    return [f], dict(width=W, height=H, floors=2, tags=["moderna", False], depth=8, pinOnly=True)

# ------------------------------------------------------------------ B3 San Martín (mercería)
@ficha
def m_b3():
    """B3: frente de piedra almohadillada beige con cornisa y friso; mercería vidriada con cartel, puerta
    de reja con arco a la izquierda y marquesina de chapa con ménsulas de hierro"""
    W, H = 8.2, 8.1
    wall = (200, 186, 158)
    f = Front(W, H, wall, "piedra_almohadillada", k=0.75)
    f.hole(0.05, 0, 0.95, 3.6, 0.25, lambda w, h: p_piece(w, h, "puerta_reja_escuela"))
    f.hole(2.1, 0, 7.3, 2.45, 0.3, lambda w, h: p_shop(w, h, (60, 60, 62), 3, door=(0.0, 0.25)))
    f.box(2.05, 2.5, 7.35, 3.35, 0.12, lambda w, h: p_sign(w, h, (226, 222, 214), (70, 40, 44), "MERCERÍA", "serif", border=(120, 40, 50)))
    f.awning(0.0, W, 3.95, 0.35, 1.3, lambda w, h: p_chapa(w, h, (54, 54, 56)), 0.08)
    for x in (0.0, W - 0.35): f.box(x, 0, x + 0.35, 6.6, 0.12)                             # pilastras
    f.box(-0.08, 6.6, W + 0.08, 6.95, 0.25, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.03)))
    f.paint(0.4, 7.0, W - 0.4, 7.75, lambda w, h: p_strip(w, h, "zocalo_escuela", _shade(wall, 0.98)))
    f.box(-0.12, 7.75, W + 0.12, H, 0.3, lambda w, h: p_strip(w, h, "cornisa_banco", _shade(wall, 1.05)))
    return [f], dict(width=W, height=H, floors=2, tags=["antigua", False], depth=8, pinOnly=True)

# ------------------------------------------------------------------ B5 Chacabuco (casa con mansarda)
@ficha
def m_b5():
    """B5: casa de 2 plantas de ladrillo claro y revoque crema; arcos rebajados con cortinas abajo,
    persianas oscuras y balaustrada blanca arriba, aire split y mansarda de pizarra"""
    W, H = 7.1, 8.6
    wall = (226, 196, 160)
    f = Front(W, H, wall, "revoque_beige_manchado", k=0.7)
    for x0, x1 in ((0.0, 0.55), (3.8, 4.95)):
        f.paint(x0, 0, x1, 3.2, lambda w, h: p_brick(w, h, (214, 178, 136)))
        f.paint(x0, 3.45, x1, 6.6, lambda w, h: p_brick(w, h, (214, 178, 136)))
    bg0 = f.img[f.py(2.45):f.py(0), :].copy()
    for x0, x1 in ((0.6, 3.75), (5.0, W)):
        sub = bg0[:, f.px(x0):f.px(x1)]
        f.hole(x0, 0, x1, 2.45, 0.2, lambda w, h, sub=sub: p_window(w, h, cols=3, frame=(240, 238, 232), glass=(206, 206, 200)))
    f.box(-0.05, 3.1, W + 0.05, 3.45, 0.6, lambda w, h: p_solid(w, h, (236, 228, 214)))
    for x0, x1 in ((0.4, 3.2), (4.45, W)):
        f.hole(x0, 3.45, x1, 5.9, 0.2, lambda w, h: p_roller(w, h, (40, 40, 44)))
    f.rail(0.0, 3.45, W, 4.65, 0.6, (236, 234, 228))                                         # baranda blanca
    f.box(3.4, 6.0, 4.3, 6.55, 0.3, AC)
    f.box(-0.08, 6.6, W + 0.08, 6.9, 0.25, lambda w, h: p_solid(w, h, (236, 228, 214)))
    f.awning(-0.05, W + 0.05, H, H - 6.9, 0.55, lambda w, h: p_slate(w, h), 0.0)          # mansarda
    return [f], dict(width=W, height=H, floors=2, tags=["antigua", False], depth=8, pinOnly=True)

# ------------------------------------------------------------------ C3 Belgrano (casona italianizante)
@ficha
def m_c3():
    """C3: casona italianizante gris de 2 plantas con bow-window central (sale 0,6 m) rematado en frontón
    curvo; balcón de hierro, balaustradas, postigos de madera, puerta de madera y pretil de balaustres"""
    W, H = 10.2, 11.3
    wall = (206, 206, 198)
    f = Front(W, H, wall, "revoque_descascarado", k=0.8)
    f.paint(0, 0, W, 0.5, lambda w, h: p_solid(w, h, (150, 150, 144)))
    wood = (150, 116, 80)
    # izquierda
    f.hole(1.75, 0.8, 3.25, 3.7, 0.25, lambda w, h: p_window(w, h, cols=2, rows=2, frame=(236, 234, 228)))
    f.rail(1.45, 0.75, 3.55, 1.7, 0.25, (30, 30, 32))
    f.hole(1.75, 5.4, 3.25, 7.6, 0.25, lambda w, h: p_slats(w, h, wood, (90, 64, 40), 0.12, 0.04))
    f.box(1.25, 4.75, 3.85, 4.95, 0.65, lambda w, h: p_solid(w, h, (186, 186, 180)))
    f.rail(1.25, 4.95, 3.85, 5.85, 0.65, (30, 30, 32), ornate=True)
    # derecha: puerta de madera y ventana con balaustrada
    f.hole(8.45, 0, 9.6, 3.65, 0.3, lambda w, h: p_door(w, h, (98, 66, 40), panels=3, fan=0.2, glass=True))
    f.hole(8.45, 5.4, 9.6, 7.5, 0.25, lambda w, h: p_window(w, h, cols=2, frame=(236, 234, 228), pers=0.2))
    f.box(8.25, 4.8, 9.8, 5.0, 0.3, lambda w, h: p_solid(w, h, (186, 186, 180)))
    f.rails.append((8.25, 5.0, 9.8, 5.65, 0.3, (226, 224, 218), False, True))
    # bow-window central (sale 0,6 m): caja con su propio dibujo
    def bow(w, h):
        a = p_wall(w, h, _shade(wall, 1.02), "revoque_descascarado", 0.8)
        im = Image.fromarray(a, "RGBA")
        def put(x0, z0, x1, z1, arr):                          # z medidos desde z=3.8 (abajo de la caja)
            X0, X1 = int(x0 * PPM), int(x1 * PPM); Y0, Y1 = int((6.2 - z1) * PPM), int((6.2 - z0) * PPM)
            im.paste(Image.fromarray(arr(X1 - X0, Y1 - Y0), "RGBA"), (X0, Y0))
        put(0.35, 1.7, 1.15, 3.8, lambda w, h: p_slats(w, h, wood, (90, 64, 40), 0.12, 0.04))
        put(1.45, 1.7, 3.1, 3.8, lambda w, h: p_window(w, h, cols=2, rows=2, frame=(236, 234, 228)))
        put(0.2, 0.9, 3.2, 1.55, lambda w, h: p_strip(w, h, "balaustrada_municipio", _shade(wall, 0.95)))
        return np.asarray(im)
    f.box(4.7, 3.8, 8.1, 10.0, 0.6, bow)
    f.box(4.55, 3.55, 8.25, 3.8, 0.75, lambda w, h: p_solid(w, h, (190, 190, 184)))
    f.hole(5.6, 0.6, 7.1, 3.4, 0.25, lambda w, h: p_slats(w, h, wood, (90, 64, 40), 0.12, 0.04))
    f.rail(5.4, 0.55, 7.3, 1.5, 0.25, (30, 30, 32))
    # cornisa y pretil (el frontón curvo del medio se pinta en la caja de arriba)
    f.box(-0.1, 8.5, W + 0.1, 9.0, 0.35, lambda w, h: p_strip(w, h, "cornisa_municipio", _shade(wall, 1.02)))
    for x0, x1 in ((0.0, 4.6), (8.2, W)):
        f.paint(x0, 9.0, x1, 10.4, lambda w, h: p_strip(w, h, "balaustrada_municipio", wall))
    f.box(4.7, 10.0, 8.1, H, 0.6, lambda w, h: p_piece(w, h, "ventana_arco_piedra", wall))
    f.cut(0.0, 10.4, 4.7, H); f.cut(8.1, 10.4, W, H)
    return [f], dict(width=W, height=H, floors=2, tags=["antigua", True], depth=10, pinOnly=True)

# ------------------------------------------------------------------ E3 Chacabuco (oficina vidriada)
@ficha
def m_e3():
    """E3: oficina de 4 plantas; abajo entrada vidriada y puerta de reja; caja negra con carteles de
    seguros y ventanal; arriba terraza retirada y muro cortina azul; el tramo derecho tiene sólo 2 plantas"""
    W, H = 10.3, 17.0
    wall = (214, 214, 210)
    f = Front(W, H, wall, "revoque_blanco_liso", k=0.5)
    f.hole(1.55, 0, 6.45, 2.95, 0.3, lambda w, h: p_shop(w, h, (200, 200, 198), 3, goods=False, door=(0.35, 0.65)))
    f.hole(8.3, 0, 10.2, 2.7, 0.2, lambda w, h: p_slats(w, h, (230, 230, 226), (70, 70, 72), 0.14, 0.05))
    f.box(0.15, 1.2, 1.2, 1.9, 0.05, lambda w, h: p_sign(w, h, (30, 30, 34), (230, 230, 230), "SANCOR", "bold"))
    def caja(w, h):
        a = p_solid(w, h, (34, 34, 38)); im = Image.fromarray(a, "RGBA")
        def put(x0, z0, x1, z1, arr):                          # x desde 1.15, z desde 3.0
            X0, X1 = int(x0 * PPM), int(x1 * PPM); Y0, Y1 = int((6.25 - z1) * PPM), int((6.25 - z0) * PPM)
            im.paste(Image.fromarray(arr(X1 - X0, Y1 - Y0), "RGBA"), (X0, Y0))
        put(0.5, 4.6, 6.0, 6.2, lambda w, h: p_sign(w, h, (30, 40, 130), (240, 240, 250), "Horacio F. Morrone", "serif", sub="SEGUROS · ORGANIZADOR DE ZONA"))
        put(0.95, 1.9, 5.3, 4.3, lambda w, h: p_window(w, h, cols=5, rows=2, glass=(70, 110, 150), frame=(30, 30, 34)))
        put(7.5, 1.9, 9.05, 3.3, lambda w, h: p_window(w, h, cols=2, glass=(80, 120, 150), frame=(30, 30, 34)))
        put(0.15, 0.35, 5.95, 1.4, lambda w, h: p_sign(w, h, (24, 24, 26), (226, 226, 220), "FEDERACION PATRONAL", "serif", border=(200, 200, 196), sub="SEGUROS S.A."))
        return np.asarray(im)
    f.box(1.15, 3.0, W, 9.25, 0.3, caja)
    # arriba a la izquierda: terraza retirada, losa y muro cortina
    f.hole(2.3, 9.4, 6.6, 11.2, 0.9, lambda w, h: p_window(w, h, cols=3, glass=(60, 70, 80), frame=(220, 220, 216)))
    f.rail(2.3, 9.4, 6.6, 10.3, 0.0, (60, 62, 66))
    f.box(-0.05, 11.2, 7.5, 12.7, 0.25, lambda w, h: p_solid(w, h, (196, 196, 192)))
    f.paint(0, 12.7, 5.7, H, lambda w, h: p_window(w, h, cols=4, rows=3, glass=(52, 92, 150), frame=(70, 90, 120)))
    f.box(0, 12.7, 5.7, H, 0.12, lambda w, h: p_window(w, h, cols=4, rows=3, glass=(52, 92, 150), frame=(70, 90, 120)))
    f.paint(5.7, 12.7, 6.55, H, lambda w, h: p_solid(w, h, (50, 52, 56)))
    f.cut(7.5, 9.25, W, H)
    return [f], dict(width=W, height=H, floors=5, tags=["moderna", True], depth=10, pinOnly=True)

# ------------------------------------------------------------------ E2 torre de balcones curvos
@ficha
def m_e2():
    """E2: torre de departamentos: dos pilares de ladrillo claro con ventanas y, al medio, balcones curvos
    blancos (losa con cielorraso de madera y baranda de caño) que salen 2,4 m; hall vidriado abajo"""
    W, G, FH, NF = 14.0, 3.6, 2.9, 6
    H = G + FH * NF + 3.6
    brick = (192, 168, 136)
    f = Front(W, H, (238, 236, 230), "revoque_blanco_liso", k=0.4)
    XA, XB = 3.4, 10.6                                              # paño central (balcones)
    for x0, x1 in ((0, XA), (XB, W)): f.paint(x0, 0, x1, H, lambda w, h: p_brick(w, h, brick))
    # hall
    f.hole(5.4, 0, 8.6, 2.8, 0.4, lambda w, h: p_shop(w, h, (40, 40, 42), 3, goods=False, door=(0.3, 0.7)))
    for x in (4.85, 9.15): f.box(x - 0.08, 1.6, x + 0.08, 2.1, 0.12, lambda w, h: p_solid(w, h, (60, 60, 62)))
    f.box(5.6, 2.95, 8.4, 3.3, 0.05, lambda w, h: p_sign(w, h, (238, 236, 230), (60, 60, 62), "440", "bold"))
    f.box(0.0, 0, XA, 0.9, 0.5, lambda w, h: p_solid(w, h, (74, 96, 52)))                     # cercos bajos
    f.box(XB, 0, W, 0.9, 0.5, lambda w, h: p_solid(w, h, (74, 96, 52)))
    zs = [G + FH * k for k in range(NF + 1)]                        # pisos con balcón (el último = remate)
    for z in [0.25] + zs:
        for x0 in (0.5, XB + 1.0):
            if z < 1: continue
            f.hole(x0 + (0.4 if x0 < 1 else 0.0), z + 0.6, x0 + (2.0 if x0 < 1 else 1.7), z + 2.0, 0.15,
                   lambda w, h: p_window(w, h, cols=2, pers=0.35 + 0.3 * T.RNG.random(), frame=(240, 240, 236)))
        f.hole(XA + 0.5, z + 0.05, XB - 0.5, z + 2.45, 0.6, lambda w, h: p_window(w, h, cols=4, glass=(80, 100, 112), frame=(236, 236, 232)))
    # marcador de regiones para los balcones curvos (cajas degeneradas: sólo ponen la textura en el atlas)
    # (cajas escondidas dentro del edificio, del tamaño real de cada pieza: así su textura entra entera en el atlas)
    LB = XB - XA + 0.4
    f.box(XA, 1.0, XA + LB, 2.0, -1.0, lambda w, h: p_wall(w, h, (240, 238, 232), "revoque_blanco_liso", 0.4), back=-1.2)
    f.box(XA, 1.0, XA + LB, 2.0, -1.0, lambda w, h: p_wood(w, h, (140, 84, 48)), back=-1.2)
    f.box(XA, 1.0, XA + LB, 2.05, -1.0, lambda w, h: p_rail(w, h, (70, 72, 76), every=0.14), back=-1.2)
    MK = len(f.boxes) - 3
    D = 12.0
    def extra(geo, plain, roof, pu):
        geo.alpha = True
        def UV(reg, s, t):
            q = pu(reg); bl, br, tl = np.array(q[0]), np.array(q[1]), np.array(q[3])
            return (bl + s * (br - bl) + t * (tl - bl)).tolist()
        rs, rw, rr = (f.boxes[MK + i][-1] for i in range(3))
        regs = [(r[0], r[1], r[2], r[3]) for r in (rs, rw, rr)]
        n, OUT = 12, 2.4
        xs = [XA - 0.2 + (XB - XA + 0.4) * i / n for i in range(n + 1)]
        off = [OUT * math.sin(math.pi * i / n) ** 0.7 for i in range(n + 1)]
        for k, z in enumerate(zs):
            zt, zb = z + 0.05, z - 0.3
            last = k == len(zs) - 1
            for i in range(n):
                a0, a1 = f.P(xs[i], zt, off[i]), f.P(xs[i + 1], zt, off[i + 1])
                w0, w1 = f.P(xs[i], zt, 0), f.P(xs[i + 1], zt, 0)
                s0, s1 = i / n, (i + 1) / n
                geo.face([w0, w1, a1, a0], [UV(regs[0], s0, 0), UV(regs[0], s1, 0), UV(regs[0], s1, 1), UV(regs[0], s0, 1)], (0, 0, 1))
                b0, b1 = f.P(xs[i], zb, off[i]), f.P(xs[i + 1], zb, off[i + 1])
                v0, v1 = f.P(xs[i], zb, 0), f.P(xs[i + 1], zb, 0)
                geo.face([v0, v1, b1, b0], [UV(regs[1], s0, 0), UV(regs[1], s1, 0), UV(regs[1], s1, 1), UV(regs[1], s0, 1)], (0, 0, -1))
                nrm = np.cross(np.array(a1) - np.array(a0), (0, 0, 1)) * -1
                if np.dot(nrm, f.n) < 0: nrm = -nrm
                geo.face([b0, b1, a1, a0], [UV(regs[0], s0, 0), UV(regs[0], s1, 0), UV(regs[0], s1, 0.15), UV(regs[0], s0, 0.15)], nrm)
                r0, r1 = f.P(xs[i], zt + 1.05, off[i]), f.P(xs[i + 1], zt + 1.05, off[i + 1])
                geo.face([a0, a1, r1, r0], [UV(regs[2], s0, 0), UV(regs[2], s1, 0), UV(regs[2], s1, 1), UV(regs[2], s0, 1)], nrm)
        # costados y techo
        Pp = lambda x, z, d: f.P(x, z, -d)
        for x, want in ((0.0, -f.u), (W, f.u)):
            geo.face([Pp(x, 0, 0), Pp(x, 0, D), Pp(x, H, D), Pp(x, H, 0)], pu(plain), want)
        geo.face([Pp(0, H, 0), Pp(W, H, 0), Pp(W, H, D), Pp(0, H, D)], pu(roof), (0, 0, 1))
    return [f], stack_meta(W, H, G, FH, NF, 9, ["moderna", True], depth=D, extra=extra)

# ------------------------------------------------------------------ Casa de la Cultura (esquina con torre)
@ficha
def m_cultura():
    """Casa de la Cultura: esquina de 2 plantas de piedra almohadillada beige y zócalo rosado; arcos abajo,
    balcones de hierro y uno central de balaustres arriba, pretil de balaustres, cartel vertical y torre
    redonda en la esquina con tambor de óculos, cúpula de pizarra y aguja.
    Ejes como unicos.py: frente principal sobre y=0 (mira a -Y) de x=-W a la esquina (0,0); el costado sigue por x=0."""
    from unicos import arc_fronts, poly_close
    W, DST, R = 13.3, 16.3, 2.3
    WM, DS = W - R, DST - R
    H1, H2, HC, H = 4.6, 8.6, 9.3, 10.4                     # piso 1, cornisa, pretil, alto total
    wall, pink, white = (216, 198, 162), (196, 150, 140), (236, 230, 216)
    iron = (30, 30, 32)
    def common(f):
        f.band(0, 1.1, T.p_wall(f.w, f.px(1.1), pink, "revoque_beige_manchado", 0.8))
        f.box(-0.02, 1.1, f.W + 0.02, 1.3, 0.12, lambda w, h: p_solid(w, h, _shade(wall, 0.95)))
        f.box(-0.05, H1 - 0.3, f.W + 0.05, H1, 0.2, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.03)))
        f.box(-0.1, H2, f.W + 0.1, HC, 0.4, lambda w, h: p_strip(w, h, "cornisa_municipio", _shade(wall, 1.04)))
        f.box(-0.05, HC, f.W + 0.05, H, 0.15, lambda w, h: p_strip(w, h, "balaustrada_municipio", _shade(wall, 1.05)))
    def bay(f, c, ground="win", upper="iron", wd=1.4):
        bg = f.img
        if ground == "door":
            sub = bg[f.py(H1 - 0.5):f.py(0.0), f.px(c - 0.8):f.px(c + 0.8)].copy()
            f.hole(c - 0.8, 0.0, c + 0.8, H1 - 0.5, 0.35, lambda w, h, sub=sub: p_door(w, h, (92, 58, 34), panels=3, fan=0.3, glass=True, arch=True, bg=sub[:h, :w]))
        else:
            sub = bg[f.py(H1 - 0.6):f.py(1.4), f.px(c - wd / 2):f.px(c + wd / 2)].copy()
            f.hole(c - wd / 2, 1.4, c + wd / 2, H1 - 0.6, 0.25, lambda w, h, sub=sub: p_window(w, h, cols=2, rows=3, frame=(236, 234, 228), arch=True, bg=sub[:h, :w]))
            f.rail(c - wd / 2, 1.4, c + wd / 2, 2.2, 0.12, iron, ornate=True)
        z0, z1 = H1 + 0.55, H2 - 0.45
        if upper == "arch":
            sub = bg[f.py(z1):f.py(z0), f.px(c - wd / 2):f.px(c + wd / 2)].copy()
            f.hole(c - wd / 2, z0, c + wd / 2, z1, 0.25, lambda w, h, sub=sub: p_window(w, h, cols=2, rows=3, frame=(236, 234, 228), arch=True, bg=sub[:h, :w]))
        else:
            f.hole(c - wd / 2, z0, c + wd / 2, z1, 0.25, lambda w, h: p_window(w, h, cols=2, rows=3, frame=(236, 234, 228), pers=0.15))
            f.box(c - wd / 2 - 0.25, z1, c + wd / 2 + 0.25, z1 + 0.35, 0.2, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.04)))
        if upper == "balustre":
            f.box(c - wd / 2 - 0.5, z0 - 0.25, c + wd / 2 + 0.5, z0, 0.7, lambda w, h: p_solid(w, h, _shade(wall, 0.92)))
            f.box(c - wd / 2 - 0.5, z0, c + wd / 2 + 0.5, z0 + 0.95, 0.7, lambda w, h: p_strip(w, h, "balaustrada_municipio", _shade(wall, 1.05)))
        else:
            f.box(c - wd / 2 - 0.3, z0 - 0.2, c + wd / 2 + 0.3, z0, 0.45, lambda w, h: p_solid(w, h, _shade(wall, 0.92)))
            f.rail(c - wd / 2 - 0.3, z0, c + wd / 2 + 0.3, z0 + 0.9, 0.45, iron, ornate=True)
    def pilasters(f, xs):
        for x in xs: f.box(x - 0.22, 1.3, x + 0.22, H2, 0.1)
    # frente principal (mira a la plaza)
    fm = Front(WM, H, wall, "piedra_almohadillada", p0=(-W, 0, 0), u=(1, 0, 0), n=(0, -1, 0), k=0.75)
    common(fm)
    cs = [WM * (i + 0.5) / 4 for i in range(4)]
    bay(fm, cs[0], "win", "iron"); bay(fm, cs[1], "win", "balustre"); bay(fm, cs[2], "door", "arch"); bay(fm, cs[3], "win", "arch")
    pilasters(fm, [0.25] + [WM * i / 4 for i in (1, 2, 3)])
    def banner(w, h):
        s = p_sign(h, w, (28, 28, 30), (236, 236, 236), "CASA DE LA CULTURA", "bold")
        return np.ascontiguousarray(np.rot90(s, 1))
    fm.box(cs[3] - WM / 8 - 0.4, 3.2, cs[3] - WM / 8 + 0.35, 8.0, 0.35, banner)
    # esquina redondeada (centro (-R, R)) y costado
    arcs = arc_fronts(-R, R, R, -90, 0, 3, H, wall, "piedra_almohadillada", 0.75)
    for k, f in enumerate(arcs):
        common(f)
        if k == 1:
            f.hole(0.15, 1.4, f.W - 0.15, H1 - 0.6, 0.2, lambda w, h: p_window(w, h, cols=1, rows=3, frame=(236, 234, 228)))
            f.hole(0.15, H1 + 0.55, f.W - 0.15, H2 - 0.45, 0.2, lambda w, h: p_window(w, h, cols=1, rows=3, frame=(236, 234, 228)))
            f.box(0.0, H1 + 0.35, f.W, H1 + 0.55, 0.4, lambda w, h: p_solid(w, h, _shade(wall, 0.92)))
            f.rail(0.0, H1 + 0.55, f.W, H1 + 1.45, 0.4, iron, ornate=True)
    fs = Front(DS, H, wall, "piedra_almohadillada", p0=(0, R, 0), u=(0, 1, 0), n=(1, 0, 0), k=0.75)
    common(fs)
    for i in range(4): bay(fs, DS * (i + 0.5) / 4, "win", "iron" if i % 2 == 0 else "arch")
    pilasters(fs, [DS * i / 4 for i in (1, 2, 3)] + [DS - 0.25])
    # regiones del tambor, la cúpula y la aguja (cajas escondidas dentro del edificio)
    def drum(w, h):
        a = T.p_wall(w, h, _shade(wall, 1.02), "revoque_beige_manchado", 0.7)
        im = Image.fromarray(a, "RGBA"); d = ImageDraw.Draw(im)
        cx, cy, rx, ry = w // 2, int(h * 0.5), int(w * 0.18), int(h * 0.22)
        d.ellipse([cx - rx - 4, cy - ry - 4, cx + rx + 4, cy + ry + 4], fill=_shade(wall, 0.8) + (255,))
        d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(40, 46, 54, 255))
        d.rectangle([0, 0, w, int(h * 0.1)], fill=_shade(wall, 0.85) + (255,))
        return np.asarray(im)
    marks = [(drum, 1.6, 2.6), (lambda w, h: p_slate(w, h, (92, 98, 108)), 2.4, 2.4), (lambda w, h: p_solid(w, h, (44, 46, 50)), 0.5, 0.5)]
    for i, (pnt, mw, mh) in enumerate(marks):
        fm.box(1.0 + 3 * i, 1.5, 1.0 + 3 * i + mw, 1.5 + mh, -1.0, pnt, back=-1.2)
    MK = len(fm.boxes) - 3
    pts = [(-W, 0), (-R, 0)] + [(-R + R * math.cos(math.radians(a)), R + R * math.sin(math.radians(a))) for a in (-60, -30)] + [(0, R), (0, DST), (-W, DST)]
    def extra(geo, plain, roof, pu):
        poly_close(geo, pts, H, plain, roof, pu, front_edges=(0, 1, 2, 3, 4))
        regs = [fm.boxes[MK + i][-1] for i in range(3)]
        def UV(reg, s, t):
            q = pu(reg); bl, br, tl = np.array(q[0]), np.array(q[1]), np.array(q[3])
            return (bl + s * (br - bl) + t * (tl - bl)).tolist()
        def lathe(prof, reg, sides=12, rep=1):
            cx, cy = -R, R
            for j in range(len(prof) - 1):
                (r0, z0), (r1, z1) = prof[j], prof[j + 1]
                for k in range(sides):
                    a0, a1 = 2 * math.pi * k / sides, 2 * math.pi * (k + 1) / sides
                    p = lambda r, a, z: [cx + r * math.cos(a), cy + r * math.sin(a), z]
                    s0, s1 = (k * rep / sides) % 1, (k * rep / sides) % 1 + rep / sides
                    t0, t1 = j / (len(prof) - 1), (j + 1) / (len(prof) - 1)
                    want = (math.cos((a0 + a1) / 2), math.sin((a0 + a1) / 2), (r0 - r1) * 2)
                    if r1 < 1e-4: geo.face([p(r0, a0, z0), p(r0, a1, z0), p(0, 0, z1)], [UV(reg, s0, t0), UV(reg, s1, t0), UV(reg, (s0 + s1) / 2, t1)], want)
                    else: geo.face([p(r0, a0, z0), p(r0, a1, z0), p(r1, a1, z1), p(r1, a0, z1)], [UV(reg, s0, t0), UV(reg, s1, t0), UV(reg, s1, t1), UV(reg, s0, t1)], want)
        RD = R - 0.1
        lathe([(RD, H), (RD, H + 2.8)], regs[0], 12, rep=4)                                         # tambor con 4 óculos
        lathe([(RD + 0.25, H + 2.8), (RD + 0.25, H + 3.1)], regs[2], 12)                            # cornisa del tambor
        lathe([(RD + 0.1, H + 3.1), (RD * 0.95, H + 3.9), (RD * 0.7, H + 4.7), (RD * 0.35, H + 5.3), (0.25, H + 5.5)], regs[1], 12, rep=2)
        lathe([(0.25, H + 5.5), (0.3, H + 5.8), (0.12, H + 6.1), (0.0, H + 7.2)], regs[2], 6)       # linterna y aguja
    return [fm] + arcs + [fs], dict(extra=extra, corner=True, height=H, footprint=[W, DST], depth=DST)

TANDA4 = list(FICHAS)

if __name__ == "__main__":
    ids = sys.argv[1:] or TANDA4
    res = {}
    for name in ids:
        fronts, meta = FICHAS[name]()
        extra = meta.pop("extra", None)
        img, geo = build(fronts, extra_geo=extra, depth=meta.get("depth", 6), aw=2048 if max(f.w for f in fronts) > 900 else 1024)
        n = save(name, img, geo, meta)
        res[name] = dict(caras=n, atlas=list(img.shape[:2]), **{k: v for k, v in meta.items() if k != "tags"})
    print(json.dumps(res, ensure_ascii=False, indent=1))
