// Edificio "moldeable" hecho por código: llena cualquier ancho y alto entre las casas de Meshy.
// Planta baja (puerta + vidriera o ventanas con reja), pisos con ventanas repartidas según el
// ancho, líneas de piso, pilastras, cornisa y parapeto. Dos estilos que acompañan a los modelos:
//  - 'antigua': revoque claro, ventanas altas con postigos, balconcitos franceses, puerta de madera
//  - 'moderna': ventanas con persiana de enrollar, balcón corrido, puerta de aluminio y vidrio
// Todas las ventanas/puertas salen de un atlas pintado por código; la mugre (grime.js) se suma sola.
// Uso: buildFillers([{ a, c, out, H, depth, style, wall, seed }]) -> { meshes, boxes }
import * as THREE from 'three';
import * as G from '../lib/geo.js';
import { paintFacade } from './facadePainter.js';

// ---------- texturas ----------
const TW = 128, TH = 256, COLS = 12; // atlas: 12 casilleros de 128x256
const TILE = { winOld: 0, winNew: 1, doorOld: 2, doorNew: 3, shop: 4, rail: 5, winBars: 6, garage: 7, sign: 8, awning: 9, shutter: 10, balust: 11 };
// casilleros que se pintan en la textura de la fachada (estilo SA) en vez de ir como plano aparte
const PAINTED = { 0: 'winOld', 1: 'winNew', 2: 'doorOld', 3: 'doorNew', 4: 'shop', 6: 'winBars', 7: 'garage', 8: 'sign', 10: 'shutter' };
let atlasTex = null, wallTex = null;
function atlas() {
  if (atlasTex) return atlasTex;
  const cv = document.createElement('canvas'); cv.width = TW * COLS; cv.height = TH;
  const g = cv.getContext('2d'), rand = G.rng(77);
  const at = (k, fn) => { g.save(); g.translate(k * TW, 0); fn(); g.restore(); };
  const glass = (x, y, w, h) => {
    const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, '#4f6470'); gr.addColorStop(0.45, '#7d93a0'); gr.addColorStop(1, '#33444e');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.moveTo(x + w * 0.2, y); g.lineTo(x + w * 0.45, y); g.lineTo(x + w * 0.1, y + h * 0.6); g.lineTo(x, y + h * 0.6); g.fill();
  };
  // ventana antigua: marco claro, dos hojas vidriadas, banderola arriba, postigos verdes a los costados
  at(TILE.winOld, () => {
    g.fillStyle = '#e8e2d4'; g.fillRect(0, 0, TW, TH);
    g.fillStyle = '#3f5a44'; g.fillRect(4, 6, 22, TH - 12); g.fillRect(TW - 26, 6, 22, TH - 12);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; for (let y = 10; y < TH - 8; y += 6) { g.beginPath(); g.moveTo(5, y); g.lineTo(25, y); g.moveTo(TW - 25, y); g.lineTo(TW - 5, y); g.stroke(); }
    glass(32, 14, TW - 64, 46); glass(32, 66, TW - 64, TH - 80);
    g.fillStyle = '#e8e2d4'; g.fillRect(TW / 2 - 3, 66, 6, TH - 80); for (const y of [110, 155, 200]) g.fillRect(32, y, TW - 64, 4);
  });
  // ventana moderna: aluminio, persiana de enrollar a medio bajar
  at(TILE.winNew, () => {
    g.fillStyle = '#b8bcbf'; g.fillRect(0, 0, TW, TH);
    glass(8, 8, TW - 16, TH - 16); g.fillStyle = '#9aa0a4'; g.fillRect(TW / 2 - 3, 8, 6, TH - 16);
    g.fillStyle = '#d8cfbd'; g.fillRect(8, 8, TW - 16, 100);
    g.strokeStyle = 'rgba(0,0,0,0.25)'; for (let y = 12; y < 108; y += 5) { g.beginPath(); g.moveTo(8, y); g.lineTo(TW - 8, y); g.stroke(); }
  });
  // puerta antigua: madera oscura de dos hojas con tableros y banderola con herrería
  at(TILE.doorOld, () => {
    g.fillStyle = '#d9d2c2'; g.fillRect(0, 0, TW, TH);
    glass(10, 8, TW - 20, 44); g.strokeStyle = '#1d1d1d'; g.lineWidth = 2; for (let x = 20; x < TW - 10; x += 14) { g.beginPath(); g.arc(x, 52, 7, Math.PI, 0); g.stroke(); }
    g.fillStyle = '#4a2f1d'; g.fillRect(10, 58, TW - 20, TH - 62);
    g.fillStyle = '#5e3c26'; for (const x of [16, TW / 2 + 4]) for (const [y, h] of [[66, 90], [164, 80]]) g.fillRect(x, y, TW / 2 - 20, h);
    g.fillStyle = '#2a1a10'; g.fillRect(TW / 2 - 1, 58, 2, TH - 62); g.fillStyle = '#c9a24a'; g.fillRect(TW / 2 - 8, 150, 4, 10);
  });
  // puerta moderna: aluminio y vidrio
  at(TILE.doorNew, () => {
    g.fillStyle = '#8e9396'; g.fillRect(0, 0, TW, TH); glass(10, 10, TW - 20, TH - 20);
    g.fillStyle = '#8e9396'; g.fillRect(10, TH / 2 - 4, TW - 20, 8); g.fillStyle = '#d0d4d6'; g.fillRect(TW - 30, 110, 6, 40);
  });
  // vidriera de local: cartel arriba, vidrio grande con reflejos y algo de mercadería
  at(TILE.shop, () => {
    g.fillStyle = '#2b2e31'; g.fillRect(0, 0, TW, TH);
    g.fillStyle = ['#7a2c27', '#2f4d6b', '#3d5e3a'][Math.floor(rand() * 3)]; g.fillRect(4, 4, TW - 8, 40);
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(18, 18, TW - 36, 10);
    glass(6, 52, TW - 12, TH - 60);
    for (let i = 0; i < 10; i++) { g.fillStyle = `hsla(${rand() * 360},40%,${40 + rand() * 25}%,0.55)`; g.fillRect(12 + rand() * (TW - 30), 150 + rand() * 70, 8 + rand() * 12, 10 + rand() * 20); }
  });
  // baranda: barrotes negros (transparente entre barrotes)
  at(TILE.rail, () => {
    g.clearRect(0, 0, TW, TH); g.fillStyle = '#1e1f20';
    g.fillRect(0, 0, TW, 14); g.fillRect(0, TH - 10, TW, 10);
    for (let x = 4; x < TW; x += 12) g.fillRect(x, 0, 4, TH);
  });
  // ventana de planta baja con reja
  at(TILE.winBars, () => {
    g.fillStyle = '#e8e2d4'; g.fillRect(0, 0, TW, TH); glass(14, 14, TW - 28, TH - 28);
    g.fillStyle = '#1e1f20'; for (let x = 20; x < TW - 14; x += 14) g.fillRect(x, 10, 4, TH - 20); for (const y of [40, TH - 40]) g.fillRect(10, y, TW - 20, 5);
  });
  // portón de garaje de chapa
  at(TILE.garage, () => {
    g.fillStyle = '#9b9488'; g.fillRect(0, 0, TW, TH);
    g.strokeStyle = 'rgba(0,0,0,0.3)'; for (let y = 6; y < TH; y += 9) { g.beginPath(); g.moveTo(4, y); g.lineTo(TW - 4, y); g.stroke(); }
  });
  // cartel de local: fondo blanco (el color lo pone cada local) con "letras" oscuras y borde
  at(TILE.sign, () => {
    g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, TW, TH);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 0, TW, 10); g.fillRect(0, TH - 10, TW, 10);
    g.fillStyle = '#1a1a1a';
    let x = 10; while (x < TW - 14) { const lw = 6 + rand() * 9; g.fillRect(x, 70, lw, 90 + rand() * 20); x += lw + 4 + (rand() < 0.15 ? 10 : 0); }
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(12, 190, TW - 24, 14);
  });
  // toldo a rayas (blanco/gris: se tiñe por local)
  at(TILE.awning, () => {
    for (let x = 0; x < TW; x += 16) { g.fillStyle = (x / 16) % 2 ? '#f2f2f2' : '#9a9a9a'; g.fillRect(x, 0, 16, TH); }
    g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(0, TH - 30, TW, 30);
  });
  // cortina metálica de enrollar
  at(TILE.shutter, () => {
    g.fillStyle = '#a7aaac'; g.fillRect(0, 0, TW, TH);
    for (let y = 0; y < TH; y += 7) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, y, TW, 2); g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, y + 2, TW, 1); }
    g.fillStyle = 'rgba(60,60,60,0.5)'; g.fillRect(0, TH - 14, TW, 14);
    g.fillStyle = 'rgba(40,40,60,0.35)'; g.font = 'bold 40px Arial'; g.fillText('~', 40, 120); // algún graffiti suave
  });
  // balaustrada (transparente entre balaustres)
  at(TILE.balust, () => {
    g.clearRect(0, 0, TW, TH); g.fillStyle = '#efe9dc';
    g.fillRect(0, 0, TW, 36); g.fillRect(0, TH - 30, TW, 30);
    for (let x = 6; x < TW; x += 21) { g.beginPath(); g.ellipse(x + 7, TH / 2, 7, 70, 0, 0, Math.PI * 2); g.fill(); g.fillRect(x + 3, 36, 8, TH - 66); }
  });
  atlasTex = new THREE.CanvasTexture(cv); atlasTex.colorSpace = THREE.SRGBColorSpace; atlasTex.anisotropy = 4;
  return atlasTex;
}
// revoque: casi blanco con manchitas (el color lo da cada vértice)
function plaster() {
  if (wallTex) return wallTex;
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), rand = G.rng(41);
  // revoque gastado estilo SA para molduras y losas (manchado, no liso)
  g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 160; i++) { const v = 150 + rand() * 90, r = 2 + rand() * 14; g.fillStyle = `rgba(${v},${v - 4},${v - 10},0.35)`; g.beginPath(); g.ellipse(rand() * S, rand() * S, r, r * 0.7, 0, 0, Math.PI * 2); g.fill(); }
  for (let i = 0; i < 600; i++) { const v = 160 + rand() * 80; g.fillStyle = `rgba(${v},${v},${v},0.5)`; g.fillRect(rand() * S, rand() * S, 1 + rand() * 2, 1 + rand() * 2); }
  wallTex = new THREE.CanvasTexture(cv); wallTex.colorSpace = THREE.SRGBColorSpace; wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
  return wallTex;
}

