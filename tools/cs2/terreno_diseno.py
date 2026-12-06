# Terreno de Cities: Skylines II para el MAPA DISEÑADO (no a escala): el de public/data/red/red.json, armado en el
# constructor con piezas que se movieron de su lugar real.
#  - Cada pieza (centro, parque y dique, calvario, cerrito, origen, estación, hospital) se lleva SU relieve real,
#    a donde quedó en el diseño (cerro del Calvario, loma del Cerrito, lago del dique...).
#  - Las manzanas de relleno entre piezas: superficie lisa que une las piezas entre sí (sin lomas inventadas).
#  - Afuera del diseño: el relieve real alrededor (sierras), como antes.
#  - El lago (y el agua de las piezas) queda cavado unos metros, para ponerle agua en el juego.
# Coordenadas del juego: x = celda x · 116,8 m (este), z = celda y · 116,8 m (norte); celda (0,0) al centro del mapa.
# Sale Tandil_diseno_heightmap.png / _worldmap.png (en Heightmaps del juego y en data/cs2) y una vista previa.
# Uso: python -I "F:\Tandil GTA\tools\cs2\terreno_diseno.py" [vertical] [base]
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw
import scipy.sparse as sp
import scipy.sparse.linalg as spl

ROOT = r"F:\Tandil GTA"
VERT = float(sys.argv[1]) if len(sys.argv) > 1 else 0.8
BASE = float(sys.argv[2]) if len(sys.argv) > 2 else 500.0
ALTO = 4096.0
SUAVE = 30.0          # m de suavizado final
CAVA = 5.0            # m que se cava el agua por debajo de su nivel
GA = 0.443; CA, SA = math.cos(GA), math.sin(GA)
TER = os.path.join(ROOT, "public", "data", "terreno")
red = json.load(open(os.path.join(ROOT, "public", "data", "red", "red.json"), encoding="utf-8"))
dis = json.load(open(os.path.join(ROOT, "data", "mapa", "constructor.json"), encoding="utf-8"))
pz = json.load(open(os.path.join(ROOT, "public", "data", "constructor", "piezas.json"), encoding="utf-8"))
mapeo = json.load(open(os.path.join(ROOT, "data", "mapa", "mapeo_piezas.json"), encoding="utf-8"))
PASO = red["paso"]

def cargar(nombre):
    m = json.load(open(os.path.join(TER, nombre + ".json")))
    H = np.fromfile(os.path.join(TER, nombre + ".bin"), np.uint16).reshape(m["ny"], m["nx"]).astype(np.float32) / 10 + m["min"]
    return m, H
mA, HA = cargar("altura"); mS, HS = cargar("sierras"); HMIN = float(HS.min())
def muestrear(m, H, X, Y):
    fi, fj = (X - m["x0"]) / m["cell"], (Y - m["y0"]) / m["cell"]
    ok = (fi >= 0) & (fi < m["nx"] - 1) & (fj >= 0) & (fj < m["ny"] - 1)
    i, j = np.clip(fi.astype(int), 0, m["nx"] - 2), np.clip(fj.astype(int), 0, m["ny"] - 2)
    a, b = np.clip(fi - i, 0, 1), np.clip(fj - j, 0, 1)
    h = H[j, i] * (1 - a) * (1 - b) + H[j, i + 1] * a * (1 - b) + H[j + 1, i] * (1 - a) * b + H[j + 1, i + 1] * a * b
    return h, ok, np.minimum.reduce([fi, m["nx"] - 1 - fi, fj, m["ny"] - 1 - fj]) * m["cell"]
def real_h(U, V):
    """altura real (m sobre el mar) en metros reales u, v (ejes de la cuadrícula)"""
    X, Y = U * CA - V * SA, U * SA + V * CA
    hs, oks, _ = muestrear(mS, HS, X, Y); ha, oka, ba = muestrear(mA, HA, X, Y)
    w = np.clip(ba / 400.0, 0, 1) * oka
    return np.where(oks, hs * (1 - w) + ha * w, HMIN)
def from_cell(arr, z, c):
    arr = np.asarray(arr); k = np.clip(np.floor(c + z).astype(int), 0, len(arr) - 2)
    return arr[k] + (c + z - k) * (arr[k + 1] - arr[k])
