# Piezas del mapa (enfoque "piezas + relleno"): los lugares de Tandil que entran enteros al juego, recortados del
# mapa real como rectángulos alineados a la cuadrícula del centro (u = a lo largo de Pinto, v = de Chacabuco; en
# metros reales desde el centro de la Plaza Independencia). Una pieza se mueve, gira y achica parejo, nunca se
# deforma. Saca public/data/piezas.json (definiciones), data/piezas/<id>.png (vista desde arriba, 1 m por píxel)
# y data/piezas/fichas.jpg (todas a la misma escala, para elegir).
# Uso: python -I "F:\Tandil GTA\tools\mapa\piezas.py"
import json, math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = r"F:\Tandil GTA"
OUT = os.path.join(ROOT, "data", "piezas"); os.makedirs(OUT, exist_ok=True)
GA = 0.443; CA, SA = math.cos(GA), math.sin(GA)

# [u0, u1, v0, v1] en m reales
PIEZAS = [
    dict(id="centro", nombre="Centro y Plaza Independencia", r=[-411.6, 406.9, -379.2, 367.8], nota="ya está armada en el juego (recortada por calles)"),
    dict(id="moreno", nombre="Plaza Moreno", r=[-267.5, -125.6, -673.3, -524.3], nota="la manzana de la plaza", limpia=True),
    dict(id="parque", nombre="Parque Independencia y Lago", r=[-880, 60, -2400, -650], nota="Portada, Castillo, cerro, dique y lago", limpia=True, avenidas=True),
    dict(id="calvario", nombre="Monte Calvario", r=[-1720, -1240, 430, 900], nota="cerro con el vía crucis y la cruz"),
    dict(id="movediza", nombre="La Movediza", r=[-1960, -1380, 2940, 3520], nota="cerro con la réplica y el parque lítico"),
    dict(id="estacion", nombre="Estación de tren", r=[640, 1110, 1580, 1960], nota="edificio de la estación y las vías", limpia=True, edificios=True),
    dict(id="cerrito", nombre="Parque El Cerrito", r=[757, 1293, -1247, -690], nota="cerro con parque", limpia=True),
    dict(id="origen", nombre="Parque El Origen", r=[1280, 1725, -1963, -1544], nota="parque en las lomas al sureste", limpia=True),
    dict(id="cavas", nombre="Las Cavas (Dos Huecos)", r=[-20, 420, -3420, -2960], nota="canteras viejas con agua"),
]
# zona: "ciudad" va entre el relleno de cuadras; "afuera" va en el campo / las sierras, unida por un camino
AFUERA = {"movediza", "cavas", "calvario"}
for p in PIEZAS: p["zona"] = "afuera" if p["id"] in AFUERA else "ciudad"

meta = json.load(open(os.path.join(ROOT, "public", "data", "terreno", "altura.json")))
H = np.fromfile(os.path.join(ROOT, "public", "data", "terreno", "altura.bin"), np.uint16).reshape(meta["ny"], meta["nx"]).astype(np.float32) / 10 + meta["min"]
rasgos = json.load(open(os.path.join(ROOT, "public", "data", "terreno", "rasgos.json"), encoding="utf-8"))
osm = json.load(open(os.path.join(ROOT, "data", "terreno", "osm-raw.json"), encoding="utf-8"))["elements"]
o = json.load(open(os.path.join(ROOT, "public", "data", "map.json"), encoding="utf-8"))["origin"]
R = 6378137.0
def xy(p): return ((p["lon"] - o["lon"]) * math.pi / 180 * R * math.cos(o["lat"] * math.pi / 180), (p["lat"] - o["lat"]) * math.pi / 180 * R)
def uv(p): return (p[0] * CA + p[1] * SA, -p[0] * SA + p[1] * CA)
edificios = [[uv(xy(q)) for q in e["geometry"]] for e in osm if e.get("tags", {}).get("building") and "geometry" in e]
# el centro tiene su propio mapa de edificios (el del juego), mucho más completo que el de OSM
edificios += [[uv(q) for q in b["poly"]] for b in json.load(open(os.path.join(ROOT, "public", "data", "map.json"), encoding="utf-8"))["buildings"]]

def altura(u, v):
    x, y = u * CA - v * SA, u * SA + v * CA
    fi, fj = (x - meta["x0"]) / meta["cell"], (y - meta["y0"]) / meta["cell"]
    i, j = np.clip(fi.astype(int), 0, meta["nx"] - 2), np.clip(fj.astype(int), 0, meta["ny"] - 2)
    a, b = fi - i, fj - j
    return H[j, i] * (1 - a) * (1 - b) + H[j, i + 1] * a * (1 - b) + H[j + 1, i] * (1 - a) * b + H[j + 1, i + 1] * a * b

