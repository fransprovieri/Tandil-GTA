# Edificios únicos de la vuelta a la plaza (geometría completa; texturas pintadas por código hasta
# tener las imágenes de frente/costado). Usa el pintor y la geometría de tanda.py.
# Uso: python -I "F:\Tandil GTA\tools\tanda\unicos.py" [ids]
# Ejes del modelo (Blender): frente principal sobre y=0 mirando a -Y, de x=-W a la esquina; la
# esquina queda en (0, 0) (cruce de las dos líneas de edificación) y el costado sigue por x=0 hacia +Y.
import math, sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tanda as T
from tanda import (Front, build, save, p_wall, p_strip, p_piece, p_window, p_door, p_shop, p_solid, p_sign, p_text,
                   p_shutter, p_chapa, p_glass, p_round, _archify, _shade, _arched, _bg, PPM)

def arc_fronts(cx, cy, R, a0, a1, segs, H, wall, tile, k=0.7, z0=0.0):
    out = []
    for i in range(segs):
        ta = math.radians(a0 + (a1 - a0) * i / segs); tb = math.radians(a0 + (a1 - a0) * (i + 1) / segs)
        A = np.array([cx + R * math.cos(ta), cy + R * math.sin(ta)]); B = np.array([cx + R * math.cos(tb), cy + R * math.sin(tb)])
        L = float(np.linalg.norm(B - A)); u = (B - A) / L; n = (u[1], -u[0])
        out.append(Front(L, H, wall, tile, p0=(A[0], A[1], z0), u=(u[0], u[1], 0), n=(n[0], n[1], 0), k=k))
    return out

def poly_close(geo, pts, z, plain, roof, pu, front_edges=()):
    """techo (polígono antihorario) a la altura z y paredes en los bordes que no son frente"""
    P = lambda p, h: [p[0], p[1], h]
    r = pu(roof)
    geo.face([P(p, z) for p in pts], [r[0]] * len(pts), (0, 0, 1))
    for i in range(len(pts)):
        if i in front_edges: continue
        a, b = pts[i], pts[(i + 1) % len(pts)]
        d = np.array(b) - np.array(a); L = np.linalg.norm(d)
        if L < 1e-6: continue
        nrm = (d[1] / L, -d[0] / L, 0)
        geo.face([P(a, 0), P(b, 0), P(b, z), P(a, z)], pu(plain), nrm)

def prism(geo, f, depth, plain, roof, pu):
    """cierra un frente suelto (remate, cúpula) con costados y techo hacia atrás"""
    z0 = f.p0[2]; z1 = z0 + f.H
    A = f.p0[:2]; C = A + f.u[:2] * f.W; back = -f.n[:2] * depth
    pts = [A, C, C + back, A + back]
    poly_close(geo, [tuple(p) for p in pts], z1, plain, roof, pu, front_edges=(0,))
    for (a, b) in ((C, C + back), (A + back, A)):
        d = b - a; L = np.linalg.norm(d); nrm = (d[1] / L, -d[0] / L, 0)
        geo.face([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], pu(plain), nrm)

