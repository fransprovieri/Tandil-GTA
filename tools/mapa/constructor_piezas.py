# Piezas para el constructor del mapa (constructor.html): la ciudad real pasada a una grilla de manzanas CUADRADAS.
# Cada manzana real (entre dos calles reales consecutivas, por eje de la cuadrícula) se lleva a una celda cuadrada:
# un estiramiento por eje de pocos % por manzana, así todas las calles quedan sobre las líneas de la grilla y las
# piezas calzan solas al moverlas de a celdas enteras. Las diagonales (Arturo Illia, Alvear) siguen casi derechas.
# Sale public/data/constructor/piezas.json + <id>.jpg (imagen de la pieza en espacio de celdas).
# Uso: python -I "F:\Tandil GTA\tools\mapa\constructor_piezas.py"
import json, math, os
import numpy as np
from PIL import Image, ImageDraw

ROOT = r"F:\Tandil GTA"
OUT = os.path.join(ROOT, "public", "data", "constructor"); os.makedirs(OUT, exist_ok=True)
GA = 0.443; CA, SA = math.cos(GA), math.sin(GA)
P = 146.0                 # ritmo real de las cuadras
PX = 128                  # píxeles por celda en las imágenes

rasgos = json.load(open(os.path.join(ROOT, "public", "data", "terreno", "rasgos.json"), encoding="utf-8"))
osm = json.load(open(os.path.join(ROOT, "data", "terreno", "osm-raw.json"), encoding="utf-8"))["elements"]
mapj = json.load(open(os.path.join(ROOT, "public", "data", "map.json"), encoding="utf-8")); o = mapj["origin"]
meta = json.load(open(os.path.join(ROOT, "public", "data", "terreno", "altura.json")))
H = np.fromfile(os.path.join(ROOT, "public", "data", "terreno", "altura.bin"), np.uint16).reshape(meta["ny"], meta["nx"]).astype(np.float32) / 10 + meta["min"]
R = 6378137.0
def xy(p): return ((p["lon"] - o["lon"]) * math.pi / 180 * R * math.cos(o["lat"] * math.pi / 180), (p["lat"] - o["lat"]) * math.pi / 180 * R)
def uv(p): return (p[0] * CA + p[1] * SA, -p[0] * SA + p[1] * CA)

# ---------------------------------------------------------------- calles reales de la cuadrícula, por eje
segs = []
for e in rasgos["calles"]:
    if e["ancho"] < 6: continue
    Q = [uv(q) for q in e["pts"]]
    for a, b in zip(Q, Q[1:]):
        du, dv = b[0] - a[0], b[1] - a[1]; Ln = math.hypot(du, dv)
        if Ln >= 25: segs.append(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, du / Ln, dv / Ln, Ln))
def lines(axis, lo, hi, olo, ohi, force):
    pts = [((m[0] if axis == "u" else m[1]), m[4]) for m in segs
           if (abs(m[2]) < 0.1 if axis == "u" else abs(m[3]) < 0.1) and olo <= (m[1] if axis == "u" else m[0]) <= ohi]
    pts.sort(); cl = []
    for x, w in pts:
        if cl and x - cl[-1][-1][0] < 25: cl[-1].append((x, w))
        else: cl.append([(x, w)])
    cand = [(sum(x * w for x, w in c) / sum(w for x, w in c), sum(w for x, w in c)) for c in cl]
    cand = [c for c in cand if c[1] > 150 and lo <= c[0] <= hi]
    keep = sorted(force)
    if not keep and cand: keep = [max(cand, key=lambda c: c[1])[0]]
    for x, w in sorted(cand, key=lambda c: -c[1]):     # las más largas primero; nada a menos de 110 m de otra
        if all(abs(x - k) >= 110 for k in keep): keep.append(x)
    keep.sort()
    out = [keep[0]]
    for x in keep[1:]:                                   # huecos sin calle (parque, lago): calles virtuales cada P
        gap = x - out[-1]; n = max(1, round(gap / P))
        for k in range(1, n): out.append(out[-1] + gap / n * 1)
        out.append(x)
    # extender a los dos lados
    while out[0] > lo - 2 * P: out.insert(0, out[0] - P)
    while out[-1] < hi + 2 * P: out.append(out[-1] + P)
    while out[0] > -4000: out.insert(0, out[0] - P)
    while out[-1] < 4000: out.append(out[-1] + P)
    return out
