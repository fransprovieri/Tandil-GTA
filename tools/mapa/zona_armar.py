# Arma una zona del juego desde sus datos reales (data/zonas/<zona>/: osm_juego.json de zona_osm.py, la foto satelital
# y, si hay, las fichas de Street View sv/fichas*.json). Sale public/data/ciudad/zonas/<zona>.json, que usan:
#  - tools/mapa/ciudad_manzanas.py: dentro del polígono de la zona saca las calles del diseño y pone las de OSM,
#    enganchando las que salen de la zona a la esquina del diseño más cercana;
#  - tools/mapa/ciudad_terreno.py: canales (arroyos a cielo abierto que salen y vuelven a un espejo de agua);
#  - src/world/ciudad/zona.js: senderos, estacionamientos, piletas, canchas, edificios, puntos y árboles.
# Y actualiza public/data/ciudad/zonas/indice.json (las zonas que carga el juego). Todo en celdas del diseño.
# Lo particular de cada zona va en su configuración (data/mapa/zonas/<zona>.json, ver tools/mapa/zona_cfg.py).
# Uso: python -I "F:\Tandil GTA\tools\mapa\zona_armar.py" <zona>
import json, math, os, random, sys
from collections import Counter
import numpy as np
from PIL import Image, ImageDraw
from numpy.lib.stride_tricks import sliding_window_view as sw
sys.path.insert(0, os.path.dirname(__file__))
from zona_cfg import Zona, nombre_zona, recortar, simpl, dist_seg, dentro, PASO as P, PUB_DIR, ROOT

z = Zona(nombre_zona()); cfg = z.cfg; ZONA = z.poligono
o = json.load(open(z.ruta("osm_juego.json"), encoding="utf-8"))
cel = lambda pts: [[round(x / P, 4), round(zz / P, 4)] for x, zz in pts]
en = lambda p: dentro(p, ZONA)

# ---------------------------------------------------------------- calles y senderos (OSM)
AUTOS = {"primary", "secondary", "tertiary", "secondary_link", "tertiary_link", "residential", "unclassified", "living_street", "service", "track"}
TIERRA = {"unpaved", "compacted", "gravel", "dirt", "ground", "fine_gravel", "sand", "grass"}
reglas = cfg.get("reglas_calles", [])
calles, senderos = [], []
for c in o["caminos"]:
    for tr in recortar(cel(c["pts"]), ZONA):
        tr = simpl(tr, 0.6 / P); t, sup = c["tipo"], c["superficie"]
        if t in AUTOS and cfg.get("calles", True) is False: continue   # (zona sin calles propias: quedan las del diseño)
        if t in AUTOS:
            una_mano = c.get("sentido") == "yes"
            if t.startswith(("primary", "secondary", "tertiary")): ancho, tipo = (8.0 if una_mano else 12.0), "avenida"
            elif t in ("residential", "unclassified"): ancho, tipo = 8.0, "calle"
            elif t == "living_street": ancho, tipo = 6.0, "calle"
            elif t == "service": ancho, tipo = 5.0, "calle"
            else: ancho, tipo = 4.0, "tierra"
            if sup in TIERRA: tipo = "tierra"
            regla = next((r for r in reglas if r["nombre"] in (c["nombre"] or "")), None)
            if regla and "y_mayor" in regla:   # la regla vale de un lado de y = y_mayor: se parte la polilínea ahí
                si, no = [p for p in tr if p[1] > regla["y_mayor"]], [p for p in tr if p[1] <= regla["y_mayor"]]
                for parte, (an_, ti_) in ((si, (regla.get("ancho", ancho), regla.get("tipo", tipo))), (no, (ancho, tipo))):
                    if len(parte) >= 2: calles.append(dict(pts=parte, ancho=an_, tipo=ti_, nombre=c["nombre"], puente=c["puente"]))
                if si and no:
                    a_, b_ = (si[-1], no[0]) if tr.index(si[-1]) < tr.index(no[0]) else (no[-1], si[0])
                    calles.append(dict(pts=[a_, b_], ancho=ancho, tipo=tipo, nombre=c["nombre"], puente=False))
                continue
            if regla: ancho, tipo = regla.get("ancho", ancho), regla.get("tipo", tipo)
            calles.append(dict(pts=tr, ancho=ancho, tipo=tipo, nombre=c["nombre"], puente=c["puente"]))
        elif t in ("footway", "path", "pedestrian", "cycleway", "steps", "bridleway"):
            senderos.append(dict(pts=tr, ancho=3.0 if t == "pedestrian" else 2.2,
                                 tipo="escalera" if t == "steps" else ("tierra" if (sup in TIERRA or sup is None and t == "path") else "piedra" if sup in ("unhewn_cobblestone", "cobblestone", "sett") else "paviment"),
                                 nombre=c["nombre"], puente=c["puente"]))

