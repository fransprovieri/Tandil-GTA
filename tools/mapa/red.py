# Red de calles del mapa a partir del diseño del constructor (data/mapa/constructor.json):
#  1) junta TODAS las calles en una sola red: las de la grilla (entre manzanas y plazas, menos los tramos sacados y
#     lo que queda dentro de las piezas), las que dibujaste (rectas y curvas) y las calles reales de cada pieza;
#  2) la corta en cada cruce (grafo plano: esquinas + tramos);
#  3) las manzanas son las áreas encerradas entre calles (caras del grafo) y cada una toma su tipo de lo que pintaste
#     (ciudad con zona, plaza, campo, sierra) o, dentro de una pieza, de lo real (parque, agua, manzana);
#  4) dibuja el mapa con el estilo de los mapas de GTA (calles blancas, manzanas grises, verdes, agua).
# Sale public/data/red/red.json y data/mapa/red.png.
# Uso: python -I "F:\Tandil GTA\tools\mapa\red.py" [diseño.json]
import json, math, os, sys, random
from PIL import Image, ImageDraw, ImageFont

ROOT = r"F:\Tandil GTA"
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "data", "mapa", "constructor.json")
D = json.load(open(SRC, encoding="utf-8"))
PZ = json.load(open(os.path.join(ROOT, "public", "data", "constructor", "piezas.json"), encoding="utf-8"))
PASO = PZ["paso"]
defs = {d["id"]: d for d in PZ["piezas"]}
vec = {k: json.load(open(os.path.join(ROOT, "public", "data", "constructor", k + ".json"), encoding="utf-8")) for k in defs}
off = {k: (D["pieces"][k]["x"], D["pieces"][k]["y"]) for k in defs if k in D["pieces"]}
G = lambda k, pts: [(a + off[k][0], b + off[k][1]) for a, b in pts]
outlines = {k: G(k, defs[k]["contorno"]) for k in off}

def inpoly(x, y, poly):
    c = False
    for i in range(len(poly)):
        (x1, y1), (x2, y2) = poly[i], poly[i - 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
    return c
def segdist(x, y, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]; l = dx * dx + dy * dy or 1
    t = max(0, min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l))
    return math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)
def catmull(P):
    if len(P) < 3: return P
    out = []
    for k in range(len(P) - 1):
        p0, p1, p2, p3 = P[max(0, k - 1)], P[k], P[k + 1], P[min(len(P) - 1, k + 2)]
        for s in range(10):
            t = s / 10; t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3) for c in (0, 1)))
    out.append(tuple(P[-1])); return out

# ---------------------------------------------------------------- 1) calles (en celdas; ancho en m)
segs = []   # (a, b, ancho_m, clase)
def add_run(pts, w, clase):
    for a, b in zip(pts, pts[1:]):
        if math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-4: segs.append((tuple(a), tuple(b), w, clase))
pieza_segs = []
for k in off:
    for c in vec[k]["calles"]:
        pts = G(k, c["pts"]); w = max(9.0, c["ancho"] * 1.6)
        add_run(pts, w, "avenida" if c["tipo"] in ("primary", "secondary", "trunk") else "calle")
        pieza_segs += list(zip(pts, pts[1:]))
dib_segs = []
for r in D.get("roads", []):
    pts = catmull([tuple(q) for q in r["pts"]]) if r.get("curve") else [tuple(q) for q in r["pts"]]
    w = 22 if r["type"] == "avenida" else 10
    add_run(pts, w, r["type"]); dib_segs += list(zip(pts, pts[1:]))

manz, plaz = set(D.get("manzanas", [])), set(D.get("plazas", []))
camp, sier = set(D.get("campos", [])), set(D.get("sierras", []))
ciudad = manz | plaz
cerr = set(D.get("cerradas", []))
key = lambda i, j: f"{i},{j}"
def en_pieza(x, y): return next((k for k, o in outlines.items() if inpoly(x, y, o)), None)
def cerca_de(x, y, lista, d):
    return any(segdist(x, y, a, b) < d for a, b in lista)
