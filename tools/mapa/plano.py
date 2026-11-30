# Plano del mapa a partir del diseño del editor (mapa-tandil.json), con UNA sola red de calles para toda la ciudad:
#  - la grilla sale de las calles reales del centro (x S) y sigue hacia afuera con el mismo ritmo (P m reales);
#  - el centro ocupa sus manzanas reales; cada otra pieza urbana ocupa un número entero de manzanas de la grilla
#    (su contenido especial se achica parejo para entrar, sin sus calles comunes) y queda rodeada por calles nuestras;
#  - el relleno son manzanas de la grilla alrededor de las piezas; las piezas de afuera quedan libres en el campo.
# Sale public/data/mapa.json (diseño calzado + grilla + manzanas) y data/mapa/plano.jpg.
# Uso: python -I "F:\Tandil GTA\tools\mapa\plano.py" [ruta del diseño]
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFont

ROOT = r"F:\Tandil GTA"
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "Imagenes referencia", "mapa-tandil.json")
L = json.load(open(SRC, encoding="utf-8"))
piezas = {p["id"]: p for p in json.load(open(os.path.join(ROOT, "public", "data", "piezas.json"), encoding="utf-8"))["piezas"]}

S = L["pieces"]["centro"]["scale"]          # escala de la ciudad
P = 146.0                                    # ritmo real de las cuadras (manzana + calle), medido en OSM
STREET = 12 * S                              # ancho de calle
RUN = 8.2
# calles reales del centro (medidas en OSM, ejes de la cuadrícula) y desde ahí hacia afuera cada P
U_IN = [-411.6, -267.5, -125.6, -8.9, 121.7, 264.7, 406.9]
V_IN = [-379.2, -236.9, -89.6, 78.4, 224.5, 367.8]
N = 25
XR = sorted([U_IN[0] - k * P for k in range(N, 0, -1)] + U_IN + [U_IN[-1] + k * P for k in range(1, N + 1)])
YR = sorted([V_IN[0] - k * P for k in range(N, 0, -1)] + V_IN + [V_IN[-1] + k * P for k in range(1, N + 1)])
X = [round(S * x, 2) for x in XR]; Y = [round(S * y, 2) for y in YR]
ix0, iy0 = XR.index(U_IN[0]), YR.index(V_IN[0])
CENTRO_CELLS = (ix0, ix0 + len(U_IN) - 1, iy0, iy0 + len(V_IN) - 1)   # [i0, i1) x [j0, j1)
URBANAS = ["moreno", "parque", "estacion", "cerrito", "origen"]

nearest = lambda arr, v: min(range(len(arr)), key=lambda i: abs(arr[i] - v))
cells_rect = lambda c: (X[c[0]], Y[c[2]], X[c[1]], Y[c[3]])
inter = lambda a, b: a[0] < b[1] and b[0] < a[1] and a[2] < b[3] and b[2] < a[3]
G = S * P

# 1) piezas: el centro en sus manzanas; las urbanas en un bloque entero de manzanas cerca de donde las puso el diseño
place, out = {"centro": CENTRO_CELLS}, {}
for id_ in URBANAS:
    d, p = piezas[id_], L["pieces"][id_]
    nx, ny = max(1, round(d["ancho"] * p["scale"] / G)), max(1, round(d["alto"] * p["scale"] / G))
    i0, j0 = nearest(X, p["x"] - nx * G / 2), nearest(Y, p["y"] - ny * G / 2)
    c = [i0, i0 + nx, j0, j0 + ny]
    for _ in range(20):   # si se pisa con otra, se corre de a una manzana por el lado que menos se pisa
        hit = next((q for q in place.values() if inter(c, q)), None)
        if not hit: break
        ox, oy = min(c[1], hit[1]) - max(c[0], hit[0]), min(c[3], hit[3]) - max(c[2], hit[2])
        if ox <= oy: s_ = 1 if c[0] + c[1] >= hit[0] + hit[1] else -1; c = [c[0] + s_, c[1] + s_, c[2], c[3]]
        else: s_ = 1 if c[2] + c[3] >= hit[2] + hit[3] else -1; c = [c[0], c[1], c[2] + s_, c[3] + s_]
    place[id_] = tuple(c)
