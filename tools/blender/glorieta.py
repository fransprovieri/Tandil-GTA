# Glorieta de la plaza (reemplaza la de Meshy, 60.000 triángulos) -> low-poly estilo GTA SA.
# Referencias: Imagenes referencia/cuadros_video1/165s_glorieta_fondo.jpg y la captura de la versión Meshy
# (streetview/glorieta-nueva.jpg): basamento octogonal de piedra con rejillas, escalera, 8 columnas
# doradas, baranda y friso de hierro negro, techo octogonal crema con nervios naranja y remates.
# Correr: blender -b --factory-startup --python glorieta.py   (o exec en Blender)
# Ejes: Z arriba; la escalera mira a -Y (en three, +Z: el juego la gira hacia el centro de la plaza).
import bpy, bmesh, math, os, json, struct
import numpy as np

DIR = r"F:\Tandil GTA\public\models\blender\glorieta"
os.makedirs(DIR, exist_ok=True)
OUT = DIR + r"\model.glb"
R, ZB = 5.0, 1.3              # radio del basamento (a los vértices) y alto
RC, ZC = 4.55, 3.5            # radio de las columnas y su alto (sobre el basamento)
RE = 5.45                     # alero del techo
rng = np.random.default_rng(5)

# ---------------------------------------------------------------- texturas pintadas por código
def noise(h, w, cell):
    g = rng.random((h // cell + 2, w // cell + 2))
    yy = np.arange(h) / cell; xx = np.arange(w) / cell
    i, j = yy.astype(int), xx.astype(int); fy, fx = (yy - i)[:, None], (xx - j)[None, :]
    return g[i][:, j] * (1 - fx) * (1 - fy) + g[i][:, j + 1] * fx * (1 - fy) + g[i + 1][:, j] * (1 - fx) * fy + g[i + 1][:, j + 1] * fx * fy

def tex(name, arr):
    h, w = arr.shape[:2]
    im = bpy.data.images.get(name) or bpy.data.images.new(name, w, h, alpha=True)
    if tuple(im.size) != (w, h): im.scale(w, h)
    im.pixels.foreach_set(np.ascontiguousarray(arr[::-1]).astype(np.float32).ravel())
    im.filepath_raw = os.path.join(DIR, name + ".png"); im.file_format = 'PNG'; im.save()
    return im

def stone(h, w, col, var=0.18):
    n = 0.6 * noise(h, w, 24) + 0.4 * noise(h, w, 6)
    a = np.ones((h, w, 4), np.float32)
    a[..., :3] = np.array(col)[None, None] * (1 - var / 2 + var * n[..., None])
    return a

# basamento: piedra gris verdosa con una rejilla de ventilación al medio (una cara = toda la imagen)
base = stone(128, 256, (0.70, 0.73, 0.70))
base[:, :, :3] *= np.linspace(0.85, 1.0, 128)[:, None, None]
y0, y1, x0, x1 = 44, 92, 84, 172
base[y0 - 4:y1 + 4, x0 - 4:x1 + 4, :3] = 0.86
base[y0:y1, x0:x1, :3] = 0.42
for y in range(y0 + 3, y1, 7): base[y:y + 3, x0 + 3:x1 - 3, :3] = 0.78
T_BASE = tex("glo_basamento", base)
T_STONE = tex("glo_piedra", stone(128, 128, (0.74, 0.76, 0.73)))
floor = stone(128, 128, (0.55, 0.58, 0.60), 0.1)
floor[::32, :, :3] *= 0.75; floor[:, ::32, :3] *= 0.75
T_FLOOR = tex("glo_piso", floor)
gold = stone(64, 64, (0.72, 0.58, 0.26), 0.3)
gold[::16, :, :3] *= 1.25
T_GOLD = tex("glo_dorado", np.clip(gold, 0, 1))
# techo crema manchado (de adentro se ve igual)
roof = stone(256, 256, (0.88, 0.85, 0.78), 0.22)
T_ROOF = tex("glo_techo", roof)
T_RIB = tex("glo_nervio", stone(32, 32, (0.80, 0.38, 0.14), 0.15))
T_IRON = tex("glo_hierro", stone(32, 32, (0.13, 0.14, 0.16), 0.1))
# baranda: barrotes con pasamanos y círculos (transparente)
def rail_img(h=64, w=256):
    a = np.zeros((h, w, 4), np.float32); a[..., :3] = 0.12
    a[0:6, :, 3] = 1; a[-6:, :, 3] = 1; a[26:30, :, 3] = 1
    for x in range(0, w, 16): a[:, x:x + 3, 3] = 1
    yy, xx = np.mgrid[0:h, 0:w]
    for cx in range(8, w, 32):
        d = np.sqrt((xx - cx) ** 2 + (yy - 44) ** 2); a[(np.abs(d - 9) < 1.6), 3] = 1
    return a
T_RAIL = tex("glo_baranda", rail_img())
# friso de hierro calado (volutas)
def frieze_img(h=64, w=256):
    a = np.zeros((h, w, 4), np.float32); a[..., :3] = 0.12
    a[0:7, :, 3] = 1; a[-4:, :, 3] = 1
    yy, xx = np.mgrid[0:h, 0:w]
    for cx in range(0, w + 64, 64):
        for s in (-1, 1):
            d = np.sqrt((xx - cx - s * 16) ** 2 + (yy - 26) ** 2); a[(np.abs(d - 14) < 2.0) & (yy > 10), 3] = 1
        d = np.sqrt((xx - cx - 32) ** 2 + (yy - 52) ** 2); a[(np.abs(d - 10) < 1.8) & (yy < 60), 3] = 1
    return a
T_FRIEZE = tex("glo_friso", frieze_img())

def mat(name, img, alpha=False):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial"); b = nt.nodes.new("ShaderNodeBsdfPrincipled"); t = nt.nodes.new("ShaderNodeTexImage")
    t.image = img
    nt.links.new(t.outputs["Color"], b.inputs["Base Color"]); nt.links.new(b.outputs["BSDF"], o.inputs["Surface"])
    if alpha: nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"])
    b.inputs["Roughness"].default_value = 0.9
    if "Specular IOR Level" in b.inputs: b.inputs["Specular IOR Level"].default_value = 0.1
    return m

MATS = [mat("glo_basamento", T_BASE), mat("glo_piedra", T_STONE), mat("glo_piso", T_FLOOR), mat("glo_dorado", T_GOLD),
        mat("glo_techo", T_ROOF), mat("glo_nervio", T_RIB), mat("glo_hierro", T_IRON),
        mat("glo_baranda", T_RAIL, True), mat("glo_friso", T_FRIEZE, True)]
BASE, STONE, FLOOR, GOLD, ROOF, RIB, IRON, RAIL, FRIEZE = range(9)

# ---------------------------------------------------------------- geometría
FACES = []
def face(pts, uvs, m, want=None):
    if want is not None:
        a, b, c = (np.array(p) for p in pts[:3])
        n = np.cross(b - a, c - a)
        if np.linalg.norm(n) < 1e-9 and len(pts) > 3: n = np.cross(c - a, np.array(pts[3]) - a)
        if np.dot(n, want) < 0: pts, uvs = pts[::-1], uvs[::-1]
    FACES.append((pts, uvs, m))

def quad(a, b, c, d, m, want, u=(0, 1), v=(0, 1)):
    face([a, b, c, d], [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])], m, want)