G = mapeo["global"]
def lejos(cx, cy):   # relieve real alrededor, con la cuadrícula general (celdas -> m reales)
    return real_h(from_cell(G["u"], G["zu"], cx), from_cell(G["v"], G["zv"], cy))

# ---------------------------------------------------------------- 1) diseño en una grilla fina (1/8 de celda)
S = 8
xs = [p[0] for p in red["esquinas"]]; ys = [p[1] for p in red["esquinas"]]
cx0, cx1 = math.floor(min(xs)) - 4, math.ceil(max(xs)) + 4
cy0, cy1 = math.floor(min(ys)) - 4, math.ceil(max(ys)) + 4
nx, ny = (cx1 - cx0) * S + 1, (cy1 - cy0) * S + 1
CX, CY = np.meshgrid(cx0 + np.arange(nx) / S, cy0 + np.arange(ny) / S)   # fila 0 = sur
far = lejos(CX, CY)
def mascara(poly):
    im = Image.new("L", (nx, ny), 0)
    ImageDraw.Draw(im).polygon([((a - cx0) * S, (b - cy0) * S) for a, b in poly], fill=1)
    return np.asarray(im).astype(bool)
fijo = np.zeros((ny, nx), bool); val = np.zeros((ny, nx), np.float64)
defs = {d["id"]: d for d in pz["piezas"]}
for k in dis.get("order", []):   # en el orden del constructor: la de arriba pisa a la de abajo
    if k not in dis["pieces"] or k not in defs: continue
    ox, oy = dis["pieces"][k]["x"], dis["pieces"][k]["y"]
    m = mapeo[k]; c0, r0 = m["celda"]
    M = mascara([(a + ox, b + oy) for a, b in defs[k]["contorno"]])
    h = real_h(from_cell(m["u"], m["zu"], CX - ox + c0), from_cell(m["v"], m["zv"], CY - oy + r0))
    val[M] = h[M]; fijo |= M
    print(k, "en", (ox, oy), "alturas", round(float(h[M].min())), "a", round(float(h[M].max())), "m")
# borde del recuadro: el relieve de alrededor
borde = np.zeros_like(fijo); borde[0, :] = borde[-1, :] = borde[:, 0] = borde[:, -1] = True
borde &= ~fijo; val[borde] = far[borde]; fijo |= borde
# relleno: superficie lisa (ecuación de Laplace) entre lo fijo
libre = ~fijo; idx = -np.ones((ny, nx), int); idx[libre] = np.arange(libre.sum())
rows, cols, data = [], [], []; b = np.zeros(libre.sum())
J, I = np.nonzero(libre)
for n, (j, i) in enumerate(zip(J, I)):
    rows.append(n); cols.append(n); data.append(4.0)
    for dj, di in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        jj, ii = j + dj, i + di
        if libre[jj, ii]: rows.append(n); cols.append(idx[jj, ii]); data.append(-1.0)
        else: b[n] += val[jj, ii]
A = sp.csr_matrix((data, (rows, cols)), shape=(len(b), len(b)))
val[libre] = spl.spsolve(A, b)
print("relleno liso en", int(libre.sum()), "puntos")

# ---------------------------------------------------------------- 2) imágenes de CS2
def altura_juego(gx, gz):
    cx, cy = gx / PASO, gz / PASO
    fi, fj = (cx - cx0) * S, (cy - cy0) * S
    dentro = (fi >= 0) & (fi <= nx - 1) & (fj >= 0) & (fj <= ny - 1)
    i, j = np.clip(fi.astype(int), 0, nx - 2), np.clip(fj.astype(int), 0, ny - 2)
    a, bb = np.clip(fi - i, 0, 1), np.clip(fj - j, 0, 1)
    d = val[j, i] * (1 - a) * (1 - bb) + val[j, i + 1] * a * (1 - bb) + val[j + 1, i] * (1 - a) * bb + val[j + 1, i + 1] * a * bb
    h = np.where(dentro, d, lejos(cx, cy))
    return BASE + (h - HMIN) * VERT
