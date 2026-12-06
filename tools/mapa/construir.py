# Reconstruye el mapa del juego (ciudad.html) con una sola orden: corre las etapas en orden y se saltea las que no
# cambiaron (como un Makefile: una etapa corre si alguna entrada es más nueva que sus salidas, o si corrió una
# anterior). Al final, los chequeos automáticos (tools/mapa/chequear.py) y, con --juego, la prueba del juego en un
# navegador sin ventana (tools/mapa/probar_juego.py: carga, errores, fps y fotos desde cámaras fijas).
#
# Uso:  python "F:\Tandil GTA\tools\mapa\construir.py"            lo que haga falta + chequeo
#       ... --todo        rehace todas las etapas
#       ... --desde=red   rehace desde esa etapa (osm, armar, red, terreno; o una de una zona: armar:dique)
#       ... --juego       además prueba el juego (necesita el servidor de desarrollo: npm run dev)
# Etapas: por cada zona de data/mapa/zonas/ (osm:<zona>, armar:<zona>), después red (calles y manzanas) y terreno.
# Las bajadas (OSM crudo, foto satelital, Street View) no están acá: son a pedido (tools/mapa/zona_bajar.py).
import glob, os, subprocess, sys, time

ROOT = r"F:\Tandil GTA"
PY = sys.executable
R = lambda *p: os.path.join(ROOT, *p)
COMUN = ["tools/mapa/zona_real.py", "tools/mapa/zona_cfg.py", "data/mapa/mapeo_piezas.json", "data/mapa/constructor.json"]
ZONAS = sorted(f[:-5] for f in os.listdir(R("data/mapa/zonas")) if f.endswith(".json")) if os.path.isdir(R("data/mapa/zonas")) else []
ETAPAS = []   # nombre, script, aislado (-I), argumentos, entradas (? = opcional), salidas
for zn in ZONAS:   # cada zona (data/mapa/zonas/<zona>.json): OSM al marco del juego y armado
    ETAPAS.append((f"osm:{zn}", "tools/mapa/zona_osm.py", True, [zn],
                   [f"data/zonas/{zn}/osm.json", f"data/mapa/zonas/{zn}.json", "tools/mapa/zona_osm.py"] + COMUN, [f"data/zonas/{zn}/osm_juego.json"]))
    if zn == "calvario":   # el Calvario toma de OSM la escalinata, la cruz y el Vía Crucis (ajustes "calvario")
        ETAPAS.append(("calvario", "tools/mapa/zona_calvario.py", True, [], ["data/zonas/calvario/osm_juego.json", "tools/mapa/zona_calvario.py"], ["data/mapa/ajustes_ciudad.json"]))
    ETAPAS.append((f"armar:{zn}", "tools/mapa/zona_armar.py", True, [zn],
                   [f"data/zonas/{zn}/osm_juego.json", f"?data/zonas/{zn}/satelite_juego.jpg", f"data/zonas/{zn}/sv/fichas*.json", f"data/mapa/zonas/{zn}.json", "tools/mapa/zona_armar.py"] + COMUN,
                   [f"public/data/ciudad/zonas/{zn}.json"]))
ETAPAS += [
    ("red", "tools/mapa/ciudad_manzanas.py", False, [],   # (usa shapely: sin -I)
     ["public/data/red/red.json", "data/mapa/ajustes_ciudad.json", "data/mapa/constructor.json", "public/data/ciudad/zonas/*.json", "tools/mapa/ciudad_manzanas.py"],
     ["public/data/ciudad/red.json", "public/data/ciudad/manzanas.json"]),
    ("terreno", "tools/mapa/ciudad_terreno.py", True, [],
     ["data/mapa/ajustes_ciudad.json", "public/data/ciudad/red.json", "public/data/ciudad/zonas/*.json", "tools/mapa/ciudad_terreno.py",
      "tools/cs2/terreno_diseno.py", "public/data/terreno/*.bin", "public/data/red/red.json"],
     ["public/data/ciudad/terreno.json", "public/data/ciudad/cerca.bin", "public/data/ciudad/lejos.bin"]),
]

def archivos(pats):
    out = []
    for p in pats: out += glob.glob(R(p.lstrip("?")))
    return out
def hace_falta(ent, sal):
    s = [R(p) for p in sal]
    if not all(os.path.exists(x) for x in s): return True
    e = archivos(ent)
    return bool(e) and max(os.path.getmtime(x) for x in e) > min(os.path.getmtime(x) for x in s)

args = sys.argv[1:]
todo = "--todo" in args
desde = next((a.split("=", 1)[1] for a in args if a.startswith("--desde=")), None)
nombres = [e[0] for e in ETAPAS]
def indice_desde(d):   # "--desde=armar" = la primera etapa armar:* ; también "armar:dique", "red", "terreno"
    for i, n in enumerate(nombres):
        if n == d or n.split(":")[0] == d: return i
    sys.exit(f"etapa desconocida: {d} (hay: {', '.join(nombres)})")
i_desde = indice_desde(desde) if desde else None
# índice de zonas del juego: las que tienen configuración; la salida de una zona sin configuración se borra
import json
zdir = R("public/data/ciudad/zonas"); os.makedirs(zdir, exist_ok=True)
for f in os.listdir(zdir):
    if f.endswith(".json") and f != "indice.json" and f[:-5] not in ZONAS: os.remove(os.path.join(zdir, f)); print(f"· zona {f[:-5]} sin configuración: sacada del juego")
ind_f = os.path.join(zdir, "indice.json"); viejo = json.load(open(ind_f, encoding="utf-8")) if os.path.exists(ind_f) else None
if viejo != {"zonas": ZONAS}: json.dump({"zonas": ZONAS}, open(ind_f, "w", encoding="utf-8"))
t0 = time.time(); corrio = False
for i, (nom, script, aislado, argv, ent, sal) in enumerate(ETAPAS):
    forzar = todo or (i_desde is not None and i >= i_desde)
    if not (forzar or corrio or hace_falta(ent, sal)):
        print(f"· {nom}: al día"); continue
    faltan = [p for p in ent if not archivos([p]) and "*" not in p and not p.startswith("?")]   # (? = opcional)
    if faltan: sys.exit(f"✗ {nom}: faltan entradas {faltan} (¿hay que bajar datos primero?)")
    print(f"▶ {nom}: {script}", flush=True); t = time.time()
    r = subprocess.run([PY] + (["-I"] if aislado else []) + [R(script)] + argv, cwd=ROOT)
    if r.returncode: sys.exit(f"✗ {nom} falló (código {r.returncode})")
    print(f"  {nom} listo en {time.time() - t:.0f} s"); corrio = True
print("▶ chequeo", flush=True)
r = subprocess.run([PY, "-I", R("tools/mapa/chequear.py")], cwd=ROOT)
fallo = r.returncode != 0
if "--juego" in args:
    print("▶ prueba del juego", flush=True)
    rj = subprocess.run([PY, "-I", R("tools/mapa/probar_juego.py")], cwd=ROOT)
    fallo = fallo or rj.returncode != 0
print(f"{'✗ hay fallas' if fallo else '✓ todo bien'} · {time.time() - t0:.0f} s en total (informe: data/chequeo/)")
sys.exit(1 if fallo else 0)
