# Parte los tramos en cada esquina existente que les queda encima (puntas de otras calles a menos de 3 m del medio
# del tramo): el juego se cierra si una calle nueva pasa por encima de una esquina sin unirse ahí.
# Uso: python -I partir.py desde [incluir_extra...]  -> data/cs2/calles_resto.json
import json, math, sys
ROOT = r"F:\Tandil GTA"
t = json.load(open(ROOT + r"\data\cs2\calles_base.json", encoding="utf-8"))
desde = int(sys.argv[1]); extra = [int(a) for a in sys.argv[2:]]
pts = {(s["x1"], s["z1"]) for s in t} | {(s["x2"], s["z2"]) for s in t}
grid = {}
for p in pts: grid.setdefault((int(p[0] // 50), int(p[1] // 50)), []).append(p)
out = []
for i in extra + list(range(desde, len(t))):
    s = t[i]; a, b = (s["x1"], s["z1"]), (s["x2"], s["z2"])
    dx, dz = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dz) or 1
    cuts = []
    for gx in range(int(min(a[0], b[0]) // 50) - 1, int(max(a[0], b[0]) // 50) + 2):
        for gz in range(int(min(a[1], b[1]) // 50) - 1, int(max(a[1], b[1]) // 50) + 2):
            for p in grid.get((gx, gz), []):
                tt = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (L * L)
                if 0 < tt < 1 and tt * L > 6 and (1 - tt) * L > 6:
                    d = abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / L
                    if d < 3: cuts.append((tt, p))
    cuts.sort(); seq = [a] + [p for _, p in cuts] + [b]
    for p0, p1 in zip(seq, seq[1:]):
        if math.hypot(p1[0] - p0[0], p1[1] - p0[1]) >= 8:
            out.append(dict(s, x1=p0[0], z1=p0[1], x2=p1[0], z2=p1[1], orig=i))
json.dump(out, open(ROOT + r"\data\cs2\calles_resto.json", "w", encoding="utf-8"), ensure_ascii=False)
print(len(out), "piezas de", len(extra) + len(t) - desde, "tramos")
