# Rutas de Tandil (RN226, RP30, RP74 y las 103-xx) de OSM al marco del juego (80%, cuadrícula alineada), partidas
# en las esquinas que ya hay y en tramos cortos. Sale data/cs2/rutas.json
import json, math, os
ROOT = r"F:\Tandil GTA"; S = 0.8; GA = 0.443; CA, SA = math.cos(GA), math.sin(GA); R = 6378137.0
o = json.load(open(os.path.join(ROOT, "public", "data", "map.json"), encoding="utf-8"))["origin"]
d = json.load(open(os.path.join(ROOT, "data", "cs2", "rutas_osm.json"), encoding="utf-8"))["elements"]
def game(p):
    x = (p["lon"] - o["lon"]) * math.pi / 180 * R * math.cos(o["lat"] * math.pi / 180); y = (p["lat"] - o["lat"]) * math.pi / 180 * R
    return ((x * CA + y * SA) * S, (-x * SA + y * CA) * S)
def dp(P, tol):
    if len(P) < 3: return P
    a, b = P[0], P[-1]; dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1e-9
    dd = [abs(dy * (p[0] - a[0]) - dx * (p[1] - a[1])) / L for p in P[1:-1]]; i = max(range(len(dd)), key=dd.__getitem__)
    return [a, b] if dd[i] <= tol else dp(P[:i + 2], tol)[:-1] + dp(P[i + 1:], tol)
def prefab(t):
    ref, hw = t.get("ref", ""), t["highway"]
    if hw.endswith("_link"): return None
    if "226" in ref: return "Highway Twoway - 2 lanes"
    if "30" in ref or "74" in ref: return "Medium Road"
    if ref.startswith("103"): return "Gravel Road" if t.get("surface") in ("unpaved", "gravel", "dirt", "ground", "compacted") else "Small Road"
    return None   # avenidas de la ciudad sin ref: ya están
base = json.load(open(os.path.join(ROOT, "data", "cs2", "calles_base.json"), encoding="utf-8"))
nodos = {(s["x1"], s["z1"]) for s in base} | {(s["x2"], s["z2"]) for s in base}
grid = {}
for p in nodos: grid.setdefault((int(p[0] // 50), int(p[1] // 50)), []).append(p)
LIM = 7100
out = []
for e in d:
    pf = prefab(e["tags"])
    if not pf: continue
    P = [game(q) for q in e["geometry"]]
    P = [p for p in P if abs(p[0]) < LIM and abs(p[1]) < LIM]
    P = dp(P, 4.0)
    for a, b in zip(P, P[1:]):
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        if L < 8: continue
        dx, dz = b[0] - a[0], b[1] - a[1]; cuts = []
        for gx in range(int(min(a[0], b[0]) // 50) - 1, int(max(a[0], b[0]) // 50) + 2):
            for gz in range(int(min(a[1], b[1]) // 50) - 1, int(max(a[1], b[1]) // 50) + 2):
                for p in grid.get((gx, gz), []):
                    tt = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (L * L)
                    if 0 < tt < 1 and tt * L > 6 and (1 - tt) * L > 6 and abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / L < 3: cuts.append((tt, p))
        seq = [a] + [p for _, p in sorted(cuts)] + [b]
        for p0, p1 in zip(seq, seq[1:]):
            l = math.hypot(p1[0] - p0[0], p1[1] - p0[1]); n = max(1, math.ceil(l / 600))
            for k in range(n):
                q0 = (p0[0] + (p1[0] - p0[0]) * k / n, p0[1] + (p1[1] - p0[1]) * k / n); q1 = (p0[0] + (p1[0] - p0[0]) * (k + 1) / n, p0[1] + (p1[1] - p0[1]) * (k + 1) / n)
                if math.hypot(q1[0] - q0[0], q1[1] - q0[1]) >= 8:
                    out.append(dict(prefab=pf, nombre=e["tags"].get("ref", ""), x1=round(q0[0], 1), z1=round(q0[1], 1), x2=round(q1[0], 1), z2=round(q1[1], 1)))
orden = {"Highway Twoway - 2 lanes": 0, "Medium Road": 1, "Small Road": 2, "Gravel Road": 3}
out.sort(key=lambda s: orden[s["prefab"]])
json.dump(out, open(os.path.join(ROOT, "data", "cs2", "rutas.json"), "w", encoding="utf-8"), ensure_ascii=False)
from collections import Counter
print(len(out), Counter(s["prefab"] for s in out), round(sum(math.hypot(s["x2"] - s["x1"], s["z2"] - s["z1"]) for s in out) / 1000, 1), "km")
h = [s for s in out if s["prefab"].startswith("Highway")]
ends = [(s["x1"], s["z1"]) for s in h] + [(s["x2"], s["z2"]) for s in h]
print("RN226 cerca del borde:", sorted({(round(x), round(z)) for x, z in ends if max(abs(x), abs(z)) > 6500}))
