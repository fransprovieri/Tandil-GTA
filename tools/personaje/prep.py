# Prepara el personaje desde la hoja de referencia (frente, espalda, perfil derecho, perfil izquierdo):
#  - textura.png: la hoja con el fondo azul rellenado con el color del borde (sin halos azules)
#  - medidas.json: anchos (frente) y profundidades (perfil) por fila, piernas, y el eje de cada brazo
# Uso: python -I tools/personaje/prep.py
import json
import numpy as np
from PIL import Image, ImageFilter

D = r"F:\Tandil GTA\public\models\personaje"
im = np.asarray(Image.open(D + r"\referencia.jpg").convert("RGB")).astype(np.int32)
H, W = im.shape[:2]
mask = np.abs(im - im[5, 5]).sum(2) > 70
mask = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3))) > 127

# ---- textura: rellenar el fondo hacia afuera (dilatación por promedio de vecinos)
col = im.astype(np.float32)
# el borde de la figura tiene píxeles mezclados con el azul: se descartan 2 px antes de rellenar
known = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5))) > 127
for _ in range(40):
    acc = np.zeros_like(col); cnt = np.zeros(known.shape, np.float32)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
        k = np.roll(np.roll(known, dy, 0), dx, 1); c = np.roll(np.roll(col, dy, 0), dx, 1)
        acc += c * k[..., None]; cnt += k
    new = (~known) & (cnt > 0)
    col[new] = acc[new] / cnt[new][:, None]; known |= new
col[~known] = (90, 80, 70)
# restos del fondo azul entre los rulos (cabeza y capucha, filas < 175): pasan a color de pelo oscuro
yy = np.arange(H)[:, None] * np.ones((1, W))
blue = (col[..., 2] > col[..., 0] + 25) & (col[..., 2] > col[..., 1] + 8) & (yy < 175)
col[blue] = (38, 31, 27)
# para el juego: la campera marrón oscura con la luz del juego queda casi negra -> se levantan las
# sombras (gamma) y un poco el color, sin tocar los claros
c = np.clip(col, 0, 255) / 255.0
c = c ** 0.72
lum = (c @ np.array([0.3, 0.59, 0.11]))[..., None]
c = np.clip(lum + (c - lum) * 1.12, 0, 1)
col = c * 255
Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).save(D + r"\textura.png")
Image.fromarray((mask * 255).astype(np.uint8)).save(D + r"\mascara.png")

def runs(y, a, b, minw=3):
    row = mask[y, a:b]; r = []; s = None
    for i, v in enumerate(list(row) + [False]):
        if v and s is None: s = i
        if not v and s is not None:
            if i - s >= minw: r.append((a + s, a + i))
            s = None
    return r

VIEWS = {"front": (40, 462), "back": (486, 906), "side_r": (956, 1104), "side_l": (1179, 1331)}
def vbounds(a, b):
    ys = np.where(mask[:, a:b].any(1))[0]; return int(ys.min()), int(ys.max())
bounds = {k: vbounds(*v) for k, v in VIEWS.items()}
CX = 251.0                                    # eje del frente (centro de la cabeza y de la entrepierna)
# eje de la espalda: centro de la cabeza en la vista de atrás
hb = [r for y in range(bounds["back"][0] + 15, bounds["back"][0] + 60) for r in runs(y, *VIEWS["back"])]
CXB = float(np.mean([(a + b) / 2 for a, b in hb]))
CROTCH = 455

rows = []
for y in range(bounds["front"][0] + 2, bounds["front"][1] + 1, 6):
    fr = runs(y, *VIEWS["front"])
    if not fr: continue
    sl = runs(int(bounds["side_l"][0] + (y - bounds["front"][0]) * (bounds["side_l"][1] - bounds["side_l"][0]) / (bounds["front"][1] - bounds["front"][0])), *VIEWS["side_l"])
    side = (min(r[0] for r in sl), max(r[1] for r in sl)) if sl else None
    if y < CROTCH:
        c = min(fr, key=lambda r: abs((r[0] + r[1]) / 2 - CX))
        a, b = c
        lim = 100 if y < 240 else 94          # sin hombros/brazos: medio ancho máximo del torso
        a, b = max(a, CX - lim), min(b, CX + lim)
        rows.append(dict(y=y, part="torso", x=[a, b], side=side))
    else:
        legs = [r for r in fr if r[1] - r[0] > 15]
        if len(legs) >= 2: rows.append(dict(y=y, part="legs", l=legs[0], r=legs[-1], side=side))
        elif len(legs) == 1: rows.append(dict(y=y, part="legs", l=(legs[0][0], CX - 1), r=(CX + 1, legs[0][1]), side=side))

# ---- brazos: eje del hombro a la punta de los dedos y ancho perpendicular a lo largo
torso_x = lambda y: (158, 344) if y >= 300 else (CX - 100, CX + 100)
def arm(S, T):
    S, T = np.array(S, float), np.array(T, float); ax = (T - S) / np.linalg.norm(T - S); pp = np.array([-ax[1], ax[0]])
    out = []
    for t in np.linspace(0, 1, 15):
        c = S + (T - S) * t; ext = []
        for sgn in (1, -1):
            d = 0
            while d < 80:
                q = c + pp * sgn * (d + 1); xi, yi = int(round(q[0])), int(round(q[1]))
                if not (0 <= yi < H and 0 <= xi < W) or not mask[yi, xi]: break
                tx = torso_x(yi)
                if tx[0] + 4 < xi < tx[1] - 4: break
                d += 1
            ext.append(d)
        out.append(dict(t=float(t), c=c.tolist(), w=[ext[0], ext[1]]))
    return dict(S=S.tolist(), T=T.tolist(), samples=out)

arms = {"R": arm((178, 205), (50, 425)), "L": arm((2 * CX - 178, 205), (2 * CX - 50, 425))}
def head_axis(v):
    a, b = VIEWS[v]; y0 = bounds[v][0]
    rr = [r for y in range(y0 + 20, y0 + 70) for r in runs(y, a, b)]
    return float(np.mean([(p + q) / 2 for p, q in rr]))
json.dump(dict(size=[W, H], views=VIEWS, bounds=bounds, cx=CX, cxb=CXB, axis_l=head_axis("side_l"), axis_r=head_axis("side_r"), crotch=CROTCH, rows=rows, arms=arms),
          open(D + r"\medidas.json", "w"), indent=1)
print(bounds, CXB, len(rows))
for s in arms["R"]["samples"]: print(round(s["t"], 2), [round(v) for v in s["c"]], s["w"])
