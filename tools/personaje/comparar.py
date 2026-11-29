# Lado a lado y superposición del render del modelo (cmp_*.png) con la hoja de referencia, a la misma altura.
# Uso: python -I tools/personaje/comparar.py  -> tools/personaje/comparacion.jpg
import numpy as np
from PIL import Image, ImageDraw
D = r"F:\Tandil GTA\tools\personaje"; R = r"F:\Tandil GTA\public\models\personaje\referencia.jpg"
ref = Image.open(R).convert("RGB")
views = {"frente": (40, 462), "perfil": (956, 1104)}   # perfil derecho de la hoja (mira a la derecha)
out_rows = []
for name, (a, b) in views.items():
    r = np.asarray(ref).astype(int); m = np.abs(r - r[5, 5]).sum(2) > 70
    ys = np.where(m[:, a:b].any(1))[0]; y0, y1 = ys.min(), ys.max()
    crop = ref.crop((a - 10, y0 - 5, b + 10, y1 + 5)); H = 700
    crop = crop.resize((int(crop.width * H / crop.height), H))
    rm = Image.open(f"{D}\\cmp_{name}.png").convert("RGBA"); al = np.asarray(rm)[..., 3] > 10
    yy, xx = np.where(al); mc = rm.crop((xx.min() - 10, yy.min() - 5, xx.max() + 10, yy.max() + 5))
    mc = mc.resize((int(mc.width * H / mc.height), H))
    bg = Image.new("RGB", mc.size, (60, 128, 186)); bg.paste(mc, (0, 0), mc)
    # superposición: contorno de la hoja (rojo) sobre el modelo
    ov = bg.copy().convert("RGB"); rmask = np.asarray(crop.convert("RGB")).astype(int)
    rmk = np.abs(rmask - rmask[3, 3]).sum(2) > 70
    W = max(ov.width, crop.width); canvas = Image.new("RGB", (W, H), (60, 128, 186)); canvas.paste(ov, ((W - ov.width) // 2, 0))
    c = np.asarray(canvas).copy(); off = (W - crop.width) // 2
    edge = rmk ^ np.roll(rmk, 1, 0) | rmk ^ np.roll(rmk, 1, 1)
    ey, ex = np.where(edge); ex = ex + off; ok = (ex >= 0) & (ex < W)
    c[ey[ok], ex[ok]] = (255, 40, 40)
    row = [crop, bg, Image.fromarray(c)]
    Wr = sum(i.width + 10 for i in row); o = Image.new("RGB", (Wr, H + 24), (25, 25, 25)); d = ImageDraw.Draw(o); x = 0
    for lab, im in zip(("hoja", "modelo", "modelo + contorno de la hoja"), row):
        o.paste(im, (x, 24)); d.text((x + 4, 5), f"{name}: {lab}", fill=(255, 255, 0)); x += im.width + 10
    out_rows.append(o)
W = max(o.width for o in out_rows); fin = Image.new("RGB", (W, sum(o.height for o in out_rows)), (25, 25, 25)); y = 0
for o in out_rows: fin.paste(o, (0, y)); y += o.height
fin.save(f"{D}\\comparacion.jpg", quality=88); print(fin.size)