# ================================================================== BANCO NACIÓN (Pinto y Rodríguez)
def banco_nacion():
    WM, R, DS, DM, H = 33.2, 4.5, 25.5, 15.0, 12.3
    W = WM + R
    wall = (234, 232, 226); gran = (128, 128, 126)
    col = lambda w, h: p_piece(w, h, "columna_jonica_banco", (238, 236, 230))
    def common(f):
        f.band(0, 1.2, p_strip(f.w, f.px(1.2), "zocalo_granito", gran))
        f.box(-0.02, 0, f.W + 0.02, 1.2, 0.15, lambda w, h: p_strip(w, h, "zocalo_granito", gran))
        f.box(-0.05, 9.0, f.W + 0.05, 10.0, 0.2, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.02)))
        f.box(-0.1, 10.0, f.W + 0.1, 11.0, 0.55, lambda w, h: p_strip(w, h, "cornisa_banco", wall))
        f.box(-0.05, 11.0, f.W + 0.05, 12.3, 0.1, lambda w, h: p_strip(w, h, "balaustrada_banco", wall))
    def flag(f, x, z=5.6):
        f.box(x - 0.03, z, x + 0.03, z + 0.05, 0.9, lambda w, h: p_solid(w, h, (60, 60, 60)))
        f.box(x, z + 0.05, x + 0.04, z + 1.0, 0.95, lambda w, h: _flag(w, h), back=0.6)
    def giant(f, cols, wins, sign_every=2):
        for x in cols: f.box(x - 0.45, 1.2, x + 0.45, 9.0, 0.5, col)
        for i, (a, b) in enumerate(wins):
            f.hole(a, 1.2, b, 8.4, 0.35, lambda w, h: p_window(w, h, cols=2, rows=3, frame=(44, 44, 44), glass=(46, 54, 62)))
            f.box(a - 0.3, 8.4, b + 0.3, 8.9, 0.25, lambda w, h: p_solid(w, h, _shade(wall, 1.03)))
            if i % sign_every == 0: f.box(a + 0.1, 5.6, b - 0.1, 6.3, 0.4, lambda w, h: p_sign(w, h, (232, 232, 228), (70, 70, 80), "BANCO", "serif"))
            flag(f, b + 0.4)
    # frente sobre Pinto (de izquierda a la esquina)
    fm = Front(WM, H, wall, "revoque_blanco_liso", p0=(-W, 0, 0), u=(1, 0, 0), n=(0, -1, 0), k=0.6)
    common(fm)
    for i in range(4):  # anexo de dos plantas
        c = 2.15 + 4.3 * i
        f_ = fm
        f_.hole(c - 0.7, 6.5, c + 0.7, 9.0, 0.2, lambda w, h: p_window(w, h, cols=2, pers=0.55, pers_col=(222, 220, 212)))
        f_.box(c - 0.95, 6.3, c + 0.95, 6.5, 0.35, lambda w, h: p_solid(w, h, _shade(wall, 0.96)))
        f_.rail(c - 0.95, 6.5, c + 0.95, 7.2, 0.35, (30, 30, 32), ornate=True)
        if i in (1,):
            f_.hole(c - 0.75, 1.2, c + 0.75, 4.9, 0.25, lambda w, h: p_door(w, h, (104, 58, 34), panels=3, fan=0.18, glass=True))
        elif i == 3:
            f_.hole(c - 0.7, 1.2, c + 0.7, 4.6, 0.25, lambda w, h: p_door(w, h, (40, 90, 70), panels=1, fan=0.15, glass=True))
        else:
            f_.hole(c - 0.7, 1.6, c + 0.7, 4.6, 0.2, lambda w, h: p_window(w, h, cols=2, pers=0.5, pers_col=(222, 220, 212)))
        f_.box(c - 0.9, 4.95, c + 0.9, 5.3, 0.18, lambda w, h: p_strip(w, h, "cornisa_escuela", wall))
    for x in (0.0, 4.3, 8.6, 12.9, 17.0): fm.box(x, 1.2, x + 0.5, 9.0, 0.15)
    giant(fm, [18.0, 21.6, 22.7, 26.4, 27.5, 31.4, 32.5], [(18.8, 20.8), (23.5, 25.6), (28.3, 30.6)])
    # esquina redondeada (centro (-R, R)) con la puerta en el medio
    arcs = arc_fronts(-R, R, R, -90, 0, 3, H, wall, "revoque_blanco_liso", 0.6)
    for k, f in enumerate(arcs):
        common(f)
        if k == 1:
            _arched(f, 0.2, 1.2, f.W - 0.2, 6.4, 0.5, lambda w, h: p_door(w, h, (70, 54, 34), panels=2, fan=0.35, glass=True))
            f.box(0.0, 7.0, f.W, 8.6, 0.25, lambda w, h: p_sign(w, h, (236, 234, 228), (90, 90, 96), "BANCO DE LA PLAZA", "serif"))
        else:
            f.box(f.W / 2 - 0.45, 1.2, f.W / 2 + 0.45, 9.0, 0.5, col)
    # costado sobre Rodríguez (desde la esquina hacia atrás)
    fs = Front(DS, H, wall, "revoque_blanco_liso", p0=(0, R, 0), u=(0, 1, 0), n=(1, 0, 0), k=0.6)
    common(fs)
    giant(fs, [0.8, 4.6, 5.7, 9.6, 10.7, 14.6, 15.7, 19.6, 20.7], [(1.6, 3.8), (6.5, 8.8), (11.5, 13.8), (16.5, 18.8)])
    fs.hole(22.4, 1.2, 23.6, 3.6, 0.2, lambda w, h: p_door(w, h, (40, 70, 60), panels=2, fan=0.0))
    # remate de la esquina: nicho con estatua y frontón curvo (frente suelto a 45°, detrás del ápice)
    ax, ay = -R + R * math.cos(math.radians(-45)), R + R * math.sin(math.radians(-45))
    u = np.array([0.7071, 0.7071]); n = np.array([0.7071, -0.7071]); cw = 4.4
    p0 = np.array([ax, ay]) - n * 0.6 - u * cw / 2
    crown = Front(cw, 7.0, wall, "revoque_blanco_liso", p0=(p0[0], p0[1], 11.0), u=(u[0], u[1], 0), n=(n[0], n[1], 0), k=0.6)
    bgc = crown.img.copy()
    crown.paint(0.9, 1.6, 3.5, 5.4, lambda w, h: _archify(_statue(w, h, (120, 124, 130)), _bg(crown, 0.9, 1.6, 3.5, 5.4)[:h, :w]))
    crown.box(-0.1, 1.2, cw + 0.1, 1.6, 0.25, lambda w, h: p_strip(w, h, "cornisa_escuela", wall))
    crown.box(-0.15, 5.6, cw + 0.15, 6.1, 0.35, lambda w, h: p_strip(w, h, "cornisa_banco", wall))
    crown.cut(0, 6.1, 0.8, 7.0); crown.cut(cw - 0.8, 6.1, cw, 7.0)
    crown.box(2.15, 7.0, 2.25, 9.5, 0.0, lambda w, h: p_solid(w, h, (200, 200, 200)), back=-0.1)
    crown.box(2.25, 8.4, 3.4, 9.2, 0.0, lambda w, h: _flag(w, h), back=-0.05)
    pts = [(-Wc, 0), (-R, 0)] + [(-R + R * math.cos(math.radians(a)), R + R * math.sin(math.radians(a))) for a in (-60, -30)] + [(0, R), (0, DS + R), (-DM, DS + R), (-DM, DM), (-W, DM)]
    def extra(geo, plain, roof, pu):
        poly_close(geo, pts, H, plain, roof, pu, front_edges=(0, 1, 2, 3, 4))
        prism(geo, crown, 3.0, plain, roof, pu)
    return [fm] + arcs + [fs, crown], dict(extra=extra, corner=True, height=H, footprint=[W, DS + R], depth=DM)

