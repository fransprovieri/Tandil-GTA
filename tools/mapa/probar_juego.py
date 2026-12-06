# Prueba del juego sin abrir ventanas: abre ciudad.html?prueba=PUERTO en Chrome sin ventana (o Edge), que recorre las
# cámaras fijas (public/data/ciudad/camaras.json, ver src/world/ciudad/prueba.js) y manda fps, errores y fotos.
# Usa el servidor de desarrollo si ya está andando en el puerto 5173; si no, lo levanta y lo apaga al final.
# Sale data/chequeo/juego/ (fotos cam_*.jpg y resultado.json), la corrida anterior en data/chequeo/juego_antes/,
# data/chequeo/juego.txt (informe) y data/chequeo/camaras.jpg (cada cámara: antes | ahora).
# Límites en data/mapa/chequeo.json "juego". Código de salida 1 si algo falla.
# Uso: python -I "F:\Tandil GTA\tools\mapa\probar_juego.py"
import json, os, shutil, socket, subprocess, sys, tempfile, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

ROOT = r"F:\Tandil GTA"; CH = os.path.join(ROOT, "data", "chequeo")
DEST = os.path.join(CH, "juego"); ANTES = os.path.join(CH, "juego_antes")
# --sv=<zona>: en vez de las cámaras fijas, fotos del juego desde cada panorámica de Street View de la zona (mismo
# lugar, rumbo y fov) -> data/zonas/<zona>/juego/ y hojas real|juego en data/zonas/<zona>/hojas/
SV = next((a.split("=", 1)[1] for a in sys.argv[1:] if a.startswith("--sv=")), None)
CAMS_URL = None
if SV:
    ZD = os.path.join(ROOT, "data", "zonas", SV)
    pts = json.load(open(os.path.join(ZD, "sv", "puntos.json"), encoding="utf-8")); fs = set(os.listdir(os.path.join(ZD, "sv")))
    con = [p for p in pts if all(f"{p['pano']}_{h}.jpg" in fs for h in p["rumbos"])]
    cams = [dict(nombre=f"{p['pano']}_{h}", tipo="foto", m=True, p=[p["x"], p["z"]], rumbo=h, fov=90) for p in con for h in p["rumbos"]]
    json.dump(dict(camaras=cams), open(os.path.join(ROOT, "public", "data", "ciudad", "_camaras_sv.json"), "w", encoding="utf-8"))
    CAMS_URL = "data/ciudad/_camaras_sv.json"
    DEST = os.path.join(ZD, "juego"); ANTES = os.path.join(ZD, "juego_antes")
PUERTO, VITE = 8766, 5173
lim = json.load(open(os.path.join(ROOT, "data", "mapa", "chequeo.json"), encoding="utf-8")).get("juego", {})
if os.path.isdir(DEST):
    shutil.rmtree(ANTES, ignore_errors=True); shutil.move(DEST, ANTES)
os.makedirs(DEST, exist_ok=True)

