# Bajadas de datos reales para una zona (data/mapa/zonas/<zona>.json), en data/zonas/<zona>/:
#   --osm        OpenStreetMap del recuadro real de la zona (Overpass; prueba varios servidores) -> osm.json
#   --satelite   foto satelital (Esri World Imagery) pasada al marco del juego -> satelite_juego.jpg + .json
#   --sv         Street View: un punto cada sv.paso_m por los caminos de OSM, SÓLO dentro del polígono de la zona;
#                sin --go sólo cuenta cuántas imágenes serían (la metadata es gratis); con --go --max=N baja hasta N
#                imágenes (4 por panorámica) -> sv/<pano>_<rumbo>.jpg + sv/puntos.json
# Uso: python -I "F:\Tandil GTA\tools\mapa\zona_bajar.py" dique --osm --satelite
#      python -I "F:\Tandil GTA\tools\mapa\zona_bajar.py" dique --sv            (cuenta)
#      python -I "F:\Tandil GTA\tools\mapa\zona_bajar.py" dique --sv --go --max=400
import json, math, os, re, sys, time, urllib.parse, urllib.request
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from zona_cfg import Zona, nombre_zona, ROOT, PASO

z = Zona(nombre_zona()); args = sys.argv[1:]
UA = {"User-Agent": "tandil-game-map/0.1"}

if "--osm" in args:
    S, W, N, E = z.bbox_real(200); B = f"{S},{W},{N},{E}"
    q = f"""[out:json][timeout:180];
(way({B})[highway];way({B})[natural];way({B})[waterway];way({B})[landuse];way({B})[leisure];way({B})[amenity];way({B})[man_made];way({B})[building];way({B})[barrier];
 relation({B})[type=multipolygon];node({B})[natural=tree];node({B})[historic];node({B})[tourism];node({B})[man_made];node({B})[amenity];node({B})[leisure];);
out body;>;out skel qt;"""
    d = None
    for url in ["https://overpass.private.coffee/api/interpreter", "https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]:
        for _ in range(2):
            try:
                d = json.load(urllib.request.urlopen(urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(), headers=UA), timeout=240)); break
            except Exception as e: print("falló", url, e); time.sleep(5)
        if d: break
    if not d: sys.exit("OSM: ningún servidor respondió")
    json.dump(d, open(z.ruta("osm.json"), "w", encoding="utf-8")); print("OSM:", len(d["elements"]), "elementos ->", z.ruta("osm.json"))

