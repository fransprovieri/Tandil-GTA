# Datos del terreno para el Parque Independencia y el Lago del Fuerte (fase 1 del plan del parque).
# 1) Altura: teselas "Terrarium" de AWS Terrain Tiles (gratis, sin clave; SRTM/Copernicus remuestreados),
#    zoom 15 (~3,8 m por píxel en Tandil) -> grilla en metros locales (mismo origen que el mapa: centro de la
#    Plaza Independencia, x = este, y = norte) cada CELL m -> public/data/terreno/altura.bin + altura.json
# 2) OpenStreetMap del recuadro (caminos, agua, bosques, parque, dique, edificios) -> data/terreno/osm-raw.json
# 3) Vista previa con sombreado del relieve -> data/terreno/relieve.jpg
# Las teselas se guardan en data/terreno/tiles/ (no se vuelven a bajar).
# Uso: python -I "F:\Tandil GTA\tools\terreno\fetch_terreno.py" [--sin-osm]
import json, math, os, sys, urllib.request, io
import numpy as np
from PIL import Image, ImageDraw

ROOT = r"F:\Tandil GTA"
DATA = os.path.join(ROOT, "data", "terreno"); TILES = os.path.join(DATA, "tiles")
OUT = os.path.join(ROOT, "public", "data", "terreno")
for d in (DATA, TILES, OUT): os.makedirs(d, exist_ok=True)

# recuadro [sur, oeste, norte, este]: centro actual + Parque Independencia + Lago del Fuerte (sur) + Calvario y Movediza
BBOX = (-37.362, -59.182, -37.295, -59.108)   # también La Movediza y el Calvario (al norte y oeste); el parque y el lago están al SUR del centro
Z, CELL = 15, 4.0
UA = {"User-Agent": "tandil-gta-terreno/0.1"}

mapj = json.load(open(os.path.join(ROOT, "public", "data", "map.json"), encoding="utf-8"))
LAT0, LON0 = mapj["origin"]["lat"], mapj["origin"]["lon"]
R = 6378137.0
def to_xy(lat, lon):
    return ((lon - LON0) * math.pi / 180 * R * math.cos(LAT0 * math.pi / 180), (lat - LAT0) * math.pi / 180 * R)
def to_ll(x, y):
    return (LAT0 + y / R * 180 / math.pi, LON0 + x / (R * math.cos(LAT0 * math.pi / 180)) * 180 / math.pi)
