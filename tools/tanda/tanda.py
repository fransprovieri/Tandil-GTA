# Tanda de fachadas estilo GTA SA sin imágenes de IA: cada edificio se describe con una ficha
# (medidas en metros sacadas de su captura de Street View) y este script:
#   1) pinta la fachada entera en una imagen (muro de la biblioteca teñido al color real,
#      ventanas/puertas/vidrieras/persianas/carteles pintados, molduras de la biblioteca) y
#   2) calcula la geometría low-poly con relieve (aberturas hundidas, cornisas, balcones,
#      toldos, barandas con transparencia, costados y techo).
# Sale public/models/blender/tanda/<id>/atlas.png + geo.json; tools/blender/tanda_build.py
# arma el modelo en Blender y exporta model.glb.
# Uso: python -I "F:\Tandil GTA\tools\tanda\tanda.py" [ids...]
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = r"F:\Tandil GTA"
LIB = ROOT + r"\public\texturas"
OUT = ROOT + r"\public\models\blender\tanda"
PPM = 48                                        # px por metro de la fachada pintada
exec(open(ROOT + r"\tools\blender\sa_style.py", encoding="utf-8").read())
CAT = {p["id"]: p for p in json.load(open(LIB + r"\biblioteca.json", encoding="utf-8"))["piezas"]}
FONTS = {"impact": r"C:\Windows\Fonts\impact.ttf", "bold": r"C:\Windows\Fonts\arialbd.ttf", "serif": r"C:\Windows\Fonts\georgiab.ttf"}
RNG = np.random.default_rng(11)

# ------------------------------------------------------------------ pintores (devuelven RGBA uint8)
def _arr(im): return np.asarray(im.convert("RGBA"), np.uint8).copy()
def _img(a): return Image.fromarray(a, "RGBA")

def lib_img(pid, gta=True):
    p = CAT[pid]; f = p.get("archivo_gta") if gta and p.get("archivo_gta") else p["archivo"]
    return Image.open(LIB + "\\" + f.replace("/", "\\")).convert("RGB"), p

def tint(rgb_arr, rgb, k=0.85):
    """conserva el detalle (luminancia relativa) y pone el color pedido"""
    a = rgb_arr.astype(np.float32) / 255
    L = a @ np.array([0.3, 0.59, 0.11], np.float32)
    d = L / max(L.mean(), 1e-3)
    c = np.array(rgb, np.float32) / 255
    out = c[None, None, :] * (1 + (d[..., None] - 1) * k)
    return np.clip(out * 255, 0, 255).astype(np.uint8)