if "--satelite" in args:
    sc = z.cfg.get("satelite", {}); Z_ = sc.get("z", 17); GPX = sc.get("m_por_px", 0.6)
    cx0, cy0, cx1, cy1 = z.recuadro(sc.get("margen_celdas", 0.3))
    # recuadro lat/lon que cubre el de celdas
    xs, zs = np.linspace(cx0, cx1, 15) * PASO, np.linspace(cy0, cy1, 15) * PASO
    X_, Zz = np.meshgrid(xs, zs); la, lo = z.pieza.a_latlon(X_.ravel(), Zz.ravel())
    S, W, N, E = la.min() - 0.001, lo.min() - 0.001, la.max() + 0.001, lo.max() + 0.001
    def tile(lat, lon):
        n = 2 ** Z_; r = math.radians(lat)
        return (lon + 180) / 360 * n, (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n
    tx0, ty0 = tile(N, W); tx1, ty1 = tile(S, E); X0, Y0, X1, Y1 = int(tx0), int(ty0), int(tx1), int(ty1)
    os.makedirs(z.ruta("teselas"), exist_ok=True)
    mos = Image.new("RGB", ((X1 - X0 + 1) * 256, (Y1 - Y0 + 1) * 256)); n = 0
    for ty in range(Y0, Y1 + 1):
        for tx in range(X0, X1 + 1):
            f = z.ruta("teselas", f"{Z_}_{tx}_{ty}.jpg")
            if not os.path.exists(f):
                url = f"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{Z_}/{ty}/{tx}"
                open(f, "wb").write(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read()); n += 1; time.sleep(0.05)
            mos.paste(Image.open(f).convert("RGB"), ((tx - X0) * 256, (ty - Y0) * 256))
    w, h = int((cx1 - cx0) * PASO / GPX), int((cy1 - cy0) * PASO / GPX)
    GX, GZ = np.meshgrid(cx0 * PASO + (np.arange(w) + 0.5) * GPX, cy1 * PASO - (np.arange(h) + 0.5) * GPX)
    lat, lon = z.pieza.a_latlon(GX.ravel(), GZ.ravel())
    fx = (lon + 180) / 360 * 2 ** Z_ - X0; r = np.radians(lat); fy = (1 - np.log(np.tan(r) + 1 / np.cos(r)) / math.pi) / 2 * 2 ** Z_ - Y0
    M = np.asarray(mos)
    img = M[np.clip((fy * 256).astype(int), 0, M.shape[0] - 1), np.clip((fx * 256).astype(int), 0, M.shape[1] - 1)].reshape(h, w, 3)
    if (img.std(axis=(0, 1)) < 3).all(): print("ADVERTENCIA: la foto salió lisa (¿no hay imágenes a este zoom? probá satelite.z = 17)")
    Image.fromarray(img).save(z.ruta("satelite_juego.jpg"), quality=88)
    json.dump(dict(recuadro_celdas=[cx0, cy0, cx1, cy1], m_por_px=GPX, ancho=w, alto=h, zoom=Z_, fuente="Esri World Imagery (sólo referencia)",
                   nota="píxel (i, j) -> x = x0·116,8 + (i+0,5)·m_por_px, z = y1·116,8 − (j+0,5)·m_por_px"), open(z.ruta("satelite_juego.json"), "w"))
    print("satélite:", n, "teselas nuevas ·", w, "x", h, "->", z.ruta("satelite_juego.jpg"))

if "--sv" in args:
    GO = "--go" in args; MAX = int(next((a.split("=")[1] for a in args if a.startswith("--max=")), "0"))
    if GO and MAX <= 0: sys.exit("con --go hay que decir cuántas imágenes como máximo: --max=N (cuestan plata)")
    key = re.search(r'^\s*GOOGLE_STREETVIEW_API_KEY\s*=\s*"?([^"\r\n]+)"?', open(os.path.join(ROOT, ".env"), encoding="utf-8").read(), re.M).group(1).strip()
    osm = json.load(open(z.ruta("osm.json"), encoding="utf-8"))
    nodos = {e["id"]: (e["lat"], e["lon"]) for e in osm["elements"] if e["type"] == "node" and "lat" in e}
    CAM = {"primary", "secondary", "tertiary", "residential", "unclassified", "service", "living_street", "track", "path", "footway", "pedestrian", "cycleway", "road"}
    PASO_M = z.cfg.get("sv", {}).get("paso_m", 30)
    def dist(a, b): return math.hypot((b[1] - a[1]) * 111320 * math.cos(math.radians(a[0])), (b[0] - a[0]) * 110574)
    def rumbo(a, b): return (math.degrees(math.atan2((b[1] - a[1]) * math.cos(math.radians(a[0])), b[0] - a[0])) + 360) % 360
    def en_zona(la, lo):
        gx, gz = z.pieza.a_juego(la, lo); return z.dentro((float(gx) / PASO, float(gz) / PASO))
    muestras = []
    for e in osm["elements"]:
        t = e.get("tags", {})
        if e["type"] != "way" or t.get("highway") not in CAM: continue
        pts = [nodos[n] for n in e["nodes"] if n in nodos]; acc = PASO_M / 2
        for a, b in zip(pts, pts[1:]):
            L = dist(a, b)
            while acc < L:
                p = (a[0] + (b[0] - a[0]) * acc / L, a[1] + (b[1] - a[1]) * acc / L)
                if en_zona(*p): muestras.append((t.get("name", t["highway"]), t["highway"], p, rumbo(a, b)))
                acc += PASO_M
            acc -= L
    os.makedirs(z.ruta("sv"), exist_ok=True)
    pf = z.ruta("sv", "puntos.json"); vistos = {p["pano"]: p for p in json.load(open(pf, encoding="utf-8")) if en_zona(p["lat"], p["lon"])} if os.path.exists(pf) else {}   # (sólo las de la zona)
    imgs = 0; nuevos = 0
    # --cada=M: baja sólo panorámicas separadas al menos M m entre sí (raleo; las demás quedan anotadas sin fotos)
    CADA = float(next((a.split("=")[1] for a in args if a.startswith("--cada=")), "0"))
    elegidas = []
    def elegible(reg):
        if CADA <= 0: return True
        if reg["pano"] in elegidas: return True
        if any(math.hypot(reg["x"] - q["x"], reg["z"] - q["z"]) < CADA * 0.8 for q in vistos.values() if q["pano"] in elegidas): return False
        elegidas.append(reg["pano"]); return True
    for p_ in vistos.values():   # (las que ya tienen fotos cuentan como elegidas)
        if os.path.exists(z.ruta("sv", f"{p_['pano']}_{p_['rumbos'][0]}.jpg")): elegidas.append(p_["pano"])
    for i, (nombre, tipo, (la, lo), rb) in enumerate(muestras):
        qs = urllib.parse.urlencode(dict(location=f"{la},{lo}", radius=20, source="outdoor", key=key))
        try: m = json.load(urllib.request.urlopen(urllib.request.Request("https://maps.googleapis.com/maps/api/streetview/metadata?" + qs, headers=UA), timeout=20))
        except Exception as ex: print("metadata falló", ex); continue
        if m.get("status") != "OK": continue
        pla, plo = m["location"]["lat"], m["location"]["lng"]
        if not en_zona(pla, plo): continue
        if m["pano_id"] not in vistos:
            gx, gz = z.pieza.a_juego(pla, plo)
            vistos[m["pano_id"]] = dict(pano=m["pano_id"], lat=pla, lon=plo, x=round(float(gx), 1), z=round(float(gz), 1),
                                        rumbos=[round((rb + k * 90) % 360) for k in range(4)], calle=nombre, tipo=tipo, fecha=m.get("date")); nuevos += 1
        reg = vistos[m["pano_id"]]
        if GO and elegible(reg):
            for hh in reg["rumbos"]:
                f = z.ruta("sv", f"{reg['pano']}_{hh}.jpg")
                if os.path.exists(f) or imgs >= MAX: continue
                u = "https://maps.googleapis.com/maps/api/streetview?" + urllib.parse.urlencode(dict(size="640x640", pano=reg["pano"], heading=hh, pitch=0, fov=90, return_error_code="true", key=key))
                try: open(f, "wb").write(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30).read()); imgs += 1
                except Exception as ex: print("imagen falló", ex)
        if i % 50 == 0: print(i, "/", len(muestras), "·", len(vistos), "panorámicas ·", imgs, "imágenes", flush=True)
    json.dump(list(vistos.values()), open(pf, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    fs = set(os.listdir(z.ruta("sv")))
    sin = [p for p in vistos.values() if not all(f"{p['pano']}_{hh}.jpg" in fs for hh in p["rumbos"])]
    print(f"Street View: {len(vistos)} panorámicas en la zona ({nuevos} nuevas) · {imgs} imágenes bajadas ahora · faltan {len(sin)} panorámicas = {4 * len(sin)} imágenes")