U_IN = [-411.6, -267.5, -125.6, -8.9, 121.7, 264.7, 406.9]          # calles del centro (las del juego)
V_IN = [-379.2, -236.9, -89.6, 78.4, 224.5, 367.8]
UL = lines("u", -950, 600, -2500, 500, U_IN)
VL = lines("v", -2500, 450, -950, 600, V_IN + [-673.3, -524.3])
# la celda 0 de cada eje es la manzana de la Plaza Independencia
i0 = max(i for i, x in enumerate(UL) if x <= 0); j0 = max(j for j, y in enumerate(VL) if y <= 0)
def to_cell(arr, z, x):  # real -> celda (float, lineal dentro de cada manzana)
    k = np.clip(np.searchsorted(arr, x) - 1, 0, len(arr) - 2)
    a, b = np.asarray(arr)[k], np.asarray(arr)[k + 1]
    return k - z + (x - a) / (b - a)
def from_cell(arr, z, c):
    k = np.clip(np.floor(c + z).astype(int), 0, len(arr) - 2)
    a, b = np.asarray(arr)[k], np.asarray(arr)[k + 1]
    return a + (c + z - k) * (b - a)

# ---------------------------------------------------------------- render real (1 m/px) de una zona
edificios = [[uv(xy(q)) for q in e["geometry"]] for e in osm if e.get("tags", {}).get("building") and "geometry" in e]
edificios += [[uv(q) for q in b["poly"]] for b in mapj["buildings"]]
rieles = [[uv(xy(q)) for q in e["geometry"]] for e in osm if e.get("tags", {}).get("railway") in ("rail", "siding", "yard", "spur") and "geometry" in e]
def altura(u, v):
    x, y = u * CA - v * SA, u * SA + v * CA
    fi, fj = (x - meta["x0"]) / meta["cell"], (y - meta["y0"]) / meta["cell"]
    i, j = np.clip(fi.astype(int), 0, meta["nx"] - 2), np.clip(fj.astype(int), 0, meta["ny"] - 2)
    a, b = fi - i, fj - j
    return H[j, i] * (1 - a) * (1 - b) + H[j, i + 1] * a * (1 - b) + H[j + 1, i] * (1 - a) * b + H[j + 1, i + 1] * a * b
def render_real(u0, u1, v0, v1):
    W, Hh = int(u1 - u0), int(v1 - v0)
    U, V = np.meshgrid(u0 + np.arange(W) + 0.5, v1 - np.arange(Hh) - 0.5)
    h = altura(U, V)
    dx, dy = np.gradient(h, axis=1), np.gradient(-h, axis=0)
    sh = np.clip(0.8 + (-dx * 0.6 + dy * 0.6) * 0.9, 0.45, 1.15)
    t = np.clip((h - 170) / 120, 0, 1)
    base = np.stack([0.50 + 0.30 * t, 0.62 + 0.12 * t, 0.36 + 0.22 * t], -1) * sh[..., None]
    img = Image.fromarray((np.clip(base, 0, 1) * 255).astype(np.uint8)); d = ImageDraw.Draw(img, "RGBA")
    Pp = lambda q: (q[0] - u0, v1 - q[1])
    for e in rasgos["parques"]: d.polygon([Pp(uv(q)) for q in e["pts"]], fill=(90, 150, 70, 70))
    for e in rasgos["bosques"]: d.polygon([Pp(uv(q)) for q in e["pts"]], fill=(40, 100, 40, 100))
    for e in rasgos["agua"]: d.polygon([Pp(uv(q)) for q in e["pts"]], fill=(60, 120, 170, 255))
    for e in sorted(rasgos["calles"], key=lambda e: e["ancho"]):
        big = e["ancho"] > 2
        d.line([Pp(uv(q)) for q in e["pts"]], fill=(78, 74, 68, 255) if big else (235, 225, 200, 255), width=int(e["ancho"] * 1.5) if big else 2)
    for pts in edificios:
        q = [Pp(a) for a in pts]
        if -60 < q[0][0] < W + 60 and -60 < q[0][1] < Hh + 60: d.polygon(q, fill=(226, 214, 196, 255), outline=(120, 110, 100, 255))
    for e in rasgos["diques"]: d.line([Pp(uv(q)) for q in e["pts"]], fill=(175, 60, 55, 255), width=5)
    for g in rieles:
        d.line([Pp(a) for a in g], fill=(70, 55, 45, 255), width=5); d.line([Pp(a) for a in g], fill=(185, 175, 160, 255), width=1)
    return np.asarray(img)