# índice espacial rápido para "cerca de calles de pieza / dibujadas"
def indice(lista):
    idx = {}
    for a, b in lista:
        for gx in range(math.floor(min(a[0], b[0])) - 1, math.floor(max(a[0], b[0])) + 2):
            for gy in range(math.floor(min(a[1], b[1])) - 1, math.floor(max(a[1], b[1])) + 2):
                idx.setdefault((gx, gy), []).append((a, b))
    return idx
I_p, I_d = indice(pieza_segs), indice(dib_segs)
near = lambda I, x, y, d: cerca_de(x, y, I.get((math.floor(x), math.floor(y)), []), d)
cells = [tuple(map(int, k.split(","))) for k in ciudad]
if cells:
    i0, i1 = min(c[0] for c in cells) - 1, max(c[0] for c in cells) + 2
    j0, j1 = min(c[1] for c in cells) - 1, max(c[1] for c in cells) + 2
else: i0 = i1 = j0 = j1 = 0
N = 8
for i in range(i0, i1 + 1):
    for j in range(j0, j1 + 1):
        for t, A, B, a, b in (("v", key(i - 1, j), key(i, j), (i, j), (i, j + 1)), ("h", key(i, j - 1), key(i, j), (i, j), (i + 1, j))):
            if not (A in ciudad or B in ciudad) or f"{t},{i},{j}" in cerr: continue
            # el tramo se parte en pedacitos: afuera de las piezas y sin pisar calles de pieza o dibujadas que van por ahí
            run = []
            for s in range(N):
                p0 = (a[0] + (b[0] - a[0]) * s / N, a[1] + (b[1] - a[1]) * s / N); p1 = (a[0] + (b[0] - a[0]) * (s + 1) / N, a[1] + (b[1] - a[1]) * (s + 1) / N)
                mx, my = (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2
                ok = not en_pieza(mx, my) and not near(I_p, mx, my, 0.1) and not near(I_d, mx, my, 0.06)
                if ok:
                    if run and run[-1] == p0: run.append(p1)
                    else:
                        if len(run) >= 2: add_run(run, 10, "grilla")
                        run = [p0, p1]
                else:
                    if len(run) >= 2: add_run(run, 10, "grilla")
                    run = []
            if len(run) >= 2: add_run(run, 10, "grilla")
print("tramos de calle", len(segs))

# ---------------------------------------------------------------- 2) grafo plano: cortar en cada cruce y unir esquinas
cuts = [[0.0, 1.0] for _ in segs]
buck = {}
for n, (a, b, w, c) in enumerate(segs):
    for gx in range(math.floor(min(a[0], b[0]) * 2), math.floor(max(a[0], b[0]) * 2) + 1):
        for gy in range(math.floor(min(a[1], b[1]) * 2), math.floor(max(a[1], b[1]) * 2) + 1):
            buck.setdefault((gx, gy), []).append(n)
done = set()
for lst in buck.values():
    for x in range(len(lst)):
        for y in range(x + 1, len(lst)):
            m, n = lst[x], lst[y]
            if (m, n) in done: continue
            done.add((m, n))
            (a, b, *_), (c, d, *_) = segs[m], segs[n]
            r = (b[0] - a[0], b[1] - a[1]); s = (d[0] - c[0], d[1] - c[1]); den = r[0] * s[1] - r[1] * s[0]
            if abs(den) < 1e-10: continue
            t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den; u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den
            e = 1e-7
            if -e <= t <= 1 + e and -e <= u <= 1 + e:
                cuts[m].append(min(1, max(0, t))); cuts[n].append(min(1, max(0, u)))
nodes, nidx = [], {}
TOL = 0.012   # ~1,4 m: puntas más cerca que esto son la misma esquina
def node(p):
    kx, ky = round(p[0] / TOL), round(p[1] / TOL)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for q in nidx.get((kx + dx, ky + dy), []):
                if math.hypot(nodes[q][0] - p[0], nodes[q][1] - p[1]) < TOL: return q
    nodes.append(p); nidx.setdefault((kx, ky), []).append(len(nodes) - 1); return len(nodes) - 1
edges = {}
for n, (a, b, w, c) in enumerate(segs):
    ts = sorted(set(round(t, 9) for t in cuts[n]))
    pts = [node((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) for t in ts]
    for u, v in zip(pts, pts[1:]):
        if u == v: continue
        k = (min(u, v), max(u, v))
        if k not in edges or edges[k][0] < w: edges[k] = (w, c)
print("esquinas", len(nodes), "tramos", len(edges))

# ---------------------------------------------------------------- 3) manzanas = caras del grafo
adj = {}
for (u, v) in edges: adj.setdefault(u, []).append(v); adj.setdefault(v, []).append(u)
ang = lambda u, v: math.atan2(nodes[v][1] - nodes[u][1], nodes[v][0] - nodes[u][0])
for u in adj: adj[u].sort(key=lambda v: ang(u, v))
pos = {u: {v: i for i, v in enumerate(vs)} for u, vs in adj.items()}
seen, faces = set(), []
for (a, b) in list(edges):
    for u, v in ((a, b), (b, a)):
        if (u, v) in seen: continue
        cyc, cu, cv = [], u, v
        while (cu, cv) not in seen and len(cyc) < 20000:
            seen.add((cu, cv)); cyc.append(cu)
            nb = adj[cv]; w = nb[(pos[cv][cu] - 1) % len(nb)]
            cu, cv = cv, w
        P = [nodes[q] for q in cyc]
        area = sum(P[i - 1][0] * P[i][1] - P[i][0] * P[i - 1][1] for i in range(len(P))) / 2
        if area > 1e-4: faces.append(P)
print("manzanas (caras)", len(faces))

def tipo_en(x, y):
    k = en_pieza(x, y)
    if k:
        o = off[k]; lx, ly = x - o[0], y - o[1]
        if any(inpoly(lx, ly, a) for a in vec[k]["agua"]): return ("agua", None)
        if any(inpoly(lx, ly, a) for a in vec[k]["verdes"]): return ("parque", None)
        return ("manzana" if k in ("centro", "hospital") else "tierra", "centro" if k == "centro" else None)
    c = key(math.floor(x), math.floor(y))
    if c in plaz: return ("parque", None)
    if c in manz: return ("manzana", D.get("zonas", {}).get(c, "barrio"))
    if c in camp: return ("campo", None)
    if c in sier: return ("sierra", None)
    return ("tierra", None)
random.seed(1)
caras = []
for P in faces:
    xs, ys = [p[0] for p in P], [p[1] for p in P]
    votos = {}
    for _ in range(60):
        x, y = random.uniform(min(xs), max(xs)), random.uniform(min(ys), max(ys))
        if inpoly(x, y, P):
            t = tipo_en(x, y); votos[t] = votos.get(t, 0) + 1
            if sum(votos.values()) >= 9: break
    t = max(votos, key=votos.get) if votos else ("tierra", None)
    # un punto de adentro de la manzana: el editor lo usa como "marca" del tipo (sobrevive a los cambios de calles)
    pin = None
    for _ in range(200):
        x, y = random.uniform(min(xs), max(xs)), random.uniform(min(ys), max(ys))
        if inpoly(x, y, P) and tipo_en(x, y) == t: pin = [round(x, 4), round(y, 4)]; break
    caras.append(dict(tipo=t[0], zona=t[1], pts=[[round(a, 4), round(b, 4)] for a, b in P], marca=pin))

os.makedirs(os.path.join(ROOT, "public", "data", "red"), exist_ok=True)
json.dump(dict(paso=PASO, nota="unidades: manzanas (celdas) del constructor", esquinas=[[round(a, 4), round(b, 4)] for a, b in nodes],
               tramos=[[u, v, w, c] for (u, v), (w, c) in edges.items()], manzanas=caras,
               deco=dict(agua=[G(k, a) for k in off for a in vec[k]["agua"]], edificios=[G(k, e) for k in off for e in vec[k]["edificios"]],
                         senderos=[G(k, x["pts"]) for k in off for x in vec[k]["senderos"]], vias=[G(k, g) for k in off for g in vec[k]["vias"]],
                         diques=[G(k, g) for k in off for g in vec[k]["diques"]],
                         nombres=[dict(t=defs[k]["nombre"], p=[sum(p[0] for p in o) / len(o), sum(p[1] for p in o) / len(o)]) for k, o in outlines.items()])),
          open(os.path.join(ROOT, "public", "data", "red", "red.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

# ---------------------------------------------------------------- 4) dibujo estilo mapa de GTA
COL = dict(tierra=(205, 226, 160), manzana=(214, 214, 214), parque=(160, 205, 110), campo=(226, 220, 160), sierra=(150, 190, 105),
           agua=(140, 196, 232), edificio=(190, 190, 190), calle=(255, 255, 255))
ZCOL = dict(centro=(200, 200, 202), barrio=(216, 216, 216), afueras=(226, 228, 218))
allx = [p[0] for p in nodes] + [p[0] for o in outlines.values() for p in o]; ally = [p[1] for p in nodes] + [p[1] for o in outlines.values() for p in o]
X0, X1, Y0, Y1 = min(allx) - 2, max(allx) + 2, min(ally) - 2, max(ally) + 2
SS = 2; PX = 60 * SS                      # píxeles por manzana (≈ 2 m por píxel al final)
W, H = int((X1 - X0) * PX), int((Y1 - Y0) * PX)
img = Image.new("RGB", (W, H), COL["tierra"]); d = ImageDraw.Draw(img)
T = lambda p: ((p[0] - X0) * PX, (Y1 - p[1]) * PX)
mpx = PX / PASO                           # píxeles por metro
for c in caras:
    col = ZCOL.get(c["zona"], COL["manzana"]) if c["tipo"] == "manzana" else COL[c["tipo"]]
    d.polygon([T(p) for p in c["pts"]], fill=col)
    if c["tipo"] == "campo":   # surcos
        xs, ys = [T(p)[0] for p in c["pts"]], [T(p)[1] for p in c["pts"]]
for k in off:
    for a in vec[k]["agua"]: d.polygon([T(p) for p in G(k, a)], fill=COL["agua"])
    for e in vec[k]["edificios"]: d.polygon([T(p) for p in G(k, e)], fill=COL["edificio"])
for k in off:   # senderos: líneas finitas
    for s in vec[k]["senderos"]: d.line([T(p) for p in G(k, s["pts"])], fill=(236, 230, 205), width=max(1, int(2 * mpx)))
for (u, v), (w, c) in sorted(edges.items(), key=lambda e: e[1][0]):   # calles blancas (las anchas encima)
    lw = max(2, int(w * mpx)); a, b = T(nodes[u]), T(nodes[v])
    d.line([a, b], fill=COL["calle"], width=lw)
    r = lw / 2; d.ellipse([a[0] - r, a[1] - r, a[0] + r, a[1] + r], fill=COL["calle"]); d.ellipse([b[0] - r, b[1] - r, b[0] + r, b[1] + r], fill=COL["calle"])
for k in off:
    for g in vec[k]["vias"]: d.line([T(p) for p in G(k, g)], fill=(120, 95, 80), width=max(2, int(4 * mpx)))
    for g in vec[k]["diques"]: d.line([T(p) for p in G(k, g)], fill=(150, 150, 150), width=max(2, int(6 * mpx)))
img = img.resize((W // SS, H // SS), Image.LANCZOS); d = ImageDraw.Draw(img)
try: F = ImageFont.truetype("arialbd.ttf", 16)
except OSError: F = ImageFont.load_default()
for k, o in outlines.items():
    cx, cy = sum(p[0] for p in o) / len(o), sum(p[1] for p in o) / len(o)
    x, y = (cx - X0) * PX / SS, (Y1 - cy) * PX / SS
    d.text((x, y), defs[k]["nombre"].upper(), fill=(90, 90, 90), font=F, anchor="mm", stroke_width=3, stroke_fill=(255, 255, 255))
os.makedirs(os.path.join(ROOT, "data", "mapa"), exist_ok=True)
img.save(os.path.join(ROOT, "data", "mapa", "red.png"), optimize=True)
from collections import Counter
print("mapa", img.size, Counter(c["tipo"] for c in caras))
