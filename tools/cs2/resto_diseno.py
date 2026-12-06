# Lo que falta trazar de data/cs2/calles_diseno.json desde el tramo DESDE, sin tramos repetidos ni superpuestos
# (entre sí ni con lo ya trazado: construir una calle encima de otra puede cerrar el juego).
# Sale data/cs2/calles_diseno_resto.json. Uso: python -I "F:\Tandil GTA\tools\cs2\resto_diseno.py" DESDE
import json, math, os, sys
ROOT = r"F:\Tandil GTA"
t = json.load(open(os.path.join(ROOT, "data", "cs2", "calles_diseno.json"), encoding="utf-8"))
DESDE = int(sys.argv[1])
def solape(a, b):
    """metros de b que van encima de a (colineales a menos de 2 m)"""
    dx, dz = a["x2"] - a["x1"], a["z2"] - a["z1"]; L = math.hypot(dx, dz) or 1e-9; ux, uz = dx / L, dz / L
    dist = lambda x, z: abs((x - a["x1"]) * uz - (z - a["z1"]) * ux)
    if dist(b["x1"], b["z1"]) > 2 or dist(b["x2"], b["z2"]) > 2: return 0
    p = lambda x, z: (x - a["x1"]) * ux + (z - a["z1"]) * uz
    s0, s1 = sorted([p(b["x1"], b["z1"]), p(b["x2"], b["z2"])])
    return min(L, s1) - max(0, s0)
largo = lambda s: math.hypot(s["x2"] - s["x1"], s["z2"] - s["z1"])
hechos, resto, fuera = list(t[:DESDE]), [], 0
for s in t[DESDE:]:
    if any(solape(o, s) > min(5, largo(s) * 0.5) or solape(s, o) > min(5, largo(o) * 0.5) for o in hechos + resto
           if abs(o["x1"] - s["x1"]) + abs(o["z1"] - s["z1"]) < 800):
        fuera += 1; continue
    resto.append(s)
# calles paralelas muy pegadas (la de la grilla al lado de la del borde de una pieza): esos cruces apretados cerraban
# el juego. Se saltean (las dos calles ya trazadas alcanzan; esos rincones se arreglan a mano).
def paralela(a, b):
    dx, dz = a["x2"] - a["x1"], a["z2"] - a["z1"]; L = math.hypot(dx, dz) or 1e-9; ux, uz = dx / L, dz / L
    ex, ez = b["x2"] - b["x1"], b["z2"] - b["z1"]; M = math.hypot(ex, ez) or 1e-9
    if abs(ux * ez - uz * ex) / M > 0.1: return False
    d = lambda x, z: (x - a["x1"]) * uz - (z - a["z1"]) * ux
    if not (3 < abs(d(b["x1"], b["z1"])) < 25 and 3 < abs(d(b["x2"], b["z2"])) < 25): return False
    p = lambda x, z: (x - a["x1"]) * ux + (z - a["z1"]) * uz; s0, s1 = sorted([p(b["x1"], b["z1"]), p(b["x2"], b["z2"])])
    return min(L, s1) - max(0, s0) > 20
NUDOS = [(238.0, -701.0)]   # rincones que ya cerraron el juego: no tocarlos
antes = len(resto)
resto = [s for s in resto
         if not any(paralela(o, s) for o in hechos + resto if o is not s and abs(o["x1"] - s["x1"]) + abs(o["z1"] - s["z1"]) < 600)
         and not any(math.hypot(x - nx, z - nz) < 30 for nx, nz in NUDOS for x, z in ((s["x1"], s["z1"]), (s["x2"], s["z2"])))]
print("fuera", antes - len(resto), "por calles paralelas pegadas o rincones conflictivos")
json.dump(resto, open(os.path.join(ROOT, "data", "cs2", "calles_diseno_resto.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print("desde", DESDE, ":", len(t) - DESDE, "tramos ->", len(resto), "(fuera", fuera, "repetidos o encimados)")