def oct_pts(r, z, n=8, rot=math.pi / 8):
    return [(r * math.cos(rot + 2 * math.pi * k / n), r * math.sin(rot + 2 * math.pi * k / n), z) for k in range(n)]

def prism(cx, cy, r, z0, z1, m, sides=8, cap=True, uscale=1.0):
    P = [(cx + r * math.cos(2 * math.pi * k / sides), cy + r * math.sin(2 * math.pi * k / sides)) for k in range(sides)]
    for k in range(sides):
        a, b = P[k], P[(k + 1) % sides]
        quad((a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1), m,
             ((a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cy, 0), (k / sides * uscale, (k + 1) / sides * uscale), (0, (z1 - z0)))
    if cap: face([(x, y, z1) for x, y in P], [(0.5 + 0.5 * math.cos(2 * math.pi * k / sides), 0.5 + 0.5 * math.sin(2 * math.pi * k / sides)) for k in range(sides)], m, (0, 0, 1))

def lathe(cx, cy, prof, m, sides=8, z0=0.0):
    rings = [[(cx + r * math.cos(2 * math.pi * k / sides), cy + r * math.sin(2 * math.pi * k / sides), z0 + z) for k in range(sides)] for r, z in prof]
    for j in range(len(prof) - 1):
        for k in range(sides):
            a0, a1, b0, b1 = rings[j][k], rings[j][(k + 1) % sides], rings[j + 1][k], rings[j + 1][(k + 1) % sides]
            want = ((a0[0] + a1[0]) / 2 - cx, (a0[1] + a1[1]) / 2 - cy, (prof[j][0] - prof[j + 1][0]) * 2)
            uv = [(k / sides, j / len(prof)), ((k + 1) / sides, j / len(prof)), ((k + 1) / sides, (j + 1) / len(prof)), (k / sides, (j + 1) / len(prof))]
            if prof[j + 1][0] < 1e-4: face([a0, a1, b0], uv[:3], m, want)
            else: face([a0, a1, b1, b0], uv, m, want)

# basamento octogonal (una cara de la escalera: k = 6 mira a -Y con rot pi/8)
P0, P1 = oct_pts(R, 0), oct_pts(R, ZB)
STAIR = min(range(8), key=lambda k: (P0[k][1] + P0[(k + 1) % 8][1]) / 2)
for k in range(8):
    a, b, c, d = P0[k], P0[(k + 1) % 8], P1[(k + 1) % 8], P1[k]
    quad(a, b, c, d, BASE if k != STAIR else STONE, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0))
    # cornisa del basamento
    e0, e1 = oct_pts(R + 0.15, ZB - 0.18), oct_pts(R + 0.15, ZB)
    quad(e0[k], e0[(k + 1) % 8], e1[(k + 1) % 8], e1[k], STONE, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0), v=(0, 0.1))
    quad(P1[k], P1[(k + 1) % 8], e1[(k + 1) % 8], e1[k], STONE, (0, 0, -1) if False else ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -0.5), v=(0, 0.05))
