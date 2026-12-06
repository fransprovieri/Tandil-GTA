# Lo común a los scripts de zonas (tools/mapa/zona_*.py): la configuración de cada zona (data/mapa/zonas/<zona>.json),
# sus carpetas y unas funciones de geometría en celdas del diseño.
#
# Una zona es un pedazo del mapa del juego que se rearma con datos reales (OSM, foto satelital, Street View). Va
# dentro de una pieza del diseño (centro, parque, calvario, estacion, cerrito, origen, hospital), que puede estar
# movida respecto del lugar real: la conversión la hace zona_real.Pieza. Configuración (todo opcional salvo pieza):
#   "pieza": "parque",
#   "zona": [[x, y], ...]               polígono en celdas del diseño (si falta: el contorno de la pieza, corrido)
#   "corrimiento": [dx, dy]             celdas que se corre todo lo real (algo que en el diseño se movió de lugar)
#   "satelite": {"z": 17, "m_por_px": 0.6, "margen_celdas": 0.3}
#   "sv": {"paso_m": 30}                Street View: un punto cada paso_m por los caminos (sólo dentro de la zona)
#   "reglas_calles": [{"nombre": "Zarini", "y_mayor": -14.4, "ancho": 7, "tipo": "calle"}]   (lo que se vio en las fotos)
#   "canales": {"ancho": 12, "max_dist_agua": 25}   arroyos a cielo abierto que salen y vuelven a un espejo de agua
#   "copas": {"brillo": [14, 70], "textura": 5, "espaciado_m": 6}   detección de árboles en la foto satelital
import json, math, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from zona_real import Pieza, PASO

ROOT = r"F:\Tandil GTA"
CFG_DIR = os.path.join(ROOT, "data", "mapa", "zonas")
PUB_DIR = os.path.join(ROOT, "public", "data", "ciudad", "zonas")

def zonas():
    return sorted(f[:-5] for f in os.listdir(CFG_DIR) if f.endswith(".json")) if os.path.isdir(CFG_DIR) else []

class Zona:
    def __init__(self, nombre):
        f = os.path.join(CFG_DIR, nombre + ".json")
        if not os.path.exists(f): sys.exit(f"no existe la zona '{nombre}' ({f}); hay: {', '.join(zonas()) or 'ninguna'}")
        self.nombre = nombre; self.cfg = json.load(open(f, encoding="utf-8"))
        self.pieza = Pieza(self.cfg["pieza"])
        # "corrimiento": [dx, dy] celdas: corre todos los datos reales de la zona respecto de la pieza (cuando en el
        # diseño se movió algo de lugar; p. ej. la plaza del centro, una manzana al este). El polígono por defecto
        # (contorno de la pieza) se corre igual; uno dado en "zona" se toma tal cual.
        off = self.cfg.get("corrimiento", [0, 0]); self.pieza.DX += off[0]; self.pieza.DY += off[1]
        self.poligono = self.cfg.get("zona") or [[x + off[0], y + off[1]] for x, y in self.pieza.contorno]
        self.dir = os.path.join(ROOT, "data", "zonas", nombre); os.makedirs(self.dir, exist_ok=True)
        self.salida = os.path.join(PUB_DIR, nombre + ".json")
    def ruta(self, *p): return os.path.join(self.dir, *p)
    def dentro(self, p): return dentro(p, self.poligono)
    def recuadro(self, margen=0.0):
        xs = [p[0] for p in self.poligono]; ys = [p[1] for p in self.poligono]
        return [min(xs) - margen, min(ys) - margen, max(xs) + margen, max(ys) + margen]
    def bbox_real(self, margen_m=150): return self.pieza.bbox_real(self.poligono, margen_m)

def dentro(p, poly):
    x, y = p; c = False
    for i in range(len(poly)):
        (xi, yi), (xj, yj) = poly[i], poly[i - 1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi: c = not c
    return c
def recortar(pts, poly):
    """parte la polilínea en los pedazos que quedan dentro del polígono (con el punto de corte en el borde)"""
    def corte(a, b):   # punto del segmento a-b sobre el borde (bisección)
        ia = dentro(a, poly)
        for _ in range(30):
            m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
            if dentro(m, poly) == ia: a = m
            else: b = m
        return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    out, cur = [], []
    for i, p in enumerate(pts):
        if dentro(p, poly):
            if not cur and i > 0: cur.append(corte(pts[i - 1], p))
            cur.append(p)
        else:
            if cur: cur.append(corte(cur[-1], p)); out.append(cur); cur = []
    if cur: out.append(cur)
    return [c for c in out if len(c) >= 2]
def simpl(pts, tol, prof=0):
    """Douglas-Peucker (anillos cerrados incluidos)"""
    if len(pts) < 3 or prof > 60: return pts
    a, b = pts[0], pts[-1]; dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy)
    if L < 1e-9:   # anillo cerrado (o un tramo que vuelve al mismo punto): partirlo en el punto más lejano del inicio
        k = max(range(len(pts)), key=lambda i: math.dist(pts[i], a))
        if k == 0 or math.dist(pts[k], a) < 1e-9: return [a, b]
        return simpl(pts[:k + 1], tol, prof + 1)[:-1] + simpl(pts[k:], tol, prof + 1)
    i, dm = 0, -1
    for k in range(1, len(pts) - 1):
        d = abs((pts[k][0] - a[0]) * dy - (pts[k][1] - a[1]) * dx) / L
        if d > dm: i, dm = k, d
    return simpl(pts[:i + 1], tol, prof + 1)[:-1] + simpl(pts[i:], tol, prof + 1) if dm > tol else [a, b]
def dist_seg(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]; L2 = dx * dx + dy * dy or 1e-12
    t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2))
    return math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)
def nombre_zona():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args: sys.exit(f"falta el nombre de la zona; hay: {', '.join(zonas()) or 'ninguna'}")
    return args[0]
