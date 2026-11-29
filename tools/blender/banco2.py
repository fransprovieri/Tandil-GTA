# Banco v2: con las imágenes de Gemini (frente.png, costado.png). Relieve en el espacio de la imagen.
# exec(open(r"F:\Tandil GTA\tools\blender\banco2.py", encoding="utf-8").read())
# El costado de Gemini tiene 6 ventanales; el real tiene 3: se usa el tramo de la izquierda (pilar + 3 ventanales)
# y el pilar del otro extremo. Ejes iguales a banco.py (frente a -Y, origen en el centro de la línea de fachada).
import bpy, bmesh, math
import numpy as np
from mathutils import Vector

DIR = r"F:\Tandil GTA\public\models\blender\banco"
IMGS = [DIR + r"\frente.png", DIR + r"\costado.png"]
DIMS = [(1197, 880), (1197, 880)]
exec(open(r"F:\Tandil GTA\tools\blender\sa_style.py", encoding="utf-8").read())
STYLE = globals().get("STYLE_OVERRIDE", True)

WF, DS = 39.3, 19.6
W2 = WF / 2
PZ, EB, ET, BT, AT = 2.4, 11.0, 13.0, 14.2, 15.0
SPY = [712, 612, 302, 235, 165, 130]                  # filas clave de la imagen (vereda, zócalo, capiteles, cornisa, balaustrada, ático)
SZ = [0.0, PZ, EB, ET, BT, AT]
def interp(v, xs, ys):
    for k in range(len(xs) - 1):
        a, b = xs[k], xs[k + 1]
        if (a <= v <= b) or (a >= v >= b):
            t = (v - a) / (b - a) if b != a else 0
            return ys[k] + t * (ys[k + 1] - ys[k])
    return ys[0] if abs(v - xs[0]) < abs(v - xs[-1]) else ys[-1]
Zp = lambda py: interp(py, SPY, SZ)
Pz = lambda z: interp(z, SZ, SPY)
SXF = 1000 / WF                                      # frente: px 100..1100 = 39,3 m
Xf = lambda px: (px - 600) / SXF
PXf = lambda x: 600 + x * SXF

def uvi(i, px, py):
    w, h = DIMS[i]
    if i == 1: px = min(max(px, 104), 1096)          # el costado tiene fondo gris fuera del edificio
    if i == 0: px = min(max(px, 88), 1114)
    return (min(max(px, 1.5), w - 1.5) / w, 1 - min(max(py, 1.5), h - 1.5) / h)

FACES = []
def normal_of(pts):
    a, b, c = (Vector(p) for p in pts[:3])
    n = (b - a).cross(c - a)
    if n.length < 1e-9 and len(pts) > 3: n = (c - a).cross(Vector(pts[3]) - a)
    return n.normalized() if n.length > 1e-9 else Vector((0, 0, 1))

TILES = []
class Tile:
    def __init__(self, name, i, x0, y0, x1, y1, size, color=None, var=0.2, fine=0.2):
        self.name, self.src, self.size, self.color, self.var, self.fine = name, (i, x0, y0, x1, y1), size, color, var, fine
        self.mat = len(IMGS) + len(TILES); TILES.append(self)
    def __call__(self, p, n):
        ax = max(range(3), key=lambda k: abs(n[k]))
        a, b = ((p.y, p.z), (p.x, p.z), (p.x, p.y))[ax]
        return (a / self.size, b / self.size)
STONE = Tile("piedra", 0, 300, 430, 318, 600, 3.0)
ROOF = Tile("techo", 0, 0, 0, 1, 1, 5.0, color=(0.56, 0.56, 0.54))
RUST = Tile("chapa", 0, 0, 0, 1, 1, 4.0, color=(0.52, 0.25, 0.17), var=0.4, fine=0.3)
GRAN = Tile("granito", 0, 0, 0, 1, 1, 2.0, color=(0.62, 0.6, 0.57), var=0.15, fine=0.5)

def face(pts, want, uvf, mat=0):
    pts = [tuple(p) for p in pts]
    if normal_of(pts).dot(Vector(want)) < 0: pts = pts[::-1]
    n = normal_of(pts)
    if isinstance(uvf, Tile): mat = uvf.mat
    mat = getattr(uvf, 'mat', mat)
    FACES.append((pts, [uvf(Vector(p), n) for p in pts], mat))

# ---- relieve en px de imagen (paño 0, salientes +, huecos -, None = sin pared)
def relief(img, u0, u1, vt, vb, EL, W, nrm, udir):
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
    def add(q, want, sample=None):
        pts = [W(px, py, o) for px, py, o in q]
        uvs = [uvi(img, *(sample(px, py) if sample else (px, py))) for px, py, o in q]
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
    for i in range(nx + 1):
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
    for j in range(ny + 1):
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

