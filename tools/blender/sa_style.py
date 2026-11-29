# Filtro "estilo GTA San Andreas" para texturas de fachada (numpy, sin dependencias).
# GUARDADO PARA MÁS ADELANTE (2026-11-28): probado en el municipio y descartado por ahora. En el juego
# el posterizado (levels/post) deja manchas rosa/verde en los tonos medios y, sumado a la mugre del
# shader del juego, quedaba demasiado sucio. Si se retoma: post=0 o levels altos, grime/streaks bajos,
# y probar solo menos detalle + contorno, para imágenes que se vean demasiado "foto".
# Uso (dentro de un script de Blender): exec(open(r"F:\Tandil GTA\tools\blender\sa_style.py", encoding="utf-8").read())
#   rgba = sa_style(rgba, **SA)      # rgba: array float32 (alto, ancho, 4), fila 0 = arriba
# Pasos: menos detalle (achicar y volver a agrandar), colores en pocas tintas (posterizado parcial),
# más cálidos y saturados, bordes oscurecidos (contorno pintado) y mugre en manchas y chorreados.
import numpy as np

SA = dict(scale=3, levels=10, post=0.55, sat=1.2, warm=(1.04, 1.0, 0.9), contrast=1.08,
          edge=0.45, grime=0.30, streaks=0.22, seed=7)

def _box(x, r):
    """desenfoque de caja separable (r en px)"""
    if r <= 0: return x
    for ax in (0, 1):
        c = np.cumsum(np.pad(x, [(r + 1, r) if k == ax else (0, 0) for k in range(x.ndim)], mode='edge'), axis=ax)
        sl_hi = [slice(None)] * x.ndim; sl_lo = [slice(None)] * x.ndim
        sl_hi[ax] = slice(2 * r + 1, None); sl_lo[ax] = slice(0, -2 * r - 1)
        x = (c[tuple(sl_hi)] - c[tuple(sl_lo)]) / (2 * r + 1)
    return x

def _noise(h, w, cell, rng):
    gh, gw = h // cell + 2, w // cell + 2
    g = rng.random((gh, gw)).astype(np.float32)
    y, x = np.arange(h) / cell, np.arange(w) / cell
    y0, x0 = y.astype(int), x.astype(int)
    fy, fx = (y - y0)[:, None], (x - x0)[None, :]
    fy = fy * fy * (3 - 2 * fy); fx = fx * fx * (3 - 2 * fx)
    return (g[y0][:, x0] * (1 - fx) * (1 - fy) + g[y0][:, x0 + 1] * fx * (1 - fy)
            + g[y0 + 1][:, x0] * (1 - fx) * fy + g[y0 + 1][:, x0 + 1] * fx * fy)

# versión suave (la que se usa en el municipio): sin posterizado, casi sin saturar, poca mugre
SA_SUAVE = dict(scale=2, levels=10, post=0.0, sat=1.04, warm=(1.02, 1.0, 0.97), contrast=1.04,
                edge=0.3, grime=0.08, streaks=0.07, bottom=0.08, seed=7)

def sa_style(a, scale=3, levels=10, post=0.55, sat=1.2, warm=(1.04, 1.0, 0.9), contrast=1.08,
             edge=0.45, grime=0.30, streaks=0.22, bottom_dirt=None, seed=7, bottom=0.25, **_):
    rng = np.random.default_rng(seed)
    rgb = a[..., :3].astype(np.float32); h, w = rgb.shape[:2]
    # 1) menos detalle: promedio por bloques y vuelta a tamaño (suave)
    H, W = h // scale * scale, w // scale * scale
    small = rgb[:H, :W].reshape(H // scale, scale, W // scale, scale, 3).mean(axis=(1, 3))
    big = np.repeat(np.repeat(small, scale, axis=0), scale, axis=1)
    big = _box(big, max(1, scale // 2))
    out = rgb.copy(); out[:H, :W] = big
    # 2) tintas planas: posterizado parcial
    q = np.round(out * levels) / levels
    out = out * (1 - post) + q * post
    # 3) color: contraste, saturación, cálido
    lum = (0.3 * out[..., 0] + 0.59 * out[..., 1] + 0.11 * out[..., 2])[..., None]
    out = lum + (out - lum) * sat
    out = (out - 0.5) * contrast + 0.5
    out *= np.array(warm, np.float32)
    # 4) contorno pintado: oscurecer donde cambia mucho la luz
    L = _box(lum[..., 0], 1)
    gx = np.abs(np.diff(L, axis=1, append=L[:, -1:])); gy = np.abs(np.diff(L, axis=0, append=L[-1:, :]))
    e = np.clip((gx + gy) * 6.0, 0, 1)
    out *= (1 - edge * e)[..., None]
    # 5) mugre: manchas grandes, chorreados desde arriba y suciedad abajo
    blot = np.clip((_noise(h, w, 90, rng) * 0.6 + _noise(h, w, 30, rng) * 0.4 - 0.45) * 2.2, 0, 1)
    col = _noise(1, w, 9, rng)[0]
    yy = np.linspace(0, 1, h)[:, None]
    streak = np.clip(col[None, :] * 1.6 - 0.7, 0, 1) * np.clip(1 - yy * 2.2, 0, 1) * (0.6 + 0.4 * _noise(h, w, 12, rng))
    bottom_amt = bottom
    bottom_map = np.clip((yy - 0.82) * 5, 0, 1) * (0.5 + 0.5 * _noise(h, w, 20, rng))
    dirt = np.clip(grime * blot + streaks * streak + bottom_amt * bottom_map, 0, 0.6)
    out = out * (1 - dirt[..., None]) + np.array([0.23, 0.2, 0.15], np.float32) * dirt[..., None] * 0.5
    a = a.copy(); a[..., :3] = np.clip(out, 0, 1)
    return a
