# Red de calles y manzanas de la CIUDAD DISEÑADA para el juego (ciudad.html).
# 1) Red: la del diseño (public/data/red/red.json) con los ajustes de data/mapa/ajustes_ciudad.json:
#    - se sacan las calles marcadas (p. ej. la del medio de la plaza);
#    - la vía del tren corta las calles que cruza (quedan cortadas contra la vía); las avenidas la cruzan (paso a nivel).
# 2) Manzanas, calculadas de forma robusta: (área de la ciudad) − (cada calle con su ancho) − (la franja de la vía).
#    Así no importan las calles repetidas o pegadas del diseño. Tipo de cada manzana:
#     - celda de plaza (ajustes "plazas") -> parque (plaza con árboles);
#     - parque (verde de una pieza) -> parque;
#     - "tierra" (lo que dentro de una pieza no era ni verde ni agua) -> manzana de barrio, salvo las muy grandes
#       (más de GRANDE celdas, p. ej. el Parque del Origen) que quedan parque;
#     - manzana -> manzana con su zona (centro / barrio / afueras).
# Sale public/data/ciudad/red.json (red ajustada + tren) y manzanas.json: [{tipo, zona, pts: [[x, z norte] m]}].
# Uso: python "F:\Tandil GTA\tools\mapa\ciudad_manzanas.py"   (sin -I: usa shapely)
import json, math, os
from shapely.geometry import Polygon, LineString, Point, box
from shapely.ops import unary_union

ROOT = r"F:\Tandil GTA"
OUT = os.path.join(ROOT, "public", "data", "ciudad")
red = json.load(open(os.path.join(ROOT, "public", "data", "red", "red.json"), encoding="utf-8"))
aj = json.load(open(os.path.join(ROOT, "data", "mapa", "ajustes_ciudad.json"), encoding="utf-8"))
P = red["paso"]
GRANDE = 6.0          # celdas: "tierra" más grande que esto queda parque
MIN_AREA = 250.0      # m²: lo más chico se descarta (restos entre calles)
UMBRAL = float(os.environ.get("UMBRAL_TIRA", 13))   # m: manzanas más angostas que esto (ancho medio) quedan pasto

# ---------------------------------------------------------------- 1) red ajustada
E = [list(p) for p in red["esquinas"]]
quitar = [box(*q["rect"]) for q in aj.get("quitar_calles", [])]
tren = aj.get("tren")
via = LineString(tren["pts"]) if tren else None                       # en celdas
# franja de la vía (en celdas): angosta en el recorrido, ancha en la playa de la estación
franja = None
if via:
    franja = via.buffer(tren["franja"] / 2 / P, cap_style=2)
    if tren.get("franja_estacion"): franja = franja.union(box(*tren["franja_estacion"]))
tramos, cortadas = [], 0
def esquina(p):
    for i, q in enumerate(E):
        if abs(q[0] - p[0]) < 1e-4 and abs(q[1] - p[1]) < 1e-4: return i
    E.append([round(p[0], 5), round(p[1], 5)]); return len(E) - 1
for a, b, w, t in red["tramos"]:
    seg = LineString([E[a], E[b]])
    if any(q.contains(seg.centroid) for q in quitar): continue
    if franja is not None and t != "avenida" and seg.intersects(franja):
        resto = seg.difference(franja.buffer(2 / P))     # la calle llega hasta 2 m de la franja
        cortadas += 1
        for g in getattr(resto, "geoms", [resto]):
            if g.is_empty or g.length * P < 6: continue
            c = list(g.coords); tramos.append([esquina(c[0]), esquina(c[-1]), w, t])
        continue
    tramos.append([a, b, w, t])
# zonas armadas con datos reales (public/data/ciudad/zonas/*.json, de tools/mapa/zona_armar.py): adentro de cada
# una, las calles reales de OSM en lugar de las del diseño; las que cruzan el borde se enganchan a la esquina del
# diseño más cercana (< 0,3 celdas)
ZDIR = os.path.join(OUT, "zonas")
ZONAS_J = json.load(open(os.path.join(ZDIR, "indice.json"), encoding="utf-8"))["zonas"] if os.path.exists(os.path.join(ZDIR, "indice.json")) else []
for zn in ZONAS_J:
    zd = json.load(open(os.path.join(ZDIR, zn + ".json"), encoding="utf-8")); ZP = Polygon(zd["zona"])
    if not zd.get("reemplaza_calles", True): print(f"zona {zn}: sin calles propias (quedan las del diseño)"); continue
    antes = len(tramos)
    tramos = [t for t in tramos if not ZP.contains(LineString([E[t[0]], E[t[1]]]).centroid)]
    sacados = antes - len(tramos)
    afuera = {i for t in tramos for i in t[:2]}
    def borde(p):
        if ZP.exterior.distance(Point(p)) > 0.02: return None
        cand = [i for i in afuera if math.dist(E[i], p) < 0.3]
        return min(cand, key=lambda i: math.dist(E[i], p)) if cand else None
    n = 0
    for c in zd["calles"]:
        ids = [esquina(p) for p in c["pts"]]
        for k in (0, -1):
            j = borde(c["pts"][k])
            if j is not None: ids[k] = j
        for a, b in zip(ids, ids[1:]):
            if a != b: tramos.append([a, b, c["ancho"], c["tipo"]]); n += 1
    print(f"zona {zn}: {sacados} tramos del diseño sacados, {n} de OSM")