def arch(img, x0, x1, ytop, fo, ro, W, segs=4):
    cx = (x0 + x1) / 2
    # radio en px horizontales; en vertical se respeta la escala de la imagen (el arco queda algo achatado)
    r = (x1 - x0) / 2; yc = ytop + r * 0.9
    arc = [(cx - r * math.cos(math.pi * k / segs), yc - r * 0.9 * math.sin(math.pi * k / segs)) for k in range(segs + 1)]
    h = segs // 2
    def add(q, want):
        pts = [W(px, py, o) for px, py, o in q]; uvs = [uvi(img, px, py) for px, py, o in q]
        if normal_of(pts).dot(Vector(want)) < 0: pts, uvs = pts[::-1], uvs[::-1]
        FACES.append((pts, uvs, img))
    nrm = Vector(W(cx, yc, 1.0)) - Vector(W(cx, yc, 0.0))
    add([(x0, ytop, fo)] + [(x, y, fo) for x, y in arc[:h + 1]], nrm)
    add([(x, y, fo) for x, y in arc[h:]] + [(x1, ytop, fo)], nrm)
    c = Vector(W(cx, yc, fo))
    for k in range(segs):
        (xa, ya), (xb, yb) = arc[k], arc[k + 1]
        mm = (Vector(W(xa, ya, fo)) + Vector(W(xb, yb, fo))) / 2
        add([(xa, ya, fo), (xb, yb, fo), (xb, yb, ro), (xa, ya, ro)], c - mm)

def column(img, cpx, W, rad_px, nrm, udir):
    """media columna de 8 lados + capitel, con la textura de la propia columna pintada en la imagen"""
    nrm, udir = Vector(nrm), Vector(udir)
    N = 4; ylo, yhi = 612, 312
    pts = [(cpx - rad_px * math.cos(math.pi * k / N), rad_px * math.sin(math.pi * k / N)) for k in range(N + 1)]
    for k in range(N):
        (xa, da), (xb, db) = pts[k], pts[k + 1]
        oa, ob = da / SXc(img), db / SXc(img)
        q = [W(xa, ylo, oa), W(xb, ylo, ob), W(xb, yhi, ob), W(xa, yhi, oa)]
        uvs = [uvi(img, xa, ylo), uvi(img, xb, ylo), uvi(img, xb, yhi), uvi(img, xa, yhi)]
        ctr = Vector(W(cpx, ylo, 0.0)); mm = (Vector(q[0]) + Vector(q[1])) / 2
        if normal_of(q).dot(mm - ctr) < 0: q, uvs = q[::-1], uvs[::-1]
        FACES.append((q, uvs, img))
    hw = rad_px * 1.3; d = rad_px * 1.4 / SXc(img)                # capitel
    for (xa, oa), (xb, ob), want in (((cpx - hw, d), (cpx + hw, d), nrm), ((cpx - hw, 0), (cpx - hw, d), -udir), ((cpx + hw, d), (cpx + hw, 0), udir)):
        q = [W(xa, 312, oa), W(xb, 312, ob), W(xb, 296, ob), W(xa, 296, oa)]
        uvs = [uvi(img, cpx - hw, 312), uvi(img, cpx + hw, 312), uvi(img, cpx + hw, 296), uvi(img, cpx - hw, 296)]
        if normal_of(q).dot(Vector(want)) < 0: q, uvs = q[::-1], uvs[::-1]
        FACES.append((q, uvs, img))

# ================= FRENTE =================
SXc = lambda img: SXF if img == 0 else SXS
WFr = lambda px, py, o: (Xf(px), -o, Zp(py))
EL = [(100, 1100, 165, 712, 0.0), (467, 735, 130, 165, 0.05),          # paño + ático
      (85, 1115, 612, 712, 0.35),                                       # zócalo
      (100, 145, 302, 612, 0.25), (1055, 1100, 302, 612, 0.25),         # pilares de esquina
      (70, 1130, 252, 302, 0.25), (67, 1132, 235, 252, 0.6)]            # entablamento y cornisa
for a, b in ((190, 285), (357, 455), (745, 847), (915, 1015)):
    EL.append((a, b, 635, 675, 0.15))                                   # rejas del sótano (hundidas en el zócalo)
