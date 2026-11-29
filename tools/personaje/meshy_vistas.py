# Recorta la hoja de referencia en vistas sueltas para Meshy (multi-image-to-3d): frente y espalda,
# fondo blanco liso, figura centrada en un cuadrado. Los perfiles de la hoja tienen los pies al revés,
# por eso no se usan.  Uso: python -I tools/personaje/meshy_vistas.py
import numpy as np
from PIL import Image, ImageFilter

D = r"F:\Tandil GTA\public\models\personaje"
O = r"F:\Tandil GTA\tools\personaje"
im = Image.open(D + r"\referencia.jpg").convert("RGB")
a = np.asarray(im).astype(np.int32)
mask = np.abs(a - a[5, 5]).sum(2) > 70
m = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MaxFilter(3))
m = m.filter(ImageFilter.GaussianBlur(1.2))
white = Image.new("RGB", im.size, (255, 255, 255))
clean = Image.composite(im, white, m)

VIEWS = {"frente": (40, 462), "espalda": (486, 906)}
for name, (x0, x1) in VIEWS.items():
    sub = np.asarray(m)[:, x0:x1] > 60
    ys, xs = np.where(sub)
    box = (x0 + xs.min(), ys.min(), x0 + xs.max() + 1, ys.max() + 1)
    fig = clean.crop(box)
    w, h = fig.size; S = int(max(w, h) * 1.12)
    out = Image.new("RGB", (S, S), (255, 255, 255)); out.paste(fig, ((S - w) // 2, (S - h) // 2))
    out = out.resize((1024, 1024), Image.LANCZOS)
    out.save(O + r"\meshy_%s.png" % name)
    print(name, box)