class H(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS"); self.send_header("Access-Control-Allow-Headers", "*")
    def do_OPTIONS(self): self.send_response(204); self._cors(); self.end_headers()
    def do_POST(self):
        nombre = os.path.basename(parse_qs(urlparse(self.path).query).get("nombre", ["x"])[0])
        data = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        if nombre.endswith((".jpg", ".json")): open(os.path.join(DEST, nombre), "wb").write(data)
        self.send_response(200); self._cors(); self.end_headers(); self.wfile.write(b"ok")
    def log_message(self, *a): pass
srv = ThreadingHTTPServer(("127.0.0.1", PUERTO), H); threading.Thread(target=srv.serve_forever, daemon=True).start()

def anda(p):
    try: urllib.request.urlopen(f"http://localhost:{p}/ciudad.html", timeout=3); return True
    except Exception: return False
vite = None
if not anda(VITE):
    print("levantando el servidor de desarrollo…")
    vite = subprocess.Popen(["npx.cmd", "vite", "--port", str(VITE), "--strictPort"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(60):
        if anda(VITE): break
        time.sleep(1)
nav = next((p for p in [r"C:\Program Files\Google\Chrome\Application\chrome.exe", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"] if os.path.exists(p)), None)
if not nav: sys.exit("no encontré Chrome ni Edge")
perfil = tempfile.mkdtemp(prefix="prueba_tandil_")
t0 = time.time()
navp = subprocess.Popen([nav, "--headless=new", f"--user-data-dir={perfil}", "--window-size=1280,720", "--ignore-gpu-blocklist", "--enable-gpu",
                         "--use-angle=d3d11", "--disable-gpu-vsync", "--disable-frame-rate-limit", "--no-first-run", "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
                         f"http://localhost:{VITE}/ciudad.html?prueba={PUERTO}&movil={'1' if '--movil' in sys.argv else '0'}" + (f"&camaras={CAMS_URL}" if CAMS_URL else "")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
res_f = os.path.join(DEST, "resultado.json"); res = None
while time.time() - t0 < lim.get("tiempo_max_s", 300):
    if os.path.exists(res_f):
        time.sleep(0.5); res = json.load(open(res_f, encoding="utf-8")); break
    time.sleep(1)
navp.kill(); srv.shutdown()
if vite: subprocess.run(["taskkill", "/PID", str(vite.pid), "/T", "/F"], capture_output=True)
shutil.rmtree(perfil, ignore_errors=True)

if SV and res:   # hojas real (arriba) | juego (abajo), 6 panorámicas por hoja
    from PIL import Image, ImageDraw
    HD = os.path.join(ZD, "hojas"); os.makedirs(HD, exist_ok=True); S_ = 220
    for h0 in range(0, len(con), 6):
        grupo = con[h0:h0 + 6]; im = Image.new("RGB", (4 * S_ + 10, len(grupo) * (2 * S_ + 24)), (20, 20, 20)); d = ImageDraw.Draw(im)
        for r_, p in enumerate(grupo):
            y0 = r_ * (2 * S_ + 24); d.text((4, y0 + 4), f"{p['pano'][:10]}  {p['calle']}  x={p['x']:.0f} z={p['z']:.0f}", fill=(255, 255, 0))
            for c_, hh in enumerate(p["rumbos"]):
                for fila, f in enumerate((os.path.join(ZD, "sv", f"{p['pano']}_{hh}.jpg"), os.path.join(DEST, f"{p['pano']}_{hh}.jpg"))):
                    if os.path.exists(f): im.paste(Image.open(f).convert("RGB").resize((S_, S_)), (c_ * S_ + 5, y0 + 20 + fila * S_))
        im.save(os.path.join(HD, f"hoja_{h0 // 6:02d}.jpg"), quality=82)
    print(f"{(len(con) + 5) // 6} hojas real|juego en {HD}"); sys.exit(0)
lineas, falla = [], False
if not res:
    lineas.append(f"[FALLA] el juego no terminó la prueba en {lim.get('tiempo_max_s', 300)} s (¿no carga? mirá la consola en ciudad.html?prueba={PUERTO})"); falla = True
else:
    if res.get("no_cargo"): lineas.append("[FALLA] el juego no cargó (2 minutos sin terminar); errores abajo"); falla = True
    ok = res["tiempo_carga_s"] <= lim.get("max_carga_s", 60)
    lineas.append(f"[{'OK' if ok else 'FALLA'}] carga: {res['tiempo_carga_s']} s (máx {lim.get('max_carga_s', 60)}) · GPU: {res.get('gpu')}"); falla |= not ok
    err = res.get("errores", [])
    ok = len(err) <= lim.get("max_errores", 0)
    lineas.append(f"[{'OK' if ok else 'FALLA'}] errores en la página: {len(err)}" + ("".join(f"\n    - {e[:200]}" for e in err[:10]) if err else "")); falla |= not ok
    antes = {}
    if os.path.exists(os.path.join(ANTES, "resultado.json")):
        antes = {cc["nombre"]: cc for cc in json.load(open(os.path.join(ANTES, "resultado.json"), encoding="utf-8")).get("camaras", [])}
    for cc in res["camaras"]:
        ok = cc["fps"] >= lim.get("min_fps", 20)
        a = antes.get(cc["nombre"]); dif = f" (antes {a['fps']})" if a else ""
        lineas.append(f"[{'OK' if ok else 'ADVERTENCIA'}] {cc['nombre']}: {cc['fps']} fps{dif}, peor cuadro {cc['peor_cuadro_ms']} ms, {cc['triangulos']:,} triángulos, {cc['draws']} draws")
    # hoja: antes | ahora por cámara
    try:
        from PIL import Image, ImageDraw
        cams = res["camaras"]; W, Hh = 480, 270
        im = Image.new("RGB", (2 * W + 30, len(cams) * (Hh + 22) + 10), (18, 18, 18)); d = ImageDraw.Draw(im)
        for i, cc in enumerate(cams):
            y = 5 + i * (Hh + 22); d.text((8, y), f"{cc['nombre']}   {cc['fps']} fps", fill=(255, 230, 0))
            for j, carp in enumerate((ANTES, DEST)):
                f = os.path.join(carp, f"cam_{cc['nombre']}.jpg")
                if os.path.exists(f): im.paste(Image.open(f).convert("RGB").resize((W, Hh)), (10 + j * (W + 10), y + 16))
        d.text((10, im.size[1] - 4), "", fill=(255, 255, 255))
        im.save(os.path.join(CH, "camaras.jpg"), quality=85)
        lineas.append("hoja de cámaras (antes | ahora): data/chequeo/camaras.jpg")
    except Exception as e: lineas.append(f"(no pude armar la hoja: {e})")
txt = f"Prueba del juego {time.strftime('%Y-%m-%d %H:%M')} ({time.time() - t0:.0f} s)\n" + "\n".join(lineas)
open(os.path.join(CH, "juego.txt"), "w", encoding="utf-8").write(txt + "\n"); print(txt)
sys.exit(1 if falla else 0)
