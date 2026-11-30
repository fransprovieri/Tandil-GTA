# Plano del mapa a partir del diseño del editor (mapa-tandil.json): calza las piezas de ciudad en una única
# cuadrícula de manzanas (moverlas sólo de a cuadras enteras: así sus calles siguen a las de alrededor), genera
# las manzanas de relleno (cuadradas, todas iguales) entre las piezas y dibuja el plano con distancias y tiempos.
# Sale public/data/mapa.json (diseño calzado + cuadrícula + manzanas) y data/mapa/plano.jpg.
# Uso: python -I "F:\Tandil GTA\tools\mapa\plano.py" [ruta del diseño]
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFont

ROOT = r"F:\Tandil GTA"
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "Imagenes referencia", "mapa-tandil.json")
L = json.load(open(SRC, encoding="utf-8"))
piezas = {p["id"]: p for p in json.load(open(os.path.join(ROOT, "public", "data", "piezas.json"), encoding="utf-8"))["piezas"]}

# cuadrícula real (medida en OSM): una calle cada ~P m. En el juego todo va x S y el relleno es una grilla perfecta
# de paso G = S*P. Cada pieza urbana se recorta POR CALLES reales (su borde es una calle compartida con el relleno)
# y se ubica para que ese borde caiga en una línea de la grilla del juego.
P = 146.0
S = L["pieces"]["centro"]["scale"]
G = S * P
PHASE = S * 261.4          # una calle de la grilla del juego (la primera al este del centro)
STREET = 12 * S            # ancho de calle del relleno
RUN = 8.2
URBANAS = ["moreno", "parque", "estacion", "cerrito", "origen"]
GA = 0.443; CA, SA = math.cos(GA), math.sin(GA)
rasgos = json.load(open(os.path.join(ROOT, "public", "data", "terreno", "rasgos.json"), encoding="utf-8"))
segs = []
for e in rasgos["calles"]:
    if e["ancho"] < 6: continue
    Q = [(q[0] * CA + q[1] * SA, -q[0] * SA + q[1] * CA) for q in e["pts"]]
    for a_, b_ in zip(Q, Q[1:]):
        du, dv = b_[0] - a_[0], b_[1] - a_[1]; Ln = math.hypot(du, dv)
        if Ln >= 25: segs.append(((a_[0] + b_[0]) / 2, (a_[1] + b_[1]) / 2, du / Ln, dv / Ln))
def real_lines(axis, lo, hi, olo, ohi):
    # calles reales paralelas al otro eje dentro de la ventana: posición en `axis`
    v = sorted(m[0] if axis == "u" else m[1] for m in segs
               if (abs(m[2]) < 0.1 if axis == "u" else abs(m[3]) < 0.1) and lo <= (m[0] if axis == "u" else m[1]) <= hi and olo <= (m[1] if axis == "u" else m[0]) <= ohi)
    cl = []
    for x in v:
        if cl and x - cl[-1][-1] < 25: cl[-1].append(x)
        else: cl.append([x])
    return [sum(k) / len(k) for k in cl if len(k) >= 2]
snapG = lambda x: PHASE + round((x - PHASE) / G) * G

out, rects, crops = {}, {}, {}
def place(id_, p):
    d = piezas[id_]; u0, u1, v0, v1 = d["r"]
    if id_ == "centro" or id_ in URBANAS:
        uL = real_lines("u", u0 - 120, u1 + 120, v0, v1); vL = real_lines("v", v0 - 120, v1 + 120, u0, u1)
        near = lambda L_, t: (lambda c: c if abs(c - t) < 0.35 * P else t)(min(L_, key=lambda x: abs(x - t))) if L_ else t
        U0, U1, V0, V1 = near(uL, u0), near(uL, u1), near(vL, v0), near(vL, v1)
        if U1 - U0 < 100: U0, U1 = u0, u1
        if V1 - V0 < 100: V0, V1 = v0, v1
    else:
        U0, U1, V0, V1 = u0, u1, v0, v1
    sc = p["scale"]; w, h = (U1 - U0) * sc, (V1 - V0) * sc
    if id_ == "centro": gx0, gy0 = U0 * sc, V0 * sc
    elif id_ in URBANAS: gx0, gy0 = snapG(p["x"] - w / 2), snapG(p["y"] - h / 2)
    else: gx0, gy0 = p["x"] - w / 2, p["y"] - h / 2
    return [round(U0, 1), round(U1, 1), round(V0, 1), round(V1, 1)], (gx0, gy0, gx0 + w, gy0 + h)
inter = lambda a, b, m=0: a[0] - m < b[2] and b[0] - m < a[2] and a[1] - m < b[3] and b[1] - m < a[3]
for id_ in ["centro"] + URBANAS + [i for i in L["pieces"] if i != "centro" and i not in URBANAS]:
    p = L["pieces"][id_]; crop, r = place(id_, p)
    # si se pisa con otra pieza urbana ya puesta, se corre de a cuadras hacia donde la puso el diseño
    if id_ in URBANAS:
        for _ in range(12):
            hit = next((q for k, q in rects.items() if inter(r, q, 1)), None)
            if not hit: break
            ox, oy = min(r[2], hit[2]) - max(r[0], hit[0]), min(r[3], hit[3]) - max(r[1], hit[1])
            if ox <= oy: dx = G if (r[0] + r[2]) / 2 >= (hit[0] + hit[2]) / 2 else -G; r = (r[0] + dx, r[1], r[2] + dx, r[3])
            else: dy = G if (r[1] + r[3]) / 2 >= (hit[1] + hit[3]) / 2 else -G; r = (r[0], r[1] + dy, r[2], r[3] + dy)
    rects[id_] = r; crops[id_] = crop
    out[id_] = dict(p, x=round((r[0] + r[2]) / 2, 1), y=round((r[1] + r[3]) / 2, 1), recorte=crop)
