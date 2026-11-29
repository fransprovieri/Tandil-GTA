# Edificio de Belgrano 522 (concepto pintado) -> modelo low-poly estilo GTA SA.
# Se corre dentro de Blender: exec(open(r"F:\Tandil GTA\tools\blender\edificio_522.py").read())
# Idea: la imagen del concepto es una vista de frente; la geometría es un "relieve" simple
# (pilastras que salen, ventanas y vidrieras hundidas) + toldos, balcones y equipos de aire,
# y la textura se proyecta de frente. Las caras de costado toman el color del borde.
import bpy, bmesh
from mathutils import Vector

IMG = r"F:\Tandil GTA\public\models\blender\edificio-522\concepto.png"
OUT = r"F:\Tandil GTA\public\models\blender\edificio-522\model.glb"
IW, IH = 1435, 1096          # tamaño de la imagen
L, R, G = 95, 1325, 1055     # px: borde izquierdo, derecho y vereda
S = 72.35                    # px por metro (frente de 17 m)
WALLTOP = 58                 # px: borde de la terraza
W = (R - L) / S
D = 10.0                     # profundidad del edificio (m)
T = 0.4                      # espesor de lo que asoma sobre la terraza
EPS = 0.03                   # m hacia adentro para tomar el color de los costados

X = lambda px: (px - L) / S - W / 2
Z = lambda py: (G - py) / S
PX = lambda x: (x + W / 2) * S + L
PY = lambda z: G - z * S
UV = lambda px, py: (px / IW, 1 - py / IH)

# ---- relieve del frente: (x0, x1, y0, y1 en px, cuánto sale hacia la vereda en m; negativo = hundido)
EL = [(95, 138, 35, G, 0.30), (1287, 1325, 30, G, 0.30)]                      # pilastras oscuras de las puntas
EL += [(a, b, 30, 728, 0.18) for a, b in [(355, 388), (597, 625), (757, 790), (1000, 1032)]]  # pilastras crema
EL += [(625, 757, 52, G, 0.06)]                                                # franja gris del medio
WIN_C = [(175, 336), (418, 580), (808, 978), (1066, 1250)]
WIN_R = [(183, 300), (388, 500), (575, 688)]
EL += [(a, b, t, bt, -0.18) for a, b in WIN_C for t, bt in WIN_R]              # ventanas hundidas
EL += [(a, b, 848, 1050, -0.25) for a, b in [(145, 342), (400, 585), (805, 985), (1028, 1285)]]  # vidrieras

RAIL_C = [(163, 342), (408, 585), (795, 985), (1058, 1258)]
RAIL_R = [(255, 305), (455, 505), (640, 693)]
AC = [(500, 575, 208, 255), (803, 868, 212, 256), (1058, 1120, 212, 252)]
AWN = [(68, 620), (755, 1325)]


