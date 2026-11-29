# Parroquia Santísimo Sacramento: maqueta de bloques (referencia estructural, antes del modelo final).
# exec(open(r"F:\Tandil GTA\tools\blender\iglesia_bloques.py", encoding="utf-8").read())
# Coordenadas de planta: u = metros a lo largo del frente sobre Belgrano (u=0 = esquina con Fuerte
# Independencia), v = metros hacia el fondo (v=0 = línea del frente según OSM).
# En Blender: X = 14.7 - u (así, mirando de frente, Fuerte Independencia queda a la derecha), Y = v.
import bpy, bmesh, math
from mathutils import Vector

CU = 14.7
P = lambda u, v, z=0.0: (CU - u, v, z)

# contorno real (OSM, w904335328) en (u, v)
OSM = [(0, 0), (-0.2, 13.7), (5.0, 13.7), (4.9, 30.3), (0.7, 31.7), (1.0, 40.3), (6.2, 40.8), (5.6, 72.0),
       (26.6, 71.9), (30.4, 70.9), (31.2, 54.2), (24.8, 52.8), (25.2, 39.8), (29.9, 39.3), (29.6, 32.2),
       (24.8, 31.4), (23.9, 12.3), (29.8, 11.8), (29.4, 0)]

COL = {
    'fachada': (0.93, 0.89, 0.80, 1), 'torre': (0.97, 0.95, 0.90, 1), 'cupula': (0.62, 0.64, 0.68, 1),
    'nave': (0.78, 0.80, 0.84, 1), 'lateral': (0.55, 0.70, 0.52, 1), 'crucero': (0.90, 0.86, 0.78, 1),
    'casa': (0.96, 0.96, 0.96, 1), 'anexo': (0.70, 0.68, 0.64, 1), 'osm': (0.9, 0.1, 0.1, 1),
}


def mat(name):
    m = bpy.data.materials.get("bq_" + name) or bpy.data.materials.new("bq_" + name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = COL[name]; b.inputs["Roughness"].default_value = 0.9
    m.diffuse_color = COL[name]
    return m


col = bpy.data.collections.get("IglesiaBloques")
if col:
    for o in list(col.objects): bpy.data.objects.remove(o, do_unlink=True)
else:
    col = bpy.data.collections.new("IglesiaBloques"); bpy.context.scene.collection.children.link(col)


def obj(name, bm, m):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); col.objects.link(o); me.materials.append(mat(m)); return o