rect = lambda id_: rects[id_]

# zona de ciudad: 2 cuadras alrededor del centro, la Plaza Moreno, la estación y el Cerrito, 1 alrededor del Origen (el
# parque no suma ciudad: al sur empiezan las sierras); nada a menos de 1 cuadra de las piezas de afuera
busy = list(rects.values())
afuera = [rects[i] for i in rects if piezas[i]["zona"] == "afuera"]
urb = [rects[i] for i in ["centro"] + URBANAS]
X = [PHASE + k * G for k in range(-30, 31)]; Y = [snapG(0) + k * G for k in range(-30, 31)]
manzanas = []
for x0 in X:
    for y0 in Y:
        cell = (x0, y0, x0 + G, y0 + G)
        buf = [(rects[i], 2) for i in ("centro", "moreno", "estacion", "cerrito")] + [(rects["origen"], 1)]
        if not any(inter(cell, r, n * G - 1) for r, n in buf) or any(inter(cell, r, G - 1) for r in afuera): continue
        b = [x0 + STREET / 2, y0 + STREET / 2, x0 + G - STREET / 2, y0 + G - STREET / 2]
        ok = True
        for r in busy:  # recortar contra las piezas (dejando la calle de borde); si queda chica, no va
            if not inter(b, r, STREET / 2): continue
            e = (r[0] - STREET / 2, r[1] - STREET / 2, r[2] + STREET / 2, r[3] + STREET / 2)
            opts = [(b[2] - e[0], 2, e[0]), (e[2] - b[0], 0, e[2]), (b[3] - e[1], 3, e[1]), (e[3] - b[1], 1, e[3])]
            cut, k, val = min(opts); b[k] = val
            if b[2] - b[0] < 0.45 * G or b[3] - b[1] < 0.45 * G: ok = False; break
        if ok: manzanas.append([round(v, 1) for v in b])
json.dump(dict(version=1, fuente=os.path.basename(SRC), escala=S, paso=round(G, 2), fase=PHASE, calle=STREET,
               pieces=out, order=L["order"], sierras=L["sierras"], roads=L.get("roads", []), fills=L.get("fills", []), manzanas=manzanas),
          open(os.path.join(ROOT, "public", "data", "mapa.json"), "w", encoding="utf-8"), ensure_ascii=False)

# 4) plano
allr = busy + [tuple(m) for m in manzanas]
bx0, by0 = min(r[0] for r in allr) - 250, min(r[1] for r in allr) - 250
bx1, by1 = max(r[2] for r in allr) + 250, max(r[3] for r in allr) + 250
R = 2.0
W, H = int((bx1 - bx0) / R), int((by1 - by0) / R)
Pp = lambda x, y: ((x - bx0) / R, (by1 - y) / R)
img = Image.new("RGB", (W, H), (214, 208, 194))
# sierras de fondo (como en el editor)
sm = json.load(open(os.path.join(ROOT, "public", "data", "piezas", "img", "sierras.json")))
si = Image.open(os.path.join(ROOT, "public", "data", "piezas", "img", "sierras.jpg"))
sr = L["sierras"]; size = 2 * sm["half"] * sr["scale"]
crop = (int((bx0 - (sr["x"] - size / 2)) / size * si.width), int(((sr["y"] + size / 2) - by1) / size * si.height),
        int((bx1 - (sr["x"] - size / 2)) / size * si.width), int(((sr["y"] + size / 2) - by0) / size * si.height))
img.paste(Image.blend(si.crop(crop).resize((W, H), Image.LANCZOS), Image.new("RGB", (W, H), (214, 208, 194)), 0.35))
d = ImageDraw.Draw(img, "RGBA")
# relleno: calles y manzanas
for m in manzanas:
    a, b = Pp(m[0] - STREET / 2, m[3] + STREET / 2), Pp(m[2] + STREET / 2, m[1] - STREET / 2)
    d.rectangle([a, b], fill=(92, 88, 82))
for m in manzanas:
    d.rectangle([Pp(m[0], m[3]), Pp(m[2], m[1])], fill=(226, 214, 190), outline=(150, 135, 110))
# piezas
for id_ in L["order"]:
    r = rect(id_); im = Image.open(os.path.join(ROOT, "public", "data", "piezas", "img", id_ + ".jpg"))
    u0, u1, v0, v1 = piezas[id_]["r"]; c0, c1, c2, c3 = crops[id_]   # la imagen es 1 m por píxel del recorte original
    im = im.crop((int(max(0, c0 - u0)), int(max(0, v1 - c3)), int(min(im.width, c1 - u0)), int(min(im.height, v1 - c2))))
    a, b = Pp(r[0], r[3]), Pp(r[2], r[1])
    img.paste(im.resize((int(b[0] - a[0]), int(b[1] - a[1])), Image.LANCZOS), (int(a[0]), int(a[1])))
    d.rectangle([a, b], outline=(200, 60, 40) if piezas[id_]["zona"] == "afuera" else (30, 30, 30), width=3)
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
moved = {k: (v["x"], v["y"]) for k, v in out.items()}
print("plano", (W, H), "·", round(bx1 - bx0), "x", round(by1 - by0), "m · manzanas", len(manzanas), "· paso", round(G, 1), "· lugares", moved)
