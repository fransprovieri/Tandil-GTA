# Chequeos automáticos del mapa del juego (ciudad.html), después de cada reconstrucción (tools/mapa/construir.py).
# Miran los archivos que lee el juego (public/data/ciudad) y buscan los errores que ya nos pasaron:
#  - relieve: rango, lugares de altura conocida (plaza 0, Calvario, castillo), relieve "cortado" en una altura fija;
#  - calles: calle torcida de un lado al otro (el borde del asfalto lejos de la altura del centro: asoma pasto), calles que caen en el agua, tramos sueltos o repetidos;
#  - agua: espejos cuyo terreno queda por encima del nivel del agua (agua flotando);
#  - árboles de la zona del dique sobre calles, agua o edificios; manzanas: cantidad y tiras finitas.
# Sale data/chequeo/informe.txt y informe.json. Código de salida 1 si algo FALLA (las ADVERTENCIAS no cortan).
# Los límites y los lugares conocidos están en data/mapa/chequeo.json.
# Uso: python -I "F:\Tandil GTA\tools\mapa\chequear.py"
import json, math, os, sys, time
import numpy as np

ROOT = r"F:\Tandil GTA"; C = os.path.join(ROOT, "public", "data", "ciudad")
OUT = os.path.join(ROOT, "data", "chequeo"); os.makedirs(OUT, exist_ok=True)
cfg = json.load(open(os.path.join(ROOT, "data", "mapa", "chequeo.json"), encoding="utf-8"))
res = []   # (nivel, tema, texto)
def ok(t, s): res.append(("OK", t, s))
def adv(t, s): res.append(("ADVERTENCIA", t, s))
def falla(t, s): res.append(("FALLA", t, s))

meta = json.load(open(os.path.join(C, "terreno.json"))); c = meta["cerca"]; P = meta["paso_celda"]
H = np.fromfile(os.path.join(C, "cerca.bin"), "<f4").reshape(c["ny"], c["nx"])
red = json.load(open(os.path.join(C, "red.json"), encoding="utf-8")); E = [(a * P, b * P) for a, b in red["esquinas"]]
manz = json.load(open(os.path.join(C, "manzanas.json")))
_zi = os.path.join(C, "zonas", "indice.json")
ZONAS = {zn: json.load(open(os.path.join(C, "zonas", zn + ".json"), encoding="utf-8")) for zn in (json.load(open(_zi, encoding="utf-8"))["zonas"] if os.path.exists(_zi) else [])}

def h(x, z):   # altura con la misma triangulación del juego (suelo.js hacerAltura)
    fx, fz = (x - c["x0"]) / c["paso"], (z - c["z0"]) / c["paso"]
    i = min(c["nx"] - 2, max(0, int(math.floor(fx)))); j = min(c["ny"] - 2, max(0, int(math.floor(fz))))
    u, v = min(1, max(0, fx - i)), min(1, max(0, fz - j))
    a, b, cc, d = H[j, i], H[j, i + 1], H[j + 1, i], H[j + 1, i + 1]
    return float(a + (b - a) * u + (cc - a) * v if u + v <= 1 else d + (cc - d) * (1 - u) + (b - d) * (1 - v))
def dentro(x, z, poly):
    r = False
    for k in range(len(poly)):
        (xi, zi), (xj, zj) = poly[k], poly[k - 1]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi: r = not r
    return r
def en_agua(x, z):
    for a in meta["agua"]:
        if dentro(x, z, a["pts"]) and not any(dentro(x, z, i) for i in a.get("islas", [])): return a["nivel"]
    return None

# ---------------------------------------------------------------- relieve
if not np.isfinite(H).all(): falla("relieve", "hay alturas no numéricas (NaN/inf)")
lo, hi = float(H.min()), float(H.max()); r = cfg["relieve"]
(ok if r["min"][0] <= lo <= r["min"][1] and r["max"][0] <= hi <= r["max"][1] else falla)("relieve", f"alturas de {lo:.1f} a {hi:.1f} m (esperado mín {r['min']}, máx {r['max']})")
tope = float((np.abs(H - hi) < 0.05).mean())
(ok if tope < r["max_frac_tope"] else falla)("relieve", f"{100 * tope:.2f}% del terreno pegado a la altura máxima (> {100 * r['max_frac_tope']:.1f}% = relieve cortado)")
for L in cfg["lugares"]:
    if "max_en" in L:   # la cima dentro de un recuadro (celdas)
        x0, y0, x1, y1 = L["max_en"]
        xs, zs = np.arange(x0, x1, 0.02) * P, np.arange(y0, y1, 0.02) * P
        val = max(h(x, z) for x in xs for z in zs)
    else: val = h(L["p"][0] * P, L["p"][1] * P)
    (ok if L["rango"][0] <= val <= L["rango"][1] else falla)("relieve", f"{L['nombre']}: {val:.1f} m (esperado {L['rango']})")