top = oct_pts(R + 0.15, ZB)
face(top, [(0.5 + x / (2 * R), 0.5 + y / (2 * R)) for x, y, z in top], FLOOR, (0, 0, 1))
# escalera: 6 escalones con muretes, centrada en la cara STAIR
a, b = P0[STAIR], P0[(STAIR + 1) % 8]
mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); L = math.hypot(b[0] - a[0], b[1] - a[1])
nx, ny = mid[0] / math.hypot(*mid), mid[1] / math.hypot(*mid); tx, ty = -ny, nx
W2, NST, DEP = 1.05, 6, 0.38
def P(s, t, z): return (mid[0] + tx * s + nx * t, mid[1] + ty * s + ny * t, z)
for i in range(NST):
    t0, t1 = DEP * (NST - i - 1), DEP * (NST - i); z1 = ZB * (i + 1) / (NST + 0.0)
    if i == NST - 1: t0 = -0.01
    quad(P(-W2, t0, z1), P(W2, t0, z1), P(W2, t1, z1), P(-W2, t1, z1), STONE, (0, 0, 1), v=(0, 0.2))
    quad(P(-W2, t1, z1 - ZB / NST), P(W2, t1, z1 - ZB / NST), P(W2, t1, z1), P(-W2, t1, z1), STONE, (nx, ny, 0), v=(0, 0.1))
for s in (-W2 - 0.3, W2):                                   # muretes
    s1 = s + 0.3
    quad(P(s, 0, 0), P(s, DEP * NST, 0), P(s, DEP * NST, 0.35), P(s, 0, ZB + 0.25), STONE, (tx * (1 if s > 0 else -1), ty * (1 if s > 0 else -1), 0))
    quad(P(s1, 0, 0), P(s1, DEP * NST, 0), P(s1, DEP * NST, 0.35), P(s1, 0, ZB + 0.25), STONE, (tx * (1 if s > 0 else -1), ty * (1 if s > 0 else -1), 0))
    quad(P(s, 0, ZB + 0.25), P(s1, 0, ZB + 0.25), P(s1, DEP * NST, 0.35), P(s, DEP * NST, 0.35), STONE, (nx, ny, 1))
    quad(P(s, DEP * NST, 0), P(s1, DEP * NST, 0), P(s1, DEP * NST, 0.35), P(s, DEP * NST, 0.35), STONE, (nx, ny, 0))

# columnas doradas con basa y capitel
CP = oct_pts(RC, ZB)
for x, y, _ in CP:
    lathe(x, y, [(0.24, 0), (0.24, 0.25), (0.15, 0.3), (0.12, 0.6), (0.11, ZC - 0.5), (0.16, ZC - 0.35), (0.22, ZC - 0.1), (0.22, ZC)], GOLD, sides=8, z0=ZB)
