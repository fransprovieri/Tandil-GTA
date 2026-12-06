# Imagen del MAPA DISEÑADO para el mod "Image Overlay" de Cities: Skylines II (Paradox Mods, de algernon):
# se pone sobre el mapa y se calca a mano. El mod la estira a los 14 336 m del área jugable y la centra en el medio
# del mapa: el mismo marco que el terreno (terreno_diseno.py) y las calles (calles_diseno.py), así que calza sin mover.
# Calles con su ancho (avenidas en amarillo), manzanas, plazas y parques, agua, edificios de las piezas y nombres.
# Afuera del diseño queda transparente. Sale en <LocalLow>\...\Cities Skylines II\Overlays y en data/cs2.
# Uso: python -I "F:\Tandil GTA\tools\cs2\overlay_diseno.py" [pixeles]
import json, os, sys
from PIL import Image, ImageDraw, ImageFont
ROOT = r"F:\Tandil GTA"
N = int(sys.argv[1]) if len(sys.argv) > 1 else 8192
LADO = 14336.0
red = json.load(open(os.path.join(ROOT, "public", "data", "red", "red.json"), encoding="utf-8"))
PASO = red["paso"]; M = N / LADO   # px por metro
P = lambda q: ((q[0] * PASO) * M + N / 2, N / 2 - (q[1] * PASO) * M)
img = Image.new("RGBA", (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
COL = {"manzana": (240, 227, 198, 150), "parque": (110, 170, 80, 170), "tierra": (190, 170, 120, 110)}
for m in red["manzanas"]:
    c = COL.get(m["tipo"], (220, 220, 220, 110))
    if len(m["pts"]) >= 3: d.polygon([P(q) for q in m["pts"]], fill=c)
for a in red["deco"]["agua"]: d.polygon([P(q) for q in a], fill=(70, 130, 200, 220))
for e in red["deco"]["edificios"]:
    if len(e) >= 3: d.polygon([P(q) for q in e], fill=(150, 130, 115, 200))
for s in red["deco"]["senderos"]:
    pts = s["pts"] if isinstance(s, dict) else s
    d.line([P(q) for q in pts], fill=(120, 90, 60, 230), width=max(1, round(2.5 * M)))
for g in red["deco"]["diques"]: d.line([P(q) for q in g], fill=(180, 60, 55, 255), width=max(2, round(5 * M)))
E = red["esquinas"]
for orden in ("calle", "grilla", "avenida"):   # avenidas arriba
    for a, b, w, t in red["tramos"]:
        if (t == "avenida") != (orden == "avenida") or (orden != "avenida" and t != orden): continue
        col = (255, 205, 70, 255) if t == "avenida" else (255, 255, 255, 255)
        wpx = max(2, round(w * M))
        d.line([P(E[a]), P(E[b])], fill=col, width=wpx)
        for q in (E[a], E[b]):   # puntas redondas (que no queden cortes en los quiebres)
            x, y = P(q); r = wpx / 2; d.ellipse([x - r, y - r, x + r, y + r], fill=col)
# esquinas: un punto rojo chico en cada cruce, para saber dónde unir
grado = [0] * len(E)
for a, b, w, t in red["tramos"]: grado[a] += 1; grado[b] += 1
for i, q in enumerate(E):
    if grado[i] == 2: continue   # (los puntos intermedios de una curva no son cruces)
    x, y = P(q); r = max(2, round(2.5 * M)); d.ellipse([x - r, y - r, x + r, y + r], fill=(220, 40, 40, 255))
try: f = ImageFont.truetype(r"C:\Windows\Fonts\arialbd.ttf", max(12, round(28 * M)))
except Exception: f = ImageFont.load_default()
for n in red["deco"]["nombres"]:
    x, y = P(n["p"]); d.text((x, y), n["t"], fill=(30, 30, 30, 255), font=f, anchor="mm", stroke_width=max(1, round(3 * M)), stroke_fill=(255, 255, 255, 255))
dst = os.path.join(os.environ["USERPROFILE"], "AppData", "LocalLow", "Colossal Order", "Cities Skylines II", "Overlays")
os.makedirs(dst, exist_ok=True)
for carpeta in (dst, os.path.join(ROOT, "data", "cs2")):
    img.save(os.path.join(carpeta, "Tandil_diseno_overlay.png"), optimize=True)
# recorte de control (la zona del diseño)
xs = [P(q)[0] for q in E]; ys = [P(q)[1] for q in E]
img.crop((int(min(xs)) - 50, int(min(ys)) - 50, int(max(xs)) + 50, int(max(ys)) + 50)).convert("RGB").save(os.path.join(ROOT, "data", "cs2", "Tandil_diseno_overlay_recorte.jpg"), quality=85)
print("guardado en", dst, "·", N, "px =", round(1 / M, 2), "m por px")
