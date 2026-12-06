# Terreno de la CIUDAD DISEÑADA para el juego (ciudad.html): el mismo relieve que se armó para Cities: Skylines II
# (tools/cs2/terreno_diseno.py: cada pieza con su relieve real, relleno liso entre piezas, sierras alrededor),
# pasado a dos grillas de alturas para three.js:
#  - cerca: la ciudad y 600 m alrededor, cada CERCA m (malla del piso, colisión, calles y veredas apoyadas encima);
#  - lejos: 20 km de lado cada LEJOS m (las sierras de fondo).
# El agua del diseño (lago del dique, arroyos) queda cavada unos metros, con su nivel para poner el agua.
# Alturas en m del juego con la Plaza Independencia en 0. Coordenadas: x = celda x · paso (este), z = celda y · paso
# (norte); en three.js el norte es -z.
# Sale public/data/ciudad/terreno.json + cerca.bin + lejos.bin (float32, fila 0 = sur).
# Uso: python -I "F:\Tandil GTA\tools\mapa\ciudad_terreno.py"
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, r"F:\Tandil GTA\tools\cs2")
import terreno_diseno as T   # (sólo arma el relieve; no escribe las imágenes de CS2)

ROOT = r"F:\Tandil GTA"
OUT = os.path.join(ROOT, "public", "data", "ciudad"); os.makedirs(OUT, exist_ok=True)
CERCA, LEJOS, MARGEN, LADO_LEJOS = 8.0, 50.0, 600.0, 20000.0
SUAVE = 12.0        # m de suavizado del relieve (el dato satelital tiene ruido)
CAVA = 2.5          # m que se cava el agua
red, PASO = T.red, T.PASO

def suavizar(a, r):
    if r < 1: return a
    for _ in range(3):
        for ax in (0, 1):
            c = np.cumsum(np.pad(a, [(r, r) if k == ax else (0, 0) for k in (0, 1)], mode="edge"), axis=ax, dtype=np.float64)
            c = np.concatenate([np.zeros_like(np.take(c, [0], axis=ax)), c], axis=ax)
            a = ((np.take(c, range(2 * r + 1, c.shape[ax]), axis=ax) - np.take(c, range(0, c.shape[ax] - 2 * r - 1), axis=ax)) / (2 * r + 1)).astype(np.float32)
    return a
