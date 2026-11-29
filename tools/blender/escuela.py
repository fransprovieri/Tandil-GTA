# Escuela Manuel Belgrano (al lado de la iglesia) -> modelo low-poly estilo GTA SA.
# exec(open(r"F:\Tandil GTA\tools\blender\escuela.py", encoding="utf-8").read())
# e2 = frente (ortográfico, ChatGPT), e1 = medianera, e3 = lámina de escalera y rampa con baranda.
# Ejes: X a la derecha mirando el frente (+X = lado de la iglesia), Y hacia el fondo, Z arriba; frente a -Y;
# origen = centro de la línea de fachada de OSM (w904335329). En el juego: modelFit 'exact'.
import bpy, bmesh, math
import numpy as np
from mathutils import Vector

DIR = r"F:\Tandil GTA\public\models\blender\escuela"
IMGS = [DIR + r"\e2.png", DIR + r"\e1.png", DIR + r"\e3.png"]
DIMS = [(2172, 724), (1310, 1200), (2172, 724)]
exec(open(r"F:\Tandil GTA\tools\blender\sa_style.py", encoding="utf-8").read())
STYLE = globals().get("STYLE_OVERRIDE", True)

# ---- frente (e2): 47 px/m, vereda y=690, de x=35 a 2132 (44,6 m)
S, G, XL, XRt = 47.0, 690, 35, 2132
CXM = (XL + XRt) / 2
W2 = (XRt - XL) / 2 / S
X = lambda px: (px - CXM) / S
Z = lambda py: (G - py) / S
D = 12.5                         # fondo del cuerpo del frente
HP = Z(85)                       # parapeto
HROOF = HP - 0.5
EPS = 0.03

def uvi(i, px, py):
    w, h = DIMS[i]
    return (min(max(px, 1.5), w - 1.5) / w, 1 - min(max(py, 1.5), h - 1.5) / h)

def interp(v, xs, ys):
    for k in range(len(xs) - 1):
        a, b = xs[k], xs[k + 1]
        if (a <= v <= b) or (a >= v >= b):
            t = (v - a) / (b - a) if b != a else 0
            return ys[k] + t * (ys[k + 1] - ys[k])
    return ys[0] if abs(v - xs[0]) < abs(v - xs[-1]) else ys[-1]

FACES = []
def normal_of(pts):
    a, b, c = (Vector(p) for p in pts[:3])
    n = (b - a).cross(c - a)
    if n.length < 1e-9 and len(pts) > 3: n = (c - a).cross(Vector(pts[3]) - a)
    return n.normalized() if n.length > 1e-9 else Vector((0, 0, 1))

TILES = []
class Tile:
    def __init__(self, name, i, x0, y0, x1, y1, size, color=None, var=0.2, fine=0.2, raw=False):
        self.name, self.src, self.size, self.color, self.var, self.fine, self.raw = name, (i, x0, y0, x1, y1), size, color, var, fine, raw
        self.mat = len(IMGS) + len(TILES); TILES.append(self)
    def __call__(self, p, n):
        ax = max(range(3), key=lambda k: abs(n[k]))
        a, b = ((p.y, p.z), (p.x, p.z), (p.x, p.y))[ax]
        return (a / self.size, b / self.size)
PLAIN = Tile("revoque", 1, 300, 400, 800, 900, 4.0)                        # medianera lisa (color medio)
ROOF = Tile("techo", 1, 300, 400, 800, 900, 5.0, color=(0.50, 0.49, 0.46))
STONE = Tile("piedra", 2, 160, 60, 600, 170, 2.0, raw=True)                # escalones (lámina e3)
CONC = Tile("rampa", 2, 800, 60, 1900, 170, 3.0, raw=True)                 # piso de la rampa
BRASS = Tile("baranda", 2, 0, 0, 1, 1, 1.0, color=(0.62, 0.52, 0.36), var=0.15, fine=0.2)

def face(pts, want, uvf, mat=0):
    pts = [tuple(p) for p in pts]
    if normal_of(pts).dot(Vector(want)) < 0: pts = pts[::-1]
    n = normal_of(pts)
    if isinstance(uvf, Tile): mat = uvf.mat
    mat = getattr(uvf, 'mat', mat)
    FACES.append((pts, [uvf(Vector(p), n) for p in pts], mat))

