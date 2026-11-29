# Hotel Dior (frente sobre la plaza) -> modelo low-poly estilo GTA SA.
# exec(open(r"F:\Tandil GTA\tools\blender\hotel_dior.py", encoding="utf-8").read())
# Texturas: frente.png (vista ortográfica de frente) y costado.png (de costado), hechas con ChatGPT.
# Frente a -Y (en el juego +Z), origen en el centro de la línea de fachada, a nivel de vereda.
import bpy, bmesh, math, os
from mathutils import Vector

DIR = r"F:\Tandil GTA\public\models\blender\hotel-dior"
FRONT, SIDE, OUT = DIR + r"\frente.png", DIR + r"\costado.png", DIR + r"\model.glb"
FW, FH = 1001, 1572
SW, SH = 1016, 1548
S, CX, GY = 55.4, 497.5, 1538          # frente: px/m, eje, vereda
SS, SX0, SGY = 54.7, 250, 1505         # costado: px/m, línea de fachada, vereda
X = lambda px: (px - CX) / S
Z = lambda py: (GY - py) / S
EPS = 0.03
D = 12.0                                # fondo
BAY = 0.86                              # cuánto salen los bow windows
TOPZ = Z(205)

def fuv(px, py): return (min(max(px, 0.5), FW - 0.5) / FW, 1 - min(max(py, 0.5), FH - 0.5) / FH)
def suv(px, py): return (min(max(px, 0.5), SW - 0.5) / SW, 1 - min(max(py, 0.5), SH - 0.5) / SH)

FACES = []
def normal_of(pts):
    a, b, c = (Vector(p) for p in pts[:3])
    n = (b - a).cross(c - a)
    return n.normalized() if n.length > 1e-9 else Vector((0, 0, 1))

def face(pts, want, uvf, mat):
    pts = [tuple(p) for p in pts]
    if normal_of(pts).dot(Vector(want)) < 0: pts = pts[::-1]
    n = normal_of(pts)
    FACES.append((pts, [uvf(Vector(p), n) for p in pts], mat))

# ---- UV
def front(p, n):          # proyección de frente (material 0)
    if n.y < -0.3 or n.y > 0.9: return fuv(CX + p.x * S, GY - p.z * S)
    if abs(n.x) >= abs(n.z): return fuv(CX + (p.x - n.x * EPS) * S, GY - p.z * S)
    if n.z > 0.5: return fuv(600 + p.x * 3, 222 + p.y * 3)          # arriba: revoque del parapeto
    return fuv(CX + p.x * S, GY - (p.z - n.z * EPS) * S)

def side(p, n):           # medianeras y fondo con la vista de costado (material 1)
    if abs(n.x) > 0.5: return suv(SX0 + p.y * SS, SGY - p.z * SS)
    if n.y > 0.5: return suv(420 + (p.x + 6.5) / 13 * 300, SGY - p.z * SS)
    return suv(450 + p.x * 4, 700 + p.y * 4)                          # techo: revoque liso

def solid_dark(p, n): return fuv(430, 112)                           # caño negro del bastidor

def box(x0, x1, y0, y1, z0, z1, uvf, mat, skip=()):
    F = {'-y': ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)),
         '+y': ([(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], (0, 1, 0)),
         '-x': ([(x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)], (-1, 0, 0)),
         '+x': ([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], (1, 0, 0)),
         '+z': ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1)),
         '-z': ([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], (0, 0, -1))}
    for k, (pts, n) in F.items():
        if k not in skip: face(pts, n, uvf, mat)

# ---------------- planta baja: pilares al frente, vidrieras hundidas
GZ = Z(1190)                       # arriba de la planta baja (abajo de la marquesina)
gx0, gx1 = X(140), X(855)
piers = [(140, 170), (582, 612), (825, 855)]
glass = [(170, 582), (612, 825)]
for a, b in piers: box(X(a), X(b), 0, 0.3, 0, GZ, front, 0, skip=('+y', '-z', '+z'))
for a, b in glass:
    face([(X(a), 0.3, 0), (X(b), 0.3, 0), (X(b), 0.3, GZ), (X(a), 0.3, GZ)], (0, -1, 0), front, 0)
box(X(170), X(582), -0.08, 0.3, Z(1388), Z(1343), front, 0, skip=('+y',))      # banda HOTEL DIOR
box(X(612), X(846), -0.45, 0.3, Z(1382), Z(1345), front, 0, skip=('+y',))      # alerito de la entrada
# costados y fondo de la planta baja
face([(gx0, 0, 0), (gx0, D, 0), (gx0, D, GZ), (gx0, 0, GZ)], (-1, 0, 0), side, 1)
face([(gx1, 0, 0), (gx1, D, 0), (gx1, D, GZ), (gx1, 0, GZ)], (1, 0, 0), side, 1)

# ---------------- marquesina
mx0, mx1 = X(122), X(877)
box(mx0, mx1, -1.6, 0.3, GZ, Z(1120), front, 0, skip=('+y',))

# ---------------- torre: tiras de pared y bow windows con el chanfle a la izquierda
tx0, tx1 = X(152), X(848)
zb = Z(1120)
BAYS = [(172, 212, 328), (348, 385, 498), (518, 555, 667), (688, 725, 830)]   # pared, frente del bay, fin
edges = [152] + [v for b in BAYS for v in (b[0], b[2])] + [848]
for i in range(0, len(edges), 2):                       # tiras de pared entre bays (Y = 0)
    a, b = edges[i], edges[i + 1]
    face([(X(a), 0, zb), (X(b), 0, zb), (X(b), 0, TOPZ), (X(a), 0, TOPZ)], (0, -1, 0), front, 0)