# Sierras más cerca (ajustes "sierras"): afuera del rectángulo de la ciudad (+ margen, que no se toca) el relieve real
# se ve con un zoom `acercar` desde el centro de la ciudad (cada punto toma la altura del que está `acercar` veces más
# lejos del centro): las sierras quedan más cerca, con su forma y su altura (más empinadas: no son realistas). Se
# mezcla de a poco en `transicion` m desde el borde (sin escalones ni ángulos).
SI = json.load(open(os.path.join(ROOT, "data", "mapa", "ajustes_ciudad.json"), encoding="utf-8")).get("sierras", {})
def grilla(x0, y0, nx, ny, paso):
    gx = x0 + np.arange(nx) * paso; gz = y0 + np.arange(ny) * paso
    GX, GZ = np.meshgrid(gx, gz)                 # fila 0 = sur
    H0 = T.altura_juego(GX, GZ).astype(np.float32)
    k = SI.get("acercar", 1.0)
    if k <= 1.0: return GX, GZ, H0
    m = SI.get("margen", 100.0)
    bx0, bx1 = min(xs) - m, max(xs) + m; bz0, bz1 = min(zs) - m, max(zs) + m
    qx, qz = np.clip(GX, bx0, bx1), np.clip(GZ, bz0, bz1)
    d = np.hypot(GX - qx, GZ - qz)
    if paso <= 20:   # grilla de cerca: la distancia al CONTORNO real de la ciudad (manzanas, plazas, calles), no a su rectángulo
        from scipy.ndimage import distance_transform_edt
        im = Image.new("L", (nx, ny), 0); dr = ImageDraw.Draw(im)
        px = lambda x, z: ((x - x0) / paso, (z - y0) / paso)
        for mz in json.load(open(os.path.join(OUT, "manzanas.json"), encoding="utf-8")): dr.polygon([px(*q) for q in mz["pts"]], fill=1)
        for a_, b_, w_, *_ in red["tramos"]:
            A, B = red["esquinas"][a_], red["esquinas"][b_]
            dr.line([px(A[0] * PASO, A[1] * PASO), px(B[0] * PASO, B[1] * PASO)], fill=1, width=max(1, int(w_ / paso) + 2))
        ciudad = np.asarray(im).astype(bool)
        d = np.maximum(distance_transform_edt(~ciudad) * paso - m, 0)
    # el relieve REAL de alrededor (no el de altura_juego: dentro del recuadro del diseño, entre las piezas, ese es
    # un relleno liso que aplastaba las sierras en un cuadrado alrededor de la ciudad)
    # zoom parejo desde el centro de la ciudad (misma escala en todas las direcciones): las sierras conservan su forma
    # (sólo más chicas y cerca); estirar sólo hacia afuera de cada lado del rectángulo las dejaba como un marco cuadrado
    cx, cz = (bx0 + bx1) / 2, (bz0 + bz1) / 2
    sx, sz = cx + (GX - cx) * k, cz + (GZ - cz) * k
    # (sólo el modelo de elevación de las sierras, de 30 m: el detallado de la ciudad termina en un borde recto y con
    # el zoom el empalme entre los dos se veía como una línea diagonal)
    U = T.from_cell(T.G["u"], T.G["zu"], sx / PASO); V = T.from_cell(T.G["v"], T.G["zv"], sz / PASO)
    hs, oks, borde = T.muestrear(T.mS, T.HS, U * T.CA - V * T.SA, U * T.SA + V * T.CA)
    # cerca del final de los datos (más allá todo es la altura mínima) el relieve baja de a poco: sin acantilado recto
    e = np.clip(borde / 5000.0, 0, 1) * oks; e = e * e * (3 - 2 * e)
    H1 = (T.BASE + (hs - T.HMIN) * e * T.VERT).astype(np.float32)
    # mismo suavizado (~100 m) en las dos grillas: si no, en la de cerca las sierras tienen más detalle y se nota el cuadrado
    # más altas (ajustes "sierras.exagerar"): lo que está por encima del nivel de la plaza se multiplica
    H1 = (cero + np.maximum(H1 - cero, 0) * SI.get("exagerar", 1.0) + np.minimum(H1 - cero, 0)).astype(np.float32)
    # cerros achicados (ajustes "sierras.achicar": [{p: [x, z] m del juego, r: m, factor}]): versión mini, con la altura
    # (sobre el nivel de la plaza) multiplicada por factor en el centro y de a poco hasta el borde del círculo
    for c_ in SI.get("achicar", []):
        t = np.clip(np.hypot(GX - c_["p"][0], GZ - c_["p"][1]) / c_["r"], 0, 1); t = t * t * (3 - 2 * t)
        f = c_["factor"] + (1 - c_["factor"]) * t
        H1 = (cero + (H1 - cero) * f).astype(np.float32)
    if paso <= 20: H1 = suavizar(H1, int(round(SI.get("suavizado", 40.0) / paso)))   # (la de lejos se suaviza después, a su paso)
    t = np.clip(d / SI.get("transicion", 400.0), 0, 1); w = t * t * t * (t * (t * 6 - 15) + 10)   # (smootherstep)
    return GX, GZ, (H0 * (1 - w) + H1 * w).astype(np.float32)

# altura 0 = la Plaza Independencia
pl = next(d["p"] for d in red["deco"]["nombres"] if d["t"].startswith("Centro"))
cero = float(T.altura_juego(np.array([pl[0] * PASO]), np.array([pl[1] * PASO]))[0])

