# Conversión entre el mundo real (lat, lon) y el juego (ciudad.html) para cualquier pieza del diseño (centro, parque,
# calvario, estacion, cerrito, origen, hospital). Es la misma cadena con que el constructor armó cada pieza:
#   lat/lon -> m reales (x este, y norte, origen de public/data/map.json) -> ejes de la cuadrícula (u, v; giro GA)
#   -> celda de la pieza (líneas u/v de data/mapa/mapeo_piezas.json, ~0,8 de escala) -> celda del diseño (corrida a
#   donde quedó la pieza en data/mapa/constructor.json) -> m del juego (celda · 116,8; x este, z norte).
# Así una zona relevada con datos reales cae donde quedó su pieza en el mapa diseñado, aunque esté movida.
# Uso:  from zona_real import Pieza;  pz = Pieza("parque");  gx, gz = pz.a_juego(lat, lon);  lat, lon = pz.a_latlon(gx, gz)
#       pz.contorno -> contorno de la pieza en celdas del diseño
import json, math, os
import numpy as np

ROOT = r"F:\Tandil GTA"
_map = json.load(open(os.path.join(ROOT, "public", "data", "map.json"), encoding="utf-8"))
LAT0, LON0 = _map["origin"]["lat"], _map["origin"]["lon"]
R = 6378137.0
GA = 0.443; CA, SA = math.cos(GA), math.sin(GA)
PASO = 116.8
_mp = json.load(open(os.path.join(ROOT, "data", "mapa", "mapeo_piezas.json"), encoding="utf-8"))
_dis = json.load(open(os.path.join(ROOT, "data", "mapa", "constructor.json"), encoding="utf-8"))
_defs = {p["id"]: p for p in json.load(open(os.path.join(ROOT, "public", "data", "constructor", "piezas.json"), encoding="utf-8"))["piezas"]}
PIEZAS = [k for k in _mp if k != "global"]

def _de_celda(arr, z, c):      # celda (de la pieza) -> m reales sobre ese eje
    k = np.clip(np.floor(c + z).astype(int), 0, len(arr) - 2)
    return arr[k] + (c + z - k) * (arr[k + 1] - arr[k])
def _a_celda(arr, z, m):       # inversa: m reales -> celda de la pieza
    k = np.clip(np.searchsorted(arr, m) - 1, 0, len(arr) - 2)
    return k - z + (m - arr[k]) / (arr[k + 1] - arr[k])

class Pieza:
    def __init__(self, k):
        if k not in _mp: raise KeyError(f"pieza desconocida: {k} (hay: {', '.join(PIEZAS)})")
        m = _mp[k]; c0, r0 = m["celda"]; ox, oy = _dis["pieces"][k]["x"], _dis["pieces"][k]["y"]
        self.id = k; self.nombre = _defs.get(k, {}).get("nombre", k)
        self.U, self.ZU, self.V, self.ZV = np.asarray(m["u"], float), m["zu"], np.asarray(m["v"], float), m["zv"]
        self.DX, self.DY = ox - c0, oy - r0
        self.contorno = [[a + ox, b + oy] for a, b in _defs[k]["contorno"]] if k in _defs else None
    def a_juego(self, lat, lon):
        lat, lon = np.asarray(lat, float), np.asarray(lon, float)
        x = (lon - LON0) * math.pi / 180 * R * math.cos(LAT0 * math.pi / 180); y = (lat - LAT0) * math.pi / 180 * R
        u, v = x * CA + y * SA, -x * SA + y * CA
        return (_a_celda(self.U, self.ZU, u) + self.DX) * PASO, (_a_celda(self.V, self.ZV, v) + self.DY) * PASO
    def a_latlon(self, gx, gz):
        cx, cy = np.asarray(gx, float) / PASO - self.DX, np.asarray(gz, float) / PASO - self.DY
        u, v = _de_celda(self.U, self.ZU, cx), _de_celda(self.V, self.ZV, cy)
        x, y = u * CA - v * SA, u * SA + v * CA
        return LAT0 + y / R * 180 / math.pi, LON0 + x / (R * math.cos(LAT0 * math.pi / 180)) * 180 / math.pi
    def bbox_real(self, poligono_celdas, margen_m=150):
        """recuadro lat/lon [sur, oeste, norte, este] que cubre un polígono en celdas del diseño (+ margen)"""
        xs = np.linspace(min(p[0] for p in poligono_celdas), max(p[0] for p in poligono_celdas), 12) * PASO
        zs = np.linspace(min(p[1] for p in poligono_celdas), max(p[1] for p in poligono_celdas), 12) * PASO
        X, Z = np.meshgrid(xs, zs); la, lo = self.a_latlon(X.ravel(), Z.ravel())
        dla, dlo = margen_m / 110574, margen_m / (111320 * math.cos(math.radians(LAT0)))
        return [float(la.min() - dla), float(lo.min() - dlo), float(la.max() + dla), float(lo.max() + dlo)]

if __name__ == "__main__":
    for k in PIEZAS:
        pz = Pieza(k); c = pz.contorno
        cx, cy = np.mean([p[0] for p in c]), np.mean([p[1] for p in c])
        la, lo = pz.a_latlon(cx * PASO, cy * PASO); bx, bz = pz.a_juego(la, lo)
        print(f"{k:9s} centro celda ({cx:.2f}, {cy:.2f}) -> ({float(la):.5f}, {float(lo):.5f}) -> vuelta ({float(bx) / PASO:.3f}, {float(bz) / PASO:.3f})  bbox {[round(v, 4) for v in pz.bbox_real(c)]}")