# ---------------------------------------------------------------- calles
lim = cfg["calles"]; malos, al_agua, cortos = [], 0, 0
grado = {}
for a, b, w, t in red["tramos"]: grado[a] = grado.get(a, 0) + 1; grado[b] = grado.get(b, 0) + 1
vistos = {}
for a, b, w, t in red["tramos"]:
    A, B = np.array(E[a]), np.array(E[b]); L = float(np.linalg.norm(B - A))
    k = (min(a, b), max(a, b)); vistos[k] = vistos.get(k, 0) + 1
    if L < 0.3: cortos += 1; continue
    d = (B - A) / L; n = np.array([-d[1], d[0]])
    for s in np.arange(min(4.0, L / 2), L, 8.0):
        p = A + d * s
        if en_agua(*p) is not None: al_agua += 1; continue
        if any(en_agua(*(p + n * o)) is not None for o in (-25, 25)): continue   # orilla: el agua cava al lado
        hc = h(*p); dl = max(abs(h(*(p + n * (w / 2 + 0.5))) - hc), abs(h(*(p - n * (w / 2 + 0.5))) - hc))   # en el borde del asfalto (la barranca de al lado puede ser real)
        if dl > lim["desnivel_m"]: malos.append((round(dl, 1), t, [round(float(v / P), 2) for v in p]))
malos.sort(reverse=True)
(ok if len(malos) <= lim["max_barrancos"] else falla)("calles", f"{len(malos)} puntos donde el borde de la calle queda más de {lim['desnivel_m']} m arriba o abajo del centro (máx {lim['max_barrancos']})"
                                                       + (f"; peores: {malos[:5]}" if malos else ""))
(ok if al_agua <= lim["max_en_agua"] else adv)("calles", f"{al_agua} puntos de calle dentro del agua (puentes y orillas; máx {lim['max_en_agua']})")
rep = sum(1 for v in vistos.values() if v > 1)
(ok if rep == 0 else adv)("calles", f"{rep} tramos repetidos (misma esquina a esquina)")
(ok if cortos <= lim["max_cortos"] else adv)("calles", f"{cortos} tramos de menos de 0,3 m")
sueltos = sum(1 for v in grado.values() if v == 1)
(ok if sueltos <= lim["max_puntas_sueltas"] else adv)("calles", f"{sueltos} puntas de calle sin salida (máx {lim['max_puntas_sueltas']})")

# ---------------------------------------------------------------- agua
for a in meta["agua"]:
    xs = [p[0] for p in a["pts"]]; zs = [p[1] for p in a["pts"]]
    tot = flot = 0
    for x in np.arange(min(xs), max(xs), 8.0):
        for z in np.arange(min(zs), max(zs), 8.0):
            if dentro(x, z, a["pts"]) and not any(dentro(x, z, i) for i in a.get("islas", [])):
                tot += 1; flot += h(x, z) > a["nivel"] + 0.05
    if tot < 3: continue
    f = flot / tot
    (ok if f <= cfg["agua"]["max_frac_seco"] else adv)("agua", f"espejo a {a['nivel']} m ({tot} puntos): {100 * f:.0f}% con el terreno por encima del agua")

# ---------------------------------------------------------------- manzanas
m = cfg["manzanas"]; n = len(manz)
(ok if m["cantidad"][0] <= n <= m["cantidad"][1] else falla)("manzanas", f"{n} manzanas (esperado {m['cantidad']})")

# ---------------------------------------------------------------- zonas armadas con datos reales
for zn, zd in ZONAS.items():
    calles_z = [[(x * P, z * P) for x, z in cc["pts"]] for cc in zd["calles"]]
    def dist_calle(x, z):
        best = 1e9
        for pts in calles_z:
            for (ax, az), (bx, bz) in zip(pts, pts[1:]):
                dx, dz = bx - ax, bz - az; L2 = dx * dx + dz * dz or 1e-9
                t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / L2)); best = min(best, math.hypot(x - ax - dx * t, z - az - dz * t))
        return best
    arb = zd["arboles"]; rng = np.random.default_rng(1); muestra = [arb[i] for i in rng.choice(len(arb), min(400, len(arb)), replace=False)] if arb else []
    agua_a = sum(1 for t in muestra if en_agua(t[0] * P, t[1] * P) is not None)
    calle_a = sum(1 for t in muestra if dist_calle(t[0] * P, t[1] * P) < 4)
    (ok if agua_a <= 0.02 * max(1, len(muestra)) else adv)(f"zona {zn}", f"{agua_a} de {len(muestra)} árboles de muestra caen en el agua (el juego los saca, pero indica datos corridos)")
    (ok if calle_a <= 0.1 * max(1, len(muestra)) else adv)(f"zona {zn}", f"{calle_a} de {len(muestra)} árboles de muestra a menos de 4 m de una calle (el juego los saca)")
    (ok if zd["calles"] else adv)(f"zona {zn}", f"{len(zd['calles'])} calles, {len(zd['senderos'])} senderos, {len(zd['areas'])} áreas, {len(zd['edificios'])} edificios, {len(arb)} árboles")

# ---------------------------------------------------------------- informe
nf = sum(1 for r_ in res if r_[0] == "FALLA"); na = sum(1 for r_ in res if r_[0] == "ADVERTENCIA")
txt = f"Chequeo del mapa {time.strftime('%Y-%m-%d %H:%M')}: {nf} fallas, {na} advertencias, {len(res) - nf - na} ok\n" + "\n".join(f"[{a}] {b}: {t}" for a, b, t in res)
open(os.path.join(OUT, "informe.txt"), "w", encoding="utf-8").write(txt + "\n")
json.dump(dict(fallas=nf, advertencias=na, items=[dict(nivel=a, tema=b, texto=t) for a, b, t in res]), open(os.path.join(OUT, "informe.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(txt)
sys.exit(1 if nf else 0)
