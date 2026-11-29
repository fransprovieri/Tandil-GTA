# Hoja de revisión de la tanda: renders 3/4 + frente de cada edificio con su nombre y triángulos.
# Uso: python -I "F:\Tandil GTA\tools\tanda\hoja.py" [salida.jpg]
import json, os, sys
from PIL import Image, ImageDraw
D = r"F:\Tandil GTA\tools\tanda\renders"; M = r"F:\Tandil GTA\public\models\blender\tanda"
ids = sys.argv[2:] or sorted({f[:-6] for f in os.listdir(D) if f.endswith("_a.png")})
C = 4; S = 400
rows = (len(ids) + C - 1) // C
out = Image.new("RGB", (C * S * 2, rows * (S + 30)), (28, 28, 30)); d = ImageDraw.Draw(out)
for i, bid in enumerate(ids):
    x, y = (i % C) * S * 2, (i // C) * (S + 30)
    for k, t in enumerate("ab"):
        im = Image.open(os.path.join(D, f"{bid}_{t}.png")).convert("RGB").resize((S, S)); out.paste(im, (x + k * S, y + 30))
    g = json.load(open(os.path.join(M, bid, "geo.json")))
    d.text((x + 8, y + 8), f"{bid}   {g.get('width', '')} m  {g.get('floors')} pisos" + ("  ESQUINA" if g.get("corner") else ""), fill=(255, 220, 60))
out.save(sys.argv[1] if len(sys.argv) > 1 else r"F:\Tandil GTA\tools\tanda\hoja_tanda1.jpg", quality=88)