def dentro(pt, poly):
    x, y = pt; c = False
    for i in range(len(poly)):
        (x1, y1), (x2, y2) = poly[i], poly[i - 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
    return c

def render(p, res=1.0):
    u0, u1, v0, v1 = p["r"]; W, Hh = int((u1 - u0) / res), int((v1 - v0) / res)
    U, V = np.meshgrid(u0 + (np.arange(W) + 0.5) * res, v1 - (np.arange(Hh) + 0.5) * res)
    h = altura(U, V)
    dx, dy = np.gradient(h, res, axis=1), np.gradient(-h, res, axis=0)
    sh = np.clip(0.75 + (-dx * 0.6 + dy * 0.6) * 0.9, 0.35, 1.15)
    t = np.clip((h - 170) / 120, 0, 1)
    base = np.stack([0.50 + 0.30 * t, 0.62 + 0.12 * t, 0.36 + 0.22 * t], -1) * sh[..., None]
    cont = (np.floor(h / 5) != np.floor(np.roll(h, 1, 0) / 5)) | (np.floor(h / 5) != np.floor(np.roll(h, 1, 1) / 5))
    base[cont] *= 0.82
    img = Image.fromarray((np.clip(base, 0, 1) * 255).astype(np.uint8)); d = ImageDraw.Draw(img, "RGBA")
    P = lambda q: ((q[0] - u0) / res, (v1 - q[1]) / res)
    for e in rasgos["parques"]: d.polygon([P(uv(q)) for q in e["pts"]], fill=(90, 150, 70, 60))
    for e in rasgos["bosques"]: d.polygon([P(uv(q)) for q in e["pts"]], fill=(40, 100, 40, 90))
    for e in rasgos["agua"]: d.polygon([P(uv(q)) for q in e["pts"]], fill=(60, 120, 170, 255))
    # pieza "limpia": sólo lo especial; las calles comunes y las casas las pone la grilla del mapa
    limpia = p.get("limpia")
    COMUNES = {"residential", "unclassified", "living_street"}
    MAYORES = {"primary", "secondary", "tertiary", "trunk"}
    for e in sorted(rasgos["calles"], key=lambda e: e["ancho"]):
        if limpia and (e["tipo"] in COMUNES or (e["tipo"] in MAYORES and not p.get("avenidas"))): continue
        w = max(1, int(e["ancho"] / res)); col = (235, 225, 200, 255) if e["ancho"] <= 2 else (70, 66, 62, 255)
        d.line([P(uv(q)) for q in e["pts"]], fill=col, width=w if e["ancho"] > 2 else max(1, int(1.5 / res)))
    parks = [[uv(q) for q in e["pts"]] for e in rasgos["parques"]]
    for pts in edificios:
        if limpia and not p.get("edificios") and not any(dentro(pts[0], pk) for pk in parks): continue
        q = [P(a) for a in pts]
        if all(-50 < a < W + 50 and -50 < b < Hh + 50 for a, b in q[:1]): d.polygon(q, fill=(225, 214, 196, 255), outline=(120, 110, 100, 255))
    for e in rasgos["diques"]: d.line([P(uv(q)) for q in e["pts"]], fill=(180, 60, 60, 255), width=max(2, int(4 / res)))
    return img, float(h.min()), float(h.max())

defs = []
cards = []
for p in PIEZAS:
    img, hmin, hmax = render(p, 1.0); img.save(os.path.join(OUT, p["id"] + ".png"))
    u0, u1, v0, v1 = p["r"]
    defs.append(dict(p, ancho=u1 - u0, alto=v1 - v0, alturaMin=round(hmin), alturaMax=round(hmax)))
    cards.append((p, img, hmin, hmax))
json.dump(dict(gridAngle=GA, unidad="m reales, ejes u (Pinto) y v (Chacabuco) desde la Plaza Independencia", piezas=defs),
          open(os.path.join(ROOT, "public", "data", "piezas.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

# hoja de fichas: todas a la misma escala (S m por píxel), en dos filas
S = 2.2
try: F, Fs = ImageFont.truetype("arialbd.ttf", 26), ImageFont.truetype("arial.ttf", 19)
except OSError: F = Fs = ImageFont.load_default()
th = [(p, im.resize((int(im.width / S), int(im.height / S)), Image.LANCZOS), a, b) for p, im, a, b in cards]
pad, lab, MAXW = 30, 90, 1700
colw = lambda t: max(t[1].width, 400)
rows, cur = [], []
for t in th:
    if cur and sum(colw(c) + pad for c in cur) + colw(t) + pad > MAXW: rows.append(cur); cur = []
    cur.append(t)
rows.append(cur)
rw = [sum(colw(t) for t in r) + pad * (len(r) + 1) for r in rows]; rh = [max(t[1].height for t in r) + lab + pad for r in rows]
sheet = Image.new("RGB", (max(rw), sum(rh) + 70), (245, 242, 235)); d = ImageDraw.Draw(sheet)
d.text((pad, 18), "Piezas de Tandil (todas a la misma escala; barra = 200 m)", fill=(30, 30, 30), font=F)
d.rectangle([max(rw) - pad - 200 / S, 30, max(rw) - pad, 38], fill=(30, 30, 30))
y = 70
for k, r in enumerate(rows):
    x = pad
    for p, im, a, b in r:
        n = PIEZAS.index(p) + 1
        d.text((x, y), f"{n}. {p['nombre']}", fill=(20, 20, 20), font=F)
        d.text((x, y + 32), f"{p['r'][1]-p['r'][0]} x {p['r'][3]-p['r'][2]} m · desnivel {round(b-a)} m", fill=(70, 70, 70), font=Fs)
        d.text((x, y + 56), ("AFUERA · " if p["zona"] == "afuera" else "") + p["nota"], fill=(150, 80, 40) if p["zona"] == "afuera" else (110, 110, 110), font=Fs)
        sheet.paste(im, (x, y + lab)); d.rectangle([x, y + lab, x + im.width - 1, y + lab + im.height - 1], outline=(40, 40, 40), width=2)
        x += colw((p, im)) + pad
    y += rh[k]
sheet.save(os.path.join(OUT, "fichas.jpg"), quality=88)
print(sheet.size, [(p["id"], p["ancho"], p["alto"], p["alturaMin"], p["alturaMax"]) for p in defs])
