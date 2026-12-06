# Traza en CS2 (por el puente del mod CS2MCP) la lista de tramos de data/cs2/calles_base.json, uniendo las puntas
# a lo que ya hay (snap). Guarda el resultado de cada tramo en data/cs2/trazado_log.json. Uso: python -I trazar.py [desde]
import json, os, sys, time, urllib.request, urllib.parse
PAUSA = float(os.environ.get("PAUSA", 1.5))       # s entre tramos: dar tiempo a que el juego termine cada obra (de a muchas seguidas se cerraba)
GUARDAR_CADA = int(os.environ.get("GUARDAR_CADA", 25))  # guarda la partida cada tantos tramos
ROOT = r"F:\Tandil GTA"
import os
LISTA = os.environ.get("LISTA", "calles_base.json")   # calles_resto.json: tramos partidos en las esquinas
t = json.load(open(os.path.join(ROOT, "data", "cs2", LISTA), encoding="utf-8"))
desde = int(sys.argv[1]) if len(sys.argv) > 1 else 0
hasta = int(sys.argv[2]) if len(sys.argv) > 2 else len(t)   # el juego se cierra después de ~450 tramos seguidos: ir por tandas
PREFIJO = os.environ.get("PREFIJO") or {"calles_base.json": "Tandil%20calles%20", "calles_resto.json": "Tandil%20resto%20", "calles_diseno.json": "Tandil%20diseno%20", "calles_diseno_resto.json": "Tandil%20diseno%20resto%20"}.get(LISTA, "Tandil%20rutas%20")
SALTEAR = set() if LISTA != "calles_base.json" else {668}   # tramos que hacen cerrar el juego (668: Machado, 1 km)
log, ok, fail = [], 0, 0
for i, s in enumerate(t[desde:hasta], desde):
    if i in SALTEAR: continue
    # antes de cada tramo: ¿el juego sigue abierto y con la ciudad cargada?
    try:
        estado = json.loads(urllib.request.urlopen("http://127.0.0.1:8642/ping", timeout=10).read())
        if estado.get("gameMode") != "Game" or estado.get("isLoading"): print("el juego no está en la ciudad antes del tramo", i, estado, flush=True); break
    except Exception as e:
        print("el juego se cerró antes del tramo", i, flush=True); sys.exit(1)
    print("tramo", i, s["x1"], s["z1"], s["x2"], s["z2"], flush=True)   # para saber en cuál se cerró
    q = urllib.parse.urlencode(dict(prefab=s["prefab"], x1=s["x1"], z1=s["z1"], x2=s["x2"], z2=s["z2"], snap=10)).replace("+", "%20")
    for intento in range(6):   # si el juego dice que hay otra obra en curso, esperar y reintentar (no amontonar pedidos)
        try:
            req = urllib.request.Request("http://127.0.0.1:8642/build/road/connect?" + q, method="POST")
            r = json.loads(urllib.request.urlopen(req, timeout=30).read())
            good = bool(r.get("built")); ok += good; fail += not good
            log.append(dict(i=i, ok=good, err=None if good else str(r)[:200])); break
        except Exception as e:
            body = getattr(e, "read", lambda: b"")(); msg = (body.decode("utf-8", "ignore") or str(e))[:200]
            if "in progress" in msg: time.sleep(1.5); continue
            fail += 1; log.append(dict(i=i, ok=False, err=msg))
            if "10061" in msg or "10054" in msg: print("el juego no responde en el tramo", i, flush=True); sys.exit(1)
            break
    time.sleep(PAUSA)
    if i % GUARDAR_CADA == 0 and i > desde:
        try:
            urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8642/game/save?name=" + PREFIJO + str(i), method="POST"), timeout=20); time.sleep(10)   # (guardar y construir a la vez trababa archivos del juego)
        except Exception as e: print("no se pudo guardar", e)
        print(i, "ok", ok, "fallas", fail, "(guardado)", flush=True)
        json.dump(log, open(ROOT + r"\data\cs2\trazado_log.json", "w", encoding="utf-8"), ensure_ascii=False)
try:   # guardado final de la tanda
    urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8642/game/save?name=" + PREFIJO + str(hasta - 1), method="POST"), timeout=20)
except Exception as e: print("no se pudo guardar", e)
json.dump(log, open(ROOT + r"\data\cs2\trazado_log.json", "w", encoding="utf-8"), ensure_ascii=False)
print("listo: ok", ok, "fallas", fail, "· guardado como Tandil calles", hasta - 1)