def tile_xy(lat, lon, z):
    n = 2 ** z; r = math.radians(lat)
    return ((lon + 180) / 360 * n, (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n)

# ---------------------------------------------------------------- 1) altura
s, w, n_, e = BBOX
tx0, ty0 = tile_xy(n_, w, Z); tx1, ty1 = tile_xy(s, e, Z)
X0, X1, Y0, Y1 = int(tx0), int(tx1), int(ty0), int(ty1)
print("teselas", (X1 - X0 + 1) * (Y1 - Y0 + 1), "zoom", Z)
mos = np.zeros(((Y1 - Y0 + 1) * 256, (X1 - X0 + 1) * 256), np.float32)
total = 0
for ty in range(Y0, Y1 + 1):
    for tx in range(X0, X1 + 1):
        f = os.path.join(TILES, "%d_%d_%d.png" % (Z, tx, ty))
        if not os.path.exists(f):
            url = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png" % (Z, tx, ty)
            b = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
            open(f, "wb").write(b); total += len(b)
        a = np.asarray(Image.open(f).convert("RGB")).astype(np.float32)
        h = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        mos[(ty - Y0) * 256:(ty - Y0 + 1) * 256, (tx - X0) * 256:(tx - X0 + 1) * 256] = h
print("bajado", round(total / 1024), "KB")
# huecos del dato de origen (valores absurdos, p. ej. -7000 m): se rellenan con el promedio de los vecinos válidos
bad = (mos < 100) | (mos > 600)
print("píxeles malos", int(bad.sum()))
for _ in range(200):
    if not bad.any(): break
    acc = np.zeros_like(mos); cnt = np.zeros_like(mos)
    for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
        ok = ~np.roll(bad, sh, ax); acc += np.roll(mos, sh, ax) * ok; cnt += ok
    fill = bad & (cnt > 0); mos[fill] = acc[fill] / cnt[fill]; bad &= ~fill

# grilla local: x (este) e y (norte) en metros, alineada a los ejes del mapa
xa, ya = to_xy(s, w); xb, yb = to_xy(n_, e)
nx, ny = int((xb - xa) / CELL) + 1, int((yb - ya) / CELL) + 1
gx = xa + np.arange(nx) * CELL; gy = ya + np.arange(ny) * CELL
GX, GY = np.meshgrid(gx, gy)                       # fila 0 = sur
lat = LAT0 + GY / R * 180 / math.pi; lon = LON0 + GX / (R * math.cos(LAT0 * math.pi / 180)) * 180 / math.pi
nT = 2 ** Z; latr = np.radians(lat)
px = ((lon + 180) / 360 * nT - X0) * 256; py = ((1 - np.log(np.tan(latr) + 1 / np.cos(latr)) / math.pi) / 2 * nT - Y0) * 256
x0i = np.clip(np.floor(px).astype(int), 0, mos.shape[1] - 2); y0i = np.clip(np.floor(py).astype(int), 0, mos.shape[0] - 2)
fx, fy = px - x0i, py - y0i
H = (mos[y0i, x0i] * (1 - fx) * (1 - fy) + mos[y0i, x0i + 1] * fx * (1 - fy) + mos[y0i + 1, x0i] * (1 - fx) * fy + mos[y0i + 1, x0i + 1] * fx * fy)
hmin, hmax = float(H.min()), float(H.max())
q = np.round((H - hmin) * 10).astype(np.uint16)  # decímetros sobre el mínimo
q.tofile(os.path.join(OUT, "altura.bin"))
hp = float(H[np.argmin(np.abs(gy)), np.argmin(np.abs(gx))])   # altura en el centro de la plaza
meta = dict(cell=CELL, nx=nx, ny=ny, x0=xa, y0=ya, min=hmin, max=hmax, plaza=hp, unidad="decímetros sobre min, uint16, fila 0 = sur",
            fuente="AWS Terrain Tiles (Terrarium) z%d" % Z, bbox=BBOX)
json.dump(meta, open(os.path.join(OUT, "altura.json"), "w"), indent=1)
print("grilla", nx, "x", ny, "cada", CELL, "m · altura", round(hmin), "a", round(hmax), "m · plaza", round(hp), "m")

# vista previa: sombreado + curvas cada 10 m, con la plaza marcada
dzdx = np.gradient(H, CELL, axis=1); dzdy = np.gradient(H, CELL, axis=0)
shade = np.clip(0.6 + (-dzdx * 0.7 + dzdy * 0.7) * 0.6, 0, 1)
col = np.stack([0.55 + 0.4 * (H - hmin) / (hmax - hmin), 0.6 + 0.2 * (H - hmin) / (hmax - hmin), 0.45 * np.ones_like(H)], -1) * shade[..., None]
cont = (np.floor(H / 10) != np.floor(np.roll(H, 1, 0) / 10)) | (np.floor(H / 10) != np.floor(np.roll(H, 1, 1) / 10))
col[cont] *= 0.6
img = Image.fromarray((np.clip(col, 0, 1)[::-1] * 255).astype(np.uint8))
d = ImageDraw.Draw(img); cx, cy = (0 - xa) / CELL, ny - 1 - (0 - ya) / CELL
d.ellipse([cx - 8, cy - 8, cx + 8, cy + 8], outline=(255, 40, 40), width=3)
img.save(os.path.join(DATA, "relieve.jpg"), quality=88)

# ---------------------------------------------------------------- 2) OpenStreetMap
if "--sin-osm" not in sys.argv:
    bb = "%f,%f,%f,%f" % BBOX
    query = """[out:json][timeout:120];
(
  way(%s)[highway]; way(%s)[natural]; way(%s)[leisure]; way(%s)[landuse]; way(%s)[waterway];
  way(%s)[building]; way(%s)[man_made]; way(%s)[tourism]; way(%s)[historic]; way(%s)[amenity];
  relation(%s)[type=multipolygon];
  node(%s)[tourism]; node(%s)[historic]; node(%s)[natural=peak]; node(%s)[amenity];
);
out geom;""" % ((bb,) * 15)
    for url in ("https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"):
        try:
            req = urllib.request.Request(url, data=("data=" + urllib.parse.quote(query)).encode(), headers={**UA, "Content-Type": "application/x-www-form-urlencoded"})
            b = urllib.request.urlopen(req, timeout=180).read()
            open(os.path.join(DATA, "osm-raw.json"), "wb").write(b)
            print("OSM", len(json.loads(b)["elements"]), "elementos,", round(len(b) / 1024), "KB")
            break
        except Exception as ex:
            print("falló", url, ex)
