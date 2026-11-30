# Tanda 5 (sin IA): 10 frentes genéricos para rellenar el mapa y dejar de usar los moldeables.
# Seis salen de capturas de Street View que no se habían usado (streetview/full/<código>.jpg, 48 px = 1 m):
#   n_a4 (San Martín), n_a6 (Chacabuco), n_b4 (9 de Julio), n_b6 (14 de Julio), n_e1 y n_t8 (torres, piso repetible)
# y cuatro son frentes típicos de Tandil: n_chorizo, n_cochera, n_almacen, n_ladrillo3.
# Uso: python -I "F:\Tandil GTA\tools\tanda\tanda5.py" [ids]  ->  después tools/blender/tanda_build.py
import math, sys, os, json
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tanda as T
from tanda import (Front, build, save, p_wall, p_window, p_door, p_shop, p_solid, p_sign, p_brick, p_wood,
                   p_chapa, p_rail, p_piece, p_strip, p_slats, p_shutter, p_stripes, _shade, AC, PPM)
from tanda4 import p_roller, stack_meta

FICHAS = {}
def ficha(f): FICHAS[f.__name__] = f; return f
def meta(W, H, floors, tags, depth=8, **kw): return dict(width=W, height=H, floors=floors, tags=tags, depth=depth, **kw)

@ficha
def n_a4():
    """A4: casa blanca de una planta: dos ventanas con arco y rejita baja, puerta con arco, cornisa y pretil"""
    W, H = 7.9, 5.6
    wall = (226, 224, 216)
    f = Front(W, H, wall, "revoque_blanco_liso", k=0.6)
    f.paint(0, 0, W, 0.7, lambda w, h: p_solid(w, h, (200, 198, 190)))
    bg = f.img
    for x0 in (0.8, 3.0):
        sub = bg[f.py(3.4):f.py(0.9), f.px(x0):f.px(x0 + 1.15)].copy()
        f.hole(x0, 0.9, x0 + 1.15, 3.4, 0.25, lambda w, h, sub=sub: p_window(w, h, cols=2, rows=2, frame=(236, 234, 228), arch=True, bg=sub[:h, :w]))
        f.rail(x0 - 0.05, 0.9, x0 + 1.2, 1.55, 0.12, (30, 30, 32))
    sub = bg[f.py(3.3):f.py(0.0), f.px(5.4):f.px(6.4)].copy()
    f.hole(5.4, 0, 6.4, 3.3, 0.25, lambda w, h, sub=sub: p_door(w, h, (232, 230, 224), panels=3, fan=0.25, arch=True, bg=sub[:h, :w]))
    f.box(-0.1, 4.1, W + 0.1, 4.45, 0.25, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.03)))
    f.box(-0.05, H - 0.2, W + 0.05, H, 0.1, lambda w, h: p_solid(w, h, _shade(wall, 1.04)))
    return [f], meta(W, H, 1, ["antigua", False])

@ficha
def n_a6():
    """A6: casa colorada de una planta: puerta alta de madera con banderola y ventana con postigos de madera"""
    W, H = 9.1, 5.8
    wall = (196, 72, 46)
    f = Front(W, H, wall, "revoque_descascarado", k=0.85)
    f.hole(3.2, 0, 4.4, 3.4, 0.3, lambda w, h: p_door(w, h, (54, 38, 28), panels=3, fan=0.2, glass=True))
    f.hole(6.4, 0.9, 7.6, 3.4, 0.25, lambda w, h: p_slats(w, h, (110, 72, 44), (60, 40, 26), 0.12, 0.04))
    f.box(6.3, 0.85, 7.7, 0.95, 0.12, lambda w, h: p_solid(w, h, _shade(wall, 0.85)))
    f.box(-0.08, 4.4, W + 0.08, 4.75, 0.22, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.05)))
    f.box(1.6, 3.6, 2.0, 3.9, 0.05, lambda w, h: p_solid(w, h, (60, 40, 30)))     # placa
    return [f], meta(W, H, 1, ["antigua", False])