# baranda entre columnas (menos el tramo de la escalera) y friso arriba
for k in range(8):
    a, b = CP[k], CP[(k + 1) % 8]
    m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    want = (m[0], m[1], 0)
    side = math.hypot(b[0] - a[0], b[1] - a[1])
    if k != STAIR:
        quad((a[0], a[1], ZB), (b[0], b[1], ZB), (b[0], b[1], ZB + 0.95), (a[0], a[1], ZB + 0.95), RAIL, want, u=(0, side / 2.2))
    quad((a[0], a[1], ZB + ZC - 0.75), (b[0], b[1], ZB + ZC - 0.75), (b[0], b[1], ZB + ZC), (a[0], a[1], ZB + ZC), FRIEZE, want, u=(0, side / 2.6))
# alero y techo octogonal (cono) con nervios naranja y remates
ZE = ZB + ZC
E0, E1 = oct_pts(RE, ZE), oct_pts(RE, ZE + 0.3)
for k in range(8):
    a, b = E0[k], E0[(k + 1) % 8]
    quad(a, b, E1[(k + 1) % 8], E1[k], STONE, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0), v=(0, 0.15))
face(E0, [(0.5 + x / (2 * RE), 0.5 + y / (2 * RE)) for x, y, z in E0], ROOF, (0, 0, -1))                # cielorraso
APEX = (0, 0, ZE + 2.0)
for k in range(8):
    a, b = E1[k], E1[(k + 1) % 8]
    face([a, b, APEX], [(0, 0), (1, 0), (0.5, 1)], ROOF, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 2.5))
    # nervio: tira angosta sobre la arista
    ax, ay, az = a; L2 = math.hypot(ax, ay); px, py = -ay / L2 * 0.12, ax / L2 * 0.12
    face([(ax - px, ay - py, az + 0.03), (ax + px, ay + py, az + 0.03), (px, py, APEX[2] + 0.03), (-px, -py, APEX[2] + 0.03)],
         [(0, 0), (1, 0), (1, 1), (0, 1)], RIB, (ax, ay, 3.0))
    # remate en cada esquina
    lathe(ax * 0.98, ay * 0.98, [(0.1, 0), (0.12, 0.1), (0.05, 0.3), (0.1, 0.42), (0.0, 0.7)], IRON, sides=6, z0=E1[k][2])
lathe(0, 0, [(0.45, 0), (0.2, 0.25), (0.12, 0.6), (0.2, 0.75), (0.08, 1.0), (0.14, 1.25), (0.0, 1.8)], IRON, sides=8, z0=APEX[2] - 0.15)

# ---------------------------------------------------------------- objeto y exportación
for o in list(bpy.data.objects):
    if o.name.startswith("glorieta"): bpy.data.objects.remove(o, do_unlink=True)
bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
for pts, uvs, m in FACES:
    try: f = bm.faces.new([bm.verts.new(p) for p in pts])
    except ValueError: continue
    f.material_index = m
    for lp, uv in zip(f.loops, uvs): lp[uvl].uv = uv
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.0005)
bmesh.ops.triangulate(bm, faces=list(bm.faces))
me = bpy.data.meshes.new("glorieta"); bm.to_mesh(me); bm.free()
for m in MATS: me.materials.append(m)
ob = bpy.data.objects.new("glorieta", me); bpy.context.scene.collection.objects.link(ob)
for o in bpy.context.selected_objects: o.select_set(False)
ob.select_set(True); bpy.context.view_layer.objects.active = ob
bpy.ops.export_scene.gltf(filepath=OUT, use_selection=True, export_format='GLB', export_yup=True)

# baranda y friso: alphaMode MASK y doble cara (el exportador no siempre lo marca)
b = open(OUT, "rb").read()
jl = struct.unpack_from("<I", b, 12)[0]; js = json.loads(b[20:20 + jl])
for m in js.get("materials", []):
    if m.get("name") in ("glo_baranda", "glo_friso"): m["alphaMode"] = "MASK"; m["alphaCutoff"] = 0.5; m["doubleSided"] = True
    if m.get("name") == "glo_techo": m["doubleSided"] = True
nj = json.dumps(js, separators=(",", ":")).encode(); nj += b" " * ((4 - len(nj) % 4) % 4)
rest = b[20 + jl:]
open(OUT, "wb").write(b[:8] + struct.pack("<I", 12 + 8 + len(nj) + len(rest)) + struct.pack("<I", len(nj)) + b"JSON" + nj + rest)
result = {"tris": len(me.polygons), "kb": os.path.getsize(OUT) // 1024}
print("GLORIETA", result)
