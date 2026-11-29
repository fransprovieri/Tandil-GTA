# Crea la animación "Idle" (quieto) para el esqueleto Mixamo del personaje (los modelos de Meshy traen sólo
# caminar/correr): brazos bajados al costado, codos un poco doblados y respiración suave. Ciclo de 60 cuadros.
# exec(open(r"F:\Tandil GTA\tools\blender\personaje_idle.py", encoding="utf-8").read())
import bpy, math
from mathutils import Matrix, Quaternion
arm = bpy.data.objects["PJ_Armature"]
old = bpy.data.actions.get("Idle")
if old: bpy.data.actions.remove(old)
ad = arm.animation_data or arm.animation_data_create(); ad.action = None
for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
act = bpy.data.actions.new("Idle"); ad.action = act
mw = arm.matrix_world; imw = mw.inverted()
# nombres: Mixamo ("mixamorig:LeftArm") o el esqueleto de Meshy ("LeftArm", "Spine01")
ALT = {"Spine1": "Spine01"}
def BN(n):
    for k in ("mixamorig:" + n, n, ALT.get(n, n)):
        if k in arm.data.bones: return k
    raise KeyError(n)
P = lambda n: arm.pose.bones[BN(n)]

def rot_world(pb, axis, deg):
    """gira el hueso alrededor de su cabeza, en ejes del mundo"""
    bpy.context.view_layer.update()
    h = mw @ pb.head
    R = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-h)
    pb.matrix = imw @ R @ mw @ pb.matrix

# cuánto bajar el brazo: depende de la pose de reposo (T = horizontal, A = ya inclinado). Se mide el ángulo
# del brazo bajo la horizontal y se lleva a ~74° (brazo al costado, apenas separado del cuerpo)
def drop(side):
    b = arm.data.bones[BN(side + "Arm")]
    v = (mw.to_3x3() @ (b.tail_local - b.head_local)).normalized()
    return globals().get("IDLE_ARM", 74) - math.degrees(math.asin(max(-1, min(1, -v.z))))
DROP = {s: drop(s) for s in ("Left", "Right")}
# brazos relajados: con el esqueleto de Meshy -6/-14 dejaba las manos 12 cm por delante del cuerpo
IDLE_FWD = globals().get("IDLE_FWD", 3)
IDLE_CODO = globals().get("IDLE_CODO", -7)

# palmas hacia el cuerpo: el modelo de Meshy tiene las palmas mirando adelante. Se gira el brazo sobre su propio
# eje (parte en el brazo y parte en el antebrazo, para que la manga no se retuerza tanto). + = hacia adentro
TW_ARM = globals().get("TW_ARM", 30); TW_FORE = globals().get("TW_FORE", 50)
def twist(pb, deg):
    bpy.context.view_layer.update()
    h = mw @ pb.head; ax = (mw @ pb.tail - h).normalized()
    R = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, ax) @ Matrix.Translation(-h)
    pb.matrix = imw @ R @ mw @ pb.matrix
def palmas(side, s):
    if TW_ARM: twist(P(side + "Arm"), TW_ARM * s)
    if TW_FORE: twist(P(side + "ForeArm"), TW_FORE * s)

def pose(t):
    for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
    br = math.sin(t * 2 * math.pi)                       # respiración
    for side, s in (("Left", 1), ("Right", -1)):
        rot_world(P(side + "Arm"), "Y", DROP[side] * s)  # brazo al costado
        rot_world(P(side + "Arm"), "X", IDLE_FWD)        # adelante (-) / atrás (+)
        rot_world(P(side + "ForeArm"), "X", IDLE_CODO - 2 * br)  # codo apenas doblado
        rot_world(P(side + "Shoulder"), "Y", (2 + 1.0 * br) * s)
        palmas(side, s)
    rot_world(P("Spine1"), "X", -1.2 * br)
    rot_world(P("Head"), "Z", 2.0 * math.sin(t * 2 * math.pi * 0.5))