def suavizar(out, r):
    for _ in range(3):
        for ax in (0, 1):
            c_ = np.cumsum(np.pad(out, [(r, r) if a == ax else (0, 0) for a in (0, 1)], mode="edge"), axis=ax, dtype=np.float64)
            c_ = np.concatenate([np.zeros_like(np.take(c_, [0], axis=ax)), c_], axis=ax)
            out = ((np.take(c_, range(2 * r + 1, c_.shape[ax]), axis=ax) - np.take(c_, range(0, c_.shape[ax] - 2 * r - 1), axis=ax)) / (2 * r + 1)).astype(np.float32)
    return out
def imagen(lado, n, agua):
    px = lado / n
    c = (np.arange(n) + 0.5) / n * lado - lado / 2
    GX, GZ = np.meshgrid(c, c[::-1])                      # fila 0 = norte
    out = np.zeros((n, n), np.float32)
    for r0 in range(0, n, 512): out[r0:r0 + 512] = altura_juego(GX[r0:r0 + 512], GZ[r0:r0 + 512])
    out = suavizar(out, max(1, int(round(SUAVE / px))))
    if agua:   # cavar el agua del diseño (lago del dique y arroyos de las piezas)
        P = lambda q: (q[0] * PASO / px + n / 2, n / 2 - q[1] * PASO / px)
        for poly in red["deco"]["agua"]:
            im = Image.new("L", (n, n), 0); ImageDraw.Draw(im).polygon([P(q) for q in poly], fill=255)
            M = np.asarray(im) > 0
            if M.sum() < 20: continue
            nivel = float(np.percentile(out[M], 20))
            # borde suave: el fondo baja de a poco desde la orilla
            w = suavizar(M.astype(np.float32), max(1, int(round(8 / px))))
            out = np.where(w > 0, np.minimum(out, nivel - CAVA * np.clip(w * 2, 0, 1)), out).astype(np.float32)
            print("  agua: nivel", round((nivel - BASE) / VERT + HMIN), "m, cavado", CAVA, "m en", int(M.sum()), "px")
    return out
dst_game = os.path.join(os.environ["USERPROFILE"], "AppData", "LocalLow", "Colossal Order", "Cities Skylines II", "Heightmaps")
dst_proj = os.path.join(ROOT, "data", "cs2")
# (importado desde tools/mapa/ciudad_terreno.py sólo se usan altura_juego y compañía: no se escriben las imágenes)
for lado, nombre, agua in ([] if __name__ != "__main__" else ((14336.0, "Tandil_diseno_heightmap", True), (57344.0, "Tandil_diseno_worldmap", False))):
    h = imagen(lado, 4096, agua)
    q = np.clip(np.round(h / ALTO * 65535), 0, 65535).astype(np.uint16)
    for d in (dst_game, dst_proj): Image.fromarray(q).save(os.path.join(d, nombre + ".png"))
    print(nombre, "alturas", round(float(h.min())), "a", round(float(h.max())), "m")
    if agua:   # vista previa del centro (6 km) con las calles del diseño encima
        n0 = int(4096 * (0.5 - 3000 / lado)); n1 = 4096 - n0
        g = h[n0:n1, n0:n1]; px = lado / 4096
        dx, dz = np.gradient(g, px)
        sh = np.clip(0.8 + (-dx + dz) * 1.5, 0.3, 1.25); t = np.clip((g - g.min()) / (g.max() - g.min() + 1e-6), 0, 1)
        col = np.stack([0.45 + 0.45 * t, 0.58 + 0.22 * t, 0.36 + 0.30 * t], -1) * sh[..., None]
        img = Image.fromarray((np.clip(col, 0, 1) * 255).astype(np.uint8)); d = ImageDraw.Draw(img)
        P = lambda q: (q[0] * PASO / px + 2048 - n0, 2048 - q[1] * PASO / px - n0)
        E = red["esquinas"]
        for a, b_, w, tipo in red["tramos"]: d.line([P(E[a]), P(E[b_])], fill=(255, 255, 255) if tipo != "avenida" else (255, 220, 120), width=2)
        for poly in red["deco"]["agua"]: d.polygon([P(q) for q in poly], outline=(60, 120, 200))
        img.save(os.path.join(dst_proj, nombre + "_vista.jpg"), quality=88)
if __name__ == "__main__": print("guardado en", dst_game)
