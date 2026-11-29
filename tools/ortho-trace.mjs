// Calca la plaza desde la vista cenital calibrada:
//  - clasifica el suelo en una grilla de 0.25 m: pasto, tierra, senderos, agua, copas, calle
//  - bajo las copas completa con lo que haya alrededor
//  - detecta cada árbol (centro y radio de copa; conífera por color oscuro)
//  - mide el ancho de calzada de las calles que rodean la plaza
// Salida: public/data/plaza-trace.json   (+ data/ortho/trace_debug.jpg para revisar)
import { readFileSync, writeFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import * as G from '../src/lib/geo.js';
import cfg from '../src/config.js';
import { computeLayout } from '../src/world/layout.js';

const RES = 0.25;
const map = JSON.parse(readFileSync('public/data/map.json', 'utf8'));
const L = computeLayout(map, cfg);
const pb = L.plazaBlock;
const cal = JSON.parse(readFileSync('data/ortho/calib.json', 'utf8'));
const img = jpeg.decode(readFileSync('data/ortho/plaza_ortho.jpg'), { useTArray: true, maxMemoryUsageInMB: 2048 });
const IW = img.width, ID = img.data;
// mapa -> píxel (inversa del afín)
const det = cal.a * cal.e - cal.b * cal.d;
const toUV = (x, y) => { const X = x - cal.c, Y = y - cal.f; return [(cal.e * X - cal.b * Y) / det, (-cal.d * X + cal.a * Y) / det]; };
const sample = (x, y) => {
  const [u, v] = toUV(x, y); let r = 0, g = 0, b = 0, n = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const px = Math.round(u + dx), py = Math.round(v + dy);
    if (px < 0 || py < 0 || px >= IW || py >= img.height) continue;
    const k = (py * IW + px) * 4; r += ID[k]; g += ID[k + 1]; b += ID[k + 2]; n++;
  }
  return n ? [r / n, g / n, b / n] : null;
};

// región: la manzana de la plaza hasta el cordón + 14 m de calle alrededor
const region = G.offsetPolygon(pb.curbRaw, pb.curbRaw.map(() => -14));
const bb = region.reduce((m, p) => [Math.min(m[0], p[0]), Math.min(m[1], p[1]), Math.max(m[2], p[0]), Math.max(m[3], p[1])], [1e9, 1e9, -1e9, -1e9]);
const NX = Math.ceil((bb[2] - bb[0]) / RES), NY = Math.ceil((bb[3] - bb[1]) / RES);
const X0 = bb[0], Y0 = bb[1];
const at = (i, j) => [X0 + (i + 0.5) * RES, Y0 + (j + 0.5) * RES];
console.log(`grilla ${NX} x ${NY} (${RES} m)`);