xs = [p[0] * PASO for p in red["esquinas"]]; zs = [p[1] * PASO for p in red["esquinas"]]
# (bordes en múltiplos de 200 m: caen justo sobre puntos de la grilla de lejos, así las dos mallas empalman sin costura)
AL = 200.0
x0, x1 = math.floor((min(xs) - MARGEN) / AL) * AL, math.ceil((max(xs) + MARGEN) / AL) * AL
z0, z1 = math.floor((min(zs) - MARGEN) / AL) * AL, math.ceil((max(zs) + MARGEN) / AL) * AL
nx, ny = int((x1 - x0) / CERCA) + 1, int((z1 - z0) / CERCA) + 1
GX, GZ, H = grilla(x0, z0, nx, ny, CERCA)
H = suavizar(H - cero, max(1, int(round(SUAVE / CERCA))))
# aplastado del relieve sólo en algunas zonas (data/mapa/ajustes_ciudad.json "relieve.zonas", p. ej. el centro):
# ahí las alturas (respecto de la plaza) se multiplican por `factor`, y vuelven a la normal en `transicion` m
aj = json.load(open(os.path.join(ROOT, "data", "mapa", "ajustes_ciudad.json"), encoding="utf-8")).get("relieve", {})
def factor(X, Z):
    f = np.ones_like(X, dtype=np.float32)
    for zn in aj.get("zonas", []):
        x0a, z0a, x1a, z1a = [v * PASO for v in zn["rect"]]
        d = np.maximum.reduce([x0a - X, X - x1a, z0a - Z, Z - z1a, np.zeros_like(X)])
        t = np.clip(d / zn.get("transicion", 250.0), 0, 1); t = t * t * (3 - 2 * t)
        f = np.minimum(f, zn["factor"] + (1 - zn["factor"]) * t)
    return f
H = (H * factor(GX, GZ)).astype(np.float32)
for x0a, z0a, x1a, z1a in aj.get("aplanar", []):   # zonas planas (la plaza), con 25 m de transición
    X0, X1, Z0, Z1 = x0a * PASO, x1a * PASO, z0a * PASO, z1a * PASO
    M = (GX >= X0) & (GX <= X1) & (GZ >= Z0) & (GZ <= Z1)
    if not M.any(): continue
    nivel = float(H[M].mean())
    d = np.maximum.reduce([X0 - GX, GX - X1, Z0 - GZ, GZ - Z1, np.zeros_like(GX)])
    w = np.clip(1 - d / 25.0, 0, 1)
    H = (H * (1 - w) + nivel * w).astype(np.float32)
    print("plano a", round(nivel, 2), "m:", (x0a, z0a, x1a, z1a))
# Monte Calvario (ajustes "calvario"): la escalinata va en una rampa pareja que sólo sube (los escalones se
# dibujan encima en el juego) y arriba, en la cruz, y abajo, en la capilla, quedan explanadas planas
cal = json.load(open(os.path.join(ROOT, "data", "mapa", "ajustes_ciudad.json"), encoding="utf-8")).get("calvario")
def alt_en(x, z):
    i = np.clip(np.round((x - x0) / CERCA).astype(int), 0, nx - 1); j = np.clip(np.round((z - z0) / CERCA).astype(int), 0, ny - 1)
    return H[j, i]
def explanada(cx, cz, r, nivel, borde=12.0):
    global H
    w = np.clip(1 - (np.hypot(GX - cx, GZ - cz) - r) / borde, 0, 1)
    H = (H * (1 - w) + nivel * w).astype(np.float32)
if cal:
    (ax, az), (bx, bz) = [(p[0] * PASO, p[1] * PASO) for p in cal["escalinata"]]
    L = math.hypot(bx - ax, bz - az); ux, uz = (bx - ax) / L, (bz - az) / L
    s = np.arange(0, L + 2, 2.0)
    prof = alt_en(ax + ux * s, az + uz * s).astype(np.float64)
    prof = np.convolve(np.pad(prof, 5, mode="edge"), np.ones(11) / 11, mode="valid")   # suavizado ~20 m
    prof = np.maximum.accumulate(prof)                                                  # siempre sube
    t = (GX - ax) * ux + (GZ - az) * uz; d = np.abs(-(GX - ax) * uz + (GZ - az) * ux)
    medio = cal.get("ancho", 8) / 2 + 3
    w = np.clip(1 - (d - medio) / 10.0, 0, 1) * np.clip(1 - np.maximum(-t, t - L) / 10.0, 0, 1)
    H = (H * (1 - w) + np.interp(t, s, prof) * w).astype(np.float32)
    cx, cz = cal["cruz"][0] * PASO, cal["cruz"][1] * PASO
    explanada(cx, cz, 16, float(prof[-1]))
    kx, kz = cal["capilla"][0] * PASO, cal["capilla"][1] * PASO
    explanada(kx, kz, 13, float(alt_en(np.array([kx]), np.array([kz]))[0]))
    print("escalinata:", round(L), "m, de", round(prof[0], 1), "a", round(prof[-1], 1), "m")