WINF = [(205, 285), (370, 450), (757, 840), (920, 1000)]
for a, b in WINF: EL.append((a, b, 350, 610, -0.3))
EL += [(562, 640, 480, 682, -0.4), (555, 645, 312, 405, -0.25)]         # puerta y ventana de arriba
relief(0, 67, 1132, 130, 712, EL, WFr, (0, -1, 0), (1, 0, 0))
for a, b in WINF: arch(0, a, b, 350, 0.0, -0.3, WFr)
for c in (167, 325, 475, 522, 680, 722, 880, 1035): column(0, c, WFr, 16, (0, -1, 0), (1, 0, 0))
# frontón
pb, pp = (442, 760), (600, 152)
zb, zp = Zp(235), Zp(152); yf = -0.65
tri = [(Xf(pb[0]), yf, zb), (Xf(pb[1]), yf, zb), (Xf(pp[0]), yf, zp)]
FACES.append((tri, [uvi(0, pb[0], 236), uvi(0, pb[1], 236), uvi(0, pp[0], 153)], 0))
for s, xe in ((-1, pb[0]), (1, pb[1])):
    sl = [(Xf(pp[0]), yf, zp), (Xf(xe), yf, zb), (Xf(xe), 4.0, zb), (Xf(pp[0]), 4.0, zp)]
    if normal_of(sl).z < 0: sl = sl[::-1]
    FACES.append((sl, [uvi(0, 600, 160)] * 4, 0))
# escalones
for k in range(3):
    y0 = -0.35 - 0.38 * (3 - k); z1 = 0.4 * (k + 1) / 3; hw = 2.0 + 0.25 * (3 - k)
    face([(-hw, y0, 0), (hw, y0, 0), (hw, y0, z1), (-hw, y0, z1)], (0, -1, 0), GRAN)
    face([(-hw, y0, z1), (hw, y0, z1), (hw, -0.35, z1), (-hw, -0.35, z1)], (0, 0, 1), GRAN)

# ================= COSTADOS (tramo de 3 ventanales + pilar final del costado de Gemini) =================
PA, PB = (100, 640), (1045, 1100)
SXS = ((PA[1] - PA[0]) + (PB[1] - PB[0])) / DS
LA = (PA[1] - PA[0]) / SXS
ELS = [(85, 1115, 612, 712, 0.35), (70, 1130, 252, 302, 0.25), (67, 1132, 235, 252, 0.6), (100, 1100, 165, 712, 0.0)]
ELS.insert(0, (100, 1100, 165, 712, 0.0))
ELS += [(100, 145, 302, 612, 0.25), (1055, 1100, 302, 612, 0.25)]
for a, b in ((190, 285), (357, 455), (495, 590)): ELS.append((a, b, 635, 675, 0.15))
WINS = [(205, 285), (370, 450), (505, 580)]
for a, b in WINS: ELS.append((a, b, 350, 610, -0.3))
ELS = [ELS[0]] + [e for e in ELS[1:] if e != ELS[0]]
for sgn in (1, -1):
    for (p0, p1, u0) in ((PA[0], PA[1], 0.0), (PB[0], PB[1], LA)):
        if sgn > 0: Ws = (lambda p0=p0, u0=u0: (lambda px, py, o: (W2 + o, u0 + (px - p0) / SXS, Zp(py))))()
        else: Ws = (lambda p0=p0, u0=u0: (lambda px, py, o: (-W2 - o, DS - (u0 + (px - p0) / SXS), Zp(py))))()
        lo = p0 - (15 if p0 == PA[0] else 0); hi = p1 + (15 if p1 == PB[1] else 0)
        relief(1, lo, hi, 165, 712, ELS, Ws, (sgn, 0, 0), (0, sgn, 0))
        for a, b in WINS:
            if p0 <= a and b <= p1: arch(1, a, b, 350, 0.0, -0.3, Ws)
        for c in (170, 330, 478, 610):
            if p0 < c < p1: column(1, c, Ws, 16, (sgn, 0, 0), (0, sgn, 0))

# contrafrente, techo plano y cuatro aguas de chapa
face([(-W2, DS, 0), (W2, DS, 0), (W2, DS, BT), (-W2, DS, BT)], (0, 1, 0), STONE)
face([(-W2, 0, ET - 0.1), (W2, 0, ET - 0.1), (W2, DS, ET - 0.1), (-W2, DS, ET - 0.1)], (0, 0, 1), ROOF)
face([(Xf(467), 0, AT), (Xf(735), 0, AT), (Xf(735), 4.0, AT), (Xf(467), 4.0, AT)], (0, 0, 1), ROOF)
for xa, xb in ((Xf(467), Xf(467)), (Xf(735), Xf(735))):
    face([(xa, 0, BT), (xa, 4.0, BT), (xa, 4.0, AT), (xa, 0, AT)], (1 if xa > 0 else -1, 0, 0), STONE)