// 1) color y textura por celda
const R = new Float32Array(NX * NY), Gc = new Float32Array(NX * NY), B = new Float32Array(NX * NY), Lum = new Float32Array(NX * NY);
const inside = new Uint8Array(NX * NY);
for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
  const p = at(i, j), k = j * NX + i;
  if (!G.pointInPoly(p, region)) continue;
  const c = sample(p[0], p[1]); if (!c) continue;
  inside[k] = 1; R[k] = c[0]; Gc[k] = c[1]; B[k] = c[2]; Lum[k] = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
}
const tex = new Float32Array(NX * NY); // desvío de luminancia 5x5
for (let j = 2; j < NY - 2; j++) for (let i = 2; i < NX - 2; i++) {
  const k = j * NX + i; if (!inside[k]) continue;
  let s = 0, s2 = 0, n = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const q = (j + dy) * NX + i + dx; if (!inside[q]) continue; s += Lum[q]; s2 += Lum[q] * Lum[q]; n++; }
  tex[k] = Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2));
}
// 2) clasificación
const C = { none: 0, grass: 1, dirt: 2, path: 3, water: 4, canopy: 5, road: 6, shadow: 7 };
const cls = new Uint8Array(NX * NY);
const curbIn = (p) => G.pointInPoly(p, pb.curbRaw);
for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
  const k = j * NX + i; if (!inside[k]) continue;
  const r = R[k], g = Gc[k], b = B[k], l = Lum[k], mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = (mx - mn) / (mx || 1);
  let c;
  if (!curbIn(at(i, j))) c = C.road;                                    // fuera del cordón: calle
  else if (b > r + 25 && g > r + 15 && b > 100) c = C.water;
  else if (l < 55) c = C.shadow;
  // pasto: verde claro/amarillento y parejo; copa: más oscura o muy texturada
  else if (g > r * 1.04 && g > b * 1.02) c = (l > 105 && tex[k] < 20) || (l > 125 && tex[k] < 28) ? C.grass : C.canopy;
  else if (r > b + 22 && r >= g * 0.98 && sat > 0.14) c = C.dirt;
  else if (sat < 0.17 && l > 135) c = C.path;
  else if (l < 95) c = C.shadow;
  else c = C.dirt;
  cls[k] = c;
}
// 3) suavizado (moda 5x5) de las clases de suelo
const mode = (src, keep) => {
  const out = src.slice();
  for (let j = 2; j < NY - 2; j++) for (let i = 2; i < NX - 2; i++) {
    const k = j * NX + i; if (!inside[k] || keep.includes(src[k])) continue;
    const cnt = new Uint8Array(8);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) cnt[src[(j + dy) * NX + i + dx]]++;
    let best = src[k], bc = 0; for (let c = 1; c < 8; c++) if (cnt[c] > bc) { bc = cnt[c]; best = c; }
    out[k] = best;
  }
  return out;
};
let cl2 = mode(cls, [C.road]);
// 4) árboles: distancia al borde de la copa -> máximos locales = centros
const canopy = new Uint8Array(NX * NY);
for (let k = 0; k < cl2.length; k++) canopy[k] = cl2[k] === C.canopy || (cl2[k] === C.shadow && cls[k] === C.canopy) ? 1 : 0;
const dt = new Float32Array(NX * NY).fill(1e9);
for (let k = 0; k < dt.length; k++) if (!canopy[k]) dt[k] = 0;
for (let pass = 0; pass < 2; pass++) { // chamfer 3-4
  for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) { const k = j * NX + i; dt[k] = Math.min(dt[k], dt[k - 1] + 1, dt[k - NX] + 1, dt[k - NX - 1] + 1.414, dt[k - NX + 1] + 1.414); }
  for (let j = NY - 2; j > 0; j--) for (let i = NX - 2; i > 0; i--) { const k = j * NX + i; dt[k] = Math.min(dt[k], dt[k + 1] + 1, dt[k + NX] + 1, dt[k + NX + 1] + 1.414, dt[k + NX - 1] + 1.414); }
}
const trees = [];
const minR = 1.2 / RES, win = Math.round(3.2 / RES);
for (let j = win; j < NY - win; j++) for (let i = win; i < NX - win; i++) {
  const k = j * NX + i, v = dt[k]; if (v < minR) continue;
  let isMax = true;
  for (let dy = -win; dy <= win && isMax; dy += 2) for (let dx = -win; dx <= win; dx += 2) { if (dt[(j + dy) * NX + i + dx] > v) { isMax = false; break; } }
  if (!isMax) continue;
  const p = at(i, j);
  if (!curbIn(p)) continue;
  if (trees.some((t) => G.dist([t.x, t.y], p) < Math.max(3.5, t.r * 0.9))) continue;
  // color de la copa (conífera = más oscura y azulada)
  let r = 0, g = 0, b = 0, n = 0;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const q = (j + dy) * NX + i + dx; r += R[q]; g += Gc[q]; b += B[q]; n++; }
  r /= n; g /= n; b /= n;
  const kind = (b > r * 0.92 && (r + g + b) / 3 < 75) ? 'conifer' : 'leafy';
  trees.push({ x: +p[0].toFixed(2), y: +p[1].toFixed(2), r: +(v * RES * 1.15).toFixed(2), kind, color: '#' + [r, g, b].map((c) => Math.round(Math.min(255, c * 1.15)).toString(16).padStart(2, '0')).join('') });
}
// 5) bajo las copas y sombras: completar con la clase de suelo más cercana (BFS)
const ground = cl2.slice();
const q = [];
for (let k = 0; k < ground.length; k++) if (inside[k] && [C.grass, C.dirt, C.path, C.water].includes(ground[k])) q.push(k); else if (ground[k] === C.canopy || ground[k] === C.shadow) ground[k] = 0;
for (let h = 0; h < q.length; h++) {
  const k = q[h], i = k % NX, j = (k / NX) | 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const ii = i + dx, jj = j + dy; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue;
    const kk = jj * NX + ii; if (!inside[kk] || ground[kk] !== 0) continue;
    ground[kk] = ground[k] === C.water ? C.dirt : ground[k]; q.push(kk);
  }
}
const ground2 = mode(ground, [C.road, C.water]);
// 6) ancho de calzada de cada calle de la plaza: perfiles perpendiculares al cordón
const widths = {};
const n = pb.curbRaw.length;
for (let e = 0; e < n; e++) {
  const name = pb.names[e]; if (name === '__zone') continue;
  const a = pb.curbRaw[e], c = pb.curbRaw[(e + 1) % n], d = G.norm(G.sub(c, a)), out = [d[1], -d[0]], Le = G.dist(a, c);
  const ws = [];
  for (let t = 15; t < Le - 15; t += 3) {
    const base = G.add(a, G.mul(d, t));
    // desde la línea media aproximada de la calle hacia el otro cordón: buscar el salto a vereda (más claro y menos gris)
    let far = null;
    for (let s = 4; s < 22; s += 0.25) {
      const p = G.add(base, G.mul(out, s)), c2 = sample(p[0], p[1]); if (!c2) break;
      const l = 0.3 * c2[0] + 0.59 * c2[1] + 0.11 * c2[2], sat = (Math.max(...c2) - Math.min(...c2)) / Math.max(...c2);
      if (l > 165 && sat < 0.25) { far = s; break; }
    }
    if (far) ws.push(far);
  }
  ws.sort((x, y) => x - y);
  if (ws.length > 5) widths[name] = +ws[Math.floor(ws.length / 2)].toFixed(1);
}
console.log('calzadas medidas (cordón de la plaza -> cordón de enfrente, m):', widths);

