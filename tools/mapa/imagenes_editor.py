# Imágenes para el editor del mapa (editor.html): cada pieza en jpg (1 m por píxel, ejes de la cuadrícula: u a la
# derecha, v arriba) y el relieve de toda la zona en el mismo marco (sierras.jpg, SIERRA_RES m por píxel, centrado
# en la Plaza Independencia). Usa lo que ya sacaron piezas.py y fetch_sierras.py (no baja nada).
# Uso: python -I "F:\Tandil GTA\tools\mapa\imagenes_editor.py"
import json, math, os
import numpy as np
from PIL import Image

ROOT = r"F:\Tandil GTA"
OUT = os.path.join(ROOT, "public", "data", "piezas", "img"); os.makedirs(OUT, exist_ok=True)
GA = 0.443; CA, SA = math.cos(GA), math.sin(GA)

pz = json.load(open(os.path.join(ROOT, "public", "data", "piezas.json"), encoding="utf-8"))["piezas"]
for p in pz:
    Image.open(os.path.join(ROOT, "data", "piezas", p["id"] + ".png")).convert("RGB").save(os.path.join(OUT, p["id"] + ".jpg"), quality=82)

# relieve de la zona en el marco de la cuadrícula
m = json.load(open(os.path.join(ROOT, "public", "data", "terreno", "sierras.json")))
H = np.fromfile(os.path.join(ROOT, "public", "data", "terreno", "sierras.bin"), np.uint16).reshape(m["ny"], m["nx"]).astype(np.float32) / 10 + m["min"]
SIERRA_RES, HALF = 25.0, 17000.0
n = int(2 * HALF / SIERRA_RES)
U, V = np.meshgrid(-HALF + (np.arange(n) + 0.5) * SIERRA_RES, HALF - (np.arange(n) + 0.5) * SIERRA_RES)
X, Y = U * CA - V * SA, U * SA + V * CA
fi, fj = (X - m["x0"]) / m["cell"], (Y - m["y0"]) / m["cell"]
ok = (fi >= 0) & (fi < m["nx"] - 1) & (fj >= 0) & (fj < m["ny"] - 1)
i, j = np.clip(fi.astype(int), 0, m["nx"] - 2), np.clip(fj.astype(int), 0, m["ny"] - 2)
a, b = np.clip(fi - i, 0, 1), np.clip(fj - j, 0, 1)
h = H[j, i] * (1 - a) * (1 - b) + H[j, i + 1] * a * (1 - b) + H[j + 1, i] * (1 - a) * b + H[j + 1, i + 1] * a * b
dx, dy = np.gradient(h, SIERRA_RES, axis=1), np.gradient(-h, SIERRA_RES, axis=0)
sh = np.clip(0.75 + (-dx * 0.7 + dy * 0.7) * 1.3, 0.3, 1.25)
t = np.clip((h - 150) / 300, 0, 1)
col = np.stack([0.45 + 0.45 * t, 0.58 + 0.22 * t, 0.36 + 0.30 * t], -1) * sh[..., None]
cont = (np.floor(h / 25) != np.floor(np.roll(h, 1, 0) / 25)) | (np.floor(h / 25) != np.floor(np.roll(h, 1, 1) / 25))
col[cont] *= 0.85
col[~ok] = 0.85
Image.fromarray((np.clip(col, 0, 1) * 255).astype(np.uint8)).save(os.path.join(OUT, "sierras.jpg"), quality=82)
json.dump(dict(res=SIERRA_RES, half=HALF), open(os.path.join(OUT, "sierras.json"), "w"))
print("listo", n, "px de relieve;", len(pz), "piezas")
