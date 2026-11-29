# Le pone al personaje (objeto "personaje", de personaje.py) el esqueleto y las animaciones de models/casual.glb.
# Pesos por zona (sin calor de huesos: la malla son piezas separadas), con mezclas suaves en las articulaciones.
# exec(open(r"F:\Tandil GTA\tools\blender\personaje_rig.py", encoding="utf-8").read())
import bpy
from mathutils import Vector

SRC = r"F:\Tandil GTA\public\models\casual.glb"
ob = bpy.data.objects["personaje"]
for o in [o for o in bpy.data.objects if o.name.startswith("PJ_")]: bpy.data.objects.remove(o, do_unlink=True)
for ac in [a for a in bpy.data.actions if a.name.startswith("CharacterArmature|")]: bpy.data.actions.remove(ac)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=SRC)
new = [o for o in bpy.data.objects if o not in before]
arm = next(o for o in new if o.type == "ARMATURE")
for o in new:
    if o is not arm: bpy.data.objects.remove(o, do_unlink=True)
arm.name = "PJ_Armature"
mw = arm.matrix_world
B = {b.name: (mw @ b.head_local) for b in arm.data.bones}

def lerp_chain(v, chain):
    """chain: [(hueso, coordenada)] creciente; mezcla lineal entre los dos vecinos"""
    if v <= chain[0][1]: return {chain[0][0]: 1.0}
    for (b0, c0), (b1, c1) in zip(chain, chain[1:]):
        if v <= c1:
            t = (v - c0) / (c1 - c0); return {b0: 1 - t, b1: t}
    return {chain[-1][0]: 1.0}

def soft(v, chain, blend):
    """como lerp_chain pero rígido en cada tramo y mezcla sólo cerca de cada unión (±blend)"""
    w = {chain[0][0]: 1.0}
    for (b0, c0), (b1, c1) in zip(chain, chain[1:]):
        if v > c1 + blend: w = {b1: 1.0}; continue
        if v >= c1 - blend:
            t = (v - (c1 - blend)) / (2 * blend); return {b0: 1 - t, b1: t}
        if v >= c0: return {b0: 1.0}
    return w

me = ob.data
part = me.attributes["part"].data if "part" in me.attributes else None
vpart = {}
for p in me.polygons:
    for vi in p.vertices: vpart[vi] = part[p.index].value if part else 0
for g in list(ob.vertex_groups): ob.vertex_groups.remove(g)
groups = {}
def add(vi, name, w):
    if w <= 1e-4: return
    if name not in groups: groups[name] = ob.vertex_groups.new(name=name)
    groups[name].add([vi], w, "ADD")

torso_chain = [("Hips", 0.89), ("Abdomen", 0.99), ("Torso", 1.15), ("Chest", 1.37), ("Neck", 1.50), ("Head", 1.58)]
for v in me.vertices:
    co = ob.matrix_world @ v.co; x, z = co.x, co.z; side = "L" if x > 0 else "R"
    pt = vpart.get(v.index, 0)
    if pt == 0:                                       # cabeza + torso
        w = lerp_chain(z, torso_chain)
        if z > 1.56: w = {"Head": 1.0}
        sh = max(0.0, min(1.0, (abs(x) - 0.12) / 0.10)) * max(0.0, min(1.0, (z - 1.26) / 0.10)) * 0.6
        if sh > 0:
            w = {k: val * (1 - sh) for k, val in w.items()}; w["Shoulder." + side] = sh
    elif pt in (3, 4):                                # brazos (pose T, a lo largo de X)
        d = abs(x)
        w = soft(d, [("Shoulder." + side, 0.0), ("UpperArm." + side, abs(B["UpperArm." + side].x)),
                     ("LowerArm." + side, abs(B["LowerArm." + side].x)), ("Wrist." + side, abs(B["Wrist." + side].x))], 0.04)
        if d < abs(B["UpperArm." + side].x) - 0.02: w = {"Shoulder." + side: 0.5, "Chest": 0.5}
    else:                                             # piernas
        side = "L" if pt == 2 else "R"
        # la zapatilla entera va con el pie (si se mezcla con la pantorrilla, al pisar se estira como una púa);
        # la mezcla queda en el tobillo, arriba de la zapatilla
        w = soft(z, [("Foot." + side, 0.0), ("LowerLeg." + side, 0.19), ("UpperLeg." + side, B["LowerLeg." + side].z),
                     ("Hips", 0.93)], 0.045)
    tot = sum(w.values())
    for k, val in w.items(): add(v.index, k, val / tot)

ob.parent = arm
ob.matrix_parent_inverse = arm.matrix_world.inverted()
for m in [m for m in ob.modifiers if m.type == "ARMATURE"]: ob.modifiers.remove(m)
mod = ob.modifiers.new("Armature", "ARMATURE"); mod.object = arm
result = {"groups": sorted(groups), "actions": len(bpy.data.actions)}
