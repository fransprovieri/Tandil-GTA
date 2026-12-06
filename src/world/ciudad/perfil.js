// Perfil de rendimiento del mapa (ciudad.html): 'pc' o 'movil'. En el celular (pantalla táctil o chica) se dibuja
// menos lejos y con menos detalle para que ande fluido. Se puede forzar con ciudad.html?movil=1 (o ?movil=0).
const q = new URLSearchParams(location.search).get('movil');
const tactil = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && matchMedia('(hover: none)').matches);
export const MOVIL = q != null ? q === '1' : tactil || Math.min(screen.width, screen.height) < 700;

// distancias en metros (desde la cámara)
export const PERFIL = MOVIL ? {
  nombre: 'movil',
  pixelRatio: 1,                  // resolución (1 = la del celular sin multiplicar)
  sombras: false,                 // sin sombras del sol (son caras en el celular)
  bloom: false,
  niebla: { near: 220, far: 1900 },
  lejosCamara: 3500,              // nada más lejos que esto
  arboles: { cerca: 110, medio: 450, lejos: 1500 },   // árbol de la plaza / copa simple / mancha / nada
  suelo: { fino: 220, sierrasFinas: 900 },             // terreno y sierras en detalle hasta esto
  bordes: 160,                    // cordones y líneas rojas de los barrios
  autos: 90,                      // autos estacionados del centro
  fachadas: { detailRadius: 110, loadRadius: 140 },    // modelos de las fachadas (más lejos: cajas)
} : {
  nombre: 'pc',
  pixelRatio: 1.5,
  sombras: true,
  bloom: true,
  niebla: { near: 450, far: 5200 },
  lejosCamara: 12000,
  arboles: { cerca: 520, medio: 1100, lejos: 2800 },
  suelo: { fino: 500, sierrasFinas: 2500 },
  bordes: 420,
  autos: 200,
  fachadas: null,                 // (las de config.js)
};

// Texturas: en el celular ninguna pasa de TEX_MAX px de lado. El iPhone (Safari) cierra la página si junta
// más de ~1 GB entre imágenes y lienzos; en la PC las texturas de la ciudad suman ~1,4 GB.
export const TEX_MAX = MOVIL ? 512 : 0;

// La placa de video recibe las texturas ya achicadas (three las achica al subirlas si pasan este tope)
export function limitarTexturas(renderer) {
  if (TEX_MAX) renderer.capabilities.maxTextureSize = Math.min(renderer.capabilities.maxTextureSize, TEX_MAX);
}

// Además se suelta la imagen grande que queda en memoria: cada textura pasa a apuntar a una copia chica
// (la ya subida no se vuelve a subir). Los lienzos que se repintan (version > 1) no se tocan.
const chicas = new WeakMap();
export function compactarTexturas(scene, renderer) {
  if (!TEX_MAX) return 0;
  let n = 0;
  const vistas = new Set();
  const revisar = (t) => {
    if (!t?.isTexture || vistas.has(t)) return; vistas.add(t);
    const im = t.source?.data;
    if (!im || im.data || t.isVideoTexture || t.isCubeTexture || t.isRenderTargetTexture) return;
    const esLienzo = typeof HTMLCanvasElement !== 'undefined' && im instanceof HTMLCanvasElement;
    const esImagen = (typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement) || (typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap);
    if (!esLienzo && !esImagen) return;
    const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
    if (!w || !h || Math.max(w, h) <= TEX_MAX) return;
    if (esLienzo && t.version > 1) return;
    if (esLienzo && renderer.properties.get(t).__version !== t.version) return;   // lienzo todavía no subido (o pendiente)
    let c = chicas.get(im);
    if (!c) {
      const k = TEX_MAX / Math.max(w, h);
      c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      chicas.set(im, c);   // (la grande se libera sola cuando nada más la usa)
    }
    t.source.data = c; n++;
  };
  scene.traverse((o) => {
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) for (const k in m) revisar(m[k]);
  });
  return n;
}