names = [pb.name for pb in arm.pose.bones]
for f in range(0, 61, 10):
    pose(f / 60)
    bpy.context.view_layer.update()
    for pb in arm.pose.bones:
        pb.keyframe_insert("rotation_quaternion", frame=f)
        if pb.name.endswith("Hips"): pb.keyframe_insert("location", frame=f)
act.use_fake_user = True
ad.action = None
for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)

# caminar/correr: la animación de Meshy lleva los brazos muy adelante (codos doblados delante del pecho) y las
# palmas mirando adelante. En cada cuadro: brazos un poco atrás, codo más abierto y palmas giradas hacia el
# cuerpo. Una sola vez por importación (marca "brazos_ajustados"; para cambiar valores, volver a correr
# personaje_meshy.py, que reimporta las animaciones originales).
# SWING = cuánto del balanceo original queda (1 = igual que Meshy; 0.6 = los brazos van y vienen menos,
# alrededor de su posición media: así no se van tan atrás del torso)
RUN_BACK = globals().get("RUN_BACK", 4); RUN_CODO = globals().get("RUN_CODO", 12)
RUN_SWING = globals().get("RUN_SWING", 0.6); WALK_SWING = globals().get("WALK_SWING", 0.65)
AJUSTES = {"Running": (RUN_BACK, RUN_CODO, RUN_SWING), "Walking": (0, 0, WALK_SWING)}
sc = bpy.context.scene
fixed = {}
for name, (back, codo, swing) in AJUSTES.items():
    a = bpy.data.actions.get(name)
    if not a or a.get("brazos_ajustados"): continue
    a["brazos_ajustados"] = [back, codo, swing, TW_ARM, TW_FORE]
    ad.action = a
    frames = set()
    for fc in (a.fcurves if hasattr(a, "fcurves") else []):
        frames.update(round(k.co[0], 4) for k in fc.keyframe_points)
    if not frames:                                        # Blender 5: canales en layers/strips
        for lay in a.layers:
            for st in lay.strips:
                for cb in st.channelbags:
                    for fc in cb.fcurves: frames.update(round(k.co[0], 4) for k in fc.keyframe_points)
    # balanceo más chico: el giro de cada brazo se acerca a su giro medio del ciclo
    SW = [side + "Arm" for side in ("Left", "Right")]
    qs = {n: [] for n in SW}
    if swing < 0.999:
        for f in sorted(frames):
            sc.frame_set(int(f), subframe=f - int(f))
            for n in SW: qs[n].append(P(n).rotation_quaternion.copy())
        mean = {}
        for n in SW:
            ref = qs[n][0]; acc = Quaternion((0, 0, 0, 0))
            for q in qs[n]:
                q = q if ref.dot(q) >= 0 else -q
                acc = Quaternion((acc.w + q.w, acc.x + q.x, acc.y + q.y, acc.z + q.z))
            acc.normalize(); mean[n] = acc
    for f in sorted(frames):
        sc.frame_set(int(f), subframe=f - int(f))
        if swing < 0.999:
            for n in SW: P(n).rotation_quaternion = mean[n].slerp(P(n).rotation_quaternion, swing)
        bpy.context.view_layer.update()
        for side, s in (("Left", 1), ("Right", -1)):
            if back: rot_world(P(side + "Arm"), "X", back)
            if codo: rot_world(P(side + "ForeArm"), "X", codo)
            palmas(side, s)
        for side in ("Left", "Right"):
            for n in (side + "Arm", side + "ForeArm"):
                P(n).keyframe_insert("rotation_quaternion", frame=f)
    ad.action = None
    for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
    fixed[name] = len(frames)
result = {"idle": act.name, "range": list(act.frame_range), "bajada_brazos": {k: round(v, 1) for k, v in DROP.items()},
          "ajustadas": fixed}
