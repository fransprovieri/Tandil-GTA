# OSM de una zona (data/zonas/<zona>/osm.json, de zona_bajar.py --osm) pasado al marco del juego con la conversión de
# su pieza del diseño (zona_real.Pieza: cae donde quedó la pieza, aunque esté movida):
#  - data/zonas/<zona>/osm_juego.json: caminos (tipo, superficie, ancho, nombre, puente, escalera), agua, diques,
#    edificios, árboles y cosas puntuales (monumentos, bancos, fuentes...), en m del juego (x este, z norte);
#  - data/zonas/<zona>/osm_sobre_satelite.jpg: todo dibujado sobre la foto satelital (plano de control, para revisar).
# Uso: python -I "F:\Tandil GTA\tools\mapa\zona_osm.py" <zona>
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(__file__))
from zona_cfg import Zona, nombre_zona, PASO
Z = Zona(nombre_zona()); a_juego = Z.pieza.a_juego

ROOT = r"F:\Tandil GTA"; D = Z.dir
osm = json.load(open(os.path.join(D, "osm.json"), encoding="utf-8"))
nodos = {e["id"]: (e["lat"], e["lon"]) for e in osm["elements"] if e["type"] == "node" and "lat" in e}
ways = {e["id"]: e for e in osm["elements"] if e["type"] == "way"}
def conv(ids):
    ll = [nodos[n] for n in ids if n in nodos]
    if not ll: return []
    gx, gz = a_juego([p[0] for p in ll], [p[1] for p in ll])
    return [[round(float(x), 1), round(float(z), 1)] for x, z in zip(gx, gz)]
ANCHO = {"primary": 12, "secondary": 11, "tertiary": 9, "residential": 8, "unclassified": 7, "living_street": 6, "service": 5,
         "track": 4, "path": 2.2, "footway": 2.5, "pedestrian": 4, "cycleway": 2.5, "steps": 3}
out = dict(caminos=[], agua=[], diques=[], edificios=[], arboles=[], puntos=[], areas=[], arroyos=[], barreras=[])
for e in ways.values():
    t = e.get("tags", {}); pts = conv(e["nodes"])
    if len(pts) < 2: continue
    hw = t.get("highway")
    if hw and hw not in ("proposed", "construction"):
        out["caminos"].append(dict(id=e["id"], tipo=hw, nombre=t.get("name"), superficie=t.get("surface"), ancho=float(t.get("width", ANCHO.get(hw, 6)) or 6),
                                   puente=t.get("bridge") == "yes", carriles=t.get("lanes"), sentido=t.get("oneway"), pts=pts))
    elif t.get("waterway") == "dam" or t.get("man_made") == "dam": out["diques"].append(dict(id=e["id"], nombre=t.get("name"), pts=pts))
    elif t.get("waterway") in ("stream", "river", "drain", "canal", "ditch"): out["arroyos"].append(dict(tipo=t["waterway"], nombre=t.get("name"), tunel=t.get("tunnel"), pts=pts))
    elif t.get("natural") == "water" or t.get("water"): out["agua"].append(dict(nombre=t.get("name"), pts=pts))
    elif "building" in t: out["edificios"].append(dict(tipo=t["building"], niveles=t.get("building:levels"), nombre=t.get("name"), pts=pts))
    elif "barrier" in t: out["barreras"].append(dict(tipo=t["barrier"], pts=pts))
    elif any(k in t for k in ("landuse", "leisure", "natural", "amenity")):
        k = next(k for k in ("leisure", "landuse", "natural", "amenity") if k in t)
        out["areas"].append(dict(clase=k, tipo=t[k], nombre=t.get("name"), superficie=t.get("surface"), pts=pts))
