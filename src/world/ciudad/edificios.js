// Edificios de la CIUDAD DISEÑADA, estilo GTA San Andreas: cajas con fachadas pintadas por código.
//  - (opcional, USAR_REALES) manzanas de las piezas con los edificios reales de la pieza (red.json deco.edificios).
//  - Todas: lotes alrededor de la manzana (frentes de 7-14 m con su fondo) y un edificio en cada esquina;
//    alto según la zona que pintaste (centro alto, barrio bajo, afueras casas con jardín adelante).
// Todas las fachadas salen de un único atlas (pisos, plantas bajas y techos) => una sola malla y un solo material.
import * as THREE from 'three';
import * as G from '../../lib/geo.js';

const MOD = 4;            // m de ancho de cada módulo de fachada (una ventana)
const PB = 3.6, PISO = 3; // alto de planta baja y de cada piso
const FILAS = 15, ALTO_FILA = 192, ANCHO = 256;   // atlas: 8 pisos, 6 plantas bajas, 1 techo
const ZONAS = {
  // centro (Street View, data/zonas/centro/sv): casas italianizantes de 1-2 pisos con torres sueltas de 8-15
  centro: { fondo: [14, 22], frente: [8, 13], pisos: (r) => (r > 0.9 ? 8 + Math.floor((r - 0.9) * 70) : 1 + Math.floor(Math.pow(r / 0.9, 1.5) * 3)), lleno: 1, retiro: 0, locales: 0.7 },
  barrio: { fondo: [12, 18], frente: [8, 12], pisos: (r) => 1 + Math.floor(Math.pow(r, 1.8) * 3), lleno: 0.92, retiro: 0, locales: 0.25 },
  afueras: { fondo: [9, 13], frente: [10, 15], pisos: (r) => (r < 0.2 ? 2 : 1), lleno: 0.6, retiro: 4, locales: 0.05 },
};
// true: en las manzanas de las piezas, las plantas reales de los edificios (son muchas y chicas: se ve desordenado)
const USAR_REALES = false;
const PARED = ['#e8dcc0', '#d9b98c', '#e3a98a', '#c9c3b6', '#f0ece2', '#b9705a', '#bfc9a8', '#9fb2bd'];