# Lago del Fuerte (ajustes "lago"): islas (quedan en tierra firme dentro del agua) y, aguas abajo del dique, el
# terreno baja `alto` m (el pie del dique, con el estanque), volviendo a la altura normal en ~150 m
lago = json.load(open(os.path.join(ROOT, "data", "mapa", "ajustes_ciudad.json"), encoding="utf-8")).get("lago") or {}
def mascara(pts):
    im = Image.new("L", (nx, ny), 0); ImageDraw.Draw(im).polygon([((x - x0) / CERCA, (z - z0) / CERCA) for x, z in pts], fill=255)
    return np.asarray(im) > 0
islas = [[(q[0] * PASO, q[1] * PASO) for q in isla] for isla in lago.get("islas", [])]
MI = np.zeros((ny, nx), bool)
for isla in islas: MI |= mascara(isla)
dq = lago.get("dique")
if dq:
    P0 = [(q[0] * PASO, q[1] * PASO) for q in dq["pts"]]
    lagopts = [(q[0] * PASO, q[1] * PASO) for q in max(red["deco"]["agua"], key=len)]
    ML = mascara(lagopts); nivel_l = float(np.percentile(H[ML], 20))
    lx, lz = np.mean([p[0] for p in lagopts]), np.mean([p[1] for p in lagopts])
    dist = np.full(H.shape, 1e9); off = np.zeros(H.shape)
    for (ax_, az_), (bx_, bz_) in zip(P0, P0[1:]):
        Ls = math.hypot(bx_ - ax_, bz_ - az_); ux, uz = (bx_ - ax_) / Ls, (bz_ - az_) / Ls
        t = np.clip((GX - ax_) * ux + (GZ - az_) * uz, 0, Ls)
        dd = np.hypot(GX - ax_ - ux * t, GZ - az_ - uz * t); o = -(GX - ax_) * uz + (GZ - az_) * ux
        lado = -np.sign(-(lx - ax_) * uz + (lz - az_) * ux)   # aguas abajo = el lado opuesto al lago
        k = dd < dist; dist = np.where(k, dd, dist); off = np.where(k, o * lado, off)
    # parque al pie del dique: césped que baja hasta el muro (alto m bajo la cresta), sube parejo alejándose del dique
    # (`pendiente`) y hacia las dos puntas del muro (donde se apoya en las lomas); en el borde de la explanada se
    # empalma con el terreno de alrededor en ~45 m
    cum = np.concatenate([[0], np.cumsum([math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(P0, P0[1:])])]); Ltot = cum[-1]
    sa = np.zeros(H.shape); dist2 = np.full(H.shape, 1e9)
    for i, ((ax_, az_), (bx_, bz_)) in enumerate(zip(P0, P0[1:])):
        Ls = cum[i + 1] - cum[i]; ux, uz = (bx_ - ax_) / Ls, (bz_ - az_) / Ls
        t = (GX - ax_) * ux + (GZ - az_) * uz; tc = np.clip(t, 0, Ls)
        dd = np.hypot(GX - ax_ - ux * tc, GZ - az_ - uz * tc); k = dd < dist2
        dist2 = np.where(k, dd, dist2); sa = np.where(k, cum[i] + (t if i == 0 else tc) if len(P0) > 2 else cum[i] + t, sa)
        if i == len(P0) - 2: sa = np.where(k, cum[i] + t, sa)
    sm = lambda v: (lambda u: u * u * (3 - 2 * u))(np.clip(v, 0, 1))
    cresta = nivel_l + dq.get("sobre_agua", 2.6); pie = cresta - dq.get("alto", 13)
    punta = sm(1 - np.minimum(sa, Ltot - sa) / 70) * sm(1 - np.maximum(off - 12, 0) / 60)   # lomas de las puntas, pegadas al muro
    # piso casi plano hasta `llano` m del muro (el estanque, el arroyo y el camino del parque) y de ahí sube parejo
    # hasta la altura que el terreno tiene en el borde de la explanada (las calles de alrededor)
    llano = dq.get("llano", 95.0)
    piso = pie + dq.get("pendiente", 0.01) * np.maximum(off - 14, 0) + (cresta + 0.3 - pie) * punta
    expl = [(q[0] * PASO, q[1] * PASO) for q in dq["explanada"]]
    ME = mascara(expl)
    de = np.full(H.shape, 1e9)                                               # distancia al borde de la explanada (menos el muro)
    for (ax_, az_), (bx_, bz_) in zip(expl, expl[1:]):                      # (sin el lado del muro: va del último al primero)
        Ls = math.hypot(bx_ - ax_, bz_ - az_) or 1; ux, uz = (bx_ - ax_) / Ls, (bz_ - az_) / Ls
        tc = np.clip((GX - ax_) * ux + (GZ - az_) * uz, 0, Ls); de = np.minimum(de, np.hypot(GX - ax_ - ux * tc, GZ - az_ - uz * tc))
    fr = np.maximum(sm(np.where(off > llano, (off - llano) / np.maximum(off - llano + de, 1e-6), 0)), sm(1 - de / 60))
    meta_h = piso + (H - piso) * fr
    w = np.where(ME & (off > -1), sm(de / 16 + 0.3), 0)
    # cerca del muro (y debajo de él) manda la explanada aunque esté sobre el borde
    w = np.where(ME & (off > -1) & (dist < 20), 1.0, w)
    w = np.where(ML & (off < 2), 0.0, w)                                     # el lecho del lago no se toca
    H = (H * (1 - w) + meta_h * w).astype(np.float32)
    fondo = pie
    print("dique: pie a", round(fondo, 1), "m (lago a", round(nivel_l, 1), "m)")
