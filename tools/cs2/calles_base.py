# Lista de tramos de calle para trazar en Cities: Skylines II: las calles reales de Tandil (OSM) al 80%, en el mismo
# marco que el mapa de alturas (x = a lo largo de Pinto, z = a lo largo de Chacabuco, Plaza Independencia en 0,0).
# Avenidas primero. Polilíneas simplificadas. Sale data/cs2/calles_base.json
import json, math, os
ROOT = r"F:\Tandil GTA"; S = 0.8; GA = 0.443; CA, SA = math.cos(GA), math.sin(GA)
r = json.load(open(os.path.join(ROOT, "public", "data", "terreno", "rasgos.json"), encoding="utf-8"))
PREF = {"trunk": "Large Road", "primary": "Large Road", "secondary": "Medium Road", "tertiary": "Medium Road",
        "residential": "Small Road", "unclassified": "Small Road", "living_street": "Small Road"}
ORDEN = {"Large Road": 0, "Medium Road": 1, "Small Road": 2}
def dp(P, tol):
    if len(P) < 3: return P
    a, b = P[0], P[-1]; dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1e-9
    d = [abs(dy * (p[0] - a[0]) - dx * (p[1] - a[1])) / L for p in P[1:-1]]
    i = max(range(len(d)), key=d.__getitem__)
    if d[i] <= tol: return [a, b]
    return dp(P[:i + 2], tol)[:-1] + dp(P[i + 1:], tol)
U0, U1, V0, V1 = -2000, 2000, -2650, 2000
tramos = []
for e in r["calles"]:
    if e["tipo"] not in PREF: continue
    P = []
    for q in e["pts"]:
        u, v = q[0] * CA + q[1] * SA, -q[0] * SA + q[1] * CA
        P.append((u * S, v * S, U0 <= u <= U1 and V0 <= v <= V1))
    runs, cur = [], []
    for x, z, ok in P:
        if ok: cur.append((x, z))
        else:
            if len(cur) >= 2: runs.append(cur)
            cur = []
    if len(cur) >= 2: runs.append(cur)
    for run in runs:
        run = dp(run, 3.0)
        for a, b in zip(run, run[1:]):
            L = math.hypot(b[0] - a[0], b[1] - a[1])
            if L < 8: continue
            n = math.ceil(L / 1400)
            for k in range(n):
                p0 = (a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); p1 = (a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n)
                tramos.append(dict(prefab=PREF[e["tipo"]], nombre=e["nombre"], x1=round(p0[0], 1), z1=round(p0[1], 1), x2=round(p1[0], 1), z2=round(p1[1], 1)))
tramos.sort(key=lambda t: ORDEN[t["prefab"]])
os.makedirs(os.path.join(ROOT, "data", "cs2"), exist_ok=True)
json.dump(tramos, open(os.path.join(ROOT, "data", "cs2", "calles_base.json"), "w", encoding="utf-8"), ensure_ascii=False)
from collections import Counter
print(len(tramos), Counter(t["prefab"] for t in tramos), round(sum(math.hypot(t["x2"]-t["x1"], t["z2"]-t["z1"]) for t in tramos)/1000, 1), "km")
