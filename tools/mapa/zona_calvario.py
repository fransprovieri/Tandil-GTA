# Calvario con datos reales: toma de OSM (data/zonas/calvario/osm_juego.json) la escalinata recta, el Vía Crucis
# ("Viacrucis del Monte Calvario"), sus estaciones numeradas (1..14 e "Inicio"), la cruz y la capilla Santa Gemma, y
# los escribe en data/mapa/ajustes_ciudad.json "calvario", que es lo que dibuja src/world/ciudad/calvario.js (con
# sus cipreses, faroles, menhires...). Lo demás del cerro (calles, senderos, árboles) lo pone la zona "calvario".
# Corre en construir.py antes de armar la zona (que saca de sus senderos lo que ya dibuja calvario.js).
# Uso: python -I "F:\Tandil GTA\tools\mapa\zona_calvario.py"
import collections, json, math, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from zona_cfg import ROOT, PASO as P

o = json.load(open(os.path.join(ROOT, "data", "zonas", "calvario", "osm_juego.json"), encoding="utf-8"))
cel = lambda p: [round(p[0] / P, 4), round(p[1] / P, 4)]
largo = lambda pts: sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))
cruz = next((cel(p["p"]) for p in o["puntos"] if (p["nombre"] or "").startswith("Cruz Monte Calvario")), None)
via = max((c for c in o["caminos"] if "viacrucis" in (c["nombre"] or "").lower().replace(" ", "")), key=lambda c: largo(c["pts"]), default=None)
if not (cruz and via): sys.exit("no encontré la cruz o el Vía Crucis en OSM")
# escalinata: la escalera recta más larga que sale del pie del Vía Crucis hacia la cruz
pie = via["pts"][0] if math.dist(via["pts"][0], [cruz[0] * P, cruz[1] * P]) > math.dist(via["pts"][-1], [cruz[0] * P, cruz[1] * P]) else via["pts"][-1]
rectas = [c for c in o["caminos"] if c["tipo"] == "steps" and c is not via and len(c["pts"]) <= 3 and largo(c["pts"]) > 60]
esc = max(rectas, key=lambda c: largo(c["pts"]))
a, b = esc["pts"][0], esc["pts"][-1]
abajo, arriba = (a, b) if math.dist(a, [cruz[0] * P, cruz[1] * P]) > math.dist(b, [cruz[0] * P, cruz[1] * P]) else (b, a)
# la escalinata sigue hasta la explanada de la cruz (en la realidad el último tramo es un sendero): hasta 8 m antes
d = [cruz[0] * P - abajo[0], cruz[1] * P - abajo[1]]; L = math.hypot(*d)
tope = [abajo[0] + d[0] / L * (L - 8), abajo[1] + d[1] / L * (L - 8)]
# estaciones: puntos "artwork" numerados (y el de Inicio)
est = {}
for p in o["puntos"]:
    n = (p["nombre"] or "").strip()
    if p["tipo"] == "artwork" and (n.isdigit() or n.lower() == "inicio"): est[0 if n.lower() == "inicio" else int(n)] = cel(p["p"])
capilla = next((e for e in o["edificios"] if "gemma" in (e["nombre"] or "").lower()), None)
cap_c = [sum(p[0] for p in capilla["pts"]) / len(capilla["pts"]), sum(p[1] for p in capilla["pts"]) / len(capilla["pts"])] if capilla else None
vc = [cel(p) for p in (via["pts"] if via["pts"][0] == pie else via["pts"][::-1])]

f = os.path.join(ROOT, "data", "mapa", "ajustes_ciudad.json")
aj = json.load(open(f, encoding="utf-8"), object_pairs_hook=collections.OrderedDict); cal = aj["calvario"]
cal["nota"] = "Monte Calvario con datos reales (OSM, por tools/mapa/zona_calvario.py: no editar a mano los puntos): escalinata recta desde el pie hasta la cruz, capilla Santa Gemma, Vía Crucis real con sus estaciones. Lo dibuja src/world/ciudad/calvario.js."
cal["escalinata"] = [cel(abajo), cel(tope)]
cal["cruz"] = cruz
if cap_c: cal["capilla"] = cel(cap_c)
cal["via_crucis"] = vc
cal["estaciones"] = [est[k] for k in sorted(est)]
cal["caminos"] = []   # (los senderos que llegan a la capilla los pone la zona, de OSM)
json.dump(aj, open(f, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print(f"calvario: escalinata {round(math.dist(abajo, tope))} m, cruz {cruz}, capilla {cel(cap_c) if cap_c else '-'}, Vía Crucis {len(vc)} puntos ({round(largo(via['pts']))} m), {len(est)} estaciones")