face([(Xf(467), 4.0, BT), (Xf(735), 4.0, BT), (Xf(735), 4.0, AT), (Xf(467), 4.0, AT)], (0, 1, 0), STONE)
hx0, hx1, hy0, hy1, hz, rz = -W2 + 4, W2 - 6, 4.5, DS - 3.0, ET - 0.1, ET + 3.0
ridge = [(hx0 + (hy1 - hy0) / 2, (hy0 + hy1) / 2, rz), (hx1 - (hy1 - hy0) / 2, (hy0 + hy1) / 2, rz)]
corn = [(hx0, hy0, hz), (hx1, hy0, hz), (hx1, hy1, hz), (hx0, hy1, hz)]
for poly, want in (([corn[0], corn[1], ridge[1], ridge[0]], (0, -1, 1)), ([corn[2], corn[3], ridge[0], ridge[1]], (0, 1, 1)),
                   ([corn[1], corn[2], ridge[1]], (1, 0, 1)), ([corn[3], corn[0], ridge[0]], (-1, 0, 1))):
    face(poly, want, RUST)
# parapeto interior (cara de atrás de la balaustrada, vista desde la terraza)
face([(-W2, 0.3, ET), (W2, 0.3, ET), (W2, 0.3, BT), (-W2, 0.3, BT)], (0, 1, 0), STONE)


def clean(a):
    return a
def build():
    col = bpy.data.collections.get("Banco") or bpy.data.collections.new("Banco")
    if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)
    for nm in ("banco",):
        old = bpy.data.objects.get(nm)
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
    me = bpy.data.meshes.new("banco"); bm.to_mesh(me); bm.free(); me.validate(clean_customdata=False)
    ob = bpy.data.objects.new("banco", me); col.objects.link(ob)
    srcs, arrs = [], []
    for k, p in enumerate(IMGS):
        im = bpy.data.images.load(p, check_existing=True)
        a = np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)[::-1].copy()
        if STYLE: a = sa_style(a, **SA_SUAVE)
        arrs.append(a)
        name = "banco_img_%d" % k
        ci = bpy.data.images.get(name)
        if ci and tuple(ci.size) != tuple(im.size): bpy.data.images.remove(ci); ci = None
        ci = ci or bpy.data.images.new(name, im.size[0], im.size[1])
        ci.pixels.foreach_set(a[::-1].ravel()); ci.filepath_raw = p.replace(".png", "_sa.png"); ci.file_format = 'PNG'; ci.save()
        srcs.append(ci)
    rng = np.random.default_rng(3)
    def nz(cell, n=128):
        g = rng.random((n // cell + 1, n // cell + 1)).astype(np.float32); g[-1] = g[0]; g[:, -1] = g[:, 0]
        yy = np.arange(n) / cell; i0 = yy.astype(int); fy = (yy - i0)[:, None]; fx = (yy - i0)[None, :]
        return g[i0][:, i0] * (1 - fx) * (1 - fy) + g[i0][:, i0 + 1] * fx * (1 - fy) + g[i0 + 1][:, i0] * (1 - fx) * fy + g[i0 + 1][:, i0 + 1] * fx * fy
    timgs = []
    for tl in TILES:
        i, x0, y0, x1, y1 = tl.src
        base = np.array(tl.color, np.float32) if tl.color else np.median(arrs[i][y0:y1, x0:x1, :3].reshape(-1, 3), axis=0)
        v = (1 - tl.fine) * (0.6 * nz(32) + 0.4 * nz(16)) + tl.fine * nz(2)
        c = np.clip(base[None, None, :] * (1 - tl.var / 2 + tl.var * v[..., None]), 0, 1)
        c = np.concatenate([c, c[:, ::-1]], axis=1); c = np.concatenate([c, c[::-1]], axis=0).astype(np.float32)
        h, w = c.shape[:2]
        im = bpy.data.images.get("banco_" + tl.name)
        if im and tuple(im.size) != (w, h): bpy.data.images.remove(im); im = None
        im = im or bpy.data.images.new("banco_" + tl.name, w, h)
        im.pixels.foreach_set(np.concatenate([c[::-1], np.ones((h, w, 1), np.float32)], axis=2).ravel())
        im.filepath_raw = DIR + "\\tile_%s.png" % tl.name; im.file_format = 'PNG'; im.save()
        timgs.append(im)
    for k, img in enumerate(srcs + timgs):
        name = "banco2_mat_%d" % k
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
result = {"tris": len(ob.data.polygons), "dims": [round(v, 1) for v in ob.dimensions]}
