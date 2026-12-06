# Mapa de alturas de Tandil para el editor de Cities: Skylines II.
# - Zona jugable de CS2: 14.336 m de lado, imagen 4096x4096 de 16 bits (heightmap).
# - Mundo alrededor: 57.344 m de lado, otra imagen 4096x4096 (worldmap), con la zona jugable en el centro.
# - Escala horizontal ESCALA (0,8 = la del juego): lo que se construya en CS2 pasa tal cual al mapa del juego.
# - Escala vertical VERT (relieve más bajo o más alto) y altura base BASE (para poder cavar lagos).
# - Orientado con la cuadrícula del centro alineada a los ejes de CS2 (calles derechas = norte-sur / este-oeste),
#   Plaza Independencia en el centro del mapa.
# - Detalle: relieve de 4 m (altura.bin) donde lo hay; afuera el de 30 m (sierras.bin), con transición suave.
# Uso: python -I "F:\Tandil GTA\tools\cs2\heightmap.py" [escala] [vertical]
import json, math, os, sys
import numpy as np
from PIL import Image

ROOT = r"F:\Tandil GTA"
ESCALA = float(sys.argv[1]) if len(sys.argv) > 1 else 0.8
VERT = float(sys.argv[2]) if len(sys.argv) > 2 else 0.8
BASE = float(sys.argv[3]) if len(sys.argv) > 3 else 500.0                       # m: la parte más baja queda a esta altura (CS2 usa 0..ALTO m)
ALTO = 4096.0                     # escala de altura del editor de CS2 (por defecto)
SUAVE = 40.0                      # m de suavizado (radio de cada pasada)
GA = 0.443; CA, SA = math.cos(GA), math.sin(GA)
TER = os.path.join(ROOT, "public", "data", "terreno")

def cargar(nombre):
    m = json.load(open(os.path.join(TER, nombre + ".json")))
    H = np.fromfile(os.path.join(TER, nombre + ".bin"), np.uint16).reshape(m["ny"], m["nx"]).astype(np.float32) / 10 + m["min"]
    return m, H
mA, HA = cargar("altura")    # 4 m, ciudad y parque
mS, HS = cargar("sierras")   # 30 m, toda la zona
HMIN = float(HS.min())

def muestrear(m, H, X, Y):
    fi, fj = (X - m["x0"]) / m["cell"], (Y - m["y0"]) / m["cell"]
    ok = (fi >= 0) & (fi < m["nx"] - 1) & (fj >= 0) & (fj < m["ny"] - 1)
    i, j = np.clip(fi.astype(int), 0, m["nx"] - 2), np.clip(fj.astype(int), 0, m["ny"] - 2)
    a, b = np.clip(fi - i, 0, 1), np.clip(fj - j, 0, 1)
    h = H[j, i] * (1 - a) * (1 - b) + H[j, i + 1] * a * (1 - b) + H[j + 1, i] * (1 - a) * b + H[j + 1, i + 1] * a * b
    # distancia (en celdas) al borde del dato, para mezclar
    borde = np.minimum.reduce([fi, m["nx"] - 1 - fi, fj, m["ny"] - 1 - fj])
    return h, ok, borde * m["cell"]

def altura_juego(gx, gz):
    """gx, gz: metros del juego (x este, z norte en CS2, alineados a la cuadrícula). Devuelve metros de CS2."""
    U, V = gx / ESCALA, gz / ESCALA                       # metros reales en ejes de la cuadrícula
    X, Y = U * CA - V * SA, U * SA + V * CA               # metros reales este/norte
    hs, oks, bs = muestrear(mS, HS, X, Y)
    ha, oka, ba = muestrear(mA, HA, X, Y)
    w = np.clip(ba / 400.0, 0, 1) * oka                   # 400 m de transición del detalle al relieve general
    h = hs * (1 - w) + ha * w
    # afuera del dato de sierras (lejos, en el mundo de alrededor): llanura a la altura mínima
    h = np.where(oks, h, HMIN)
    return BASE + (h - HMIN) * VERT

def imagen(lado, n, nombre):
    c = (np.arange(n) + 0.5) / n * lado - lado / 2
    GX, GZ = np.meshgrid(c, c[::-1])                      # fila 0 = norte (arriba de la imagen)
    out = np.zeros((n, n), np.float32)
    for r0 in range(0, n, 512):                           # por partes, para no llenar la memoria
        out[r0:r0 + 512] = altura_juego(GX[r0:r0 + 512], GZ[r0:r0 + 512])
    # suavizado (3 pasadas de promedio móvil ~ desenfoque gaussiano): saca el ruido del dato satelital
    r = max(1, int(round(SUAVE / (lado / n))))
    for _ in range(3):
        for ax in (0, 1):
            c_ = np.cumsum(np.pad(out, [(r, r) if a == ax else (0, 0) for a in (0, 1)], mode="edge"), axis=ax, dtype=np.float64)
            c_ = np.concatenate([np.zeros_like(np.take(c_, [0], axis=ax)), c_], axis=ax)
            out = ((np.take(c_, range(2 * r + 1, c_.shape[ax]), axis=ax) - np.take(c_, range(0, c_.shape[ax] - 2 * r - 1), axis=ax)) / (2 * r + 1)).astype(np.float32)
    q = np.clip(np.round(out / ALTO * 65535), 0, 65535).astype(np.uint16)
    return out, q

dst_game = os.path.join(os.environ["USERPROFILE"], "AppData", "LocalLow", "Colossal Order", "Cities Skylines II", "Heightmaps")
dst_proj = os.path.join(ROOT, "data", "cs2"); os.makedirs(dst_game, exist_ok=True); os.makedirs(dst_proj, exist_ok=True)
tag = f"{int(ESCALA * 100)}"
for lado, nombre in ((14336.0, f"Tandil_{tag}_heightmap"), (57344.0, f"Tandil_{tag}_worldmap")):
    h, q = imagen(lado, 4096, nombre)
    for d in (dst_game, dst_proj):
        Image.fromarray(q).save(os.path.join(d, nombre + ".png"))
    print(nombre, "alturas", round(float(h.min())), "a", round(float(h.max())), "m")
    if "heightmap" in nombre:   # vista previa con sombreado
        g = h[::4, ::4]; dx, dz = np.gradient(g, 14336 / 1024)
        sh = np.clip(0.75 + (-dx + dz) * 1.2, 0.3, 1.2); t = np.clip((g - g.min()) / (g.max() - g.min() + 1e-6), 0, 1)
        col = np.stack([0.45 + 0.45 * t, 0.58 + 0.22 * t, 0.36 + 0.30 * t], -1) * sh[..., None]
        Image.fromarray((np.clip(col, 0, 1) * 255).astype(np.uint8)).save(os.path.join(dst_proj, nombre + "_vista.jpg"), quality=88)
print("guardado en", dst_game)
