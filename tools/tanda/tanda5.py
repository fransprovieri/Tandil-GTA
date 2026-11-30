# Tanda 5 (sin IA): 10 frentes genéricos para rellenar el mapa y dejar de usar los moldeables.
# Cuatro salen de capturas de Street View que no se habían usado (streetview/full/<código>.jpg, 48 px = 1 m):
#   n_a6 (Chacabuco), n_b4 (9 de Julio), n_b6 (14 de Julio)
# y el resto son tipos que no estaban en el catálogo: n_cochera, n_almacen, n_ladrillo3, n_jardin, n_vidriado,
# n_setentas (torre, piso repetible) y n_galeria. (n_a4, n_chorizo, n_e1 y n_t8 se sacaron: repetían C03, C1 y C10.)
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
def n_jardin():
    """casa baja retirada con jardín al frente: reja negra con pilares sobre la línea, casa de una planta
    con techo de tejas a la vista atrás (el frente del modelo es la reja; la casa queda 3,5 m adentro)"""
    W, H = 9.0, 6.4
    wall = (232, 226, 212)
    D0 = 3.5                                                   # retiro de la casa
    f = Front(W, 1.4, (150, 146, 138), "piedra_almohadillada", k=0.7)   # murete + reja (frente del modelo)
    f.cut(0.0, 0.5, W, 1.4)
    f.rail(0.0, 0.5, W, 1.45, 0.0, (28, 28, 30))
    for x in (0.0, 3.0, 6.0, W - 0.35): f.box(x, 0, x + 0.35, 1.6, 0.05)
    h = Front(W, H, wall, "revoque_beige_manchado", p0=(-W / 2, D0, 0), k=0.6)
    h.hole(0.8, 0, 1.8, 2.3, 0.2, lambda w, hh: p_door(w, hh, (110, 70, 40), panels=2, fan=0.15))
    for x0 in (2.6, 5.8):
        h.hole(x0, 0.9, x0 + 1.6, 2.4, 0.2, lambda w, hh: p_window(w, hh, cols=2, pers=0.3, frame=(240, 238, 232)))
    h.cut(0, 3.2, W, H)
    def extra(geo, plain, roof, pu):
        # piso del jardín (pasto pintado con el muro de la casa no; un verde liso) y techo a dos aguas de tejas
        g = pu(plain)
        P = lambda x, y, z: [x - W / 2, y, z]
        geo.face([P(0, 0.05, 0.05), P(W, 0.05, 0.05), P(W, D0, 0.05), P(0, D0, 0.05)], [g[0]] * 4, (0, 0, 1))
        r_ = pu(roof); D = D0 + 9
        geo.face([P(-0.3, D0 - 0.4, 3.0), P(W + 0.3, D0 - 0.4, 3.0), P(W + 0.3, D0 + 4.5, H), P(-0.3, D0 + 4.5, H)], r_, (0, -1, 1))
        geo.face([P(-0.3, D, 3.0), P(W + 0.3, D, 3.0), P(W + 0.3, D0 + 4.5, H), P(-0.3, D0 + 4.5, H)], r_, (0, 1, 1))
        for x, s_ in ((0.0, -1), (W, 1)):
            geo.face([P(x, D0, 0), P(x, D, 0), P(x, D, 3.0), P(x, D0 + 4.5, H), P(x, D0, 3.0)], [g[0]] * 5, (s_, 0, 0))
        geo.face([P(0, D, 0), P(W, D, 0), P(W, D, 3.0), P(0, D, 3.0)], [g[0]] * 4, (0, 1, 0))
    return [f, h], meta(W, H, 1, ["moderna", False], depth=13, extra=extra)

@ficha
def n_vidriado():
    """oficinas de 3 plantas con muro cortina verde azulado entre pilares grises y local de telefonía abajo"""
    W, H = 10.0, 11.0
    wall = (150, 154, 160)
    f = Front(W, H, wall, "revoque_blanco_liso", k=0.5)
    f.hole(0.4, 0, 6.6, 3.1, 0.35, lambda w, h: p_shop(w, h, (200, 200, 204), 4, door=(0.4, 0.6)))
    f.hole(7.3, 0, 9.4, 2.6, 0.25, lambda w, h: p_door(w, h, (60, 64, 70), panels=1, fan=0.1, glass=True))
    f.box(0.3, 3.15, 6.7, 3.8, 0.12, lambda w, h: p_sign(w, h, (226, 30, 40), (255, 255, 255), "CELULARES", "impact"))
    for x in (0.0, 4.9, W - 0.4): f.box(x, 3.8, x + 0.4, H, 0.25, lambda w, h: p_solid(w, h, (176, 178, 182)))
    for x0, x1 in ((0.4, 4.9), (5.3, W - 0.4)):
        f.hole(x0, 4.0, x1, H - 0.6, 0.15, lambda w, h: p_window(w, h, cols=3, rows=3, glass=(60, 120, 120), frame=(150, 156, 160), sill=False))
    f.box(-0.05, H - 0.6, W + 0.05, H, 0.2, lambda w, h: p_solid(w, h, (176, 178, 182)))
    return [f], meta(W, H, 3, ["moderna", True], depth=10)

