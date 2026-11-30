# Imagen guía para calcar las rutas a mano en Cities: Skylines II: todo el mapa jugable (14.336 m, norte arriba,
# Plaza Independencia al centro, al 80%), con las rutas reales (RN226 roja, RP30/RP74 naranja, 103-xx amarillas),
# el lago del Fuerte y la grilla cada 1 km. Fondo transparente (para mods de superposición) y versión con fondo.
import json, math, os
from PIL import Image, ImageDraw, ImageFont
ROOT = r"F:\Tandil GTA"; S = 0.8; GA = 0.443; CA, SA = math.cos(GA), math.sin(GA); R = 6378137.0
o = json.load(open(os.path.join(ROOT, "public", "data", "map.json"), encoding="utf-8"))["origin"]
d = json.load(open(os.path.join(ROOT, "data", "cs2", "rutas_osm.json"), encoding="utf-8"))["elements"]
ras = json.load(open(os.path.join(ROOT, "public", "data", "terreno", "rasgos.json"), encoding="utf-8"))
N, HALF = 4096, 7168.0
def gpix(x, y):   # metros reales este/norte -> píxel
    u, v = (x * CA + y * SA) * S, (-x * SA + y * CA) * S
    return ((u + HALF) / (2 * HALF) * N, (HALF - v) / (2 * HALF) * N)
def ll(p): return ((p["lon"] - o["lon"]) * math.pi / 180 * R * math.cos(o["lat"] * math.pi / 180), (p["lat"] - o["lat"]) * math.pi / 180 * R)
img = Image.new("RGBA", (N, N), (0, 0, 0, 0)); dr = ImageDraw.Draw(img)
for k in range(-7, 8):   # grilla cada 1 km del juego
    p = (k * 1000 + HALF) / (2 * HALF) * N
    dr.line([(p, 0), (p, N)], fill=(255, 255, 255, 70), width=2); dr.line([(0, p), (N, p)], fill=(255, 255, 255, 70), width=2)
for a in ras["agua"]:
    dr.polygon([gpix(*q) for q in a["pts"]], fill=(60, 140, 230, 200))
def color(t):
    ref = t.get("ref", "")
    if "226" in ref: return (230, 40, 40, 255), 12
    if "30" in ref or "74" in ref: return (255, 140, 0, 255), 9
    if ref.startswith("103"): return (255, 220, 0, 255), 6
    return None, 0
for e in d:
    c, w = color(e["tags"])
    if c: dr.line([gpix(*ll(q)) for q in e["geometry"]], fill=c, width=w, joint="curve")
try: F = ImageFont.truetype("arialbd.ttf", 56)
except OSError: F = ImageFont.load_default()
c = N / 2; dr.ellipse([c - 18, c - 18, c + 18, c + 18], outline=(255, 255, 255, 255), width=6)
dr.text((c + 30, c - 30), "Plaza Independencia", fill=(255, 255, 255, 255), font=F, stroke_width=4, stroke_fill=(0, 0, 0, 255))
for txt, col, y in (("RN226", (230, 40, 40, 255), 60), ("RP30 / RP74", (255, 140, 0, 255), 130), ("Rutas 103-xx", (255, 220, 0, 255), 200), ("Norte ↑ · cuadros de 1 km", (255, 255, 255, 255), 270)):
    dr.text((60, y), txt, fill=col, font=F, stroke_width=4, stroke_fill=(0, 0, 0, 255))
out = os.path.join(ROOT, "data", "cs2"); img.save(os.path.join(out, "guia_rutas_transparente.png"))
fondo = Image.open(os.path.join(out, "Tandil_80_heightmap_vista.jpg")).convert("RGBA").resize((N, N)); fondo.alpha_composite(img)
fondo.convert("RGB").resize((2048, 2048), Image.LANCZOS).save(os.path.join(out, "guia_rutas.jpg"), quality=88)
print("listo")