def _flag(w, h):
    a = np.zeros((h, w, 4), np.uint8); a[..., 3] = 255
    t = h // 3
    a[:t, :, :3] = (116, 172, 223); a[t:2 * t, :, :3] = (246, 246, 246); a[2 * t:, :, :3] = (116, 172, 223)
    return a

def _statue(w, h, niche):
    from PIL import Image, ImageDraw
    im = Image.new("RGBA", (w, h), niche + (255,)); d = ImageDraw.Draw(im)
    cx = w // 2; s = (226, 224, 218, 255)
    d.ellipse([cx - w * 0.09, h * 0.22, cx + w * 0.09, h * 0.36], fill=s)
    d.polygon([(cx - w * 0.22, h * 0.95), (cx - w * 0.12, h * 0.38), (cx + w * 0.12, h * 0.38), (cx + w * 0.24, h * 0.95)], fill=s)
    d.line([(cx + w * 0.1, h * 0.4), (cx + w * 0.3, h * 0.12)], fill=s, width=max(2, w // 25))
    d.ellipse([cx - w * 0.34, h * 0.5, cx - w * 0.12, h * 0.78], fill=(210, 208, 200, 255))
    return np.asarray(im, np.uint8).copy()

# ================================================================== SHOPPING (ex edificio, Pinto y Rodríguez)
def shopping():
    WM, C, DS, DM, H = 30.0, 5.0, 42.0, 18.0, 13.0
    W = WM + C
    wall = (236, 234, 228)
    def common(f, bays=True):
        f.band(0, 6.5, p_wall(f.w, f.px(6.5), (228, 226, 220), "piedra_almohadillada", 0.55))
        f.band(0, 0.8, p_strip(f.w, f.px(0.8), "zocalo_granito", (150, 150, 146)))
        f.box(-0.05, 6.5, f.W + 0.05, 6.9, 0.2, lambda w, h: p_solid(w, h, _shade(wall, 1.03)))
        f.box(-0.1, 11.2, f.W + 0.1, 12.2, 0.6, lambda w, h: p_strip(w, h, "cornisa_banco", wall))
        f.box(-0.05, 12.2, f.W + 0.05, 13.0, 0.1, lambda w, h: p_solid(w, h, _shade(wall, 1.02)))
    def bay(f, c, oculus=False):
        if oculus:
            bg = _bg(f, c - 1.3, 7.2, c + 1.3, 9.8)
            f.hole(c - 1.3, 7.2, c + 1.3, 9.8, 0.3, lambda w, h: p_round(w, h, bg[:h, :w], glass=(44, 50, 56)))
            f.hole(c - 1.4, 0.9, c + 1.4, 4.6, 0.4, lambda w, h: p_window(w, h, cols=3, frame=(110, 74, 44), glass=(40, 44, 48)))
            return
        _arched(f, c - 1.0, 1.0, c + 1.0, 5.8, 0.35, lambda w, h: p_window(w, h, cols=2, rows=3, frame=(40, 42, 44), glass=(46, 54, 62)))
        f.box(c - 0.2, 5.5, c + 0.2, 6.3, 0.15, lambda w, h: p_solid(w, h, _shade(wall, 1.05)))
        f.hole(c - 0.65, 7.6, c + 0.65, 10.4, 0.2, lambda w, h: p_window(w, h, cols=2, frame=(36, 36, 38), glass=(46, 54, 62)))
        f.box(c - 0.9, 7.4, c + 0.9, 7.6, 0.3, lambda w, h: p_solid(w, h, _shade(wall, 0.97)))
        f.rail(c - 0.85, 7.6, c + 0.85, 8.3, 0.3, (26, 26, 28), ornate=True)
        f.box(c - 0.9, 10.5, c + 0.9, 10.8, 0.2, lambda w, h: p_solid(w, h, _shade(wall, 1.04)))
    fm = Front(WM, H, wall, "revoque_blanco_liso", p0=(-W, 0, 0), u=(1, 0, 0), n=(0, -1, 0), k=0.5)
    common(fm)
    for i in range(8): bay(fm, 1.9 + 3.6 * i)
    for x in [0.0] + [3.7 + 3.6 * i for i in range(8)]: fm.box(x - 0.05, 0.8, x + 0.45, 11.2, 0.12, lambda w, h: p_wall(w, h, wall, "piedra_almohadillada", 0.5))
    # ochava con pórtico de columnas, frontón y puerta en arco
    L = C * math.sqrt(2); s2 = 1 / math.sqrt(2)
    fc = Front(L, H, wall, "revoque_blanco_liso", p0=(-C, 0, 0), u=(s2, s2, 0), n=(s2, -s2, 0), k=0.5)
    common(fc)
    _arched(fc, L / 2 - 1.2, 1.0, L / 2 + 1.2, 6.8, 0.6, lambda w, h: p_door(w, h, (44, 40, 36), panels=2, fan=0.3, glass=True))
    for x in (0.55, 1.45, L - 1.45, L - 0.55):
        fc.box(x - 0.4, 0.8, x + 0.4, 8.5, 1.2, lambda w, h: p_piece(w, h, "columna_jonica_banco", (240, 238, 232)))
    fc.box(0.1, 8.5, L - 0.1, 9.3, 1.3, lambda w, h: p_strip(w, h, "cornisa_escuela", wall))
    fc.box(0.1, 9.3, L - 0.1, 11.2, 1.2, lambda w, h: _pediment(w, h, wall))
    # costado sobre Pinto
    fs = Front(DS, H, wall, "revoque_blanco_liso", p0=(0, C, 0), u=(0, 1, 0), n=(1, 0, 0), k=0.5)
    common(fs)
    for i in range(9): bay(fs, 2.2 + 3.6 * i)
    bay(fs, 36.0, oculus=True); bay(fs, 40.0, oculus=True)
    for x in [0.0] + [4.0 + 3.6 * i for i in range(9)]: fs.box(x - 0.05, 0.8, x + 0.45, 11.2, 0.12, lambda w, h: p_wall(w, h, wall, "piedra_almohadillada", 0.5))
    # remate de la ochava: bloque con ojo de buey y volutas
    cw = 5.2; ax, ay = -C / 2, C / 2
    p0 = np.array([ax, ay]) - np.array([s2, -s2]) * 0.8 - np.array([s2, s2]) * cw / 2
    crown = Front(cw, 4.6, wall, "revoque_blanco_liso", p0=(p0[0], p0[1], 12.2), u=(s2, s2, 0), n=(s2, -s2, 0), k=0.5)
    bgc = _bg(crown, 1.8, 1.4, 3.4, 3.0)
    crown.hole(1.8, 1.4, 3.4, 3.0, 0.3, lambda w, h: p_round(w, h, bgc[:h, :w], glass=(40, 46, 52)))
    crown.box(-0.1, 3.8, cw + 0.1, 4.2, 0.3, lambda w, h: p_strip(w, h, "cornisa_banco", wall))
    crown.cut(0, 4.2, 1.0, 4.6); crown.cut(cw - 1.0, 4.2, cw, 4.6)
    for x in (0.2, cw - 0.9): crown.box(x, 0.2, x + 0.7, 3.4, 0.2, lambda w, h: p_strip(w, h, "columna_municipio", wall))
    # pisos nuevos de hormigón (obra) encima, retirados 2,5 m
    ob = 2.5; HO = 6.0
    def obra(f):
        for z in (0.0, 2.9, 5.6): f.band(z, z + 0.4, lambda w, h: p_wall(w, h, (176, 176, 170), "revoque_blanco_liso", 0.8))
        for z0, z1 in ((0.4, 2.9), (3.3, 5.6)): f.band(z0, z1, lambda w, h: p_solid(w, h, (52, 52, 54)))
        for x in np.arange(0.3, f.W, 5.5): f.paint(x, 0, x + 0.45, HO, lambda w, h: p_wall(w, h, (168, 168, 162), "revoque_blanco_liso", 0.8))
        for x in np.arange(2.4, f.W, 7.0): f.paint(x, 0.4, x + 0.12, 2.9, lambda w, h: p_solid(w, h, (196, 90, 50)))
    om = Front(WM + C - ob - 2, HO, wall, "revoque_blanco_liso", p0=(-W + 1.0, ob, 13.0), u=(1, 0, 0), n=(0, -1, 0)); obra(om)
    os_ = Front(DS + C - ob - 4, HO, wall, "revoque_blanco_liso", p0=(-ob, C - 1.0, 13.0), u=(0, 1, 0), n=(1, 0, 0)); obra(os_)
    pts = [(-W, 0), (-C, 0), (0, C), (0, DS + C), (-DM, DS + C), (-DM, DM), (-W, DM)]
    opts = [(-W + 1.0, ob), (-ob, ob), (-ob, C - 1.0 + os_.W), (-ob - 12, C - 1.0 + os_.W), (-ob - 12, ob + 12), (-W + 1.0, ob + 12)]
    def extra(geo, plain, roof, pu):
        poly_close(geo, pts, H, plain, roof, pu, front_edges=(0, 1, 2))
        poly_close(geo, [(x, y) for x, y in opts], 13.0 + HO, plain, roof, pu, front_edges=(0, 1))
        prism(geo, crown, 2.4, plain, roof, pu)
    return [fm, fc, fs, crown, om, os_], dict(extra=extra, corner=True, height=H + HO, footprint=[W, DS + C], depth=DM)

def _pediment(w, h, wall):
    from PIL import Image, ImageDraw
    im = Image.new("RGBA", (w, h), _shade(wall, 0.98) + (255,)); d = ImageDraw.Draw(im)
    d.polygon([(0, h), (w // 2, int(h * 0.05)), (w, h)], fill=_shade(wall, 1.05) + (255,), outline=_shade(wall, 0.7) + (255,))
    d.polygon([(int(w * 0.12), int(h * 0.9)), (w // 2, int(h * 0.25)), (int(w * 0.88), int(h * 0.9))], fill=_shade(wall, 0.92) + (255,))
    d.line([(0, h - 2), (w, h - 2)], fill=_shade(wall, 0.65) + (255,), width=3)
    return np.asarray(im, np.uint8).copy()

def p_malla(w, h):
    """malla negra de obra sobre andamio: tela oscura semitransparente con caños y crucetas"""
    from PIL import Image, ImageDraw
    a = np.zeros((h, w, 4), np.uint8); a[..., :3] = (30, 32, 38); a[..., 3] = 235
    im = Image.fromarray(a, "RGBA"); d = ImageDraw.Draw(im)
    s = max(8, int(2.0 * T.PPM)); fl = max(8, int(2.0 * T.PPM))
    for x in range(0, w, s): d.line([(x, 0), (x, h)], fill=(120, 124, 130, 255), width=max(2, T.PPM // 20))
    for y in range(0, h, fl): d.line([(0, y), (w, y)], fill=(110, 114, 120, 255), width=max(2, T.PPM // 24))
    for x in range(0, w, s):
        for y in range(0, h, fl): d.line([(x, y), (x + s, y + fl)], fill=(80, 84, 90, 255), width=1)
    rr = np.asarray(im).astype(np.float32); g = np.linspace(1.15, 0.85, h)[:, None]
    rr[..., :3] *= g[..., None]
    return np.clip(rr, 0, 255).astype(np.uint8)

def p_contenedor(w, h):
    """contenedor de obra blanco con chapa ondulada y un graffiti azul"""
    from PIL import Image, ImageDraw
    a = T.p_chapa(w, h, (214, 214, 210)); im = Image.fromarray(a, "RGBA"); d = ImageDraw.Draw(im)
    cx, cy = int(w * 0.35), int(h * 0.55)
    d.ellipse([cx - int(w * 0.12), cy - int(h * 0.3), cx + int(w * 0.12), cy + int(h * 0.3)], fill=(60, 140, 220, 255), outline=(240, 140, 40, 255), width=max(2, h // 30))
    d.line([(int(w * 0.62), int(h * 0.45)), (int(w * 0.9), int(h * 0.62))], fill=(30, 30, 30, 255), width=max(2, h // 40))
    return np.asarray(im, np.uint8).copy()

# ================================================================== HOTEL (Chacabuco y Pinto)
def hotel():
    WM, R, DM, H = 30.0, 4.5, 14.0, 19.6
    W = WM + R
    wall = (206, 194, 172)
    gris = (92, 90, 88)
    def floors(f, xs, win=1.3, mirror=False, corner=False):
        f.band(0, 1.0, lambda w, h: p_wall(w, h, gris, "revoque_beige_manchado", 0.9))
        f.band(4.4, 4.6, lambda w, h: p_solid(w, h, _shade(wall, 0.9)))
        f.box(-0.05, 14.9, f.W + 0.05, 15.6, 0.5, lambda w, h: p_strip(w, h, "cornisa_municipio", _shade(wall, 1.03)))
        f.box(-0.05, 19.0, f.W + 0.05, 19.6, 0.3, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.02)))
        for i, c in enumerate(xs):
            if not corner:
                _arched(f, c - 1.1, 0.4, c + 1.1, 3.9, 0.3, lambda w, h: p_shutter(w, h, (96, 98, 100)))
            for z0, bal in ((5.0, True), (8.4, i % 2 == 0), (11.8, True)):
                f.hole(c - win / 2, z0, c + win / 2, z0 + 2.6, 0.2, lambda w, h: p_window(w, h, cols=2, pers=0.35, pers_col=(226, 222, 212), frame=(232, 230, 222)))
                if bal and not corner:
                    f.box(c - 1.0, z0 - 0.25, c + 1.0, z0 - 0.05, 0.7, lambda w, h: p_solid(w, h, _shade(wall, 0.92)))
                    for cx_ in (c - 0.8, c + 0.6): f.box(cx_, z0 - 0.85, cx_ + 0.2, z0 - 0.25, 0.45, lambda w, h: p_solid(w, h, _shade(wall, 0.85)))
                    f.rail(c - 1.0, z0 - 0.05, c + 1.0, z0 + 0.9, 0.7, (30, 30, 32), ornate=True)
                elif corner:
                    f.box(c - win / 2 - 0.15, z0 - 0.2, c + win / 2 + 0.15, z0, 0.15, lambda w, h: p_solid(w, h, _shade(wall, 0.95)))
            f.hole(c - 0.5, 16.2, c + 0.5, 18.4, 0.15, lambda w, h: p_window(w, h, cols=2, pers=0.2, frame=(230, 228, 220)))
    def side(f, obra=0.0):
        # obra: los primeros 'obra' metros del frente (lado lejano a la esquina) están tapados con malla
        xs = [x for x in (2.2 + 3.4 * i for i in range(int((f.W - 0.5) / 3.4))) if x > obra + 1.0]
        floors(f, xs)
        if obra > 0:
            f.paint(0, 0, obra, H, lambda w, h: p_malla(w, h))
            f.box(1.2, 0, obra - 0.4, 2.6, 1.0, lambda w, h: p_contenedor(w, h))
        f.awning(-0.05, f.W + 0.05, 4.1, 0.3, 2.4, lambda w, h: p_chapa(w, h, (110, 112, 114)), 0.15)
        for x in np.arange(1.0, f.W, 3.4): f.box(x, 0, x + 0.1, 3.8, 2.4, lambda w, h: p_solid(w, h, (60, 62, 64)), back=2.3)
    # frente sobre Chacabuco (el principal) y costado sobre Pinto: iguales (el costado es el mismo diseño)
    # sobre Chacabuco el hotel ocupa ~24 m desde la esquina (C11-C13); los 14 m del extremo están en obra (C11)
    WC, OBRA = 20.0, 14.0
    Wc = WC + R
    fm = Front(WC, H, wall, "revoque_beige_manchado", p0=(-Wc, 0, 0), u=(1, 0, 0), n=(0, -1, 0), k=0.8); side(fm, OBRA)
    fs = Front(WM, H, wall, "revoque_beige_manchado", p0=(0, R, 0), u=(0, 1, 0), n=(1, 0, 0), k=0.8); side(fs)
    # esquina redondeada: ventanas en cada tramo, entrada en arco con marquesina de vidrio en el medio
    arcs = arc_fronts(-R, R, R, -90, 0, 4, H, wall, "revoque_beige_manchado", 0.8)
    for k, f in enumerate(arcs):
        floors(f, [f.W / 2], win=0.9, corner=True)
        if k in (1, 2):
            _arched(f, 0.1, 0, f.W - 0.1, 3.9, 0.5, lambda w, h: p_door(w, h, (30, 46, 44), panels=2, fan=0.3, glass=True))
            f.awning(-0.02, f.W + 0.02, 4.3, 0.5, 1.6, lambda w, h: p_glass(w, h, (70, 84, 92), 0.4), 0.1)
        else:
            f.hole(f.W / 2 - 0.5, 0.6, f.W / 2 + 0.5, 3.6, 0.25, lambda w, h: p_window(w, h, cols=2, pers=1.0, pers_col=(200, 196, 186)))
    # tambor con mástil sobre la esquina
    drum = arc_fronts(-R, R, 2.6, -180, 180, 8, 2.6, _shade(wall, 1.03), "revoque_beige_manchado", 0.8, z0=H)
    for f in drum:
        f.box(-0.02, 2.2, f.W + 0.02, 2.6, 0.2, lambda w, h: p_strip(w, h, "cornisa_escuela", wall))
    pts = [(-W, 0), (-R, 0)] + [(-R + R * math.cos(math.radians(a)), R + R * math.sin(math.radians(a))) for a in (-67.5, -45, -22.5)] + [(0, R), (0, W), (-DM, W), (-DM, DM), (-Wc, DM)]
    dpts = [(-R + 2.6 * math.cos(math.radians(a)), R + 2.6 * math.sin(math.radians(a))) for a in np.linspace(-180, 135, 8)]
    def extra(geo, plain, roof, pu):
        poly_close(geo, pts, H, plain, roof, pu, front_edges=(0, 1, 2, 3, 4, 5))
        r = pu(roof); geo.face([[x, y, H + 2.6] for x, y in dpts], [r[0]] * len(dpts), (0, 0, 1))
        # mástil y bandera
        for (a, b, z0, z1) in ((-R - 0.06, -R + 0.06, H + 2.6, H + 7.0),):
            for nrm, q in (((0, -1, 0), [[a, R - 0.06, z0], [b, R - 0.06, z0], [b, R - 0.06, z1], [a, R - 0.06, z1]]),
                           ((1, 0, 0), [[b, R - 0.06, z0], [b, R + 0.06, z0], [b, R + 0.06, z1], [b, R - 0.06, z1]])):
                geo.face(q, [r[0]] * 4, nrm)
        for x in (-W + 6, -W + 18): prism_box(geo, x, 6, 0.8, 0.8, H, H + 1.4, plain, pu)
    return [fm] + arcs + [fs] + drum, dict(extra=extra, corner=True, height=H, footprint=[Wc, W], depth=DM)

def prism_box(geo, x, y, w, d, z0, z1, plain, pu):
    pts = [(x, y), (x + w, y), (x + w, y + d), (x, y + d)]
    poly_close(geo, pts, z1, plain, plain, pu)

# ================================================================== PALACETE (Pinto)
def palacete():
    W, H = 13.8, 13.6
    wall = (234, 230, 222); verde = (124, 148, 118)
    f = Front(W, H, wall, "revoque_blanco_liso", 0.6)
    f.band(0, 0.9, p_wall(f.w, f.px(0.9), verde, "revoque_blanco_liso", 0.6))
    f.band(0.9, 6.0, p_wall(f.w, f.px(5.1), (226, 222, 214), "piedra_almohadillada", 0.5))
    for x0 in (2.2, 9.7):
        _arched(f, x0, 1.0, x0 + 1.7, 4.2, 0.25, lambda w, h: p_window(w, h, cols=2, rows=3, frame=(240, 238, 232)))
        f.rail(x0 - 0.2, 1.0, x0 + 1.9, 1.9, 0.25, (28, 28, 30), ornate=True)
    f.hole(6.2, 0.9, 7.6, 3.9, 0.3, lambda w, h: p_door(w, h, (34, 34, 36), panels=3, fan=0.0, glass=True))
    f.box(5.7, 4.0, 8.1, 4.9, 0.25, lambda w, h: p_sign(w, h, (236, 234, 228), (70, 70, 76), "OFICINA PÚBLICA", "bold"))
    bgo = _bg(f, 6.4, 4.9, 7.4, 5.9)
    f.hole(6.4, 4.9, 7.4, 5.9, 0.15, lambda w, h: p_round(w, h, bgo[:h, :w]))
    f.box(-0.05, 6.0, W + 0.05, 6.4, 0.25, lambda w, h: p_strip(w, h, "cornisa_escuela", wall))
    _arched(f, 2.4, 7.4, 4.0, 10.3, 0.2, lambda w, h: p_window(w, h, cols=2, rows=3, frame=(240, 238, 232)))
    f.box(0.1, 6.4, 4.5, 6.7, 0.8, lambda w, h: p_solid(w, h, _shade(wall, 0.95)))
    f.box(0.1, 6.7, 4.5, 7.5, 0.8, lambda w, h: p_strip(w, h, "balaustrada_municipio", wall), back=0.65)
    for x in (0.5, 3.8): f.box(x, 5.4, x + 0.3, 6.4, 0.6, lambda w, h: p_solid(w, h, _shade(wall, 0.9)))
    f.hole(6.2, 7.1, 7.8, 9.8, 0.2, lambda w, h: p_window(w, h, cols=2, rows=3, frame=(240, 238, 232)))
    f.hole(9.8, 7.1, 11.8, 9.8, 0.2, lambda w, h: p_window(w, h, cols=2, rows=3, frame=(240, 238, 232)))
    f.box(9.6, 6.4, 12.0, 6.6, 0.4, lambda w, h: p_solid(w, h, _shade(wall, 0.95)))
    f.rail(9.6, 6.6, 12.0, 7.4, 0.4, (28, 28, 30), ornate=True)
    for x in (0.0, 4.8, 8.8, 13.2): f.box(x, 0.9, x + 0.6, 10.6, 0.15)
    f.box(-0.1, 10.6, W + 0.1, 11.4, 0.5, lambda w, h: p_strip(w, h, "cornisa_banco", wall))
    f.box(-0.05, 11.4, W + 0.05, 12.6, 0.1, lambda w, h: p_strip(w, h, "balaustrada_municipio", wall))
    f.cut(4.8, 12.6, W, H)
    f.paint(0.0, 12.6, 4.8, H, lambda w, h: _archify(p_wall(w, h * 1 if h >= w // 2 else h, wall, "revoque_blanco_liso", 0.6)[:h], None) if False else p_wall(w, h, wall, "revoque_blanco_liso", 0.6))
    f.box(1.8, 12.6, 3.0, 13.6, 0.2, lambda w, h: p_solid(w, h, _shade(wall, 1.05)))
    return [f], dict(width=W, height=H, floors=2, tags=["antigua", True], depth=10, pinOnly=True)

UNICOS = {"u_banco_nacion": banco_nacion, "u_shopping": shopping, "u_hotel": hotel, "u_palacete": palacete}

if __name__ == "__main__":
    import json
    ids = sys.argv[1:] or list(UNICOS)
    T.PPM = 34   # edificios grandes: menos px por metro para que el atlas no pase de 2048
    res = {}
    for k in ids:
        fronts, meta = UNICOS[k]()
        extra = meta.pop("extra", None)
        img, geo = build(fronts, extra_geo=extra, depth=meta.get("depth", 8), aw=2048)
        res[k] = dict(caras=save(k, img, geo, meta), atlas=list(img.shape[:2]))
    print(json.dumps(res, indent=1))
