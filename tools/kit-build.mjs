// Kit de fachadas, paso 2: toma los módulos de tools/kit-selection.json (menos los
// vetados en kit.html), los hace repetibles (costuras fundidas), les da un toque
// "pintado" y los junta en un atlas.
// Salida: public/kit/kit.jpg, public/kit/liso.jpg, public/kit/kit.json
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { SV, SV_DIR } from './sv-common.mjs';

const SIZE = 2048, PAD = 2, ppm = SV.pxPerMeter;
const selection = JSON.parse(readFileSync('tools/kit-selection.json', 'utf8'));
const veto = existsSync(`${SV_DIR}/kit-veto.json`) ? JSON.parse(readFileSync(`${SV_DIR}/kit-veto.json`, 'utf8')) : {};
const index = JSON.parse(readFileSync(`${SV_DIR}/kit_cand/index.json`, 'utf8'));
const byNum = new Map(index.map((i) => [+i.name.replace(/\D/g, ''), i]));

// estilo: un poco más de saturación y contraste (look de juego, no de foto)
function stylize(img) {
  const d = img.data;
  for (let k = 0; k < d.length; k += 4) {
    const r = d[k], g = d[k + 1], b = d[k + 2], l = 0.3 * r + 0.59 * g + 0.11 * b;
    for (let c = 0; c < 3; c++) {
      let v = l + (d[k + c] - l) * 1.15;      // saturación
      v = 128 + (v - 128) * 1.06;             // contraste
      d[k + c] = Math.max(0, Math.min(255, v));
    }
  }
  return img;
}
// costura horizontal: los primeros b píxeles se funden con el final -> repetible
function seamX(img, frac = 0.12) {
  const { width: W, height: H, data: d } = img, b = Math.max(4, Math.round(W * frac)), W2 = W - b;
  const out = Buffer.alloc(W2 * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W2; x++) {
    const t = x < b ? x / b : 1, s1 = (y * W + x) * 4, s0 = (y * W + (W2 + x)) * 4, o = (y * W2 + x) * 4;
    for (let c = 0; c < 4; c++) out[o + c] = x < b ? d[s0 + c] * (1 - t) + d[s1 + c] * t : d[s1 + c];
  }
  return { width: W2, height: H, data: out };
}
function seamY(img, frac = 0.12) {
  const { width: W, height: H, data: d } = img, b = Math.max(4, Math.round(H * frac)), H2 = H - b;
  const out = Buffer.alloc(W * H2 * 4);
  for (let y = 0; y < H2; y++) for (let x = 0; x < W; x++) {
    const t = y < b ? y / b : 1, s1 = (y * W + x) * 4, s0 = ((H2 + y) * W + x) * 4, o = (y * W + x) * 4;
    for (let c = 0; c < 4; c++) out[o + c] = y < b ? d[s0 + c] * (1 - t) + d[s1 + c] * t : d[s1 + c];
  }
  return { width: W, height: H2, data: out };
}
function avgColor(img) {
  const d = img.data, lum = [];
  for (let k = 0; k < d.length; k += 16) lum.push([0.3 * d[k] + 0.59 * d[k + 1] + 0.11 * d[k + 2], k]);
  lum.sort((a, b) => b[0] - a[0]);
  const top = lum.slice(Math.floor(lum.length * 0.1), Math.floor(lum.length * 0.55));
  let r = 0, g = 0, b = 0; for (const [, k] of top) { r += d[k]; g += d[k + 1]; b += d[k + 2]; }
  return [r, g, b].map((v) => Math.round(v / top.length));
}

const modules = [];
const atlas = Buffer.alloc(SIZE * SIZE * 4, 100);
let cx = 0, cy = 0, shelf = 0;
let liso = null;
for (const [kind, nums] of Object.entries(selection)) {
  if (kind.startsWith('_')) continue;
  for (const n of nums) {
    const it = byNum.get(n);
    if (!it || veto[`${kind}_${n}`]) continue;
    let img = jpeg.decode(readFileSync(`${SV_DIR}/kit_cand/${it.name}`), { useTArray: true });
    img = { width: img.width, height: img.height, data: Buffer.from(img.data) };
    stylize(img);
    img = seamX(img);
    if (['antiguo', 'depto', 'torre', 'liso'].includes(kind)) img = seamY(img, 0.08);
    if (kind === 'liso') {
      if (!liso) { liso = img; writeFileSync('public/kit/liso.jpg', jpeg.encode(img, 88).data); }
      continue;
    }
    const W = img.width, H = img.height;
    if (cx + W + 2 * PAD > SIZE) { cx = 0; cy += shelf; shelf = 0; }
    if (cy + H + 2 * PAD > SIZE) { console.warn('el atlas se llenó; sobran módulos'); break; }
    const ox = cx + PAD, oy = cy + PAD;
    for (let j = -PAD; j < H + PAD; j++) for (let i = -PAD; i < W + PAD; i++) {
      const sx = Math.min(W - 1, Math.max(0, i)), sy = Math.min(H - 1, Math.max(0, j));
      const s = (sy * W + sx) * 4, d = ((oy + j) * SIZE + ox + i) * 4;
      atlas[d] = img.data[s]; atlas[d + 1] = img.data[s + 1]; atlas[d + 2] = img.data[s + 2]; atlas[d + 3] = 255;
    }
    modules.push({ id: `${kind}_${n}`, kind, x: ox, y: oy, w: W, h: H, wm: W / ppm, hm: H / ppm, color: avgColor(img) });
    cx += W + 2 * PAD; shelf = Math.max(shelf, H + 2 * PAD);
  }
}
mkdirSync('public/kit', { recursive: true });
writeFileSync('public/kit/kit.jpg', jpeg.encode({ width: SIZE, height: SIZE, data: atlas }, 88).data);
writeFileSync('public/kit/kit.json', JSON.stringify({ size: SIZE, modules, liso: liso ? { wm: liso.width / ppm, hm: liso.height / ppm, color: avgColor(liso) } : null }));
const by = modules.reduce((m, x) => ((m[x.kind] = (m[x.kind] || 0) + 1), m), {});
console.log(`${modules.length} módulos en el atlas (usado hasta y=${cy + shelf}px de ${SIZE})`, by, 'liso:', !!liso);