# ---------------------------------------------------------------- piezas
# contorno en m reales (u, v): lo marcado en la referencia (Plaza Moreno + Av. Arturo Illia + parque + castillo + dique + lago)
PARQUE = [(-267.5, -524.3), (-125.6, -524.3), (-125.6, -673.3), (-267.5, -673.3), (-267.5, -1600), (114, -1651), (-28, -1889),
          (-205, -2424), (-636, -2406), (-522, -2179), (-453, -2034), (-590, -1695), (-694, -1287), (-774, -1225), (-843, -1162),
          (-843, -980), (-575, -975), (-500, -900), (-430, -673.3), (-267.5, -673.3)]
# caminos que se marcan bien en el mapa y se mueven con la pieza: la vuelta al lago y las conexiones (m reales u, v)
CAMINOS_PARQUE = [
    ("Avenida Alvear", lambda u, v: v < -1380), ("Avenida Saavedra Lamas", None), ("Avenida Doctor Osvaldo Zarini", None),
    ("Avenida Don Bosco", lambda u, v: v > -2700), ("Larrea", lambda u, v: u < 125), ("Azcuénaga", lambda u, v: v < -1530),
    ("Avenida López de Osornio", None), ("Paso de los Andes", None), ("Dorrego", lambda u, v: v > -1700), ("Suecia", None),
]
def caminos(lista):
    out = []
    for nombre, ok in lista:
        for e in rasgos["calles"]:
            if e["nombre"] != nombre: continue
            run = []
            for q in e["pts"]:
                a, b = uv(q)
                if ok is None or ok(a, b): run.append((a, b))
                else:
                    if len(run) >= 2: out.append(run)
                    run = []
            if len(run) >= 2: out.append(run)
    return out