# costa del lago (ajustes "lago.costa"): el relieve satelital mide la copa de los árboles, y el bosque de la orilla
# este queda más alto que el suelo real. Cerca del lago el terreno no pasa de nivel + `base` + `pendiente` · distancia
# a la orilla (hasta `hasta` m), que es como se ve en Street View: el camino de la orilla a pocos metros del agua.
costa = lago.get("costa")
if costa and lago.get("dique"):
    from scipy.ndimage import distance_transform_edt
    lagopts_ = [(q[0] * PASO, q[1] * PASO) for q in max(red["deco"]["agua"], key=len)]
    ML_ = mascara(lagopts_)
    nivel_l_ = float(np.percentile(H[ML_], 20))
    dist_ = distance_transform_edt(~ML_) * CERCA
    techo = nivel_l_ + costa.get("base", 1.5) + costa.get("pendiente", 0.1) * dist_
    zona_c = ML_ == False
    if costa.get("rect"):
        rx0, rz0, rx1, rz1 = [v * PASO for v in costa["rect"]]; zona_c &= (GX >= rx0) & (GX <= rx1) & (GZ >= rz0) & (GZ <= rz1)
    w_ = np.clip(1 - (dist_ - costa.get("hasta", 150)) / 60, 0, 1) * zona_c
    H = np.where(w_ > 0, np.minimum(H, H * (1 - w_) + np.minimum(H, techo) * w_), H).astype(np.float32)
    print("costa del lago: techo a", round(nivel_l_ + costa.get("base", 1.5), 1), "m en la orilla")
