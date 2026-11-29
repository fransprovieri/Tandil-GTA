# Hoja "necesito imágenes de estos": por cada edificio único, sus capturas (fachada enderezada + postal)
# y qué imágenes pedirle a ChatGPT/Gemini. Uso: python -I tools/sv-pedido-imagenes.py
from PIL import Image, ImageDraw, ImageFont
D = r"F:\Tandil GTA\streetview\captura"; OUT = r"F:\Tandil GTA\streetview\vuelta\pedido_imagenes.jpg"
F = ImageFont.truetype(r"C:\Windows\Fonts\arialbd.ttf", 30); f2 = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 22)
PEDIDOS = [
    ("1. Gran edificio neoclásico de columnas (Pinto)", ["P15", "P16", "P17"], "P16",
     "Frente largo (~45 m), columnas y pilastras, banderas, esquina redondeada a la derecha.",
     "Pedir: FRENTE ortogonal completo de esquina a esquina + COSTADO de la esquina redondeada."),
    ("2. Palacete francés blanco con zócalo verde (Pinto)", ["P13", "P14"], "P14",
     "Dos plantas muy ornamentadas, balcones, mansarda; al lado un volumen moderno con logo.",
     "Pedir: FRENTE ortogonal (sólo el palacete) + COSTADO."),
    ("3. Edificio monumental de la esquina Pinto y Rodríguez", ["P18", "R01"], "R01",
     "Esquina con pórtico, columnas y remate con cúpula/frontón.",
     "Pedir: FRENTE sobre Pinto + FRENTE sobre Rodríguez (las dos caras de la esquina)."),
    ("4. Hotel antiguo de 4 plantas con esquina curva (Chacabuco y Pinto)", ["C12", "C13"], "C12",
     "Hoy está tapado con malla de obra: conviene buscar fotos viejas o imaginarlo restaurado.",
     "Pedir: FRENTE sobre Chacabuco + FRENTE sobre Pinto, sin la malla."),
]
H = 330
rows = []
for title, codes, post, desc, ask in PEDIDOS:
    ims = []
    for c in codes:
        im = Image.open(f"{D}\\{c}\\vista1.jpg").convert("RGB"); ims.append(im.resize((int(im.width * H / im.height), H)))
    p = Image.open(f"{D}\\{post}\\postal.jpg").convert("RGB").resize((H, H)); ims.append(p)
    W = sum(i.width + 8 for i in ims)
    r = Image.new("RGB", (max(W, 1500), H + 130), (26, 26, 28)); d = ImageDraw.Draw(r)
    d.text((10, 8), title, font=F, fill=(255, 220, 70)); d.text((10, 48), desc, font=f2, fill=(220, 220, 220))
    d.text((10, 80), ask, font=f2, fill=(120, 230, 140))
    x = 0
    for i in ims: r.paste(i, (x, 122)); x += i.width + 8
    rows.append(r)
W = max(r.width for r in rows)
foot = Image.new("RGB", (W, 150), (26, 26, 28)); d = ImageDraw.Draw(foot)
for k, t in enumerate(["Cómo pedirlas (como el Dior y el banco): vista ORTOGONAL de frente, sin perspectiva, fondo liso gris,",
                       "estilo GTA San Andreas: colores neutros, formas grandes y simples, vidrios oscuros, materiales bien distintos.",
                       "Una imagen por cara. Si un costado es medianera (pared lisa), no hace falta pedirlo."]):
    d.text((10, 14 + k * 40), t, font=f2, fill=(235, 235, 235))
out = Image.new("RGB", (W, sum(r.height for r in rows) + foot.height), (26, 26, 28)); y = 0
for r in rows + [foot]: out.paste(r, (0, y)); y += r.height
out.save(OUT, quality=88); print(out.size)