# calles nuevas (ajustes "calles_nuevas"): cada vértice se engancha a una esquina cercana; si una punta cae cerca de
# una calle (no de una esquina), esa calle se parte ahí
TOL = 0.12
def enganchar(p, punta):
    k = min(range(len(E)), key=lambda i: (E[i][0] - p[0]) ** 2 + (E[i][1] - p[1]) ** 2)
    if math.dist(E[k], p) < (TOL if punta else 0.1): return k
    if punta:
        mejor = None
        for j, (a, b, w, t) in enumerate(tramos):
            seg = LineString([E[a], E[b]]); dd = seg.distance(Point(p))
            if dd < TOL and (mejor is None or dd < mejor[0]): mejor = (dd, j, seg)
        if mejor:
            _, j, seg = mejor; q = seg.interpolate(seg.project(Point(p))); n = esquina((q.x, q.y))
            a, b, w, t = tramos[j]; tramos[j] = [a, n, w, t]; tramos.append([n, b, w, t]); return n
    return esquina(p)
for cn in aj.get("calles_nuevas", {}).get("lista", []):
    ids = [enganchar(p, i in (0, len(cn["pts"]) - 1)) for i, p in enumerate(cn["pts"])]
    for a, b in zip(ids, ids[1:]):
        if a != b: tramos.append([a, b, cn.get("ancho", 10), cn.get("tipo", "calle")])
    print("calle nueva:", cn.get("nota", "")[:40], len(ids), "puntos")
for ct in aj.get("cambiar_tipo", {}).get("lista", []):   # calles que cambian de tipo (p. ej. a tierra)
    r = box(*ct["rect"]); n = 0
    for tr in tramos:
        c = LineString([E[tr[0]], E[tr[1]]]).centroid
        if r.contains(c) and tr[3] == ct.get("de", tr[3]) and abs(tr[2] - ct.get("ancho", tr[2])) < 0.2: tr[3] = ct["a"]; n += 1
    print("cambio de tipo:", ct.get("nota", "")[:40], n, "tramos")
usadas = sorted({i for t in tramos for i in t[:2]})
nuevo = {i: k for k, i in enumerate(usadas)}
red2 = dict(paso=P, nota=red.get("nota"), esquinas=[E[i] for i in usadas], tramos=[[nuevo[a], nuevo[b], w, t] for a, b, w, t in tramos],
            deco=red["deco"], tren=dict(pts=tren["pts"], playa=tren.get("playa")) if tren else None,
            calvario=aj.get("calvario"), lago=aj.get("lago"))
json.dump(red2, open(os.path.join(OUT, "red.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("red:", len(red["tramos"]), "->", len(tramos), "tramos ·", cortadas, "calles cortadas por la vía")

# ---------------------------------------------------------------- 2) manzanas
EM = [(x * P, z * P) for x, z in red2["esquinas"]]
caras = []
for m in red["manzanas"]:
    pg = Polygon([(x * P, z * P) for x, z in m["pts"]]).buffer(0)
    if pg.area > 1: caras.append((pg, m))
ciudad = unary_union([c[0].buffer(0.5) for c in caras]).buffer(-0.5)
calles = unary_union([LineString([EM[a], EM[b]]).buffer(w / 2 + 0.1, cap_style=1) for a, b, w, t in red2["tramos"] if a != b])
resto = ciudad.difference(calles)
if franja is not None:
    from shapely import affinity
    resto = resto.difference(affinity.scale(franja, P, P, origin=(0, 0)))
plazas = {tuple(map(int, k.split(","))) for k in aj.get("plazas", [])}
dis = json.load(open(os.path.join(ROOT, "data", "mapa", "constructor.json"), encoding="utf-8"))
plazas_dis = {tuple(map(int, k.split(","))) for k in dis.get("plazas", [])}
out, cuenta = [], {}
for g in getattr(resto, "geoms", [resto]):
    if g.area < MIN_AREA: continue
    g = g.simplify(0.6, preserve_topology=True)
    if g.is_empty or g.geom_type != "Polygon": continue
    if 2 * g.area / g.length < UMBRAL: continue         # tira finita (ancho medio = 2 área / perímetro): queda pasto
    pt = g.representative_point()
    cara = next((m for pg, m in caras if pg.contains(pt)), None)
    if cara is None: continue
    tipo, zona = cara["tipo"], cara.get("zona")
    if tipo == "agua": continue
    celda = (int(pt.x // P), int(pt.y // P))
    if celda in plazas: tipo, zona = "parque", None
    elif celda in plazas_dis and tipo == "parque":   # plaza del constructor que en los ajustes ya no es plaza
        tipo, zona = "manzana", dis.get("zonas", {}).get(f"{celda[0]},{celda[1]}", "centro")
    if any(g.contains(Point(q[0] * P, q[1] * P)) for q in aj.get("parques", {}).get("pts", [])): tipo, zona = "parque", None
    forzada = next((q for q in aj.get("manzanas", {}).get("pts", []) if g.contains(Point(q["p"][0] * P, q["p"][1] * P))), None)
    if forzada: tipo, zona = "manzana", forzada.get("zona", "barrio")
    if tipo == "tierra": tipo, zona = ("parque", None) if g.area > GRANDE * P * P else ("manzana", "barrio")
    elif tipo in ("campo", "sierra"): tipo, zona = "parque", None
    pts = list(g.exterior.coords)[:-1]
    if not g.exterior.is_ccw: pts = pts[::-1]
    out.append(dict(tipo=tipo, zona=zona, pts=[[round(x, 2), round(z, 2)] for x, z in pts]))
    cuenta[(tipo, zona)] = cuenta.get((tipo, zona), 0) + 1
json.dump(out, open(os.path.join(OUT, "manzanas.json"), "w", encoding="utf-8"), separators=(",", ":"))
print(len(out), "manzanas:", {f"{t}/{z}": n for (t, z), n in cuenta.items()})