PIEZAS = [
    dict(id="centro", nombre="Centro y Plaza Independencia", poly=[(U_IN[0], V_IN[0]), (U_IN[-1], V_IN[0]), (U_IN[-1], V_IN[-1]), (U_IN[0], V_IN[-1])]),
    dict(id="parque", nombre="Plaza Moreno, Parque y Dique", poly=PARQUE),   # (las calles del lago se dibujan a mano con la herramienta Curva)
    # contornos marcados en las capturas (por calles reales, m reales u, v); cada uno con la grilla de su barrio
    dict(id="calvario", nombre="Monte Calvario", local=True, nota="cerro con el vía crucis; Payró, Paraguay, Mons. de Andrea",
         poly=[(-1490, 813), (-1129, 813), (-1129, 365), (-1559, 365), (-1790, 435), (-1780, 600), (-1620, 665), (-1490, 665)]),
    dict(id="estacion", nombre="Estación de tren", local=True, nota="playa de vías entre Av. del Valle y Machado, de Alem a Moreno",
         poly=[(407, 1685), (1580, 1685), (1580, 1836), (407, 1836)]),
    # Cerrito y Origen: sólo el núcleo (el cerro con sus caminos), 3 x 3 manzanas; lo de alrededor es barrio común
    dict(id="cerrito", nombre="Parque El Cerrito", local=True, version=2, antes=[5, -8], nota="núcleo del cerro del Libertador (3x3)",
         poly=[(860, -1258), (1286, -1258), (1286, -824), (860, -824)]),
    dict(id="origen", nombre="Parque del Origen", local=True, version=2, antes=[8, -15], nota="núcleo: anfiteatro y loma (3x3)",
         poly=[(1285, -1983), (1718, -1983), (1718, -1545), (1285, -1545)]),
    dict(id="hospital", nombre="Hospital Ramón Santamarina", local=True, nota="hospital y Plaza José Santamarina; Arana, Pellegrini, 9 de Julio, Av. Colón",
         poly=[(266, 1251), (712, 1251), (712, 1540), (266, 1540)]),
]
# ---------------------------------------------------------------- vector de cada pieza
def adentro(pt, poly):
    x, y = pt; c = False
    for i in range(len(poly)):
        (x1, y1), (x2, y2) = poly[i], poly[i - 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
    return c
def borde_dist(pt, poly):
    best = 1e9
    for i in range(len(poly)):
        (x1, y1), (x2, y2) = poly[i - 1], poly[i]; dx, dy = x2 - x1, y2 - y1; l = dx * dx + dy * dy or 1
        t = max(0, min(1, ((pt[0] - x1) * dx + (pt[1] - y1) * dy) / l)); best = min(best, math.hypot(pt[0] - x1 - t * dx, pt[1] - y1 - t * dy))
    return best
def recortar(run, poly):
    """partes de la polilínea que quedan dentro del contorno (cortadas justo en el borde)"""
    outs, cur = [], []
    for a, b in zip(run, run[1:]):
        ts = [0.0, 1.0]
        for i in range(len(poly)):
            (x1, y1), (x2, y2) = poly[i - 1], poly[i]
            dx, dy, ex, ey = b[0] - a[0], b[1] - a[1], x2 - x1, y2 - y1
            den = dx * ey - dy * ex
            if abs(den) < 1e-12: continue
            t = ((x1 - a[0]) * ey - (y1 - a[1]) * ex) / den; u = ((x1 - a[0]) * dy - (y1 - a[1]) * dx) / den
            if 0 < t < 1 and 0 <= u <= 1: ts.append(t)
        ts.sort()
        for t0, t1 in zip(ts, ts[1:]):
            if t1 - t0 < 1e-9: continue
            m = (t0 + t1) / 2
            P0 = (a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0); P1 = (a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1)
            M = (a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m)
            if adentro(M, poly) or borde_dist(M, poly) < 20:   # las calles que van justo por el borde también entran
                if cur and abs(cur[-1][0] - P0[0]) < 1e-6 and abs(cur[-1][1] - P0[1]) < 1e-6: cur.append(P1)
                else:
                    if len(cur) >= 2: outs.append(cur)
                    cur = [P0, P1]
            else:
                if len(cur) >= 2: outs.append(cur)
                cur = []
    if len(cur) >= 2: outs.append(cur)
    return outs
def exportar_vector(p, mu, mv, c0, r0):
    poly = p["poly"]; us_, vs_ = [q[0] for q in poly], [q[1] for q in poly]
    bb = (min(us_) - 50, max(us_) + 50, min(vs_) - 50, max(vs_) + 50)
    T = lambda pts: [[round(float(to_cell(*mu, np.array(a))) - c0, 4), round(float(to_cell(*mv, np.array(b))) - r0, 4)] for a, b in pts]
    cerca = lambda pts: any(bb[0] < a < bb[1] and bb[2] < b < bb[3] for a, b in pts)
    calles, senderos = [], []
    for e in rasgos["calles"]:
        Q = [uv(q) for q in e["pts"]]
        if not cerca(Q): continue
        for run in recortar(Q, poly):
            (calles if e["ancho"] >= 4 else senderos).append(dict(tipo=e["tipo"], ancho=e["ancho"], nombre=e["nombre"], pts=T(run)))
    agua = [T([uv(q) for q in e["pts"]]) for e in rasgos["agua"] if cerca([uv(q) for q in e["pts"]])]
    verdes = [T([uv(q) for q in e["pts"]]) for k in ("parques", "bosques") for e in rasgos[k] if cerca([uv(q) for q in e["pts"]])]
    diques = [T([uv(q) for q in e["pts"]]) for e in rasgos["diques"] if cerca([uv(q) for q in e["pts"]])]
    eds = [T(pts) for pts in edificios if adentro(pts[0], poly)]
    vias = [T(run) for g in rieles for run in recortar(g, poly)]
    json.dump(dict(id=p["id"], calles=calles, senderos=senderos, agua=agua, verdes=verdes, diques=diques, edificios=eds, vias=vias),
              open(os.path.join(OUT, p["id"] + ".json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("  vector", p["id"], len(calles), "calles", len(eds), "edificios")

defs, mapeo = [], {"global": dict(u=[round(float(x), 2) for x in UL], zu=int(i0), v=[round(float(x), 2) for x in VL], zv=int(j0))}
for p in PIEZAS:
    if p.get("local"):   # otro barrio: sus calles definen su propia grilla; arranca donde caería en la del centro
        us_, vs_ = [q[0] for q in p["poly"]], [q[1] for q in p["poly"]]
        u0_, u1_, v0_, v1_ = min(us_), max(us_), min(vs_), max(vs_)
        ULl = lines("u", u0_ - 300, u1_ + 300, v0_ - 300, v1_ + 300, []); VLl = lines("v", v0_ - 300, v1_ + 300, u0_ - 300, u1_ + 300, [])
        iL = int(np.argmin(np.abs(np.asarray(ULl) - u0_))); jL = int(np.argmin(np.abs(np.asarray(VLl) - v0_)))
        gc, gr = int(round(float(to_cell(UL, i0, np.array(ULl[iL]))))), int(round(float(to_cell(VL, j0, np.array(VLl[jL])))))
        mu = (ULl, iL - gc); mv = (VLl, jL - gr)
        sn = lambda arr, t: (lambda c: c if abs(c - t) < 35 else t)(min(arr, key=lambda a: abs(a - t)))   # vértices a la calle más cercana
        p["poly"] = [(sn(ULl, a), sn(VLl, b)) for a, b in p["poly"]]
    else:
        mu, mv = (UL, i0), (VL, j0)
    us, vs = [a for a, b in p["poly"]], [b for a, b in p["poly"]]
    cu = to_cell(*mu, np.array(us)); cv = to_cell(*mv, np.array(vs))
    tol = 0.12 if p.get("local") else 1e-6   # (el centro y el parque quedan como estaban: ya hay diseños guardados con ellos)
    c0, c1 = int(np.floor(cu.min() + tol)), int(np.ceil(cu.max() - tol)); r0, r1 = int(np.floor(cv.min() + tol)), int(np.ceil(cv.max() - tol))
    ru0, ru1 = float(from_cell(*mu, np.array(c0))) - 40, float(from_cell(*mu, np.array(c1))) + 40
    rv0, rv1 = float(from_cell(*mv, np.array(r0))) - 40, float(from_cell(*mv, np.array(r1))) + 40
    real = render_real(ru0, ru1, rv0, rv1)
    W, Hh = (c1 - c0) * PX, (r1 - r0) * PX
    gx = c0 + (np.arange(W) + 0.5) / PX; gy = r1 - (np.arange(Hh) + 0.5) / PX
    U = from_cell(*mu, gx); V = from_cell(*mv, gy)
    xi = np.clip((U - ru0).astype(int), 0, real.shape[1] - 1); yi = np.clip((rv1 - V).astype(int), 0, real.shape[0] - 1)
    im = real[yi[:, None], xi[None, :]]
    # fuera del contorno: transparente
    mask = Image.new("L", (W, Hh), 0)
    ImageDraw.Draw(mask).polygon([((a - c0) * PX, (r1 - b) * PX) for a, b in zip(cu, cv)], fill=255)
    out = Image.fromarray(im).convert("RGBA"); out.putalpha(mask)
    out.save(os.path.join(OUT, p["id"] + ".png"), optimize=True)
    # vector de la pieza (para la red de calles y el mapa 3D): todo en celdas locales de la pieza
    exportar_vector(p, mu, mv, c0, r0)
    defs.append(dict(id=p["id"], nombre=p["nombre"], nota=p.get("nota", ""), celda=[c0, r0], ancho=c1 - c0, alto=r1 - r0,
                     version=p.get("version", 1), celdaAntes=p.get("antes"),
                     real_m=[round(max(us) - min(us)), round(max(vs) - min(vs))],
                     caminos=[[[round(float(to_cell(*mu, np.array(a))) - c0, 3), round(float(to_cell(*mv, np.array(b))) - r0, 3)] for a, b in run] for run in p.get("caminos", [])],
                     contorno=[[round(float(a) - c0, 3), round(float(b) - r0, 3)] for a, b in zip(cu, cv)], img=p["id"] + ".png"))
    print(p["id"], "celdas", c1 - c0, "x", r1 - r0, "desde", (c0, r0))
    # cómo se pasa de celda a metros reales en esta pieza (para el terreno de CS2: tools/cs2/terreno_diseno.py)
    mapeo[p["id"]] = dict(u=[round(float(x), 2) for x in mu[0]], zu=int(mu[1]), v=[round(float(x), 2) for x in mv[0]], zv=int(mv[1]), celda=[c0, r0])
json.dump(dict(paso=round(0.8 * P, 1), px=PX, piezas=defs, nota="celdas: x a lo largo de Pinto, y a lo largo de Chacabuco; celda (0,0) = manzana de la Plaza Independencia"),
          open(os.path.join(OUT, "piezas.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
json.dump(mapeo, open(os.path.join(ROOT, "data", "mapa", "mapeo_piezas.json"), "w", encoding="utf-8"))
print("lineas u", [round(x) for x in UL]); print("lineas v", [round(y) for y in VL])