def build():
    col = bpy.data.collections.get("Edificio522") or bpy.data.collections.new("Edificio522")
    if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)
    old = bpy.data.objects.get("edificio_522")
    if old: bpy.data.objects.remove(old, do_unlink=True)

    bm = bmesh.new()
    kind = bm.faces.layers.int.new("kind")   # 0 proyección, 1 pared lisa (crema), 2 terraza (gris)
    vcache = {}

    def V(p, shared=True):
        if not shared: return bm.verts.new(p)
        k = tuple(round(c, 4) for c in p)
        if k not in vcache: vcache[k] = bm.verts.new(k)
        return vcache[k]

    def quad(pts, want, k=0, shared=True):
        a, b, c = (Vector(p) for p in pts[:3])
        if (b - a).cross(c - a).dot(Vector(want)) < 0: pts = pts[::-1]
        f = bm.faces.new([V(p, shared) for p in pts]); f[kind] = k; return f

    # ---------- relieve del frente sobre una grilla
    xs = sorted({min(max(v, L), R) for e in EL for v in e[:2]} | {L, R})
    ys = sorted({min(max(v, 30), G) for e in EL for v in e[2:4]} | {30, WALLTOP, G})

    def off(cx, cy):
        o = None if cy < WALLTOP else 0.0
        for e in EL:
            if e[0] <= cx <= e[1] and e[2] <= cy <= e[3]: o = e[4]
        return o

    nx, ny = len(xs) - 1, len(ys) - 1
    F = [[off((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2) for j in range(ny)] for i in range(nx)]
    above = lambda j: (ys[j] + ys[j + 1]) / 2 < WALLTOP
    for i in range(nx):
        for j in range(ny):
            o = F[i][j]
            if o is None: continue
            x0, x1, zt, zb = X(xs[i]), X(xs[i + 1]), Z(ys[j]), Z(ys[j + 1])
            quad([(x0, -o, zb), (x1, -o, zb), (x1, -o, zt), (x0, -o, zt)], (0, -1, 0))
            if above(j): quad([(x0, T, zb), (x1, T, zb), (x1, T, zt), (x0, T, zt)], (0, 1, 0))
    # costados entre columnas (y bordes de afuera)
    for i in range(nx + 1):
        x = X(xs[i])
        for j in range(ny):
            a = F[i - 1][j] if i > 0 else None
            b = F[i][j] if i < nx else None
            if a == b: continue
            zt, zb = Z(ys[j]), Z(ys[j + 1])
            if a is None or b is None:
                o = b if a is None else a
                back = T if above(j) else 0.0
                if -o >= back: continue
                ya, yb, n = -o, back, ((-1 if a is None else 1), 0, 0)
            else:
                ya, yb, n = -a, -b, ((1 if a > b else -1), 0, 0)
            quad([(x, ya, zb), (x, yb, zb), (x, yb, zt), (x, ya, zt)], n)
    # techos / bajos entre filas
    for i in range(nx):
        x0, x1 = X(xs[i]), X(xs[i + 1])
        for j in range(ny):
            a = F[i][j - 1] if j > 0 else None   # celda de arriba
            b = F[i][j]                          # celda de abajo
            if a == b or b is None: continue
            z = Z(ys[j])
            if a is None:
                back = T if above(j) else 0.0
                if -b >= back: continue
                ya, yb, n = -b, back, (0, 0, 1)
            else:
                ya, yb, n = -a, -b, (0, 0, (-1 if a > b else 1))
            quad([(x0, ya, z), (x1, ya, z), (x1, yb, z), (x0, yb, z)], n)

    bmesh.ops.dissolve_limit(bm, angle_limit=0.001, verts=list(bm.verts), edges=list(bm.edges), delimit=set())

    # ---------- caja del edificio (medianeras, contrafrente, terraza)
    xl, xr, zt = X(L), X(R), Z(WALLTOP)
    quad([(xl, 0, 0), (xl, D, 0), (xl, D, zt), (xl, 0, zt)], (-1, 0, 0), 1, False)
    quad([(xr, 0, 0), (xr, D, 0), (xr, D, zt), (xr, 0, zt)], (1, 0, 0), 1, False)
    quad([(xl, D, 0), (xr, D, 0), (xr, D, zt), (xl, D, zt)], (0, 1, 0), 1, False)
    quad([(xl, 0, zt), (xr, 0, zt), (xr, D, zt), (xl, D, zt)], (0, 0, 1), 2, False)

    def box(x0, x1, z0, z1, y0, y1, back=False):
        P = lambda x, y, z: (x, y, z)
        quad([P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], (0, -1, 0), 0, False)  # frente
        quad([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], (0, 0, 1), 0, False)    # arriba
        quad([P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0)], (0, 0, -1), 0, False)   # abajo
        quad([P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)], (-1, 0, 0), 0, False)
        quad([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], (1, 0, 0), 0, False)

    for a, b in RAIL_C:                       # balcones (baranda pintada en el frente)
        for t, bt in RAIL_R: box(X(a), X(b), Z(bt), Z(t), -0.35, 0.18)
    for a, b, t, bt in AC: box(X(a), X(b), Z(bt), Z(t), -0.45, -0.02)   # equipos de aire
    for a, b in AWN:                          # toldos: perfil inclinado
        x0, x1 = X(a), X(b)
        prof = [(0.0, Z(728)), (-1.1, Z(795)), (-1.1, Z(838)), (0.0, Z(838))]
        quad([(x0, prof[0][0], prof[0][1]), (x1, prof[0][0], prof[0][1]), (x1, prof[1][0], prof[1][1]), (x0, prof[1][0], prof[1][1])], (0, -1, 1), 0, False)
        quad([(x0, -1.1, prof[2][1]), (x1, -1.1, prof[2][1]), (x1, -1.1, prof[1][1]), (x0, -1.1, prof[1][1])], (0, -1, 0), 0, False)
        quad([(x0, -1.1, prof[2][1]), (x1, -1.1, prof[2][1]), (x1, 0, prof[2][1]), (x0, 0, prof[2][1])], (0, 0, -1), 0, False)
        for x, s in ((x0, -1), (x1, 1)):
            f = bm.faces.new([bm.verts.new((x, y, z)) for y, z in prof]); f[kind] = 0
            if f.normal.x * s < 0: f.normal_flip()

    bm.normal_update()
    # ---------- UV
    uvl = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        n, k = f.normal, f[kind]
        for lp in f.loops:
            p = lp.vert.co
            if k == 1:   # paredes lisas: un parche de revoque crema
                s = (p.y / D) if abs(n.x) > 0.5 else (p.x - xl) / W
                lp[uvl].uv = UV(150 + 190 * s, 318 + 60 * (1 - p.z / zt))
            elif k == 2: # terraza: parche gris
                lp[uvl].uv = UV(640 + 100 * (p.x - xl) / W, 90 + 80 * p.y / D)
            elif n.y < -0.3 or n.y > 0.9:   # de frente (y la espalda de lo que asoma)
                lp[uvl].uv = UV(PX(p.x), PY(p.z))
            elif abs(n.x) >= abs(n.z):      # costados: color de la columna de al lado
                lp[uvl].uv = UV(PX(p.x - n.x * EPS), PY(p.z))
            else:                           # techitos y bajos: color de la fila
                lp[uvl].uv = UV(PX(p.x), PY(p.z - n.z * EPS))

    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new("edificio_522")
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new("edificio_522", me); col.objects.link(ob)

    # material: textura sin brillo
    mat = bpy.data.materials.get("edificio_522") or bpy.data.materials.new("edificio_522")
    mat.use_nodes = True
    nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(IMG, check_existing=True)
    tex.extension = 'EXTEND'
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Roughness"].default_value = 1.0
    if "Specular IOR Level" in bsdf.inputs: bsdf.inputs["Specular IOR Level"].default_value = 0.0
    me.materials.append(mat)
    return ob


def export(ob):
    for o in bpy.context.selected_objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(filepath=OUT, use_selection=True, export_format='GLB', export_yup=True)


ob = build()
result = {"tris": len(ob.data.polygons), "verts": len(ob.data.vertices), "size": [round(v, 2) for v in ob.dimensions]}
