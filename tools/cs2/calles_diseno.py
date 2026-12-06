# Calles del MAPA DISEÑADO (public/data/red/red.json) como lista de tramos para trazar en CS2 (tools/cs2/trazar.py):
#  - junta las esquinas que quedan a menos de JUNTAR m (CS2 no acepta tramos muy cortos);
#  - une los tramos seguidos de una misma calle (entre cruces) y los simplifica (las curvas quedan en pocos tramos);
#  - cada pedazo va de cruce a cruce o de quiebre a quiebre, nunca pasa por encima de otra esquina;
#  - ordenados del centro hacia afuera, avenidas primero, así la red crece conectada.
# Coordenadas: x = celda x · 116,8 m, z = celda y · 116,8 m (las mismas del terreno de terreno_diseno.py).
# Sale data/cs2/calles_diseno.json. Uso: python -I "F:\Tandil GTA\tools\cs2\calles_diseno.py"
import json, math, os
ROOT = r"F:\Tandil GTA"
red = json.load(open(os.path.join(ROOT, "public", "data", "red", "red.json"), encoding="utf-8"))
PASO = red["paso"]
JUNTAR = 9.0        # m
TOL = 2.5           # m de desvío máximo al simplificar curvas
LARGO_MAX = 160.0   # m: los tramos más largos se parten (el juego se cerraba con calles muy largas)
P = [(x * PASO, y * PASO) for x, y in red["esquinas"]]
def prefab(w, tipo):
    if tipo == "avenida": return "Medium Road"   # (las que van más anchas se pueden ensanchar después en el juego)
    return "Small Road"

# 1) juntar esquinas cercanas (unión de conjuntos)
par = list(range(len(P)))
def raiz(i):
    while par[i] != i: par[i] = par[par[i]]; i = par[i]
    return i
for a, b, w, t in red["tramos"]:
    if math.dist(P[a], P[b]) < JUNTAR: par[raiz(a)] = raiz(b)
grupos = {}
for i in range(len(P)): grupos.setdefault(raiz(i), []).append(i)
Q = {r: (sum(P[i][0] for i in g) / len(g), sum(P[i][1] for i in g) / len(g)) for r, g in grupos.items()}
aristas = {}
for a, b, w, t in red["tramos"]:
    a, b = raiz(a), raiz(b)
    if a == b: continue
    k = (min(a, b), max(a, b))
    if k not in aristas or w > aristas[k][0]: aristas[k] = (w, t)
vec = {}
for (a, b), (w, t) in aristas.items(): vec.setdefault(a, []).append((b, w, t)); vec.setdefault(b, []).append((a, w, t))
print("esquinas", len(P), "->", len(Q), "· tramos", len(red["tramos"]), "->", len(aristas))

# 2) cadenas entre cruces (nodos de grado != 2 o donde cambia el tipo de calle)
def corte(n):
    v = vec.get(n, [])
    return len(v) != 2 or (v[0][1], v[0][2]) != (v[1][1], v[1][2])
usadas, cadenas = set(), []
def caminar(a, b, w, t):
    cad = [a, b]; usadas.add((min(a, b), max(a, b)))
    while not corte(cad[-1]):
        sig = [x for x in vec[cad[-1]] if (min(cad[-1], x[0]), max(cad[-1], x[0])) not in usadas]
        if not sig: break
        n = sig[0][0]; usadas.add((min(cad[-1], n), max(cad[-1], n))); cad.append(n)
        if n == cad[0]: break
    return cad
for n in Q:
    if not corte(n): continue
    for b, w, t in vec.get(n, []):
        if (min(n, b), max(n, b)) not in usadas: cadenas.append((caminar(n, b, w, t), w, t))
for (a, b), (w, t) in aristas.items():   # anillos sin cruces
    if (a, b) not in usadas: cadenas.append((caminar(a, b, w, t), w, t))

# 3) simplificar cada cadena (Douglas-Peucker) y partir lo largo
def dp(pts, tol):
    if len(pts) < 3: return pts
    a, b = pts[0], pts[-1]; dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1e-9
    d = [abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / L for p in pts[1:-1]]
    k = max(range(len(d)), key=d.__getitem__)
    if d[k] <= tol: return [a, b]
    return dp(pts[:k + 2], tol)[:-1] + dp(pts[k + 1:], tol)
lista = []
for cad, w, t in cadenas:
    pts = dp([Q[n] for n in cad], TOL)
    for a, b in zip(pts, pts[1:]):
        L = math.dist(a, b)
        if L < 4: continue
        n = max(1, math.ceil(L / LARGO_MAX))
        for k in range(n):
            p0 = (a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); p1 = (a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n)
            lista.append(dict(prefab=prefab(w, t), tipo=t, x1=round(p0[0], 1), z1=round(p0[1], 1), x2=round(p1[0], 1), z2=round(p1[1], 1)))
# centro del diseño = Plaza Independencia
pl = next(d["p"] for d in red["deco"]["nombres"] if d["t"].startswith("Centro"))
c = (pl[0] * PASO, pl[1] * PASO)
dist = lambda s: math.hypot((s["x1"] + s["x2"]) / 2 - c[0], (s["z1"] + s["z2"]) / 2 - c[1])
lista.sort(key=lambda s: (s["prefab"] == "Small Road", dist(s)))
json.dump(lista, open(os.path.join(ROOT, "data", "cs2", "calles_diseno.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
import collections
L = [math.hypot(s["x2"] - s["x1"], s["z2"] - s["z1"]) for s in lista]
print("cadenas", len(cadenas), "· tramos para CS2", len(lista), collections.Counter(s["prefab"] for s in lista))
print("largo min", round(min(L), 1), "medio", round(sum(L) / len(L)), "max", round(max(L)), "· total", round(sum(L) / 1000, 1), "km")
