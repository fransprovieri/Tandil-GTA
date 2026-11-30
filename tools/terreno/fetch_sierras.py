# Relieve de toda la zona de Tandil (sierras incluidas) en bajo detalle, para el fondo del mapa y para ver cómo
# quedan las piezas en relación a las sierras. AWS Terrain Tiles (Terrarium) zoom 12 (~30 m por píxel), gratis.
# Sale public/data/terreno/sierras.bin (uint16, decímetros sobre el mínimo, fila 0 = sur) + sierras.json, y
# data/terreno/sierras.jpg (vista con sombreado, la ciudad y las piezas marcadas).
# Uso: python -I "F:\Tandil GTA\tools\terreno\fetch_sierras.py"
import json, math, os, urllib.request
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = r"F:\Tandil GTA"
DATA = os.path.join(ROOT, "data", "terreno"); TILES = os.path.join(DATA, "tiles12")
OUT = os.path.join(ROOT, "public", "data", "terreno")
os.makedirs(TILES, exist_ok=True)
BBOX = (-37.53, -59.40, -37.14, -58.91)   # sur, oeste, norte, este: ~43 x 43 km con la ciudad en el medio
Z, CELL = 12, 30.0
UA = {"User-Agent": "tandil-gta-terreno/0.1"}

mapj = json.load(open(os.path.join(ROOT, "public", "data", "map.json"), encoding="utf-8"))
LAT0, LON0 = mapj["origin"]["lat"], mapj["origin"]["lon"]
R = 6378137.0
def to_xy(lat, lon): return ((lon - LON0) * math.pi / 180 * R * math.cos(LAT0 * math.pi / 180), (lat - LAT0) * math.pi / 180 * R)
def tile_xy(lat, lon, z):
    n = 2 ** z; r = math.radians(lat)
    return ((lon + 180) / 360 * n, (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n)

s, w, n_, e = BBOX
tx0, ty0 = tile_xy(n_, w, Z); tx1, ty1 = tile_xy(s, e, Z)
X0, X1, Y0, Y1 = int(tx0), int(tx1), int(ty0), int(ty1)
mos = np.zeros(((Y1 - Y0 + 1) * 256, (X1 - X0 + 1) * 256), np.float32); total = 0
for ty in range(Y0, Y1 + 1):
    for tx in range(X0, X1 + 1):
        f = os.path.join(TILES, "%d_%d_%d.png" % (Z, tx, ty))
        if not os.path.exists(f):
            b = urllib.request.urlopen(urllib.request.Request("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png" % (Z, tx, ty), headers=UA), timeout=60).read()
            open(f, "wb").write(b); total += len(b)
        a = np.asarray(Image.open(f).convert("RGB")).astype(np.float32)
        mos[(ty - Y0) * 256:(ty - Y0 + 1) * 256, (tx - X0) * 256:(tx - X0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
print("teselas", (X1 - X0 + 1) * (Y1 - Y0 + 1), "bajado", round(total / 1024), "KB")
bad = (mos < 50) | (mos > 700)
for _ in range(200):
    if not bad.any(): break
    acc = np.zeros_like(mos); cnt = np.zeros_like(mos)
    for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
        ok = ~np.roll(bad, sh, ax); acc += np.roll(mos, sh, ax) * ok; cnt += ok
    fill = bad & (cnt > 0); mos[fill] = acc[fill] / cnt[fill]; bad &= ~fill

xa, ya = to_xy(s, w); xb, yb = to_xy(n_, e)
nx, ny = int((xb - xa) / CELL) + 1, int((yb - ya) / CELL) + 1
GX, GY = np.meshgrid(xa + np.arange(nx) * CELL, ya + np.arange(ny) * CELL)
lat = LAT0 + GY / R * 180 / math.pi; lon = LON0 + GX / (R * math.cos(LAT0 * math.pi / 180)) * 180 / math.pi
nT = 2 ** Z; latr = np.radians(lat)
px = ((lon + 180) / 360 * nT - X0) * 256; py = ((1 - np.log(np.tan(latr) + 1 / np.cos(latr)) / math.pi) / 2 * nT - Y0) * 256
x0i = np.clip(np.floor(px).astype(int), 0, mos.shape[1] - 2); y0i = np.clip(np.floor(py).astype(int), 0, mos.shape[0] - 2)
fx, fy = px - x0i, py - y0i
H = mos[y0i, x0i] * (1 - fx) * (1 - fy) + mos[y0i, x0i + 1] * fx * (1 - fy) + mos[y0i + 1, x0i] * (1 - fx) * fy + mos[y0i + 1, x0i + 1] * fx * fy
hmin, hmax = float(H.min()), float(H.max())
np.round((H - hmin) * 10).astype(np.uint16).tofile(os.path.join(OUT, "sierras.bin"))
json.dump(dict(cell=CELL, nx=nx, ny=ny, x0=xa, y0=ya, min=hmin, max=hmax, unidad="decímetros sobre min, uint16, fila 0 = sur",
               fuente="AWS Terrain Tiles (Terrarium) z%d" % Z, bbox=BBOX), open(os.path.join(OUT, "sierras.json"), "w"), indent=1)
print("grilla", nx, "x", ny, "cada", CELL, "m · altura", round(hmin), "a", round(hmax), "m")

# vista: sombreado + color por altura + curvas cada 25 m; ciudad, piezas y cerros marcados (norte arriba)
dzdx = np.gradient(H, CELL, axis=1); dzdy = np.gradient(H, CELL, axis=0)
shade = np.clip(0.72 + (-dzdx * 0.8 + dzdy * 0.8) * 1.2, 0.3, 1.2)
t = np.clip((H - 150) / 300, 0, 1)
col = np.stack([0.45 + 0.45 * t, 0.58 + 0.22 * t, 0.36 + 0.30 * t], -1) * shade[..., None]
cont = (np.floor(H / 25) != np.floor(np.roll(H, 1, 0) / 25)) | (np.floor(H / 25) != np.floor(np.roll(H, 1, 1) / 25))
col[cont] *= 0.8
img = Image.fromarray((np.clip(col, 0, 1)[::-1] * 255).astype(np.uint8)); d = ImageDraw.Draw(img, "RGBA")
P = lambda x, y: ((x - xa) / CELL, ny - 1 - (y - ya) / CELL)
try: F = ImageFont.truetype("arialbd.ttf", 17)
except OSError: F = ImageFont.load_default()
# recuadro del terreno detallado actual
mt = json.load(open(os.path.join(OUT, "altura.json")))
d.rectangle([P(mt["x0"], mt["y0"] + mt["ny"] * mt["cell"]), P(mt["x0"] + mt["nx"] * mt["cell"], mt["y0"])], outline=(255, 255, 255, 160), width=2)
GA = 0.443; CA, SA = math.cos(GA), math.sin(GA)
pz = json.load(open(os.path.join(ROOT, "public", "data", "piezas.json"), encoding="utf-8"))["piezas"]
for k, p in enumerate(pz):
    u0, u1, v0, v1 = p["r"]
    q = [P(u * CA - v * SA, u * SA + v * CA) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))]
    c = (230, 70, 40, 255) if p["zona"] == "afuera" else (40, 40, 200, 255)
    d.polygon(q, outline=c, width=3)
    cx, cy = sum(a for a, b in q) / 4, sum(b for a, b in q) / 4
    d.text((cx + 12, cy - 9), str(k + 1), fill=c, font=F, stroke_width=2, stroke_fill=(255, 255, 255))
# cerros con nombre (de OSM, si están en el recuadro)
osm = json.load(open(os.path.join(DATA, "osm-raw.json"), encoding="utf-8"))["elements"]
for el in osm:
    tg = el.get("tags", {})
    if tg.get("natural") == "peak" and tg.get("name") and "lat" in el:
        X, Y = P(*to_xy(el["lat"], el["lon"])); d.ellipse([X - 3, Y - 3, X + 3, Y + 3], fill=(60, 30, 10))
        d.text((X + 5, Y - 8), tg["name"], fill=(40, 20, 5), font=F)
# escala 5 km
d.rectangle([20, img.height - 30, 20 + 5000 / CELL, img.height - 24], fill=(20, 20, 20))
d.text((20, img.height - 52), "5 km", fill=(20, 20, 20), font=F)
img.save(os.path.join(DATA, "sierras.jpg"), quality=88)
print("vista", img.size)