def p_wall(w, h, rgb, tile="revoque_beige_manchado", k=0.8):
    im, p = lib_img(tile)
    tw, th = max(4, round(p["m"][0] * PPM)), max(4, round(p["m"][1] * PPM))
    im = im.resize((tw, th), Image.LANCZOS)
    a = np.asarray(im)
    reps = (h // th + 2, w // tw + 2, 1)
    big = np.tile(a, reps)[:h, :w]
    t = tint(big, rgb, k)
    return np.concatenate([t, np.full((h, w, 1), 255, np.uint8)], 2)

def p_strip(w, h, pid, rgb=None, k=0.9):
    """tira de la biblioteca (cornisa, zócalo, balaustrada) repetida a lo ancho, a su escala real"""
    im, p = lib_img(pid)
    tw = max(4, round(p["m"][0] / p["m"][1] * h))
    a = np.asarray(im.resize((tw, h), Image.LANCZOS))
    big = np.tile(a, (1, w // tw + 2, 1))[:, :w]
    if rgb: big = tint(big, rgb, k)
    return np.concatenate([big, np.full((h, w, 1), 255, np.uint8)], 2)

def p_piece(w, h, pid, rgb=None, k=0.9):
    im, p = lib_img(pid)
    a = np.asarray(im.resize((w, h), Image.LANCZOS))
    if rgb: a = tint(a, rgb, k)
    return np.concatenate([a, np.full((h, w, 1), 255, np.uint8)], 2)

def _fill(w, h, rgb, a=255): return Image.new("RGBA", (w, h), tuple(rgb) + (a,))
def _shade(c, f): return tuple(int(max(0, min(255, v * f))) for v in c)

def p_glass(w, h, glass=(58, 76, 92), refl=0.25):
    a = np.zeros((h, w, 4), np.float32)
    g = np.array(glass, np.float32)
    yy = np.linspace(0, 1, h)[:, None]; xx = np.linspace(0, 1, w)[None, :]
    lum = 1 + refl * (1 - yy) * 0.8 + refl * 0.6 * np.clip(1 - np.abs(xx + yy * 0.6 - 0.55) * 4, 0, 1)
    a[..., :3] = np.clip(g[None, None] * lum[..., None], 0, 255); a[..., 3] = 255
    return a.astype(np.uint8)

def p_window(w, h, frame=(232, 230, 224), glass=(58, 76, 92), cols=2, rows=1, pers=0.0, pers_col=(205, 203, 196),
             arch=False, bg=None, fw=None, sill=True):
    fw = fw or max(2, round(0.07 * PPM))
    base = _img(p_glass(w, h, glass)); d = ImageDraw.Draw(base)
    if RNG.random() < 0.45:                            # cortinas en algunas ventanas
        cc = tuple(int(v) for v in RNG.choice([(214, 204, 180), (196, 186, 170), (170, 150, 120), (205, 205, 200)])) + (200,)
        cw = int(w * RNG.uniform(0.25, 0.45)); side = RNG.random() < 0.5
        cl = Image.new("RGBA", (w, h), (0, 0, 0, 0)); cd = ImageDraw.Draw(cl)
        cd.rectangle([0, 0, cw, h] if side else [w - cw, 0, w, h], fill=cc)
        for x in range(0, w, max(3, PPM // 12)): cd.line([(x, 0), (x, h)], fill=(0, 0, 0, 25))
        base.alpha_composite(cl); d = ImageDraw.Draw(base)
    ph = int(h * pers)
    if ph > 0:                                         # persiana bajada desde arriba
        d.rectangle([0, 0, w, ph], fill=pers_col)
        for y in range(0, ph, max(2, PPM // 16)): d.line([(0, y), (w, y)], fill=_shade(pers_col, 0.78))
        d.rectangle([0, ph - 2, w, ph], fill=_shade(pers_col, 0.6))
    for i in range(cols + 1):                          # marco y parantes
        x = round(i * (w - fw) / cols); d.rectangle([x, 0, x + fw - 1, h], fill=frame)
    for j in range(rows + 1):
        y = round(j * (h - fw) / rows); d.rectangle([0, y, w, y + fw - 1], fill=frame)
    if sill: d.rectangle([0, h - fw - 1, w, h], fill=_shade(frame, 0.85))
    a = _arr(base)
    if arch: a = _archify(a, bg)
    return a

def _archify(a, bg):
    """recorta la parte de arriba en medio punto; afuera queda el color/imagen bg"""
    h, w = a.shape[:2]; r = w / 2
    yy, xx = np.mgrid[0:h, 0:w]
    out = (yy < r) & (((xx - r + 0.5) ** 2 + (yy - r) ** 2) > r * r)
    a = a.copy()
    if bg is None: a[out, 3] = 0
    elif isinstance(bg, np.ndarray): a[out] = bg[out]
    else: a[out] = tuple(bg) + (255,)
    # moldura del arco
    ring = (yy < r) & (np.abs(np.sqrt((xx - r + 0.5) ** 2 + (yy - r) ** 2) - r) < max(2, PPM * 0.06))
    a[ring, :3] = (a[ring, :3] * 0.55).astype(np.uint8)
    return a

def p_door(w, h, col=(110, 62, 36), panels=2, fan=0.22, glass=False, arch=False, bg=None, frame=None):
    frame = frame or _shade(col, 0.7)
    im = _fill(w, h, col); d = ImageDraw.Draw(im)
    fh = int(h * fan)
    if fh:
        g = _img(p_glass(w, fh)); im.paste(g, (0, 0)); d.rectangle([0, fh - 3, w, fh], fill=frame)
        for i in range(1, 3): x = i * w // 3; d.line([(x, 0), (x, fh)], fill=frame, width=2)
    leaves = 2 if w > 0.95 * PPM else 1
    lw = w / leaves
    for L in range(leaves):
        x0 = int(L * lw); x1 = int((L + 1) * lw) - 1
        d.rectangle([x0, fh, x1, h], outline=frame, width=3)
        m = max(3, int(lw * 0.16))
        ph = (h - fh - 2 * m) / panels
        for k in range(panels):
            y0 = int(fh + m + k * ph); y1 = int(fh + m + (k + 1) * ph - m * 0.6)
            box = [x0 + m, y0, x1 - m, y1]
            if glass and k == 0: im.paste(_img(p_glass(box[2] - box[0], box[3] - box[1])), (box[0], box[1]))
            d.rectangle(box, outline=_shade(col, 0.6), width=2)
            d.line([(box[0], box[1]), (box[2], box[1])], fill=_shade(col, 1.25), width=1)
    if leaves == 2: d.line([(w // 2, fh), (w // 2, h)], fill=frame, width=3)
    d.rectangle([int(w * 0.5) + 4, int(h * 0.55), int(w * 0.5) + 7, int(h * 0.6)], fill=(205, 180, 90))
    a = _arr(im)
    if arch: a = _archify(a, bg)
    return a

def p_shop(w, h, frame=(70, 70, 72), n=3, goods=True, door=None, glass=(50, 64, 78)):
    im = _img(p_glass(w, h, glass, 0.3)); d = ImageDraw.Draw(im)
    if goods:                                           # interior: estantes oscuros y mercadería apagada
        g = Image.new("RGBA", (w, h), (0, 0, 0, 0)); gd = ImageDraw.Draw(g)
        for k in range(3):
            y = int(h * (0.45 + 0.18 * k)); gd.rectangle([0, y, w, y + max(2, h // 40)], fill=(25, 25, 28, 170))
        base = np.array(glass, float) * 1.6
        for _ in range(int(w * h / 2200)):
            x = RNG.integers(0, w); y = RNG.integers(int(h * 0.4), int(h * 0.95)); s = RNG.integers(5, 12)
            c = np.clip(base * RNG.uniform(0.7, 1.6) + RNG.normal(0, 18, 3), 30, 210)
            gd.rectangle([x, y, x + s, y + int(s * RNG.uniform(0.8, 1.6))], fill=tuple(int(v) for v in c) + (120,))
        g = g.filter(ImageFilter.GaussianBlur(2.2)); im.alpha_composite(g)
    fw = max(3, PPM // 12)
    for i in range(n + 1):
        x = round(i * (w - fw) / n); d.rectangle([x, 0, x + fw, h], fill=frame)
    d.rectangle([0, 0, w, fw], fill=frame); d.rectangle([0, h - fw * 2, w, h], fill=_shade(frame, 0.8))
    if door is not None:
        x0, x1 = int(door[0] * w), int(door[1] * w)
        d.rectangle([x0, int(h * 0.12), x1, h], outline=frame, width=fw)
        d.rectangle([x0 + fw + 3, int(h * 0.55), x0 + fw + 6, int(h * 0.62)], fill=(200, 200, 200))
    return _arr(im)

def p_shutter(w, h, col=(52, 118, 112)):
    im = _fill(w, h, col); d = ImageDraw.Draw(im)
    step = max(3, PPM // 10)
    for y in range(0, h, step):
        d.line([(0, y), (w, y)], fill=_shade(col, 0.72)); d.line([(0, y + 1), (w, y + 1)], fill=_shade(col, 1.18))
    d.rectangle([0, h - step * 2, w, h], fill=_shade(col, 0.6))
    return _arr(im)

def p_slats(w, h, col=(236, 234, 228), gap=(40, 40, 42), every=0.22, slot=0.07):
    im = _fill(w, h, col); d = ImageDraw.Draw(im)
    s = max(4, int(every * PPM)); sw = max(2, int(slot * PPM))
    for x in range(s // 2, w, s): d.rectangle([x, int(h * 0.06), x + sw, int(h * 0.94)], fill=gap)
    return _arr(im)

def p_brick(w, h, col=(152, 72, 52)):
    im = _fill(w, h, _shade(col, 0.75)); d = ImageDraw.Draw(im)
    bh, bw = max(3, int(0.075 * PPM)), max(6, int(0.24 * PPM))
    for j, y in enumerate(range(0, h, bh)):
        off = (j % 2) * bw // 2
        for x in range(-off, w, bw):
            f = 0.88 + 0.24 * RNG.random()
            d.rectangle([x + 1, y + 1, x + bw - 1, y + bh - 1], fill=_shade(col, f))
    return _arr(im)

def p_sign(w, h, bg, fg, text, font="impact", border=None, sub=None):
    im = _fill(w, h, bg); d = ImageDraw.Draw(im)
    if border: d.rectangle([1, 1, w - 2, h - 2], outline=border, width=max(2, h // 14))
    lines = [(text, 0.62 if sub else 0.72)] + ([(sub, 0.24)] if sub else [])
    y = (h - sum(int(h * f) for _, f in lines)) // 2
    for t, f in lines:
        size = int(h * f)
        fnt = ImageFont.truetype(FONTS[font], size)
        while d.textlength(t, font=fnt) > w * 0.9 and size > 6: size -= 1; fnt = ImageFont.truetype(FONTS[font], size)
        tw = d.textlength(t, font=fnt)
        d.text(((w - tw) / 2, y - size * 0.08), t, font=fnt, fill=fg)
        y += int(h * f)
    return _arr(im)

def p_stripes(w, h, c1, c2, n=8, valance=0.0):
    im = _fill(w, h, c1); d = ImageDraw.Draw(im)
    s = w / n
    for i in range(0, n, 2): d.rectangle([int(i * s), 0, int((i + 1) * s), h], fill=c2)
    a = _arr(im).astype(np.float32)
    a[..., :3] *= np.linspace(1.0, 0.8, h)[:, None, None]
    return a.astype(np.uint8)

def p_chapa(w, h, col=(132, 134, 136)):
    im = _fill(w, h, col); d = ImageDraw.Draw(im)
    s = max(3, int(0.08 * PPM))
    for x in range(0, w, s): d.line([(x, 0), (x, h)], fill=_shade(col, 0.7)); d.line([(x + 1, 0), (x + 1, h)], fill=_shade(col, 1.2))
    a = _arr(im).astype(np.float32)
    rust = np.clip(RNG.random((h, w)) * 1.5 - 1.1, 0, 1)
    a[..., :3] = a[..., :3] * (1 - rust[..., None] * 0.4) + np.array([120, 70, 40]) * rust[..., None] * 0.4
    return a.astype(np.uint8)

def p_rail(w, h, col=(30, 30, 32), every=0.12, ornate=False):
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    t = max(2, int(0.05 * PPM)); b = max(2, int(0.025 * PPM))
    d.rectangle([0, 0, w, t], fill=col + (255,)); d.rectangle([0, h - t, w, h], fill=col + (255,))
    s = max(4, int(every * PPM))
    for x in range(0, w, s): d.rectangle([x, 0, x + b, h], fill=col + (255,))
    d.rectangle([0, 0, b + 1, h], fill=col + (255,)); d.rectangle([w - b - 2, 0, w, h], fill=col + (255,))
    if ornate:
        r = int(h * 0.16); y = int(h * 0.5)
        for x in range(s * 2, w - s, s * 3): d.ellipse([x - r, y - r, x + r, y + r], outline=col + (255,), width=b)
        d.rectangle([0, int(h * 0.22), w, int(h * 0.22) + b], fill=col + (255,))
    return _arr(im)

def p_solid(w, h, rgb): return np.full((h, w, 4), tuple(rgb) + (255,), np.uint8)

def _font(name, size):
    for f in (FONTS.get(name), r"C:\Windows\Fonts\segoesc.ttf" if name == "script" else None, FONTS["bold"]):
        if f and os.path.exists(f): return ImageFont.truetype(f, size)
    return ImageFont.load_default()

def p_wood(w, h, col=(138, 96, 58), lines=None):
    """tablas de madera verticales; lines = texto a mano en blanco (receta, menú)"""
    im = _fill(w, h, col); d = ImageDraw.Draw(im)
    s = max(4, int(0.16 * PPM))
    for x in range(0, w, s):
        f = 0.85 + 0.3 * RNG.random(); d.rectangle([x, 0, x + s - 1, h], fill=_shade(col, f)); d.line([(x, 0), (x, h)], fill=_shade(col, 0.6))
    if lines:
        size = max(8, int(h / (len(lines) * 1.6)))
        fnt = _font("script", size)
        for k, t in enumerate(lines): d.text((int(w * 0.05), int(k * size * 1.45 + size * 0.2)), t, font=fnt, fill=(240, 236, 226))
    return _arr(im)

def p_text(w, h, text, col=(70, 50, 36), font="serif"):
    """letras pintadas sobre la pared (fondo transparente)"""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    size = int(h * 0.8); fnt = _font(font, size)
    while d.textlength(text, font=fnt) > w * 0.96 and size > 6: size -= 1; fnt = _font(font, size)
    d.text(((w - d.textlength(text, font=fnt)) / 2, (h - size) / 2 - size * 0.1), text, font=fnt, fill=col + (255,))
    return _arr(im)

def p_louvers(w, h, col=(58, 60, 64), text=None):
    im = _fill(w, h, _shade(col, 0.7)); d = ImageDraw.Draw(im)
    s = max(3, int(0.09 * PPM))
    for y in range(0, h, s): d.rectangle([0, y, w, y + s // 2], fill=col); d.line([(0, y), (w, y)], fill=_shade(col, 1.4))
    if text:
        size = int(h * 0.6); fnt = _font("bold", size)
        d.text((w - d.textlength(text, font=fnt) - h * 0.2, h * 0.18), text, font=fnt, fill=(236, 236, 236))
    return _arr(im)

def p_billboard(w, h, text="TANDIL TE ESPERA"):
    a = np.zeros((h, w, 4), np.float32); yy = np.linspace(0, 1, h)[:, None]
    a[..., :3] = np.array([60, 120, 200]) * (1 - yy[..., None] * 0.4) + np.array([250, 200, 90]) * (yy[..., None] * 0.4); a[..., 3] = 255
    im = _img(np.clip(a, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im)
    d.polygon([(0, h), (int(w * 0.35), int(h * 0.45)), (int(w * 0.6), int(h * 0.8)), (int(w * 0.8), int(h * 0.5)), (w, h)], fill=(70, 110, 70))
    size = int(h * 0.22); fnt = _font("impact", size)
    while d.textlength(text, font=fnt) > w * 0.9: size -= 1; fnt = _font("impact", size)
    d.text(((w - d.textlength(text, font=fnt)) / 2, h * 0.08), text, font=fnt, fill=(255, 255, 255))
    d.rectangle([0, 0, w - 1, h - 1], outline=(235, 235, 235), width=max(2, h // 30))
    return _arr(im)

def p_round(w, h, bg, glass=(58, 76, 92), frame=(230, 226, 216)):
    a = p_glass(w, h, glass); yy, xx = np.mgrid[0:h, 0:w]
    r = min(w, h) / 2; dd = np.sqrt((xx - w / 2 + 0.5) ** 2 + (yy - h / 2 + 0.5) ** 2)
    a[dd > r] = bg[dd > r] if isinstance(bg, np.ndarray) else tuple(bg) + (255,)
    a[(dd <= r) & (dd > r - max(2, PPM * 0.07))] = tuple(frame) + (255,)
    return a

# ------------------------------------------------------------------ atlas
class Atlas:
    def __init__(self, width):
        self.W = width; self.rows = []; self.items = []; self.y = 0; self.x = 0; self.rh = 0
    def add(self, a, pad=3):
        h, w = a.shape[:2]
        if self.x + w + 2 * pad > self.W: self.x = 0; self.y += self.rh; self.rh = 0
        x, y = self.x + pad, self.y + pad
        self.items.append((a, x, y, pad)); self.x += w + 2 * pad; self.rh = max(self.rh, h + 2 * pad)
        return (x, y, w, h)
    def render(self):
        H = self.y + self.rh; H = int(2 ** math.ceil(math.log2(max(H, 64)))) if H <= 2048 else H
        img = np.zeros((H, self.W, 4), np.uint8)
        for a, x, y, p in self.items:
            pa = np.pad(a, ((p, p), (p, p), (0, 0)), mode="edge")
            img[y - p:y + a.shape[0] + p, x - p:x + a.shape[1] + p] = pa
        return img

# ------------------------------------------------------------------ fachada
class Front:
    """Un frente: x a lo largo (izq->der mirando desde la vereda), z arriba, off hacia la calle."""
    def __init__(self, W, H, wall, tile="revoque_beige_manchado", p0=None, u=(1, 0, 0), n=(0, -1, 0), k=0.8):
        self.W, self.H, self.wall = W, H, wall
        self.w, self.h = round(W * PPM), round(H * PPM)
        self.img = p_wall(self.w, self.h, wall, tile, k)
        self.p0 = np.array(p0 if p0 is not None else (-W / 2, 0, 0), float)
        self.u, self.n = np.array(u, float), np.array(n, float)
        self.holes, self.boxes, self.rails, self.awnings, self.shadows, self.sky = [], [], [], [], [], []
    # coordenadas
    def px(self, x): return int(round(x * PPM))
    def py(self, z): return int(round((self.H - z) * PPM))
    def P(self, x, z, off): return (self.p0 + self.u * x + self.n * off + np.array([0, 0, z])).tolist()
    # pintar sobre la imagen del frente
    def paint(self, x0, z0, x1, z1, a):
        X0, X1, Y0, Y1 = self.px(x0), self.px(x1), self.py(z1), self.py(z0)
        if X1 - X0 < 1 or Y1 - Y0 < 1: return
        if callable(a): a = a(X1 - X0, Y1 - Y0)
        if a.shape[:2] != (Y1 - Y0, X1 - X0): a = np.asarray(_img(a).resize((X1 - X0, Y1 - Y0), Image.LANCZOS))
        X0c, Y0c = max(0, X0), max(0, Y0)
        reg = self.img[Y0c:Y1, X0c:X1]
        a = a[Y0c - Y0:Y0c - Y0 + reg.shape[0], X0c - X0:X0c - X0 + reg.shape[1]]
        if reg.size == 0: return
        al = a[..., 3:4].astype(np.float32) / 255
        reg[..., :3] = (a[..., :3] * al + reg[..., :3] * (1 - al)).astype(np.uint8)
    def band(self, z0, z1, a, x0=0, x1=None): self.paint(x0, z0, self.W if x1 is None else x1, z1, a)
    # elementos con relieve
    def hole(self, x0, z0, x1, z1, depth, content):
        self.paint(x0, z0, x1, z1, content); self.holes.append((x0, z0, x1, z1, depth))
    def box(self, x0, z0, x1, z1, out, content=None, back=0.0):
        """saliente: content pinta su cara de adelante (None = el muro); se pinta aparte en el atlas"""
        self.boxes.append([x0, z0, x1, z1, out, back, content])
        if out - back > 0.12 and back == 0: self.shadows.append((x0, z0, x1, min(0.25 + out * 0.4, 0.6)))
    def rail(self, x0, z0, x1, z1, out, col=(30, 30, 32), ornate=False, sides=True):
        self.rails.append((x0, z0, x1, z1, out, col, ornate, sides))
    def awning(self, x0, x1, ztop, drop, out, content, valance=0.25):
        self.awnings.append((x0, x1, ztop, drop, out, content, valance))
        self.shadows.append((x0, ztop - drop - 0.1, x1, 0.8))
    def cut(self, x0, z0, x1, z1): self.sky.append((x0, z0, x1, z1))   # sin muro (cielo)

    def grime(self, a, amount=1.0):
        """mugre estilo GTA: chorreados bajo ventanas y salientes, suciedad abajo y manchas grandes"""
        h, w = a.shape[:2]
        dark = np.ones((h, w), np.float32)
        def streak(x0, x1, z, L, s):
            X0, X1 = max(0, self.px(x0)), min(w, self.px(x1)); Y0, Y1 = max(0, self.py(z)), min(h, self.py(z - L))
            if X1 - X0 < 2 or Y1 - Y0 < 2: return
            cols = np.clip(_noise(1, X1 - X0, max(2, PPM // 10), RNG)[0] * 1.8 - 0.6, 0, 1)
            fade = np.linspace(1, 0, Y1 - Y0) ** 1.5
            dark[Y0:Y1, X0:X1] *= 1 - s * amount * fade[:, None] * cols[None, :]
        for x0, z0, x1, z1, d in self.holes:
            if z0 > 0.3: streak(x0 + 0.05, x1 - 0.05, z0, RNG.uniform(0.7, 1.6), 0.22)
        for x0, z0, x1, z1, out, back, c in self.boxes:
            if out >= 0.15 and z0 > 0.5: streak(x0, x1, z0, RNG.uniform(0.6, 1.4), 0.18)
        zb = int(0.9 * PPM)
        if zb < h:
            g = (np.linspace(0, 1, zb) ** 2)[:, None] * (0.75 + 0.25 * _noise(zb, w, max(2, PPM // 4), RNG))
            dark[h - zb:] *= 1 - 0.28 * amount * g
        blot = np.clip((_noise(h, w, int(1.6 * PPM), RNG) - 0.5) * 2.5, 0, 1)
        dark *= 1 - 0.12 * amount * blot
        a = a.copy(); a[..., :3] *= dark[..., None]
        return a

    def finish(self):
        """sombras pintadas bajo salientes y arriba de cada hueco, y el filtro SA suave"""
        a = self.img.astype(np.float32)
        for x0, z, x1, L in self.shadows:
            X0, X1, Y0, Y1 = self.px(x0), self.px(x1), self.py(z), self.py(z - L)
            Y0, Y1 = max(0, Y0), min(self.h, Y1)
            if Y1 <= Y0: continue
            g = np.linspace(0.62, 1.0, Y1 - Y0)[:, None, None]
            a[Y0:Y1, max(0, X0):X1, :3] *= g
        for x0, z0, x1, z1, d in self.holes:
            X0, X1, Y0 = self.px(x0), self.px(x1), self.py(z1)
            L = min(self.py(z0) - Y0, int(0.35 * PPM))
            if L < 2: continue
            a[Y0:Y0 + L, X0:X1, :3] *= np.linspace(0.6, 1.0, L)[:, None, None]
        a = self.grime(a)
        a = np.clip(a, 0, 255) / 255
        a = sa_style(a, **SA_SUAVE)
        self.img = (np.clip(a, 0, 1) * 255).astype(np.uint8)

# ------------------------------------------------------------------ geometría
class Geo:
    def __init__(self): self.faces = []; self.alpha = False
    def face(self, pts, uvs, want):
        a, b, c = (np.array(p) for p in pts[:3])
        nrm = np.cross(b - a, c - a)
        if np.linalg.norm(nrm) < 1e-9 and len(pts) > 3: nrm = np.cross(c - a, np.array(pts[3]) - a)
        if np.dot(nrm, want) < 0: pts, uvs = pts[::-1], uvs[::-1]
        self.faces.append([[list(map(float, p)) for p in pts], [list(map(float, t)) for t in uvs]])

def build(fronts, extra_geo=None, depth=6.0, roof_col=(96, 96, 94), side_tile=True, aw=1024, closed=None):
    atlas = Atlas(max(aw, max(f.w for f in fronts) + 8))
    for f in fronts: f.finish(); f.reg = atlas.add(f.img)
    geo = Geo()
    regs = {}
    def R(key, a):
        if key not in regs: regs[key] = atlas.add(a)
        return regs[key]
    plain = R("plain", p_wall(96, 96, _shade(fronts[0].wall, 0.94), k=0.9))
    roof = R("roof", p_wall(64, 64, roof_col, "revoque_blanco_liso", 0.6))
    later = []
    for f in fronts:
        ox, oy = f.reg[0], f.reg[1]
        UVf = lambda px, py, ox=ox, oy=oy: (ox + px, oy + py)
        later.append((f, UVf))
    # se generan las regiones de los elementos antes de saber el tamaño final
    elems = []
    for f, UVf in later:
        for b in f.boxes:
            x0, z0, x1, z1, out, back, content = b
            w, h = max(2, f.px(x1) - f.px(x0)), max(2, f.py(z0) - f.py(z1))
            if content is None:
                a = f.img[max(0, f.py(z1)):f.py(z0), max(0, f.px(x0)):f.px(x1)]
                if a.shape[0] < 2 or a.shape[1] < 2: a = p_wall(w, h, f.wall)
                a = np.ascontiguousarray(a)
                a = (np.clip(a.astype(np.float32) * np.array([1.07, 1.07, 1.07, 1]), 0, 255)).astype(np.uint8)
            else: a = content(w, h) if callable(content) else content
            b.append(atlas.add(a))
        for r in f.rails:
            x0, z0, x1, z1, out, col, orn, sides = r
            key = ("rail", col, orn, round((x1 - x0) * 10), round((z1 - z0) * 10))
            elems.append((f, "rail", r, R(key, p_rail(f.px(x1) - f.px(x0), f.py(z0) - f.py(z1), col, ornate=orn))))
        for aw_ in f.awnings:
            x0, x1, ztop, drop, out, content, val = aw_
            sl = math.hypot(drop, out)
            a = content(max(4, f.px(x1) - f.px(x0)), max(4, int((sl + val) * PPM)))
            elems.append((f, "awning", aw_, atlas.add(a)))
    img = atlas.render(); AW, AH = img.shape[1], img.shape[0]
    uv = lambda X, Y: (X / AW, 1 - Y / AH)

    for f, UVf in later:
        ox, oy = f.reg[0], f.reg[1]
        U = lambda x, z: uv(ox + x * PPM, oy + (f.H - z) * PPM)
        u_, n_ = f.u, f.n; up = np.array([0, 0, 1.0])
        # --- muro de adelante: grilla con los huecos y cortes
        xs = sorted({0.0, f.W} | {v for h in f.holes + f.sky for v in (h[0], h[2])})
        zs = sorted({0.0, f.H} | {v for h in f.holes + f.sky for v in (h[1], h[3])})
        def kind(cx, cz):
            for i, h in enumerate(f.holes):
                if h[0] <= cx <= h[2] and h[1] <= cz <= h[3]: return i
            for s in f.sky:
                if s[0] <= cx <= s[2] and s[1] <= cz <= s[3]: return "sky"
            return "wall"
        nx, nz = len(xs) - 1, len(zs) - 1
        K = [[kind((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2) for j in range(nz)] for i in range(nx)]
        used = [[K[i][j] != "wall" for j in range(nz)] for i in range(nx)]
        for j in range(nz):
            for i in range(nx):
                if used[i][j]: continue
                k = i
                while k + 1 < nx and not used[k + 1][j]: k += 1
                m = j
                while m + 1 < nz and all(not used[c][m + 1] for c in range(i, k + 1)): m += 1
                for c in range(i, k + 1):
                    for r in range(j, m + 1): used[c][r] = True
                x0, x1, z0, z1 = xs[i], xs[k + 1], zs[j], zs[m + 1]
                geo.face([f.P(x0, z0, 0), f.P(x1, z0, 0), f.P(x1, z1, 0), f.P(x0, z1, 0)],
                         [U(x0, z0), U(x1, z0), U(x1, z1), U(x0, z1)], n_)
        # --- huecos: fondo + 4 caras (con el color del muro de al lado)
        e = 2.5 / PPM
        for x0, z0, x1, z1, d in f.holes:
            geo.face([f.P(x0, z0, -d), f.P(x1, z0, -d), f.P(x1, z1, -d), f.P(x0, z1, -d)],
                     [U(x0, z0), U(x1, z0), U(x1, z1), U(x0, z1)], n_)
            for (xa, za, xb, zb, want, s) in ((x0, z0, x0, z1, u_, (-e, 0)), (x1, z0, x1, z1, -u_, (e, 0)),
                                             (x0, z1, x1, z1, -up, (0, e)), (x0, z0, x1, z0, up, (0, -e))):
                if s[1] < 0 and z0 <= 0.001: continue     # piso del hueco a nivel de vereda: no hace falta
                geo.face([f.P(xa, za, 0), f.P(xb, zb, 0), f.P(xb, zb, -d), f.P(xa, za, -d)],
                         [U(xa + s[0], za + s[1]), U(xb + s[0], zb + s[1]), U(xb + s[0], zb + s[1]), U(xa + s[0], za + s[1])], want)
        # --- salientes
        for x0, z0, x1, z1, out, back, content, reg in f.boxes:
            rx, ry, rw, rh = reg
            Ub = lambda x, z: uv(rx + (x - x0) / max(x1 - x0, 1e-6) * rw, ry + (z1 - z) / max(z1 - z0, 1e-6) * rh)
            geo.face([f.P(x0, z0, out), f.P(x1, z0, out), f.P(x1, z1, out), f.P(x0, z1, out)], [Ub(x0, z0), Ub(x1, z0), Ub(x1, z1), Ub(x0, z1)], n_)
            col_l = lambda z: uv(rx + 1.5, ry + (z1 - z) / max(z1 - z0, 1e-6) * rh)
            col_r = lambda z: uv(rx + rw - 1.5, ry + (z1 - z) / max(z1 - z0, 1e-6) * rh)
            row_t = lambda x: uv(rx + (x - x0) / max(x1 - x0, 1e-6) * rw, ry + 1.5)
            row_b = lambda x: uv(rx + (x - x0) / max(x1 - x0, 1e-6) * rw, ry + rh - 1.5)
            geo.face([f.P(x0, z0, back), f.P(x0, z1, back), f.P(x0, z1, out), f.P(x0, z0, out)], [col_l(z0), col_l(z1), col_l(z1), col_l(z0)], -u_)
            geo.face([f.P(x1, z0, back), f.P(x1, z1, back), f.P(x1, z1, out), f.P(x1, z0, out)], [col_r(z0), col_r(z1), col_r(z1), col_r(z0)], u_)
            geo.face([f.P(x0, z1, back), f.P(x1, z1, back), f.P(x1, z1, out), f.P(x0, z1, out)], [row_t(x0), row_t(x1), row_t(x1), row_t(x0)], up)
            geo.face([f.P(x0, z0, back), f.P(x1, z0, back), f.P(x1, z0, out), f.P(x0, z0, out)], [row_b(x0), row_b(x1), row_b(x1), row_b(x0)], -up)
            if back > 0.01:
                geo.face([f.P(x0, z0, back), f.P(x1, z0, back), f.P(x1, z1, back), f.P(x0, z1, back)], [Ub(x0, z0), Ub(x1, z0), Ub(x1, z1), Ub(x0, z1)], -n_)
    for f, typ, el, reg in elems:
        rx, ry, rw, rh = reg
        Ur = lambda s, t: uv(rx + s * rw, ry + (1 - t) * rh)
        if typ == "rail":
            geo.alpha = True
            x0, z0, x1, z1, out, col, orn, sides = el
            geo.face([f.P(x0, z0, out), f.P(x1, z0, out), f.P(x1, z1, out), f.P(x0, z1, out)], [Ur(0, 0), Ur(1, 0), Ur(1, 1), Ur(0, 1)], f.n)
            if sides:
                k = min(1.0, out / max(x1 - x0, 1e-6))
                for x, want in ((x0, -f.u), (x1, f.u)):
                    geo.face([f.P(x, z0, 0), f.P(x, z0, out), f.P(x, z1, out), f.P(x, z1, 0)], [Ur(0, 0), Ur(k, 0), Ur(k, 1), Ur(0, 1)], want)
        else:
            x0, x1, ztop, drop, out, content, val = el
            sl = math.hypot(drop, out); t1 = val / (sl + val)
            zb = ztop - drop
            want = f.n * drop + np.array([0, 0, 1.0]) * out
            geo.face([f.P(x0, ztop, 0), f.P(x1, ztop, 0), f.P(x1, zb, out), f.P(x0, zb, out)], [Ur(0, 1), Ur(1, 1), Ur(1, t1), Ur(0, t1)], want)
            if val > 0:
                geo.face([f.P(x0, zb, out), f.P(x1, zb, out), f.P(x1, zb - val, out), f.P(x0, zb - val, out)], [Ur(0, t1), Ur(1, t1), Ur(1, 0), Ur(0, 0)], f.n)
            for x, want in ((x0, -f.u), (x1, f.u)):
                geo.face([f.P(x, ztop, 0), f.P(x, zb, out), f.P(x, zb - val, out)], [Ur(0, 1), Ur(0, t1), Ur(0, 0)], want)
    # --- volumen: costados y techo (frente único) o lo que pase extra_geo
    pu = lambda reg: [uv(reg[0] + 2, reg[1] + reg[3] - 2), uv(reg[0] + reg[2] - 2, reg[1] + reg[3] - 2), uv(reg[0] + reg[2] - 2, reg[1] + 2), uv(reg[0] + 2, reg[1] + 2)]
    if extra_geo: extra_geo(geo, plain, roof, pu)
    elif len(fronts) == 1:
        f = fronts[0]
        # perfil de alturas: los cortes que llegan arriba bajan el techo en su tramo
        xs = sorted({0.0, f.W} | {v for s in f.sky if s[3] >= f.H - 1e-6 for v in (s[0], s[2])})
        def top(x):
            z = f.H
            for s in f.sky:
                if s[3] >= f.H - 1e-6 and s[0] <= x <= s[2]: z = min(z, s[1])
            return z
        segs = [(xs[i], xs[i + 1], top((xs[i] + xs[i + 1]) / 2)) for i in range(len(xs) - 1)]
        for x0, x1, z in segs:
            geo.face([f.P(x0, z, 0), f.P(x1, z, 0), f.P(x1, z, -depth), f.P(x0, z, -depth)], pu(roof), (0, 0, 1))
        for (a0, a1, za), (b0, b1, zb) in zip(segs, segs[1:]):
            if abs(za - zb) > 1e-6:
                lo, hi = min(za, zb), max(za, zb)
                geo.face([f.P(a1, lo, 0), f.P(a1, lo, -depth), f.P(a1, hi, -depth), f.P(a1, hi, 0)], pu(plain), f.u if za > zb else -f.u)
        for x, want, z in ((0.0, -f.u, segs[0][2]), (f.W, f.u, segs[-1][2])):
            geo.face([f.P(x, 0, 0), f.P(x, 0, -depth), f.P(x, z, -depth), f.P(x, z, 0)], pu(plain), want)
    return img, geo

def save(bid, img, geo, meta):
    d = os.path.join(OUT, bid); os.makedirs(d, exist_ok=True)
    Image.fromarray(img, "RGBA").save(os.path.join(d, "atlas.png"), optimize=True)
    json.dump(dict(atlas="atlas.png", alpha=geo.alpha, faces=geo.faces, **meta), open(os.path.join(d, "geo.json"), "w"))
    return len(geo.faces)

# ================================================================== FICHAS
FICHAS = {}
def ficha(f): FICHAS[f.__name__] = f; return f

@ficha
def t3_nueva_era():
    """T3: fachada antigua de una planta alta, portón y cortina verdes, puerta con arco, remate con herrería"""
    W, H = 8.6, 6.6
    wall = (160, 154, 140); verde = (44, 112, 108); mad = (112, 62, 34)
    f = Front(W, H, wall, "revoque_ocre", 0.7)
    f.band(0, 0.55, p_strip(f.w, f.px(0.55), "zocalo_escuela", _shade(wall, 0.8)))
    f.hole(0.35, 0, 2.45, 2.7, 0.15, lambda w, h: p_door(w, h, verde, panels=3, fan=0.0))
    f.hole(3.3, 0, 5.8, 2.6, 0.12, lambda w, h: p_shutter(w, h, verde))
    f.hole(3.3, 2.95, 5.8, 3.95, 0.15, lambda w, h: p_window(w, h, frame=verde, cols=3, glass=(70, 90, 96)))
    bg = f.img[f.py(3.9):f.py(0), f.px(7.15):f.px(8.35)].copy()
    f.hole(7.15, 0, 8.35, 3.9, 0.3, lambda w, h: p_door(w, h, mad, panels=3, fan=0.3, arch=True, bg=bg[:h, :w]))
    for a in (0.0, 2.75, 6.75, 8.35): f.box(a, 0, a + 0.25, 4.6, 0.12)
    f.box(0.15, 3.25, 2.55, 4.45, 0.1, lambda w, h: p_sign(w, h, verde, (236, 236, 226), "NUEVA ERA", "serif", (225, 225, 215), "1919"))
    f.box(-0.1, 4.55, W + 0.1, 5.0, 0.3, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.05)))
    f.box(-0.05, 5.0, W + 0.05, 5.95, 0.06)
    f.box(-0.1, 5.95, W + 0.1, 6.15, 0.14, lambda w, h: p_solid(w, h, _shade(wall, 1.1)))
    f.cut(0, 6.15, W, H)
    f.rail(0.3, 6.15, 8.3, 6.6, 0.0, (40, 42, 44), ornate=True, sides=False)
    return [f], dict(width=W, height=6.15, floors=1, tags=["antigua", True], depth=6)

@ficha
def t4_farmacia():
    """T4: local de dos arcos grandes, muro gris pizarra, cornisa con dentículos"""
    W, H = 9.0, 6.8
    wall = (78, 86, 98)
    f = Front(W, H, wall, "revoque_blanco_liso", 0.6)
    for x0 in (0.35, 4.75):
        x1 = x0 + 3.9
        bg = f.img[f.py(5.25):f.py(3.3), f.px(x0):f.px(x1)].copy()
        f.paint(x0, 3.3, x1, 5.25, lambda w, h, bg=bg: _archify(_arr(_fill(w, h, (40, 46, 54))), bg[:h, :w]))
        f.hole(x0, 0, x1, 3.3, 0.3, lambda w, h: p_shop(w, h, (200, 200, 200), 3, door=(0.68, 0.98) if x0 > 4 else None))
    f.paint(5.2, 3.55, 8.2, 4.35, lambda w, h: p_sign(w, h, (40, 46, 54), (240, 240, 240), "FARMACIA", "bold"))
    f.paint(0.8, 3.55, 3.8, 4.35, lambda w, h: p_sign(w, h, (40, 46, 54), (90, 200, 120), "DEL PUEBLO", "bold"))
    for a in (0.0, 4.25, 8.65): f.box(a, 0, a + 0.4 if a < 8 else W, 5.25, 0.15)
    f.box(4.3, 3.7, 4.6, 4.5, 0.55, lambda w, h: p_solid(w, h, (40, 160, 80)))       # cruz verde (bandera)
    f.box(-0.1, 5.25, W + 0.1, 5.8, 0.35, lambda w, h: p_strip(w, h, "cornisa_municipio", (120, 128, 140)))
    f.box(-0.05, 5.8, W + 0.05, 6.8, 0.05)
    return [f], dict(width=W, height=H, floors=1, tags=["moderna", True], depth=6)

@ficha
def t9_golosinas():
    """T9: dos plantas, local con cartel verde, losa saliente, arriba dos ventanas con persiana"""
    W, H = 7.5, 7.8
    wall = (196, 182, 146); verde = (52, 168, 70)
    f = Front(W, H, wall, "revoque_beige_manchado", 0.8)
    f.paint(0, 0, 0.6, 3.4, lambda w, h: p_solid(w, h, verde))
    f.paint(6.9, 0, W, 3.4, lambda w, h: p_solid(w, h, verde))
    f.hole(0.6, 0, 6.9, 2.6, 0.25, lambda w, h: p_shop(w, h, (225, 225, 225), 4, door=(0.05, 0.27)))
    f.box(0, 2.6, W, 3.4, 0.3, lambda w, h: p_sign(w, h, verde, (250, 250, 250), "GOLOSINAS", "impact"))
    f.box(-0.05, 3.4, W + 0.05, 3.7, 0.55, lambda w, h: p_solid(w, h, _shade(wall, 0.92)))
    f.hole(1.0, 4.5, 3.2, 6.3, 0.15, lambda w, h: p_window(w, h, cols=2, pers=0.92))
    f.hole(4.6, 3.95, 6.8, 6.3, 0.18, lambda w, h: p_window(w, h, cols=2, pers=0.55))
    f.rail(4.45, 3.7, 6.95, 4.75, 0.5, (238, 238, 236))
    f.box(-0.05, 7.2, W + 0.05, 7.8, 0.1, lambda w, h: p_solid(w, h, _shade(wall, 1.06)))
    return [f], dict(width=W, height=H, floors=2, tags=["moderna", True], depth=7)

@ficha
def t2_casa_deco():
    """T2: dos plantas, local con vidriera y cartel blanco abajo, puerta-ventana con balconcito arriba"""
    W, H = 7.0, 8.4
    wall = (212, 196, 194)
    f = Front(W, H, wall, "revoque_blanco_liso", 0.7)
    f.band(0, 0.4, p_strip(f.w, f.px(0.4), "zocalo_granito", (120, 116, 114)))
    f.hole(0.45, 0, 1.35, 2.25, 0.1, lambda w, h: p_door(w, h, (88, 92, 96), panels=2, fan=0.0))
    f.box(1.9, 1.2, 2.5, 1.9, 0.12, lambda w, h: p_solid(w, h, (170, 170, 166)))      # caja del medidor
    f.hole(3.8, 0, 6.75, 2.6, 0.25, lambda w, h: p_shop(w, h, (40, 40, 40), 3, door=(0.66, 0.98)))
    f.box(3.6, 2.6, 6.95, 3.3, 0.14, lambda w, h: p_sign(w, h, (246, 244, 240), (150, 40, 60), "CASA DECO", "bold", sub="DISEÑO & DECORACIÓN"))
    f.box(-0.05, 3.3, W + 0.05, 3.55, 0.2)
    f.hole(1.05, 4.8, 1.85, 5.6, 0.12, lambda w, h: p_window(w, h, cols=1, glass=(70, 80, 90)))
    f.hole(4.7, 3.8, 6.3, 6.3, 0.18, lambda w, h: p_window(w, h, cols=2, rows=2, pers=0.18, frame=(244, 244, 242)))
    f.box(4.45, 3.7, 6.55, 3.85, 0.55, lambda w, h: p_solid(w, h, _shade(wall, 0.95)))
    f.rail(4.45, 3.85, 6.55, 4.8, 0.55, (34, 46, 70), ornate=True)
    f.box(-0.05, 6.35, W + 0.05, 6.55, 0.1)
    f.box(-0.1, 7.0, W + 0.1, 7.35, 0.25, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.03)))
    f.box(2.6, 7.35, W, 8.4, 0.05)
    f.cut(0, 7.85, 2.6, H)
    f.box(0, 7.35, 2.6, 7.85, 0.05)
    return [f], dict(width=W, height=H, floors=2, tags=["antigua", True], depth=7)

@ficha
def t5_art_deco():
    """T5: casa blanca art déco de dos plantas: cochera de listones, balcón macizo con baranda, franja de ladrillo"""
    W, H = 8.5, 7.6
    wall = (236, 234, 226)
    f = Front(W, H, wall, "revoque_blanco_liso", 0.6)
    f.band(0, 0.35, p_strip(f.w, f.px(0.35), "zocalo_granito", (150, 146, 140)))
    f.hole(0.5, 0.9, 2.6, 2.2, 0.15, lambda w, h: p_window(w, h, cols=3, frame=(244, 244, 242), glass=(46, 56, 72)))
    f.hole(2.95, 0, 3.95, 2.3, 0.12, lambda w, h: p_door(w, h, (232, 230, 224), panels=3, fan=0.0))
    f.hole(4.6, 0, 8.1, 2.5, 0.1, lambda w, h: p_slats(w, h))
    f.paint(4.4, 2.75, W, 3.25, lambda w, h: p_brick(w, h))
    f.box(4.4, 2.75, W, 3.25, 0.04, lambda w, h: p_brick(w, h))
    f.hole(1.0, 3.6, 2.4, 4.9, 0.15, lambda w, h: p_window(w, h, cols=2, pers=0.3))
    f.box(-0.05, 2.9, 5.0, 3.15, 1.0, lambda w, h: p_solid(w, h, (240, 240, 236)))      # losa del balcón
    f.box(-0.05, 3.15, 5.0, 3.95, 1.0, lambda w, h: p_wall(w, h, wall, "revoque_blanco_liso", 0.5), back=0.85)  # baranda maciza
    f.rail(0.0, 3.95, 5.0, 4.35, 1.0, (238, 238, 236), sides=True)
    f.hole(5.3, 3.9, 7.9, 5.0, 0.15, lambda w, h: p_window(w, h, cols=4, pers=0.4))
    f.box(-0.05, 5.6, 5.2, 5.8, 1.1, lambda w, h: p_solid(w, h, (244, 244, 240)))       # visera
    f.box(5.0, 6.8, W + 0.05, 7.0, 0.25, lambda w, h: p_solid(w, h, (246, 246, 242)))
    f.box(0, 0, 0.25, 6.15, 0.06)
    f.cut(0, 6.4, 5.0, H)
    f.box(-0.05, 6.15, 5.0, 6.4, 0.2, lambda w, h: p_solid(w, h, (246, 246, 242)))
    return [f], dict(width=W, height=H, floors=2, tags=["moderna", False], depth=7)

@ficha
def c4_balcon_hierro():
    """C4: edificio antiguo de 3 plantas, balcón de hierro con ménsulas, marquesina de chapa sobre la planta baja"""
    W, H = 9.0, 12.4
    wall = (204, 198, 184)
    f = Front(W, H, wall, "revoque_beige_manchado", 0.7)
    f.band(0, 3.6, p_wall(f.w, f.px(3.6), (150, 146, 138), "piedra_almohadillada", 0.8))
    f.hole(0.45, 0, 2.25, 3.0, 0.2, lambda w, h: p_piece(w, h, "puerta_reja_escuela"))
    f.hole(6.75, 0, 8.55, 3.0, 0.2, lambda w, h: p_piece(w, h, "puerta_reja_escuela"))
    f.hole(3.85, 0, 5.15, 3.1, 0.25, lambda w, h: p_door(w, h, (226, 224, 216), panels=3, fan=0.2, glass=True))
    f.awning(-0.05, W + 0.05, 3.45, 0.45, 1.6, lambda w, h: p_chapa(w, h), 0.12)
    # primer piso
    f.hole(3.9, 3.95, 5.1, 6.6, 0.2, lambda w, h: p_window(w, h, cols=2, rows=3, frame=(240, 238, 232)))
    for x0 in (0.85, 6.75): f.hole(x0, 4.3, x0 + 1.4, 6.5, 0.18, lambda w, h: p_window(w, h, cols=2, rows=2, pers=0.25, frame=(240, 238, 232)))
    f.box(3.7, 6.6, 5.3, 7.1, 0.18, lambda w, h: p_piece(w, h, "cornisa_municipio", _shade(wall, 1.05)))
    f.box(3.0, 3.75, 6.0, 3.95, 0.95, lambda w, h: p_strip(w, h, "zocalo_granito", (170, 166, 158)))
    for x0 in (3.15, 5.55): f.box(x0, 3.2, x0 + 0.3, 3.75, 0.6, lambda w, h: p_solid(w, h, _shade(wall, 0.92)))
    f.rail(3.0, 3.95, 6.0, 4.95, 0.95, (26, 26, 28), ornate=True)
    f.box(-0.1, 7.35, W + 0.1, 7.75, 0.22, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.04)))
    # segundo piso
    bg = f.img[f.py(10.6):f.py(8.2), :].copy()
    for x0 in (0.85, 3.9, 6.75):
        x1 = x0 + (1.2 if x0 == 3.9 else 1.4)
        sub = bg[:, f.px(x0):f.px(x1)]
        f.hole(x0, 8.2, x1, 10.6, 0.2, lambda w, h, sub=sub: p_window(w, h, cols=2, rows=2, arch=True, bg=sub[:h, :w], frame=(240, 238, 232)))
    f.box(3.55, 8.0, 5.45, 8.15, 0.5, lambda w, h: p_solid(w, h, (176, 170, 160)))
    f.rail(3.55, 8.15, 5.45, 8.95, 0.5, (26, 26, 28), ornate=True)
    f.box(-0.15, 11.0, W + 0.15, 11.55, 0.45, lambda w, h: p_strip(w, h, "cornisa_banco", _shade(wall, 1.02)))
    f.box(-0.05, 11.55, W + 0.05, 12.4, 0.06, lambda w, h: p_strip(w, h, "balaustrada_municipio", wall))
    for a in (0.0, 8.7): f.box(a, 3.6, a + 0.3, 11.0, 0.1)
    return [f], dict(width=W, height=H, floors=3, tags=["antigua", True], depth=8)

@ficha
def c1_departamentos():
    """C1: departamentos de 5 pisos con balcones corridos y persianas; kiosco y fotocopiadora abajo (modelo 'stack')"""
    W = 10.0; G, FH, NF = 4.2, 3.0, 4
    H = G + FH * NF + 1.0
    wall = (226, 223, 214)
    f = Front(W, H, wall, "revoque_blanco_liso", 0.6)
    f.paint(9.3, 0, W, H, lambda w, h: p_wall(w, h, (150, 128, 100), "revoque_beige_manchado"))
    f.hole(0.3, 0, 4.4, 2.7, 0.25, lambda w, h: p_shop(w, h, (60, 60, 60), 3))
    f.hole(4.7, 0, 5.7, 2.5, 0.25, lambda w, h: p_door(w, h, (70, 70, 72), panels=2, fan=0.15, glass=True))
    f.hole(6.0, 0, 9.2, 2.7, 0.25, lambda w, h: p_shop(w, h, (60, 60, 60), 2, door=(0.05, 0.35)))
    f.box(0.2, 2.75, 4.5, 3.4, 0.15, lambda w, h: p_sign(w, h, (200, 40, 36), (255, 236, 90), "MAXIKIOSCO", "impact"))
    f.box(5.9, 2.75, 9.25, 3.4, 0.15, lambda w, h: p_sign(w, h, (240, 240, 236), (210, 40, 40), "FOTOCOPIAS", "impact"))
    f.box(-0.05, 3.45, W + 0.05, 3.65, 1.0, lambda w, h: p_solid(w, h, (214, 210, 200)))
    for k in range(NF):
        z = G + k * FH
        f.hole(0.6, z + 0.25, 2.8, z + 2.45, 0.2, lambda w, h: p_window(w, h, cols=2, pers=0.55 + 0.1 * (k % 2)))
        f.hole(4.0, z + 0.05, 8.6, z + 2.45, 0.2, lambda w, h: p_window(w, h, cols=4, pers=0.35 + 0.15 * ((k + 1) % 3)))
        f.box(0.2, z - 0.15, 9.3, z + 0.05, 1.25, lambda w, h: p_solid(w, h, (218, 214, 204)))
        f.rail(0.2, z + 0.05, 9.3, z + 1.05, 1.25, (24, 24, 26))
    f.box(-0.05, H - 1.0, 9.35, H - 0.8, 0.2, lambda w, h: p_solid(w, h, (236, 234, 228)))
    meta = dict(width=W, floors=NF + 2, tags=["moderna", True], depth=10,
                stack=dict(ground=round(G / H, 4), top=round((G + FH * NF) / H, 4), floors=NF, groundHeight=G, floorHeight=FH))
    return [f], meta

@ficha
def k4_esquina_moderna():
    """K4: esquina moderna blanca de 3 plantas con ochava, ventanas corridas con parasoles y locales vidriados"""
    WA, WB, C, H, D = 13.0, 11.0, 2.2, 10.4, 10.0
    wall = (240, 240, 236)
    def dress(f, sign=None):
        f.hole(0.3, 0, f.W - 0.3, 3.0, 0.35, lambda w, h: p_shop(w, h, (226, 226, 226), max(1, round(f.W / 2.6)), door=(0.4, 0.6) if f.W < 4 else None))
        if sign: f.box(0.3, 3.05, f.W - 0.3, 3.65, 0.2, lambda w, h: p_sign(w, h, (200, 30, 40), (255, 255, 255), sign, "impact"))
        else: f.box(-0.02, 3.05, f.W + 0.02, 3.65, 0.2, lambda w, h: p_solid(w, h, (232, 232, 228)))
        for z0 in (4.4, 7.4):
            f.hole(0.35, z0, f.W - 0.35, z0 + 1.6, 0.15, lambda w, h: p_window(w, h, cols=max(1, round(f.W / 1.5)), glass=(48, 66, 92), frame=(70, 74, 80)))
            n = max(1, round(f.W / 1.5))
            for i in range(n + 1):
                x = 0.35 + i * (f.W - 0.7) / n
                f.box(x - 0.06, z0 - 0.2, x + 0.06, z0 + 1.8, 0.3, lambda w, h: p_solid(w, h, (246, 246, 244)))
        f.box(-0.02, 9.9, f.W + 0.02, 10.4, 0.08, lambda w, h: p_solid(w, h, (246, 246, 244)))
    import numpy as _np
    s2 = 1 / math.sqrt(2)
    fA = Front(WA, H, wall, "revoque_blanco_liso", p0=(C, 0, 0), u=(1, 0, 0), n=(0, -1, 0), k=0.5)
    fC = Front(C * math.sqrt(2), H, wall, "revoque_blanco_liso", p0=(0, C, 0), u=(s2, -s2, 0), n=(-s2, -s2, 0), k=0.5)
    fB = Front(WB, H, wall, "revoque_blanco_liso", p0=(0, C + WB, 0), u=(0, -1, 0), n=(-1, 0, 0), k=0.5)
    dress(fA, "TIENDA SUR"); dress(fC, "SUR"); dress(fB)
    def extra(geo, plain, roof, pu):
        XA, YB = C + WA, C + WB
        P = lambda x, y, z: [x, y, z]
        geo.face([P(XA, 0, 0), P(XA, D, 0), P(XA, D, H), P(XA, 0, H)], pu(plain), (1, 0, 0))
        geo.face([P(0, YB, 0), P(D, YB, 0), P(D, YB, H), P(0, YB, H)], pu(plain), (0, 1, 0))
        geo.face([P(D, D, 0), P(XA, D, 0), P(XA, D, H), P(D, D, H)], pu(plain), (0, 1, 0))
        geo.face([P(D, D, 0), P(D, YB, 0), P(D, YB, H), P(D, D, H)], pu(plain), (1, 0, 0))
        r = pu(roof)
        geo.face([P(C, 0, H), P(XA, 0, H), P(XA, D, H), P(D, D, H), P(D, YB, H), P(0, YB, H), P(0, C, H)], [r[0]] * 7, (0, 0, 1))
    return [fA, fC, fB], dict(corner=True, floors=3, height=H, tags=["moderna", True], extra=extra, depth=D)

# ================================================================== TANDA 2 (vuelta a la plaza)
def _bg(f, x0, z0, x1, z1): return f.img[f.py(z1):f.py(z0), f.px(x0):f.px(x1)].copy()
def _arched(f, x0, z0, x1, z1, depth, painter):
    """hueco rectangular con arco pintado arriba (afuera del arco se ve el muro)"""
    bg = _bg(f, x0, z0, x1, z1)
    f.hole(x0, z0, x1, z1, depth, lambda w, h: _archify(painter(w, h), bg[:h, :w]))
AC = lambda w, h: p_piece(w, h, "aire_split")
ACV = lambda w, h: p_piece(w, h, "aire_ventana")

@ficha
def r02_cerveceria():
    """R02: cervecería de 2 plantas con frente de tablas escritas a mano y cartel publicitario en la terraza"""
    W, H = 20.0, 13.0
    wall = (214, 204, 204)
    f = Front(W, H, wall, "revoque_blanco_liso", 0.7)
    f.band(0, 0.45, p_strip(f.w, f.px(0.45), "zocalo_granito", (120, 116, 114)))
    recetas = [["Receta para la cerveza", "4 litros de agua", "2 kilos de cebada", "lúpulo y paciencia"],
               ["se pone todo junto", "a hervir despacio", "se deja reposar", "y se comparte"],
               ["granos de cebada", "levadura del cerro", "un poco de miel", "¡salud!"]]
    for i in range(3):
        x0 = 0.8 + i * 6.0; x1 = x0 + 5.4
        f.paint(x0, 0.45, x1, 8.2, lambda w, h, i=i: p_wood(w, h, lines=recetas[i] + recetas[(i + 1) % 3]))
        f.hole(x0 + 0.4, 0.45, x1 - 0.4, 3.3, 0.3, lambda w, h: p_shop(w, h, (40, 32, 24), 2, door=(0.62, 0.95) if i == 1 else None))
        f.hole(x0 + 0.4, 4.4, x1 - 0.4, 6.3, 0.25, lambda w, h: p_window(w, h, cols=3, frame=(44, 34, 26), glass=(50, 62, 70)))
        f.box(x0 - 0.12, 0.45, x0, 8.4, 0.45, lambda w, h: p_solid(w, h, (34, 30, 28)))
        f.box(x1, 0.45, x1 + 0.12, 8.4, 0.45, lambda w, h: p_solid(w, h, (34, 30, 28)))
        f.box(x0 - 0.12, 8.2, x1 + 0.12, 8.45, 0.45, lambda w, h: p_wood(w, h, (110, 76, 46)))
    f.box(-0.1, 8.7, W + 0.1, 9.1, 0.25, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.02)))
    f.box(-0.05, 9.1, W + 0.05, 10.4, 0.06)
    f.cut(0, 10.4, W, H)
    f.box(5.5, 10.6, 13.5, 13.0, -0.8, lambda w, h: p_billboard(w, h), back=-1.0)
    for x in (6.5, 12.3): f.box(x, 10.4, x + 0.2, 10.6, -0.85, lambda w, h: p_solid(w, h, (40, 40, 42)), back=-0.95)
    return [f], dict(width=W, height=H, floors=2, tags=["moderna", True], depth=10, pinOnly=True)

@ficha
def r04_comercial():
    """R04: comercial de 2 plantas: dulcería y heladería abajo, puertas-ventana con balconcito y aires arriba"""
    W, H = 15.0, 12.0
    wall = (222, 206, 206)
    f = Front(W, H, wall, "revoque_blanco_liso", 0.7)
    f.hole(0.3, 0, 6.6, 3.0, 0.25, lambda w, h: p_shop(w, h, (200, 196, 188), 3, door=(0.05, 0.25)))
    f.box(0.2, 3.0, 7.0, 3.8, 0.2, lambda w, h: p_sign(w, h, (146, 104, 64), (250, 240, 220), "GOLOSINAS Y CHOCOLATES", "bold"))
    f.box(4.9, 3.0, 6.7, 4.8, 0.35, lambda w, h: p_sign(w, h, (196, 40, 46), (255, 220, 120), "DULCERÍA", "serif", (240, 200, 90)))
    f.hole(7.4, 0, 14.7, 3.0, 0.25, lambda w, h: p_shop(w, h, (226, 226, 226), 3, door=(0.4, 0.6)))
    f.box(7.2, 3.0, W, 4.0, 0.3, lambda w, h: p_sign(w, h, (226, 58, 46), (255, 255, 255), "HELADOS", "impact"))
    f.box(-0.05, 4.45, W + 0.05, 4.6, 0.08)
    for x0 in (1.6, 6.9, 11.6):
        f.hole(x0, 6.1, x0 + 1.3, 8.7, 0.18, lambda w, h: p_window(w, h, cols=2, rows=2, pers=0.2, frame=(240, 238, 232)))
        f.box(x0 - 0.3, 8.8, x0 + 1.6, 9.1, 0.18, lambda w, h: p_solid(w, h, _shade(wall, 1.05)))
        f.box(x0 - 0.25, 5.95, x0 + 1.55, 6.1, 0.4, lambda w, h: p_solid(w, h, _shade(wall, 0.95)))
        f.rail(x0 - 0.25, 6.1, x0 + 1.55, 6.9, 0.4, (36, 36, 38))
    for x0 in (0.6, 9.4): f.box(x0, 4.9, x0 + 1.0, 5.6, 0.35, AC)
    f.box(4.0, 5.3, 4.8, 5.9, 0.3, ACV)
    f.box(-0.1, 10.0, W + 0.1, 10.5, 0.3, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.03)))
    f.box(-0.05, 10.5, W + 0.05, 12.0, 0.05)
    return [f], dict(width=W, height=H, floors=2, tags=["antigua", True], depth=8)

@ficha
def r06_casona():
    """R06: casona antigua ornamentada de 2 plantas: portones de hierro con arco, balcón con balaustres, cornisa pesada"""
    W, H = 15.0, 13.5
    wall = (196, 190, 178)
    f = Front(W, H, wall, "revoque_beige_manchado", 0.7)
    f.band(0, 5.0, p_wall(f.w, f.px(5.0), (176, 170, 160), "piedra_almohadillada", 0.8))
    _arched(f, 0.4, 0, 2.6, 4.3, 0.25, lambda w, h: p_piece(w, h, "puerta_reja_escuela"))
    _arched(f, 3.2, 0, 4.6, 3.6, 0.25, lambda w, h: p_door(w, h, (92, 62, 40), panels=2, fan=0.3, glass=True))
    f.hole(5.2, 0.3, 10.2, 3.9, 0.25, lambda w, h: p_shop(w, h, (40, 40, 40), 3))
    f.hole(11.0, 0, 12.8, 3.6, 0.2, lambda w, h: p_door(w, h, (60, 58, 56), panels=3, fan=0.0))
    for x in (2.8, 9.6, 13.0): f.box(x, 3.95, x + 0.95, 4.6, 0.35, AC)
    f.box(-0.1, 5.0, W + 0.1, 5.6, 0.25, lambda w, h: p_strip(w, h, "cornisa_municipio", _shade(wall, 1.03)))
    for x0 in (1.2, 4.2):
        f.hole(x0, 6.5, x0 + 1.4, 9.4, 0.2, lambda w, h: p_window(w, h, cols=2, pers=0.85, pers_col=(52, 56, 54), frame=(230, 226, 216)))
        f.box(x0 - 0.3, 9.5, x0 + 1.7, 9.9, 0.2, lambda w, h: p_strip(w, h, "cornisa_escuela", _shade(wall, 1.05)))
        f.box(x0 - 0.2, 6.3, x0 + 1.6, 6.5, 0.25, lambda w, h: p_solid(w, h, _shade(wall, 0.95)))
    f.hole(9.4, 6.6, 10.8, 9.6, 0.2, lambda w, h: p_window(w, h, cols=2, rows=3, frame=(236, 232, 222)))
    f.box(8.2, 6.3, 12.9, 6.6, 0.9, lambda w, h: p_strip(w, h, "zocalo_granito", (184, 178, 168)))
    f.box(8.2, 6.6, 12.9, 7.6, 0.9, lambda w, h: p_strip(w, h, "balaustrada_municipio", wall), back=0.75)
    for x0 in (8.5, 12.3): f.box(x0, 5.7, x0 + 0.3, 6.3, 0.6, lambda w, h: p_solid(w, h, _shade(wall, 0.9)))
    f.box(-0.15, 11.1, W + 0.15, 11.9, 0.55, lambda w, h: p_strip(w, h, "cornisa_banco", _shade(wall, 1.02)))
    f.box(-0.05, 11.9, W + 0.05, 13.0, 0.06, lambda w, h: p_strip(w, h, "balaustrada_municipio", wall))
    f.cut(0, 13.0, W, H)
    f.box(6.4, 13.0, 8.6, 13.5, 0.1, lambda w, h: p_solid(w, h, _shade(wall, 1.05)))
    return [f], dict(width=W, height=H, floors=2, tags=["antigua", True], depth=8)

@ficha
def r07_bar_casona():
    """R07: bar con arco grande y marquesina-cartel + casona antigua con portón de hierro y balaustrada"""
    W, H = 17.0, 10.8
    wall = (204, 196, 180)
    f = Front(W, H, wall, "revoque_beige_manchado", 0.7)
    f.paint(0, 0, 7.0, 10.2, lambda w, h: p_wall(w, h, (188, 178, 162), "revoque_ocre", 0.8))
    navy = (40, 52, 84)
    bgA = _bg(f, 1.0, 5.0, 6.0, 7.5)
    f.paint(1.0, 5.0, 6.0, 7.5, lambda w, h: _archify(p_solid(w, h, navy), bgA[:h, :w]))
    f.paint(1.5, 5.25, 5.5, 6.25, lambda w, h: p_text(w, h, "EL REFUGIO", (240, 240, 240), "impact"))
    f.paint(2.2, 6.3, 4.8, 6.75, lambda w, h: p_text(w, h, "BAR · COMIDAS", (220, 220, 220), "bold"))
    f.hole(1.0, 0, 6.0, 5.0, 0.35, lambda w, h: p_shop(w, h, (30, 30, 34), 3, door=(0.35, 0.65), glass=(40, 50, 64)))
    f.box(0, 2.7, 7.3, 3.4, 0.9, lambda w, h: p_sign(w, h, (24, 24, 28), (250, 250, 250), "EL REFUGIO  BAR · COMIDAS · SHOWS", "impact"))
    f.hole(6.2, 5.0, 6.9, 6.0, 0.15, lambda w, h: p_window(w, h, cols=1, glass=(70, 60, 50)))
    f.box(-0.05, 8.8, 7.05, 10.2, 0.08)
    f.box(2.8, 10.2, 4.2, 10.8, 0.1, lambda w, h: p_solid(w, h, _shade(wall, 1.05)))
    # casona
    _arched(f, 8.5, 0, 10.5, 4.2, 0.25, lambda w, h: p_piece(w, h, "puerta_reja_escuela"))
    _arched(f, 12.6, 0.3, 13.8, 4.4, 0.2, lambda w, h: p_window(w, h, cols=2, rows=3, frame=(240, 238, 232)))
    f.rail(12.3, 0.4, 14.1, 1.5, 0.3, (30, 30, 32), ornate=True)
    _arched(f, 15.3, 0, 16.6, 4.0, 0.25, lambda w, h: p_door(w, h, (40, 40, 42), panels=3, fan=0.25, glass=True))
    f.box(7.0, 5.2, W + 0.05, 6.0, 0.2, lambda w, h: p_strip(w, h, "cornisa_municipio", _shade(wall, 1.03)))
    f.box(7.0, 7.6, W + 0.1, 8.4, 0.35, lambda w, h: p_strip(w, h, "cornisa_banco", _shade(wall, 1.02)))
    f.box(7.0, 8.4, W + 0.05, 9.4, 0.06, lambda w, h: p_strip(w, h, "balaustrada_municipio", wall))
    f.cut(7.0, 9.4, W, H)
    f.cut(0, 10.2, 2.8, H); f.cut(4.2, 10.2, 7.0, H)
    return [f], dict(width=W, height=H, floors=2, tags=["antigua", True], depth=8, pinOnly=True)

@ficha
def r11_local_gris():
    """R11: local gris oscuro: ventanal con arco, cartel de madera colgado, listones de madera y ojo de buey"""
    W, H = 16.0, 10.0
    wall = (64, 66, 72)
    f = Front(W, H, wall, "revoque_blanco_liso", 0.5)
    cream = (222, 212, 192)
    f.hole(0.2, 0, 15.6, 3.0, 0.3, lambda w, h: p_shop(w, h, (30, 30, 30), 6, door=(0.62, 0.7)))
    f.awning(0.0, 9.0, 3.25, 0.4, 1.3, lambda w, h: p_stripes(w, h, (30, 30, 32), (44, 44, 46), 2), 0.25)
    f.paint(2.9, 3.4, 7.1, 6.9, lambda w, h: _archify(p_solid(w, h, cream), _bg(f, 2.9, 3.4, 7.1, 6.9)[:h, :w]))
    _arched(f, 3.2, 3.6, 6.8, 6.6, 0.2, lambda w, h: p_window(w, h, cols=3, rows=2, frame=cream, glass=(40, 56, 50)))
    f.box(0.0, 4.0, 3.0, 5.4, 0.3, lambda w, h: p_sign(w, h, (196, 170, 120), (60, 40, 26), "VIEJO ALMACÉN", "serif", (90, 62, 40)))
    f.box(0.2, 7.6, 8.6, 8.3, 0.3, lambda w, h: p_strip(w, h, "cornisa_escuela", cream))
    f.box(10.6, 3.2, 12.2, 9.8, 0.15, lambda w, h: p_slats(w, h, (204, 172, 122), (120, 88, 58), every=0.18, slot=0.08))
    bgR = _bg(f, 13.3, 4.5, 14.3, 5.5)
    f.hole(13.3, 4.5, 14.3, 5.5, 0.15, lambda w, h: p_round(w, h, bgR[:h, :w]))
    f.box(-0.05, 9.6, W + 0.05, 10.0, 0.08, lambda w, h: p_solid(w, h, (84, 86, 92)))
    return [f], dict(width=W, height=H, floors=2, tags=["moderna", True], depth=8)

@ficha
def p02_oficina_hormigon():
    """P02-P03: oficina pública de hormigón de 2 plantas: vidriera corrida, celosía, banda vidriada y losa en voladizo"""
    W, H = 19.0, 10.5
    wall = (178, 178, 172)
    f = Front(W, H, wall, "revoque_blanco_liso", 0.9)
    f.hole(0.3, 0, 18.7, 3.5, 0.45, lambda w, h: p_shop(w, h, (54, 56, 60), 8, goods=False, door=(0.45, 0.55), glass=(44, 54, 66)))
    f.box(-0.02, 3.5, W + 0.02, 4.9, 0.15, lambda w, h: p_louvers(w, h, (58, 60, 64), "ATENCIÓN AL PÚBLICO"))
    f.hole(0.6, 7.0, 18.4, 8.3, 0.6, lambda w, h: p_window(w, h, cols=10, frame=(60, 62, 66), glass=(52, 64, 76), sill=False))
    f.box(-0.2, 8.3, W + 0.2, 10.5, 0.9)
    for x in (2.0, 9.0): f.box(x, 4.9, x + 0.08, 8.0, 0.9, lambda w, h: p_solid(w, h, (200, 200, 200)))
    return [f], dict(width=W, height=H, floors=2, tags=["moderna", True], depth=10)

@ficha
def p07_comercial_blanco():
    """P07: comercial blanco de 2 plantas: dos locales (cartel violeta y frente verde agua), ventanas anchas con aires"""
    W, H = 9.5, 7.6
    wall = (236, 236, 232)
    f = Front(W, H, wall, "revoque_blanco_liso", 0.6)
    mint = (150, 205, 186)
    f.hole(0.3, 0, 4.6, 2.9, 0.25, lambda w, h: p_shop(w, h, (230, 230, 230), 2, door=(0.05, 0.3)))
    f.box(0.3, 2.9, 4.6, 3.6, 0.2, lambda w, h: p_sign(w, h, (104, 70, 150), (255, 255, 255), "BELLEZA", "bold"))
    f.paint(4.9, 0, W, 3.8, lambda w, h: p_solid(w, h, mint))
    f.paint(5.0, 2.95, 9.4, 3.75, lambda w, h: p_text(w, h, "VERDE", (250, 250, 250), "bold"))
    f.hole(5.6, 0.2, 9.0, 2.8, 0.25, lambda w, h: p_shop(w, h, (240, 240, 240), 2, door=(0.7, 0.95)))
    f.box(-0.05, 3.8, W + 0.05, 4.0, 0.6, lambda w, h: p_solid(w, h, (240, 240, 236)))
    for x0, x1 in ((0.8, 3.6), (5.0, 8.4)): f.hole(x0, 4.6, x1, 5.9, 0.15, lambda w, h: p_window(w, h, cols=3, pers=0.15))
    f.box(3.7, 4.75, 4.6, 5.3, 0.35, AC); f.box(8.5, 5.0, 9.3, 5.5, 0.3, ACV)
    f.box(-0.05, 7.0, W + 0.05, 7.6, 0.08, lambda w, h: p_solid(w, h, (244, 244, 240)))
    return [f], dict(width=W, height=H, floors=2, tags=["moderna", True], depth=8)

@ficha
def p08_cafe_oliva():
    """P08: café angosto verde oliva de 2 plantas con toldos negros"""
    W, H = 6.0, 8.3
    wall = (98, 94, 74)
    f = Front(W, H, wall, "revoque_blanco_liso", 0.6)
    for x0 in (0.6, 3.4): f.hole(x0, 0, x0 + 2.0, 2.6, 0.25, lambda w, h: p_door(w, h, (34, 34, 34), panels=1, fan=0.15, glass=True))
    for x0 in (0.3, 3.1): f.awning(x0, x0 + 2.6, 3.0, 0.3, 0.9, lambda w, h: p_stripes(w, h, (28, 28, 30), (40, 40, 42), 2), 0.2)
    f.box(-0.02, 3.3, W + 0.02, 3.8, 0.5, lambda w, h: p_solid(w, h, (26, 26, 28)))
    f.hole(3.6, 5.3, 4.8, 6.6, 0.15, lambda w, h: p_window(w, h, cols=1, frame=(40, 40, 40), glass=(46, 50, 56)))
    f.box(-0.02, 7.9, W + 0.02, 8.3, 0.06, lambda w, h: p_solid(w, h, _shade(wall, 1.1)))
    return [f], dict(width=W, height=H, floors=2, tags=["moderna", True], depth=8)

def _casa_antigua(wall, door, shutters, sign=None):
    W, H = 10.0, 7.8
    f = Front(W, H, wall, "revoque_beige_manchado", 0.7)
    f.band(0, 5.6, p_wall(f.w, f.px(5.6), wall, "piedra_almohadillada", 0.45))
    f.band(0, 0.5, p_strip(f.w, f.px(0.5), "zocalo_granito", _shade(wall, 0.7)))
    f.hole(4.5, 0, 5.6, 3.7, 0.25, lambda w, h: p_door(w, h, door, panels=3, fan=0.22, glass=True))
    for x0 in (1.2, 7.6):
        if shutters: f.hole(x0, 0.5, x0 + 1.1, 3.6, 0.2, lambda w, h: p_window(w, h, cols=2, pers=1.0, pers_col=shutters))
        else: f.hole(x0, 0.5, x0 + 1.1, 3.6, 0.2, lambda w, h: p_window(w, h, cols=2, rows=3, frame=(236, 234, 228)))
        f.box(x0 - 0.2, 3.65, x0 + 1.3, 3.95, 0.15, lambda w, h: p_solid(w, h, _shade(wall, 1.06)))
        f.rail(x0 - 0.2, 0.5, x0 + 1.3, 1.3, 0.25, (32, 32, 34), ornate=True)
    for x0 in (0.0, 3.9, 6.1, 9.6): f.box(x0, 0.5, x0 + 0.4, 5.6, 0.1)
    f.box(-0.1, 5.6, W + 0.1, 6.2, 0.3, lambda w, h: p_strip(w, h, "cornisa_municipio", _shade(wall, 1.04)))
    f.box(-0.05, 6.2, W + 0.05, 7.0, 0.05)
    f.cut(0, 7.0, W, H)
    for x0 in (0.0, 3.3, 6.4, 9.6): f.box(x0, 7.0, x0 + 0.4, 7.8, 0.06, lambda w, h: p_solid(w, h, _shade(wall, 1.05)))
    return f, W, H

@ficha
def c03a_casa_beige():
    """C03: casa antigua de una planta, beige, puerta alta con banderola y puertas-ventana con rejita"""
    f, W, H = _casa_antigua((198, 186, 160), (126, 52, 40), None)
    return [f], dict(width=W, height=H, floors=1, tags=["antigua", False], depth=8)

@ficha
def c03b_casa_gris():
    """C03: casa antigua de una planta, gris azulado, persianas de madera blancas"""
    f, W, H = _casa_antigua((150, 160, 172), (236, 234, 228), (238, 236, 230))
    return [f], dict(width=W, height=H, floors=1, tags=["antigua", False], depth=8)

@ficha
def b03_bodegon():
    """B03-B04: bodegón en casa antigua de una planta: puerta con arco, ventanas con arco y reja, faroles y letras pintadas"""
    W, H = 14.5, 7.2
    wall = (226, 218, 200)
    f = Front(W, H, wall, "revoque_beige_manchado", 0.7)
    f.band(0, 0.4, p_strip(f.w, f.px(0.4), "zocalo_escuela", _shade(wall, 0.75)))
    _arched(f, 0.9, 0, 2.5, 3.8, 0.35, lambda w, h: p_door(w, h, (70, 40, 30), panels=3, fan=0.0))
    for x0 in (5.0, 9.6): _arched(f, x0, 0.6, x0 + 1.7, 3.6, 0.25, lambda w, h: p_window(w, h, cols=2, rows=4, frame=(32, 44, 48), glass=(46, 58, 66)))
    for x in (3.7, 8.2, 12.6):
        f.box(x, 2.4, x + 0.25, 3.0, 0.25, lambda w, h: p_solid(w, h, (30, 30, 30)))
        f.box(x - 0.35, 0.6, x + 0.55, 1.7, 0.05, lambda w, h: p_sign(w, h, (24, 24, 24), (230, 210, 150), "MENÚ", "bold"))
    f.paint(1.5, 4.4, 13.0, 5.3, lambda w, h: p_text(w, h, "BODEGÓN DEL PUEBLO", (64, 44, 34), "serif"))
    f.box(-0.1, 5.8, W + 0.1, 6.1, 0.2, lambda w, h: p_solid(w, h, _shade(wall, 1.05)))
    f.box(-0.05, 6.1, W + 0.05, 7.2, 0.05)
    return [f], dict(width=W, height=H, floors=1, tags=["antigua", True], depth=8, pinOnly=True)

@ficha
def p11_departamentos():
    """P11: departamentos blancos de 3 pisos sobre locales: franja gris al medio, balcones franceses, toldos"""
    W, H = 16.3, 17.8
    wall = (226, 224, 218)
    f = Front(W, H, wall, "revoque_blanco_liso", 0.8)
    for x0, x1 in ((0.0, 0.6), (15.7, W)): f.box(x0, 0, x1, 17.0, 0.1, lambda w, h: p_solid(w, h, (92, 94, 98)))
    f.box(7.3, 0, 9.6, 16.2, 0.15, lambda w, h: p_wall(w, h, (150, 150, 148), "revoque_blanco_liso", 0.9))
    for x0, x1 in ((0.8, 7.0), (9.9, 15.4)):
        f.hole(x0, 0, x1, 3.3, 0.25, lambda w, h: p_shop(w, h, (40, 40, 40), 3, door=(0.05, 0.25)))
        f.awning(x0 - 0.5, x1 + 0.5, 4.4, 0.6, 1.3, lambda w, h: p_stripes(w, h, (236, 236, 232), (214, 214, 210), 6), 0.3)
    for k, z in enumerate((5.2, 8.6, 12.0)):
        for j, x0 in enumerate((1.0, 4.4, 10.4, 13.6)):
            f.hole(x0, z + 0.8, x0 + 1.8, z + 2.3, 0.15, lambda w, h: p_window(w, h, cols=2, pers=0.3 + 0.2 * ((j + k) % 3)))
            f.rail(x0 - 0.1, z + 0.8, x0 + 1.9, z + 1.5, 0.2, (30, 30, 32), ornate=(j % 2 == 0), sides=False)
            if (j + k) % 3 == 0: f.box(x0 + 1.9, z + 1.7, x0 + 2.7, z + 2.2, 0.3, AC)
    f.box(-0.05, 16.2, W + 0.05, 17.0, 0.08)
    f.cut(0, 17.0, W, H)
    for x0 in (0.0, 2.6, 5.2, 7.8, 10.6, 13.2, 15.9): f.box(x0, 17.0, x0 + 0.4, 17.8, 0.06)
    return [f], dict(width=W, height=H, floors=4, tags=["moderna", True], depth=10)

TANDA2 = ["r02_cerveceria", "r04_comercial", "r06_casona", "r07_bar_casona", "r11_local_gris", "p02_oficina_hormigon",
          "p07_comercial_blanco", "p08_cafe_oliva", "c03a_casa_beige", "c03b_casa_gris", "b03_bodegon", "p11_departamentos"]

# ------------------------------------------------------------------ main
def main(ids):
    res = {}
    for name in ids:
        fronts, meta = FICHAS[name]()
        extra = meta.pop("extra", None)
        img, geo = build(fronts, extra_geo=extra, depth=meta.get("depth", 6))
        n = save(name, img, geo, meta)
        res[name] = dict(caras=n, atlas=list(img.shape[:2]), **{k: v for k, v in meta.items() if k != "tags"})
    print(json.dumps(res, ensure_ascii=False, indent=1))

if __name__ == "__main__":
    a = sys.argv[1:]
    main(TANDA2 if a == ["tanda2"] else (a or list(FICHAS)))