@ficha
def n_b4():
    """B4: frente antiguo blanco con café: puerta con arco y reja, toldo negro, cartel, volutas de hierro arriba"""
    W, H = 7.2, 7.6
    wall = (226, 226, 220)
    f = Front(W, H, wall, "revoque_blanco_liso", k=0.65)
    bg = f.img
    sub = bg[f.py(3.6):f.py(0), f.px(0.75):f.px(1.75)].copy()
    f.hole(0.75, 0, 1.75, 3.6, 0.3, lambda w, h, sub=sub: p_door(w, h, (40, 40, 42), panels=4, fan=0.0, arch=True, bg=sub[:h, :w]))
    f.paint(2.3, 0, W, 3.6, lambda w, h: p_wall(w, h, (190, 188, 180), "piedra_almohadillada", 0.8))
    f.hole(2.8, 0, W - 0.1, 2.6, 0.4, lambda w, h: p_shop(w, h, (30, 30, 32), 3, door=(0.4, 0.6)))
    f.box(4.2, 3.5, 6.6, 4.4, 0.08, lambda w, h: p_sign(w, h, (34, 34, 36), (240, 236, 228), "CAFÉ", "serif"))
    f.awning(2.7, W, 3.0, 0.3, 1.3, lambda w, h: p_solid(w, h, (30, 30, 32)), 0.15)
    f.box(-0.1, 5.4, W + 0.1, 5.8, 0.25, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.02)))
    for x in (2.1, 5.15):
        f.box(x, 5.6, x + 0.22, H + 0.3 if False else H, 0.25, lambda w, h: p_solid(w, h, (26, 26, 28)))   # volutas (pilares de hierro)
    f.box(2.1, 6.9, 5.37, 7.15, 0.2, lambda w, h: p_solid(w, h, (26, 26, 28)))
    return [f], meta(W, H, 2, ["antigua", False])

@ficha
def n_b6():
    """B6: chalet de ladrillo con planta alta blanca, frontón a dos aguas, portón de enrollar y puerta lateral"""
    W, H = 6.9, 8.4
    wall = (232, 230, 224)
    f = Front(W, H, wall, "revoque_blanco_liso", k=0.5)
    f.paint(0, 0, W, 3.6, lambda w, h: p_brick(w, h, (150, 70, 52)))
    f.paint(0, 3.6, 1.0, 6.6, lambda w, h: p_brick(w, h, (150, 70, 52)))
    f.paint(W - 0.5, 3.6, W, 6.6, lambda w, h: p_brick(w, h, (150, 70, 52)))
    f.hole(0.1, 0, 1.0, 2.4, 0.15, lambda w, h: p_door(w, h, (232, 230, 226), panels=2, fan=0.0))
    f.hole(2.3, 0, 5.6, 2.6, 0.2, lambda w, h: p_shutter(w, h, (214, 212, 206)))
    f.box(2.0, 2.6, 5.9, 3.05, 0.3, lambda w, h: p_solid(w, h, (236, 234, 228)))
    f.paint(2.6, 5.85, 5.4, 6.2, lambda w, h: p_brick(w, h, (150, 70, 52)))
    f.hole(2.8, 4.1, 5.2, 5.75, 0.15, lambda w, h: p_roller(w, h, (176, 168, 156)))
    f.box(1.0, 3.6, W - 0.5, 3.85, 0.25, lambda w, h: p_solid(w, h, (236, 234, 228)))
    # frontón a dos aguas: escalones de cielo a los costados del triángulo y tejas en el borde
    for k in range(6):
        z0 = 6.6 + k * 0.3; inset = (k + 1) * 0.55
        f.cut(0, z0, min(W / 2 - 0.2, inset), z0 + 0.3); f.cut(max(W / 2 + 0.2, W - inset), z0, W, z0 + 0.3)
    f.box(-0.25, 6.45, W + 0.25, 6.65, 0.45, lambda w, h: p_solid(w, h, (120, 64, 50)))
    return [f], meta(W, H, 2, ["moderna", False])

@ficha
def n_chorizo():
    """casa chorizo beige de una planta: puerta alta y dos ventanas con postigos verdes, zócalo y pretil"""
    W, H = 8.6, 5.4
    wall = (214, 196, 160)
    f = Front(W, H, wall, "revoque_beige_manchado", k=0.75)
    f.paint(0, 0, W, 0.8, lambda w, h: p_solid(w, h, (150, 140, 120)))
    f.hole(0.9, 0, 2.0, 3.3, 0.3, lambda w, h: p_door(w, h, (94, 64, 40), panels=3, fan=0.22, glass=True))
    for x0 in (3.4, 6.0):
        f.hole(x0, 0.9, x0 + 1.2, 3.2, 0.25, lambda w, h: p_slats(w, h, (60, 110, 80), (34, 60, 44), 0.12, 0.04))
        f.rail(x0 - 0.05, 0.9, x0 + 1.25, 1.5, 0.12, (30, 30, 32))
    f.box(-0.08, 3.9, W + 0.08, 4.25, 0.25, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.04)))
    f.paint(0.3, 4.3, W - 0.3, 5.2, lambda w, h: p_strip(w, h, "balaustrada_municipio", wall))
    return [f], meta(W, H, 1, ["antigua", False])