# playones (ajustes "lago.playones"): planos a la altura mediana de su terreno, empalmados en 20 m
for py in lago.get("playones", []):
    pts = [(q[0] * PASO, q[1] * PASO) for q in py["pts"]]; MP = mascara(pts)
    if MP.sum() < 1: continue
    nivel_p = float(np.median(H[MP]))
    de_ = np.full(H.shape, 1e9)
    for (ax_, az_), (bx_, bz_) in zip(pts, pts[1:] + pts[:1]):
        Ls = math.hypot(bx_ - ax_, bz_ - az_) or 1; ux, uz = (bx_ - ax_) / Ls, (bz_ - az_) / Ls
        tc = np.clip((GX - ax_) * ux + (GZ - az_) * uz, 0, Ls); de_ = np.minimum(de_, np.hypot(GX - ax_ - ux * tc, GZ - az_ - uz * tc))
    wp = np.where(MP, 1.0, np.clip(1 - de_ / 20, 0, 1)); wp = wp * wp * (3 - 2 * wp)
    H = (H * (1 - wp) + nivel_p * wp).astype(np.float32)
    print("playón plano a", round(nivel_p, 1), "m")
# cama de las calles: debajo de cada calle el terreno queda parejo de lado a lado (a la altura del eje) y se empalma
# en ~10 m, para que en las laderas el pasto no asome sobre el asfalto. Usa la red ajustada del juego
# (public/data/ciudad/red.json: correr antes tools/mapa/ciudad_manzanas.py)
rj = os.path.join(OUT, "red.json")
rr = json.load(open(rj, encoding="utf-8")) if os.path.exists(rj) else None
def cama(H, perfil_de, e0, e1, libre=None):
    """aplana el terreno bajo cada calle: hasta medio ancho + e0 m queda a la altura del eje (tomada de `perfil_de`)
    y se empalma con el terreno hasta medio ancho + e1 m. `libre` (bool) marca las celdas que no se tocan."""
    ER = [(p[0] * PASO, p[1] * PASO) for p in rr["esquinas"]]
    num = np.zeros(H.shape, np.float64); den = np.zeros(H.shape, np.float64)
    for a_, b_, w_, t_ in rr["tramos"]:
        (ax_, az_), (bx_, bz_) = ER[a_], ER[b_]; L_ = math.hypot(bx_ - ax_, bz_ - az_)
        if L_ < 0.5: continue
        r0, r1 = w_ / 2 + e0, w_ / 2 + e1
        i0 = max(0, int((min(ax_, bx_) - r1 - x0) / CERCA)); i1 = min(nx - 1, int((max(ax_, bx_) + r1 - x0) / CERCA) + 1)
        j0 = max(0, int((min(az_, bz_) - r1 - z0) / CERCA)); j1 = min(ny - 1, int((max(az_, bz_) + r1 - z0) / CERCA) + 1)
        if i1 <= i0 or j1 <= j0: continue
        gx_, gz_ = GX[j0:j1 + 1, i0:i1 + 1], GZ[j0:j1 + 1, i0:i1 + 1]
        ux, uz = (bx_ - ax_) / L_, (bz_ - az_) / L_
        t = np.clip((gx_ - ax_) * ux + (gz_ - az_) * uz, 0, L_)
        dd = np.hypot(gx_ - ax_ - ux * t, gz_ - az_ - uz * t)
        ss = np.linspace(0, L_, max(2, int(L_ / 6) + 1))
        ii = np.clip(np.round((ax_ + ux * ss - x0) / CERCA).astype(int), 0, nx - 1); jj = np.clip(np.round((az_ + uz * ss - z0) / CERCA).astype(int), 0, ny - 1)
        perfil_ = perfil_de[jj, ii].astype(np.float64)
        wgt = np.clip(1 - (dd - r0) / (r1 - r0), 0, 1); wgt = wgt * wgt * (3 - 2 * wgt)
        num[j0:j1 + 1, i0:i1 + 1] += wgt * np.interp(t, ss, perfil_); den[j0:j1 + 1, i0:i1 + 1] += wgt
    k_ = np.clip(den, 0, 1)
    if libre is not None: k_ = np.where(libre, 0, k_)
    meta_ = np.where(den > 0, num / np.maximum(den, 1e-9), H)
    return (H * (1 - k_) + meta_ * k_).astype(np.float32)
if rr:
    H = cama(H, H.copy(), 2, 12)
    H_calles = H.copy()   # (para la segunda pasada, después de cavar el agua)
    print("cama de calles:", len(rr["tramos"]), "tramos")