# ---------------------------------------------------------------- lo que se vio en Street View (sv/fichas*.json)
# Los senderos de OSM pegados a un camino de asfalto de 5 m o más (según la foto) son la senda de la orilla del
# camino: llevan bolardos del lado del agua. (La foto es del camino: el auto de Google va por ahí.)
fichas = []
for k in range(16):
    ff = z.ruta("sv", f"fichas{k}.json")
    if os.path.exists(ff): fichas += json.load(open(ff, encoding="utf-8"))
# la calle de cada foto (la vía de OSM más cercana, de los lotes): una foto de esquina no le pasa su calle a la transversal
calle_pano = {}
for k in range(16):
    fl = z.ruta("sv", f"lote{k}.json")
    if os.path.exists(fl): calle_pano.update({q["pano"]: q.get("calle") for q in json.load(open(fl, encoding="utf-8"))})
for f in fichas: f.setdefault("calle", calle_pano.get(f["pano"]))
asf = [[f["x"] / P, f["z"] / P] for f in fichas if (f.get("camino") or {}).get("superficie") == "asfalto" and ((f.get("camino") or {}).get("ancho_m") or 0) >= 5]
def cerca_ficha(pts, r=15 / P): return any(dist_seg(q, a_, b_) < r for q in asf for a_, b_ in zip(pts, pts[1:]))
for sd in senderos:
    if sd["tipo"] == "paviment" and not sd["puente"] and cerca_ficha(sd["pts"]): sd.update(tipo="tierra", ancho=3.0, costa=True)

# Cada calle toma de las fotos más cercanas (a menos de 25 m del eje, en el medio de la calle): la superficie
# (adoquín / asfalto / tierra), el ancho (mediana, si es razonable) y si tiene árboles de vereda (y cuáles).
# Con "fichas_calles": false en la configuración no se toca nada.
def tipo_arbol(txt):
    t = (txt or "").lower()
    return "alamo" if "álamo" in t or "alamo" in t else "naranjo" if "naranj" in t else "frondoso"
