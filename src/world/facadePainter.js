// Pintor de fachadas "estilo San Andreas": pinta la textura entera de una fachada a su medida
// exacta (moldeable), con lo que hace que los edificios de SA se vean así:
//  1. pared con material (revoque manchado, hormigón con chorreados, piedra, ladrillo, azulejo)
//  2. luz y mugre horneadas en la textura (oscuro bajo cornisas y alféizares, chorreados bajo
//     las ventanas, franja sucia abajo, bordes más oscuros, manchas y grietas)
//  3. aberturas con profundidad pintada (marco biselado, sombra interior, vidrio oscuro con
//     reflejo y cortinas), carteles con letras de verdad, afiches, graffiti
//  4. todo pintado al doble y achicado: queda blando y de baja resolución, como el original
// Uso: paintFacade({ w, H, ops, base, wall, seed, shadows }) -> THREE.CanvasTexture
//   ops: [{ type, u0, v0, u1, v1, ... }] en metros (u a lo largo, v hacia arriba)
import * as THREE from 'three';
import * as G from '../lib/geo.js';

const PX = 44;        // px por metro al pintar
const OUT = 22;       // px por metro final (baja resolución tipo SA)
const SHOPS = ['ALMACÉN', 'KIOSCO', 'FARMACIA', 'LIBRERÍA', 'PANADERÍA', 'FERRETERÍA', 'ROTISERÍA', 'REGALERÍA', 'ZAPATERÍA',
  'VERDULERÍA', 'PELUQUERÍA', 'LOTERÍA', 'HELADERÍA', 'CARNICERÍA', 'ÓPTICA', 'BAZAR', 'LENCERÍA', 'FIAMBRERÍA', 'MERCERÍA',
  'TODO x $999', 'CASA RUBIO', 'LA ESPIGA', 'EL TANDILENSE', 'DON PEPE', 'MAXI KIOSCO', 'SANDWICHERÍA', 'CERRAJERÍA'];
const SUBS = ['desde 1978', 'tel. 44-2210', 'atendido por sus dueños', 'envíos a domicilio', 'precios mayoristas', 'abierto de 8 a 21'];

const hex = (c) => '#' + new THREE.Color(c).getHexString();
const shade = (c, k) => { const x = new THREE.Color(c).multiplyScalar(k); return `rgb(${Math.min(255, x.r * 255) | 0},${Math.min(255, x.g * 255) | 0},${Math.min(255, x.b * 255) | 0})`; };