# relaciones multipolígono (el lago suele venir así): anillos exteriores
for e in osm["elements"]:
    if e["type"] != "relation": continue
    t = e.get("tags", {})
    for m in e.get("members", []):
        if m["type"] == "way" and m["ref"] in ways:
            pts = conv(ways[m["ref"]]["nodes"])
            if len(pts) < 2: continue
            if t.get("natural") == "water" or t.get("water"): out["agua"].append(dict(nombre=t.get("name"), rol=m.get("role"), pts=pts))
            elif any(k in t for k in ("landuse", "leisure", "natural")):
                k = next(k for k in ("leisure", "landuse", "natural") if k in t)
                out["areas"].append(dict(clase=k, tipo=t[k], nombre=t.get("name"), rol=m.get("role"), pts=pts))
for e in osm["elements"]:
    if e["type"] != "node" or "tags" not in e or "lat" not in e: continue
    t = e["tags"]; gx, gz = a_juego(e["lat"], e["lon"]); p = [round(float(gx), 1), round(float(gz), 1)]
    if t.get("natural") == "tree": out["arboles"].append(p)
    elif any(k in t for k in ("historic", "tourism", "amenity", "man_made", "leisure")):
        k = next(k for k in ("historic", "tourism", "amenity", "man_made", "leisure") if k in t)
        out["puntos"].append(dict(clase=k, tipo=t[k], nombre=t.get("name"), p=p))
json.dump(out, open(os.path.join(D, "osm_juego.json"), "w", encoding="utf-8"), ensure_ascii=False)
print({k: len(v) for k, v in out.items()})

# dibujo sobre la foto satelital
meta = json.load(open(os.path.join(D, "satelite_juego.json")))
cx0, cy0, cx1, cy1 = meta["recuadro_celdas"]; g = meta["m_por_px"]
im = Image.open(os.path.join(D, "satelite_juego.jpg")).convert("RGB"); im = Image.blend(im, Image.new("RGB", im.size, (0, 0, 0)), 0.35)
d = ImageDraw.Draw(im)
f = lambda p: ((p[0] - cx0 * PASO) / g, (cy1 * PASO - p[1]) / g)
for a in out["agua"]: d.line([f(p) for p in a["pts"]], fill=(80, 170, 255), width=2)
for a in out["arroyos"]: d.line([f(p) for p in a["pts"]], fill=(0, 220, 255), width=2)
for e in out["edificios"]: d.polygon([f(p) for p in e["pts"]], outline=(255, 120, 120))
COL = {"asphalt": (240, 240, 240), "paved": (240, 240, 240), "concrete": (200, 200, 255), None: (255, 255, 0)}
for c in out["caminos"]:
    col = COL.get(c["superficie"], (230, 170, 80)) if c["tipo"] not in ("footway", "path", "steps", "track") else (255, 90, 200) if c["tipo"] == "steps" else (150, 255, 120)
    d.line([f(p) for p in c["pts"]], fill=col, width=4 if c["tipo"] in ("primary", "secondary", "tertiary") else 2)
for q in out["diques"]: d.line([f(p) for p in q["pts"]], fill=(255, 0, 0), width=4)
for p in out["arboles"]: x, y = f(p); d.ellipse([x - 2, y - 2, x + 2, y + 2], fill=(0, 255, 0))
for p in out["puntos"]:
    x, y = f(p["p"]); d.rectangle([x - 3, y - 3, x + 3, y + 3], outline=(255, 255, 255))
    if p["nombre"] and p["clase"] in ("historic", "tourism"): d.text((x + 4, y - 4), p["nombre"][:22], fill=(255, 255, 255))
for gx in range(int(cx0), int(cx1) + 1):
    x = (gx - cx0) * PASO / g; d.line([(x, 0), (x, im.size[1])], fill=(0, 140, 255)); d.text((x + 2, 2), str(gx), fill=(0, 200, 255))
for gy in range(int(cy0), int(cy1) + 1):
    y = (cy1 - gy) * PASO / g; d.line([(0, y), (im.size[0], y)], fill=(0, 140, 255)); d.text((2, y + 2), str(gy), fill=(0, 200, 255))
im.save(os.path.join(D, "osm_sobre_satelite.jpg"), quality=90)
print("listo")