for id_, c in place.items():
    d = piezas[id_]; r = cells_rect(c)
    if id_ == "centro": sc = S
    else: sc = min((r[2] - r[0] - STREET) / d["ancho"], (r[3] - r[1] - STREET) / d["alto"])
    cx, cy = (r[0] + r[2]) / 2, (r[1] + r[3]) / 2
    if id_ != "centro":   # lo que sobra al achicar queda del lado de afuera: el contenido se pega al lado que mira al centro
        sx_, sy_ = (r[2] - r[0] - STREET - d["ancho"] * sc) / 2, (r[3] - r[1] - STREET - d["alto"] * sc) / 2
        cx -= math.copysign(sx_, cx); cy -= math.copysign(sy_, cy)
    out[id_] = dict(x=round(cx, 1), y=round(cy, 1), rot=0, scale=round(sc, 4), manzanas=list(c))
for id_, p in L["pieces"].items():
    if id_ not in out: out[id_] = dict(p)
rect = lambda id_: (lambda d, p: (p["x"] - d["ancho"] * p["scale"] / 2, p["y"] - d["alto"] * p["scale"] / 2, p["x"] + d["ancho"] * p["scale"] / 2, p["y"] + d["alto"] * p["scale"] / 2))(piezas[id_], out[id_])

# 2) relleno: manzanas a 2 de distancia del centro, la Plaza Moreno, la estación y el Cerrito (1 del Origen; el parque
#    no suma: al sur empiezan las sierras); nunca a menos de una manzana de las piezas de afuera
afuera = [rect(i) for i in out if piezas[i]["zona"] == "afuera"]
near_out = lambda r: any(r[0] < a[2] + G and a[0] - G < r[2] and r[1] < a[3] + G and a[1] - G < r[3] for a in afuera)
buf = [(place[i], 2) for i in ("centro", "moreno", "estacion", "cerrito")] + [(place["origen"], 1)]
manzanas = []
for i in range(len(X) - 1):
    for j in range(len(Y) - 1):
        c = (i, i + 1, j, j + 1)
        if any(inter(c, q) for q in place.values()): continue
        if not any(q[0] - n <= i < q[1] + n and q[2] - n <= j < q[3] + n for q, n in buf): continue
        r = cells_rect(c)
        if near_out(r): continue
        manzanas.append([round(r[0] + STREET / 2, 1), round(r[1] + STREET / 2, 1), round(r[2] - STREET / 2, 1), round(r[3] - STREET / 2, 1)])

json.dump(dict(version=2, fuente=os.path.basename(SRC), escala=S, paso=round(G, 2), calle=STREET, lineasX=X, lineasY=Y,
               pieces=out, order=L["order"], sierras=L["sierras"], roads=L.get("roads", []), fills=L.get("fills", []), manzanas=manzanas),
          open(os.path.join(ROOT, "public", "data", "mapa.json"), "w", encoding="utf-8"), ensure_ascii=False)

# las piezas de afuera no pueden pisar la ciudad: se alejan del centro por el lado que menos se pisan
city = [cells_rect(q) for q in place.values()] + [(m[0] - STREET / 2, m[1] - STREET / 2, m[2] + STREET / 2, m[3] + STREET / 2) for m in manzanas]
for id_ in out:
    if piezas[id_]["zona"] != "afuera": continue
    for _ in range(40):
        r = rect(id_); M = G / 2
        hit = next((q for q in city if r[0] < q[2] + M and q[0] - M < r[2] and r[1] < q[3] + M and q[1] - M < r[3]), None)
        if not hit: break
        ox = min(r[2], hit[2] + M) - max(r[0], hit[0] - M); oy = min(r[3], hit[3] + M) - max(r[1], hit[1] - M)
        if ox <= oy: out[id_]["x"] += math.copysign(ox + 1, out[id_]["x"])
        else: out[id_]["y"] += math.copysign(oy + 1, out[id_]["y"])
json.dump(dict(version=2, fuente=os.path.basename(SRC), escala=S, paso=round(G, 2), calle=STREET, lineasX=X, lineasY=Y,
               pieces=out, order=L["order"], sierras=L["sierras"], roads=L.get("roads", []), fills=L.get("fills", []), manzanas=manzanas),
          open(os.path.join(ROOT, "public", "data", "mapa.json"), "w", encoding="utf-8"), ensure_ascii=False)