// ---------- geometría ----------
function acc() {
  const pos = [], nor = [], uv = [], col = [];
  return {
    pos, // quad: 4 esquinas (orden antihorario visto desde afuera), normal, uvs, color
    quad(P, n, U, c) {
      for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...P[i]); nor.push(...n); uv.push(...U[i]); col.push(c.r, c.g, c.b); }
    },
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      return g;
    },
  };
}

export function buildFillers(list) {
  const walls = acc(), parts = acc();
  const boxes = [], fronts = [];
  for (const f of list) {
    const r = G.rng(f.seed || 1);
    const d = G.norm(G.sub(f.c, f.a)), out = f.out, w = G.dist(f.a, f.c), depth = f.style === 'muro' ? 0.25 : f.depth ?? 2.6; // el cerco es una pared fina
    const style = f.style || 'antigua', casa = style === 'casa', local = style === 'local', muro = style === 'muro';
    const old = style === 'antigua' || casa; // carpintería antigua (madera, postigos)
    // mundo: u a lo largo, v arriba, n hacia la vereda (0 = línea de edificación)
    const P = (u, v, n) => [f.a[0] + d[0] * u + out[0] * n, v, -(f.a[1] + d[1] * u + out[1] * n)];
    const N = [out[0], 0, -out[1]], Up = [0, 1, 0];
    const wallC = new THREE.Color(f.wall ?? 0xe8dfcf), dark = wallC.clone().multiplyScalar(0.82), light = wallC.clone().lerp(new THREE.Color(1, 1, 1), 0.35);
    const white = new THREE.Color(1, 1, 1);
    // medidas: planta baja y pisos; los pisos que entran en el alto pedido
    //  casa  = una sola planta alta (4-5,4 m) + parapeto · local = planta comercial de 4 m
    //  (+ pisos arriba si el alto da) · antigua/moderna = edificio de varios pisos
    let gH, fH, par, nUp;
    if (muro) { gH = Math.min(3, Math.max(2.2, f.H)); par = 0; fH = 3; nUp = 0; } // baldío: cerco/pared con afiches y portón
    else if (casa) { par = r() < 0.4 ? 1.2 : 0.9; gH = Math.min(5.4, Math.max(3.9, f.H - par)); fH = 3; nUp = 0; }
    else if (local) { gH = 4.0; fH = 3.0; nUp = f.H > 6.8 ? Math.max(1, Math.round((f.H - gH - 0.5) / fH)) : 0; par = nUp ? 0.5 : 1.3; }
    else {
      gH = old ? 4.0 : 3.2; fH = old ? 3.6 : 3.0; par = old ? 1.0 : 0.45;
      nUp = f.H > gH + par + 1.5 ? Math.max(1, Math.round((f.H - gH - par) / fH)) : 0;
    }
    const H = gH + nUp * fH + par;
    // la fachada se PINTA entera (facadePainter): acá se juntan las aberturas y las sombras
    const ops = [], shadows = [];
    const wq = (u0, v0, u1, v1, n, c) => walls.quad([P(u0, v0, n), P(u1, v0, n), P(u1, v1, n), P(u0, v1, n)], N, [[u0 / 2, v0 / 2], [u1 / 2, v0 / 2], [u1 / 2, v1 / 2], [u0 / 2, v1 / 2]], c);
    // caja con frente, laterales y tapa (molduras, pilastras, losas) — todas con revoque;
    // si sobresale, deja su sombra horneada en la pared de abajo
    const box = (u0, u1, v0, v1, n0, n1, c) => {
      if (n1 - n0 >= 0.08 && u1 - u0 > 0.8 && v0 > 0.3) shadows.push({ v: v0, len: 0.25 + (n1 - n0) * 0.7, a: Math.min(0.55, 0.25 + (n1 - n0) * 0.4) });
      wq(u0, v0, u1, v1, n1, c);
      walls.quad([P(u0, v1, n1), P(u1, v1, n1), P(u1, v1, n0), P(u0, v1, n0)], Up, [[0, 0], [1, 0], [1, 1], [0, 1]], light.clone().lerp(c, 0.5));
      walls.quad([P(u0, v0, n1), P(u1, v0, n1), P(u1, v0, n0), P(u0, v0, n0)].reverse(), [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], c.clone().multiplyScalar(0.7));
      const L = [-d[0], 0, d[1]], R = [d[0], 0, -d[1]];
      walls.quad([P(u0, v0, n0), P(u0, v0, n1), P(u0, v1, n1), P(u0, v1, n0)], L, [[0, 0], [1, 0], [1, 1], [0, 1]], c.clone().multiplyScalar(0.85));
      walls.quad([P(u1, v0, n1), P(u1, v0, n0), P(u1, v1, n0), P(u1, v1, n1)], R, [[0, 0], [1, 0], [1, 1], [0, 1]], c.clone().multiplyScalar(0.85));
    };
    // abertura (ventana/puerta) del atlas, apenas delante de la pared, con alféizar y dintel
    const tile = (k, u0, v0, u1, v1, n = 0.02, mirror = false, c = white) => {
      // ventanas, puertas, vidrieras, carteles y cortinas van pintados en la fachada
      if (PAINTED[k]) { ops.push({ type: PAINTED[k], u0, v0, u1, v1, color: c === white ? undefined : c.getHex() }); return; }
      const a = k / COLS + 0.002, b = (k + 1) / COLS - 0.002, [ua, ub] = mirror ? [b, a] : [a, b];
      parts.quad([P(u0, v0, n), P(u1, v0, n), P(u1, v1, n), P(u0, v1, n)], N, [[ua, 0], [ub, 0], [ub, 1], [ua, 1]], c);
    };
    const opening = (k, uc, ww, v0, h, sill = true) => {
      tile(k, uc - ww / 2, v0, uc + ww / 2, v0 + h);
      if (sill) box(uc - ww / 2 - 0.08, uc + ww / 2 + 0.08, v0 - 0.08, v0, 0, 0.1, light);
      box(uc - ww / 2 - 0.1, uc + ww / 2 + 0.1, v0 + h, v0 + h + 0.18, 0, 0.08, light); // dintel
    };
    const pil = w > 3 ? (old ? 0.4 : 0.25) : 0.12;
    const uw = Math.max(0.5, w - 2 * pil);
    // zócalo y pilastras
    box(0, w, 0, 0.6, 0, 0.04, dark);
    if (old && w > 3) { box(0, pil, 0, H - par, 0, 0.08, light); box(w - pil, w, 0, H - par, 0, 0.08, light); }
    // ---- planta baja ----
    const doorW = old ? 1.3 : 1.05, doorH = old ? 3.0 : 2.3;
    const SIGNS = [0xb33a2e, 0x2f5f8f, 0x3f7d3a, 0xd1a12b, 0x6b3f8a, 0xd26a1f, 0x2a2a2a, 0x1f7f86];
    if (muro) {
      // cerco de obra / pared de baldío: portón de chapa y afiches pegados
      if (w > 4) opening(TILE.garage, w * (0.2 + r() * 0.6), Math.min(3.5, w * 0.35), 0, gH - 0.15, false);
      for (let i = 0; i < Math.floor(w / 2.5); i++) { const pu = 0.4 + r() * (w - 1.4); ops.push({ type: 'poster', u0: pu, v0: 0.8 + r() * 0.4, u1: pu + 0.7 + r() * 0.4, v1: 1.9 + r() * 0.4 }); }
    } else if (casa && w >= 2.6) {
      // casa: puerta de madera con banderola a un costado y ventanas altas (postigos o reja)
      const left = r() < 0.5, du = left ? pil + 0.2 + doorW / 2 : w - pil - 0.2 - doorW / 2;
      opening(TILE.doorOld, du, doorW, 0, Math.min(3.2, gH - 0.7), false);
      const restA = left ? du + doorW / 2 + 0.5 : pil + 0.1, restB = left ? w - pil - 0.1 : du - doorW / 2 - 0.5, rw = restB - restA;
      if (rw > 0.8) {
        const n = Math.max(1, Math.floor((rw + 0.7) / 1.9)), bars = r() < 0.45;
        for (let i = 0; i < n; i++) opening(bars ? TILE.winBars : TILE.winOld, restA + rw * (i + 0.5) / n, Math.max(0.6, Math.min(1.15, rw / n - 0.35)), 0.75, Math.min(2.5, gH - 1.5));
      }
    } else if (local && w >= 2.6) {
      // locales: uno o varios, cada uno con vidriera, puerta al costado, cartel de color,
      // y a veces toldo a rayas o la cortina metálica a medio bajar
      const k = Math.max(1, Math.round(uw / 5.2)), sw = uw / k;
      for (let s = 0; s < k; s++) {
        const u0 = pil + s * sw + 0.12, u1 = pil + (s + 1) * sw - 0.12, cs = new THREE.Color(SIGNS[Math.floor(r() * SIGNS.length)]);
        let g0 = u0, g1 = u1;
        if (u1 - u0 > 3.2) { const dl = r() < 0.5; const dc = dl ? u0 + 0.55 : u1 - 0.55; opening(TILE.doorNew, dc, 0.95, 0, 2.5, false); if (dl) g0 = u0 + 1.15; else g1 = u1 - 1.15; }
        tile(TILE.shop, g0, 0.35, g1, 3.1, 0.03);
        if (r() < 0.3) tile(TILE.shutter, g0, 1.9, g1, 3.1, 0.05); // cortina a medio bajar
        box(u0, u1, 3.12, 3.2, 0, 0.12, dark);
        tile(TILE.sign, u0 + 0.05, 3.24, u1 - 0.05, 3.68, 0.14, false, cs);
        if (r() < 0.5) { // toldo inclinado + faldón
          const ca = new THREE.Color(SIGNS[Math.floor(r() * SIGNS.length)]).lerp(white, 0.25), a = TILE.awning / COLS + 0.002, b = (TILE.awning + 1) / COLS - 0.002;
          const nA = [out[0] * 0.55, 0.83, -out[1] * 0.55];
          parts.quad([P(u0, 2.35, 1.3), P(u1, 2.35, 1.3), P(u1, 3.1, 0.06), P(u0, 3.1, 0.06)], nA, [[a, 0], [b, 0], [b, 1], [a, 1]], ca);
          parts.quad([P(u0, 2.1, 1.3), P(u1, 2.1, 1.3), P(u1, 2.35, 1.3), P(u0, 2.35, 1.3)], N, [[a, 0], [b, 0], [b, 0.15], [a, 0.15]], ca);
        }
      }
    } else if (w < 2.6) {
      opening(old ? TILE.doorOld : TILE.doorNew, w / 2, Math.min(doorW, w - 0.4), 0, doorH, false); // pasillo: sólo una puerta
    } else {
      const left = r() < 0.5, du = left ? pil + 0.15 + doorW / 2 : w - pil - 0.15 - doorW / 2;
      opening(old ? TILE.doorOld : TILE.doorNew, du, doorW, 0, doorH, false);
      const restA = left ? du + doorW / 2 + 0.4 : pil, restB = left ? w - pil : du - doorW / 2 - 0.4, rw = restB - restA;
      if (rw > 1.2) {
        const kind = old ? (r() < 0.6 ? 'bars' : 'shop') : (r() < 0.7 ? 'shop' : 'garage');
        if (kind === 'shop') opening(TILE.shop, (restA + restB) / 2, rw - 0.2, 0.55, gH - 1.0, false);
        else if (kind === 'garage') opening(TILE.garage, (restA + restB) / 2, Math.min(rw - 0.2, 3), 0, 2.4, false);
        else { const n = Math.max(1, Math.floor((rw + 0.8) / 2.0)); for (let i = 0; i < n; i++) opening(TILE.winBars, restA + rw * (i + 0.5) / n, Math.min(1.1, rw / n - 0.4), 1.0, 2.2); }
      }
    }
    // ---- pisos ----
    const ww = old ? 1.1 : 1.4, nWin = Math.max(1, Math.floor((uw + 0.9) / (ww + 0.9)));
    const contBalc = !old && r() < 0.65;
    for (let k = 0; k < nUp; k++) {
      const vb = gH + k * fH;
      box(0, w, vb - 0.12, vb + 0.06, 0, 0.1, light); // línea de piso
      const wh = old ? 2.3 : 1.55, sill = old ? 0.25 : 0.9;
      for (let i = 0; i < nWin; i++) {
        const uc = pil + uw * (i + 0.5) / nWin, wwi = Math.min(ww, uw / nWin - 0.3);
        opening(old ? TILE.winOld : TILE.winNew, uc, wwi, vb + sill, wh, !old || k > 0);
        if (old) { // balconcito francés
          box(uc - wwi / 2 - 0.15, uc + wwi / 2 + 0.15, vb + sill - 0.12, vb + sill, 0, 0.45, light);
          tile(TILE.rail, uc - wwi / 2 - 0.15, vb + sill, uc + wwi / 2 + 0.15, vb + sill + 0.95, 0.45);
        }
      }
      if (contBalc) { // balcón corrido
        box(pil * 0.5, w - pil * 0.5, vb - 0.15, vb + 0.02, 0, 1.0, light);
        tile(TILE.rail, pil * 0.5, vb + 0.02, w - pil * 0.5, vb + 1.0, 1.0);
      }
    }
    // ---- remate: cornisa y parapeto ----
    if (!muro) box(-0.05, w + 0.05, H - par - 0.3, H - par, 0, old ? 0.35 : 0.15, light);
    if (old) box(0, w, H - 0.15, H, 0, 0.12, light);
    // casa: a veces balaustrada en el parapeto
    if (casa && w > 3 && r() < 0.5) tile(TILE.balust, pil + 0.1, H - par + 0.05, w - pil - 0.1, H - 0.18, 0.06);
    // techo y costados (por si el vecino es más bajo) hasta el fondo del recorte
    walls.quad([P(0, H, 0), P(w, H, 0), P(w, H, -depth), P(0, H, -depth)].reverse(), Up, [[0, 0], [1, 0], [1, 1], [0, 1]], dark);
    const L = [-d[0], 0, d[1]], R = [d[0], 0, -d[1]];
    walls.quad([P(0, 0, -depth), P(0, 0, 0), P(0, H, 0), P(0, H, -depth)], L, [[0, 0], [depth / 2, 0], [depth / 2, H / 2], [0, H / 2]], dark);
    walls.quad([P(w, 0, 0), P(w, 0, -depth), P(w, H, -depth), P(w, H, 0)], R, [[0, 0], [depth / 2, 0], [depth / 2, H / 2], [0, H / 2]], dark);
    // ---- fachada pintada (moldeable: se pinta a la medida exacta de este hueco) ----
    const pick = (arr) => arr[Math.floor(r() * arr.length)];
    // sin ladrillo: revoque liso, hormigón o buñado (ranuras) según el estilo
    const base = casa || style === 'antigua' ? 'stucco' : style === 'moderna' ? pick(['concrete', 'stucco']) : pick(['stucco', 'concrete']);
    let ground = null, groundTop = 0;
    if (local) { ground = { kind: pick(['tiles', 'stone', 'stucco', 'tiles']), color: pick([0x9a8f80, 0x7f8a8c, 0xb8a58a, 0x8c6f5a]) }; groundTop = 3.15; }
    else if ((casa || style === 'antigua') && r() < 0.55) { ground = { kind: 'bunado', color: wallC.clone().multiplyScalar(0.92).getHex() }; groundTop = Math.min(gH - 0.4, casa ? H - par - 0.3 : gH - 0.2); }
    else if (r() < 0.25) { ground = { kind: 'stone', color: pick([0x8d8478, 0x9a9184]) }; groundTop = 0.9; }
    const tex = paintFacade({ w, H, ops, base, ground, groundTop, wall: wallC.getHex(), seed: f.seed || 1, shadows, dirt: f.dirt ?? 1 });
    const fa = acc();
    fa.quad([P(0, 0, 0), P(w, 0, 0), P(w, H, 0), P(0, H, 0)], N, [[0, 0], [1, 0], [1, 1], [0, 1]], white);
    const fmat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.92 });
    fmat.userData.noGrime = true; // la mugre ya viene pintada (se regula con 'dirt')
    const fm = new THREE.Mesh(fa.build(), fmat);
    fm.name = 'relleno fachada'; fm.castShadow = fm.receiveShadow = true; fronts.push(fm);
    // colisión: caja del volumen
    const mid = G.add(G.lerp2(f.a, f.c, 0.5), G.mul(out, -depth / 2)), rot = Math.atan2(out[0], -out[1]);
    boxes.push({ type: 'box', x: mid[0], z: -mid[1], y: H / 2, hx: w / 2, hy: H / 2, hz: depth / 2, rot });
    f.Hbuilt = H;
  }
  const meshes = [...fronts];
  if (walls.pos.length) {
    const m = new THREE.Mesh(walls.build(), new THREE.MeshStandardMaterial({ map: plaster(), vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }));
    m.name = 'relleno paredes'; m.castShadow = m.receiveShadow = true; meshes.push(m);
  }
  if (parts.pos.length) {
    const m = new THREE.Mesh(parts.build(), new THREE.MeshStandardMaterial({ map: atlas(), vertexColors: true, alphaTest: 0.5, roughness: 0.6, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.name = 'relleno aberturas'; m.castShadow = m.receiveShadow = true; meshes.push(m);
  }
  return { meshes, boxes };
}
