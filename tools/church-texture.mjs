// Textura de los costados de la iglesia: toma una captura real de Street View del
// costado (revoque, pilastras, arcos) y le pasa la paleta de la textura del modelo de
// Meshy (transferencia de color por canal), y la hace repetible a lo ancho.
// Uso: node tools/church-texture.mjs [captura=w904335328_e6_0__0.jpg]
// Salida: public/models/meshy/iglesia/nave.jpg + nave.json { wm, hm }
import { readFileSync, writeFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { SV } from './sv-common.mjs';

const src = process.argv[2] || 'w904335328_e6_0__0.jpg';
const PNG_NOTE = 'la textura de Meshy es PNG: se lee la versión jpg temporal hecha con ffmpeg';
// recorte opcional en píxeles: --crop=x0,y0,x1,y1 (sacar árboles, cercos, cielo)
const cropArg = process.argv.find((a) => a.startsWith('--crop='))?.split('=')[1]?.split(',').map(Number);
let crop = jpeg.decode(readFileSync(`streetview/rect/${src}`), { useTArray: true });
if (cropArg) {
  const [x0, y0, x1, y1] = cropArg, w = x1 - x0, h = y1 - y0, data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) crop.data.copy ? null : null, Buffer.from(crop.data.buffer, crop.data.byteOffset).copy(data, y * w * 4, ((y0 + y) * crop.width + x0) * 4, ((y0 + y) * crop.width + x1) * 4);
  crop = { width: w, height: h, data };
}
const meshy = jpeg.decode(readFileSync('data/ortho/meshy_iglesia_tex.jpg'), { useTArray: true, maxMemoryUsageInMB: 1024 });
void PNG_NOTE;

// estadísticas de color de la "piedra" (píxeles claros, poco saturados)
function stats(img, filter) {
  const d = img.data, acc = [[0, 0], [0, 0], [0, 0]]; let n = 0;
  for (let k = 0; k < d.length; k += 16) {
    const r = d[k], g = d[k + 1], b = d[k + 2], l = 0.3 * r + 0.59 * g + 0.11 * b;
    if (!filter(r, g, b, l)) continue;
    for (let c = 0; c < 3; c++) { acc[c][0] += d[k + c]; acc[c][1] += d[k + c] ** 2; }
    n++;
  }
  return acc.map(([s, s2]) => { const m = s / n; return [m, Math.sqrt(Math.max(1, s2 / n - m * m))]; });
}
const stone = (r, g, b, l) => l > 115 && l < 245 && Math.max(r, g, b) - Math.min(r, g, b) < 70;
// limpieza: hojas/ramas verdosas -> color de pared de la fila; luego mediana 5x5
// (borra detalles finos como ramitas y la marca de agua, mantiene arcos y cornisas)
{
  const { width: w, height: h, data: dd } = crop;
  for (let y = 0; y < h; y++) {
    const row = [];
    for (let x = 0; x < w; x++) { const k = (y * w + x) * 4; if (!(dd[k + 1] > dd[k] * 1.03 && dd[k + 1] > dd[k + 2] * 1.05)) row.push([dd[k], dd[k + 1], dd[k + 2]]); }
    const med = row.length ? [0, 1, 2].map((c) => row.map((p) => p[c]).sort((a, b) => a - b)[row.length >> 1]) : [200, 200, 200];
    for (let x = 0; x < w; x++) { const k = (y * w + x) * 4; if (dd[k + 1] > dd[k] * 1.03 && dd[k + 1] > dd[k + 2] * 1.05) { dd[k] = med[0]; dd[k + 1] = med[1]; dd[k + 2] = med[2]; } }
  }
  const src2 = Buffer.from(dd), R = 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    const v = [];
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const xx = Math.min(w - 1, Math.max(0, x + dx)), yy = Math.min(h - 1, Math.max(0, y + dy)); v.push(src2[(yy * w + xx) * 4 + c]); }
    v.sort((a, b) => a - b); dd[(y * w + x) * 4 + c] = v[v.length >> 1];
  }
}
const tgt = stats(meshy, stone), srcS = stats(crop, (r, g, b, l) => l > 90);
console.log('piedra Meshy', tgt.map((x) => x[0].toFixed(0)).join(','), '· captura', srcS.map((x) => x[0].toFixed(0)).join(','));
const W = crop.width, H = crop.height, d = Buffer.from(crop.data);
for (let k = 0; k < d.length; k += 4) for (let c = 0; c < 3; c++) {
  const ratio = Math.min(1.4, Math.max(0.6, tgt[c][1] / srcS[c][1]));
  d[k + c] = Math.max(0, Math.min(255, (d[k + c] - srcS[c][0]) * ratio + tgt[c][0]));
}
// repetible a lo ancho (fundido de costura del 12 %)
const b = Math.round(W * 0.12), W2 = W - b, out = Buffer.alloc(W2 * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W2; x++) {
  const t = x < b ? x / b : 1, s1 = (y * W + x) * 4, s0 = (y * W + W2 + x) * 4, o = (y * W2 + x) * 4;
  for (let c = 0; c < 4; c++) out[o + c] = x < b ? d[s0 + c] * (1 - t) + d[s1 + c] * t : d[s1 + c];
}
writeFileSync('public/models/meshy/iglesia/nave.jpg', jpeg.encode({ data: out, width: W2, height: H }, 90).data);
writeFileSync('public/models/meshy/iglesia/nave.json', JSON.stringify({ wm: W2 / SV.pxPerMeter, hm: H / SV.pxPerMeter, source: src }));
console.log(`nave.jpg ${W2}x${H} (${(W2 / SV.pxPerMeter).toFixed(1)} x ${(H / SV.pxPerMeter).toFixed(1)} m)`);