# 3) plano: calles de toda la zona urbana (la red única) debajo, manzanas y piezas encima
occupied = [cells_rect(q) for q in place.values()] + [(m[0] - STREET / 2, m[1] - STREET / 2, m[2] + STREET / 2, m[3] + STREET / 2) for m in manzanas]
allr = occupied + [rect(i) for i in out]
bx0, by0 = min(r[0] for r in allr) - 250, min(r[1] for r in allr) - 250
bx1, by1 = max(r[2] for r in allr) + 250, max(r[3] for r in allr) + 250
R = 2.0
W, H = int((bx1 - bx0) / R), int((by1 - by0) / R)
Pp = lambda x, y: ((x - bx0) / R, (by1 - y) / R)
sm = json.load(open(os.path.join(ROOT, "public", "data", "piezas", "img", "sierras.json")))
si = Image.open(os.path.join(ROOT, "public", "data", "piezas", "img", "sierras.jpg"))
sr = L["sierras"]; size = 2 * sm["half"] * sr["scale"]
crop = (int((bx0 - (sr["x"] - size / 2)) / size * si.width), int(((sr["y"] + size / 2) - by1) / size * si.height),
        int((bx1 - (sr["x"] - size / 2)) / size * si.width), int(((sr["y"] + size / 2) - by0) / size * si.height))
img = Image.blend(si.crop(crop).resize((W, H), Image.LANCZOS), Image.new("RGB", (W, H), (214, 208, 194)), 0.35)
d = ImageDraw.Draw(img, "RGBA")
ASF = (88, 84, 78)
for r in occupied: d.rectangle([Pp(r[0], r[3]), Pp(r[2], r[1])], fill=ASF)   # la red de calles: lo urbano es calle salvo lo que tapa encima
for m in manzanas: d.rectangle([Pp(m[0], m[3]), Pp(m[2], m[1])], fill=(226, 214, 190), outline=(150, 135, 110))
for id_ in L["order"]:
    r = rect(id_); im = Image.open(os.path.join(ROOT, "public", "data", "piezas", "img", id_ + ".jpg"))
    a, b = Pp(r[0], r[3]), Pp(r[2], r[1])
    if id_ in place and id_ != "centro":   # fondo verde de la manzana del lugar (lo que sobra al achicar)
        q = cells_rect(place[id_]); d.rectangle([Pp(q[0] + STREET / 2, q[3] - STREET / 2), Pp(q[2] - STREET / 2, q[1] + STREET / 2)], fill=(120, 150, 90))
    img.paste(im.resize((max(1, int(b[0] - a[0])), max(1, int(b[1] - a[1]))), Image.LANCZOS), (int(a[0]), int(a[1])))
    if piezas[id_]["zona"] == "afuera": d.rectangle([a, b], outline=(200, 60, 40), width=3)
try: F, Fs = ImageFont.truetype("arialbd.ttf", 18), ImageFont.truetype("arial.ttf", 15)
except OSError: F = Fs = ImageFont.load_default()
c = out["centro"]
for id_ in L["order"]:
    p = out[id_]; x, y = Pp(p["x"], p["y"]); dist = math.hypot(p["x"] - c["x"], p["y"] - c["y"])
    d.text((x, y - 10), piezas[id_]["nombre"], fill=(20, 20, 20), font=F, anchor="mm", stroke_width=3, stroke_fill=(255, 255, 255))
    if id_ != "centro":
        t = dist / RUN
        d.text((x, y + 12), f"{dist:.0f} m · {int(t // 60)}:{int(t % 60):02d} corriendo", fill=(30, 60, 160), font=Fs, anchor="mm", stroke_width=3, stroke_fill=(255, 255, 255))
d.rectangle([20, H - 30, 20 + 500 / R, H - 24], fill=(20, 20, 20)); d.text((20, H - 52), "500 m", fill=(20, 20, 20), font=Fs)
os.makedirs(os.path.join(ROOT, "data", "mapa"), exist_ok=True)
img.save(os.path.join(ROOT, "data", "mapa", "plano.jpg"), quality=88)
print("plano", (W, H), round(bx1 - bx0), "x", round(by1 - by0), "m · manzanas", len(manzanas),
      "· piezas", {k: (v.get("manzanas"), v["scale"]) for k, v in out.items() if k in place})