// salida: grilla de suelo comprimida (RLE) + árboles + anchos
const rle = []; let prev = -1, run = 0;
for (let k = 0; k < ground2.length; k++) { const v = inside[k] ? ground2[k] : 0; if (v === prev) run++; else { if (run) rle.push(prev, run); prev = v; run = 1; } }
rle.push(prev, run);
writeFileSync('public/data/plaza-trace.json', JSON.stringify({ res: RES, x0: X0, y0: Y0, nx: NX, ny: NY, classes: C, rle, trees, roadWidths: widths }));
const counts = trees.reduce((m, t) => ((m[t.kind] = (m[t.kind] || 0) + 1), m), {});
console.log(`árboles: ${trees.length}`, counts);

// imagen de control: clases + árboles
const out = Buffer.alloc(NX * NY * 4);
const pal = { 0: [40, 40, 40], 1: [90, 170, 60], 2: [185, 130, 95], 3: [225, 222, 210], 4: [60, 170, 190], 5: [20, 90, 30], 6: [70, 70, 75], 7: [0, 0, 0] };
for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i, o = ((NY - 1 - j) * NX + i) * 4, c = pal[inside[k] ? ground2[k] : 0]; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255; }
for (const t of trees) {
  const ci = (t.x - X0) / RES, cj = (t.y - Y0) / RES, rr = t.r / RES;
  for (let a = 0; a < 6.28; a += 0.02) { const i = Math.round(ci + Math.cos(a) * rr), j = Math.round(cj + Math.sin(a) * rr); if (i < 0 || j < 0 || i >= NX || j >= NY) continue; const o = ((NY - 1 - j) * NX + i) * 4; out[o] = t.kind === 'conifer' ? 0 : 255; out[o + 1] = 255; out[o + 2] = 0; }
}
writeFileSync('data/ortho/trace_debug.jpg', jpeg.encode({ data: out, width: NX, height: NY }, 90).data);
