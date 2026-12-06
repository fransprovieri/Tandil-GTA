# Street View de una zona -> tandas para que agentes miren las fotos y escriban fichas (data/zonas/<zona>/sv/):
#   python -I zona_fichas.py <zona> --tandas=4     reparte las panorámicas con fotos en loteK.json (K = 0..3)
#   python -I zona_fichas.py <zona> --consigna     imprime la consigna para los agentes (qué mirar y el formato de
#                                                  fichasK.json), para pegar en cada agente con su loteK.json
# Las fichas las lee zona_armar.py (por ahora: senderos que en la foto son la senda de un camino de asfalto).
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from zona_cfg import Zona, nombre_zona

z = Zona(nombre_zona()); args = sys.argv[1:]
pts = json.load(open(z.ruta("sv", "puntos.json"), encoding="utf-8"))
fs = set(os.listdir(z.ruta("sv")))
con = [p for p in pts if all(f"{p['pano']}_{h}.jpg" in fs for h in p["rumbos"])]
if any(a.startswith("--tandas=") for a in args):
    n = int(next(a for a in args if a.startswith("--tandas=")).split("=")[1])
    for k in range(n):
        lote = [dict(pano=p["pano"], x=p["x"], z=p["z"], calle=p["calle"], rumbos=p["rumbos"], archivos=[z.ruta("sv", f"{p['pano']}_{h}.jpg") for h in p["rumbos"]]) for p in con[k::n]]
        json.dump(lote, open(z.ruta("sv", f"lote{k}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(f"{len(con)} panorámicas con fotos en {n} tandas -> {z.ruta('sv', 'lote*.json')}")
if "--consigna" in args:
    print(f"""Input: `{z.ruta('sv', 'loteK.json')}` (K = your batch). Each panorama has `pano`, game coordinates `x`, `z` (m; x east, z north),
the OSM street name `calle`, 4 compass headings `rumbos` (0 = north, clockwise; the first is the street direction) and `archivos` (4 images,
640x640, fov 90, same order). Open all 4 images of EVERY panorama with Read and write `{z.ruta('sv', 'fichasK.json')}`: a JSON list, one object
per pano, Spanish values, only what is visible ("no se ve" when unsure):
{{"pano", "x", "z", "camino": {{"superficie": "asfalto|hormigón|ripio|tierra|adoquín|pasto|otro", "ancho_m", "carriles", "cordon": bool,
 "vereda": "ninguna|un lado|dos lados", "vereda_ancho_m", "vereda_material", "estado"}}, "pendiente": "plano|suave|fuerte", "desnivel_lateral",
 "costados": {{"izquierda", "derecha"}}, "muros_barandas", "arboles": {{"densidad": "ninguna|pocos|algunos|muchos|bosque", "tipo", "en_vereda": bool, "notas"}},
 "edificios": {{"pisos_tipicos", "estilo", "colores", "planta_baja", "notas"}}, "agua", "objetos": [...], "resumen"}}
Reply only with a short summary (panos processed + the 5-8 most important observations for a level designer).""")