@ficha
def n_cochera():
    """casa moderna de 2 plantas: cochera con portón de chapa, puerta de madera, balcón con baranda de vidrio y aire"""
    W, H = 8.0, 6.8
    wall = (210, 210, 206)
    f = Front(W, H, wall, "revoque_blanco_liso", k=0.55)
    f.paint(5.2, 0, W, H, lambda w, h: p_wall(w, h, (120, 122, 126), "revoque_blanco_liso", 0.6))
    f.hole(0.4, 0, 4.4, 2.5, 0.2, lambda w, h: p_chapa(w, h, (150, 152, 154)))
    f.hole(5.9, 0, 7.0, 2.4, 0.2, lambda w, h: p_wood(w, h, (140, 92, 56)))
    f.hole(0.6, 3.5, 4.2, 5.7, 0.25, lambda w, h: p_window(w, h, cols=3, glass=(70, 90, 104), frame=(60, 62, 66)))
    f.box(0.3, 3.2, 4.5, 3.5, 0.9, lambda w, h: p_solid(w, h, (226, 226, 222)))
    f.rails.append((0.3, 3.5, 4.5, 4.5, 0.9, (120, 150, 160), False, True))
    f.hole(6.0, 3.8, 7.0, 5.6, 0.2, lambda w, h: p_window(w, h, cols=1, rows=2, frame=(230, 230, 226)))
    f.box(6.0, 3.0, 6.9, 3.55, 0.3, AC)
    f.box(-0.05, H - 0.25, W + 0.05, H, 0.1, lambda w, h: p_solid(w, h, (232, 232, 228)))
    return [f], meta(W, H, 2, ["moderna", False])

@ficha
def n_almacen():
    """almacén de barrio de una planta: cortina metálica a medio bajar, vidriera, toldo a rayas y cartel"""
    W, H = 8.0, 5.2
    wall = (232, 214, 170)
    f = Front(W, H, wall, "revoque_beige_manchado", k=0.75)
    f.hole(0.5, 0, 5.8, 2.8, 0.3, lambda w, h: np.concatenate([p_shutter(w, int(h * 0.45), (150, 152, 150)), p_shop(w, h - int(h * 0.45), (60, 60, 62), 3)], 0))
    f.hole(6.4, 0, 7.5, 2.4, 0.2, lambda w, h: p_door(w, h, (70, 90, 70), panels=1, fan=0.0, glass=True))
    f.awning(0.3, 6.0, 3.3, 0.4, 1.4, lambda w, h: p_stripes(w, h, (200, 40, 40), (240, 236, 226), 10), 0.2)
    f.box(0.5, 3.5, 5.8, 4.3, 0.1, lambda w, h: p_sign(w, h, (40, 80, 150), (250, 246, 236), "ALMACÉN", "impact"))
    f.box(-0.05, H - 0.3, W + 0.05, H, 0.12, lambda w, h: p_solid(w, h, _shade(wall, 1.05)))
    return [f], meta(W, H, 1, ["moderna", False])

@ficha
def n_ladrillo3():
    """edificio de 3 plantas de ladrillo visto con losas blancas, ventanas con persianas y local abajo"""
    W, H = 9.0, 9.8
    wall = (160, 82, 60)
    f = Front(W, H, wall, "revoque_beige_manchado", k=0.5)
    f.paint(0, 0, W, H, lambda w, h: p_brick(w, h, (156, 78, 56)))
    f.hole(0.4, 0, 5.6, 2.7, 0.3, lambda w, h: p_shop(w, h, (50, 50, 52), 3, door=(0.05, 0.25)))
    f.hole(6.4, 0, 7.6, 2.4, 0.2, lambda w, h: p_door(w, h, (60, 60, 62), panels=1, fan=0.15, glass=True))
    f.box(0.3, 2.75, 5.7, 3.35, 0.1, lambda w, h: p_sign(w, h, (236, 236, 230), (40, 90, 60), "LIBRERÍA", "bold"))
    for z in (3.5, 6.5):
        f.box(-0.05, z, W + 0.05, z + 0.25, 0.2, lambda w, h: p_solid(w, h, (232, 230, 224)))
        for x0 in (0.7, 3.9, 6.9):
            f.hole(x0, z + 0.7, x0 + 1.5, z + 2.4, 0.2, lambda w, h: p_window(w, h, cols=2, pers=0.3 + 0.3 * T.RNG.random(), frame=(236, 236, 232)))
    f.box(3.6, 6.5, 5.7, 6.75, 0.8, lambda w, h: p_solid(w, h, (232, 230, 224)))
    f.rail(3.6, 6.75, 5.7, 7.7, 0.8, (30, 30, 32))
    f.box(-0.05, H - 0.3, W + 0.05, H, 0.12, lambda w, h: p_solid(w, h, (232, 230, 224)))
    return [f], meta(W, H, 3, ["moderna", True])