@ficha
def n_setentas():
    """torre de los 70: ladrillo oscuro, ventanas cuadradas en grilla con marco de aluminio, sin balcones;
    planta baja con dos locales con cortina (piso repetible)"""
    W, G, FH, NF = 10.5, 3.8, 2.9, 4
    H = G + FH * NF + 2.6
    brick = (112, 64, 50)
    f = Front(W, H, brick, "revoque_beige_manchado", k=0.5)
    f.paint(0, G, W, H, lambda w, h: p_brick(w, h, brick))
    f.paint(0, 0, W, G, lambda w, h: p_solid(w, h, (70, 70, 74)))
    f.hole(0.4, 0, 4.6, 2.9, 0.3, lambda w, h: p_shutter(w, h, (150, 152, 150)))
    f.hole(4.9, 0, 6.0, 2.6, 0.25, lambda w, h: p_door(w, h, (180, 182, 186), panels=1, fan=0.1, glass=True))
    f.hole(6.3, 0, 10.1, 2.9, 0.3, lambda w, h: p_shop(w, h, (40, 40, 42), 3))
    f.box(6.3, 3.0, 10.1, 3.6, 0.1, lambda w, h: p_sign(w, h, (250, 210, 40), (40, 40, 40), "FERRETERÍA", "impact"))
    for k in range(NF + 1):
        z = G + FH * k
        f.box(-0.05, z, W + 0.05, z + 0.18, 0.1, lambda w, h: p_solid(w, h, (186, 182, 174)))
        for j in range(5):
            x0 = 0.55 + j * 2.0
            f.hole(x0, z + 0.7, x0 + 1.3, z + 2.2, 0.15, lambda w, h: p_window(w, h, cols=2, glass=(54, 66, 76), frame=(176, 178, 182), pers=0.25 * T.RNG.random()))
    f.box(-0.05, H - 0.3, W + 0.05, H, 0.12, lambda w, h: p_solid(w, h, (186, 182, 174)))
    return [f], stack_meta(W, H, G, FH, NF, 7, ["moderna", True], depth=12, pinOnly=False)

@ficha
def n_galeria():
    """galería comercial de 2 plantas: entrada central alta e iluminada con cartel, un local a cada lado y
    arriba ventanas con cortinas metálicas"""
    W, H = 11.0, 8.2
    wall = (220, 210, 190)
    f = Front(W, H, wall, "revoque_blanco_liso", k=0.6)
    f.hole(0.3, 0, 3.7, 2.9, 0.3, lambda w, h: p_shop(w, h, (60, 60, 62), 2, door=(0.7, 0.95)))
    f.hole(7.3, 0, 10.7, 2.9, 0.3, lambda w, h: p_shop(w, h, (60, 60, 62), 2, door=(0.05, 0.3)))
    f.hole(4.2, 0, 6.8, 3.6, 1.5, lambda w, h: p_shop(w, h, (210, 190, 120), 2, goods=False, glass=(150, 140, 110)))
    f.box(4.0, 3.7, 7.0, 4.5, 0.2, lambda w, h: p_sign(w, h, (40, 40, 44), (250, 220, 120), "GALERÍA", "serif", border=(250, 220, 120)))
    f.awning(0.2, 3.8, 3.2, 0.3, 1.1, lambda w, h: p_solid(w, h, (40, 90, 140)), 0.15)
    f.awning(7.2, 10.8, 3.2, 0.3, 1.1, lambda w, h: p_solid(w, h, (140, 40, 40)), 0.15)
    for x0 in (0.6, 3.3, 7.7):
        f.hole(x0, 5.0, x0 + 2.2, 7.0, 0.2, lambda w, h: p_shutter(w, h, (190, 190, 186)))
    f.box(-0.05, 4.7, W + 0.05, 4.9, 0.15, lambda w, h: p_solid(w, h, _shade(wall, 1.04)))
    f.box(-0.05, H - 0.4, W + 0.05, H, 0.15, lambda w, h: p_solid(w, h, _shade(wall, 1.05)))
    return [f], meta(W, H, 2, ["moderna", False])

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
