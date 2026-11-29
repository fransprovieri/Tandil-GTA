# Hojas de la vuelta a la plaza: por cada lado, las vistas enderezadas en fila (cada una con su
# código) y debajo las postales. Uso: python -I tools/sv-vuelta-hoja.py  -> streetview/vuelta/<lado>.jpg
import os, re
from PIL import Image, ImageDraw
D = r"F:\Tandil GTA\streetview\captura"; O = r"F:\Tandil GTA\streetview\vuelta"
H = 360
for lado, nombre in (("R", "Rodriguez"), ("P", "Pinto"), ("C", "Chacabuco"), ("B", "Belgrano")):
    codes = sorted(c for c in os.listdir(D) if re.fullmatch(lado + r"\d\d", c) and os.path.exists(os.path.join(D, c, "vista1.jpg")))
    if not codes: continue
    tops, bots = [], []
    for c in codes:
        v = Image.open(os.path.join(D, c, "guia.jpg")).convert("RGB"); v = v.resize((int(v.width * H / v.height), H)); tops.append((c, v))
        p = os.path.join(D, c, "postal.jpg")
        if os.path.exists(p): q = Image.open(p).convert("RGB").resize((H, H)); bots.append((c, q))
    per = 6
    rows = [codes[i:i + per] for i in range(0, len(codes), per)]
    tw = {c: v for c, v in tops}; pw = dict(bots)
    W = max(sum(tw[c].width + 8 for c in r) for r in rows)
    out = Image.new("RGB", (W, len(rows) * (2 * H + 50)), (24, 24, 26)); d = ImageDraw.Draw(out)
    y = 0
    for r in rows:
        x = 0
        for c in r:
            out.paste(tw[c], (x, y + 20)); d.text((x + 4, y + 4), f"{c}  ({nombre})", fill=(255, 220, 60))
            if c in pw: out.paste(pw[c], (x, y + H + 28))
            x += tw[c].width + 8
        y += 2 * H + 50
    out.save(os.path.join(O, nombre + ".jpg"), quality=85)
    print(nombre, len(codes), out.size)