@ficha
def n_e1():
    """E1: torre de departamentos blanca con balcones en voladizo corridos y barandas de caño; dos locales abajo"""
    W, G, FH, NF = 11.0, 4.2, 3.0, 4
    H = G + FH * NF + 3.4
    wall = (226, 226, 220)
    f = Front(W, H, wall, "revoque_blanco_liso", k=0.5)
    f.hole(0.3, 0, 4.6, 2.9, 0.3, lambda w, h: p_shop(w, h, (40, 40, 42), 3, door=(0.7, 0.9)))
    f.hole(5.2, 0, 9.2, 2.9, 0.3, lambda w, h: p_shop(w, h, (60, 60, 62), 3, door=(0.0, 0.2)))
    f.box(0.3, 3.0, 4.6, 3.6, 0.1, lambda w, h: p_sign(w, h, (30, 30, 34), (236, 236, 236), "DEPORTES", "bold"))
    f.box(5.2, 3.0, 9.2, 3.6, 0.1, lambda w, h: p_sign(w, h, (236, 236, 232), (50, 50, 54), "ESTUDIO JURÍDICO", "serif"))
    zs = [G + FH * k for k in range(NF + 1)]
    for k, z in enumerate(zs):
        f.box(-0.05, z - 0.25, W + 0.05, z + 0.05, 1.3, lambda w, h: p_solid(w, h, (214, 212, 206)))
        f.rail(0.1, z + 0.05, W - 0.1, z + 1.05, 1.3, (40, 40, 42))
        f.hole(0.6, z + 0.25, 2.8, z + 2.4, 0.2, lambda w, h: p_window(w, h, cols=2, pers=0.4 + 0.3 * T.RNG.random()))
        f.hole(4.0, z + 0.25, 7.0, z + 2.4, 0.2, lambda w, h: p_window(w, h, cols=3, pers=0.2 + 0.4 * T.RNG.random()))
        f.hole(8.0, z + 0.25, 10.4, z + 2.4, 0.2, lambda w, h: p_window(w, h, cols=2, pers=0.5 * T.RNG.random()))
        if k % 2 == 0: f.box(2.9, z + 1.3, 3.7, z + 1.9, 0.3, AC)
    f.box(-0.05, H - 0.4, W + 0.05, H, 0.15, lambda w, h: p_solid(w, h, (232, 232, 228)))
    return [f], stack_meta(W, H, G, FH, NF, 7, ["moderna", True], depth=12, pinOnly=False)

@ficha
def n_t8():
    """T8: torre angosta de ladrillo y blanco: balcones blancos a la derecha, ventanas con persiana a la izquierda"""
    W, G, FH, NF = 7.3, 3.5, 2.9, 4
    H = G + FH * NF + 2.8
    wall = (226, 224, 218)
    f = Front(W, H, wall, "revoque_blanco_liso", k=0.5)
    f.paint(0, 0, 3.6, H, lambda w, h: p_brick(w, h, (170, 112, 80)))
    f.hole(0.5, 0, 2.9, 2.6, 0.25, lambda w, h: p_door(w, h, (220, 220, 214), panels=1, fan=0.1, glass=True))
    f.hole(4.0, 0, 6.8, 2.6, 0.3, lambda w, h: p_slats(w, h, (230, 230, 226), (60, 60, 62), 0.12, 0.05))
    zs = [G + FH * k for k in range(NF + 1)]
    for z in zs:
        f.hole(0.8, z + 0.6, 2.8, z + 2.2, 0.15, lambda w, h: p_window(w, h, cols=2, pers=0.3 + 0.4 * T.RNG.random()))
        f.box(3.7, z - 0.2, W + 0.05, z + 0.05, 1.0, lambda w, h: p_solid(w, h, (238, 238, 234)))
        f.box(3.7, z + 0.05, W + 0.05, z + 1.0, 1.0, lambda w, h: p_solid(w, h, (238, 238, 234)))
        f.hole(4.2, z + 0.1, 6.8, z + 2.4, 0.4, lambda w, h: p_window(w, h, cols=2, glass=(70, 90, 104)))
    f.box(-0.05, H - 0.3, W + 0.05, H, 0.12, lambda w, h: p_solid(w, h, (236, 236, 232)))
    return [f], stack_meta(W, H, G, FH, NF, 6, ["moderna", True], depth=12, pinOnly=False)

TANDA5 = list(FICHAS)

if __name__ == "__main__":
    ids = sys.argv[1:] or TANDA5
    res = {}
    for name in ids:
        fronts, m = FICHAS[name]()
        extra = m.pop("extra", None)
        img, geo = build(fronts, extra_geo=extra, depth=m.get("depth", 6), aw=2048 if max(f.w for f in fronts) > 900 else 1024)
        n = save(name, img, geo, m)
        res[name] = dict(caras=n, **{k: v for k, v in m.items() if k not in ("tags",)})
    print(json.dumps(res, ensure_ascii=False))