def front(p, n):
    if n.y < -0.3 or n.y > 0.6: return uvi(0, CXM + p.x * S, G - p.z * S)
    if abs(n.x) >= abs(n.z): return uvi(0, CXM + (p.x - n.x * EPS) * S, G - p.z * S)
    if n.z > 0.5: return uvi(0, CXM + p.x * S, G - (p.z - 0.05) * S)
    return uvi(0, CXM + p.x * S, G - (p.z + EPS) * S)

def box(x0, x1, y0, y1, z0, z1, uvf, skip=()):
    F = {'-y': ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)),
         '+y': ([(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], (0, 1, 0)),
         '-x': ([(x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)], (-1, 0, 0)),
         '+x': ([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], (1, 0, 0)),
         '+z': ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1)),
         '-z': ([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], (0, 0, -1))}
    for k, (pts, nn) in F.items():
        if k not in skip: face(pts, nn, uvf)

# ---- relieve en espacio de imagen (paño 0, salientes +, huecos -); rectángulos fusionados
def relief(img, u0, u1, vt, vb, EL, W, nrm, udir, base=0.0):
    nrm, udir = Vector(nrm), Vector(udir)
    xs = sorted({min(max(v, u0), u1) for e in EL for v in e[:2]} | {u0, u1})
    ys = sorted({min(max(v, vt), vb) for e in EL for v in e[2:4]} | {vt, vb})
    def off(cx, cy):
        o = None
        for e in EL:
            if e[0] <= cx <= e[1] and e[2] <= cy <= e[3]: o = e[4]
        return o
    nx, ny = len(xs) - 1, len(ys) - 1
    F = [[off((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2) for j in range(ny)] for i in range(nx)]
    def add(pts_img, want, sample=None):
        pts = [W(px, py, o) for px, py, o in pts_img]
        uvs = [uvi(img, *(sample(px, py) if sample else (px, py))) for px, py, o in pts_img]
        if normal_of(pts).dot(Vector(want)) < 0: pts, uvs = pts[::-1], uvs[::-1]
        FACES.append((pts, uvs, img))
    used = [[F[i][j] is None for j in range(ny)] for i in range(nx)]
    for j in range(ny):
        for i in range(nx):
            if used[i][j]: continue
            o = F[i][j]; k = i
            while k + 1 < nx and not used[k + 1][j] and F[k + 1][j] == o: k += 1
            m = j
            while m + 1 < ny and all(not used[c][m + 1] and F[c][m + 1] == o for c in range(i, k + 1)): m += 1
            for c in range(i, k + 1):
                for r in range(j, m + 1): used[c][r] = True
            add([(xs[i], ys[m + 1], o), (xs[k + 1], ys[m + 1], o), (xs[k + 1], ys[j], o), (xs[i], ys[j], o)], nrm)
    val = lambda i, j: (F[i][j] if 0 <= i < nx and 0 <= j < ny else None)
    for i in range(nx + 1):                              # costados (filas iguales seguidas = una cara)
        px = xs[i]; j = 0
        while j < ny:
            a, b = val(i - 1, j), val(i, j)
            aa, bb = (a if a is not None else 0.0), (b if b is not None else 0.0)
            if (a is None and b is None) or aa == bb or (a is None and bb <= 0) or (b is None and aa <= 0): j += 1; continue
            k = j
            while k + 1 < ny and val(i - 1, k + 1) == a and val(i, k + 1) == b: k += 1
            sgn = 1 if aa > bb else -1
            add([(px, ys[k + 1], aa), (px, ys[k + 1], bb), (px, ys[j], bb), (px, ys[j], aa)], udir * sgn, lambda x, y, d=sgn: (x - d * 1.5, y))
            j = k + 1
    for j in range(ny + 1):                              # techitos / bajos
        py = ys[j]; i = 0
        while i < nx:
            up, lo = val(i, j - 1), val(i, j)
            uu, ll = (up if up is not None else 0.0), (lo if lo is not None else 0.0)
            if (up is None and lo is None) or uu == ll or (lo is None and uu <= 0) or (up is None and ll <= 0): i += 1; continue
            k = i
            while k + 1 < nx and val(k + 1, j - 1) == up and val(k + 1, j) == lo: k += 1
            dn = uu > ll
            add([(xs[i], py, uu), (xs[k + 1], py, uu), (xs[k + 1], py, ll), (xs[i], py, ll)], (0, 0, -1 if dn else 1),
                lambda x, y, d=dn: (x, y - 1.5 if d else y + 1.5))
            i = k + 1

# ================= FRENTE =================
WF = lambda px, py, o: (X(px), -o, Z(py))
UP = [(118, 172), (203, 256), (287, 341), (371, 425), (568, 642), (695, 770), (822, 897), (1055, 1112), (1140, 1197),
      (1225, 1282), (1310, 1367), (1515, 1572), (1609, 1666), (1705, 1762), (1805, 1872), (1972, 2050)]
PIL = [(50, 95), (445, 482), (492, 532), (935, 975), (995, 1035), (1385, 1412), (1447, 1490), (1900, 1950), (2072, 2125)]
EL = [(XL, 440, 85, G, 0.0), (1000, XRt, 85, G, 0.0),          # paño (el centro sube con su ático)
      (440, 1000, 100, G, 0.3)]                                 # pabellón de entrada adelantado
EL += [(a, b, 160, 600, 0.2) for a, b in PIL]                   # pilastras art déco
EL += [(XL, XRt, 100, 140, 0.45), (XL, XRt, 405, 425, 0.15), (XL, XRt, 600, G, 0.15)]   # cornisa, línea de piso, zócalo
for a, b in UP:
    EL.append((a, b, 225, 365, -0.2))                           # ventanas altas
    if (a, b) not in ((695, 770), (1972, 2050)): EL.append((a, b, 445, 588, -0.2))   # ventanas bajas
EL += [(698, 770, 445, 650, -0.45), (1972, 2050, 445, 650, -0.45)]                   # puerta y portón
relief(0, XL, XRt, 85, G, EL, WF, (0, -1, 0), (1, 0, 0))
# almenas del ático (sobre el pabellón)
MER = [(485, 557, 32), (576, 596, 32), (614, 635, 32), (651, 811, 21), (829, 849, 32), (867, 887, 32), (906, 979, 32)]
for a, b, t in MER:
    box(X(a), X(b), -0.3, 0.5, Z(100), Z(t), front, skip=('-z',))

# costados del cuerpo del frente (medianeras con e1) y contrafrente / techo
SX0, SX1, SG, ST = 120 * 1.31, 920 * 1.31, 1166, 98            # e1: pared de x 157 a 1205 px, vereda 1166, cornisa 98
def side_uv(sgn):
    def f(p, n): return uvi(1, SX0 + p.y / D * (SX1 - SX0), SG - p.z / HP * (SG - ST))
    f.mat = 1
    return f
for sgn in (1, -1):
    face([(sgn * W2, 0, 0), (sgn * W2, D, 0), (sgn * W2, D, HP), (sgn * W2, 0, HP)], (sgn, 0, 0), side_uv(sgn))
face([(-W2, D, 0), (W2, D, 0), (W2, D, HP), (-W2, D, HP)], (0, 1, 0), PLAIN)
face([(-W2, 0, HROOF), (W2, 0, HROOF), (W2, D, HROOF), (-W2, D, HROOF)], (0, 0, 1), ROOF)
face([(X(440), 0.5, Z(100)), (X(1000), 0.5, Z(100)), (X(1000), 6.0, Z(100)), (X(440), 6.0, Z(100))], (0, 0, 1), ROOF)

# ================= ACCESOS: escalinata + rampa con baranda (lámina e3), escalones del portón =================
ZD = Z(650)                                                      # piso de la puerta (0,85 m)
dx0, dx1 = X(698) - 0.6, X(770) + 0.6
box(dx0, dx1, -1.3, -0.3, 0, ZD, STONE, skip=('+y',))           # descanso frente a la puerta
for k in range(3):
    y0 = -1.3 - 0.35 * (3 - k); w = 0.5 + 0.3 * (3 - k)
    box(dx0 - w, dx1 + w * 0.2, y0, y0 + 0.35, 0, ZD * (k + 1) / 3, STONE, skip=('+y',))
RX1 = dx1 + 6.5                                                  # rampa: baja hacia la derecha pegada al frente
face([(dx1, -1.3, ZD), (RX1, -1.3, 0), (RX1, -0.3, 0), (dx1, -0.3, ZD)], (0, 0, 1), CONC)
face([(dx1, -1.3, 0), (RX1, -1.3, 0), (dx1, -1.3, ZD)], (0, -1, 0), STONE)
for t in (0.0, 0.5, 1.0):                                        # baranda: postes y dos pasamanos
    px = dx1 + (RX1 - dx1) * t; pz = ZD * (1 - t)
    box(px - 0.04, px + 0.04, -1.32, -1.24, pz, pz + 0.95, BRASS)
for h in (0.5, 0.95):
    face([(dx1, -1.28, ZD + h), (RX1, -1.28, h), (RX1, -1.28, h + 0.06), (dx1, -1.28, ZD + h + 0.06)], (0, -1, 0), BRASS)
    face([(dx1, -1.28, ZD + h + 0.06), (RX1, -1.28, h + 0.06), (RX1, -1.22, h + 0.06), (dx1, -1.22, ZD + h + 0.06)], (0, 0, 1), BRASS)
gx0, gx1 = X(1945), X(2090)
for k in range(2):                                               # escalones del portón
    box(gx0 + 0.15 * k, gx1 - 0.15 * k, -0.8 + 0.4 * k, -0.15, 0, 0.42 * (k + 1), STONE, skip=('+y',))

# ================= FONDO: el resto de la planta de OSM, más bajo y liso =================
O, EX, EY = (93.75, -66.45), (-0.9036, -0.4283), (0.4283, -0.9036)
OSM = [(73.6, -76), (79.3, -87.9), (84.4, -85.5), (82.9, -82.3), (97.4, -75.5), (102.8, -86.8), (84.4, -95.5), (97, -121.7),
       (106.5, -117.1), (103.1, -110), (99.3, -111.8), (95, -102.8), (107.3, -96.9), (118.6, -120.5), (130.2, -115),
       (119.3, -92.2), (128.7, -87.7), (123.9, -77.8), (114.4, -82.3), (108.5, -70.1), (118.1, -65.5), (113.9, -56.9)]
loc = [((x - O[0]) * EX[0] + (y - O[1]) * EX[1], (x - O[0]) * EY[0] + (y - O[1]) * EY[1]) for x, y in OSM]
def clip(poly, y0):                                              # se queda con la parte de atrás (Y >= y0)
    out = []
    for k in range(len(poly)):
        a, b = poly[k], poly[(k + 1) % len(poly)]
        ina, inb = a[1] >= y0, b[1] >= y0
        if ina: out.append(a)
        if ina != inb:
            t = (y0 - a[1]) / (b[1] - a[1]); out.append((a[0] + (b[0] - a[0]) * t, y0))
    return out
back = clip(loc, D)
HB = 8.5
if len(back) >= 3:
    for k in range(len(back)):
        a, b = back[k], back[(k + 1) % len(back)]
        if abs(a[1] - D) < 1e-3 and abs(b[1] - D) < 1e-3: continue          # pegado al cuerpo del frente
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        nrm = (b[1] - a[1], -(b[0] - a[0]), 0)
        face([(a[0], a[1], 0), (b[0], b[1], 0), (b[0], b[1], HB), (a[0], a[1], HB)], nrm, PLAIN)
    face([(x, y, HB) for x, y in back], (0, 0, 1), ROOF)


def clean(a):
    ok = a[..., 3] > 0.98; er = ok.copy()
    for _ in range(2): er = er & np.roll(er, 1, 0) & np.roll(er, -1, 0) & np.roll(er, 1, 1) & np.roll(er, -1, 1)
    rgb = a[..., :3].copy(); okm = er
    for _ in range(24):
        if okm.all(): break
        acc = np.zeros_like(rgb); cnt = np.zeros(okm.shape, np.float32)
        for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
            m = np.roll(okm, sh, ax); acc += np.roll(rgb, sh, ax) * m[..., None]; cnt += m
        fill = (~okm) & (cnt > 0); rgb[fill] = acc[fill] / cnt[fill][:, None]; okm = okm | fill
    rgb[~okm] = np.median(rgb[er], axis=0)
    return np.concatenate([rgb, np.ones(okm.shape + (1,), np.float32)], axis=2)

def build():
    col = bpy.data.collections.get("Escuela") or bpy.data.collections.new("Escuela")
    if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)
    old = bpy.data.objects.get("escuela")
    if old: bpy.data.objects.remove(old, do_unlink=True)
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
    for pts, uvs, mat in FACES:
        try: f = bm.faces.new([bm.verts.new(p) for p in pts])
        except ValueError: continue
        f.material_index = mat
        for lp, uv in zip(f.loops, uvs): lp[uvl].uv = uv
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.0005)
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new("escuela"); bm.to_mesh(me); bm.free(); me.validate(clean_customdata=False)
    ob = bpy.data.objects.new("escuela", me); col.objects.link(ob)
    srcs, arrs = [], []
    for k, p in enumerate(IMGS):
        im = bpy.data.images.load(p, check_existing=True)
        a = clean(np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)[::-1].copy())
        if STYLE and k < 2: a = sa_style(a, **SA_SUAVE)
        arrs.append(a)
        name = "esc_limpia_%d" % k
        ci = bpy.data.images.get(name)
        if ci and tuple(ci.size) != tuple(im.size): bpy.data.images.remove(ci); ci = None
        ci = ci or bpy.data.images.new(name, im.size[0], im.size[1])
        ci.pixels.foreach_set(a[::-1].ravel()); ci.filepath_raw = p.replace(".png", "_limpia.png"); ci.file_format = 'PNG'; ci.save()
        srcs.append(ci)
    rng = np.random.default_rng(3)
    def nz(cell, n=128):
        g = rng.random((n // cell + 1, n // cell + 1)).astype(np.float32); g[-1] = g[0]; g[:, -1] = g[:, 0]
        yy = np.arange(n) / cell; i0 = yy.astype(int); fy = (yy - i0)[:, None]; fx = (yy - i0)[None, :]
        return g[i0][:, i0] * (1 - fx) * (1 - fy) + g[i0][:, i0 + 1] * fx * (1 - fy) + g[i0 + 1][:, i0] * (1 - fx) * fy + g[i0 + 1][:, i0 + 1] * fx * fy
    timgs = []
    for tl in TILES:
        i, x0, y0, x1, y1 = tl.src
        if tl.raw:
            c = arrs[i][y0:y1, x0:x1, :3].copy()
        else:
            base = np.array(tl.color, np.float32) if tl.color else np.median(arrs[i][y0:y1, x0:x1, :3].reshape(-1, 3), axis=0)
            v = (1 - tl.fine) * (0.6 * nz(32) + 0.4 * nz(16)) + tl.fine * nz(2)
            c = np.clip(base[None, None, :] * (1 - tl.var / 2 + tl.var * v[..., None]), 0, 1)
        c = np.concatenate([c, c[:, ::-1]], axis=1); c = np.concatenate([c, c[::-1]], axis=0).astype(np.float32)
        h, w = c.shape[:2]
        im = bpy.data.images.get("esc_" + tl.name)
        if im and tuple(im.size) != (w, h): bpy.data.images.remove(im); im = None
        im = im or bpy.data.images.new("esc_" + tl.name, w, h)
        im.pixels.foreach_set(np.concatenate([c[::-1], np.ones((h, w, 1), np.float32)], axis=2).ravel())
        im.filepath_raw = DIR + "\\tile_%s.png" % tl.name; im.file_format = 'PNG'; im.save()
        timgs.append(im)
    for k, img in enumerate(srcs + timgs):
        name = "esc_mat_%d" % k
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
        o = nt.nodes.new("ShaderNodeOutputMaterial"); b = nt.nodes.new("ShaderNodeBsdfPrincipled"); t = nt.nodes.new("ShaderNodeTexImage")
        t.image = img; t.extension = 'EXTEND' if k < len(srcs) else 'REPEAT'
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"]); nt.links.new(b.outputs["BSDF"], o.inputs["Surface"])
        b.inputs["Roughness"].default_value = 1.0
        if "Specular IOR Level" in b.inputs: b.inputs["Specular IOR Level"].default_value = 0.0
        me.materials.append(m)
    return ob

ob = build()
result = {"tris": len(ob.data.polygons), "dims": [round(v, 1) for v in ob.dimensions], "back_pts": len(back)}