vereda = []
if fichas and cfg.get("fichas_calles", True):
    for c in calles:
        cerca = [f for f in fichas if any(dist_seg([f["x"] / P, f["z"] / P], a_, b_) < 25 / P for a_, b_ in zip(c["pts"], c["pts"][1:]))]
        mias = [f for f in cerca if f.get("calle") and f["calle"] == c["nombre"]]
        if mias: cerca = mias
        elif c["nombre"] and all(f.get("calle") for f in cerca): continue   # (todas son fotos de otra calle)
        if not cerca: continue
        sup = Counter((f.get("camino") or {}).get("superficie") for f in cerca).most_common(1)[0][0]
        if sup == "adoquín" and c["tipo"] != "avenida": c["tipo"] = "adoquin"
        elif sup in ("ripio", "tierra") and c["tipo"] == "calle": c["tipo"] = "tierra"
        elif sup in ("asfalto", "hormigón", "hormigon", "concreto") and c["tipo"] == "tierra" and cfg.get("fichas_asfalto", True): c["tipo"] = "calle"   # (la foto manda sobre OSM; "fichas_asfalto": false lo apaga)
        anchos = sorted(a for a in ((f.get("camino") or {}).get("ancho_m") for f in cerca) if isinstance(a, (int, float)) and 5 <= a <= 16)
        if anchos and c["tipo"] != "avenida": c["ancho"] = float(anchos[len(anchos) // 2])
        anchos_av = sorted(a for a in ((f.get("camino") or {}).get("ancho_m") for f in cerca) if isinstance(a, (int, float)) and 10 <= a <= 26)
        if anchos_av and c["tipo"] == "avenida": c["ancho"] = max(c["ancho"], float(anchos_av[len(anchos_av) // 2]))   # (bulevares anchos)
        arb = [f.get("arboles") or {} for f in cerca]
        con = [a for a in arb if a.get("en_vereda") and a.get("densidad") in ("algunos", "muchos", "bosque")]
        if len(con) * 2 >= len(arb):   # la mayoría de las fotos de esa calle ve árboles en la vereda
            esp = tipo_arbol(" ".join(str(a.get("tipo", "")) + " " + str(a.get("notas", "")) for a in con))
            paso = 7.0 if any(a.get("densidad") in ("muchos", "bosque") for a in con) else 11.0
            for a_, b_ in zip(c["pts"], c["pts"][1:]):
                L = math.dist(a_, b_) * P
                if L < 1: continue
                ux, uy = (b_[0] - a_[0]) * P / L, (b_[1] - a_[1]) * P / L
                for s_ in np.arange(paso / 2, L, paso):
                    for lado in (-1, 1):
                        off = c["ancho"] / 2 + 1.3
                        x, y = a_[0] * P + ux * s_ - uy * off * lado, a_[1] * P + uy * s_ + ux * off * lado
                        if en([x / P, y / P]): vereda.append([round(x / P, 4), round(y / P, 4), 0.55 if esp == "naranjo" else 0.85, "frondoso" if esp == "naranjo" else esp, 1])
    print(f"fichas: {Counter(c['tipo'] for c in calles)} · árboles de vereda {len(vereda)}")

# "calvario": true -> lo que dibuja src/world/ciudad/calvario.js (ajustes "calvario": escalinata, cruz, Vía Crucis)
# no se repite: fuera los senderos que caen sobre eso y la cruz como punto
if cfg.get("calvario"):
    cal = json.load(open(os.path.join(ROOT, "data", "mapa", "ajustes_ciudad.json"), encoding="utf-8"))["calvario"]
    lineas = [cal["escalinata"], [cal["escalinata"][1], cal["cruz"]]] + [[a_, b_] for a_, b_ in zip(cal["via_crucis"], cal["via_crucis"][1:])]
    def sobre_calvario(pts):
        m_ = pts[len(pts) // 2] if len(pts) > 2 else [(pts[0][0] + pts[-1][0]) / 2, (pts[0][1] + pts[-1][1]) / 2]
        return math.dist(m_, cal["cruz"]) * P < 18 or any(dist_seg(m_, a_, b_) * P < 6 for a_, b_ in lineas)
    antes_ = len(senderos); senderos = [s_ for s_ in senderos if "viacrucis" not in (s_["nombre"] or "").lower().replace(" ", "") and not sobre_calvario(s_["pts"])]
    print(f"calvario: {antes_ - len(senderos)} senderos que ya dibuja calvario.js")
# ---------------------------------------------------------------- áreas, edificios, puntos, arroyos
areas = []
for a in o["areas"]:
    pts = cel(a["pts"])
    if a.get("rol") == "inner" or not all(en(p) for p in pts): continue   # (sólo las que caen enteras en la zona: una que se sale taparía las manzanas del diseño de al lado)
    if len(pts) < 4 or math.dist(pts[0], pts[-1]) > 1e-6: continue   # sólo anillos cerrados (los de relaciones vienen en pedazos)
    tipo = {"parking": "estacionamiento", "swimming_pool": "pileta", "pitch": "cancha", "playground": "juegos", "wood": "bosque", "forest": "bosque",
            "bare_rock": "roca", "sports_centre": "deportes"}.get(a["tipo"])
    if tipo: areas.append(dict(tipo=tipo, nombre=a["nombre"], superficie=a.get("superficie"), pts=simpl(pts, 0.3 / P)))
# (con "edificios": false la zona deja los edificios que genera el juego en las manzanas)
edificios = [dict(niveles=e["niveles"], tipo=e["tipo"], nombre=e["nombre"], pts=simpl(cel(e["pts"]), 0.3 / P)) for e in o["edificios"] if all(en(p) for p in cel(e["pts"]))] if cfg.get("edificios", True) else []
puntos = [dict(p=cel([p["p"]])[0], clase=p["clase"], tipo=p["tipo"], nombre=p["nombre"]) for p in o["puntos"] if en(cel([p["p"]])[0])
          and not (cfg.get("calvario") and (p["nombre"] or "").startswith("Cruz Monte Calvario"))]
arroyos = [dict(tipo=a["tipo"], nombre=a["nombre"], tunel=a["tunel"], pts=simpl(tr, 0.5 / P)) for a in o["arroyos"] for tr in recortar(cel(a["pts"]), ZONA)]

# ---------------------------------------------------------------- árboles: OSM + copas de la foto satelital
# Copas = zonas oscuras con textura (el pasto es más claro y liso; el agua, oscura pero lisa). Uno cada ~espaciado_m.
arboles = []
if os.path.exists(z.ruta("satelite_juego.jpg")):
    cc = cfg.get("copas", {}); b0, b1 = cc.get("brillo", [14, 70]); ESP = cc.get("espaciado_m", 6.0)
    im = np.asarray(Image.open(z.ruta("satelite_juego.jpg")).convert("RGB")).astype(np.float32)
    meta = json.load(open(z.ruta("satelite_juego.json"))); X0, Y0, X1, Y1 = meta["recuadro_celdas"]; G = meta["m_por_px"]
    R_, G_, B_ = im[..., 0], im[..., 1], im[..., 2]; br = (R_ + G_ + B_) / 3
    def media(a, k): p = np.pad(a, k // 2, mode="edge"); return sw(p, (k, k)).mean(axis=(2, 3))
    std = np.sqrt(np.maximum(media(br * br, 7) - media(br, 7) ** 2, 0))
    tapar = Image.new("L", (im.shape[1], im.shape[0]), 0); dd = ImageDraw.Draw(tapar)
    for a in o["agua"]: dd.polygon([((x - X0 * P) / G, (Y1 * P - zz) / G) for x, zz in a["pts"]], fill=255)
    for e in o["edificios"]: dd.polygon([((x - X0 * P) / G, (Y1 * P - zz) / G) for x, zz in e["pts"]], fill=255)
    copa = (br < b1) & (br > b0) & (G_ >= R_ * 0.95) & (std > cc.get("textura", 5)) & ~(np.asarray(tapar) > 0)
    copa = media(copa.astype(np.float32), 5) > 0.5
    rnd = random.Random(7)
    for zz in np.arange(Y0 * P + ESP / 2, Y1 * P, ESP):
        for xx in np.arange(X0 * P + ESP / 2, X1 * P, ESP):
            x, y = xx + rnd.uniform(-2.5, 2.5), zz + rnd.uniform(-2.5, 2.5)
            i, j = int((x - X0 * P) / G), int((Y1 * P - y) / G)
            if 0 <= i < copa.shape[1] and 0 <= j < copa.shape[0] and copa[j, i] and en([x / P, y / P]) and rnd.random() < 0.8:
                arboles.append([round(x / P, 4), round(y / P, 4), round(rnd.uniform(0.75, 1.35), 2)])
else: print("(sin foto satelital: sólo los árboles de OSM; bajala con zona_bajar.py --satelite)")
# "arboles": {"satelite": "parques"}: de la foto, sólo los que caen en manzanas tipo parque (en el barrio las sombras
# y los techos oscuros se confunden con copas). Usa las manzanas de la última reconstrucción.
ar_cfg = cfg.get("arboles", {})
if ar_cfg.get("satelite") == "parques":
    mf = os.path.join(ROOT, "public", "data", "ciudad", "manzanas.json")
    parques = [[(x / P, y / P) for x, y in m["pts"]] for m in json.load(open(mf))] if os.path.exists(mf) else []
    parques = [pp for pp, m in zip(parques, json.load(open(mf))) if m["tipo"] == "parque"] if parques else []
    antes_ = len(arboles); arboles = [t for t in arboles if any(dentro(t[:2], pp) for pp in parques)]
    print(f"árboles de la foto: {len(arboles)} de {antes_} (sólo en parques)")
arboles += [cel([p])[0] + [1.0] for p in o["arboles"] if en(cel([p])[0])]
arboles += vereda   # [x, y, escala, especie, 1 = en la vereda (el juego no los saca por estar cerca de la calle)]

# ---------------------------------------------------------------- canales: arroyos a cielo abierto entre espejos de agua
canales = []
if o["agua"]:
    ca = cfg.get("canales", {}); MAXD = ca.get("max_dist_agua", 25)
    aguas_c = [cel(a["pts"]) for a in o["agua"]]
    def mas_cerca(p):   # (índice del espejo más cercano, distancia en m)
        return min(((k, min(dist_seg(p, a_, b_) for a_, b_ in zip(pts, pts[1:] + pts[:1])) * P) for k, pts in enumerate(aguas_c)), key=lambda t: t[1])
    for a in arroyos:   # (sale y vuelve al MISMO espejo: si une dos espejos a distinto nivel, el agua quedaría flotando)
        if a["tipo"] not in ("stream", "canal") or a["tunel"] or len(a["pts"]) < 4: continue
        (k0, d0), (k1, d1) = mas_cerca(a["pts"][0]), mas_cerca(a["pts"][-1])
        medio = a["pts"][len(a["pts"]) // 2]
        if any(dentro(medio, pts) for pts in aguas_c): continue   # (pasa por adentro del espejo: ya es agua)
        if k0 == k1 and d0 < MAXD and d1 < MAXD: canales.append(dict(pts=a["pts"], ancho=ca.get("ancho", 12.0), nombre=a["nombre"]))
tuneles = [a for a in arroyos if a["tunel"] in ("yes", "culvert")]

os.makedirs(PUB_DIR, exist_ok=True)
json.dump(dict(nombre=z.nombre, pieza=cfg["pieza"], especies=ar_cfg.get("especies"), reemplaza_calles=cfg.get("calles", True) is not False, nota=f"zona '{z.nombre}' desde datos reales (tools/mapa/zona_armar.py); celdas del diseño", zona=ZONA,
               calles=calles, senderos=senderos, areas=areas, edificios=edificios, puntos=puntos, arroyos=arroyos, canales=canales, tuneles=tuneles, arboles=arboles),
          open(z.salida, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
indice = sorted(f[:-5] for f in os.listdir(PUB_DIR) if f.endswith(".json") and f != "indice.json")
json.dump(dict(zonas=indice), open(os.path.join(PUB_DIR, "indice.json"), "w", encoding="utf-8"))
print(f"zona {z.nombre}: calles {len(calles)} {dict(Counter(c['tipo'] for c in calles))} · senderos {len(senderos)} ({sum(1 for s in senderos if s.get('costa'))} de orilla)"
      f" · áreas {len(areas)} · edificios {len(edificios)} · puntos {len(puntos)} · canales {len(canales)} · túneles {len(tuneles)} · árboles {len(arboles)}")