function atlas() {
  const cv = document.createElement('canvas'); cv.width = ANCHO; cv.height = ALTO_FILA * FILAS;
  const g = cv.getContext('2d'), rnd = G.rng(9);
  const vidrio = (x, y, w, h) => {
    const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, '#3e5462'); gr.addColorStop(0.5, '#7891a0'); gr.addColorStop(1, '#2c3a44');
    g.fillStyle = gr; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(x + w * 0.15, y, w * 0.18, h);
  };
  const ruido = (y0, a) => { for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${a * rnd()})`; g.fillRect(rnd() * ANCHO, y0 + rnd() * ALTO_FILA, 2, 2); } };
  // pisos (filas 0-7): pared, ventana (una ancha o dos angostas), alféizar, línea de piso
  for (let s = 0; s < 8; s++) {
    const y = s * ALTO_FILA; g.fillStyle = PARED[s]; g.fillRect(0, y, ANCHO, ALTO_FILA); ruido(y, 0.12);
    const marco = s % 3 === 0 ? '#5b4a3a' : '#f4f1ea';
    if (s % 2) { for (const x of [40, 140]) { g.fillStyle = marco; g.fillRect(x - 6, y + 34, 88, 110); vidrio(x, y + 40, 76, 98); } }
    else { g.fillStyle = marco; g.fillRect(52, y + 30, 152, 118); vidrio(60, y + 38, 136, 102); g.fillStyle = marco; g.fillRect(124, y + 38, 8, 102); }
    if (s === 2 || s === 5) { g.fillStyle = '#3d3a36'; for (let x = 44; x < 214; x += 10) g.fillRect(x, y + 118, 3, 34); g.fillRect(40, y + 116, 176, 5); }  // baranda
    g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, y + ALTO_FILA - 10, ANCHO, 10);        // línea de piso
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(44, y + 148, 168, 6);                // alféizar
  }
  // plantas bajas (filas 8-13): local con cartel, puerta + ventana, portón, ventana con reja, local con cortina, puerta
  const CART = ['#b33a2e', '#2f5f8f', '#3f7d3a', '#d1a12b', '#6b3f8a', '#1f7f86'];
  for (let s = 0; s < 6; s++) {
    const y = (8 + s) * ALTO_FILA; g.fillStyle = PARED[(s * 3) % 8]; g.fillRect(0, y, ANCHO, ALTO_FILA); ruido(y, 0.15);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, y + ALTO_FILA - 22, ANCHO, 22);                 // zócalo
    if (s === 0 || s === 4) { g.fillStyle = CART[s % CART.length]; g.fillRect(6, y + 8, ANCHO - 12, 34); g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(30, y + 20, 120 + rnd() * 60, 10);
      g.fillStyle = '#2b2b2b'; g.fillRect(10, y + 48, ANCHO - 20, ALTO_FILA - 70); vidrio(16, y + 54, ANCHO - 32, ALTO_FILA - 82);
      if (s === 4) { g.fillStyle = '#8d8f91'; g.fillRect(16, y + 54, ANCHO - 32, 60); for (let k = 58; k < 114; k += 6) { g.fillStyle = '#6f7173'; g.fillRect(16, y + k, ANCHO - 32, 2); } } }
    else if (s === 1 || s === 5) { g.fillStyle = '#5a3d28'; g.fillRect(24, y + 40, 62, ALTO_FILA - 62); g.fillStyle = '#c9a14a'; g.fillRect(74, y + 110, 6, 6); if (s === 1) { g.fillStyle = '#f4f1ea'; g.fillRect(118, y + 46, 110, 90); vidrio(124, y + 52, 98, 78); } }
    else if (s === 2) { g.fillStyle = '#9da3a6'; g.fillRect(30, y + 40, 196, ALTO_FILA - 62); for (let k = 46; k < ALTO_FILA - 22; k += 9) { g.fillStyle = '#7f8588'; g.fillRect(30, y + k, 196, 3); } }
    else { g.fillStyle = '#f4f1ea'; g.fillRect(50, y + 42, 156, 100); vidrio(56, y + 48, 144, 88); g.fillStyle = '#2a2a2a'; for (let x = 62; x < 200; x += 14) g.fillRect(x, y + 46, 3, 92); }
  }
  // techo (fila 14): membrana gris con manchas
  { const y = 14 * ALTO_FILA; g.fillStyle = '#8a8580'; g.fillRect(0, y, ANCHO, ALTO_FILA); ruido(y, 0.3); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
const filaV = (f) => [1 - (f + 1) / FILAS + 0.002, 1 - f / FILAS - 0.002];   // (v abajo, v arriba) de una fila del atlas

export function crearEdificios(data, suelo, lotes, phys, scene) {
  const { red } = data, PASO = red.paso, { altura } = suelo;
  // por sectores de SECTOR m: cada sector es una malla aparte, así sólo se dibuja lo que está a la vista
  const SECTOR = 300, sectores = new Map();
  let pos, nor, uv, ind;
  const sector = (x, z) => {
    const k = Math.floor(x / SECTOR) + ',' + Math.floor(z / SECTOR);
    if (!sectores.has(k)) sectores.set(k, { pos: [], nor: [], uv: [], ind: [] });
    ({ pos, nor, uv, ind } = sectores.get(k));
  };
  const quad = (p, n, u) => { const b = pos.length / 3; for (let i = 0; i < 4; i++) { pos.push(...p[i]); nor.push(...n); uv.push(...u[i]); } ind.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  const trimesh = [];   // paredes de los edificios reales (colisión exacta)
  let cuenta = 0;

  // un edificio: planta (CCW, en m x/z norte), pisos, estilos
  function edificio(planta, pisos, estilo, pb, conColision) {
    sector(planta[0][0], planta[0][1]);
    const hs = planta.map(([x, z]) => altura(x, z) + 0.16);
    const base = Math.min(...hs) - 0.3, yPB = Math.max(...hs) + PB, techo = yPB + (pisos - 1) * PISO;
    const niveles = [[base, yPB, pb]]; for (let k = 1; k < pisos; k++) niveles.push([yPB + (k - 1) * PISO, yPB + k * PISO, estilo]);
    const n = planta.length; let u0 = 0;
    for (let i = 0; i < n; i++) {
      const a = planta[i], b = planta[(i + 1) % n], L = G.dist(a, b); if (L < 0.05) continue;
      const d = G.norm(G.sub(b, a)), no = [d[1], 0, d[0]];   // normal hacia afuera (en three: x, y, -z)
      const u1 = u0 + Math.max(1, Math.round(L / MOD));
      for (const [y0, y1, f] of niveles) {
        const [v0, v1] = filaV(f);
        quad([[a[0], y0, -a[1]], [b[0], y0, -b[1]], [b[0], y1, -b[1]], [a[0], y1, -a[1]]], no, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
        if (conColision) trimesh.push([a[0], y0, -a[1]], [b[0], y0, -b[1]], [b[0], y1, -b[1]], [a[0], y0, -a[1]], [b[0], y1, -b[1]], [a[0], y1, -a[1]]);
      }
      u0 = 0;
    }
    // techo
    const tri = THREE.ShapeUtils.triangulateShape(planta.map((p) => new THREE.Vector2(p[0], p[1])), []);
    const [v0, v1] = filaV(14), b0 = pos.length / 3;
    for (const p of planta) { pos.push(p[0], techo, -p[1]); nor.push(0, 1, 0); uv.push(p[0] / 8 + p[1] / 13, (v0 + v1) / 2); }
    for (const t of tri) ind.push(b0 + t[0], b0 + t[1], b0 + t[2]);
    cuenta++;
    return techo;
  }

  // edificios reales de las piezas, indexados por celda de 50 m
  const reales = new Map();
  for (const e of red.deco.edificios) {
    let p = e.map(([x, z]) => [x * PASO, z * PASO]); if (p.length < 3) continue;
    if (G.signedArea(p) < 0) p = p.slice().reverse();
    if (G.signedArea(p) < 12) continue;
    const c = G.centroid(p), k = Math.floor(c[0] / 50) + ',' + Math.floor(c[1] / 50);
    if (!reales.has(k)) reales.set(k, []); reales.get(k).push({ p, c });
  }
  const realesEn = (lote) => {
    const xs = lote.map((p) => p[0]), zs = lote.map((p) => p[1]), out = [];
    for (let i = Math.floor(Math.min(...xs) / 50); i <= Math.floor(Math.max(...xs) / 50); i++)
      for (let j = Math.floor(Math.min(...zs) / 50); j <= Math.floor(Math.max(...zs) / 50); j++)
        for (const b of reales.get(i + ',' + j) || []) if (G.pointInPoly(b.c, lote)) out.push(b);
    return out;
  };

  // manzanas donde una zona pone edificios reales (public/data/ciudad/zonas, zona.js): ahí no se generan otros
  const P_ = data.red.paso, plantasZona = (data.zonas ?? []).flatMap((z) => z.edificios.map((e) => {
    const p = e.pts.map(([x, y]) => [x * P_, y * P_]); return p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]); }));
  for (const [nl, L] of lotes.entries()) {
    if (L.tipo !== 'manzana' || L.armado) continue;
    if (plantasZona.some((c) => G.pointInPoly(c, L.poly))) { L.debug = { conReales: true }; continue; }
    const antes = cuenta; L.debug = {};
    const Z = ZONAS[L.zona] || ZONAS.barrio, r = G.rng(1000 + nl);
    const pick = () => Math.floor(r() * 8), pbDe = () => 8 + (r() < Z.locales ? (r() < 0.5 ? 0 : 4) : [1, 3, 5, 2][Math.floor(r() * 4)]);
    const rs = USAR_REALES ? realesEn(L.poly) : [];
    if (rs.length >= 3) {   // manzana de una pieza: sus edificios reales
      for (const b of rs) {
        const A = G.signedArea(b.p), pisos = L.zona === 'centro' ? (A > 400 ? 3 + Math.floor(r() * 5) : 2 + Math.floor(r() * 3)) : 1 + Math.floor(r() * 2);
        edificio(b.p, pisos, pick(), pbDe(), true);
      }
      continue;
    }
    // lotes alrededor de la manzana
    const frente = G.offsetPolygon(L.poly, L.poly.map(() => 2.6 + Z.retiro));   // vereda (y jardín en las afueras)
    if (!(G.signedArea(frente) > 0.3 * L.area)) continue;
    L.debug.frente = frente;
    const grueso = 2 * G.signedArea(frente) / frente.reduce((s, p, i) => s + G.dist(p, frente[(i + 1) % frente.length]), 0);
    const n = frente.length;
    for (let i = 0; i < n; i++) {
      const a = frente[i], b = frente[(i + 1) % n], LL = G.dist(a, b), d = G.norm(G.sub(b, a)), inw = G.left(d);
      const fondo = Math.min(Z.fondo[0] + r() * (Z.fondo[1] - Z.fondo[0]), grueso * 0.95);
      if (fondo < 5) continue;
      // esquina (vértice a): cuadrado entre este lado y el anterior, si el ángulo es casi recto
      const prev = frente[(i - 1 + n) % n], d0 = G.norm(G.sub(a, prev)), giro = G.cross(d0, d);
      if (giro > 0.6 && G.dist(prev, a) > fondo * 1.5 && LL > fondo * 1.5) {
        const q = [a, G.add(a, G.mul(d, fondo)), G.add(G.add(a, G.mul(d, fondo)), G.mul(d0, -fondo)), G.add(a, G.mul(d0, -fondo))];
        if (G.signedArea(q) > 0 && q.every((p) => G.pointInPoly(p, L.poly)) && r() < Math.max(Z.lleno, 0.8)) {
          const pisos = Z.pisos(r()), box = edificio(q, pisos, pick(), pbDe(), false);
          const c = G.centroid(q), base = altura(c[0], c[1]);
          phys.addBox(c[0], (base + box) / 2, -c[1], fondo / 2, (box - base) / 2 + 0.5, fondo / 2, Math.atan2(d[1], d[0]));
        }
      }
      // lotes a lo largo del lado (sin pisar las esquinas)
      let s = fondo + 0.2;
      while (s < LL - fondo - 2) {
        const w = Math.min(Z.frente[0] + r() * (Z.frente[1] - Z.frente[0]), LL - fondo - s);
        if (w < 4) break;
        if (r() < Z.lleno) {
          const f = Math.min(fondo, fondo * (0.75 + r() * 0.25));
          const p0 = G.add(a, G.mul(d, s)), p1 = G.add(a, G.mul(d, s + w));
          const q = [p0, p1, G.add(p1, G.mul(inw, f)), G.add(p0, G.mul(inw, f))];
          if (q.every((p) => G.pointInPoly(p, L.poly))) {
            const pisos = Z.pisos(r()), top = edificio(q, pisos, pick(), pbDe(), false);
            const c = G.centroid(q), base = altura(c[0], c[1]);
            phys.addBox(c[0], (base + top) / 2, -c[1], w / 2, (top - base) / 2 + 0.5, f / 2, Math.atan2(d[1], d[0]));
          }
        }
        s += w + (L.zona === 'afueras' ? 3 + r() * 5 : 0);
      }
    }
    L.nEd = cuenta - antes;
  }
  const mat = new THREE.MeshStandardMaterial({ map: atlas(), roughness: 0.9, metalness: 0 });
  const mesh = new THREE.Group(); mesh.name = 'edificios';
  for (const [k, b] of sectores) {
    if (!b.ind.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); geo.setIndex(b.ind); geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; m.name = 'edificios ' + k; mesh.add(m);
  }
  scene.add(mesh);
  if (trimesh.length) {
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(trimesh.flat(), 3)); phys.addTrimesh(tg);
  }
  return { mesh, cuenta };
}