// dirt = cuánta mugre (1 = como en las referencias de SA; 0,6 = 60 %)
// tile = { edges, top, bottom }: para mosaicos que se repiten (sin oscurecer bordes que se notarían)
export function paintFacade({ w, H, ops, base = 'stucco', ground = null, groundTop = 0, wall = 0xc9b58f, seed = 1, shadows = [], dirt = 1, tile = null }) {
  const TL = tile || { edges: true, top: true, bottom: true };
  const D = dirt;
  const rand = G.rng(seed * 9973 + 7);
  const Wp = Math.max(8, Math.round(w * PX)), Hp = Math.max(8, Math.round(H * PX));
  const cv = document.createElement('canvas'); cv.width = Wp; cv.height = Hp;
  const g = cv.getContext('2d');
  const X = (u) => u * PX, Y = (v) => Hp - v * PX;
  const R = (u0, v0, u1, v1) => [X(u0), Y(v1), X(u1) - X(u0), Y(v0) - Y(v1)]; // x, y, ancho, alto en px

  // ---------- 1. pared ----------
  const material = (kind, color, y0, y1) => {
    g.save(); g.beginPath(); g.rect(0, y0, Wp, y1 - y0); g.clip();
    g.fillStyle = hex(color); g.fillRect(0, y0, Wp, y1 - y0);
    const area = (Wp * (y1 - y0)) / (PX * PX);
    if (kind === 'brick') {
      const bw = 0.24 * PX, bh = 0.075 * PX;
      for (let y = y0, row = 0; y < y1; y += bh, row++) for (let x = -(row % 2) * bw / 2; x < Wp; x += bw) {
        g.fillStyle = shade(color, 0.78 + rand() * 0.34); g.fillRect(x + 1, y + 1, bw - 2, bh - 2);
      }
    } else if (kind === 'stone') {
      // piedra partida (como el almacén de la referencia): bloques irregulares con junta oscura
      g.fillStyle = shade(color, 0.55); g.fillRect(0, y0, Wp, y1 - y0);
      for (let i = 0; i < area * 22; i++) {
        const cx = rand() * Wp, cy = y0 + rand() * (y1 - y0), rx = (0.12 + rand() * 0.2) * PX, ry = (0.08 + rand() * 0.12) * PX;
        g.fillStyle = shade(color, 0.8 + rand() * 0.4); g.beginPath();
        for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2, rr = 0.75 + rand() * 0.35; g.lineTo(cx + Math.cos(a) * rx * rr, cy + Math.sin(a) * ry * rr); }
        g.closePath(); g.fill();
      }
    } else if (kind === 'bunado') {
      // buñado: revoque con ranuras horizontales (cada 35 cm) y juntas verticales trabadas,
      // pintado con luz arriba y sombra abajo de cada ranura (como las casas italianizantes)
      const step = 0.35 * PX, bw = 1.2 * PX;
      for (let y = y1 - step, row = 0; y > y0; y -= step, row++) {
        g.fillStyle = 'rgba(35,30,25,0.35)'; g.fillRect(0, y, Wp, 2);
        g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, y + 2, Wp, 1);
        for (let x = (row % 2) * bw / 2; x < Wp; x += bw) { g.fillStyle = 'rgba(35,30,25,0.22)'; g.fillRect(x, y - step + 2, 2, step - 2); }
      }
    } else if (kind === 'tiles') {
      const s = 0.2 * PX;
      for (let y = y0; y < y1; y += s) for (let x = 0; x < Wp; x += s) { g.fillStyle = shade(color, 0.9 + rand() * 0.18); g.fillRect(x + 1, y + 1, s - 2, s - 2); }
    } else if (kind === 'concrete') {
      for (let y = y0 + 1.2 * PX; y < y1; y += 1.2 * PX) { g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(0, y, Wp, 2); } // juntas de encofrado
      for (let i = 0; i < area * 1.5; i++) { g.fillStyle = `rgba(40,35,30,${0.04 + rand() * 0.06})`; g.fillRect(rand() * Wp, y0 + rand() * (y1 - y0), 1 + rand() * 3, (0.5 + rand() * 2) * PX); }
    }
    // manchado del revoque (siempre): manchas grandes claras y oscuras, muy suaves
    for (let i = 0; i < area * 6; i++) {
      const r = (0.1 + rand() * 0.7) * PX; g.fillStyle = rand() < 0.5 ? `rgba(255,250,235,${(0.05 + rand() * 0.07) * D})` : `rgba(60,50,35,${(0.04 + rand() * 0.07) * D})`;
      g.beginPath(); g.ellipse(rand() * Wp, y0 + rand() * (y1 - y0), r, r * (0.5 + rand() * 0.6), rand() * 3, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  };
  material(base, wall, 0, Hp);
  if (ground) material(ground.kind, ground.color, Y(groundTop), Hp);

  // ---------- 2. luz y mugre horneadas ----------
  const vGrad = (yTop, yBot, a0, a1, col = '35,28,20') => {
    const gr = g.createLinearGradient(0, yTop, 0, yBot); gr.addColorStop(0, `rgba(${col},${a0 * D})`); gr.addColorStop(1, `rgba(${col},${a1 * D})`);
    g.fillStyle = gr; g.fillRect(0, yTop, Wp, yBot - yTop);
  };
  // sombras bajo cornisas / líneas de piso / balcones (las pasa el edificio)
  // (las sombras son luz, no mugre: se atenúan menos)
  for (const s of shadows) { const y = Y(s.v); vGrad(y, y + (s.len ?? 0.45) * PX, (s.a ?? 0.45) * Math.min(1, 0.4 + D * 0.6) / Math.max(0.05, D), 0); }
  // franja sucia abajo (salpicado) y algo arriba (agua del techo)
  if (TL.bottom) vGrad(Hp - 1.1 * PX, Hp, 0, 0.5, '45,35,22');
  if (TL.top) vGrad(0, 0.6 * PX, 0.3, 0);
  // bordes más oscuros
  if (TL.edges) for (const [x0, x1] of [[0, 0.35 * PX], [Wp, Wp - 0.35 * PX]]) {
    const gr = g.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, `rgba(30,25,20,${0.35 * D})`); gr.addColorStop(1, 'rgba(30,25,20,0)');
    g.fillStyle = gr; g.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), Hp);
  }

  // ---------- 3. aberturas, carteles, afiches ----------
  const bevel = (x, y, bw, bh, col, t = 3) => {
    g.fillStyle = col; g.fillRect(x, y, bw, bh);
    g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(x, y, bw, t); g.fillRect(x, y, t, bh);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, y + bh - t, bw, t); g.fillRect(x + bw - t, y, t, bh);
  };
  const glass = (x, y, gw, gh, curtains = true) => {
    const gr = g.createLinearGradient(x, y, x, y + gh); gr.addColorStop(0, '#56646c'); gr.addColorStop(0.5, '#34404a'); gr.addColorStop(1, '#232b31');
    g.fillStyle = gr; g.fillRect(x, y, gw, gh);
    if (curtains && rand() < 0.75) { // cortinas (como las de la referencia): paños claros con pliegues
      const cc = ['#e9e0c8', '#d9cfb4', '#efe6d8', '#c9b48c'][Math.floor(rand() * 4)], cw = gw * (0.25 + rand() * 0.25);
      for (const cx of [x, x + gw - cw]) { g.fillStyle = cc; g.fillRect(cx, y + 2, cw, gh * (0.7 + rand() * 0.3)); g.fillStyle = 'rgba(0,0,0,0.12)'; for (let k = 4; k < cw; k += 6) g.fillRect(cx + k, y + 2, 2, gh * 0.9); }
    }
    g.fillStyle = 'rgba(200,220,235,0.16)'; g.beginPath(); g.moveTo(x + gw * 0.15, y); g.lineTo(x + gw * 0.45, y); g.lineTo(x + gw * 0.05, y + gh * 0.7); g.lineTo(x, y + gh * 0.7); g.fill();
    // sombra interior (profundidad): arriba y a la izquierda
    const s1 = g.createLinearGradient(x, y, x, y + 0.18 * PX); s1.addColorStop(0, 'rgba(0,0,0,0.6)'); s1.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s1; g.fillRect(x, y, gw, 0.18 * PX);
    const s2 = g.createLinearGradient(x, y, x + 0.12 * PX, y); s2.addColorStop(0, 'rgba(0,0,0,0.45)'); s2.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s2; g.fillRect(x, y, 0.12 * PX, gh);
  };
  const streaks = (x, y, ww) => { // chorreados bajo el alféizar
    for (let i = 0; i < 2 + rand() * 3; i++) {
      const sx = x + rand() * ww, L = (0.4 + rand() * 1.2) * PX, gr = g.createLinearGradient(0, y, 0, y + L);
      gr.addColorStop(0, `rgba(40,32,22,${0.35 * D})`); gr.addColorStop(1, 'rgba(40,32,22,0)'); g.fillStyle = gr; g.fillRect(sx, y, 2 + rand() * 4, L);
    }
  };
  const wood = ['#5a3a24', '#4a3020', '#6b4a2e', '#3d2b1f'][Math.floor(rand() * 4)];
  const shutterCol = ['#3f5a44', '#5c4a32', '#4b5a66', '#6a6a5a'][Math.floor(rand() * 4)];
  const frameOld = rand() < 0.5 ? '#e0d8c4' : wood;
  for (const o of ops) {
    const [x, y, bw, bh] = R(o.u0, o.v0, o.u1, o.v1), f = 0.07 * PX;
    switch (o.type) {
      case 'winOld': {
        // postigos a los costados (sobre la pared), marco, vidrio con cortinas, travesaños
        const sw = bw * 0.5;
        for (const sx of [x - sw - 2, x + bw + 2]) { bevel(sx, y, sw, bh, shutterCol, 2); g.fillStyle = 'rgba(0,0,0,0.25)'; for (let k = y + 4; k < y + bh - 3; k += 5) g.fillRect(sx + 3, k, sw - 6, 2); }
        bevel(x, y, bw, bh, frameOld); glass(x + f, y + f, bw - 2 * f, bh - 2 * f);
        g.fillStyle = frameOld; g.fillRect(x + bw / 2 - 2, y + f, 4, bh - 2 * f); g.fillRect(x + f, y + bh * 0.22, bw - 2 * f, 4);
        streaks(x, y + bh, bw); break;
      }
      case 'winNew': {
        bevel(x, y, bw, bh, '#9da2a5', 2); glass(x + f * 0.6, y + f * 0.6, bw - 1.2 * f, bh - 1.2 * f);
        const pd = bh * (0.2 + rand() * 0.5); g.fillStyle = ['#cfc3a8', '#b9b2a3', '#d8d0bd'][Math.floor(rand() * 3)]; g.fillRect(x + 2, y + 2, bw - 4, pd); // persiana
        g.fillStyle = 'rgba(0,0,0,0.18)'; for (let k = y + 4; k < y + pd; k += 4) g.fillRect(x + 2, k, bw - 4, 1);
        g.fillStyle = '#9da2a5'; g.fillRect(x + bw / 2 - 2, y + pd, 4, bh - pd);
        streaks(x, y + bh, bw); break;
      }
      case 'winBars': {
        bevel(x, y, bw, bh, frameOld); glass(x + f, y + f, bw - 2 * f, bh - 2 * f);
        g.fillStyle = '#1c1c1c'; for (let k = x + 6; k < x + bw - 3; k += 0.13 * PX) g.fillRect(k, y - 3, 3, bh + 6); g.fillRect(x - 3, y + bh * 0.3, bw + 6, 3);
        streaks(x, y + bh, bw); break;
      }
      case 'doorOld': {
        bevel(x - 4, y - 4, bw + 8, bh + 4, shade(wall, 0.7), 3); // marco de mampostería
        const ty = bh * 0.2; glass(x, y, bw, ty, false); g.strokeStyle = '#1a1a1a'; g.lineWidth = 2;
        for (let k = x + 8; k < x + bw; k += 14) { g.beginPath(); g.arc(k, y + ty, 7, Math.PI, 0); g.stroke(); }
        bevel(x, y + ty, bw, bh - ty, wood, 3);
        for (const px of [x + 5, x + bw / 2 + 3]) for (const [py, ph] of [[y + ty + 6, (bh - ty) * 0.45], [y + ty + (bh - ty) * 0.52, (bh - ty) * 0.42]]) bevel(px, py, bw / 2 - 8, ph, shade(new THREE.Color(wood), 1.15), 2);
        g.fillStyle = '#c8a24a'; g.fillRect(x + bw / 2 - 7, y + bh * 0.58, 4, 8);
        vGrad(y + bh - 0.4 * PX, y + bh, 0, 0.4); break;
      }
      case 'doorNew': {
        bevel(x, y, bw, bh, '#8e9396', 3); glass(x + 5, y + 5, bw - 10, bh - 10, false);
        g.fillStyle = '#8e9396'; g.fillRect(x + 5, y + bh * 0.55, bw - 10, 5); g.fillStyle = '#d0d4d6'; g.fillRect(x + bw - 14, y + bh * 0.45, 4, 0.4 * PX); break;
      }
      case 'shop': {
        bevel(x - 3, y - 3, bw + 6, bh + 6, '#2b2e31', 3); glass(x, y, bw, bh, false);
        // mercadería detrás del vidrio: estantes y cositas chicas, apagadas
        g.fillStyle = 'rgba(20,20,20,0.35)'; for (const k of [0.5, 0.72]) g.fillRect(x, y + bh * k, bw, 3);
        for (let i = 0; i < bw / 3; i++) { g.fillStyle = `hsla(${rand() * 360},25%,${30 + rand() * 20}%,0.45)`; const sy = y + bh * ([0.5, 0.72, 0.92][Math.floor(rand() * 3)]); const sh = 5 + rand() * 9; g.fillRect(x + rand() * (bw - 10), sy - sh, 3 + rand() * 7, sh); }
        if (rand() < 0.7) { // afiches pegados en el vidrio
          for (let i = 0; i < 1 + rand() * 2; i++) { const pw = 0.4 * PX, px = x + rand() * (bw - pw), py = y + bh * 0.15 + rand() * bh * 0.3;
            g.fillStyle = ['#f4e23c', '#f2f2f2', '#ef7d3a'][Math.floor(rand() * 3)]; g.fillRect(px, py, pw, pw * 1.3);
            g.fillStyle = '#c0281e'; g.font = `bold ${(pw * 0.35) | 0}px Arial`; g.fillText(['OFERTA', '50%', '$999', 'SALE'][Math.floor(rand() * 4)], px + 2, py + pw * 0.6, pw - 4); }
        }
        vGrad(y + bh - 0.25 * PX, y + bh, 0, 0.35); break;
      }
      case 'garage': {
        bevel(x, y, bw, bh, '#8f887c', 3); g.fillStyle = 'rgba(0,0,0,0.22)'; for (let k = y + 6; k < y + bh; k += 8) g.fillRect(x + 3, k, bw - 6, 2);
        vGrad(y + bh - 0.6 * PX, y + bh, 0, 0.45); break;
      }
      case 'shutter': { // cortina metálica + graffiti
        g.fillStyle = '#a3a6a8'; g.fillRect(x, y, bw, bh); g.fillStyle = 'rgba(0,0,0,0.2)'; for (let k = y + 3; k < y + bh; k += 6) g.fillRect(x, k, bw, 2);
        if (rand() < 0.8) for (let t = 0; t < 2; t++) { g.strokeStyle = ['#1d1d1d', '#2a4fb0', '#c8302a', '#2f8a3a'][Math.floor(rand() * 4)]; g.lineWidth = 3; g.beginPath();
          let gx = x + rand() * bw * 0.5, gy = y + bh * (0.3 + rand() * 0.4); g.moveTo(gx, gy); for (let k = 0; k < 6; k++) { gx += 6 + rand() * 12; g.quadraticCurveTo(gx - 6, gy - 15 + rand() * 30, gx, gy + (rand() - 0.5) * 12); } g.stroke(); }
        break;
      }
      case 'sign': { // cartel de local con letras de verdad (algo blandas, como en SA)
        const name = o.name ?? SHOPS[Math.floor(rand() * SHOPS.length)], col = hex(o.color ?? 0xb33a2e);
        bevel(x, y, bw, bh, col, 3);
        g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x, y, bw, bh * 0.4);
        const light = new THREE.Color(o.color ?? 0xb33a2e).getHSL({}).l > 0.55;
        const fs = Math.min(bh * 0.62, (bw * 1.6) / Math.max(4, name.length));
        g.font = `bold ${fs | 0}px "Arial Black", Impact, Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillText(name, x + bw / 2 + 2, y + bh * 0.42 + 2, bw - 8);
        g.fillStyle = light ? '#1d1d1d' : '#f5f1e6'; g.fillText(name, x + bw / 2, y + bh * 0.42, bw - 8);
        g.font = `${(fs * 0.32) | 0}px Arial`; g.fillText(SUBS[Math.floor(rand() * SUBS.length)], x + bw / 2, y + bh * 0.82, bw - 8);
        g.textAlign = 'start'; g.textBaseline = 'alphabetic'; break;
      }
      case 'poster': {
        const pw = bw, ph = bh; g.fillStyle = ['#e8e0c8', '#f0d44a', '#d9534a', '#5a8ac6'][Math.floor(rand() * 4)]; g.fillRect(x, y, pw, ph);
        g.fillStyle = 'rgba(0,0,0,0.55)'; for (let k = 0; k < 4; k++) g.fillRect(x + 4, y + 6 + k * ph / 5, pw * (0.5 + rand() * 0.4), ph / 10);
        g.fillStyle = 'rgba(255,255,255,0.3)'; g.beginPath(); g.moveTo(x + pw, y + ph); g.lineTo(x + pw - pw * 0.3, y + ph); g.lineTo(x + pw, y + ph - ph * 0.25); g.fill(); // punta despegada
        break;
      }
      default: break;
    }
  }
  // manchas y grietas finales (por encima de todo, muy suaves)
  for (let i = 0; i < (w * H) / 6; i++) { const r = (0.3 + rand() * 1.2) * PX; g.fillStyle = `rgba(70,55,35,${(0.04 + rand() * 0.05) * D})`; g.beginPath(); g.ellipse(rand() * Wp, rand() * Hp, r, r * 0.6, 0, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = `rgba(40,32,25,${0.45 * D})`; g.lineWidth = 1.2;
  for (let i = 0; i < Math.round((1 + (w * H) / 25) * D); i++) { let cx = rand() * Wp, cy = rand() * Hp; g.beginPath(); g.moveTo(cx, cy); for (let k = 0; k < 5; k++) { cx += (rand() - 0.5) * 18; cy += 6 + rand() * 12; g.lineTo(cx, cy); } g.stroke(); }

  // ---------- 4. achicar (blando, baja resolución) + grano ----------
  const out = document.createElement('canvas'); out.width = Math.max(4, Math.round(w * OUT)); out.height = Math.max(4, Math.round(H * OUT));
  const o2 = out.getContext('2d'); o2.imageSmoothingEnabled = true; o2.imageSmoothingQuality = 'medium'; o2.drawImage(cv, 0, 0, out.width, out.height);
  const img = o2.getImageData(0, 0, out.width, out.height), dta = img.data;
  for (let i = 0; i < dta.length; i += 4) {
    const n = (rand() - 0.5) * 14, avg = (dta[i] + dta[i + 1] + dta[i + 2]) / 3;
    for (let k = 0; k < 3; k++) dta[i + k] = Math.max(0, Math.min(255, dta[i + k] * 0.88 + avg * 0.12 + n)); // un poco menos saturado + grano
  }
  o2.putImageData(img, 0, 0);
  cv.width = cv.height = 0;   // suelta el lienzo grande ya (Safari del iPhone tiene un tope de memoria para lienzos)
  const t = new THREE.CanvasTexture(out); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