# agua: cavar y guardar su nivel
def barrancas(H, M, w, nivel):
    # alrededor de un espejo chico el terreno baja en pendiente hasta el agua (sólo cerca: hasta ~60 m del borde)
    wr = np.clip(suavizar(M.astype(np.float32), 3) * 3, 0, 1)
    tope = nivel - CAVA * w + (1 - wr) * 14
    return np.where(wr > 0.02, np.minimum(H, tope), H).astype(np.float32)
aguas = []
for poly in red["deco"]["agua"]:
    pts = [(q[0] * PASO, q[1] * PASO) for q in poly]
    M = mascara(pts) & ~MI
    if M.sum() < 3: continue
    nivel = float(np.percentile(H[M], 20))
    w = np.clip(suavizar(M.astype(np.float32), 1) * 2, 0, 1)
    if len(poly) < 60: H = barrancas(H, M, w, nivel)   # estanques: barrancas en pendiente
    else: H = np.where(w > 0, np.minimum(H, nivel - CAVA * w), H).astype(np.float32)
    mias = [isla for isla in islas if mascara(isla)[mascara(pts)].any()]
    for isla in mias:   # la isla: tierra 1,3 m sobre el agua, un poco abombada al medio
        Mi = mascara(isla).astype(np.float32)
        wi = np.clip(suavizar(Mi, 1) * 1.8 - 0.4, 0, 1)
        H = (H * (1 - wi) + (nivel + 1.3 + 3 * suavizar(Mi, 5)) * wi).astype(np.float32)
    aguas.append(dict(nivel=round(nivel - 0.4, 2), pts=[[round(x, 1), round(z, 1)] for x, z in pts],
                      islas=[[[round(x, 1), round(z, 1)] for x, z in isla] for isla in mias]))
    print("agua: nivel", round(nivel, 1), "m,", int(M.sum()), "celdas,", len(mias), "islas")
# canales de las zonas (public/data/ciudad/zonas/*.json "canales", de OSM): franja del ancho del canal
# alrededor de la línea, al nivel del espejo más cercano (el del camping: el lago)
def franja(pts, w):
    izq, der = [], []
    for i, (x, z) in enumerate(pts):
        a_ = pts[max(0, i - 1)]; b_ = pts[min(len(pts) - 1, i + 1)]
        dx, dz = b_[0] - a_[0], b_[1] - a_[1]; L_ = math.hypot(dx, dz) or 1
        nx_, nz_ = -dz / L_ * w / 2, dx / L_ * w / 2
        izq.append((x + nx_, z + nz_)); der.append((x - nx_, z - nz_))
    return izq + der[::-1]
zi_f = os.path.join(OUT, "zonas", "indice.json")
canales = [franja([(p[0] * PASO, p[1] * PASO) for p in c["pts"]], c["ancho"])
           for zn in (json.load(open(zi_f, encoding="utf-8"))["zonas"] if os.path.exists(zi_f) else [])
           for c in json.load(open(os.path.join(OUT, "zonas", zn + ".json"), encoding="utf-8")).get("canales", [])]
for pts in canales:
    M = mascara(pts) | mascara(pts)
    if M.sum() < 1 or not aguas: continue
    cx, cz = np.mean([p[0] for p in pts]), np.mean([p[1] for p in pts])
    cerca_ = min(aguas, key=lambda a: min(math.hypot(x - cx, z - cz) for x, z in a["pts"]))
    nivel = cerca_["nivel"] + 0.4
    w = np.clip(suavizar(M.astype(np.float32), 1) * 2, 0, 1)
    M2 = suavizar(M.astype(np.float32), 1) > 0.25
    H = np.where(M2, np.minimum(H, nivel - 1.0 - CAVA * w), barrancas(H, M, w, nivel)).astype(np.float32)
    aguas.append(dict(nivel=cerca_["nivel"], pts=[[round(x, 1), round(z, 1)] for x, z in pts], islas=[]))
    print("canal: nivel", round(nivel, 1), "m")
