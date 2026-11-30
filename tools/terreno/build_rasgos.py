# Rasgos del terreno para la página de prueba: de data/terreno/osm-raw.json saca, en metros locales (mismo
# origen que el mapa), el agua (lago), las calles y caminos (con su tipo), los parques y los puntos icónicos.
# Sale public/data/terreno/rasgos.json. Uso: python -I "F:\Tandil GTA\tools\terreno\build_rasgos.py"
import json, math, os
ROOT = r"F:\Tandil GTA"
osm = json.load(open(os.path.join(ROOT, "data", "terreno", "osm-raw.json"), encoding="utf-8"))["elements"]
o = json.load(open(os.path.join(ROOT, "public", "data", "map.json"), encoding="utf-8"))["origin"]
R = 6378137.0
def xy(p): return [round((p["lon"] - o["lon"]) * math.pi / 180 * R * math.cos(o["lat"] * math.pi / 180), 2), round((p["lat"] - o["lat"]) * math.pi / 180 * R, 2)]
def geoms(e):
    if "geometry" in e: return [e["geometry"]]
    return [m["geometry"] for m in e.get("members", []) if m.get("geometry") and m.get("role", "outer") in ("outer", "")]

ROADS = {"primary": 10, "secondary": 9, "tertiary": 8, "trunk": 11, "residential": 7, "unclassified": 7, "living_street": 6, "service": 4,
         "track": 3, "footway": 2, "path": 1.6, "pedestrian": 4, "steps": 2, "cycleway": 2}
out = dict(agua=[], calles=[], parques=[], bosques=[], puntos=[], diques=[])
for e in osm:
    t = e.get("tags", {}); nm = t.get("name", "")
    gs = geoms(e)
    if t.get("natural") == "water" or t.get("landuse") == "reservoir" or t.get("water"):
        for g in gs: out["agua"].append(dict(nombre=nm, pts=[xy(p) for p in g]))
    elif t.get("highway") in ROADS and "geometry" in e:
        out["calles"].append(dict(tipo=t["highway"], ancho=ROADS[t["highway"]], nombre=nm, pts=[xy(p) for p in e["geometry"]]))
    elif t.get("leisure") == "park" and nm:
        for g in gs: out["parques"].append(dict(nombre=nm, pts=[xy(p) for p in g]))
    elif t.get("natural") == "wood" or t.get("landuse") == "forest":
        for g in gs: out["bosques"].append(dict(pts=[xy(p) for p in g]))
    elif t.get("waterway") == "dam" or t.get("man_made") == "dyke":
        for g in gs: out["diques"].append(dict(nombre=nm, pts=[xy(p) for p in g]))
    if nm and any(k in nm for k in ("Castillo", "Portada", "Plaza Moreno", "Lago del Fuerte", "Dique Ing", "Movediza", "Calvario", "Estación Tandil", "Cerro Parque", "Parque El Cerrito", "Plaza Independencia", "Centro Náutico", "Náutico")):
        pts = [e] if "lat" in e else [p for g in gs for p in g]
        if pts: out["puntos"].append(dict(nombre=nm, p=xy(dict(lat=sum(p["lat"] for p in pts) / len(pts), lon=sum(p["lon"] for p in pts) / len(pts)))))
seen = set(); out["puntos"] = [p for p in out["puntos"] if not (p["nombre"] in seen or seen.add(p["nombre"]))]
json.dump(out, open(os.path.join(ROOT, "public", "data", "terreno", "rasgos.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print({k: len(v) for k, v in out.items()})
print([p["nombre"] for p in out["puntos"]])