for x0, xf, x1 in BAYS:
    A, F0, B = X(x0), X(xf), X(x1)
    face([(A, 0, zb), (F0, -BAY, zb), (F0, -BAY, TOPZ), (A, 0, TOPZ)], (-1, -1, 0), front, 0)   # chanfle
    face([(F0, -BAY, zb), (B, -BAY, zb), (B, -BAY, TOPZ), (F0, -BAY, TOPZ)], (0, -1, 0), front, 0)
    face([(B, -BAY, zb), (B, 0, zb), (B, 0, TOPZ), (B, -BAY, TOPZ)], (1, 0, 0), front, 0)
    face([(A, 0, TOPZ), (F0, -BAY, TOPZ), (B, -BAY, TOPZ), (B, 0, TOPZ)], (0, 0, 1), front, 0)
# medianeras, contrafrente y terraza de la torre
face([(tx0, 0, GZ), (tx0, D, GZ), (tx0, D, TOPZ), (tx0, 0, TOPZ)], (-1, 0, 0), side, 1)
face([(tx1, 0, GZ), (tx1, D, GZ), (tx1, D, TOPZ), (tx1, 0, TOPZ)], (1, 0, 0), side, 1)
face([(gx0, D, 0), (gx1, D, 0), (gx1, D, TOPZ), (gx0, D, TOPZ)], (0, 1, 0), side, 1)
face([(tx0, 0, TOPZ), (tx1, 0, TOPZ), (tx1, D, TOPZ), (tx0, D, TOPZ)], (0, 0, 1), side, 1)
# escalón entre la planta baja (más ancha) y la torre
for xa, xb in ((gx0, tx0), (tx1, gx1)):
    face([(xa, 0, GZ), (xb, 0, GZ), (xb, D, GZ), (xa, D, GZ)], (0, 0, 1), side, 1)

# ---------------- en la terraza: tanque / sala de máquinas y bastidor de caños
hz = Z(30)
cy0, cy1 = (390 - SX0) / SS, (508 - SX0) / SS
box(X(290), X(418), cy0, cy1, TOPZ, hz, front, 0, skip=('-z',))
for f in FACES[-5:]:
    pass
fz = Z(105)
fy0, fy1 = (527 - SX0) / SS, (880 - SX0) / SS
fxa, fxb = X(422), X(813)
t = 0.07
for xx in (fxa, (fxa + fxb) / 2, fxb):
    for yy in (fy0, fy1): box(xx - t, xx + t, yy - t, yy + t, TOPZ, fz, solid_dark, 0, skip=('-z',))
for yy in (fy0, fy1): box(fxa - t, fxb + t, yy - t, yy + t, fz - 0.14, fz, solid_dark, 0)
for xx in (fxa, fxb): box(xx - t, xx + t, fy0 - t, fy1 + t, fz - 0.14, fz, solid_dark, 0)

# ---------------- cartel vertical HOTEL DIOR (sale perpendicular a la fachada)
sx = X(525.5); th = 0.13
sy1 = -BAY - (203 - 153) / SS
sy0 = sy1 - (153 - 77) / SS
sz0, sz1 = Z(995), Z(465)
def sign_uv(p, n):
    if abs(n.x) > 0.5:
        k = (p.y - sy0) / (sy1 - sy0)
        if n.x < 0: k = 1 - k                      # del otro lado también se lee bien
        # el cartel del costado va de y=403 a 975 (px); se estira a la altura del frente
        return suv(77 + k * 76, 403 + (sz1 - p.z) / (sz1 - sz0) * (975 - 403))
    return fuv(525.5, GY - p.z * S)                # cantos: el amarillo del frente
box(sx - th, sx + th, sy0, sy1, sz0, sz1, sign_uv, 1)
for zz in (sz0 + 0.6, (sz0 + sz1) / 2, sz1 - 0.8):
    box(sx - 0.05, sx + 0.05, sy1, -BAY + 0.05, zz - 0.05, zz + 0.05, solid_dark, 0)


def build():
    col = bpy.data.collections.get("HotelDior") or bpy.data.collections.new("HotelDior")
    if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)
    old = bpy.data.objects.get("hotel_dior")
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
    me = bpy.data.meshes.new("hotel_dior"); bm.to_mesh(me); bm.free(); me.validate(clean_customdata=False)
    ob = bpy.data.objects.new("hotel_dior", me); col.objects.link(ob)
    for name, path in (("dior_frente", FRONT), ("dior_costado", SIDE)):
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
        o = nt.nodes.new("ShaderNodeOutputMaterial"); b = nt.nodes.new("ShaderNodeBsdfPrincipled"); tx = nt.nodes.new("ShaderNodeTexImage")
        tx.image = bpy.data.images.load(path, check_existing=True); tx.extension = 'EXTEND'
        nt.links.new(tx.outputs["Color"], b.inputs["Base Color"]); nt.links.new(b.outputs["BSDF"], o.inputs["Surface"])
        b.inputs["Roughness"].default_value = 1.0
        if "Specular IOR Level" in b.inputs: b.inputs["Specular IOR Level"].default_value = 0.0
        me.materials.append(m)
    return ob

ob = build()
result = {"tris": len(ob.data.polygons), "dims": [round(v, 2) for v in ob.dimensions]}