# arroyos (ajustes "lago.arroyos"): al nivel del espejo más cercano, cavados igual que el resto
for poly in lago.get("arroyos", []):
    pts = [(q[0] * PASO, q[1] * PASO) for q in poly]; M = mascara(pts)
    if M.sum() < 1 or not aguas: continue
    cx, cz = np.mean([p[0] for p in pts]), np.mean([p[1] for p in pts])
    cerca_ = min(aguas, key=lambda a: min(math.hypot(x - cx, z - cz) for x, z in a["pts"]))
    nivel = cerca_["nivel"] + 0.4
    w = np.clip(suavizar(M.astype(np.float32), 1) * 2, 0, 1)
    M2 = suavizar(M.astype(np.float32), 1) > 0.25   # (el cauce algo más ancho: la grilla es de 8 m)
    H = np.where(M2, np.minimum(H, nivel - 1.0 - CAVA * w), barrancas(H, M, w, nivel)).astype(np.float32)   # cauce y barrancas en pendiente
    aguas.append(dict(nivel=cerca_["nivel"], pts=[[round(x, 1), round(z, 1)] for x, z in pts], islas=[]))
    print("arroyo: nivel", round(nivel, 1), "m")
# segunda pasada de la cama: el agua (canales, estanques, barrancas) se cava después y le puede comer el borde a una
# calle de la orilla; se vuelve a aplanar el ancho de la calle, sin tocar las celdas que son agua
if rr:
    agua_m = np.zeros(H.shape, bool)
    for a_ in aguas: agua_m |= mascara([tuple(p) for p in a_["pts"]])
    H = cama(H, H_calles, 0.8, 5, libre=agua_m)
# lejos (sierras): debajo de la zona de cerca se hunde para no pisarla
nl = int(LADO_LEJOS / LEJOS) + 1; lx0 = -LADO_LEJOS / 2
LX, LZ, HL = grilla(lx0, lx0, nl, nl, LEJOS)
HL = (suavizar(HL - cero, 1) * factor(LX, LZ)).astype(np.float32)
# empalme: los últimos BORDE_EMPALME m de la grilla de cerca van de a poco a la altura de la de lejos (las dos tienen
# distinto detalle y suavizado; sin esto queda un escalón en el borde del cuadrado de cerca). Lejos de la ciudad.
BORDE_EMPALME = 250.0
fi, fj = (GX - lx0) / LEJOS, (GZ - lx0) / LEJOS
i0, j0 = np.clip(fi.astype(int), 0, nl - 2), np.clip(fj.astype(int), 0, nl - 2); a_, b_ = fi - i0, fj - j0
HLc = HL[j0, i0] * (1 - a_) * (1 - b_) + HL[j0, i0 + 1] * a_ * (1 - b_) + HL[j0 + 1, i0] * (1 - a_) * b_ + HL[j0 + 1, i0 + 1] * a_ * b_
db = np.minimum.reduce([GX - x0, x1 - GX, GZ - z0, z1 - GZ])
t = np.clip(db / BORDE_EMPALME, 0, 1); t = t * t * (3 - 2 * t)
H = (HLc * (1 - t) + H * t).astype(np.float32)
H.astype("<f4").tofile(os.path.join(OUT, "cerca.bin"))
# (la malla de lejos no se dibuja dentro del cuadrado de cerca: suelo.js saca esos triángulos; el borde de cerca tiene
# exactamente la altura de la de lejos)
HL.astype("<f4").tofile(os.path.join(OUT, "lejos.bin"))
json.dump(dict(nota="alturas en m (plaza = 0), float32, fila 0 = sur; x este, z norte (three.js: -z)",
               cerca=dict(x0=x0, z0=z0, nx=nx, ny=ny, paso=CERCA), lejos=dict(x0=lx0, z0=lx0, nx=nl, ny=nl, paso=LEJOS),
               paso_celda=PASO, agua=aguas), open(os.path.join(OUT, "terreno.json"), "w", encoding="utf-8"))
print("cerca", nx, "x", ny, "· alturas", round(float(H.min()), 1), "a", round(float(H.max()), 1), "m · lejos", nl, "x", nl, "hasta", round(float(HL.max()), 1), "m")
