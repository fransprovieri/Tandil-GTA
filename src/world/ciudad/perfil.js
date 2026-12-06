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