def block(name, u0, u1, v0, v1, z0, z1, m):
    bm = bmesh.new()
    vs = [bm.verts.new(P(u, v, z)) for z in (z0, z1) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))]
    for f in ((0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)): bm.faces.new([vs[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, m)


def gable(name, u0, u1, v0, v1, z0, h, m, along='u'):
    """techo / frontón a dos aguas; la cumbrera va a lo largo de 'along'"""
    bm = bmesh.new()
    if along == 'v':
        a, b, c, d = P(u0, v0, z0), P(u1, v0, z0), P(u1, v1, z0), P(u0, v1, z0)
        r0, r1 = P((u0 + u1) / 2, v0, z0 + h), P((u0 + u1) / 2, v1, z0 + h)
        V = [bm.verts.new(p) for p in (a, b, c, d, r0, r1)]
        for f in ((0, 1, 4), (3, 2, 5), (0, 4, 5, 3), (1, 2, 5, 4), (0, 3, 2, 1)): bm.faces.new([V[i] for i in f])
    else:
        a, b, c, d = P(u0, v0, z0), P(u1, v0, z0), P(u1, v1, z0), P(u0, v1, z0)
        r0, r1 = P(u0, (v0 + v1) / 2, z0 + h), P(u1, (v0 + v1) / 2, z0 + h)
        V = [bm.verts.new(p) for p in (a, b, c, d, r0, r1)]
        for f in ((0, 3, 4), (1, 2, 5), (0, 1, 5, 4), (3, 2, 5, 4), (0, 1, 2, 3)): bm.faces.new([V[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, m)


def prism(name, cu, cv, r, z0, z1, m, sides=8):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r, radius2=r, depth=z1 - z0,
                          matrix=__import__('mathutils').Matrix.Translation(P(cu, cv, (z0 + z1) / 2)))
    return obj(name, bm, m)


def dome(name, cu, cv, r, z0, h, m, sides=12):
    """cúpula ovalada (tipo huevo, como las de la iglesia)"""
    bm = bmesh.new()
    rings = 6
    prev = None; top = None
    for k in range(rings + 1):
        t = k / rings; ang = t * math.pi / 2
        rr = r * math.cos(ang) * (1 + 0.12 * math.sin(ang * 2)); z = z0 + h * math.sin(ang)
        if k == rings:
            top = bm.verts.new(P(cu, cv, z))
            for i in range(sides): bm.faces.new((prev[i], prev[(i + 1) % sides], top))
            break
        ring = [bm.verts.new(P(cu + rr * math.cos(2 * math.pi * i / sides), cv + rr * math.sin(2 * math.pi * i / sides), z)) for i in range(sides)]
        if prev:
            for i in range(sides): bm.faces.new((prev[i], prev[(i + 1) % sides], ring[(i + 1) % sides], ring[i]))
        prev = ring
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, m)


def vault(name, u0, u1, v0, v1, z0, m, seg=10, apse=True):
    """nave con bóveda de cañón (techo de chapa curvo) y remate semicircular al fondo"""
    bm = bmesh.new()
    r = (u1 - u0) / 2; cu = (u0 + u1) / 2
    prof = [(cu + r * math.cos(math.pi * i / seg), z0 + r * 0.8 * math.sin(math.pi * i / seg)) for i in range(seg + 1)]
    A = [bm.verts.new(P(u, v0, z)) for u, z in prof]; B = [bm.verts.new(P(u, v1, z)) for u, z in prof]
    for i in range(seg): bm.faces.new((A[i], A[i + 1], B[i + 1], B[i]))
    bm.faces.new(A)
    if apse:  # cuarto de esfera al fondo
        prev = B
        for k in range(1, 5):
            a = k / 4 * math.pi / 2
            ring = [bm.verts.new(P(cu + (u - cu) * math.cos(a), v1 + r * math.sin(a) * abs(math.sin(math.pi * i / seg)) ** 0.5, z0 + (z - z0) * math.cos(a) + r * 0.8 * math.sin(a) * 0.0)) for i, (u, z) in enumerate(prof)]
            for i in range(seg): bm.faces.new((prev[i], prev[i + 1], ring[i + 1], ring[i]))
            prev = ring
    else:
        bm.faces.new(B)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, m)


# ---------------- FACHADA (sobre Belgrano)
block("fachada cuerpo bajo", 0, 29.4, 0, 9, 0, 8.5, 'fachada')
block("fachada cuerpo alto", 2.0, 27.4, 0.4, 9, 8.5, 14.5, 'fachada')
block("fachada calle central", 11.4, 18.0, -0.6, 9, 0, 16.0, 'fachada')       # cuerpo central adelantado
gable("frontón central", 11.4, 18.0, -0.6, 1.0, 16.0, 3.0, 'fachada')
block("balcón rosetón", 11.9, 17.5, -1.6, -0.6, 8.3, 8.9, 'fachada')

# torres laterales (Fuerte Independencia = u bajo, colegio = u alto)
for k, cu in (("der", 7.1), ("izq", 22.5)):
    cv = 6.3
    block(f"torre {k} caña", cu - 2.8, cu + 2.8, cv - 2.8, cv + 2.8, 14.5, 21.5, 'torre')
    gable(f"torre {k} frontón frente", cu - 2.8, cu + 2.8, cv - 2.8, cv + 2.8, 21.5, 2.6, 'torre', along='v')
    gable(f"torre {k} frontón costado", cu - 2.8, cu + 2.8, cv - 2.8, cv + 2.8, 21.5, 2.6, 'torre', along='u')
    for du in (-2.6, 2.6):
        for dv in (-2.6, 2.6): prism(f"torre {k} pináculo", cu + du, cv + dv, 0.3, 21.5, 23.6, 'torre', 4)
    prism(f"torre {k} linterna", cu, cv, 2.0, 22.5, 25.8, 'torre', 8)
    dome(f"torre {k} cúpula", cu, cv, 2.1, 25.8, 4.4, 'cupula')
    prism(f"torre {k} cruz", cu, cv, 0.08, 30.2, 32.0, 'cupula', 4)

# torre central (campanario con la estatua)
cu, cv = 14.7, 7.5
block("campanario cuerpo", cu - 3.1, cu + 3.1, cv - 3.1, cv + 3.1, 14.5, 24.5, 'torre')
block("campanario cornisa", cu - 3.5, cu + 3.5, cv - 3.5, cv + 3.5, 24.5, 25.2, 'torre')
block("campanario campanas", cu - 2.8, cu + 2.8, cv - 2.8, cv + 2.8, 25.2, 30.5, 'torre')
gable("campanario frontón frente", cu - 2.8, cu + 2.8, cv - 2.8, cv + 2.8, 30.5, 2.8, 'torre', along='v')
gable("campanario frontón costado", cu - 2.8, cu + 2.8, cv - 2.8, cv + 2.8, 30.5, 2.8, 'torre', along='u')
prism("campanario linterna", cu, cv, 2.2, 31.5, 35.0, 'torre', 8)
dome("campanario cúpula", cu, cv, 2.3, 35.0, 4.8, 'cupula')
prism("campanario cruz", cu, cv, 0.08, 39.7, 41.8, 'cupula', 4)

# ---------------- CUERPO DE LA IGLESIA
vault("nave (bóveda de chapa)", 9.0, 20.4, 9, 44, 12.0, 'nave')
block("nave muros", 9.0, 20.4, 9, 44, 0, 12.0, 'nave')
block("lateral Fuerte Indep. (techo verde)", 5.0, 9.0, 9, 31, 0, 8.0, 'lateral')
block("lateral colegio (techo verde)", 20.4, 24.5, 9, 31, 0, 8.0, 'lateral')
block("crucero (sale a la vereda)", 0.8, 29.8, 31, 40.5, 0, 10.0, 'crucero')

# ---------------- CASA PARROQUIAL Y ANEXOS
block("casa parroquial (balaustrada)", 5.8, 14.0, 40.5, 72, 0, 6.5, 'casa')
block("casa parroquial baranda", 5.8, 6.2, 40.5, 72, 6.5, 7.4, 'casa')
block("anexo fondo", 14.0, 26.5, 44.5, 72, 0, 5.0, 'anexo')
block("anexo esquina fondo", 25.0, 31.0, 54.2, 71, 0, 5.0, 'anexo')

# contorno OSM en el piso (línea roja)
bm = bmesh.new()
vs = [bm.verts.new(P(u, v, 0.05)) for u, v in OSM]
for i in range(len(vs)): bm.edges.new((vs[i], vs[(i + 1) % len(vs)]))
o = obj("contorno OSM", bm, 'osm')
mod = o.modifiers.new("grosor", 'SKIN')
for v in o.data.skin_vertices[0].data: v.radius = (0.15, 0.15)

result = {"objetos": len(col.objects)}
